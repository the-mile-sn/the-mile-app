"""Histórico de publicações dos planos com resumo automático (29/12/2026, canvas aprovado).

Em cada publicação compara a versão nova com a que estava publicada e guarda, em português, o que
mudou: refeições e opções acrescentadas ou retiradas, alimentos acrescentados ou retirados, quantidades
alteradas e as kcal do dia (antes → depois). Regras fixas, sem IA. Só acrescenta linhas; não toca na
publicação nem no que o jogador vê. As publicações anteriores a esta alteração não têm resumo.
"""
import json
import uuid

MAX_NAMES = 2


def initialize(c):
    c.executescript("""
    CREATE TABLE IF NOT EXISTS v2_food_plan_publication_log (
        id TEXT PRIMARY KEY,
        draft_id TEXT NOT NULL,
        athlete_id TEXT NOT NULL,
        plan_type TEXT NOT NULL,
        published_at BIGINT NOT NULL,
        summary TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS v2_food_plan_publication_log_by_athlete
        ON v2_food_plan_publication_log(athlete_id, published_at);
    """)


def _library(c):
    rows = c.execute("SELECT id,display_name,variant,edible_fraction,kcal,protein_g,carbs_g,fat_g "
                     "FROM v2_food_library").fetchall()
    return {r["id"]: dict(r) for r in rows}


def _day_kcal(plan, library):
    from food_plan_calendar_bridge_v2 import option_values
    total = 0.0
    for meal in plan.get("meals") or []:
        options = meal.get("options") or []
        if not options:
            continue
        values = [option_values(o, library)[0]["kcal"] for o in options]
        total += sum(values) / len(values)
    return round(total)


def _meal_name(meal):
    name = str(meal.get("name") or "").strip()
    return {"Intermédia": "Pequeno almoço / lanche", "Principal": "Almoço / jantar"}.get(name, name) or "Refeição"


def _option_name(option, index):
    return str(option.get("title") or "").strip() or ("Opção " + str(index + 1))


def _food_name(food, library):
    if food.get("kind") == "supplement":
        return str(food.get("label") or "Suplemento")
    ref = library.get(food.get("id")) or {}
    return str(food.get("display_name") or ref.get("display_name") or "Alimento")


def _names(items):
    shown = ", ".join(items[:MAX_NAMES])
    return shown + (" e mais " + str(len(items) - MAX_NAMES) if len(items) > MAX_NAMES else "")


def _count(n, one, many):
    return str(n) + " " + (one if n == 1 else many)


def summarize(previous, current, library):
    """Resumo em português do que mudou de ``previous`` (ou None) para ``current``."""
    kcal = _day_kcal(current, library)
    meals = current.get("meals") or []
    if previous is None:
        options = sum(len(m.get("options") or []) for m in meals)
        return " · ".join(["plano criado", _count(len(meals), "refeição", "refeições") + ", " +
                           _count(options, "opção", "opções"), str(kcal) + " kcal"])
    parts = []
    before = {_meal_name(m): m for m in previous.get("meals") or []}
    after = {_meal_name(m): m for m in meals}
    added_meals = [n for n in after if n not in before]
    removed_meals = [n for n in before if n not in after]
    if added_meals:
        parts.append("+" + _count(len(added_meals), "refeição", "refeições") + " (" + _names(added_meals) + ")")
    if removed_meals:
        parts.append("−" + _count(len(removed_meals), "refeição", "refeições") + " (" + _names(removed_meals) + ")")
    quantities = 0
    for name, meal in after.items():
        old = before.get(name)
        if not old:
            continue
        new_opts, old_opts = meal.get("options") or [], old.get("options") or []
        if len(new_opts) > len(old_opts):
            extra = [_option_name(o, i) for i, o in enumerate(new_opts)][len(old_opts):]
            parts.append("+" + _count(len(extra), "opção", "opções") + " em " + name.lower() + " (" + _names(extra) + ")")
        elif len(new_opts) < len(old_opts):
            gone = [_option_name(o, i) for i, o in enumerate(old_opts)][len(new_opts):]
            parts.append("−" + _count(len(gone), "opção", "opções") + " em " + name.lower() + " (" + _names(gone) + ")")
        added_foods, removed_foods = [], []
        for new, old_opt in zip(new_opts, old_opts):
            old_foods = {(f.get("kind", "food"), f.get("id"), f.get("label")): f for f in old_opt.get("foods") or []}
            new_foods = {(f.get("kind", "food"), f.get("id"), f.get("label")): f for f in new.get("foods") or []}
            added_foods += [_food_name(f, library) for k, f in new_foods.items() if k not in old_foods]
            removed_foods += [_food_name(f, library) for k, f in old_foods.items() if k not in new_foods]
            quantities += sum(1 for k, f in new_foods.items()
                              if k in old_foods and f.get("grams") != old_foods[k].get("grams"))
        if added_foods:
            parts.append("+" + _count(len(added_foods), "alimento", "alimentos") + " em " + name.lower() +
                         " (" + _names(added_foods) + ")")
        if removed_foods:
            parts.append("−" + _count(len(removed_foods), "alimento", "alimentos") + " em " + name.lower() +
                         " (" + _names(removed_foods) + ")")
    if quantities:
        parts.append(_count(quantities, "quantidade alterada", "quantidades alteradas"))
    old_kcal = _day_kcal(previous, library)
    if not parts:
        parts.append("pequenos ajustes (notas ou nomes)")
    parts.append(str(kcal) + " kcal" + (" (antes " + str(old_kcal) + ")" if old_kcal != kcal else ""))
    return " · ".join(parts)


def record(c, draft_id, athlete_id, plan_type, published_at, previous_raw, current_raw):
    """Guarda a linha do histórico. Um resumo que falhe nunca impede a publicação."""
    try:
        library = _library(c)
        previous = json.loads(previous_raw) if previous_raw else None
        summary = summarize(previous, json.loads(current_raw), library)
    except (ValueError, TypeError, KeyError, ZeroDivisionError):
        summary = ""
    c.execute("""INSERT INTO v2_food_plan_publication_log(id,draft_id,athlete_id,plan_type,published_at,summary)
        VALUES(?,?,?,?,?,?)""", (uuid.uuid4().hex, draft_id, athlete_id, plan_type, published_at, summary))


def for_athlete(c, athlete_id, limit=20):
    rows = c.execute("""SELECT plan_type,published_at,summary FROM v2_food_plan_publication_log
        WHERE athlete_id=? ORDER BY published_at DESC LIMIT ?""", (athlete_id, limit)).fetchall()
    return [dict(r) for r in rows]
