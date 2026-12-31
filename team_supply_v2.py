"""Equipas · Suplementação — Stock e Encomendas (31/12/2026, canvas «Equipas — Suplementação»).

Regras decididas:

* Não há biblioteca de equipa: os suplementos vêm da base geral (``v2_supplement_library``) e os
  da equipa são os que já entraram em stock ou foram encomendados.
* O stock conta-se em embalagens inteiras e é sempre a soma dos movimentos. A saída faz-se quando
  a embalagem é deitada fora; batidos e tomas nunca mexem no stock.
* Uma encomenda pode chegar por partes: o que falta continua «a chegar» na mesma encomenda.
* O que chega a zero continua na lista, para voltar a encomendar e manter o histórico.
* A embalagem começa pela da base geral, quando existe; depois, embalagem, dose e preço são de cada equipa. Preços em cêntimos, com IVA.

Nada aqui altera a base geral nem a suplementação individual dos clientes.
"""
import re
import secrets
import time
from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

import supplement_packages_v2

LISBON = ZoneInfo("Europe/Lisbon")
PACKAGES, UNITS = supplement_packages_v2.KINDS, supplement_packages_v2.UNITS
REASONS_IN = ("Já tínhamos", "Oferta ou amostra", "Compra sem encomenda", "Acerto de contagem")
REASONS_OUT = ("Embalagem vazia", "Fora de validade", "Entregue a jogador", "Acerto de contagem")
MAX_PACKAGES, MAX_LINES, MOVES_SHOWN = 1000, 60, 200
_DOSE = re.compile(r"(\d+(?:[.,]\d+)?)\s*(mg|g|ml|c[aá]ps\w*|comprimidos?|unidades?|un\b|pastilhas?|saquetas?|gotas?|shots?|chicletes?|g[eé]is|gel)\b", re.I)


def initialize(c):
    c.execute("""CREATE TABLE IF NOT EXISTS v2_team_supply_products (
        id TEXT PRIMARY KEY, team_id TEXT NOT NULL REFERENCES v2_report_teams(id),
        supplement_id TEXT NOT NULL, name TEXT NOT NULL,
        package_kind TEXT NOT NULL, package_size DOUBLE PRECISION, unit TEXT NOT NULL,
        dose DOUBLE PRECISION, price_cents INTEGER,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
        UNIQUE(team_id,supplement_id))""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_team_supply_orders (
        id TEXT PRIMARY KEY, team_id TEXT NOT NULL REFERENCES v2_report_teams(id),
        ordered_on TEXT NOT NULL, expected_on TEXT, supplier TEXT NOT NULL,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL)""")
    # O preço e a embalagem ficam na linha: mudar o preço depois não altera encomendas feitas.
    c.execute("""CREATE TABLE IF NOT EXISTS v2_team_supply_lines (
        id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES v2_team_supply_orders(id),
        product_id TEXT NOT NULL REFERENCES v2_team_supply_products(id),
        packages INTEGER NOT NULL, received INTEGER NOT NULL DEFAULT 0,
        price_cents INTEGER NOT NULL, position INTEGER NOT NULL, UNIQUE(order_id,product_id))""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_team_supply_moves (
        id TEXT PRIMARY KEY, team_id TEXT NOT NULL REFERENCES v2_report_teams(id),
        product_id TEXT NOT NULL REFERENCES v2_team_supply_products(id),
        packages INTEGER NOT NULL, reason TEXT NOT NULL, moved_on TEXT NOT NULL, recorded_at BIGINT NOT NULL,
        line_id TEXT REFERENCES v2_team_supply_lines(id), athlete_id TEXT, athlete_name TEXT NOT NULL DEFAULT '',
        lot TEXT NOT NULL DEFAULT '', expires_on TEXT NOT NULL DEFAULT '')""")
    c.execute("CREATE INDEX IF NOT EXISTS idx_team_supply_moves ON v2_team_supply_moves(team_id,product_id)")


def _now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _today():
    return datetime.now(LISBON).date().isoformat()


def _lock(c, team_id):
    """Confirma a equipa e serializa quem mexe no stock dela até ao fim da transação."""
    if c.execute("UPDATE v2_report_teams SET name=name WHERE id=?", (team_id,)).rowcount != 1:
        raise LookupError("unknown_team")


