"""Approved Planos prescription adapter for the player app.

Reads the same immutable Planos snapshots as Planeamento. Only role-authorized
player endpoints call this module. No drafts, old PDF imports or app writes.
"""
import json
import math
import unicodedata
from meal_option_selection_v2 import option_ref

FIELDS=("kcal","protein_g","carbs_g","fat_g")
COLORS={"orange":"Plano laranja","yellow":"Plano amarelo",
        "blue":"Plano azul","green":"Plano verde","vp":"Plano verde preparação"}
from general_plan_v2 import ENABLED as GENERAL_PLAN_ENABLED
from general_free_rollout_v2 import eligible
if GENERAL_PLAN_ENABLED:
    COLORS["general"]="Plano geral"
SLOTS={"breakfast":"pequeno almoco","lunch":"almoco","snack":"lanche",
       "dinner":"jantar","supper":"ceia"}
PERI_KINDS={"training":"Plano Peri-treino","match":"Plano Peri-jogo"}
PERI_NAMES={"pre_training":("pre","Pré-treino"),
            "post_training":("post","Pós-treino"),
            "pre_match":("pre","Pré-jogo"),
            "intra_match":("pre","Intra-jogo"),
            "post_match":("post","Pós-jogo")}


def normalize(value):
    value=unicodedata.normalize("NFD",str(value or "").lower())
    return " ".join("".join(c for c in value
                            if unicodedata.category(c)!="Mn").replace("-"," ").split())


def meal_slots(meal):
    name=normalize(meal.get("name"))
    if name=="intermedia" or ("pequeno almoco" in name and "lanche" in name):
        return ("breakfast","snack")
    if name=="principal" or ("almoco" in name and "jantar" in name):
        return ("lunch","dinner")
    all_names=[name]+[normalize(x) for x in meal.get("applies_to") or []]
    return tuple(key for key,label in SLOTS.items() if label in all_names)


def peri_phase(name,kind):
    key=normalize(name)
    names={"training":{"pre treino":"pre_training","pos treino":"post_training"},
           "match":{"pre jogo":"pre_match","intra jogo":"intra_match",
                    "intrajogo":"intra_match","pos jogo":"post_match"}}
    return names[kind].get(key)


def _zero():
    return {key:0.0 for key in FIELDS}


def _library(c):
    return {r["id"]:dict(r) for r in c.execute(
        "SELECT id,display_name,variant,edible_fraction,kcal,protein_g,carbs_g,fat_g "
        "FROM v2_food_library WHERE active=1").fetchall()}


def _approved(c,athlete_id,*,include_general=False,include_free=False):
    athlete=c.execute("SELECT id FROM v2_athletes WHERE id=? AND archived_at IS NULL",
                      (athlete_id,)).fetchone()
    if not athlete:return {}
    linked=c.execute("SELECT user_id FROM v2_player_links WHERE athlete_id=?",
                     (athlete_id,)).fetchone()
    owner=str(linked["user_id"]) if linked else ""
    if not owner:return {}
    rows=c.execute(
        "SELECT draft_id,plan_type,snapshot_json,published_at FROM "
        "v2_food_plan_editor_publications WHERE athlete_id=? AND state='published'",
        (athlete_id,)).fetchall()
    plans={}
    for row in rows:
        try:plan=json.loads(row["snapshot_json"])
        except (ValueError,TypeError):continue
        if plan.get("athlete_id") and str(plan["athlete_id"])!=str(athlete_id):
            continue
        if plan.get("player_id") and str(plan["player_id"])!=owner:
            continue
        name=row["plan_type"]
        allowed=tuple(COLORS.values())+tuple(PERI_KINDS.values())
        if include_general: allowed += ("Plano geral",)
        if include_free: allowed += ("Plano livre",)
        if name not in allowed or (name in ("Plano geral", "Plano livre") and not eligible(athlete_id)):
            continue
        plans[name]={"content":plan,"published_at":row["published_at"],
                     "draft_id":row["draft_id"],
                     "snapshot_json":row["snapshot_json"]}
    return plans


def history_enabled():
    import os
    return os.environ.get("MILE_GENERAL_FREE_HISTORY_ENABLED") == "1"


