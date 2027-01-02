"""Equivalentes de hidratos na app (02/01/2027). Só leitura.

O backoffice guarda a biblioteca de equivalentes (fontes, regra de arredondamento, valores
por defeito) e os «Hidratos do prato». Aqui só se lê esses dados para a app calcular as
quantidades equivalentes: nunca escreve nas tabelas do backoffice.
"""
import json

SOURCE_NAMES = {
    "en": {"Arroz": "Rice", "Arroz basmati": "Basmati rice", "Massa": "Pasta", "Quinoa": "Quinoa",
           "Couscous": "Couscous", "Batata cozida": "Boiled potato", "Batata assada": "Roast potato",
           "Batata airfryer": "Air-fried potato", "Batata-doce assada": "Roast sweet potato",
           "Batata-doce cozida": "Boiled sweet potato", "Gnocchi": "Gnocchi", "Leguminosas": "Pulses"},
    "es": {"Arroz": "Arroz", "Arroz basmati": "Arroz basmati", "Massa": "Pasta", "Quinoa": "Quinoa",
           "Couscous": "Cuscús", "Batata cozida": "Patata cocida", "Batata assada": "Patata asada",
           "Batata airfryer": "Patata en freidora de aire", "Batata-doce assada": "Boniato asado",
           "Batata-doce cozida": "Boniato cocido", "Gnocchi": "Ñoquis", "Leguminosas": "Legumbres"},
}
TRIGGER_CATEGORIES = ("Acompanhamentos (cozinhado)", "Acompanhamentos (em cru)")
DEFAULTS = {"reference_food": "Acompanhamentos (cozinhado)", "round_step": "10", "round_small_step": "5",
            "round_small_limit": "50", "default_basis_acompanhamento": "carbs", "default_basis_consulta": "kcal"}


def _has(c, table):
    from microcycles_v2 import _table_columns
    return bool(_table_columns(c, table))


def _per100(row):
    return {"carbs": float(row["carbs_g"] or 0), "kcal": float(row["kcal"] or 0)}


def payload(c, athlete_id, language="pt"):
    """Tudo o que a app precisa para calcular equivalentes deste cliente, ou None."""
    if not (_has(c, "v2_equivalent_sources") and _has(c, "v2_equivalent_settings")):
        return None
    rule = dict(DEFAULTS)
    for row in c.execute("SELECT key,value FROM v2_equivalent_settings").fetchall():
        rule[row["key"]] = row["value"]
    athlete = c.execute("SELECT * FROM v2_athletes WHERE id=?", (athlete_id,)).fetchone()
    if not athlete:
        return None
    athlete = dict(athlete)
    mode = "consulta" if athlete.get("service_mode") == "consulta" else "acompanhamento"
    basis = athlete.get("equivalents_basis") or rule.get("default_basis_" + mode) or "carbs"
    basis = basis if basis in ("carbs", "kcal") else "carbs"
    names = SOURCE_NAMES.get(language, {})
    sources, food_ids = [], set()
    for s in c.execute("SELECT * FROM v2_equivalent_sources WHERE active=1 ORDER BY sort,name").fetchall():
        sources.append({"id": s["id"], "name": names.get(s["name"], s["name"]),
                        "cooked_food_id": s["cooked_food_id"], "raw_food_id": s["raw_food_id"]})
        food_ids.update(i for i in (s["cooked_food_id"], s["raw_food_id"]) if i)
    foods = {}
    if food_ids:
        marks = ",".join("?" for _ in food_ids)
        for row in c.execute(f"SELECT id,carbs_g,kcal FROM v2_food_library WHERE id IN ({marks})", tuple(food_ids)).fetchall():
            foods[row["id"]] = _per100(row)
    for s in sources:
        s["cooked"] = foods.get(s.pop("cooked_food_id"))
        s["raw"] = foods.get(s.pop("raw_food_id"))
    sources = [s for s in sources if s["cooked"] or s["raw"]]
    # Alimentos dos planos que mostram o botão: os acompanhamentos e o de referência.
    triggers = {}
    marks = ",".join("?" for _ in TRIGGER_CATEGORIES)
    for row in c.execute(f"SELECT id,carbs_g,kcal FROM v2_food_library WHERE category IN ({marks}) AND active=1",
                         TRIGGER_CATEGORIES).fetchall():
        triggers[row["id"]] = _per100(row)
    ref = c.execute("SELECT id,carbs_g,kcal FROM v2_food_library WHERE display_name=? AND active=1 ORDER BY id LIMIT 1",
                    (rule.get("reference_food"),)).fetchone()
    if ref:
        triggers[ref["id"]] = _per100(ref)
    known = {s["id"] for s in sources}
    combos = [[r["a_source_id"], r["b_source_id"]] for r in
              c.execute("SELECT a_source_id,b_source_id FROM v2_equivalent_combos ORDER BY sort").fetchall()
              if r["a_source_id"] in known and r["b_source_id"] in known] if _has(c, "v2_equivalent_combos") else []
    dishes = {}
    if _has(c, "v2_dish_carb_sources"):
        for row in c.execute("SELECT dish_id,status,sources FROM v2_dish_carb_sources WHERE status IN ('auto','manual','none')").fetchall():
            try:
                items = json.loads(row["sources"] or "[]")
            except ValueError:
                continue
            items = [{"source_id": i.get("source_id"), "share": i.get("share")} for i in items
                     if isinstance(i, dict) and i.get("source_id") in known and (i.get("share") or 0) > 0]
            dishes[row["dish_id"]] = {"none": row["status"] == "none", "sources": items}
    return {
        "basis": basis,
        "rule": {"step": float(rule.get("round_step") or 10), "small_step": float(rule.get("round_small_step") or 5),
                 "small_limit": float(rule.get("round_small_limit") or 50)},
        "sources": sources, "combos": combos, "triggers": triggers, "dishes": dishes,
    }