def _text(value, limit, code, required=False):
    if value is None:
        value = ""
    if not isinstance(value, str):
        raise ValueError(code)
    value = " ".join(value.split())
    if len(value) > limit or (required and not value):
        raise ValueError(code)
    return value


def _number(value, top, code, required=True):
    if value in (None, "") and not required:
        return None
    if isinstance(value, bool):
        raise ValueError(code)
    try:
        value = float(str(value).strip().replace(",", "."))
    except ValueError as exc:
        raise ValueError(code) from exc
    if not 0 < value <= top:
        raise ValueError(code)
    return round(value, 3)


def _packages(value, code="invalid_supply_packages", zero=False):
    if isinstance(value, bool):
        raise ValueError(code)
    try:
        number = float(str(value).strip().replace(",", "."))
    except ValueError as exc:
        raise ValueError(code) from exc
    if number != number or abs(number) > MAX_PACKAGES or number != int(number) or number < (0 if zero else 1):
        raise ValueError(code)
    return int(number)


def _day(value, code="invalid_date", required=True):
    if value in (None, "") and not required:
        return None
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        raise ValueError(code)
    try:
        return date.fromisoformat(value).isoformat()
    except ValueError as exc:
        raise ValueError(code) from exc


def _expiry(value):
    """Validade como nas embalagens (mm/aaaa) → «aaaa-mm»; vazio é aceite."""
    value = _text(value, 10, "invalid_supply_expiry")
    if not value:
        return ""
    m = re.fullmatch(r"(\d{1,2})\s*/\s*(\d{4})", value)
    if m:
        value = m.group(2) + "-" + m.group(1).zfill(2)
    if not re.fullmatch(r"20\d{2}-(0[1-9]|1[0-2])", value):
        raise ValueError("invalid_supply_expiry")
    return value


def parse_dose(text):
    """Sugestão de dose a partir do texto livre da base geral («5 g por dia» → 5, g)."""
    m = _DOSE.search(str(text or ""))
    if not m:
        return None, None
    amount, unit = float(m.group(1).replace(",", ".")), m.group(2).lower()
    if unit == "mg":
        return None, None  # a embalagem conta-se em cápsulas ou gramas; não adivinhar
    if unit in ("g", "ml"):
        return amount, unit
    return amount, "cáps." if unit.startswith(("cá", "ca", "comp")) else "un."


# ---------- leitura ----------
def _starting(row):
    """Embalagem da base geral e dose habitual; a dose só entra se der para dividir uma pela outra."""
    dose, unit = parse_dose(row["dose"])
    if row["package_size"]:
        if dose and not supplement_packages_v2.same_measure(unit, row["package_unit"]):
            dose = None
        unit = row["package_unit"]
    return {"package_kind": row["package_kind"] or "embalagem", "package_size": row["package_size"], "unit": unit, "dose": dose}


def catalogue(c):
    """Base geral, com a dose habitual já separada quando o texto o permite."""
    out = []
    for r in c.execute("SELECT id,name,dose,package_kind,package_size,package_unit FROM v2_supplement_library ORDER BY name").fetchall():
        out.append({"id": r["id"], "name": r["name"], "dose_text": r["dose"], **_starting(r)})
    return out


def _stock(c, product_id):
    return int(c.execute("SELECT COALESCE(SUM(packages),0) AS n FROM v2_team_supply_moves WHERE product_id=?", (product_id,)).fetchone()["n"])