def approved_special_at(c, athlete_id, kind, day):
    """Read the version effective on a Lisbon day, not the current draft.

    The current approved snapshot is a fallback only for a type without any
    tracked history. A tombstone or pre-publication day must not revive it.
    Keep the existing athlete and account ownership checks.
    """
    from datetime import date, datetime
    from food_plan_history_v2 import TYPES, LISBON, as_of
    if kind not in TYPES:
        raise ValueError("unsupported_history_type")
    if not eligible(athlete_id):
        return None
    if not isinstance(day, str) or date.fromisoformat(day).isoformat() != day:
        raise ValueError("invalid_history_date")
    athlete = c.execute("SELECT id FROM v2_athletes WHERE id=? AND archived_at IS NULL",
                        (athlete_id,)).fetchone()
    if not athlete:
        return None
    linked = c.execute("SELECT user_id FROM v2_player_links WHERE athlete_id=?",
                       (athlete_id,)).fetchone()
    owner = str(linked["user_id"]) if linked else ""
    if not owner:
        return None
    tracked = c.execute(
        "SELECT revision FROM v2_general_free_publication_history "
        "WHERE athlete_id=? AND plan_type=? LIMIT 1", (athlete_id, kind)).fetchone()
    if not tracked:
        entry = _approved(c, athlete_id, include_general=(kind == "Plano geral"),
                          include_free=(kind == "Plano livre")).get(kind)
        if not entry or not entry["published_at"] or entry["published_at"] < 0:
            return None
        if datetime.fromtimestamp(entry["published_at"], LISBON).date().isoformat() > day:
            return None
        return entry
    row = as_of(c, athlete_id, kind, day)
    if row is None:
        return None
    try:
        plan = json.loads(row["snapshot_json"])
    except (ValueError, TypeError):
        return None
    if (not isinstance(plan, dict) or plan.get("plan_type") != kind
            or (plan.get("athlete_id") and str(plan["athlete_id"]) != str(athlete_id))
            or (plan.get("player_id") and str(plan["player_id"]) != owner)):
        return None
    return {"content": plan, "published_at": row["published_at"],
            "draft_id": row["draft_id"], "snapshot_json": row["snapshot_json"]}


def _food_nutrients(food,library):
    if food.get("kind")=="supplement":return _zero()
    ref=library.get(food.get("id"))
    if ref is None or food.get("grams") is None:raise ValueError("incomplete_published_food")
    grams=float(food["grams"])
    fraction=float(ref["edible_fraction"]) if ref["variant"]=="gross" else 1
    if not math.isfinite(grams) or grams<=0 or not 0<fraction<=1:
        raise ValueError("incomplete_published_food")
    return {k:float(ref[k])*grams*fraction/100 for k in FIELDS}


def _option_totals(option,library):
    foods=option.get("foods") or []
    result=_zero()
    for index,primary in enumerate(foods):
        if primary.get("alternative_to") is not None:continue
        group=[primary]+[f for f in foods if f.get("alternative_to")==index]
        nutrients=[_food_nutrients(f,library) for f in group]
        for k in FIELDS:result[k]+=sum(x[k] for x in nutrients)/len(nutrients)
    return result


def _format_grams(grams):
    value=float(grams)
    return (str(int(value)) if value.is_integer() else
            ("%g"%value).replace(".",","))+" g"


def _split_display_quantity(quantity, food, share, language="pt"):
    """Presentation-only portion; never affects the nutritional grams."""
    import re
    value = str(quantity or "").strip()
    simple = re.fullmatch(r"(\d+(?:[.,]\d+)?)\s+([^/]+)", value)
    if simple:
        amount = float(simple.group(1).replace(",", ".")) * share
        fractions=((1/2,"½"),(1/3,"⅓"),(2/3,"⅔"),(1/4,"¼"),(3/4,"¾"),
                   (1/6,"⅙"),(5/6,"⅚"),(1/8,"⅛"),(3/8,"⅜"),(5/8,"⅝"),(7/8,"⅞"))
        whole=int(amount)
        fraction=next((symbol for value,symbol in fractions
                       if abs((amount-whole)-value)<0.00011),None)
        formatted = (str(int(round(amount))) if abs(amount-round(amount))<0.00011
                     else (str(whole)+" " if whole else "")+fraction if fraction
                     else ("%g" % round(amount,3)).replace(".",","))
        return formatted + " " + simple.group(2).strip()
    if value:
        return ("%g" % round(share*100,2)).replace(".",",") + (
            {"en":"% of ","es":"% de "}.get(language,"% de ")) + value
    if food.get("grams") is not None:
        return ("%g" % round(float(food["grams"])*share,2)).replace(".",",") + " g"
    return ("%g" % round(share*100,2)).replace(".",",") + "%"


