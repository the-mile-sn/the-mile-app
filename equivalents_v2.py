"""Equivalentes de hidratos (02/01/2027).

Biblioteca de fontes de hidratos (arroz, massa, batata…) ligadas aos alimentos da
Biblioteca, com o valor cozinhado e cru de cada uma. As quantidades equivalentes são
sempre calculadas a partir dos alimentos (por hidratos ou por energia) e arredondadas
pela regra guardada aqui, para qualquer quantidade que apareça nos planos.

Também guarda os «Hidratos do prato» de cada prato (fontes e proporções), sugeridos
automaticamente pelo nome e corrigíveis no backoffice. Não altera planos nem pratos.
"""
import json
import re
import secrets
import time
import unicodedata

GROUP = "acompanhamentos"
BASES = ("carbs", "kcal")
STATUSES = ("auto", "manual", "pending", "none")

DEFAULT_SETTINGS = {
    "reference_food": "Acompanhamentos (cozinhado)",
    "reference_g": "100",
    "round_step": "10",
    "round_small_step": "5",
    "round_small_limit": "50",
    "default_basis_acompanhamento": "carbs",
    "default_basis_consulta": "kcal",
}

# (nome, alimento cozinhado, alimento cru, palavras nos pratos)
DEFAULT_SOURCES = (
    ("Arroz", "Arroz, cozido", "Arroz (em cru)", "arroz, arroz basmati, basmati, risotto, risoto, paelha"),
    ("Massa", "Massa, cozinhada", "Arroz/Massa, em cru",
     "massa, esparguete, spaghetti, fettuccine, rigatoni, linguine, penne, fusilli, tagliatelle, macarrão, noodles, noodles de arroz"),
    ("Quinoa", "Quinoa, cozida", "Quinoa, em cru", "quinoa"),
    ("Couscous", "Cuscuz, cozido", "Couscous, em cru", "couscous, cuscuz, bulgur"),
    ("Batata cozida", "Batata, cozida", "Batata (em cru)", "batata cozida, batatas cozidas, puré de batata"),
    ("Batata assada", "Batata, assada", "Batata (em cru)",
     "batata assada, batatas assadas, batatas rústicas, batata rústica, batatas no forno, batata no forno, batatas a murro, batatas baby assadas"),
    ("Batata airfryer", "Batata após Airfryer", "Batata (em cru)", "airfryer"),
    ("Batata-doce assada", "Batata doce, assada", "Batata doce (em cru)",
     "batata-doce assada, batatas-doces assadas, batata doce assada, chips de batata-doce, chips de batata doce"),
    ("Batata-doce cozida", "Batata doce, cozida", "Batata doce (em cru)",
     "batata-doce cozida, puré de batata-doce, batata doce cozida, puré de batata doce"),
    ("Gnocchi", "Gnocchi, cozido", "Gnocchi, em cru", "gnocchi, nhoque"),
    ("Leguminosas", "Leguminosas (grão, feijão, lentilhas)", "Feijão (3 variedades, em cru)",
     "feijão, grão, grão-de-bico, lentilhas, leguminosas"),
)
DEFAULT_COMBOS = (("Arroz", "Batata cozida"), ("Arroz", "Leguminosas"),
                  ("Gnocchi", "Batata assada"), ("Massa", "Batata cozida"))

# Texto que não é fonte de hidratos apesar da palavra (feijão verde é hortícola).
NOT_CARBS = ("feijao verde", "feijao-verde", "feijoes verdes", "massa de pao")
# Batata sem preparação indicada: fica «Por definir» até ser indicada.
GENERIC_POTATO = re.compile(r"\bbatat(a|as)\b(?![- ]doces?)")
GENERIC_SWEET = re.compile(r"\bbatat(a|as)[- ]doces?\b")


def now():
    return int(time.time())


def fold(text):
    text = unicodedata.normalize("NFKD", str(text or "").casefold())
    return "".join(ch for ch in text if not unicodedata.combining(ch))


