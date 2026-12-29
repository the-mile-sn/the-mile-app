"""Equipas · Pedidos (28/12/2026, aprovado no canvas «Equipas — Pedidos de refeições»).

Um formulário tem uma ou mais refeições (ex.: Marmita, Snack), cada uma com as suas opções e
fotografias. É enviado por um link de acesso livre em themile.pt (app proxy Shopify, assinado,
como o formulário pré-consulta): cada pessoa escreve o nome, escolhe e envia. Regras decididas:

* Vale sempre a última resposta (uma pessoa pode responder por várias).
* No fecho, cada pessoa que não respondeu passa a um pedido extra sem nome, com opções ao acaso.
  O sorteio faz-se uma só vez e fica guardado; os nomes de quem falta só se veem no backoffice.
* No backoffice podem juntar-se pedidos extra, com ou sem nome.

Divisões (Jogadores, Equipa técnica, …) são da equipa e criadas pelo nutricionista. «Jogadores»
é o plantel no dia da entrega; as outras têm uma lista de pessoas. Quando o formulário fecha, a
lista de quem devia responder fica guardada, para alterações futuras não mexerem em pedidos feitos.

O link público nunca recebe a lista de nomes: só devolve nomes depois de duas letras.
"""
import base64
import colorsys
import functools
import hashlib
import io
import json
import os
import re
import secrets
import time
import unicodedata
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

import team_meals_v2 as meals_v2
import team_reports_v2 as teams

LISBON = ZoneInfo("Europe/Lisbon")
DIVISIONS = ("Jogadores", "Equipa técnica", "Performance/Médico", "Comunicação", "Direção", "Staff 1", "Staff 2")
MAX_MEALS, MAX_OPTIONS, MAX_EXTRAS, MAX_ADDED, MAX_LIBRARY = 4, 10, 50, 60, 300
KINDS = ("marmita", "snack")
NUTRITION = (("kcal", 5000), ("protein", 500), ("carbs", 900), ("fat", 500))
_TIME = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
_TOKEN = re.compile(r"^[A-Za-z0-9_-]{12,40}$")


def initialize(c):
    c.execute("""CREATE TABLE IF NOT EXISTS v2_team_order_divisions (
        id TEXT PRIMARY KEY, team_id TEXT NOT NULL REFERENCES v2_report_teams(id),
        name TEXT NOT NULL, position INTEGER NOT NULL, is_squad INTEGER NOT NULL DEFAULT 0)""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_team_order_people (
        id TEXT PRIMARY KEY, team_id TEXT NOT NULL REFERENCES v2_report_teams(id),
        division_id TEXT NOT NULL REFERENCES v2_team_order_divisions(id), name TEXT NOT NULL)""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_team_order_forms (
        id TEXT PRIMARY KEY, team_id TEXT NOT NULL REFERENCES v2_report_teams(id),
        token TEXT NOT NULL UNIQUE, title TEXT NOT NULL,
        deliver_on TEXT NOT NULL, deliver_time TEXT NOT NULL, place TEXT NOT NULL,
        closes_on TEXT NOT NULL, closes_time TEXT NOT NULL,
        data_json TEXT NOT NULL, roster_json TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)""")
    # person_key: a:<atleta>, p:<pessoa>, n:<nome escrito no link>, x:<extra> ou d:<sorteado por quem faltou>.
    c.execute("""CREATE TABLE IF NOT EXISTS v2_team_order_answers (
        form_id TEXT NOT NULL REFERENCES v2_team_order_forms(id), person_key TEXT NOT NULL,
        source TEXT NOT NULL, name TEXT NOT NULL, division_id TEXT NOT NULL, division_name TEXT NOT NULL,
        choices_json TEXT NOT NULL, note TEXT NOT NULL, recorded_at BIGINT NOT NULL, seq BIGINT NOT NULL,
        PRIMARY KEY(form_id,person_key))""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_team_order_images (
        id TEXT PRIMARY KEY, team_id TEXT NOT NULL REFERENCES v2_report_teams(id),
        image_base64 TEXT NOT NULL, created_at TEXT NOT NULL)""")
    # Biblioteca de refeições de cada equipa (29/12/2026): porções standard, com valores por porção.
    c.execute("""CREATE TABLE IF NOT EXISTS v2_team_order_library (
        id TEXT PRIMARY KEY, team_id TEXT NOT NULL REFERENCES v2_report_teams(id),
        kind TEXT NOT NULL, name TEXT NOT NULL, sides TEXT NOT NULL, allergens TEXT NOT NULL,
        kcal DOUBLE PRECISION, protein DOUBLE PRECISION, carbs DOUBLE PRECISION, fat DOUBLE PRECISION,
        dish_id TEXT, image_id TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)""")


def public_base():
    return os.environ.get("MILE_ORDER_PUBLIC_URL", "https://themile.pt/apps/the-mile-booking/pedido").rstrip("/")


def _now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _local(now=None):
    return (now or datetime.now(timezone.utc)).astimezone(LISBON)


def _team(c, team_id):
    if not c.execute("SELECT 1 FROM v2_report_teams WHERE id=?", (team_id,)).fetchone():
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


def _hour(value):
    value = _text(value, 5, "invalid_order_time", required=True)
    if not _TIME.match(value):
        raise ValueError("invalid_order_time")
    return value