def _display_timing_parts(food, quantity, fallback_timing="", language="pt"):
    splits = food.get("timing_splits") or []
    if not splits:
        return [(str(food.get("timing") or fallback_timing or ""), quantity)]
    return [(str(part.get("timing") or ""), _split_display_quantity(
        quantity, food, float(part["share"]), language))
            for part in splits]


def _option_items(option,library,language="pt",item_positions=None):
    foods=option.get("foods") or []
    notes=option.get("notes") or []
    order=option.get("order") or (
        [{"type":"food","index":i} for i in range(len(foods))]+
        [{"type":"note","index":i} for i in range(len(notes))])
    items=[]
    for position in order:
        index=position.get("index")
        if not isinstance(index,int):continue
        if position.get("type")=="note":
            if 0<=index<len(notes) and str(notes[index]).strip():
                items.append({"kind":"note","text":str(notes[index])})
            continue
        if position.get("type")!="food" or not 0<=index<len(foods):continue
        food=foods[index]
        alternative=food.get("alternative_to")
        parent=(foods[alternative] if isinstance(alternative,int) and 0<=alternative<len(foods) else {})
        fallback=str(parent.get("timing") or "")
        if food.get("kind")=="supplement":
            for timing,_ in _display_timing_parts(food, str(food.get("label") or ""), fallback,language):
                items.append({"kind":"note","text":str(food.get("label") or ""),"timing":timing})
            continue
        ref=library.get(food.get("id"))
        if not ref:raise ValueError("incomplete_published_food")
        name=food.get("display_name") or ref.get("display_name") or (
            {"en":"Food","es":"Alimento"}.get(language,"Alimento"))
        quantity=food.get("display_quantity") or _format_grams(food["grams"])
        for timing,portion in _display_timing_parts(food,quantity,fallback,language):
            if item_positions is not None:
                root=alternative if isinstance(alternative,int) else index
                item_positions.setdefault(root,[]).append(len(items))
            if alternative is not None:
                items.append({"kind":"note","text":(
                    {"en":"or ","es":"o "}.get(language,"ou "))+portion+" · "+name,
                    "timing":timing})
            else:
                items.append({"kind":"food","quantity":portion,"name":name,"timing":timing,
                              # Equivalentes (02/01/2027): alimento e gramas para calcular na app.
                              "food_id":food.get("id"),"grams":food.get("grams")})
    return items


def _options(meal,library,language="pt",recipes=None):
    result=[]
    for index,option in enumerate(meal.get("options") or [],1):
        canonical=(option.get("__tm_canonical_option_ref")
                   if language in ("en","es") else None)
        links=[]
        if recipes and option.get("recipe_links"):
            from plan_recipe_links_v2 import public_links
            links=public_links(option,recipes)
        item_positions={} if links else None
        result.append({"number":index,
                       "option_ref":canonical if isinstance(canonical,str) and
                            len(canonical)==64 else option_ref(option),
                       "title":option.get("title") or "",
                       "totals":_option_totals(option,library),
                       "items":_option_items(option,library,language,item_positions),
                       "timing_groups":option.get("timing_groups") or []})
        if links:
            for link in links:
                link["item_indices"]=sorted(i for index in link["food_indices"] for i in item_positions.get(index,[]))
            result[-1]["recipe_links"]=links
    return result


def _validated_options(meal,library,language="pt",recipes=None):
    # Fail closed for an unexpected broken published prescription.
    try:return _options(meal,library,language,recipes)
    except (TypeError,KeyError,ValueError,ZeroDivisionError,OverflowError):
        return []


def _colors(plans,library,language="pt",recipes=None):
    from microcycles_v2 import COLORS as ALL_COLORS,MEALS
    result={c:{m:[] for m in MEALS} for c in ALL_COLORS}
    for color,kind in COLORS.items():
        plan=plans.get(kind)
        if not plan or color not in result:continue
        for meal in plan["content"].get("meals") or []:
            for slot in meal_slots(meal):
                if result[color][slot]:
                    # Never silently combine ambiguous prescriptions.
                    result[color][slot]=[]
                    continue
                result[color][slot]=_validated_options(meal,library,language,recipes)
                for opt in result[color][slot]:opt["source_draft_id"]=plan["draft_id"]
    return result