def initialize(c):
    c.execute("""CREATE TABLE IF NOT EXISTS v2_equivalent_settings (
        key TEXT PRIMARY KEY, value TEXT NOT NULL)""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_equivalent_sources (
        id TEXT PRIMARY KEY,
        group_key TEXT NOT NULL DEFAULT 'acompanhamentos',
        name TEXT NOT NULL,
        cooked_food_id TEXT,
        raw_food_id TEXT,
        keywords TEXT NOT NULL DEFAULT '',
        sort INTEGER NOT NULL DEFAULT 0,
        active INTEGER NOT NULL DEFAULT 1,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL)""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_equivalent_combos (
        id TEXT PRIMARY KEY,
        a_source_id TEXT NOT NULL,
        b_source_id TEXT NOT NULL,
        sort INTEGER NOT NULL DEFAULT 0,
        created_at BIGINT NOT NULL)""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_dish_carb_sources (
        dish_id TEXT PRIMARY KEY,
        status TEXT NOT NULL CHECK(status IN ('auto','manual','pending','none')),
        sources TEXT NOT NULL DEFAULT '[]',
        updated_by TEXT,
        updated_at BIGINT NOT NULL)""")
    cols = _columns(c, "v2_athletes")
    if cols and "equivalents_basis" not in cols:
        c.execute("ALTER TABLE v2_athletes ADD COLUMN equivalents_basis TEXT")
    for key, value in DEFAULT_SETTINGS.items():
        if not c.execute("SELECT 1 FROM v2_equivalent_settings WHERE key=?", (key,)).fetchone():
            c.execute("INSERT INTO v2_equivalent_settings(key,value) VALUES(?,?)", (key, value))
    if not c.execute("SELECT 1 FROM v2_equivalent_sources LIMIT 1").fetchone():
        seed_sources(c)
    merge_source(c, "Arroz basmati", "Arroz")
    backfill_dishes(c)


def _columns(c, table):
    from microcycles_v2 import _table_columns
    return _table_columns(c, table)


def _has_table(c, name):
    # Sem SELECT a uma tabela inexistente: no PostgreSQL isso anularia a transação.
    return bool(_columns(c, name))


def _food_id(c, display_name):
    if not _has_table(c, "v2_food_library"):
        return None
    row = c.execute("SELECT id FROM v2_food_library WHERE display_name=? AND active=1 ORDER BY id LIMIT 1",
                    (display_name,)).fetchone()
    return row["id"] if row else None


def seed_sources(c):
    ids = {}
    for index, (name, cooked, raw, words) in enumerate(DEFAULT_SOURCES):
        ident = secrets.token_hex(8)
        ids[name] = ident
        c.execute("""INSERT INTO v2_equivalent_sources
            (id,group_key,name,cooked_food_id,raw_food_id,keywords,sort,active,created_at,updated_at)
            VALUES(?,?,?,?,?,?,?,1,?,?)""",
                  (ident, GROUP, name, _food_id(c, cooked), _food_id(c, raw), words, index, now(), now()))
    for index, (a, b) in enumerate(DEFAULT_COMBOS):
        c.execute("INSERT INTO v2_equivalent_combos(id,a_source_id,b_source_id,sort,created_at) VALUES(?,?,?,?,?)",
                  (secrets.token_hex(8), ids[a], ids[b], index, now()))


