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
           "Couscous": "Couscous", "Batata cozida": "Boiled potatoes", "Batata assada": "Roasted potatoes",
           "Batata airfryer": "Air-fried potatoes", "Batata-doce assada": "Roasted sweet potatoes",
           "Batata-doce cozida": "Boiled sweet potatoes", "Gnocchi": "Gnocchi", "Leguminosas": "Pulses"},
    "es": {"Arroz": "Arroz", "Arroz basmati": "Arroz basmati", "Massa": "Pasta", "Quinoa": "Quinoa",
           "Couscous": "Cuscús", "Batata cozida": "Patatas cocidas", "Batata assada": "Patatas asadas",
           "Batata airfryer": "Patatas en freidora de aire", "Batata-doce assada": "Boniato asado",
           "Batata-doce cozida": "Boniato cocido", "Gnocchi": "Ñoquis", "Leguminosas": "Legumbres"},
}
TRIGGER_CATEGORIES = ("Acompanhamentos (cozinhado)", "Acompanhamentos (em cru)")
PROTEIN_CATEGORIES = ("Carne ou peixe", "Carne branca", "Carne vermelha", "Peixe magro", "Peixe gordo")
# Proteína do prato, pela primeira palavra encontrada no nome (português; outras línguas em PROTEIN_WORDS).
PROTEINS = (
    # Cortes e preparações primeiro (ganha a expressão mais longa na mesma posição do nome).
    "peito de frango", "coxas de frango", "sobrecoxas de frango", "sobrecoxa de frango", "asas de frango",
    "peito de peru", "bife de peru", "bifes de peru", "lombo de peru", "coxas de peru", "peito de pato", "magret de pato",
    "bife do lombo", "bife de alcatra", "bife da vazia", "bife de vaca", "bifes de vaca", "bifes finos de picanha",
    "lombo de porco", "lombinhos de porco", "costeletas de porco", "bifes de porco", "bochechas de porco", "secretos de porco",
    "almôndegas de peru", "almôndegas de frango", "almôndegas de vaca", "hambúrguer de vaca", "hambúrguer de frango",
    "hambúrguer de peru", "carne de vaca", "carne picada",
    "lombo de salmão", "lombo de bacalhau", "posta de bacalhau", "filete de pescada", "filetes de pescada",
    "filete de dourada", "filetes de dourada", "filete de robalo", "filetes de robalo", "filete de peixe branco",
    "miolo de camarão",
    # Carnes e peixes.
    "alcatra", "picanha", "novilho", "vitela", "vazia", "borrego", "cabrito", "entrecosto", "porco", "vaca", "carne",
    "frango", "peru", "pato", "coelho", "bacalhau", "salmão", "atum", "pescada", "dourada", "robalo", "tilápia", "truta",
    "tamboril", "polvo", "lulas", "choco", "camarão", "gambas", "vieiras", "marisco", "paloco", "peixe-espada",
    "cavala", "sardinhas", "peixe branco", "ovo",
)
STOP = {"e", "com", "de", "do", "da", "em", "ao", "à", "servido", "servida", "servidos", "servidas", "no", "na", "ou"}
# Nas outras línguas, o nome do prato é a tradução aprovada; estas palavras encontram nele
# o acompanhamento e a proteína (as do português vêm do backoffice).
SIDE_WORDS = {
    "en": {"Arroz": "basmati rice, brown rice, wild rice, jasmine rice, saffron rice, fried rice, rice, risotto, paella",
           "Arroz basmati": "basmati rice, basmati",
           "Massa": "spaghetti, penne, fusilli, tagliatelle, linguine, rigatoni, fettuccine, macaroni, rice noodles, egg noodles, noodles, lasagne, cannelloni, ravioli, tortellini, pasta",
           "Quinoa": "quinoa", "Couscous": "couscous, bulgur",
           "Batata cozida": "mashed potatoes, mashed potato, potato purée, boiled potatoes, boiled potato",
           "Batata assada": "roasted potatoes, roast potatoes, roasted potato, baked potatoes, baked potato, rustic potatoes, baby potatoes, oven potatoes",
           "Batata airfryer": "air-fried potatoes, air fryer potatoes, air-fried potato",
           "Batata-doce assada": "roasted sweet potatoes, roasted sweet potato, baked sweet potato, sweet potato fries, sweet potato chips",
           "Batata-doce cozida": "mashed sweet potatoes, mashed sweet potato, sweet potato mash, sweet potato purée, boiled sweet potato",
           "Gnocchi": "gnocchi",
           "Leguminosas": "red kidney beans, kidney beans, black beans, white beans, butter beans, pinto beans, beans, chickpeas, lentils, legumes, pulses"},
    "es": {"Arroz": "arroz", "Arroz basmati": "arroz basmati",
           "Massa": "espaguetis, espagueti, penne, fusilli, tallarines, macarrones, fideos de arroz, fideos, noodles, lasaña, canelones, raviolis, tortellini, pasta",
           "Quinoa": "quinoa, quinua", "Couscous": "cuscús, bulgur",
           "Batata cozida": "puré de patata, patatas cocidas, patata cocida",
           "Batata assada": "patatas asadas, patata asada, patatas al horno, patatas rústicas, patatas baby",
           "Batata airfryer": "freidora de aire",
           "Batata-doce assada": "boniato asado, boniatos asados, batata asada, chips de boniato",
           "Batata-doce cozida": "puré de boniato, boniato cocido",
           "Gnocchi": "ñoquis, gnocchi",
           "Leguminosas": "alubias, judías, frijoles, garbanzos, lentejas, legumbres"},
}
PROTEIN_WORDS = {
    "en": ("chicken breast", "chicken thighs", "chicken thigh", "chicken drumsticks", "turkey breast", "turkey steak",
           "turkey steaks", "turkey loin", "turkey meatballs", "chicken meatballs", "beef meatballs", "duck breast",
           "fillet steak", "sirloin steak", "rump steak", "beef fillet", "beef steak", "beef steaks", "picanha", "pork loin", "pork tenderloin",
           "pork chop", "pork steaks", "beef burger", "minced beef", "ground beef", "salmon fillet", "salmon loin",
           "hake fillet", "hake fillets", "sea bream fillet", "sea bass fillet", "white fish fillet",
           "sirloin", "veal", "lamb", "goat", "beef", "pork", "chicken", "turkey", "duck", "rabbit", "codfish", "cod",
           "salmon", "tuna", "hake", "sea bream", "sea bass", "tilapia", "trout", "monkfish", "octopus", "squid",
           "cuttlefish", "king prawn", "prawn", "shrimp", "scallops", "seafood", "pollock", "mackerel", "sardine",
           "white fish", "meat", "egg"),
    "es": ("pechuga de pollo", "muslos de pollo", "contramuslos de pollo", "pechuga de pavo", "filete de pavo",
           "filetes de pavo", "lomo de pavo", "magret de pato", "pechuga de pato", "lomo de cerdo", "solomillo de cerdo",
           "chuletas de cerdo", "filete de ternera", "filetes de ternera", "albóndigas de pavo", "albóndigas de pollo",
           "albóndigas de ternera", "hamburguesa de ternera", "carne picada", "lomo de salmón", "filete de merluza",
           "filetes de merluza", "filete de dorada", "filete de lubina",
           "solomillo", "picaña", "ternera", "cordero", "cabrito", "cerdo", "vaca", "pollo", "pavo", "pato", "conejo",
           "bacalao", "salmón", "atún", "merluza", "dorada", "lubina", "tilapia", "trucha", "rape", "pulpo", "calamares",
           "calamar", "sepia", "langostino", "gamba", "vieiras", "marisco", "abadejo", "caballa", "sardina",
           "pescado blanco", "carne", "huevo"),
}
STOP_ES = {"y", "con", "de", "del", "en", "al", "a", "la", "el", "los", "las", "servido", "servida", "o"}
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


