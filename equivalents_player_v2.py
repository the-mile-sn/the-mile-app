"""Equivalentes de hidratos na app (02/01/2027). Só leitura.

O backoffice guarda a biblioteca de equivalentes (fontes, regra de arredondamento, valores
por defeito) e os «Hidratos do prato». Aqui só se lê esses dados para a app calcular as
quantidades equivalentes: nunca escreve nas tabelas do backoffice.
"""
import json
import re
import time
import unicodedata
from datetime import date, timedelta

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
PROTEIN_CATEGORIES = ("Carne ou peixe", "Carne branca", "Carne vermelha", "Peixe magro", "Peixe gordo")
# Proteína do prato, pela primeira palavra encontrada no nome (só para mostrar, em português).
PROTEINS = ("alcatra", "picanha", "novilho", "vazia", "lombo de porco", "costeletas de porco", "porco", "vaca",
            "frango", "peru", "pato", "bacalhau", "salmão", "atum", "pescada", "dourada", "robalo", "tilápia",
            "truta", "tamboril", "polvo", "lulas", "camarão", "paloco", "peixe branco", "ovo")
STOP = {"e", "com", "de", "do", "da", "em", "ao", "à", "servido", "servida", "servidos", "servidas", "no", "na", "ou"}
DEFAULTS = {"reference_food": "Acompanhamentos (cozinhado)", "round_step": "10", "round_small_step": "5",
            "round_small_limit": "50", "default_basis_acompanhamento": "carbs", "default_basis_consulta": "kcal"}


def initialize(c):
    """Ajustes de quantidades do prato (jogador ou chef), por cliente, dia e refeição."""
    c.execute("""CREATE TABLE IF NOT EXISTS v2_equivalent_adjustments (
        athlete_id TEXT NOT NULL, meal_date TEXT NOT NULL, meal_key TEXT NOT NULL,
        dish_id TEXT NOT NULL, grams TEXT NOT NULL, updated_by_role TEXT NOT NULL,
        updated_by TEXT, updated_at BIGINT NOT NULL,
        PRIMARY KEY (athlete_id, meal_date, meal_key))""")


def _fold(text):
    text = unicodedata.normalize("NFKD", str(text or "").casefold())
    return "".join(ch for ch in text if not unicodedata.combining(ch))


def _phrase(name, words):
    """Palavra do prato que identificou a fonte, com o qualificativo seguinte (ex.: «feijão encarnado»)."""
    original = str(name or "")
    folded = _fold(original)
    for w in sorted((x.strip() for x in words if x.strip()), key=len, reverse=True):
        m = re.search(r"(?<![a-z])" + re.escape(_fold(w)) + r"(?![a-z])", folded)
        if not m:
            continue
        end = m.end()
        nxt = re.match(r"[ ]+([a-zà-ÿ-]+)", folded[end:])
        if nxt and nxt.group(1) not in {_fold(x) for x in STOP}:
            end += nxt.end()
        text = original[m.start():end].strip(" ,")
        return text[:1].upper() + text[1:]
    return None