def merge_source(c, old_name, new_name):
    """Junta uma fonte noutra (ex.: arroz basmati passa a arroz): pratos e palavras mudam de fonte."""
    old = c.execute("SELECT id,keywords FROM v2_equivalent_sources WHERE name=? AND active=1",
                    (old_name,)).fetchone()
    new = c.execute("SELECT id,keywords FROM v2_equivalent_sources WHERE name=? AND active=1 ORDER BY sort LIMIT 1",
                    (new_name,)).fetchone()
    if not old or not new or old["id"] == new["id"]:
        return False
    words = [w.strip() for w in str(new["keywords"] or "").split(",") if w.strip()]
    for w in str(old["keywords"] or "").split(","):
        if w.strip() and fold(w.strip()) not in {fold(x) for x in words}:
            words.append(w.strip())
    c.execute("UPDATE v2_equivalent_sources SET keywords=?,updated_at=? WHERE id=?",
              (", ".join(words), now(), new["id"]))
    c.execute("UPDATE v2_equivalent_sources SET active=0,updated_at=? WHERE id=?", (now(), old["id"]))
    c.execute("DELETE FROM v2_equivalent_combos WHERE a_source_id=? OR b_source_id=?", (old["id"], old["id"]))
    for row in c.execute("SELECT dish_id,sources FROM v2_dish_carb_sources").fetchall():
        items = _load(row["sources"])
        if not any(i.get("source_id") == old["id"] for i in items):
            continue
        merged = []
        for i in items:
            sid = new["id"] if i.get("source_id") == old["id"] else i.get("source_id")
            hit = next((m for m in merged if m["source_id"] == sid), None)
            if hit:
                hit["share"] = round(min(1.0, (hit.get("share") or 0) + (i.get("share") or 0)), 4)
            else:
                merged.append(dict(i, source_id=sid))
        c.execute("UPDATE v2_dish_carb_sources SET sources=?,updated_at=? WHERE dish_id=?",
                  (json.dumps(merged), now(), row["dish_id"]))
    return True


# ----- regra de arredondamento e cálculo -------------------------------------

def settings(c):
    out = dict(DEFAULT_SETTINGS)
    for row in c.execute("SELECT key,value FROM v2_equivalent_settings").fetchall():
        out[row["key"]] = row["value"]
    return out


def _num(value, default):
    try:
        n = float(value)
        return n if n > 0 else default
    except (TypeError, ValueError):
        return default


def round_grams(grams, rule):
    step = _num(rule.get("round_step"), 10)
    small = _num(rule.get("round_small_step"), 5)
    limit = _num(rule.get("round_small_limit"), 50)
    if grams <= 0:
        return 0
    unit = small if grams < limit else step
    value = int((grams / unit) + 0.5) * unit
    return int(value) if value >= unit else int(unit)


def grams_for(amount, basis, food, rule):
    """Gramas de um alimento com a mesma quantidade (hidratos em g, ou kcal)."""
    if not food or amount is None:
        return None
    per100 = food["carbs_g"] if basis == "carbs" else food["kcal"]
    if not per100 or per100 <= 0:
        return None
    return round_grams(amount * 100.0 / per100, rule)


def _foods(c, ids):
    ids = [i for i in ids if i]
    if not ids:
        return {}
    marks = ",".join("?" for _ in ids)
    rows = c.execute(f"SELECT id,display_name,carbs_g,kcal FROM v2_food_library WHERE id IN ({marks})", ids).fetchall()
    return {row["id"]: dict(row) for row in rows}


def sources(c, active_only=True):
    rows = c.execute("SELECT * FROM v2_equivalent_sources" + (" WHERE active=1" if active_only else "") +
                     " ORDER BY sort,name").fetchall()
    return [dict(r) for r in rows]


def library(c, amount_g=None, basis="carbs"):
    """Biblioteca para o ecrã: fontes com gramas cozinhado/cru para a quantidade pedida."""
    rule = settings(c)
    basis = basis if basis in BASES else "carbs"
    items = sources(c)
    ref_id = _food_id(c, rule["reference_food"]) if rule.get("reference_food") else None
    foods = _foods(c, [ref_id] + [s["cooked_food_id"] for s in items] + [s["raw_food_id"] for s in items])
    reference = foods.get(ref_id)
    ref_g = _num(amount_g, _num(rule.get("reference_g"), 100))
    target = None
    if reference:
        target = ref_g * (reference["carbs_g"] if basis == "carbs" else reference["kcal"]) / 100.0
    out = []
    for s in items:
        cooked, raw = foods.get(s["cooked_food_id"]), foods.get(s["raw_food_id"])
        out.append({
            "id": s["id"], "name": s["name"], "keywords": s["keywords"], "sort": s["sort"],
            "cooked_food": cooked, "raw_food": raw,
            "cooked_g": grams_for(target, basis, cooked, rule),
            "raw_g": grams_for(target, basis, raw, rule),
        })
    combos = [dict(r) for r in c.execute("SELECT id,a_source_id,b_source_id,sort FROM v2_equivalent_combos ORDER BY sort").fetchall()]
    return {
        "settings": rule, "basis": basis, "amount_g": ref_g,
        "reference": reference, "target": round(target, 1) if target is not None else None,
        "sources": out, "combos": combos,
    }