def general_plan(c,athlete_id,language="pt",*,day=None):
    """Read an explicit published General plan, without altering the existing API.

    Staged adapter: callers must explicitly opt in until calendar, consumption
    and UI support are released together. Never choose an arbitrary old color.
    """
    entry = (approved_special_at(c, athlete_id, "Plano geral", day)
             if day is not None and history_enabled() else
             _approved(c, athlete_id, include_general=True).get("Plano geral"))
    if not entry:
        return None
    library=_library(c)
    plans={"Plano geral":entry}
    if language in ("en","es"):
        import app_content_i18n_v2
        plans,library=app_content_i18n_v2.localise_published_plans(
            c,plans,library,language=language)
        entry=plans["Plano geral"]
    recipes=_plan_recipe_catalog(c,plans,language)
    result={slot:[] for slot in SLOTS}
    seen=set()
    for meal in entry["content"].get("meals") or []:
        for slot in meal_slots(meal):
            if slot in seen:
                result[slot]=[]
                continue
            seen.add(slot)
            result[slot]=_validated_options(meal,library,language,recipes)
            for option in result[slot]:
                option["source_draft_id"]=entry["draft_id"]
    return {"options":result,"published_at":entry["published_at"],
            "draft_id":entry["draft_id"]}


def free_plan(c,athlete_id,language="pt",*,day=None):
    """Read-only staged estimate adapter, separate from consumption options.

    No endpoint calls this yet; guidance translation and UI are separate
    rollout gates. Hidden examples are not serialized into the payload.
    """
    from free_plan_v2 import public_meal
    entry = (approved_special_at(c, athlete_id, "Plano livre", day)
             if day is not None and history_enabled() else
             _approved(c, athlete_id, include_free=True).get("Plano livre"))
    if not entry:
        return None
    library = _library(c)
    plans = {"Plano livre":entry}
    if language in ("en","es"):
        import app_content_i18n_v2
        plans,library = app_content_i18n_v2.localise_published_plans(c,plans,library,language=language)
        entry = plans["Plano livre"]
    recipes = _plan_recipe_catalog(c,plans,language)
    result = {}
    seen = set()
    for meal in entry["content"].get("meals") or []:
        try:
            value = public_meal(meal,
                lambda option: (_option_totals(option,library),False),
                lambda m: _validated_options(m,library,language,recipes))
        except (ValueError,TypeError,KeyError,OverflowError,ZeroDivisionError):
            continue
        for slot in meal_slots(meal):
            if slot in seen:
                result.pop(slot,None)
                continue
            seen.add(slot)
            result[slot] = value
    return {"meals":result,"published_at":entry["published_at"],"draft_id":entry["draft_id"]}


def _peri_plans(plans,library,language="pt",recipes=None):
    result={}
    for kind,plan_type in PERI_KINDS.items():
        entry=plans.get(plan_type)
        if not entry:continue
        phases={"pre":[],"post":[]}
        labels={}
        for meal in entry["content"].get("meals") or []:
            phase=peri_phase(meal.get("name"),kind)
            if not phase:continue
            legacy,label=PERI_NAMES[phase]
            new=_validated_options(meal,library,language,recipes)
            for opt in new:opt["source_draft_id"]=entry["draft_id"]
            phases[legacy].extend(new)
            labels[legacy]=label
        result[kind]={"options":phases,"published_at":entry["published_at"],
                      "phase_labels":labels}
    return result



def _plan_recipe_catalog(c,plans,language):
    from plan_recipe_links_v2 import recipe_catalog
    catalog=recipe_catalog(c,[entry["content"] for entry in plans.values()])
    if language in ("en","es") and catalog:
        import app_content_i18n_v2
        translated=app_content_i18n_v2.localise_recipe_summaries(c,list(catalog.values()),language=language)
        catalog={row["id"]:row for row in translated}
    return catalog