def _protein(name):
    folded = _fold(name)
    for w in PROTEINS:
        m = re.search(r"(?<![a-z])" + re.escape(_fold(w)) + r"s?(?![a-z])", folded)
        if m:
            text = str(name)[m.start():m.end()]
            return text[:1].upper() + text[1:]
    return None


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
    rows_src = c.execute("SELECT id,name,keywords FROM v2_equivalent_sources WHERE active=1").fetchall()
    keywords = {r["id"]: str(r["keywords"] or "").split(",") for r in rows_src}
    source_names = {r["id"]: r["name"] for r in rows_src}
    names_pt = {r["id"]: r["name_pt"] for r in c.execute("SELECT id,name_pt FROM v2_dish_library").fetchall()} \
        if _has(c, "v2_dish_library") else {}
    if _has(c, "v2_dish_carb_sources"):
        for row in c.execute("SELECT dish_id,status,sources FROM v2_dish_carb_sources WHERE status IN ('auto','manual','none')").fetchall():
            try:
                items = json.loads(row["sources"] or "[]")
            except ValueError:
                continue
            items = [{"source_id": i.get("source_id"), "share": i.get("share")} for i in items
                     if isinstance(i, dict) and i.get("source_id") in known and (i.get("share") or 0) > 0]
            dish_name = names_pt.get(row["dish_id"], "")
            if language == "pt":
                # Só nas leguminosas a palavra do prato diz mais (feijão encarnado, grão, lentilhas);
                # arroz, massa e batata ficam com o nome da fonte, sem particularizar.
                for i in items:
                    if source_names.get(i["source_id"]) != "Leguminosas":
                        continue
                    label = _phrase(dish_name, keywords.get(i["source_id"], []))
                    if label:
                        i["label"] = label
            entry = {"none": row["status"] == "none", "sources": items}
            protein = _protein(dish_name) if language == "pt" else None
            if protein:
                entry["protein"] = protein
            dishes[row["dish_id"]] = entry
    proteins = []
    marks = ",".join("?" for _ in PROTEIN_CATEGORIES)
    proteins = [r["id"] for r in c.execute(f"SELECT id FROM v2_food_library WHERE category IN ({marks})",
                                          PROTEIN_CATEGORIES).fetchall()]
    return {
        "adjustments": adjustments(c, athlete_id),
        "proteins": proteins,
        "basis": basis,
        "rule": {"step": float(rule.get("round_step") or 10), "small_step": float(rule.get("round_small_step") or 5),
                 "small_limit": float(rule.get("round_small_limit") or 50)},
        "sources": sources, "combos": combos, "triggers": triggers, "dishes": dishes,
    }


def adjustments(c, athlete_id, today=None):
    """Ajustes guardados das últimas duas semanas em diante."""
    if not _has(c, "v2_equivalent_adjustments"):
        return {}
    first = ((today or date.today()) - timedelta(days=14)).isoformat()
    out = {}
    for row in c.execute("""SELECT meal_date,meal_key,dish_id,grams,updated_by_role FROM v2_equivalent_adjustments
                            WHERE athlete_id=? AND meal_date>=?""", (athlete_id, first)).fetchall():
        try:
            grams = json.loads(row["grams"] or "{}")
        except ValueError:
            continue
        out[row["meal_date"] + "|" + row["meal_key"]] = {"dish_id": row["dish_id"], "grams": grams, "by": row["updated_by_role"]}
    return out


def save_adjustment(c, athlete_id, body, role, user_id):
    if not isinstance(body, dict):
        raise ValueError("invalid_adjustment")
    day, meal = body.get("date"), body.get("meal")
    try:
        date.fromisoformat(str(day))
    except ValueError:
        raise ValueError("invalid_adjustment")
    if meal not in ("lunch", "dinner"):
        raise ValueError("invalid_adjustment")
    if body.get("reset"):
        c.execute("DELETE FROM v2_equivalent_adjustments WHERE athlete_id=? AND meal_date=? AND meal_key=?", (athlete_id, day, meal))
        return None
    dish_id = str(body.get("dish_id") or "")
    grams = body.get("grams")
    if not dish_id or len(dish_id) > 60 or not isinstance(grams, dict) or not 1 <= len(grams) <= 3:
        raise ValueError("invalid_adjustment")
    active = {r["id"] for r in c.execute("SELECT id FROM v2_equivalent_sources WHERE active=1").fetchall()}
    clean = {}
    for sid, g in grams.items():
        if sid not in active or isinstance(g, bool) or not isinstance(g, (int, float)) or not 0 <= g <= 2000:
            raise ValueError("invalid_adjustment")
        clean[sid] = round(float(g), 1)
    c.execute("DELETE FROM v2_equivalent_adjustments WHERE athlete_id=? AND meal_date=? AND meal_key=?", (athlete_id, day, meal))
    c.execute("""INSERT INTO v2_equivalent_adjustments(athlete_id,meal_date,meal_key,dish_id,grams,updated_by_role,updated_by,updated_at)
                 VALUES(?,?,?,?,?,?,?,?)""", (athlete_id, day, meal, dish_id, json.dumps(clean), role, user_id, int(time.time())))
    return {"dish_id": dish_id, "grams": clean, "by": role}