def overview(c, team_id):
    if not c.execute("SELECT 1 FROM v2_report_teams WHERE id=?", (team_id,)).fetchone():
        raise LookupError("unknown_team")
    items = catalogue(c)
    names = {i["id"]: i["name"] for i in items}
    products = {}
    for r in c.execute("SELECT * FROM v2_team_supply_products WHERE team_id=?", (team_id,)).fetchall():
        products[r["id"]] = {"id": r["id"], "supplement_id": r["supplement_id"], "name": names.get(r["supplement_id"], r["name"]),
                             "package_kind": r["package_kind"], "package_size": r["package_size"], "unit": r["unit"], "dose": r["dose"],
                             "price_cents": r["price_cents"], "stock": 0, "incoming": 0, "incoming_on": None, "expires_on": "", "used": False}
    moves, lots = [], {}
    for r in c.execute("""SELECT m.*,o.ordered_on FROM v2_team_supply_moves m LEFT JOIN v2_team_supply_lines l ON l.id=m.line_id
        LEFT JOIN v2_team_supply_orders o ON o.id=l.order_id WHERE m.team_id=? ORDER BY m.recorded_at,m.id""", (team_id,)).fetchall():
        p = products[r["product_id"]]
        p["stock"] += r["packages"]
        p["used"] = True
        if r["packages"] > 0:
            lots.setdefault(p["id"], []).append((r["expires_on"], r["packages"]))
        moves.append({"id": r["id"], "product_id": p["id"], "packages": r["packages"], "reason": r["reason"], "moved_on": r["moved_on"],
                      "order_on": r["ordered_on"], "athlete": r["athlete_name"], "lot": r["lot"], "expires_on": r["expires_on"]})
    orders = {r["id"]: {"id": r["id"], "ordered_on": r["ordered_on"], "expected_on": r["expected_on"], "supplier": r["supplier"], "lines": [], "seq": r["created_at"]}
              for r in c.execute("SELECT * FROM v2_team_supply_orders WHERE team_id=?", (team_id,)).fetchall()}
    for r in c.execute("""SELECT l.* FROM v2_team_supply_lines l JOIN v2_team_supply_orders o ON o.id=l.order_id
        WHERE o.team_id=? ORDER BY l.position""", (team_id,)).fetchall():
        o, p = orders[r["order_id"]], products[r["product_id"]]
        o["lines"].append({"id": r["id"], "product_id": p["id"], "packages": r["packages"], "received": r["received"], "price_cents": r["price_cents"]})
        p["used"] = True
        left = r["packages"] - r["received"]
        if left > 0:
            p["incoming"] += left
            if o["expected_on"] and (not p["incoming_on"] or o["expected_on"] < p["incoming_on"]):
                p["incoming_on"] = o["expected_on"]
    for p in products.values():
        p["expires_on"] = _next_expiry(lots.get(p["id"], []), p["stock"])
    ordered = sorted(orders.values(), key=lambda o: (o["ordered_on"], o["seq"]), reverse=True)
    for o in ordered:
        o.pop("seq")
    return {"products": sorted(products.values(), key=lambda p: p["name"].casefold()), "orders": ordered,
            "moves": moves[::-1][:MOVES_SHOWN], "library": items, "today": _today(),
            "suppliers": sorted({o["supplier"] for o in ordered if o["supplier"]}, key=str.casefold)}


def _next_expiry(lots, stock):
    """Validade mais próxima do que ainda há: assume que se gasta primeiro o que vence primeiro."""
    gone = sum(n for _, n in lots) - stock
    for expires, n in sorted(lots, key=lambda x: x[0] or "9999"):
        if gone >= n:
            gone -= n
            continue
        return expires
    return ""


# ---------- produtos ----------
def _product(c, team_id, payload, complete=False):
    """Encontra ou cria o produto da equipa para um suplemento da base geral.

    Com os campos da embalagem no pedido, guarda-os. ``complete`` exige embalagem e preço."""
    sid = str(payload.get("supplement_id") or "")
    lib = c.execute("SELECT id,name,dose,package_kind,package_size,package_unit FROM v2_supplement_library WHERE id=?", (sid,)).fetchone()
    row = c.execute("SELECT * FROM v2_team_supply_products WHERE team_id=? AND supplement_id=?", (team_id, sid)).fetchone()
    if not lib and not row:
        raise LookupError("unknown_supplement")
    if row:
        cur = {k: row[k] for k in ("package_kind", "package_size", "unit", "dose", "price_cents")}
    else:
        cur = {**_starting(lib), "price_cents": None}
        cur["unit"] = cur["unit"] or "g"
    if "package_kind" in payload:
        if payload["package_kind"] not in PACKAGES:
            raise ValueError("invalid_supply_package")
        cur["package_kind"] = payload["package_kind"]
    if "unit" in payload:
        if payload["unit"] not in UNITS:
            raise ValueError("invalid_supply_unit")
        cur["unit"] = payload["unit"]
    if "package_size" in payload:
        cur["package_size"] = _number(payload["package_size"], 100_000, "invalid_supply_size")
    if "dose" in payload:
        cur["dose"] = _number(payload["dose"], 10_000, "invalid_supply_dose", required=False)
    if "price" in payload:
        price = _number(payload["price"], 100_000, "invalid_supply_price", required=False)
        cur["price_cents"] = None if price is None else max(1, round(price * 100))
    if complete and (not cur["package_size"] or not cur["price_cents"]):
        raise ValueError("incomplete_supply_product")
    values = (cur["package_kind"], cur["package_size"], cur["unit"], cur["dose"], cur["price_cents"], _now())
    if row:
        c.execute("UPDATE v2_team_supply_products SET package_kind=?,package_size=?,unit=?,dose=?,price_cents=?,updated_at=? WHERE id=?", (*values, row["id"]))
        return row["id"], cur
    key = secrets.token_hex(16)
    c.execute("""INSERT INTO v2_team_supply_products(package_kind,package_size,unit,dose,price_cents,updated_at,id,team_id,supplement_id,name,created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?)""", (*values, key, team_id, sid, lib["name"], _now()))
    return key, cur