# ----- configuração ----------------------------------------------------------

def save_settings(c, body):
    allowed = {}
    if "reference_food_id" in body:
        row = c.execute("SELECT display_name FROM v2_food_library WHERE id=?", (str(body["reference_food_id"]),)).fetchone()
        if not row:
            raise ValueError("invalid_reference_food")
        allowed["reference_food"] = row["display_name"]
    for key in ("round_step", "round_small_step", "round_small_limit"):
        if key in body:
            n = _num(body[key], 0)
            if not 1 <= n <= 100:
                raise ValueError("invalid_rounding")
            allowed[key] = str(int(n))
    for key in ("default_basis_acompanhamento", "default_basis_consulta"):
        if key in body:
            if body[key] not in BASES:
                raise ValueError("invalid_basis")
            allowed[key] = body[key]
    for key, value in allowed.items():
        c.execute("UPDATE v2_equivalent_settings SET value=? WHERE key=?", (value, key))
    return settings(c)


def _check_food(c, ident):
    if ident in (None, ""):
        return None
    if not c.execute("SELECT 1 FROM v2_food_library WHERE id=?", (str(ident),)).fetchone():
        raise ValueError("invalid_food")
    return str(ident)


def save_source(c, body):
    name = str(body.get("name") or "").strip()
    if not name or len(name) > 80:
        raise ValueError("invalid_source")
    words = ", ".join(w.strip() for w in str(body.get("keywords") or "").split(",") if w.strip())[:600]
    cooked = _check_food(c, body.get("cooked_food_id"))
    raw = _check_food(c, body.get("raw_food_id"))
    if not cooked and not raw:
        raise ValueError("invalid_source")
    ident = str(body.get("id") or "")
    if ident:
        if not c.execute("SELECT 1 FROM v2_equivalent_sources WHERE id=?", (ident,)).fetchone():
            raise LookupError("not_found")
        c.execute("UPDATE v2_equivalent_sources SET name=?,cooked_food_id=?,raw_food_id=?,keywords=?,updated_at=? WHERE id=?",
                  (name, cooked, raw, words, now(), ident))
    else:
        ident = secrets.token_hex(8)
        last = c.execute("SELECT MAX(sort) AS m FROM v2_equivalent_sources").fetchone()
        c.execute("""INSERT INTO v2_equivalent_sources
            (id,group_key,name,cooked_food_id,raw_food_id,keywords,sort,active,created_at,updated_at)
            VALUES(?,?,?,?,?,?,?,1,?,?)""",
                  (ident, GROUP, name, cooked, raw, words, (last["m"] or 0) + 1, now(), now()))
    refresh_all_auto(c)
    return ident


def refresh_all_auto(c):
    """Palavras das fontes mudaram: refaz as sugestões automáticas e os «Por definir».
    As escolhas feitas à mão (e os «Sem hidratos») ficam como estão."""
    if not _has_table(c, "v2_dish_library"):
        return 0
    names = {r["id"]: r["name_pt"] for r in c.execute("SELECT id,name_pt FROM v2_dish_library").fetchall()}
    count = 0
    for row in c.execute("SELECT dish_id FROM v2_dish_carb_sources WHERE status IN ('auto','pending')").fetchall():
        if row["dish_id"] in names:
            refresh_auto(c, row["dish_id"], names[row["dish_id"]])
            count += 1
    return count