def player_plans(c,athlete_id,language="pt"):
    plans=_approved(c,athlete_id)
    library=_library(c)
    # Presentation-only translations are off by default; sources and nutrition
    # remain exactly as published, with no writes and no new API scope.
    if language in ("en","es"):
        import app_content_i18n_v2
        plans,library=app_content_i18n_v2.localise_published_plans(
            c,plans,library,language=language)
    recipes=_plan_recipe_catalog(c,plans,language)
    recipe_args=(recipes,) if recipes else ()
    result = {"options_by_color":_colors(plans,library,language,*recipe_args),
            "peri_plans":_peri_plans(plans,library,language,*recipe_args),
            "source":"published_planos"}
    from free_plan_v2 import ENABLED
    if ENABLED:
        # Distinct read-only payload: never put estimated food into consumption options.
        free = free_plan(c,athlete_id,language)
        if free:
            result["free_meals"] = free_meal_payload(free)
    return result


def free_meal_payload(free):
    """Apply identical UI gates to current and date-specific Free estimates."""
    import os
    can_confirm = (os.environ.get("MILE_FREE_CONSUMPTION_ENABLED") == "1"
                   and os.environ.get("MILE_FREE_ESTIMATE_CONFIRM_ENABLED") == "1"
                   and os.environ.get("MILE_FREE_CONFIRM_UI_ENABLED") == "1")
    return {
        slot: dict(value, confirm_enabled=bool(can_confirm and not value.get("provisional")),
                   edit_enabled=bool(can_confirm and not value.get("provisional")
                       and os.environ.get("MILE_FREE_EDIT_UI_ENABLED") == "1"),
                   meal_menu_enabled=bool(can_confirm and not value.get("provisional")
                       and os.environ.get("MILE_FREE_MEAL_MENU_UI_ENABLED") == "1"),
                   color_switch_enabled=bool(can_confirm and not value.get("provisional")
                       and os.environ.get("MILE_FREE_MEAL_MENU_UI_ENABLED") == "1"
                       and os.environ.get("MILE_FREE_COLOR_SWITCH_ENABLED") == "1"))
        for slot, value in free["meals"].items()
    }


def dated_special_plans(c, athlete_id, days, language="pt"):
    """Calendar-only payload, with explicit empty entries for unavailable dates."""
    if not history_enabled() or not eligible(athlete_id):
        return None
    from free_plan_v2 import ENABLED as FREE_ENABLED
    if not GENERAL_PLAN_ENABLED and not FREE_ENABLED:
        return None
    result = {}
    for day in sorted(set(days)):
        value = {}
        if GENERAL_PLAN_ENABLED:
            general = general_plan(c, athlete_id, language, day=day)
            value["general_options"] = general["options"] if general else {}
        if FREE_ENABLED:
            free = free_plan(c, athlete_id, language, day=day)
            value["free_meals"] = free_meal_payload(free) if free else {}
        result[day] = value
    return result


def _event_sources(events,matches,overrides,first,last):
    results={}
    for event in events or []:
        if event["kind"] not in PERI_KINDS or not first<=event["event_date"]<=last:
            continue
        results[("event",event["id"])]=dict(event)
    for match in matches or []:
        date=match["match_date"]
        if not first<=date<=last:continue
        session=("morning" if not match.get("match_time") or
                 str(match["match_time"])<"15:00" else "afternoon")
        duplicate=next((e for e in results.values()
                        if e["kind"]=="match" and e["event_date"]==date
                        and e["session"]==session),None)
        synthetic={"id":match["id"],"event_date":date,"kind":"match",
                   "session":session,
                   "pre_override":overrides.get((match["id"],"pre"),"auto"),
                   "post_override":overrides.get((match["id"],"post"),"auto")}
        if duplicate is not None:
            for k in ("pre_override","post_override"):
                values=(duplicate.get(k,"auto"),synthetic.get(k,"auto"))
                duplicate[k]="off" if "off" in values else "on" if "on" in values else "auto"
        else:results[("match",match["id"])]=synthetic
    return list(results.values())