def save_product(c, team_id, supplement_id, payload):
    _lock(c, team_id)
    return _product(c, team_id, {**payload, "supplement_id": supplement_id})[0]


# ---------- movimentos ----------
def _move(c, team_id, product_id, packages, reason, *, line_id=None, athlete=(None, ""), lot="", expires="", moved_on=None):
    key = secrets.token_hex(16)
    c.execute("""INSERT INTO v2_team_supply_moves(id,team_id,product_id,packages,reason,moved_on,recorded_at,line_id,athlete_id,athlete_name,lot,expires_on)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)""", (key, team_id, product_id, packages, reason, moved_on or _today(), time.time_ns() // 1_000_000,
                                             line_id, athlete[0], athlete[1], lot, expires))
    return key


def add_stock(c, team_id, payload):
    """Entrada sem encomenda: o que já havia no armário, ofertas e amostras."""
    _lock(c, team_id)
    packages = _packages(payload.get("packages"))
    reason = payload.get("reason") or REASONS_IN[0]
    if reason not in REASONS_IN:
        raise ValueError("invalid_supply_reason")
    lot, expires = _text(payload.get("lot"), 60, "invalid_supply_lot"), _expiry(payload.get("expires_on"))
    product_id, cur = _product(c, team_id, payload)
    if not cur["package_size"]:
        raise ValueError("invalid_supply_size")
    return _move(c, team_id, product_id, packages, reason, lot=lot, expires=expires)


def take_out(c, team_id, payload):
    _lock(c, team_id)
    row = c.execute("SELECT id FROM v2_team_supply_products WHERE id=? AND team_id=?", (str(payload.get("product_id") or ""), team_id)).fetchone()
    if not row:
        raise LookupError("unknown_supply_product")
    packages = _packages(payload.get("packages", 1))
    reason = payload.get("reason") or REASONS_OUT[0]
    if reason not in REASONS_OUT:
        raise ValueError("invalid_supply_reason")
    athlete = (None, "")
    if payload.get("athlete_id"):
        who = c.execute("""SELECT a.id,a.name FROM v2_athletes a JOIN v2_report_memberships m ON m.athlete_id=a.id
            WHERE a.id=? AND m.team_id=?""", (str(payload["athlete_id"]), team_id)).fetchone()
        if not who:
            raise LookupError("unknown_athlete")
        athlete = (who["id"], who["name"])
    if packages > _stock(c, row["id"]):
        raise ValueError("supply_not_enough")
    return _move(c, team_id, row["id"], -packages, reason, athlete=athlete)


def undo_move(c, team_id, move_id):
    """Anula um movimento. Uma receção anulada volta a ficar por receber na encomenda."""
    _lock(c, team_id)
    row = c.execute("SELECT * FROM v2_team_supply_moves WHERE id=? AND team_id=?", (move_id, team_id)).fetchone()
    if not row:
        raise LookupError("unknown_supply_move")
    if _stock(c, row["product_id"]) - row["packages"] < 0:
        raise ValueError("supply_undo_used")
    if row["line_id"]:
        c.execute("UPDATE v2_team_supply_lines SET received=received-? WHERE id=?", (row["packages"], row["line_id"]))
    c.execute("DELETE FROM v2_team_supply_moves WHERE id=?", (move_id,))