def fold(text):
    text = unicodedata.normalize("NFD", text)
    return " ".join("".join(ch for ch in text if not unicodedata.combining(ch)).lower().split())


# ---------- divisões ----------
def _division_rows(c, team_id):
    return [dict(r) for r in c.execute(
        "SELECT * FROM v2_team_order_divisions WHERE team_id=? ORDER BY position,name", (team_id,)).fetchall()]


def divisions(c, team_id):
    """Divisões com as pessoas. Na primeira vez cria as divisões propostas."""
    _team(c, team_id)
    rows = _division_rows(c, team_id)
    if not rows:
        for i, name in enumerate(DIVISIONS):
            c.execute("INSERT INTO v2_team_order_divisions VALUES(?,?,?,?,?)",
                      (secrets.token_hex(16), team_id, name, i, 1 if i == 0 else 0))
        rows = _division_rows(c, team_id)
    people = {}
    for r in c.execute("SELECT * FROM v2_team_order_people WHERE team_id=? ORDER BY name", (team_id,)).fetchall():
        people.setdefault(r["division_id"], []).append({"id": r["id"], "name": r["name"]})
    squad = _squad(c, team_id, _local().date().isoformat())
    return [{"id": r["id"], "name": r["name"], "squad": bool(r["is_squad"]),
             "people": [{"id": None, "name": n} for _, n in squad] if r["is_squad"] else people.get(r["id"], [])}
            for r in rows]


def _squad(c, team_id, day):
    seen = {}
    for r in c.execute("""SELECT m.athlete_id,a.name FROM v2_report_memberships m
        JOIN v2_athletes a ON a.id=m.athlete_id WHERE m.team_id=? AND a.archived_at IS NULL
        AND m.started_on<=? AND (m.ended_on IS NULL OR m.ended_on>=?) ORDER BY a.name""", (team_id, day, day)).fetchall():
        seen[r["athlete_id"]] = r["name"]
    return list(seen.items())


def _division(c, team_id, division_id):
    row = c.execute("SELECT * FROM v2_team_order_divisions WHERE id=? AND team_id=?", (division_id, team_id)).fetchone()
    if not row:
        raise LookupError("order_division_not_found")
    return dict(row)


def _free_name(c, team_id, name, except_id=""):
    for r in _division_rows(c, team_id):
        if r["id"] != except_id and fold(r["name"]) == fold(name):
            raise ValueError("duplicate_order_division")
    if fold(name) == "extras":
        raise ValueError("duplicate_order_division")


def create_division(c, team_id, name):
    divisions(c, team_id)
    name = _text(name, 60, "invalid_order_division", required=True)
    _free_name(c, team_id, name)
    rows = _division_rows(c, team_id)
    if len(rows) >= 30:
        raise ValueError("too_many_order_divisions")
    key = secrets.token_hex(16)
    c.execute("INSERT INTO v2_team_order_divisions VALUES(?,?,?,?,0)",
              (key, team_id, name, max([r["position"] for r in rows] or [-1]) + 1))
    return key


def rename_division(c, team_id, division_id, name):
    _division(c, team_id, division_id)
    name = _text(name, 60, "invalid_order_division", required=True)
    _free_name(c, team_id, name, division_id)
    c.execute("UPDATE v2_team_order_divisions SET name=? WHERE id=?", (name, division_id))


def order_divisions(c, team_id, ids):
    known = {r["id"] for r in _division_rows(c, team_id)}
    if not isinstance(ids, list) or len(ids) != len(known) or set(map(str, ids)) != known:
        raise ValueError("invalid_order_division")
    for i, key in enumerate(ids):
        c.execute("UPDATE v2_team_order_divisions SET position=? WHERE id=?", (i, key))


def delete_division(c, team_id, division_id):
    row = _division(c, team_id, division_id)
    if row["is_squad"]:
        raise ValueError("order_squad_division")
    if c.execute("SELECT 1 FROM v2_team_order_people WHERE division_id=?", (division_id,)).fetchone():
        raise ValueError("order_division_not_empty")
    c.execute("DELETE FROM v2_team_order_divisions WHERE id=?", (division_id,))


def add_person(c, team_id, division_id, name):
    row = _division(c, team_id, division_id)
    if row["is_squad"]:
        raise ValueError("order_squad_division")
    name = _text(name, 80, "invalid_order_person", required=True)
    people = c.execute("SELECT name FROM v2_team_order_people WHERE division_id=?", (division_id,)).fetchall()
    if len(people) >= 200 or any(fold(p["name"]) == fold(name) for p in people):
        raise ValueError("duplicate_order_person")
    key = secrets.token_hex(16)
    c.execute("INSERT INTO v2_team_order_people VALUES(?,?,?,?)", (key, team_id, division_id, name))
    return key


def update_person(c, team_id, person_id, payload):
    row = c.execute("SELECT * FROM v2_team_order_people WHERE id=? AND team_id=?", (person_id, team_id)).fetchone()
    if not row:
        raise LookupError("order_person_not_found")
    name = _text(payload.get("name", row["name"]), 80, "invalid_order_person", required=True)
    target = _division(c, team_id, payload.get("division_id") or row["division_id"])
    if target["is_squad"]:
        raise ValueError("order_squad_division")
    c.execute("UPDATE v2_team_order_people SET name=?,division_id=? WHERE id=?", (name, target["id"], person_id))