def player_peri_days(c,athlete_id,first,last,events=None,matches=None,language="pt"):
    if events is None:
        import events_v2
        events=events_v2.list_events(c,athlete_id,first,last)
    if matches is None:
        import microcycles_v2
        matches=[m for m in microcycles_v2.list_matches(c,athlete_id)
                 if first<=m["match_date"]<=last]
    overrides={(r["match_id"],r["phase"]):r["state"] for r in c.execute(
        "SELECT match_id,phase,state FROM v2_match_peri_overrides WHERE athlete_id=?",
        (athlete_id,)).fetchall()}
    plans=_approved(c,athlete_id)
    library=_library(c)
    # Calendar event meals use the SAME published Planos as the Plans view.
    # Localise display-only copies before deriving event options; the canonical
    # option_ref, nutrients, timings and published snapshots remain unchanged.
    if language in ("en","es"):
        import app_content_i18n_v2
        plans,library=app_content_i18n_v2.localise_published_plans(
            c,plans,library,language=language)
    recipes=_plan_recipe_catalog(c,plans,language)
    result=[]
    for event in _event_sources(events,matches,overrides,first,last):
        kind=event["kind"]
        entry=plans.get(PERI_KINDS[kind])
        if not entry:continue
        for meal in entry["content"].get("meals") or []:
            named=peri_phase(meal.get("name"),kind)
            if not named:continue
            phase,label=PERI_NAMES[named]
            control=("pre_override" if named in
                     ("pre_training","pre_match","intra_match") else "post_override")
            if event.get(control,"auto")=="off":continue
            options=_validated_options(meal,library,language,recipes)
            for opt in options:opt["source_draft_id"]=entry["draft_id"]
            if not options:continue
            result.append({"event_id":event["id"],"event_date":event["event_date"],
                           "session":event.get("session","morning"),"kind":kind,
                           "phase":phase,"selection_phase":named,"title":label,"options":options})
    return result


def audit_published_options(c):
    """Read-only validation of every live prescription before activating players.

    Aggregate counts only. Avoid sending data from one player to another.
    """
    library=_library(c)
    result={"published_plans":0,"meals":0,"options":0,
            "peri_options":0,"bad_options":0,"missing_foods":0}
    links={str(r["athlete_id"]):str(r["user_id"]) for r in c.execute(
        "SELECT athlete_id,user_id FROM v2_player_links").fetchall()}
    rows=c.execute(
        "SELECT athlete_id,plan_type,snapshot_json FROM "
        "v2_food_plan_editor_publications WHERE state='published'").fetchall()
    for row in rows:
        try:
            plan=json.loads(row["snapshot_json"])
        except (TypeError,ValueError):
            result["bad_options"]+=1
            continue
        aid=str(row["athlete_id"])
        # Older editor JSON had only the player's user_id. The canonical
        # athlete link in v2_player_links is authoritative for those plans.
        if (plan.get("athlete_id") and str(plan["athlete_id"])!=aid or
            plan.get("player_id") and str(plan["player_id"])!=links.get(aid)):
            result["bad_options"]+=1
            continue
        result["published_plans"]+=1
        if row["plan_type"] == "Plano livre":
            # Free estimates are not selectable food options. Audit the same
            # estimate contract used by the reader, even for empty manual options.
            from free_plan_v2 import meal_estimate, validate_settings
            seen = set()
            meals = plan.get("meals") or []
            if not meals or plan.get("plan_type") != "Plano livre":
                result["bad_options"] += 1
                continue
            for meal in meals:
                result["meals"] += 1
                try:
                    slots = meal_slots(meal)
                    if not slots or seen.intersection(slots):
                        raise ValueError("ambiguous_free_meal")
                    seen.update(slots)
                    settings = validate_settings(meal.get("free_meal", {}))
                    for option in meal.get("options") or []:
                        foods = [food for food in option.get("foods") or []
                                 if food.get("kind") != "supplement"]
                        if settings["mode"] == "foods" and not foods:
                            raise ValueError("missing_free_estimate")
                        for food in foods:
                            _food_nutrients(food, library)
                    meal_estimate(meal, lambda option: (_option_totals(option, library), False))
                except (ValueError, TypeError, KeyError, OverflowError, ZeroDivisionError):
                    result["bad_options"] += 1
            continue
        for meal in plan.get("meals") or []:
            result["meals"]+=1
            for option in meal.get("options") or []:
                result["options"]+=1
                if row["plan_type"] in PERI_KINDS.values():
                    result["peri_options"]+=1
                try:
                    totals=_option_totals(option,library)
                    items=_option_items(option,library)
                    if not math.isfinite(totals["kcal"]) or not items:
                        result["bad_options"]+=1
                except (ValueError,TypeError,KeyError,ZeroDivisionError):
                    result["bad_options"]+=1
    return result
