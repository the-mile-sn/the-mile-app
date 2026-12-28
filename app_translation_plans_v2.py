"""Version-bound, private review of published meal-plan display text.

Never exports whole snapshots, athlete identifiers or clinical records.
Plan consumption notes can enter a separately reviewed CSV after conservative
screening and explicit admin confirmation; never mutates published nutrition.
The separate admin HTTP boundary enforces session, origin and CSRF.
"""
import hashlib
import json
import re
import time
from collections import Counter

import app_translation_admin_v2 as admin
import content_translations_v2 as store

_REF = re.compile(r"^[a-f0-9]{64}$")
_PATH = re.compile(r"^meals/[0-9]{1,3}/(?:free_meal/guidance|options/[0-9]{1,3}/(?:title|notes/[0-9]{1,3}|foods/[0-9]{1,3}/(?:display_name|display_quantity|label)))$")
_NUMBER = re.compile(r"\d+(?:[.,]\d+)?")
_UNIT = re.compile(r"(?<![A-Za-z])(?:kg|mg|mcg|µg|g|ml|l|kcal)\b|%",re.I)
MAX_PUBLICATIONS = 2000
MAX_FIELDS = 4000
# Only unambiguous unit-only display quantities qualify for a suggested rendering.
_PIECE_QUANTITY = re.compile(r"^(\d+(?:[.,]\d+)?)\s*(?:un\.?|unid\.?|unidades?)\s*(?:/\s*(\d+(?:[.,]\d+)?)\s*(g|mg|ml|kg))?$", re.I)
# Only a bare quantity with a standard symbol can remain identical in en-GB.
# This is a *reviewed suggestion*, not an automatic approval.
_PLAIN_QUANTITY = re.compile(
    r"^\d+(?:[.,]\d+)?\s*(?:kg|mg|mcg|µg|g|ml|l|kcal|%)"
    r"(?:\s*/\s*\d+(?:[.,]\d+)?\s*(?:kg|mg|mcg|µg|g|ml|l|kcal|%))?$",
    re.I)


class PlanTranslationError(Exception):
    def __init__(self, status, code):
        self.status = status
        self.code = code
        super().__init__(code)