def delete_person(c, team_id, person_id):
    if not c.execute("SELECT 1 FROM v2_team_order_people WHERE id=? AND team_id=?", (person_id, team_id)).fetchone():
        raise LookupError("order_person_not_found")
    c.execute("DELETE FROM v2_team_order_people WHERE id=?", (person_id,))


# ---------- biblioteca de refeições ----------
def _nutrition(raw):
    """Os quatro valores por porção, ou ``None`` se estiverem todos vazios."""
    raw = raw or {}
    if not isinstance(raw, dict):
        raise ValueError("invalid_order_nutrition")
    given = {k: raw.get(k) for k, _ in NUTRITION if raw.get(k) not in (None, "")}
    if not given:
        return None
    if len(given) != len(NUTRITION):
        raise ValueError("incomplete_order_nutrition")
    out = {}
    for key, top in NUTRITION:
        value = given[key]
        if isinstance(value, bool):
            raise ValueError("invalid_order_nutrition")
        try:
            value = float(str(value).strip().replace(",", "."))
        except ValueError as exc:
            raise ValueError("invalid_order_nutrition") from exc
        if not 0 <= value <= top:
            raise ValueError("invalid_order_nutrition")
        out[key] = round(value, 1)
    return out


def _library_item(row):
    values = {k: row[k] for k, _ in NUTRITION}
    return {**{k: row[k] for k in ("id", "kind", "name", "sides", "allergens", "dish_id", "image_id")},
            "nutrition": None if any(v is None for v in values.values()) else {k: round(float(v), 1) for k, v in values.items()}}


def library(c, team_id):
    _team(c, team_id)
    items = [_library_item(r) for r in c.execute("SELECT * FROM v2_team_order_library WHERE team_id=?", (team_id,)).fetchall()]
    return sorted(items, key=lambda i: (KINDS.index(i["kind"]), fold(i["name"])))


def _library_row(c, team_id, item_id):
    row = c.execute("SELECT * FROM v2_team_order_library WHERE id=? AND team_id=?", (str(item_id), team_id)).fetchone()
    if not row:
        raise LookupError("order_library_not_found")
    return row


def save_library(c, team_id, payload, item_id=None):
    """Cria ou altera uma refeição. Os formulários ainda abertos passam a mostrar a versão nova."""
    items = library(c, team_id)
    old = _library_item(_library_row(c, team_id, item_id)) if item_id else None
    if payload.get("kind") not in KINDS:
        raise ValueError("invalid_order_kind")
    if not item_id and len(items) >= MAX_LIBRARY:
        raise ValueError("too_many_order_library")
    name = _text(_text(payload.get("name"), 100_000, "invalid_order_option", required=True), 300, "order_text_too_long")
    if any(i["id"] != item_id and i["kind"] == payload["kind"] and fold(i["name"]) == fold(name) for i in items):
        raise ValueError("duplicate_order_library")
    image_id = payload.get("image_id") or None
    if image_id and not c.execute("SELECT 1 FROM v2_team_order_images WHERE id=? AND team_id=?", (str(image_id), team_id)).fetchone():
        raise ValueError("invalid_order_image")
    dish = payload.get("dish_id") or None
    if dish and not c.execute("SELECT 1 FROM v2_dish_library WHERE id=?", (str(dish),)).fetchone():
        dish = None
    values = _nutrition(payload.get("nutrition")) or {}
    fields = (payload["kind"], name, _text(payload.get("sides"), 300, "order_text_too_long"), _text(payload.get("allergens"), 300, "order_text_too_long"),
              *(values.get(k) for k, _ in NUTRITION), dish, image_id, _now())
    if old:
        c.execute("""UPDATE v2_team_order_library SET kind=?,name=?,sides=?,allergens=?,kcal=?,protein=?,carbs=?,fat=?,dish_id=?,image_id=?,updated_at=?
            WHERE id=?""", (*fields, item_id))
        _refresh_open_forms(c, team_id, item_id)
        return item_id
    key = secrets.token_hex(16)
    c.execute("""INSERT INTO v2_team_order_library(kind,name,sides,allergens,kcal,protein,carbs,fat,dish_id,image_id,updated_at,id,team_id,created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)""", (*fields, key, team_id, _now()))
    return key


def delete_library(c, team_id, item_id):
    """Os formulários que já a usam ficam com a cópia que têm."""
    _library_row(c, team_id, item_id)
    c.execute("DELETE FROM v2_team_order_library WHERE id=?", (item_id,))


def import_library(c, team_id):
    """Traz os pratos já usados em formulários desta equipa que ainda não estão na biblioteca."""
    have, added = {(i["kind"], fold(i["name"])) for i in library(c, team_id)}, 0
    for u in list_forms(c, team_id)["used"]:
        kind = "snack" if re.search(r"snack|lanche", fold(u["meal"])) else "marmita"
        if (kind, fold(u["name"])) not in have and len(have) < MAX_LIBRARY:
            save_library(c, team_id, {**u, "kind": kind})
            have.add((kind, fold(u["name"])))
            added += 1
    return added


def _from_library(item):
    return {k: item[k] for k in ("name", "sides", "allergens", "dish_id", "image_id", "nutrition")}