# ---------- encomendas ----------
def _order(c, team_id, order_id):
    row = c.execute("SELECT * FROM v2_team_supply_orders WHERE id=? AND team_id=?", (order_id, team_id)).fetchone()
    if not row:
        raise LookupError("unknown_supply_order")
    return row


def _order_fields(payload):
    ordered = _day(payload.get("ordered_on"))
    expected = _day(payload.get("expected_on"), required=False)
    if expected and expected < ordered:
        raise ValueError("supply_expected_before")
    return ordered, expected, _text(payload.get("supplier"), 80, "invalid_supply_supplier")


def create_order(c, team_id, payload):
    _lock(c, team_id)
    ordered, expected, supplier = _order_fields(payload)
    lines = payload.get("lines")
    if not isinstance(lines, list) or not 1 <= len(lines) <= MAX_LINES or any(not isinstance(l, dict) for l in lines):
        raise ValueError("empty_supply_order")
    key = secrets.token_hex(16)
    c.execute("INSERT INTO v2_team_supply_orders(id,team_id,ordered_on,expected_on,supplier,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",
              (key, team_id, ordered, expected, supplier, datetime.now(timezone.utc).isoformat(), _now()))
    seen = set()
    for i, line in enumerate(lines):
        packages = _packages(line.get("packages"))
        product_id, cur = _product(c, team_id, {"supplement_id": line.get("supplement_id")}, complete=True)
        if product_id in seen:
            raise ValueError("duplicate_supply_line")
        seen.add(product_id)
        c.execute("INSERT INTO v2_team_supply_lines(id,order_id,product_id,packages,received,price_cents,position) VALUES(?,?,?,?,0,?,?)",
                  (secrets.token_hex(16), key, product_id, packages, cur["price_cents"], i))
    return key


def update_order(c, team_id, order_id, payload):
    """Datas e fornecedor. As quantidades só mudam apagando e refazendo, para o recebido bater certo."""
    _lock(c, team_id)
    _order(c, team_id, order_id)
    c.execute("UPDATE v2_team_supply_orders SET ordered_on=?,expected_on=?,supplier=?,updated_at=? WHERE id=?",
              (*_order_fields(payload), _now(), order_id))


def delete_order(c, team_id, order_id):
    _lock(c, team_id)
    _order(c, team_id, order_id)
    if c.execute("SELECT 1 FROM v2_team_supply_lines WHERE order_id=? AND received>0", (order_id,)).fetchone():
        raise ValueError("supply_order_received")
    c.execute("DELETE FROM v2_team_supply_lines WHERE order_id=?", (order_id,))
    c.execute("DELETE FROM v2_team_supply_orders WHERE id=?", (order_id,))


def receive(c, team_id, order_id, payload):
    """Dá entrada do que chegou agora. Nunca aceita mais do que o que falta."""
    _lock(c, team_id)
    _order(c, team_id, order_id)
    given = payload.get("lines")
    if not isinstance(given, list) or len(given) > MAX_LINES or any(not isinstance(l, dict) for l in given):
        raise ValueError("empty_supply_receipt")
    rows = {r["id"]: r for r in c.execute("SELECT * FROM v2_team_supply_lines WHERE order_id=?", (order_id,)).fetchall()}
    seen, total = set(), 0
    for line in given:
        row, packages = rows.get(str(line.get("id") or "")), _packages(line.get("packages"), zero=True)
        if not row or row["id"] in seen:
            raise ValueError("empty_supply_receipt")
        seen.add(row["id"])
        if not packages:
            continue
        if packages > row["packages"] - row["received"]:
            raise ValueError("supply_receipt_too_many")
        c.execute("UPDATE v2_team_supply_lines SET received=received+? WHERE id=?", (packages, row["id"]))
        _move(c, team_id, row["product_id"], packages, "Encomenda", line_id=row["id"],
              lot=_text(line.get("lot"), 60, "invalid_supply_lot"), expires=_expiry(line.get("expires_on")))
        total += packages
    if not total:
        raise ValueError("empty_supply_receipt")
    return total