def _hash(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _ref(draft_id, raw):
    return _hash(str(draft_id) + "\0" + raw)


def _rows(c):
    rows = c.execute("""SELECT draft_id, plan_type, snapshot_json, published_at, state
        FROM v2_food_plan_editor_publications WHERE state IN ('published','transitional')
        ORDER BY plan_type, draft_id""").fetchall()
    if len(rows) > MAX_PUBLICATIONS:
        raise PlanTranslationError(413, "plan_translation_publication_limit")
    return rows


def _load(c, public_ref):
    if not isinstance(public_ref, str) or not _REF.fullmatch(public_ref):
        raise PlanTranslationError(400, "invalid_plan_publication")
    for row in _rows(c):
        if _ref(row["draft_id"], row["snapshot_json"]) == public_ref:
            try:
                value = json.loads(row["snapshot_json"])
            except (TypeError, ValueError):
                raise PlanTranslationError(409, "invalid_published_snapshot") from None
            if not isinstance(value, dict) or not isinstance(value.get("meals"), list):
                raise PlanTranslationError(409, "invalid_published_snapshot")
            return row, value
    raise PlanTranslationError(409, "plan_publication_changed")


def _name_map(c):
    return {str(row["id"]): str(row["display_name"])
            for row in c.execute("""SELECT id,display_name FROM v2_food_library
                                      WHERE active=1""").fetchall()}


def _fields(plan, food_names):
    fields = []
    linked = 0
    deferred = 0

    def add(path, text, label, group, sensitive, field_kind):
        if not isinstance(text, str) or not text.strip():
            return
        fields.append({"field_path":path, "source_text":text.strip(),
                       "field_label":label, "group":group,
                       "field_kind":field_kind,
                       "sensitive":bool(sensitive)})
        if len(fields) > MAX_FIELDS:
            raise PlanTranslationError(413, "plan_translation_field_limit")

    for mi, meal in enumerate(plan.get("meals") or []):
        if not isinstance(meal, dict):
            continue
        meal_label = str(meal.get("name") or "Refeição")[:120]
        if plan.get("plan_type") == "Plano livre" and isinstance(meal.get("free_meal"), dict):
            add(f"meals/{mi}/free_meal/guidance", meal["free_meal"].get("guidance"),
                "Orientações da refeição livre", meal_label, True, "free_guidance")
        for oi, option in enumerate(meal.get("options") or []):
            if not isinstance(option, dict):
                continue
            prefix = f"meals/{mi}/options/{oi}"
            group = f"{meal_label} · Opção {oi + 1}"
            add(prefix + "/title", option.get("title"),
                "Título da opção", group, False, "option_title")
            for ni, note in enumerate(option.get("notes") or []):
                add(prefix + f"/notes/{ni}", note,
                    f"Nota de consumo do plano · {ni + 1}", group, True,
                    "individual_note")
            for fi, food in enumerate(option.get("foods") or []):
                if not isinstance(food, dict):
                    continue
                fpath = prefix + f"/foods/{fi}"
                if food.get("kind", "food") == "supplement":
                    add(fpath + "/label", food.get("label"),
                        f"Suplemento · texto {fi + 1}", group, True,
                        "supplement_label")
                else:
                    fid = str(food.get("id") or "")
                    text = food.get("display_name")
                    canon = food_names.get(fid)
                    if canon is not None and (
                            not isinstance(text, str) or not text.strip() or
                            text.strip() == canon.strip()):
                        linked += 1
                    if isinstance(text, str) and text.strip() and (
                            not canon or text.strip() != canon.strip()):
                        alternative = food.get("alternative_to") is not None
                        add(fpath + "/display_name", text,
                            (f"Alternativa personalizada · {fi + 1}" if alternative
                             else f"Apresentação personalizada · {fi + 1}"),
                            group, True,
                            "alternative_override" if alternative else "food_override")
                qty = food.get("display_quantity")
                if isinstance(qty, str) and qty.strip():
                    add(fpath + "/display_quantity", qty,
                        f"Quantidade apresentada · {fi + 1}", group, True,
                        "display_quantity")
    return fields, linked, deferred


def _existing(c, public_ref):
    return {r["field_path"]:r for r in c.execute("""
        SELECT field_path,source_hash,translated_text,status
        FROM v2_content_translations
        WHERE entity_kind='plan' AND entity_id=? AND language='en'
    """, ("pub:" + public_ref,)).fetchall()}


def _approved_titles(c):
    """Exact approved plan titles only; conflicting English versions are unusable.

    No notes, clinical text or custom food overrides enter this dictionary.
    This is read-only and never republishes a candidate automatically.
    """
    found = {}
    for row in c.execute("""
        SELECT field_path, source_hash, translated_text
        FROM v2_content_translations
        WHERE entity_kind='plan' AND language='en' AND status='approved'
          AND field_path LIKE ?
    """, ("meals/%/options/%/title",)).fetchall():
        if not _PATH.fullmatch(row["field_path"]) or not row["field_path"].endswith("/title"):
            continue
        found.setdefault(row["source_hash"], set()).add(row["translated_text"])
    return {source_hash: next(iter(values)) for source_hash, values in found.items()
            if len(values) == 1}


def _approved_quantities(c):
    """Unambiguous English from already approved plan presentation quantities."""
    found = {}
    for row in c.execute("""
        SELECT field_path,source_hash,translated_text
        FROM v2_content_translations
        WHERE entity_kind='plan' AND language='en' AND status='approved'
          AND field_path LIKE ?
    """, ("meals/%/options/%/foods/%/display_quantity",)).fetchall():
        path = row["field_path"]
        if not _PATH.fullmatch(path) or not path.endswith("/display_quantity"):
            continue
        found.setdefault(row["source_hash"], set()).add(row["translated_text"])
    return {source_hash:next(iter(values)) for source_hash,values in found.items()
            if len(values) == 1}


def _approved_food_names(c):
    """Unambiguous approved current food-library names, reused only as hints.

    Join canonical PT names to avoid stale translations and do not return IDs,
    athlete data, original plan fields or text to any public endpoint.
    """
    found = {}
    for row in c.execute("""
        SELECT f.display_name AS source_text,t.source_hash,t.translated_text
        FROM v2_content_translations t
        JOIN v2_food_library f ON f.id=t.entity_id
        WHERE t.entity_kind='food' AND t.field_path='display_name'
          AND t.language='en' AND t.status='approved' AND f.active=1
    """).fetchall():
        source = row["source_text"]
        english = row["translated_text"]
        if (not isinstance(source,str) or not isinstance(english,str) or
                _hash(source) != row["source_hash"] or not english.strip()):
            continue
        found.setdefault(_hash(source),set()).add(english)
    return {source_hash:next(iter(values)) for source_hash,values in found.items()
            if len(values)==1}


def _approved_supplement_names(c):
    """Approved exact supplement names, not doses or prescriptions."""
    found={}
    for row in c.execute("""
        SELECT s.name AS source_text,t.source_hash,t.translated_text
        FROM v2_content_translations t
        JOIN v2_supplement_library s ON s.id=t.entity_id
        WHERE t.entity_kind='supplement' AND t.field_path='name'
          AND t.language='en' AND t.status='approved'
    """).fetchall():
        source,english=row["source_text"],row["translated_text"]
        if (not isinstance(source,str) or not isinstance(english,str)
                or _hash(source)!=row["source_hash"] or not english.strip()):
            continue
        found.setdefault(_hash(source),set()).add(english)
    return {source_hash:next(iter(values)) for source_hash,values in found.items()
            if len(values)==1}


def _language_neutral_quantity(source):
    """Leave standard symbols untouched; preserve numeric notation exactly."""
    return bool(_PLAIN_QUANTITY.fullmatch(source.strip()))


def _quantity_hint(source):
    """Suggest only a structurally simple unit label (not a dose or clinical note)."""
    match = _PIECE_QUANTITY.fullmatch(source)
    if match is None:
        return None
    number, weight, unit = match.groups()
    singular = float(number.replace(",", ".")) == 1.0
    suggestion = number + (" unit" if singular else " units")
    if weight:
        suggestion += " / " + weight + " " + unit
    return suggestion if suggestion != source else None


def _safe_suggestion(field, approved_titles, approved_quantities=None,
                     approved_food_names=None, approved_supplement_names=None):
    source = field["source_text"]
    if field["field_kind"] == "option_title":
        candidate = approved_titles.get(_hash(source))
        origin = "approved_exact_title"
    elif field["field_kind"] in ("food_override", "alternative_override"):
        candidate = (approved_food_names or {}).get(_hash(source))
        origin = "approved_exact_food_name"
    elif field["field_kind"] == "supplement_label":
        candidate = (approved_supplement_names or {}).get(_hash(source))
        origin = "approved_exact_supplement_name"
    elif field["field_kind"] == "display_quantity":
        candidate = (approved_quantities or {}).get(_hash(source))
        origin = "approved_exact_quantity"
        if not candidate:
            candidate = _quantity_hint(source)
            origin = "simple_unit_rule"
        if not candidate and _language_neutral_quantity(source):
            candidate = source
            origin = "language_neutral_quantity"
    else:
        return None
    if (not candidate or _numbers(source) != _numbers(candidate)
            or _units(source) != _units(candidate)):
        return None
    return {"text": candidate, "origin": origin, "requires_review": True}


def _reuse_audit(c, items, published):
    """Anonymous counts only; no patient names, source text or plan snapshots."""
    titles = Counter()
    kinds = Counter()
    coverage = {kind:{"approved":0,"pending":0,"missing":0,"outdated":0}
                for kind in ("option_title", "individual_note", "display_quantity",
                             "alternative_override", "food_override", "supplement_label", "free_guidance")}
    eligible_title_hints = 0
    eligible_unit_hints = 0
    approved_library = {}
    for row in c.execute("""
        SELECT entity_id,source_hash FROM v2_content_translations
        WHERE entity_kind='food' AND field_path='display_name'
          AND language='en' AND status='approved'
    """).fetchall():
        approved_library[str(row["entity_id"])] = row["source_hash"]
    food_names = _name_map(c)
    accepted_titles = _approved_titles(c)
    accepted_quantities = _approved_quantities(c)
    accepted_food_names = _approved_food_names(c)
    accepted_supplements = _approved_supplement_names(c)
    reusable_overrides = 0
    approved_linked = 0
    for row in published:
        try:
            snapshot = json.loads(row["snapshot_json"])
        except (TypeError, ValueError):
            continue
        if not isinstance(snapshot, dict):
            continue
        fields, _, _ = _fields(snapshot, food_names)
        ref = _ref(row["draft_id"], row["snapshot_json"])
        states = _existing(c, ref)
        for field in fields:
            kind = field["field_kind"]
            kinds[kind] += 1
            field_status = _status(field, states.get(field["field_path"]))
            coverage[kind][field_status] += 1
            if kind == "option_title":
                titles[field["source_text"]] += 1
            if field_status != "missing":
                continue
            suggestion = _safe_suggestion(
                field, accepted_titles, accepted_quantities,
                accepted_food_names, accepted_supplements)
            if suggestion and suggestion["origin"] == "approved_exact_food_name":
                reusable_overrides += 1
            if suggestion and suggestion["origin"] == "approved_exact_title":
                eligible_title_hints += 1
            if suggestion and suggestion["origin"] == "simple_unit_rule":
                eligible_unit_hints += 1
        for meal in snapshot.get("meals") or []:
            if not isinstance(meal, dict):
                continue
            for option in meal.get("options") or []:
                if not isinstance(option, dict):
                    continue
                for food in option.get("foods") or []:
                    if not isinstance(food, dict) or food.get("kind", "food") != "food":
                        continue
                    fid = str(food.get("id") or "")
                    canonical = food_names.get(fid)
                    override = food.get("display_name")
                    if (canonical is not None
                            and (not isinstance(override, str) or not override.strip()
                                 or override.strip() == canonical.strip())
                            and approved_library.get(fid) == _hash(canonical)):
                        approved_linked += 1
    coverage_totals = {
        state:sum(counts[state] for counts in coverage.values())
        for state in ("approved","pending","missing","outdated")
    }
    return {
        "coverage_by_kind": coverage,
        "coverage_totals": coverage_totals,
        "coverage_scope": "published_plan_fields_only_excludes_library_references",
        "published_versions": len(items),
        "visible_text_fields": sum(item["field_count"] for item in items),
        "linked_food_references": sum(item["linked_food_count"] for item in items),
        "approved_library_food_references": approved_linked,
        "option_title_occurrences": sum(titles.values()),
        "distinct_option_titles": len(titles),
        "repeated_option_title_occurrences": sum(count-1 for count in titles.values()),
        "approved_title_suggestions": eligible_title_hints,
        "simple_unit_suggestions": eligible_unit_hints,
        "approved_library_name_suggestions": reusable_overrides,
        "alternative_overrides": kinds["alternative_override"],
        "other_food_overrides": kinds["food_override"],
        "individual_notes": kinds["individual_note"],
        "free_guidance": kinds["free_guidance"],
        "supplement_labels": kinds["supplement_label"],
        "display_quantities": kinds["display_quantity"],
        "policy": "counts_only_no_auto_match_no_auto_approval"
    }


def _status(field, row):
    if row is None:
        return "missing"
    if row["source_hash"] != _hash(field["source_text"]):
        return "outdated"
    return row["status"] if row["status"] in ("pending", "approved") else "missing"


def _summary(c, row, value, names):
    public_ref = _ref(row["draft_id"], row["snapshot_json"])
    fields, linked, _ = _fields(value, names)
    existing = _existing(c, public_ref)
    status = {"missing":0, "pending":0, "approved":0, "outdated":0}
    for f in fields:
        status[_status(f, existing.get(f["field_path"]))] += 1
    return {
        "publication_ref":public_ref, "plan_type":str(row["plan_type"]),
        # Shown only to authenticated admins; never written to export or URL.
        "player_label":str(value.get("player_name") or ""),
        "state":str(row["state"]), "published_at":int(row["published_at"]),
        "field_count":len(fields), "linked_food_count":linked,
        "statuses":status
    }


def _publication_summaries(c, rows):
    names = _name_map(c)
    items = []
    for row in rows:
        try:
            value = json.loads(row["snapshot_json"])
            if not isinstance(value, dict):
                continue
            items.append(_summary(c, row, value, names))
        except (TypeError, ValueError):
            continue
    return items


def publication_summaries(c, actor):
    """Per-plan field counts and states only (used by the overview, without the reuse audit)."""
    admin._admin(c, actor)
    return _publication_summaries(c, _rows(c))


def list_publications(c, actor):
    admin._admin(c, actor)
    rows = _rows(c)
    items = _publication_summaries(c, rows)
    return {"language":"en", "items":items, "total":len(items),
            "reuse_audit":_reuse_audit(c,items,rows),
            "scope":"published_versions_only", "csv_export":False}


def preview_draft(c, actor, draft_id):
    """Private read-only preview of exactly the current published draft."""
    admin._admin(c, actor)
    if not isinstance(draft_id, str) or not draft_id or len(draft_id) > 256:
        raise PlanTranslationError(400, "invalid_plan_draft")
    row = c.execute("""SELECT p.draft_id,p.plan_type,p.snapshot_json,p.published_at,
        p.state,d.content AS draft_content
        FROM v2_food_plan_editor_publications p
        JOIN v2_food_plan_drafts d ON d.id=p.draft_id
        WHERE p.draft_id=? AND p.state='published'""", (draft_id,)).fetchone()
    if row is None:
        raise PlanTranslationError(404, "plan_publication_not_found")
    from food_plan_publications_v2 import _canonical
    import app_content_i18n_v2 as reader
    if _canonical(row["draft_content"]) != _canonical(row["snapshot_json"]):
        raise PlanTranslationError(409, "plan_publication_changed")
    snapshot = json.loads(row["snapshot_json"])
    kind = row["plan_type"]
    ids = {str(f.get("id")) for m in snapshot.get("meals", [])
           for o in m.get("options", []) for f in o.get("foods", [])
           if f.get("kind") != "supplement" and f.get("id")}
    library = {k: {"display_name": v} for k,v in _name_map(c).items() if k in ids}
    entries = {kind: {"content": snapshot, "draft_id": draft_id,
                      "snapshot_json": row["snapshot_json"]}}
    localised, english_library = reader.localise_published_plans(
        c, entries, library, language="en", admin_preview=True)
    return {"draft_id": draft_id, "publication_ref": _ref(draft_id,row["snapshot_json"]),
            "plan_type": kind, "source_meals": snapshot["meals"],
            "meals": localised[kind]["content"]["meals"],
            "food_names": {k:v["display_name"] for k,v in english_library.items()}}


def inspect_draft(c, actor, draft_id):
    """Resolve the current immutable publication of this exact editor draft."""
    admin._admin(c, actor)
    if not isinstance(draft_id, str) or not draft_id or len(draft_id) > 256:
        raise PlanTranslationError(400, "invalid_plan_draft")
    row = c.execute("""SELECT draft_id, snapshot_json
        FROM v2_food_plan_editor_publications
        WHERE draft_id=? AND state IN ('published','transitional')""",
        (draft_id,)).fetchone()
    if row is None:
        raise PlanTranslationError(404, "plan_publication_not_found")
    return inspect(c, actor, _ref(row["draft_id"], row["snapshot_json"]))


def inspect(c, actor, public_ref):
    admin._admin(c, actor)
    row, value = _load(c, public_ref)
    fields, linked, _ = _fields(value, _name_map(c))
    existing = _existing(c, public_ref)
    approved_titles = _approved_titles(c)
    approved_quantities = _approved_quantities(c)
    approved_food_names = _approved_food_names(c)
    approved_supplements = _approved_supplement_names(c)
    displayed = []
    for f in fields:
        candidate = existing.get(f["field_path"])
        state = _status(f, candidate)
        displayed.append({**f, "status":state,
                          "source_hash":_hash(f["source_text"]),
                          "translated_text":candidate["translated_text"] if candidate else "",
                          "candidate_hash":_hash(candidate["translated_text"]) if candidate else None,
                          "suggestion":_safe_suggestion(
                              f, approved_titles, approved_quantities,
                              approved_food_names, approved_supplements)
                                       if state == "missing" else None})
    return {"publication":_summary(c,row,value,_name_map(c)),
            "fields":displayed,
            "policy":"manual_private_review_no_csv_no_external_api",
            "linked_food_count":linked}


def _check_body(body, keys):
    if not isinstance(body, dict) or set(body) != set(keys):
        raise PlanTranslationError(400, "invalid_plan_translation_payload")
    public_ref, field_path = body.get("publication_ref"), body.get("field_path")
    if (not isinstance(public_ref, str) or not _REF.fullmatch(public_ref) or
            not isinstance(field_path, str) or not _PATH.fullmatch(field_path)):
        raise PlanTranslationError(400, "invalid_plan_translation_field")
    return public_ref, field_path


def _source(c, public_ref, field_path):
    _, plan = _load(c, public_ref)
    fields, _, _ = _fields(plan, _name_map(c))
    field = next((f for f in fields if f["field_path"] == field_path), None)
    if field is None:
        raise PlanTranslationError(400, "invalid_plan_translation_field")
    return field


def _numbers(text):
    return [_n.replace(",", ".") for _n in _NUMBER.findall(text)]


def _units(text):
    return sorted(m.group().lower() for m in _UNIT.finditer(text))


def propose(c, actor, body):
    actor_id = admin._admin(c, actor)
    public_ref, field_path = _check_body(body, (
        "publication_ref", "field_path", "expected_source_hash", "translated_text"))
    field = _source(c, public_ref, field_path)
    translated = body["translated_text"]
    if (body["expected_source_hash"] != _hash(field["source_text"])
            or not isinstance(translated, str) or not translated.strip()):
        raise PlanTranslationError(409, "plan_translation_source_changed")
    if _numbers(field["source_text"]) != _numbers(translated):
        raise PlanTranslationError(400, "plan_translation_numbers_changed")
    if _units(field["source_text"]) != _units(translated):
        raise PlanTranslationError(400, "plan_translation_units_changed")
    result = store.submit(c, entity_kind="plan", entity_id="pub:" + public_ref,
                          field_path=field_path, source_text=field["source_text"],
                          translated_text=translated, actor_id=actor_id)
    return {**result, "publication_ref":public_ref, "field_path":field_path}


def approve(c, actor, body):
    actor_id = admin._admin(c, actor)
    public_ref, field_path = _check_body(body, (
        "publication_ref", "field_path",
        "expected_source_hash", "expected_candidate_hash"))
    field = _source(c, public_ref, field_path)
    if body["expected_source_hash"] != _hash(field["source_text"]):
        raise PlanTranslationError(409, "plan_translation_source_changed")
    result = store.approve(c, entity_kind="plan", entity_id="pub:" + public_ref,
                           field_path=field_path, source_text=field["source_text"],
                           reviewer_id=actor_id,
                           expected_candidate_hash=body["expected_candidate_hash"])
    return {**result, "publication_ref":public_ref, "field_path":field_path}



def save_approved(c, actor, body):
    """Explicitly reviewed fields only; conditional writes and atomic audit."""
    actor_id = admin._admin(c, actor)
    if (not isinstance(body, dict) or set(body) != {"publication_ref", "rows"}
            or not isinstance(body["publication_ref"], str)
            or not _REF.fullmatch(body["publication_ref"])
            or not isinstance(body["rows"], list) or not 1 <= len(body["rows"]) <= 100):
        raise PlanTranslationError(400, "invalid_plan_translation_payload")
    ref = body["publication_ref"]
    seen = set()
    try:
        for entry in body["rows"]:
            if (not isinstance(entry, dict) or set(entry) != {
                    "field_path", "expected_source_hash", "expected_candidate_hash",
                    "expected_status", "translated_text"}):
                raise PlanTranslationError(400, "invalid_plan_translation_payload")
            path = entry["field_path"]
            if not isinstance(path, str) or not _PATH.fullmatch(path) or path in seen:
                raise PlanTranslationError(400, "invalid_plan_translation_field")
            seen.add(path)
            field = _source(c, ref, path)
            source = field["source_text"]
            digest = _hash(source)
            text = entry["translated_text"]
            if entry["expected_source_hash"] != digest:
                raise PlanTranslationError(409, "plan_translation_source_changed")
            if not isinstance(text, str) or not 1 <= len(text.strip()) <= 10000:
                raise PlanTranslationError(400, "invalid_translation_text")
            text = text.strip()
            if _numbers(source) != _numbers(text) or _units(source) != _units(text):
                raise PlanTranslationError(400, "plan_translation_numbers_or_units_changed")
            previous = _existing(c, ref).get(path)
            if (entry["expected_candidate_hash"] != (_hash(previous["translated_text"]) if previous else None)
                    or entry["expected_status"] != _status(field, previous)):
                raise PlanTranslationError(409, "translation_changed_during_review")
            key = ("plan", "pub:" + ref, path, "en")
            now = int(time.time())
            if previous is None:
                changed = c.execute("""INSERT INTO v2_content_translations
                    (entity_kind,entity_id,field_path,language,source_hash,translated_text,
                     status,updated_at,updated_by,approved_at,approved_by)
                    VALUES (?,?,?,?,?,?,'pending',?,?,NULL,NULL)
                    ON CONFLICT (entity_kind,entity_id,field_path,language) DO NOTHING
                    RETURNING entity_id""", (*key,digest,text,now,actor_id)).fetchone()
                if changed is None:
                    raise PlanTranslationError(409, "translation_changed_during_review")
                store._history(c,key,digest,text,"submitted",actor_id,now)
            elif previous["source_hash"] != digest or previous["translated_text"] != text:
                changed = c.execute("""UPDATE v2_content_translations
                    SET source_hash=?,translated_text=?,status='pending',updated_at=?,
                        updated_by=?,approved_at=NULL,approved_by=NULL
                    WHERE entity_kind=? AND entity_id=? AND field_path=? AND language=?
                    AND source_hash=? AND translated_text=? AND status=?""",
                    (digest,text,now,actor_id,*key,previous["source_hash"],
                     previous["translated_text"],previous["status"]))
                if changed.rowcount != 1:
                    raise PlanTranslationError(409, "translation_changed_during_review")
                store._history(c,key,digest,text,"submitted",actor_id,now)
            else:
                # Lock the exact reviewed candidate through the approval transaction.
                changed = c.execute("""UPDATE v2_content_translations SET status=status
                    WHERE entity_kind=? AND entity_id=? AND field_path=? AND language=?
                    AND source_hash=? AND translated_text=? AND status=?""",
                    (*key,digest,text,previous["status"]))
                if changed.rowcount != 1:
                    raise PlanTranslationError(409, "translation_changed_during_review")
            store.approve(c,entity_kind="plan",entity_id=key[1],field_path=path,
                          source_text=source,reviewer_id=actor_id,
                          expected_candidate_hash=_hash(text))
        _load(c, ref)
    except Exception:
        c.rollback()
        raise
    return {"status":"approved","approved":len(seen)}


# Generic food display overrides can be shortlisted for admin-reviewed CSV.
# Personal alternatives and supplement prescriptions stay private.
_COMMON_KINDS = {"option_title", "display_quantity", "individual_note",
                 "food_override"}
MAX_COMMON_BATCH = 100


def _group_identity(field, plan):
    kind = field["field_kind"]
    if kind not in _COMMON_KINDS:
        return None
    if kind == "display_quantity" and not _quantity_candidate(
            {"field_kind":kind, "source_text":field["source_text"]}):
        return None
    if kind == "food_override" and not _food_override_candidate(
            {"field_kind":kind, "source_text":field["source_text"]}):
        return None
    context = ""
    if kind in ("option_title", "individual_note"):
        suffix = "title" if kind == "option_title" else r"notes/\d+"
        match = re.match(r"^meals/(\d+)/options/\d+/" + suffix + r"$",
                         field["field_path"])
        if match is None:
            return None
        meal_index = int(match.group(1))
        try:
            context = str(plan["meals"][meal_index].get("name") or "").strip()
        except (IndexError, TypeError, AttributeError):
            return None
        if not context:
            return None
        if kind == "individual_note" and not _plan_note_candidate(
                {"field_kind":kind,"source_text":field["source_text"],
                 "meal_context":context}):
            return None
    key = _hash(kind + "\0" + context + "\0" + field["source_text"])
    return key, kind, context


def _common_groups(c):
    """Admin-only, contextual groups. No athlete identifiers in the response."""
    rows = _rows(c)
    names = _name_map(c)
    approved = _approved_titles(c)
    quantities = _approved_quantities(c)
    names_en = _approved_food_names(c)
    groups = {}
    for publication in rows:
        try:
            plan = json.loads(publication["snapshot_json"])
        except (ValueError, TypeError):
            continue
        if not isinstance(plan, dict) or not isinstance(plan.get("meals"), list):
            continue
        publication_ref = _ref(publication["draft_id"], publication["snapshot_json"])
        fields, _, _ = _fields(plan, names)
        existing = _existing(c, publication_ref)
        for field in fields:
            identity = _group_identity(field, plan)
            if identity is None:
                continue
            key, kind, context = identity
            group = groups.setdefault(key, {
                "group_id": key, "field_kind":kind, "meal_context":context,
                "source_hash":_hash(field["source_text"]),
                "source_text":field["source_text"], "total":0,
                "missing":[], "pending_count":0, "approved_count":0,
                "outdated_count":0, "suggestion":None,
            })
            group["total"] += 1
            state = _status(field, existing.get(field["field_path"]))
            if state == "missing":
                group["missing"].append({
                    "publication_ref":publication_ref,
                    "draft_id":publication["draft_id"],
                    "field_path":field["field_path"],
                    "source_hash":_hash(field["source_text"]),
                })
            else:
                group[state + "_count"] += 1
            if group["suggestion"] is None:
                group["suggestion"] = _safe_suggestion(
                    field, approved, quantities, names_en)
    return groups



def _common_stage_map(c):
    return {str(r["entity_id"]):r for r in c.execute("""
        SELECT entity_id,source_hash,translated_text,status
        FROM v2_content_translations
        WHERE entity_kind='plan_common' AND field_path='text' AND language='en'
    """).fetchall()}


# This narrow screen rejects obvious identifiers and medical instructions.
# It is not a guarantee of anonymisation: the private UI REQUIRES explicit
# human screening of every candidate before any unique-title CSV is saved.
_SENSITIVE_SINGLE_TITLE = re.compile(
    r"(?:https?://|www\.|@|\b\d{8,}\b|"
    r"\b(?:alergia|intoler[aâ]ncia|diabet\w*|insulina|medica[çc][aã]o|"
    r"medicamento\w*|doen[çc]a\w*|hipertens\w*|les[aã]o|"
    r"diagn[oó]stico\w*|patologia\w*|prescri[çc][aã]o|"
    r"confidencial|paciente|atleta|jogador\w*)\b)", re.I)


def _single_title_candidate(group):
    if group["field_kind"] != "option_title" or group["total"] != 1:
        return False
    original, context = group["source_text"], group["meal_context"]
    return (bool(original.strip()) and bool(context.strip())
            and len(original) <= 160 and len(context) <= 80
            and all(ch.isprintable() for ch in original + context)
            and _SENSITIVE_SINGLE_TITLE.search(original + " " + context) is None)


def _plan_note_candidate(group):
    """Conservatively shortlist consumption notes; human screening still required.

    This only applies to note entries from published plan options. No IDs,
    food overrides, supplement prescriptions or raw snapshots are shared.
    """
    if group["field_kind"] != "individual_note":
        return False
    source, context = group["source_text"], group["meal_context"]
    return (bool(source.strip()) and bool(context.strip())
            and len(source) <= 700 and len(context) <= 80
            and all(ch.isprintable() or ch in "\n\r\t" for ch in source)
            and all(ch.isprintable() for ch in context)
            and _SENSITIVE_SINGLE_TITLE.search(source + " " + context) is None
            and re.search(r"\b(?:tomar|dose|dosagem|comprimidos?|c[aá]psulas?)\s*\d",
                          source, re.I) is None)


def _food_override_candidate(group):
    """Shortlist generic food presentation names; review before any CSV export.

    These are not alternatives or supplement prescription labels. A limited
    pattern screen is deliberately complemented by mandatory private manual
    selection, and never claims PII-free certainty.
    """
    if group["field_kind"] != "food_override":
        return False
    source = group["source_text"]
    return (bool(source.strip()) and len(source) <= 160
            and all(ch.isprintable() for ch in source)
            and _SENSITIVE_SINGLE_TITLE.search(source) is None
            and re.search(
                r"\b(?:tomar|dosagem|comprimidos?|c[aá]psulas?|"
                r"receitar|prescri[çc][aã]o|suplemento\w*|"
                r"creatina|cafe[ií]na|insulina|medicamento\w*)\b",
                source, re.I) is None)


def _quantity_candidate(group):
    """Generic plan display quantities only, with privacy screening and review.

    Rejects probable identifiers, medical language and dose instructions.
    Shortlisting is not proof of anonymisation: the admin reviews all rows.
    """
    if group["field_kind"] != "display_quantity":
        return False
    source = group["source_text"]
    return (bool(source.strip()) and len(source) <= 160
            and all(ch.isprintable() for ch in source)
            and _SENSITIVE_SINGLE_TITLE.search(source) is None
            and re.search(
                r"\b(?:tomar|dosagem|prescrever|comprimidos?|c[aá]psulas?|"
                r"creatina|cafe[ií]na|medicamento\w*|suplemento\w*)\b",
                source, re.I) is None)


def _csv_eligible(group):
    # Free text is screened conservatively, then explicitly reviewed by an
    # admin before local browser export. Never assumes a note is clinical.
    return (_quantity_candidate(group) or _food_override_candidate(group) or
            (group["field_kind"] == "option_title" and group["total"] >= 2) or
            _single_title_candidate(group) or _plan_note_candidate(group))


def _missing_stamp(targets):
    return _hash(json.dumps(
        [(r["publication_ref"],r["field_path"],r["source_hash"])
         for r in targets], separators=(",", ":"), ensure_ascii=False))


def common_preview(c, actor):
    admin._admin(c, actor)
    groups = _common_groups(c)
    stages = _common_stage_map(c)
    items = []
    for group in groups.values():
        targets = sorted(group["missing"],
                         key=lambda r:(r["publication_ref"],r["field_path"]))
        if not targets:
            continue
        stamp = _missing_stamp(targets)
        stage = stages.get(group["group_id"])
        if stage is not None and stage["source_hash"] != group["source_hash"]:
            stage = None
        items.append({
            "group_id":group["group_id"], "field_kind":group["field_kind"],
            "meal_context":group["meal_context"],
            "source_hash":group["source_hash"],
            "source_text":group["source_text"],
            "occurrences":group["total"], "missing_count":len(targets),
            "pending_count":group["pending_count"],
            "approved_count":group["approved_count"],
            "outdated_count":group["outdated_count"],
            "expected_group_hash":stamp,
            "suggestion":group["suggestion"], "batch_limit":MAX_COMMON_BATCH,
            "csv_eligible":_csv_eligible(group),
            "single_title_candidate":_single_title_candidate(group),
            "plan_note_candidate":_plan_note_candidate(group),
            "quantity_candidate":_quantity_candidate(group),
            "food_override_candidate":_food_override_candidate(group),
            "quantity_neutral":(group["field_kind"] == "display_quantity"
                                and _language_neutral_quantity(group["source_text"])),
            "imported_status":stage["status"] if stage else None,
            "imported_text":stage["translated_text"] if stage else None,
            "expected_stage_hash":_hash(stage["translated_text"]) if stage else "",
        })
    items.sort(key=lambda item:(-item["missing_count"],
                                item["field_kind"],item["source_text"].casefold()))
    return {"items":items, "total_groups":len(items),
            "policy":"admin_private_screened_food_names_quantities_notes_no_auto_approval",
            "max_batch":MAX_COMMON_BATCH}



def import_common(c, actor, body):
    """Store up to 100 CSV proposals as plan_common, not as plan approvals.

    Data are limited to grouped titles, presentation units and screened
    consumption notes. Nothing modifies a plan or approves during import.
    """
    actor_id = admin._admin(c, actor)
    if (not isinstance(body, dict) or set(body) != {"rows"} or
            not isinstance(body["rows"], list) or not 1 <= len(body["rows"]) <= 100):
        raise PlanTranslationError(400, "invalid_common_import")
    groups = _common_groups(c)
    stages = _common_stage_map(c)
    pending = []
    seen = set()
    skipped = 0
    for row in body["rows"]:
        expected = {"group_id","source_hash","expected_group_hash",
                    "expected_stage_hash","translated_text"}
        if not isinstance(row, dict) or set(row) != expected:
            raise PlanTranslationError(400, "invalid_common_import")
        group_id = row.get("group_id")
        if not isinstance(group_id, str) or not _REF.fullmatch(group_id) or group_id in seen:
            raise PlanTranslationError(400, "invalid_common_import")
        seen.add(group_id)
        group = groups.get(group_id)
        if group is None or not _csv_eligible(group):
            raise PlanTranslationError(409, "common_import_group_changed")
        if row.get("source_hash") != group["source_hash"]:
            raise PlanTranslationError(409, "common_import_source_changed")
        targets = sorted(group["missing"],
                         key=lambda item:(item["publication_ref"], item["field_path"]))
        if not targets or row.get("expected_group_hash") != _missing_stamp(targets):
            raise PlanTranslationError(409, "common_import_group_changed")
        stage = stages.get(group_id)
        if stage is not None and stage["source_hash"] != group["source_hash"]:
            raise PlanTranslationError(409, "common_import_source_changed")
        stage_hash = _hash(stage["translated_text"]) if stage else ""
        if row.get("expected_stage_hash") != stage_hash:
            raise PlanTranslationError(409, "common_import_proposal_changed")
        translated = row.get("translated_text")
        if not isinstance(translated, str) or not 1 <= len(translated.strip()) <= 10000:
            raise PlanTranslationError(400, "invalid_common_translation")
        translated = translated.strip()
        if _numbers(translated) != _numbers(group["source_text"]):
            raise PlanTranslationError(400, "plan_translation_numbers_changed")
        if _units(translated) != _units(group["source_text"]):
            raise PlanTranslationError(400, "plan_translation_units_changed")
        if stage is not None and stage["status"] == "approved" and translated != stage["translated_text"]:
            raise PlanTranslationError(409, "common_import_approved_locked")
        if stage is not None and translated == stage["translated_text"]:
            skipped += 1
            continue
        pending.append((group_id, group["source_text"], translated, stage))
    try:
        for group_id, original, translated, stage in pending:
            now = int(time.time())
            source_hash = _hash(original)
            if stage is None:
                inserted = c.execute("""
                    INSERT INTO v2_content_translations
                        (entity_kind,entity_id,field_path,language,source_hash,
                         translated_text,status,updated_at,updated_by,approved_at,approved_by)
                    VALUES('plan_common',?,'text','en',?,?,'pending',?,?,NULL,NULL)
                    ON CONFLICT (entity_kind,entity_id,field_path,language) DO NOTHING
                    RETURNING entity_id
                """, (group_id,source_hash,translated,now,actor_id)).fetchone()
            else:
                inserted = c.execute("""
                    UPDATE v2_content_translations
                    SET translated_text=?,status='pending',updated_at=?,updated_by=?,
                        approved_at=NULL,approved_by=NULL
                    WHERE entity_kind='plan_common' AND entity_id=?
                      AND field_path='text' AND language='en'
                      AND status='pending' AND source_hash=? AND translated_text=?
                    RETURNING entity_id
                """, (translated,now,actor_id,group_id,
                      source_hash,stage["translated_text"])).fetchone()
            if inserted is None:
                raise PlanTranslationError(409, "common_import_proposal_changed")
            store._history(c,("plan_common",group_id,"text","en"),source_hash,
                           translated,"submitted",actor_id,now)
    except Exception:
        c.rollback()
        raise
    return {"imported":len(pending), "unchanged":skipped,
            "status":"pending", "approved":0}


def approve_common(c, actor, body):
    """One explicit review of identical source+context approves <=100 positions.

    Pre-existing pending/approved/outdated rows are never overwritten.
    All newly created submissions and approvals share the same transaction.
    The WSGI caller commits only after a successful response.
    """
    actor_id = admin._admin(c, actor)
    expected = {"group_id", "source_hash", "expected_group_hash",
                "translated_text", "acknowledged"}
    if (not isinstance(body, dict) or set(body) != expected
            or body.get("acknowledged") is not True
            or not isinstance(body.get("group_id"), str)
            or not _REF.fullmatch(body["group_id"])
            or not isinstance(body.get("source_hash"), str)
            or not _REF.fullmatch(body["source_hash"])
            or not isinstance(body.get("expected_group_hash"), str)
            or not _REF.fullmatch(body["expected_group_hash"])
            or not isinstance(body.get("translated_text"), str)
            or not 1 <= len(body["translated_text"].strip()) <= 10000):
        raise PlanTranslationError(400,"invalid_common_review")
    groups = _common_groups(c)
    group = groups.get(body["group_id"])
    if (group is None or not _csv_eligible(group) or
            group["source_hash"] != body["source_hash"]):
        raise PlanTranslationError(409,"common_translation_changed")
    targets = sorted(group["missing"],
                     key=lambda r:(r["publication_ref"],r["field_path"]))
    stamp = _hash(json.dumps(
        [(r["publication_ref"],r["field_path"],r["source_hash"])
         for r in targets], separators=(",", ":"), ensure_ascii=False))
    if not targets or stamp != body["expected_group_hash"]:
        raise PlanTranslationError(409,"common_translation_changed")
    candidate = body["translated_text"].strip()
    stage = _common_stage_map(c).get(group["group_id"])
    if stage is not None:
        if (stage["source_hash"] != group["source_hash"]
                or stage["translated_text"] != candidate):
            raise PlanTranslationError(409,"common_import_proposal_changed")
    source = group["source_text"]
    if _numbers(candidate) != _numbers(source):
        raise PlanTranslationError(400,"plan_translation_numbers_changed")
    if _units(candidate) != _units(source):
        raise PlanTranslationError(400,"plan_translation_units_changed")
    try:
        if stage is not None and stage["status"] == "pending":
            store.approve(c, entity_kind="plan_common",entity_id=group["group_id"],
                          field_path="text",source_text=source,reviewer_id=actor_id,
                          expected_candidate_hash=_hash(candidate))
        for target in targets[:MAX_COMMON_BATCH]:
            # Fail closed if this publication was replaced after preview.
            field = _source(c,target["publication_ref"],target["field_path"])
            if (field["field_kind"] != group["field_kind"] or
                    _hash(field["source_text"]) != group["source_hash"]):
                raise PlanTranslationError(409,"common_translation_changed")
            # Conditional insert prevents replacing an approval or pending
            # translation created concurrently by another administrator.
            key = ("plan", "pub:" + target["publication_ref"],
                   target["field_path"], "en")
            import time
            now = int(time.time())
            inserted = c.execute("""
                INSERT INTO v2_content_translations
                    (entity_kind,entity_id,field_path,language,source_hash,
                     translated_text,status,updated_at,updated_by,approved_at,approved_by)
                VALUES (?,?,?,?,?,?,'pending',?,?,NULL,NULL)
                ON CONFLICT (entity_kind,entity_id,field_path,language) DO NOTHING
                RETURNING entity_id
            """, (*key, target["source_hash"], candidate, now, actor_id)).fetchone()
            if inserted is None:
                raise PlanTranslationError(409,"common_translation_changed")
            store._history(c,key,target["source_hash"],candidate,
                           "submitted",actor_id,now)
            store.approve(c, entity_kind="plan",entity_id=key[1],
                          field_path=key[2],source_text=field["source_text"],
                          reviewer_id=actor_id,
                          expected_candidate_hash=_hash(candidate))
    except (PlanTranslationError,ValueError,LookupError,PermissionError):
        c.rollback()
        raise
    except Exception:
        c.rollback()
        raise PlanTranslationError(503,"common_translation_unavailable") from None
    return {"approved":min(len(targets),MAX_COMMON_BATCH),
            "remaining":max(0,len(targets)-MAX_COMMON_BATCH),
            "status":"approved", "group_id":body["group_id"]}



def history(c, actor, public_ref, field_path):
    admin._admin(c, actor)
    if not isinstance(field_path, str) or not _PATH.fullmatch(field_path):
        raise PlanTranslationError(400, "invalid_plan_translation_field")
    _source(c, public_ref, field_path)
    return {"history":store.history(c, entity_kind="plan", entity_id="pub:" + public_ref,
                                   field_path=field_path, limit=50)}