def _refresh_open_forms(c, team_id, item_id):
    fresh = _from_library(_library_item(_library_row(c, team_id, item_id)))
    for row in c.execute("SELECT * FROM v2_team_order_forms WHERE team_id=?", (team_id,)).fetchall():
        form = _load(row)
        hits = [o for m in form["data"]["meals"] for o in m["options"] if o.get("library_id") == item_id]
        if hits and not is_closed(form):
            for o in hits:
                o.update(fresh)
            c.execute("UPDATE v2_team_order_forms SET data_json=?,updated_at=? WHERE id=?", (json.dumps(form["data"], ensure_ascii=False), _now(), form["id"]))


# ---------- formulários ----------
def _meals(c, team_id, raw, live=True):
    """``live``: num formulário aberto, uma opção da biblioteca segue sempre a versão atual da refeição."""
    shelf = {i["id"]: i for i in library(c, team_id)}
    if not isinstance(raw, list) or not 1 <= len(raw) <= MAX_MEALS:
        raise ValueError("invalid_order_meals")
    out, ids = [], set()

    def ident(value):
        value = value if isinstance(value, str) and re.fullmatch(r"[a-z0-9]{8}", value) and value not in ids else secrets.token_hex(4)
        ids.add(value)
        return value

    for meal in raw:
        if not isinstance(meal, dict) or not isinstance(meal.get("options") or [], list) or len(meal.get("options") or []) > MAX_OPTIONS:
            raise ValueError("invalid_order_meals")
        options = []
        for o in meal.get("options") or []:
            if not isinstance(o, dict):
                raise ValueError("invalid_order_option")
            dish, image = o.get("dish_id") or None, o.get("image_id") or None
            if dish and not c.execute("SELECT 1 FROM v2_dish_library WHERE id=?", (str(dish),)).fetchone():
                dish = None
            if image and not c.execute("SELECT 1 FROM v2_team_order_images WHERE id=? AND team_id=?", (str(image), team_id)).fetchone():
                raise ValueError("invalid_order_image")
            name = _text(o.get("name"), 100_000, "invalid_order_option", required=True)
            # A biblioteca de ementas aceita nomes até 200 caracteres: o limite daqui fica acima disso.
            options.append({"id": ident(o.get("id")), "name": _text(name, 300, "order_text_too_long"),
                            "sides": _text(o.get("sides"), 300, "order_text_too_long"),
                            "allergens": _text(o.get("allergens"), 300, "order_text_too_long"),
                            "dish_id": dish, "image_id": image, "nutrition": _nutrition(o.get("nutrition")), "library_id": None})
            item = shelf.get(o.get("library_id")) if isinstance(o.get("library_id"), str) else None
            if item:
                options[-1]["library_id"] = item["id"]
                if live:
                    options[-1].update(_from_library(item))
        out.append({"id": ident(meal.get("id")), "name": _text(meal.get("name"), 40, "invalid_order_meals", required=True),
                    "options": options})
    if len({fold(m["name"]) for m in out}) != len(out):
        raise ValueError("invalid_order_meals")
    return out


def _fields(payload):
    deliver_on, closes_on = teams.valid_date(payload.get("deliver_on")), teams.valid_date(payload.get("closes_on"))
    deliver_time, closes_time = _hour(payload.get("deliver_time")), _hour(payload.get("closes_time"))
    if (closes_on, closes_time) > (deliver_on, deliver_time):
        raise ValueError("order_closes_after_delivery")
    return (_text(payload.get("title"), 120, "invalid_order_title", required=True), deliver_on, deliver_time,
            _text(payload.get("place"), 160, "invalid_order_place"), closes_on, closes_time)


def _game(value):
    """Jogo do pedido: {opponent, date, time}; ``None`` = sem jogo. A hora pode faltar no calendário."""
    if not value:
        return None
    if not isinstance(value, dict):
        raise ValueError("invalid_order_game")
    when = _text(value.get("time"), 8, "invalid_order_game")[:5]
    return {"opponent": _text(value.get("opponent"), 120, "invalid_order_game"), "date": teams.valid_date(value.get("date")),
            "time": _hour(when) if when else ""}


def game_of(c, form):
    """Jogo a mostrar na capa. A hora segue o calendário da equipa, se o jogo lá continuar nesse dia."""
    data = form["data"]
    if "game" in data:
        game = data["game"]
    else:
        # Formulários anteriores a 28/12/2026: o jogo só estava no título («Jogo · Casa Pia»).
        old = re.fullmatch(r"Jogo(?: · (.+))?", form["title"])
        game = {"opponent": old.group(1) or "", "date": form["deliver_on"], "time": ""} if old else None
    if not game:
        return None
    for g in meals_v2.games(c, form["team_id"], game["date"]):
        if g["match_date"] == game["date"] and (not game["opponent"] or fold(g["opponent"]) == fold(game["opponent"])):
            when = (g["match_time"] or "")[:5]
            return {"opponent": game["opponent"] or g["opponent"], "date": game["date"], "time": when if _TIME.match(when) else game["time"]}
    return dict(game)


def _get(c, team_id, form_id):
    row = c.execute("SELECT * FROM v2_team_order_forms WHERE id=? AND team_id=?", (form_id, team_id)).fetchone()
    if not row:
        raise LookupError("order_form_not_found")
    return _load(row)


def _load(row):
    form = dict(row)
    form["data"] = json.loads(form.pop("data_json"))
    frozen = form.pop("roster_json")
    form["roster"] = json.loads(frozen) if frozen else None
    return form