def _phrase(name, words, stop=STOP):
    """Palavra do prato que identificou a fonte, com o qualificativo seguinte (ex.: «feijão encarnado»).
    stop=None: só a palavra encontrada (inglês, onde o qualificativo vem antes e já está nas palavras)."""
    original = str(name or "")
    folded = _fold(original)
    for w in sorted((x.strip() for x in words if x.strip()), key=len, reverse=True):
        m = re.search(r"(?<![a-z])" + re.escape(_fold(w)) + r"(?![a-z])", folded)
        if not m:
            continue
        end = m.end()
        nxt = re.match(r"[ ]+([a-zà-ÿ-]+)", folded[end:]) if stop is not None else None
        if nxt and nxt.group(1) not in {_fold(x) for x in stop}:
            end += nxt.end()
        text = original[m.start():end].strip(" ,")
        return text[:1].upper() + text[1:]
    return None


EGGS = {"ovo", "egg", "huevo"}
AND = {"pt": " e ", "en": " and ", "es": " y "}


def _protein(name, words=PROTEINS, language="pt"):
    """As carnes e peixes do nome, pela ordem em que aparecem (ex.: «Tamboril e camarão»).
    Cada uma com o corte, se vier no nome; o ovo só conta quando é a única proteína."""
    folded = _fold(name)
    found = []
    for w in words:
        for m in re.finditer(r"(?<![a-z])" + re.escape(_fold(w)) + r"s?(?![a-z])", folded):
            found.append((m.start(), -m.end(), m.end()))
    picked, taken, seen = [], [], set()
    for start, _, end in sorted(found):
        if any(a < end and start < b for a, b in taken):
            continue
        taken.append((start, end))
        text = str(name)[start:end]
        key = _fold(text).rstrip("s")
        if key in seen:
            continue
        seen.add(key)
        picked.append(text)
    if len(picked) > 1:
        picked = [t for t in picked if _fold(t).rstrip("s") not in EGGS] or picked
    if not picked:
        return None
    joiner = AND.get(language, " e ")
    text = picked[0] if len(picked) == 1 else ", ".join(picked[:-1]) + joiner + picked[-1]
    return text[:1].upper() + text[1:]