def remove_source(c, ident):
    """Sai da lista; pratos que a usavam voltam a «Por definir»."""
    if not c.execute("SELECT 1 FROM v2_equivalent_sources WHERE id=? AND active=1", (ident,)).fetchone():
        raise LookupError("not_found")
    c.execute("UPDATE v2_equivalent_sources SET active=0,updated_at=? WHERE id=?", (now(), ident))
    c.execute("DELETE FROM v2_equivalent_combos WHERE a_source_id=? OR b_source_id=?", (ident, ident))
    for row in c.execute("SELECT dish_id,sources FROM v2_dish_carb_sources").fetchall():
        items = _load(row["sources"])
        if any(i.get("source_id") == ident for i in items):
            c.execute("UPDATE v2_dish_carb_sources SET status='pending',sources='[]',updated_at=? WHERE dish_id=?",
                      (now(), row["dish_id"]))


def save_combo(c, body):
    a, b = str(body.get("a_source_id") or ""), str(body.get("b_source_id") or "")
    if not a or not b or a == b:
        raise ValueError("invalid_combo")
    for ident in (a, b):
        if not c.execute("SELECT 1 FROM v2_equivalent_sources WHERE id=? AND active=1", (ident,)).fetchone():
            raise ValueError("invalid_combo")
    for row in c.execute("SELECT a_source_id,b_source_id FROM v2_equivalent_combos").fetchall():
        if {row["a_source_id"], row["b_source_id"]} == {a, b}:
            raise ValueError("duplicate_combo")
    last = c.execute("SELECT MAX(sort) AS m FROM v2_equivalent_combos").fetchone()
    ident = secrets.token_hex(8)
    c.execute("INSERT INTO v2_equivalent_combos(id,a_source_id,b_source_id,sort,created_at) VALUES(?,?,?,?,?)",
              (ident, a, b, (last["m"] or 0) + 1, now()))
    return ident


def remove_combo(c, ident):
    if not c.execute("SELECT 1 FROM v2_equivalent_combos WHERE id=?", (ident,)).fetchone():
        raise LookupError("not_found")
    c.execute("DELETE FROM v2_equivalent_combos WHERE id=?", (ident,))


# ----- hidratos do prato -----------------------------------------------------

def _load(raw):
    try:
        data = json.loads(raw or "[]")
        return data if isinstance(data, list) else []
    except ValueError:
        return []


def detect(name, items):
    """Sugestão pelo nome do prato: fontes pela ordem em que aparecem, partes iguais."""
    text = fold(name)
    for phrase in NOT_CARBS:
        text = text.replace(phrase, " ")
    found = []
    covered = []
    words = []
    for s in items:
        for w in str(s.get("keywords") or "").split(","):
            w = fold(w.strip())
            if w:
                words.append((len(w), w, s["id"]))
    # Palavras mais longas primeiro: «batata-doce assada» ganha a «batata».
    for _, w, sid in sorted(words, reverse=True):
        for m in re.finditer(r"(?<![a-z])" + re.escape(w) + r"(?![a-z])", text):
            span = (m.start(), m.end())
            if any(a < span[1] and span[0] < b for a, b in covered):
                continue
            covered.append(span)
            found.append((m.start(), sid))
    rest = text
    for a, b in sorted(covered, reverse=True):
        rest = rest[:a] + " " * (b - a) + rest[b:]
    pending = bool(GENERIC_POTATO.search(rest) or GENERIC_SWEET.search(rest))
    ordered = []
    for _, sid in sorted(found):
        if sid not in ordered:
            ordered.append(sid)
    if pending or not ordered:
        return "pending", [{"source_id": sid, "share": 0} for sid in ordered]
    share = round(1 / len(ordered), 4)
    return "auto", [{"source_id": sid, "share": share} for sid in ordered]