def is_closed(form, now=None):
    return _local(now).strftime("%Y-%m-%d %H:%M") >= form["closes_on"] + " " + form["closes_time"]


def create_form(c, team_id, payload, now=None):
    """Novo formulário. Com ``copy_from`` aproveita refeições, opções e definições de outro."""
    divisions(c, team_id)
    data = {"meals": [{"id": secrets.token_hex(4), "name": n, "options": []} for n in ("Marmita", "Snack")],
            "off": [], "allergens": True, "nutrition": True, "notes": True, "random": True}
    if payload.get("copy_from"):
        data = _get(c, team_id, payload["copy_from"])["data"]
        data["meals"] = _meals(c, team_id, data["meals"])  # valores atuais da biblioteca
    data["game"] = _game(payload.get("game"))
    title, *rest = _fields(payload)
    if c.execute("SELECT COUNT(*) AS n FROM v2_team_order_forms WHERE team_id=?", (team_id,)).fetchone()["n"] >= 1000:
        raise ValueError("too_many_order_forms")
    key, stamp = secrets.token_hex(16), _now()
    c.execute("""INSERT INTO v2_team_order_forms(id,team_id,token,title,deliver_on,deliver_time,place,closes_on,closes_time,
        data_json,roster_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,NULL,?,?)""",
              (key, team_id, secrets.token_urlsafe(12), title, *rest, json.dumps(data, ensure_ascii=False), stamp, stamp))
    return key


def update_form(c, team_id, form_id, payload, now=None):
    form = _get(c, team_id, form_id)
    title, *rest = _fields(payload)
    meals = _meals(c, team_id, payload.get("meals"), live=not is_closed({"closes_on": rest[3], "closes_time": rest[4]}, now))
    keep = {m["id"]: {o["id"] for o in m["options"]} for m in meals}
    for a in _answers(c, form_id):
        if a["source"] == "draw":
            continue
        for meal_id, option_id in a["choices"].items():
            if option_id and option_id not in keep.get(meal_id, ()):
                raise ValueError("order_option_in_use")
    known = {r["id"] for r in _division_rows(c, team_id)}
    off = [d for d in (payload.get("off") or []) if d in known]
    if len(off) >= len(known):
        raise ValueError("order_no_divisions")
    data = {"meals": meals, "off": off, **{k: bool(payload.get(k, True)) for k in ("allergens", "nutrition", "notes", "random")}}
    data["game"] = _game(payload["game"]) if "game" in payload else game_of(c, form)
    c.execute("""UPDATE v2_team_order_forms SET title=?,deliver_on=?,deliver_time=?,place=?,closes_on=?,closes_time=?,
        data_json=?,updated_at=? WHERE id=?""", (title, *rest, json.dumps(data, ensure_ascii=False), _now(), form_id))
    if form["roster"] is not None and not is_closed(_get(c, team_id, form_id), now):
        # Prazo alargado: volta a aceitar respostas e desfaz o sorteio.
        c.execute("UPDATE v2_team_order_forms SET roster_json=NULL WHERE id=?", (form_id,))
        c.execute("DELETE FROM v2_team_order_answers WHERE form_id=? AND source='draw'", (form_id,))


def close_form(c, team_id, form_id, now=None):
    form = _get(c, team_id, form_id)
    if not is_closed(form, now):
        at = _local(now)
        c.execute("UPDATE v2_team_order_forms SET closes_on=?,closes_time=?,updated_at=? WHERE id=?",
                  (at.strftime("%Y-%m-%d"), at.strftime("%H:%M"), _now(), form_id))


def delete_form(c, team_id, form_id):
    _get(c, team_id, form_id)
    c.execute("DELETE FROM v2_team_order_answers WHERE form_id=?", (form_id,))
    c.execute("DELETE FROM v2_team_order_forms WHERE id=?", (form_id,))


def list_forms(c, team_id, now=None):
    divisions(c, team_id)
    forms, used = [], {}
    rows = c.execute("SELECT * FROM v2_team_order_forms WHERE team_id=? ORDER BY deliver_on DESC,created_at DESC", (team_id,)).fetchall()
    for row in rows:
        f = _load(row)
        forms.append({"id": f["id"], "title": f["title"], "deliver_on": f["deliver_on"], "closed": is_closed(f, now)})
        # Pratos já usados nesta equipa, com acompanhamentos e alergénios, para não voltar a escrever.
        for m in f["data"]["meals"]:
            for o in m["options"]:
                used.setdefault(o["dish_id"] or fold(o["name"]), {**{k: o[k] for k in ("name", "sides", "allergens", "dish_id", "image_id")}, "meal": m["name"]})
    return {"forms": forms, "divisions": divisions(c, team_id), "used": list(used.values())[:200], "library": library(c, team_id)}


# ---------- respostas ----------
def _answers(c, form_id):
    out = []
    for r in c.execute("SELECT * FROM v2_team_order_answers WHERE form_id=? ORDER BY seq,person_key", (form_id,)).fetchall():
        a = dict(r)
        a["choices"] = json.loads(a.pop("choices_json"))
        out.append(a)
    return out