def _translated_dish_names(c, names_pt, language):
    """Nome aprovado do prato nesta língua (o mesmo que a app mostra); sem tradução, nada."""
    import app_content_i18n_v2 as i18n
    if not i18n.enabled(language) or not i18n.translation_store_available(c):
        return {}
    approved = {r["entity_id"]: r for r in i18n._approved_rows(c, "dish", language=language) if r["field_path"] == "name_pt"}
    out = {}
    for dish_id, name in names_pt.items():
        text = i18n._current_english(approved.get(dish_id), name)
        if text and text != name:
            out[dish_id] = text
    return out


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
    if language == "pt":
        dish_names, side_words = names_pt, keywords
        stop, protein_words = STOP, PROTEINS
    else:
        dish_names = _translated_dish_names(c, names_pt, language)
        words = SIDE_WORDS.get(language, {})
        side_words = {sid: words.get(name, "").split(",") for sid, name in source_names.items()}
        stop, protein_words = (STOP_ES if language == "es" else None), PROTEIN_WORDS.get(language, ())
    if _has(c, "v2_dish_carb_sources"):
        for row in c.execute("SELECT dish_id,status,sources FROM v2_dish_carb_sources WHERE status IN ('auto','manual','none')").fetchall():
            try:
                items = json.loads(row["sources"] or "[]")
            except ValueError:
                continue
            items = [{"source_id": i.get("source_id"), "share": i.get("share")} for i in items
                     if isinstance(i, dict) and i.get("source_id") in known and (i.get("share") or 0) > 0]
            dish_name = dish_names.get(row["dish_id"], "")
            # O acompanhamento e a proteína com o nome que vem no prato, na língua de quem lê
            # (ex.: «Arroz basmati», «Batatas rústicas», «Alcatra»; «Basmati rice», «Beef fillet»).
            for i in items:
                label = _phrase(dish_name, side_words.get(i["source_id"], []), stop) if dish_name else None
                if label:
                    i["label"] = label
            entry = {"none": row["status"] == "none", "sources": items}
            protein = _protein(dish_name, protein_words, language) if dish_name else None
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