def backfill_dishes(c):
    """Pratos sem registo recebem a sugestão automática (nunca mexe em correções)."""
    if not _has_table(c, "v2_dish_library"):
        return 0
    items = sources(c)
    known = {r["dish_id"] for r in c.execute("SELECT dish_id FROM v2_dish_carb_sources").fetchall()}
    count = 0
    for dish in c.execute("SELECT id,name_pt FROM v2_dish_library").fetchall():
        if dish["id"] in known:
            continue
        status, picked = detect(dish["name_pt"], items)
        c.execute("INSERT INTO v2_dish_carb_sources(dish_id,status,sources,updated_by,updated_at) VALUES(?,?,?,?,?)",
                  (dish["id"], status, json.dumps(picked), None, now()))
        count += 1
    return count


def refresh_auto(c, dish_id, name):
    """Nome do prato mudou: só as sugestões automáticas são refeitas."""
    row = c.execute("SELECT status FROM v2_dish_carb_sources WHERE dish_id=?", (dish_id,)).fetchone()
    if row and row["status"] in ("manual", "none"):
        return
    status, picked = detect(name, sources(c))
    if row:
        c.execute("UPDATE v2_dish_carb_sources SET status=?,sources=?,updated_at=? WHERE dish_id=?",
                  (status, json.dumps(picked), now(), dish_id))
    else:
        c.execute("INSERT INTO v2_dish_carb_sources(dish_id,status,sources,updated_by,updated_at) VALUES(?,?,?,?,?)",
                  (dish_id, status, json.dumps(picked), None, now()))


def dish_sources(c):
    names = {s["id"]: s["name"] for s in sources(c)}
    out = {}
    for row in c.execute("SELECT dish_id,status,sources FROM v2_dish_carb_sources").fetchall():
        items = [dict(i, name=names.get(i.get("source_id"), "")) for i in _load(row["sources"]) if names.get(i.get("source_id"))]
        out[row["dish_id"]] = {"status": row["status"], "sources": items}
    return out


SHARES = (round(1 / 3, 4), 0.5, round(2 / 3, 4), 1.0)


def save_dish(c, dish_id, body, actor=None):
    if not c.execute("SELECT 1 FROM v2_dish_library WHERE id=?", (dish_id,)).fetchone():
        raise LookupError("not_found")
    if body.get("none"):
        c.execute("DELETE FROM v2_dish_carb_sources WHERE dish_id=?", (dish_id,))
        c.execute("INSERT INTO v2_dish_carb_sources(dish_id,status,sources,updated_by,updated_at) VALUES(?,?,?,?,?)",
                  (dish_id, "none", "[]", actor, now()))
        return
    items = body.get("sources")
    if not isinstance(items, list) or not 1 <= len(items) <= 3:
        raise ValueError("invalid_dish_sources")
    active = {s["id"] for s in sources(c)}
    clean, seen = [], set()
    for item in items:
        sid = str((item or {}).get("source_id") or "")
        try:
            share = float((item or {}).get("share"))
        except (TypeError, ValueError):
            raise ValueError("invalid_dish_sources")
        if sid not in active or sid in seen or share <= 0 or share > 1:
            raise ValueError("invalid_dish_sources")
        seen.add(sid)
        clean.append({"source_id": sid, "share": round(share, 4)})
    if abs(sum(i["share"] for i in clean) - 1) > 0.02:
        raise ValueError("invalid_dish_shares")
    c.execute("DELETE FROM v2_dish_carb_sources WHERE dish_id=?", (dish_id,))
    c.execute("INSERT INTO v2_dish_carb_sources(dish_id,status,sources,updated_by,updated_at) VALUES(?,?,?,?,?)",
              (dish_id, "manual", json.dumps(clean), actor, now()))


# ----- base por cliente ------------------------------------------------------

def athlete_basis(c, athlete_id):
    row = c.execute("SELECT equivalents_basis,service_mode FROM v2_athletes WHERE id=?", (athlete_id,)).fetchone()
    if not row:
        return None, None
    rule = settings(c)
    mode = "consulta" if row["service_mode"] == "consulta" else "acompanhamento"
    default = rule.get("default_basis_" + mode, "carbs")
    return row["equivalents_basis"], row["equivalents_basis"] or default