def roster(c, form):
    """Quem deve responder: [{key,name,division_id,division}]. Depois do fecho é a lista guardada."""
    if form["roster"] is not None:
        return form["roster"]
    out = []
    for d in _division_rows(c, form["team_id"]):
        if d["id"] in form["data"]["off"]:
            continue
        if d["is_squad"]:
            people = [("a:" + k, n) for k, n in _squad(c, form["team_id"], form["deliver_on"])]
        else:
            people = [("p:" + r["id"], r["name"]) for r in c.execute(
                "SELECT id,name FROM v2_team_order_people WHERE division_id=? ORDER BY name", (d["id"],)).fetchall()]
        out += [{"key": k, "name": n, "division_id": d["id"], "division": d["name"]} for k, n in people]
    return out


def _write(c, form_id, key, source, name, division_id, division_name, choices, note):
    """Grava por cima: vale sempre a última resposta de cada pessoa."""
    seq = time.time_ns() // 1000
    c.execute("""INSERT INTO v2_team_order_answers(form_id,person_key,source,name,division_id,division_name,choices_json,note,recorded_at,seq)
        VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(form_id,person_key) DO UPDATE SET source=excluded.source,name=excluded.name,
        division_id=excluded.division_id,division_name=excluded.division_name,choices_json=excluded.choices_json,
        note=excluded.note,recorded_at=excluded.recorded_at,seq=excluded.seq""",
              (form_id, key, source, name, division_id, division_name, json.dumps(choices), note, int(time.time()), seq))


def settle(c, form, now=None):
    """Depois do fecho: guarda a lista de pessoas e sorteia, uma só vez, um extra por quem faltou."""
    if not is_closed(form, now):
        return form
    if form["roster"] is None:
        people = roster(c, form)
        c.execute("UPDATE v2_team_order_forms SET roster_json=? WHERE id=? AND roster_json IS NULL",
                  (json.dumps(people, ensure_ascii=False), form["id"]))
        form["roster"] = people
    answers = {a["person_key"] for a in _answers(c, form["id"])}
    meals = [m for m in form["data"]["meals"] if m["options"]]
    missing = {p["key"] for p in form["roster"] if p["key"] not in answers} if form["data"]["random"] and meals else set()
    for key in answers:
        if key.startswith("d:") and key[2:] not in missing:
            c.execute("DELETE FROM v2_team_order_answers WHERE form_id=? AND person_key=?", (form["id"], key))
    for person in form["roster"]:
        key = "d:" + person["key"]
        if person["key"] in missing and key not in answers:
            choices = {m["id"]: secrets.choice(m["options"])["id"] for m in meals}
            c.execute("""INSERT INTO v2_team_order_answers(form_id,person_key,source,name,division_id,division_name,choices_json,note,recorded_at,seq)
                VALUES(?,?,'draw','','','',?,'',?,?) ON CONFLICT(form_id,person_key) DO NOTHING""",
                      (form["id"], key, json.dumps(choices), int(time.time()), time.time_ns() // 1000))
    return form


def view(c, team_id, form_id, now=None):
    form = settle(c, _get(c, team_id, form_id), now)
    names = {r["id"]: r["name"] for r in _division_rows(c, team_id)}
    people = roster(c, form)
    answers = _answers(c, form_id)
    have = {a["person_key"] for a in answers}
    rows, extra = [], 0
    for a in answers:
        name = a["name"]
        if not name:
            extra += 1
            name = "Extra %d" % extra
        rows.append({"key": a["person_key"] if a["source"] != "draw" else "", "name": name, "unnamed": not a["name"],
                     "source": a["source"], "division_id": a["division_id"],
                     "division": names.get(a["division_id"], a["division_name"]) or "Extras",
                     "choices": a["choices"], "note": a["note"], "recorded_at": a["recorded_at"]})
    return {"form": {"id": form["id"], "title": form["title"], "deliver_on": form["deliver_on"], "deliver_time": form["deliver_time"],
                     "place": form["place"], "closes_on": form["closes_on"], "closes_time": form["closes_time"],
                     "closed": is_closed(form, now), "url": public_base() + "?t=" + form["token"], **form["data"], "game": game_of(c, form)},
            "roster": [{"key": p["key"], "name": p["name"], "division_id": p["division_id"],
                        "division": names.get(p["division_id"], p["division"]), "answered": p["key"] in have} for p in people],
            "rows": rows}


def _choices(form, raw, partial=False):
    if not isinstance(raw, dict):
        raise ValueError("invalid_order_choice")
    out = {}
    for m in form["data"]["meals"]:
        if not m["options"]:
            continue
        value = raw.get(m["id"]) or None
        if value is not None and value not in {o["id"] for o in m["options"]}:
            raise ValueError("invalid_order_choice")
        if value is None and not partial:
            raise ValueError("incomplete_order")
        out[m["id"]] = value
    if not any(out.values()):
        raise ValueError("incomplete_order")
    return out


def admin_answer(c, team_id, form_id, payload):
    """Escolher (ou corrigir) por alguém no backoffice, mesmo depois do fecho."""
    form = _get(c, team_id, form_id)
    key = str(payload.get("key") or "")
    note = _text(payload.get("note"), 200, "invalid_order_note")
    person = next((p for p in roster(c, form) if p["key"] == key), None)
    if person:
        _write(c, form_id, key, "admin", person["name"], person["division_id"], person["division"], _choices(form, payload.get("choices")), note)
        return
    old = next((a for a in _answers(c, form_id) if a["person_key"] == key and a["source"] != "draw"), None)
    if not old:
        raise LookupError("order_person_not_found")
    c.execute("UPDATE v2_team_order_answers SET choices_json=?,note=?,recorded_at=? WHERE form_id=? AND person_key=?",
              (json.dumps(_choices(form, payload.get("choices"), partial=old["source"] == "extra")), note, int(time.time()), form_id, key))


def delete_answer(c, team_id, form_id, key):
    _get(c, team_id, form_id)
    if str(key).startswith("d:") or not c.execute(
            "SELECT 1 FROM v2_team_order_answers WHERE form_id=? AND person_key=?", (form_id, key)).fetchone():
        raise LookupError("order_person_not_found")
    c.execute("DELETE FROM v2_team_order_answers WHERE form_id=? AND person_key=?", (form_id, key))


def add_extras(c, team_id, form_id, payload):
    form = _get(c, team_id, form_id)
    name = _text(payload.get("name"), 80, "invalid_order_person")
    try:
        qty = 1 if name else int(payload.get("qty") or 1)
    except (TypeError, ValueError):
        raise ValueError("invalid_order_qty")
    if not 1 <= qty <= MAX_EXTRAS:
        raise ValueError("invalid_order_qty")
    if c.execute("SELECT COUNT(*) AS n FROM v2_team_order_answers WHERE form_id=? AND source='extra'", (form_id,)).fetchone()["n"] + qty > 500:
        raise ValueError("invalid_order_qty")
    division = _division(c, team_id, payload["division_id"]) if payload.get("division_id") else {"id": "", "name": ""}
    choices = _choices(form, payload.get("choices"), partial=True)
    note = _text(payload.get("note"), 200, "invalid_order_note")
    for _ in range(qty):
        _write(c, form_id, "x:" + secrets.token_hex(8), "extra", name, division["id"], division["name"], choices, note)
    return qty


# ---------- link público ----------
def _public_form(c, token):
    if not isinstance(token, str) or not _TOKEN.match(token):
        raise LookupError("order_form_not_found")
    row = c.execute("SELECT * FROM v2_team_order_forms WHERE token=?", (token,)).fetchone()
    if not row:
        raise LookupError("order_form_not_found")
    return _load(row)


def _public_key(form, key):
    return hashlib.sha256((form["token"] + "|" + key).encode()).hexdigest()[:24]


def _club_color(im):
    """Cor do topo da capa: a cor escura mais presente no emblema (azul, no azul e amarelo)."""
    small = im.copy()
    small.thumbnail((96, 96))
    hues = {}
    raw = small.tobytes()
    for r, g, b, a in zip(raw[::4], raw[1::4], raw[2::4], raw[3::4]):
        h, l, s = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
        if a < 200 or s < .3 or not .08 < l < .85:
            continue
        x = hues.setdefault(int(h * 12 + .5) % 12, [0, 0, 0, 0, 0])
        for i, v in enumerate((1, r, g, b, .3 * r + .59 * g + .11 * b)):
            x[i] += v
    total = sum(x[0] for x in hues.values())
    if total < 60:
        return "#3f5a7d"  # emblema a preto e branco: azul The Mile
    n, r, g, b, _ = min((x for x in hues.values() if x[0] >= .12 * total), key=lambda x: x[4] / x[0],
                        default=max(hues.values()))
    h, _, s = colorsys.rgb_to_hls(r / n / 255, g / n / 255, b / n / 255)
    return "#%02x%02x%02x" % tuple(round(v * 255) for v in colorsys.hls_to_rgb(h, .33, min(max(s, .52), .66)))


@functools.lru_cache(maxsize=64)
def _emblem_art(encoded):
    """(PNG para a capa, cor do clube). Um emblema sobre fundo branco fica recortado."""
    raw = base64.b64decode(encoded)
    im = Image.open(io.BytesIO(raw)).convert("RGBA")
    corners = [(0, 0), (im.width - 1, 0), (0, im.height - 1), (im.width - 1, im.height - 1)]
    if all(im.getpixel(p)[3] > 250 and min(im.getpixel(p)[:3]) > 238 for p in corners):
        mask, key = im.convert("RGB"), (255, 0, 255)
        for p in corners:
            if mask.getpixel(p) != key:
                ImageDraw.floodfill(mask, p, key, thresh=60)
        diff = ImageChops.difference(mask, Image.new("RGB", im.size, key)).split()
        alpha = ImageChops.lighter(ImageChops.lighter(*diff[:2]), diff[2]).point(lambda v: 255 if v else 0)
        if sum(alpha.histogram()[128:]) > .12 * im.width * im.height:
            im.putalpha(alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(.7)))
    box = im.getchannel("A").point(lambda v: 255 if v > 20 else 0).getbbox()
    if box:
        im = im.crop(box)
    out = io.BytesIO()
    im.save(out, format="PNG")
    return out.getvalue(), _club_color(im)


def _emblem(c, team_id):
    row = c.execute("SELECT image_base64 FROM v2_report_emblems WHERE team_id=?", (team_id,)).fetchone()
    if not row:
        return None
    try:
        return _emblem_art(row["image_base64"])
    except (OSError, ValueError):
        return None


def public_view(c, token, now=None):
    form = _public_form(c, token)
    team = c.execute("SELECT club,name FROM v2_report_teams WHERE id=?", (form["team_id"],)).fetchone()
    data = form["data"]
    meals = [{"id": m["id"], "name": m["name"], "options": [
        {"id": o["id"], "name": o["name"], "sides": o["sides"], "photo": bool(o["dish_id"] or o["image_id"]),
         "allergens": o["allergens"] if data["allergens"] else "",
         "nutrition": o.get("nutrition") if data.get("nutrition", True) else None} for o in m["options"]]} for m in data["meals"] if m["options"]]
    state = "closed" if is_closed(form, now) else "open" if meals else "not_ready"
    emblem = _emblem(c, form["team_id"])
    return {"state": state, "club": team["club"], "emblem": bool(emblem), "color": emblem[1] if emblem else None, "title": form["title"], "game": game_of(c, form),
            "deliver_on": form["deliver_on"], "deliver_time": form["deliver_time"], "closes_on": form["closes_on"], "closes_time": form["closes_time"], "notes": data["notes"],
            "allergens": data["allergens"], "meals": meals if state == "open" else [],
            "divisions": [{"id": d["id"], "name": d["name"]} for d in _division_rows(c, form["team_id"]) if d["id"] not in data["off"]] if state == "open" else []}


def public_names(c, token, query, now=None):
    form = _public_form(c, token)
    words = fold(query if isinstance(query, str) else "")[:80].split()
    if is_closed(form, now) or sum(map(len, words)) < 2:
        return {"names": []}
    found = [p for p in roster(c, form) if all(any(w.startswith(q) for w in fold(p["name"]).split()) for q in words)]
    return {"names": [{"key": _public_key(form, p["key"]), "name": p["name"], "division": p["division"]} for p in found[:6]]}


def public_submit(c, token, payload, now=None):
    form = _public_form(c, token)
    if is_closed(form, now):
        raise ValueError("order_closed")
    choices = _choices(form, payload.get("choices"))
    note = _text(payload.get("note"), 200, "invalid_order_note") if form["data"]["notes"] else ""
    people = roster(c, form)
    person = None
    if payload.get("key"):
        person = next((p for p in people if _public_key(form, p["key"]) == payload["key"]), None)
        if not person:
            raise LookupError("order_person_not_found")
    else:
        # Nome que não estava na lista: se afinal existir nessa divisão, conta como essa pessoa.
        name = _text(payload.get("name"), 80, "invalid_order_person", required=True)
        division = next((d for d in _division_rows(c, form["team_id"]) if d["id"] == payload.get("division_id") and d["id"] not in form["data"]["off"]), None)
        if not division:
            raise ValueError("invalid_order_division")
        person = next((p for p in people if fold(p["name"]) == fold(name) and p["division_id"] == division["id"]), None)
        if not person:
            key = "n:" + hashlib.sha256((division["id"] + "|" + fold(name)).encode()).hexdigest()[:24]
            added = [a["person_key"] for a in _answers(c, form["id"]) if a["person_key"].startswith("n:")]
            if key not in added and len(added) >= MAX_ADDED:
                raise ValueError("too_many_order_people")
            person = {"key": key, "name": name, "division_id": division["id"], "division": division["name"]}
    _write(c, form["id"], person["key"], "form", person["name"], person["division_id"], person["division"], choices, note)
    return {"ok": True}


def public_emblem(c, token):
    form = _public_form(c, token)
    emblem = _emblem(c, form["team_id"])
    if not emblem:
        raise LookupError("not_found")
    return emblem[0]


def public_photo(c, token, option_id):
    """(dish_id, None) ou (None, bytes): só fotografias das opções deste formulário."""
    form = _public_form(c, token)
    for m in form["data"]["meals"]:
        for o in m["options"]:
            if o["id"] == option_id:
                if o["image_id"]:
                    return None, image(c, form["team_id"], o["image_id"])
                if o["dish_id"]:
                    return o["dish_id"], None
    raise LookupError("not_found")


# ---------- fotografias próprias ----------
def save_image(c, team_id, encoded):
    _team(c, team_id)
    if not isinstance(encoded, str) or not encoded or len(encoded) > 12_000_000:
        raise ValueError("invalid_order_image")
    try:
        with Image.open(io.BytesIO(base64.b64decode(encoded, validate=True))) as im:
            if im.format not in ("PNG", "JPEG", "WEBP") or im.width * im.height > 60_000_000:
                raise ValueError("invalid_order_image")
            im = ImageOps.exif_transpose(im).convert("RGBA")
            im.thumbnail((1000, 1000), Image.Resampling.LANCZOS)
            flat = Image.new("RGB", im.size, "white")
            flat.paste(im, mask=im.getchannel("A"))
            out = io.BytesIO()
            flat.save(out, format="JPEG", quality=84)
    except Exception as exc:
        raise ValueError("invalid_order_image") from exc
    key = secrets.token_hex(16)
    c.execute("INSERT INTO v2_team_order_images VALUES(?,?,?,?)", (key, team_id, base64.b64encode(out.getvalue()).decode("ascii"), _now()))
    return key


def image(c, team_id, image_id):
    row = c.execute("SELECT image_base64 FROM v2_team_order_images WHERE id=? AND team_id=?", (image_id, team_id)).fetchone()
    if not row:
        raise LookupError("not_found")
    return base64.b64decode(row["image_base64"])
