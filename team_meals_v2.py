"""Equipas · Menus e refeições (21/12/2026, aprovado no canvas «Equipas — Menus e refeições»).

Três partes, por equipa:

* Semanal — menus do centro de treinos (não aparecem na app dos jogadores). O pequeno-almoço
  tem uma base comum da equipa e, em cada dia, o que se acrescenta nesse dia; o almoço tem
  Sopa, Carne, Peixe, Guarnições, Saladas, Vegetais quentes e Sobremesa; o lanche é livre.
* Estágios — planos de refeições das deslocações. O jogo escolhe-se entre os próximos jogos
  do plantel (``v2_match_events``); as horas das refeições são sempre escritas à mão, com a
  sugestão das regras de horários ao lado; cada refeição tem blocos (mesas, servir, buffet…)
  com itens da base de dados de ementas (``v2_dish_library``) ou texto livre.
* Informações gerais — modelos de guidelines e regras de horários. Cada nutricionista é dono
  dos seus modelos em cada equipa: só ele os vê e altera, e não passam para outras equipas.

O conteúdo de cada documento guarda-se em JSON (validado aqui) para poder crescer sem
migrações. O PDF é gerado no browser (impressão em A4), como os relatórios das equipas.
"""
import base64
import io
import json
import os
import re
import secrets
from datetime import date, datetime, timedelta, timezone

from PIL import Image, ImageOps

import team_reports_v2 as teams
from team_meals_seed_v2 import THE_MILE_MEALS

# 28/12/2026: 7 refeições por dia. «coffee» passou a chamar-se «Snack da manhã» (a chave fica, para não
# mexer nos planos já feitos) e entra «psnack», o «Snack da tarde», entre o almoço e o lanche.
MEALS = ("breakfast", "coffee", "lunch", "psnack", "snack", "dinner", "supper")
LUNCH_PARTS = ("soup", "meat", "fish", "sides", "salads", "veg", "dessert")
BLOCK_KINDS = ("table", "serve", "buffet", "other")
LAYOUTS = ("classic", "compact", "visual")
PARTS = ("cover", "guidelines", "schedule", "contacts", "meals")
# Regras de horários sugeridas (calibradas com o plano J34: jogo às 18:00).
DEFAULT_RULES = [
    {"meal": "dinner", "day": -1, "mode": "fixed", "value": "20:00"},
    {"meal": "supper", "day": -1, "mode": "fixed", "value": "22:00"},
    {"meal": "breakfast", "day": 0, "mode": "before", "value": 480},
    {"meal": "coffee", "day": 0, "mode": "before", "value": 360},
    {"meal": "lunch", "day": 0, "mode": "before", "value": 210},
]
MAX_JSON = 400_000
_TIME = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


def initialize(c):
    c.execute("""CREATE TABLE IF NOT EXISTS v2_team_meal_base (
        team_id TEXT PRIMARY KEY REFERENCES v2_report_teams(id),
        breakfast_json TEXT NOT NULL, updated_at TEXT NOT NULL)""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_team_meal_weeks (
        team_id TEXT NOT NULL REFERENCES v2_report_teams(id),
        week_start TEXT NOT NULL, days_json TEXT NOT NULL, updated_at TEXT NOT NULL,
        PRIMARY KEY(team_id,week_start))""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_team_meal_templates (
        id TEXT PRIMARY KEY, team_id TEXT NOT NULL REFERENCES v2_report_teams(id),
        owner_id TEXT NOT NULL, name TEXT NOT NULL, data_json TEXT NOT NULL,
        is_default INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL)""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_team_meal_rules (
        team_id TEXT NOT NULL REFERENCES v2_report_teams(id), owner_id TEXT NOT NULL,
        rules_json TEXT NOT NULL, PRIMARY KEY(team_id,owner_id))""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_team_meal_camps (
        id TEXT PRIMARY KEY, team_id TEXT NOT NULL REFERENCES v2_report_teams(id),
        owner_id TEXT NOT NULL, match_date TEXT NOT NULL, match_time TEXT,
        opponent TEXT, venue TEXT, competition TEXT, round_label TEXT, hotel TEXT,
        template_id TEXT, data_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_team_meal_models (
        id TEXT PRIMARY KEY, team_id TEXT NOT NULL REFERENCES v2_report_teams(id),
        owner_id TEXT NOT NULL, name TEXT NOT NULL, meal_type TEXT NOT NULL,
        data_json TEXT NOT NULL, updated_at TEXT NOT NULL)""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_team_meal_library (
        id TEXT PRIMARY KEY, team_id TEXT NOT NULL REFERENCES v2_report_teams(id),
        owner_id TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL)""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_team_meal_seeded (
        team_id TEXT NOT NULL, owner_id TEXT NOT NULL, seed TEXT NOT NULL,
        PRIMARY KEY(team_id,owner_id,seed))""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_team_meal_images (
        id TEXT PRIMARY KEY, team_id TEXT NOT NULL REFERENCES v2_report_teams(id),
        owner_id TEXT NOT NULL, image_base64 TEXT NOT NULL, created_at TEXT NOT NULL)""")


def _now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _team(c, team_id):
    if not c.execute("SELECT 1 FROM v2_report_teams WHERE id=?", (team_id,)).fetchone():
        raise LookupError("unknown_team")


def _text(value, limit, code, required=False):
    if value is None:
        value = ""
    if not isinstance(value, str):
        raise ValueError(code)
    value = value.strip()
    if len(value) > limit or (required and not value):
        raise ValueError(code)
    return value


def _time(value, code="invalid_meal_time", required=False):
    value = _text(value, 5, code)
    if not value:
        if required:
            raise ValueError(code)
        return ""
    if not _TIME.match(value):
        raise ValueError(code)
    return value


def _dump(data):
    out = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    if len(out) > MAX_JSON:
        raise ValueError("meal_document_too_large")
    return out


def _items(raw, code, allow_sections=False):
    """Lista de itens: alimento (prato da base de dados ou texto livre, com nota opcional), nota ou
    instrução (texto em cor neutra, 21/12/2026), secção (só no buffet) ou imagem. Linhas vazias
    (ex.: a meio de uma edição) são ignoradas."""
    if raw is None:
        return []
    if not isinstance(raw, list) or len(raw) > 200:
        raise ValueError(code)
    out = []
    for it in raw:
        if not isinstance(it, dict):
            raise ValueError(code)
        kind = it.get("type") or "item"
        if kind == "section" and allow_sections:
            text = _text(it.get("text"), 120, code)
            if text:
                out.append({"type": "section", "text": text})
            continue
        if kind in ("note", "instruction"):
            text = _text(it.get("text"), 600, code)
            if text:
                out.append({"type": kind, "text": text})
            continue
        if kind not in ("item", "image"):
            raise ValueError(code)
        if kind == "image":
            out.append({"type": "image", "image": _text(it.get("image"), 64, code, True), "text": _text(it.get("text"), 300, code)})
            continue
        dish = _text(it.get("dish_id"), 64, code)
        text = _text(it.get("text"), 300, code)
        if not dish and not text:
            continue
        out.append({"type": "item", "dish_id": dish or None, "text": text, "note": _text(it.get("note"), 300, code)})
    return out


def _dish_names(c, ids):
    ids = sorted({i for i in ids if i})
    if not ids:
        return {}
    marks = ",".join("?" * len(ids))
    return {r["id"]: r["name_pt"] for r in c.execute(
        f"SELECT id,name_pt FROM v2_dish_library WHERE id IN ({marks})", tuple(ids)).fetchall()}


def _fill_names(c, items):
    """Os pratos guardam o id; o nome mostrado é sempre o atual da base de dados."""
    names = _dish_names(c, [it.get("dish_id") for it in items])
    for it in items:
        if it.get("dish_id") and it["dish_id"] in names:
            it["text"] = names[it["dish_id"]]
    return items


# ---------- Semanal ----------
def _monday(day):
    d = date.fromisoformat(teams.valid_date(day))
    return (d - timedelta(days=d.weekday())).isoformat()


def week(c, team_id, day):
    _team(c, team_id)
    start = _monday(day or date.today().isoformat())
    base = c.execute("SELECT breakfast_json FROM v2_team_meal_base WHERE team_id=?", (team_id,)).fetchone()
    row = c.execute("SELECT days_json,updated_at FROM v2_team_meal_weeks WHERE team_id=? AND week_start=?", (team_id, start)).fetchone()
    days = json.loads(row["days_json"]) if row else {}
    base_items = _fill_names(c, json.loads(base["breakfast_json"])) if base else []
    for d in days.values():
        _fill_names(c, d.get("breakfast", []))
        _fill_names(c, d.get("snack", []))
        for part in LUNCH_PARTS:
            _fill_names(c, d.get("lunch", {}).get(part, []))
    return {"week_start": start, "days": days, "base": base_items, "updated_at": row["updated_at"] if row else None,
            "lunch_parts": list(LUNCH_PARTS)}


def save_week(c, team_id, week_start, days):
    _team(c, team_id)
    start = _monday(week_start)
    if not isinstance(days, dict) or len(days) > 7:
        raise ValueError("invalid_week_menu")
    first = date.fromisoformat(start)
    allowed = {(first + timedelta(days=i)).isoformat() for i in range(7)}
    clean = {}
    for day, d in days.items():
        if day not in allowed or not isinstance(d, dict):
            raise ValueError("invalid_week_menu")
        lunch = d.get("lunch") or {}
        if not isinstance(lunch, dict):
            raise ValueError("invalid_week_menu")
        entry = {"breakfast": _items(d.get("breakfast"), "invalid_week_menu"),
                 "lunch": {p: _items(lunch.get(p), "invalid_week_menu") for p in LUNCH_PARTS},
                 "snack": _items(d.get("snack"), "invalid_week_menu"),
                 "closed": bool(d.get("closed")), "note": _text(d.get("note"), 200, "invalid_week_menu")}
        if entry["closed"] or entry["note"] or entry["breakfast"] or entry["snack"] or any(entry["lunch"].values()):
            clean[day] = entry
    c.execute("DELETE FROM v2_team_meal_weeks WHERE team_id=? AND week_start=?", (team_id, start))
    if clean:
        c.execute("INSERT INTO v2_team_meal_weeks VALUES(?,?,?,?)", (team_id, start, _dump(clean), _now()))


def copy_week(c, team_id, source, target):
    _team(c, team_id)
    src, dst = _monday(source), _monday(target)
    row = c.execute("SELECT days_json FROM v2_team_meal_weeks WHERE team_id=? AND week_start=?", (team_id, src)).fetchone()
    if not row:
        raise LookupError("week_menu_not_found")
    shift = (date.fromisoformat(dst) - date.fromisoformat(src)).days
    days = {(date.fromisoformat(k) + timedelta(days=shift)).isoformat(): v for k, v in json.loads(row["days_json"]).items()}
    save_week(c, team_id, dst, days)


def save_base(c, team_id, items):
    _team(c, team_id)
    clean = _items(items, "invalid_breakfast_base")
    c.execute("DELETE FROM v2_team_meal_base WHERE team_id=?", (team_id,))
    c.execute("INSERT INTO v2_team_meal_base VALUES(?,?,?)", (team_id, _dump(clean), _now()))


# ---------- Informações gerais: modelos de guidelines ----------
# «Modelo The Mile» (21/12/2026): as guidelines do plano de estágio de exemplo (J34), dadas a cada
# nutricionista em cada equipa como ponto de partida. É uma cópia dele: pode alterá-la ou apagá-la
# (apagada, não volta a aparecer).
THE_MILE_NAME = "Modelo The Mile"
_P = lambda t: {"type": "point", "text": t}
THE_MILE_TEMPLATE = {
    "intro": "Este documento fornece as orientações necessárias para que as refeições em estágio da equipa decorram de acordo com o rigor, condições e contexto que pretendemos.",
    "sections": [
        {"title": "Orientação para preparação/confeção", "items": [
            _P("Não utilizar caldos ou concentrados alimentares tipo «Knorr», «Maggi», etc."),
            _P("Deverão utilizar o mínimo de azeite possível em todos os preparados."),
            _P("Sem maionese, óleo, ou outros molhos ou gorduras na confeção e tempero dos alimentos."),
            _P("Temperar de forma normal (sal e pimenta), sem necessidade de redução ao teor de sal."),
            _P("Não utilizar demasiadas especiarias nem picantes."),
            _P("Recomendamos utilizar 1 colher de sopa de azeite por cada 3 pessoas que vão usufruir da refeição (por exemplo, num estufado para 30 pessoas, devem usar 10 colheres de sopa de azeite)."),
            _P("Quando é descrito o tipo de confeção culinária, devem respeitar as seguintes indicações específicas:\n"
               "Estufados: podem utilizar cebola, alho, tomate, pimento, louro, sumo de limão, juntamente com a peça de carne ou peixe a cozinhar - só ligar o fogão no final.\n"
               "Assados: combinar com água, sumo de limão e/ou cerveja sem álcool. Mais uma vez, juntando cebola, alho, tomate, curgete, chuchu e pimento ajudará a acrescentar mais «sumo» a este preparado.\n"
               "Grelhados: cozinhar o alimento numa base quente sem qualquer tipo de gordura (azeite, manteiga, óleos ou outras fontes de gordura) em contacto ou com o mínimo possível (utilizar azeite em spray ou untar a frigideira com guardanapo)."),
        ]},
        {"title": "Sopas, legumes e saladas", "items": [
            _P("É importante não fazer o estrugido inicial na sopa, de forma a não acrescentar qualquer fonte de gordura."),
            _P("Não há necessidade de redução de batata nem de sal."),
            _P("A textura deverá ser mais líquida e cremosa, ao invés de pastosa/grossa."),
            _P("Os legumes cozidos, salteados ou grelhados deverão sempre apresentar-se bem cozinhados, evitando uma textura mais crua."),
            _P("Não deve ser colocado tempero nas saladas/legumes, ficando ao critério de cada pessoa a sua utilização."),
        ]},
        {"title": "Carnes e peixes", "items": [
            _P("Todas as carnes deverão ser cortes magros com o mínimo teor possível de gordura, apresentados sem gordura ou peles visíveis."),
            _P("Os peixes deverão ser apresentados em filete, lombo ou medalhões, sem espinhas e/ou peles visíveis."),
        ]},
        {"title": "Disposição e apresentação do catering", "items": [
            _P("Todos os alimentos quentes deverão ser servidos quentes, sendo providenciados todos os cuidados para que a sua temperatura se mantenha."),
            _P("Para o tempero das saladas/hortícolas, deve ser disponibilizado unicamente azeite virgem extra e várias variedades de vinagres (balsâmico e normal)."),
            _P("Todos os alimentos devem estar expostos e prontos 10 minutos antes da hora prevista."),
            _P("Por favor, estejam preparados para reabastecer rapidamente sempre que algum alimento terminar, estando sempre os elementos do catering (mínimo 2 pessoas) atentos a essa necessidade."),
            _P("Nunca apresentar rechauds com fundo de gordura."),
            _P("Por favor, rotular os rechauds com o nome dos pratos/guarnições em português e inglês. Ex: Bifes de frango/Chicken steak."),
            _P("Providenciar os equipamentos/materiais necessários nas mesas/salas, da forma descrita e solicitada no plano."),
            _P("As sopas deverão ser sempre servidas à mesa pelos elementos do catering (mínimo 2 pessoas), imediatamente após o último jogador se sentar na mesa."),
            _P("O layout da sala deverá ser: uma mesa para os jogadores, com afastamento adequado entre lugares e uma mesa para os elementos do staff, com afastamento adequado entre lugares."),
            _P("A adição de alimentos não descritos no plano só é permitida mediante aviso prévio aos elementos do staff do clube, assim como qualquer outra sugestão de preparação ou apresentação."),
            {"type": "image", "image": "@buffet", "text": "Representação gráfica da ordem e organização pretendida"},
        ]},
    ],
    "contact": {"role": "Nutricionista",
                "message": "O plano de refeições está sujeito a alterações. Algum comentário, dúvida ou questão, poderá ser feito para os contactos abaixo enumerados. Obrigado pela atenção, agradecemos o cuidado."},
}
_BUFFET = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static", "team-meals-the-mile-buffet.jpg")


def _seed_the_mile(c, team_id, owner_id, owner=None):
    """Dá o «Modelo The Mile» uma vez a cada nutricionista em cada equipa."""
    if c.execute("SELECT 1 FROM v2_team_meal_seeded WHERE team_id=? AND owner_id=? AND seed='the_mile'", (team_id, owner_id)).fetchone():
        return
    data = json.loads(json.dumps(THE_MILE_TEMPLATE))
    image_id = None
    try:
        with open(_BUFFET, "rb") as fh:
            image_id = secrets.token_hex(16)
            c.execute("INSERT INTO v2_team_meal_images VALUES(?,?,?,?,?)",
                      (image_id, team_id, owner_id, base64.b64encode(fh.read()).decode("ascii"), _now()))
    except OSError:
        image_id = None
    for s in data["sections"]:
        s["items"] = [dict(it, image=image_id) if it.get("image") == "@buffet" else it for it in s["items"]
                      if it.get("image") != "@buffet" or image_id]
    if owner:
        data["contact"]["name"] = owner.get("name") or ""
        data["contact"]["email"] = owner.get("email") or ""
    data = _template_data(data)
    first = not c.execute("SELECT 1 FROM v2_team_meal_templates WHERE team_id=? AND owner_id=?", (team_id, owner_id)).fetchone()
    c.execute("INSERT INTO v2_team_meal_templates VALUES(?,?,?,?,?,?,?)",
              (secrets.token_hex(16), team_id, owner_id, THE_MILE_NAME, _dump(data), 1 if first else 0, _now()))
    c.execute("INSERT INTO v2_team_meal_seeded VALUES(?,?,?)", (team_id, owner_id, "the_mile"))

def _template_data(raw):
    if not isinstance(raw, dict):
        raise ValueError("invalid_template")
    sections = raw.get("sections") or []
    if not isinstance(sections, list) or len(sections) > 40:
        raise ValueError("invalid_template")
    out_sections = []
    for s in sections:
        if not isinstance(s, dict):
            raise ValueError("invalid_template")
        items = s.get("items") or []
        if not isinstance(items, list) or len(items) > 80:
            raise ValueError("invalid_template")
        clean = []
        for it in items:
            if not isinstance(it, dict) or it.get("type") not in ("point", "note", "image"):
                raise ValueError("invalid_template")
            # Cada ponto tem um id estável: desligar um ponto num estágio sobrevive a reordenações.
            key = _text(it.get("id"), 24, "invalid_template") or secrets.token_hex(5)
            if it["type"] == "image":
                clean.append({"id": key, "type": "image", "image": _text(it.get("image"), 64, "invalid_template", True),
                              "text": _text(it.get("text"), 300, "invalid_template")})
            else:
                text = _text(it.get("text"), 2000, "invalid_template")
                if text:
                    clean.append({"id": key, "type": it["type"], "text": text})
        out_sections.append({"title": _text(s.get("title"), 160, "invalid_template", True), "items": clean})
    contact = raw.get("contact") or {}
    if not isinstance(contact, dict):
        raise ValueError("invalid_template")
    contact = {k: _text(contact.get(k), lim, "invalid_template") for k, lim in
               (("name", 120), ("role", 120), ("license", 60), ("email", 160), ("phone", 40), ("message", 600), ("photo", 64))}
    return {"intro": _text(raw.get("intro"), 2000, "invalid_template"), "sections": out_sections, "contact": contact}


def templates(c, team_id, owner_id, owner=None):
    _team(c, team_id)
    _seed_the_mile(c, team_id, owner_id, owner)
    rows = c.execute("""SELECT id,name,data_json,is_default,updated_at FROM v2_team_meal_templates
        WHERE team_id=? AND owner_id=? ORDER BY is_default DESC,name""", (team_id, owner_id)).fetchall()
    return [{"id": r["id"], "name": r["name"], "data": json.loads(r["data_json"]), "is_default": bool(r["is_default"]),
             "updated_at": r["updated_at"]} for r in rows]


def _own_template(c, team_id, owner_id, template_id):
    row = c.execute("SELECT * FROM v2_team_meal_templates WHERE id=? AND team_id=? AND owner_id=?",
                    (template_id, team_id, owner_id)).fetchone()
    if not row:
        raise LookupError("template_not_found")
    return row


def create_template(c, team_id, owner_id, payload):
    _team(c, team_id)
    name = _text(payload.get("name"), 120, "invalid_template_name", True)
    data = _template_data(payload.get("data") or {"sections": []})
    key = secrets.token_hex(16)
    first = not c.execute("SELECT 1 FROM v2_team_meal_templates WHERE team_id=? AND owner_id=?", (team_id, owner_id)).fetchone()
    c.execute("INSERT INTO v2_team_meal_templates VALUES(?,?,?,?,?,?,?)",
              (key, team_id, owner_id, name, _dump(data), 1 if first else 0, _now()))
    return key


def update_template(c, team_id, owner_id, template_id, payload):
    _own_template(c, team_id, owner_id, template_id)
    name = _text(payload.get("name"), 120, "invalid_template_name", True)
    data = _template_data(payload.get("data"))
    c.execute("UPDATE v2_team_meal_templates SET name=?,data_json=?,updated_at=? WHERE id=?",
              (name, _dump(data), _now(), template_id))
    if payload.get("is_default"):
        c.execute("UPDATE v2_team_meal_templates SET is_default=CASE WHEN id=? THEN 1 ELSE 0 END WHERE team_id=? AND owner_id=?",
                  (template_id, team_id, owner_id))


def duplicate_template(c, team_id, owner_id, template_id):
    row = _own_template(c, team_id, owner_id, template_id)
    key = secrets.token_hex(16)
    c.execute("INSERT INTO v2_team_meal_templates VALUES(?,?,?,?,?,?,?)",
              (key, team_id, owner_id, (row["name"] + " (cópia)")[:120], row["data_json"], 0, _now()))
    return key


def delete_template(c, team_id, owner_id, template_id):
    row = _own_template(c, team_id, owner_id, template_id)
    c.execute("DELETE FROM v2_team_meal_templates WHERE id=?", (template_id,))
    if row["is_default"]:
        nxt = c.execute("SELECT id FROM v2_team_meal_templates WHERE team_id=? AND owner_id=? ORDER BY name LIMIT 1",
                        (team_id, owner_id)).fetchone()
        if nxt:
            c.execute("UPDATE v2_team_meal_templates SET is_default=1 WHERE id=?", (nxt["id"],))


# ---------- regras de horários ----------
def rules(c, team_id, owner_id):
    _team(c, team_id)
    row = c.execute("SELECT rules_json FROM v2_team_meal_rules WHERE team_id=? AND owner_id=?", (team_id, owner_id)).fetchone()
    return {"rules": json.loads(row["rules_json"]) if row else [dict(r) for r in DEFAULT_RULES], "is_default": row is None}


def save_rules(c, team_id, owner_id, raw):
    _team(c, team_id)
    if not isinstance(raw, list) or len(raw) > 20:
        raise ValueError("invalid_time_rules")
    out, seen = [], set()
    for r in raw:
        if not isinstance(r, dict) or r.get("meal") not in MEALS or r.get("day") not in (-1, 0) or r.get("mode") not in ("fixed", "before"):
            raise ValueError("invalid_time_rules")
        if (r["meal"], r["day"]) in seen:
            raise ValueError("invalid_time_rules")
        seen.add((r["meal"], r["day"]))
        if r["mode"] == "fixed":
            value = _time(r.get("value"), "invalid_time_rules", True)
        else:
            try:
                value = int(r.get("value"))
            except (TypeError, ValueError):
                raise ValueError("invalid_time_rules")
            if not 0 <= value <= 1440:
                raise ValueError("invalid_time_rules")
        out.append({"meal": r["meal"], "day": r["day"], "mode": r["mode"], "value": value})
    c.execute("DELETE FROM v2_team_meal_rules WHERE team_id=? AND owner_id=?", (team_id, owner_id))
    c.execute("INSERT INTO v2_team_meal_rules VALUES(?,?,?)", (team_id, owner_id, _dump(out)))


def suggest(rule_list, match_time):
    """Hora sugerida de cada refeição (só sugestão: a hora do plano é sempre escrita à mão)."""
    out = {}
    if not match_time or not _TIME.match(match_time):
        match_time = None
    for r in rule_list:
        if r["mode"] == "fixed":
            out[(r["meal"], r["day"])] = r["value"]
        elif match_time:
            h, m = map(int, match_time.split(":"))
            t = h * 60 + m - int(r["value"])
            if t >= 0:
                out[(r["meal"], r["day"])] = "%02d:%02d" % (t // 60, t % 60)
    return out


# ---------- jogos do plantel ----------
def games(c, team_id, day=None):
    """Próximos jogos do calendário dos jogadores do plantel, agrupados por dia e hora."""
    _team(c, team_id)
    start = teams.valid_date(day or date.today().isoformat())
    out = {}
    for r in c.execute("""SELECT e.match_date,e.match_time,e.opponent,e.venue FROM v2_match_events e
        JOIN v2_report_memberships m ON m.athlete_id=e.athlete_id AND m.team_id=?
         AND m.started_on<=e.match_date AND (m.ended_on IS NULL OR m.ended_on>=e.match_date)
        WHERE e.match_date>=? ORDER BY e.match_date,e.match_time""", (team_id, start)).fetchall():
        key = (r["match_date"], r["match_time"] or "")
        g = out.setdefault(key, {"match_date": r["match_date"], "match_time": r["match_time"] or "", "opponent": "", "venue": "", "players": 0})
        g["players"] += 1
        if r["opponent"] and not g["opponent"]:
            g["opponent"] = r["opponent"]
        if r["venue"] and not g["venue"]:
            g["venue"] = r["venue"]
    return list(out.values())[:30]


# ---------- Estágios ----------
def _blocks(blocks, code):
    if not isinstance(blocks, list) or len(blocks) > 20:
        raise ValueError(code)
    clean = []
    for b in blocks:
        if not isinstance(b, dict) or b.get("kind") not in BLOCK_KINDS:
            raise ValueError(code)
        clean.append({"kind": b["kind"], "title": _text(b.get("title"), 160, code, True),
                      "instruction": _text(b.get("instruction"), 400, code),
                      "items": _items(b.get("items"), code, allow_sections=True)})
    return clean


# ---------- Modelos de refeições (21/12/2026) ----------
# Refeições-tipo (ex.: «Jantar MD-1», mais controlado, e «Jantar MD», mais livre) com local,
# blocos, instruções, notas e alimentos. Num estágio, «Importar refeição» copia o modelo para a
# refeição e depois muda-se só o que for preciso. Como os modelos de guidelines: de cada
# nutricionista, em cada equipa.
def _model_fields(payload):
    if payload.get("meal_type") not in MEALS:
        raise ValueError("invalid_meal_model")
    data = payload.get("data") or {}
    if not isinstance(data, dict):
        raise ValueError("invalid_meal_model")
    return (_text(payload.get("name"), 120, "invalid_meal_model_name", True), payload["meal_type"],
            {"place": _text(data.get("place"), 160, "invalid_meal_model"), "blocks": _blocks(data.get("blocks") or [], "invalid_meal_model")})


def meal_models(c, team_id, owner_id):
    _team(c, team_id)
    _seed_meal_models(c, team_id, owner_id)
    rows = c.execute("""SELECT id,name,meal_type,data_json,updated_at FROM v2_team_meal_models
        WHERE team_id=? AND owner_id=? ORDER BY name""", (team_id, owner_id)).fetchall()
    out = []
    for r in rows:
        data = json.loads(r["data_json"])
        for b in data["blocks"]:
            _fill_names(c, [i for i in b["items"] if i.get("type") == "item"])
        out.append({"id": r["id"], "name": r["name"], "meal_type": r["meal_type"], "data": data, "updated_at": r["updated_at"]})
    order = {m: i for i, m in enumerate(MEALS)}
    out.sort(key=lambda m: (order[m["meal_type"]], m["name"]))
    return out


def _own_model(c, team_id, owner_id, model_id):
    if not c.execute("SELECT 1 FROM v2_team_meal_models WHERE id=? AND team_id=? AND owner_id=?", (model_id, team_id, owner_id)).fetchone():
        raise LookupError("meal_model_not_found")


def create_meal_model(c, team_id, owner_id, payload):
    _team(c, team_id)
    name, kind, data = _model_fields(payload)
    key = secrets.token_hex(16)
    c.execute("INSERT INTO v2_team_meal_models VALUES(?,?,?,?,?,?,?)", (key, team_id, owner_id, name, kind, _dump(data), _now()))
    return key


def update_meal_model(c, team_id, owner_id, model_id, payload):
    _own_model(c, team_id, owner_id, model_id)
    name, kind, data = _model_fields(payload)
    c.execute("UPDATE v2_team_meal_models SET name=?,meal_type=?,data_json=?,updated_at=? WHERE id=?", (name, kind, _dump(data), _now(), model_id))


def delete_meal_model(c, team_id, owner_id, model_id):
    _own_model(c, team_id, owner_id, model_id)
    c.execute("DELETE FROM v2_team_meal_models WHERE id=?", (model_id,))


# ---------- Biblioteca de itens (28/12/2026) ----------
# Alimentos, notas e instruções já escritos, por categoria, para pesquisar ao fazer planos em vez de
# escrever de novo. Como os modelos: de cada nutricionista, em cada equipa. Começa com os itens do
# plano J34, sem repetidos.
LIB_KINDS = ("item", "note", "instruction")
LIB_CATEGORIES = ("Pão e entradas", "Bebidas", "Sopas", "Vegetais frios e saladas", "Vegetais quentes", "Guarnições", "Molhos",
                  "Peixe / Carne", "Ovos e fiambre", "Sobremesas e fruta", "Lácteos", "Cereais e panquecas", "Outros")
_CAT_RULES = [
    ("Sopas", ("creme de", "sopa")),
    ("Ovos e fiambre", ("ovos", "fiambre")),
    ("Bebidas", ("água", "agua", "limonada", "sumo", "compal", "chá", "chás", "café", "cafés", "descafeinado", "gelo")),
    ("Lácteos", ("leite", "iogurte", "queijo de barrar", "queijo magro", "queijo fresco")),
    ("Cereais e panquecas", ("cereais", "flocos", "nestum", "panquecas", "papas de aveia")),
    ("Pão e entradas", ("pão", "broa", "bruschetta", "focaccia", "croutons", "baguete", "sanduíche", "seleção de pão")),
    ("Sobremesas e fruta", ("fruta", "frutos", "salada de frutas", "mel", "canela", "compota", "pasta de amendoim")),
]
_SECTION_CAT = {"vegetais frios e saladas": "Vegetais frios e saladas", "vegetais quentes": "Vegetais quentes",
                "guarnições": "Guarnições", "molho": "Molhos", "peixe / carne": "Peixe / Carne", "sobremesas": "Sobremesas e fruta"}


def _category(text, section=""):
    low = text.lower().replace('"', "").replace("«", "").replace("»", "")
    sec = _SECTION_CAT.get(section.lower())
    if sec and sec not in ("Sobremesas e fruta",):
        return sec
    # Primeiro pela palavra com que começa (ex.: «Broa … de água» é pão), só depois por palavras no meio.
    for cat, words in _CAT_RULES:
        if any(low.startswith(w) for w in words):
            return cat
    for cat, words in _CAT_RULES:
        if any((" " + w) in low for w in words):
            return cat
    return sec or "Outros"


def _lib_fields(payload):
    kind = payload.get("kind") or "item"
    if kind not in LIB_KINDS:
        raise ValueError("invalid_library_item")
    cat = _text(payload.get("category"), 60, "invalid_library_item") or "Outros"
    return (kind, _text(payload.get("text"), 300 if kind == "item" else 600, "invalid_library_item", True),
            _text(payload.get("note"), 300, "invalid_library_item") if kind == "item" else "", cat)


def library(c, team_id, owner_id):
    _team(c, team_id)
    _seed_library(c, team_id, owner_id)
    rows = c.execute("""SELECT id,kind,text,note,category FROM v2_team_meal_library WHERE team_id=? AND owner_id=?""",
                     (team_id, owner_id)).fetchall()
    order = {k: i for i, k in enumerate(LIB_CATEGORIES)}
    out = [dict(r) for r in rows]
    out.sort(key=lambda x: (order.get(x["category"], len(order)), x["category"], x["text"].lower()))
    return {"items": out, "categories": list(LIB_CATEGORIES)}


def add_library_item(c, team_id, owner_id, payload):
    _team(c, team_id)
    kind, text, note, cat = _lib_fields(payload)
    dup = c.execute("SELECT id FROM v2_team_meal_library WHERE team_id=? AND owner_id=? AND kind=? AND lower(text)=lower(?)",
                    (team_id, owner_id, kind, text)).fetchone()
    if dup:
        return dup["id"]
    key = secrets.token_hex(12)
    c.execute("INSERT INTO v2_team_meal_library VALUES(?,?,?,?,?,?,?,?)", (key, team_id, owner_id, kind, text, note, cat, _now()))
    return key


def update_library_item(c, team_id, owner_id, item_id, payload):
    if not c.execute("SELECT 1 FROM v2_team_meal_library WHERE id=? AND team_id=? AND owner_id=?", (item_id, team_id, owner_id)).fetchone():
        raise LookupError("library_item_not_found")
    kind, text, note, cat = _lib_fields(payload)
    c.execute("UPDATE v2_team_meal_library SET kind=?,text=?,note=?,category=?,updated_at=? WHERE id=?", (kind, text, note, cat, _now(), item_id))


def delete_library_item(c, team_id, owner_id, item_id):
    if not c.execute("SELECT 1 FROM v2_team_meal_library WHERE id=? AND team_id=? AND owner_id=?", (item_id, team_id, owner_id)).fetchone():
        raise LookupError("library_item_not_found")
    c.execute("DELETE FROM v2_team_meal_library WHERE id=?", (item_id,))


def _seed_library(c, team_id, owner_id):
    if c.execute("SELECT 1 FROM v2_team_meal_seeded WHERE team_id=? AND owner_id=? AND seed='the_mile_library'", (team_id, owner_id)).fetchone():
        return
    seen = set()
    for _name, _kind, data in THE_MILE_MEALS:
        for block in data["blocks"]:
            section = ""
            for it in block["items"]:
                if it["type"] == "section":
                    section = it["text"]
                    continue
                key = (it["type"], it["text"].lower())
                if key in seen:
                    continue
                seen.add(key)
                cat = _category(it["text"], section if block["kind"] == "buffet" else "")
                c.execute("INSERT INTO v2_team_meal_library VALUES(?,?,?,?,?,?,?,?)",
                          (secrets.token_hex(12), team_id, owner_id, it["type"], it["text"], it.get("note", ""), cat, _now()))
    c.execute("INSERT INTO v2_team_meal_seeded VALUES(?,?,?)", (team_id, owner_id, "the_mile_library"))


def _seed_meal_models(c, team_id, owner_id):
    if c.execute("SELECT 1 FROM v2_team_meal_seeded WHERE team_id=? AND owner_id=? AND seed='the_mile_meals'", (team_id, owner_id)).fetchone():
        return
    for name, kind, data in THE_MILE_MEALS:
        n, k, d = _model_fields({"name": name, "meal_type": kind, "data": data})
        c.execute("INSERT INTO v2_team_meal_models VALUES(?,?,?,?,?,?,?)", (secrets.token_hex(16), team_id, owner_id, n, k, _dump(d), _now()))
    c.execute("INSERT INTO v2_team_meal_seeded VALUES(?,?,?)", (team_id, owner_id, "the_mile_meals"))

def _camp_data(c, raw):
    if not isinstance(raw, dict):
        raise ValueError("invalid_camp")
    meals = raw.get("meals") or []
    if not isinstance(meals, list) or len(meals) > 24:
        raise ValueError("invalid_camp")
    out = []
    for m in meals:
        if not isinstance(m, dict) or m.get("type") not in MEALS:
            raise ValueError("invalid_camp")
        blocks = m.get("blocks") or []
        if not isinstance(blocks, list) or len(blocks) > 20:
            raise ValueError("invalid_camp")
        clean = _blocks(blocks, "invalid_camp")
        images = m.get("images") or []
        if not isinstance(images, list) or len(images) > 6:
            raise ValueError("invalid_camp")
        out.append({"id": _text(m.get("id"), 40, "invalid_camp") or secrets.token_hex(6),
                    "day": teams.valid_date(m.get("day")), "type": m["type"],
                    "time": _time(m.get("time")), "end_time": _time(m.get("end_time")),
                    "place": _text(m.get("place"), 160, "invalid_camp"), "blocks": clean,
                    "images": [_text(i, 64, "invalid_camp", True) for i in images]})
    out.sort(key=lambda m: (m["day"], m["time"] or "99:99", MEALS.index(m["type"])))
    off = raw.get("guideline_off") or []
    if not isinstance(off, list) or len(off) > 400 or not all(isinstance(x, str) and len(x) <= 20 for x in off):
        raise ValueError("invalid_camp")
    layout = raw.get("layout") or "classic"
    if layout not in LAYOUTS:
        raise ValueError("invalid_camp")
    parts = raw.get("parts") or [[p, True] for p in PARTS]
    if (not isinstance(parts, list) or sorted(p[0] for p in parts if isinstance(p, list) and len(p) == 2) != sorted(PARTS)):
        raise ValueError("invalid_camp")
    # Dias do estágio (28/12/2026): guardados à parte para poder haver dias ainda sem refeições
    # (ex.: «+ Dia depois») e apagar um dia inteiro.
    days = raw.get("days")
    if days is not None:
        if not isinstance(days, list) or len(days) > 14:
            raise ValueError("invalid_camp")
        days = sorted({teams.valid_date(d) for d in days} | {m["day"] for m in out})
    return {"meals": out, "guideline_off": off, "layout": layout, "parts": [[p[0], bool(p[1])] for p in parts], "days": days,
            "opponent_logo": _text(raw.get("opponent_logo"), 64, "invalid_camp") or None,
            "cover_image": _text(raw.get("cover_image"), 64, "invalid_camp") or None}


def _camp_fields(c, payload):
    return {"match_date": teams.valid_date(payload.get("match_date")),
            "match_time": _time(payload.get("match_time")),
            "opponent": _text(payload.get("opponent"), 120, "invalid_camp"),
            "venue": _text(payload.get("venue"), 120, "invalid_camp"),
            "competition": _text(payload.get("competition"), 120, "invalid_camp"),
            "round_label": _text(payload.get("round_label"), 40, "invalid_camp"),
            "hotel": _text(payload.get("hotel"), 160, "invalid_camp"),
            "template_id": _text(payload.get("template_id"), 64, "invalid_camp") or None}


def camps(c, team_id):
    _team(c, team_id)
    rows = c.execute("""SELECT id,match_date,match_time,opponent,round_label,hotel,updated_at FROM v2_team_meal_camps
        WHERE team_id=? ORDER BY match_date DESC,match_time DESC""", (team_id,)).fetchall()
    return [dict(r) for r in rows]


def _get_camp(c, team_id, camp_id):
    row = c.execute("SELECT * FROM v2_team_meal_camps WHERE id=? AND team_id=?", (camp_id, team_id)).fetchone()
    if not row:
        raise LookupError("camp_not_found")
    return row


def camp(c, team_id, camp_id, owner_id):
    row = _get_camp(c, team_id, camp_id)
    out = {k: row[k] for k in ("id", "match_date", "match_time", "opponent", "venue", "competition", "round_label", "hotel", "template_id", "owner_id", "updated_at")}
    data = json.loads(row["data_json"])
    for m in data["meals"]:
        for b in m["blocks"]:
            _fill_names(c, [i for i in b["items"] if i.get("type") == "item"])
    out["data"] = data
    tpl = None
    if row["template_id"]:
        t = c.execute("SELECT name,data_json FROM v2_team_meal_templates WHERE id=? AND team_id=?", (row["template_id"], team_id)).fetchone()
        if t:
            tpl = {"id": row["template_id"], "name": t["name"], "data": json.loads(t["data_json"])}
    out["template"] = tpl
    rl = rules(c, team_id, owner_id)["rules"]
    out["suggested"] = [{"meal": k[0], "day": k[1], "time": v} for k, v in suggest(rl, row["match_time"]).items()]
    return out


def create_camp(c, team_id, owner_id, payload):
    _team(c, team_id)
    f = _camp_fields(c, payload)
    data = _camp_data(c, payload.get("data") or {"meals": []})
    if f["template_id"] is None:
        t = c.execute("SELECT id FROM v2_team_meal_templates WHERE team_id=? AND owner_id=? ORDER BY is_default DESC,name LIMIT 1",
                      (team_id, owner_id)).fetchone()
        f["template_id"] = t["id"] if t else None
    key = secrets.token_hex(16)
    now = _now()
    c.execute("""INSERT INTO v2_team_meal_camps(id,team_id,owner_id,match_date,match_time,opponent,venue,competition,round_label,hotel,template_id,data_json,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)""", (key, team_id, owner_id, f["match_date"], f["match_time"], f["opponent"], f["venue"],
                                               f["competition"], f["round_label"], f["hotel"], f["template_id"], _dump(data), now, now))
    return key


def update_camp(c, team_id, camp_id, payload):
    _get_camp(c, team_id, camp_id)
    f = _camp_fields(c, payload)
    data = _camp_data(c, payload.get("data"))
    c.execute("""UPDATE v2_team_meal_camps SET match_date=?,match_time=?,opponent=?,venue=?,competition=?,round_label=?,hotel=?,
        template_id=?,data_json=?,updated_at=? WHERE id=?""", (f["match_date"], f["match_time"], f["opponent"], f["venue"], f["competition"],
                                                               f["round_label"], f["hotel"], f["template_id"], _dump(data), _now(), camp_id))


def duplicate_camp(c, team_id, camp_id, owner_id):
    row = _get_camp(c, team_id, camp_id)
    key, now = secrets.token_hex(16), _now()
    c.execute("""INSERT INTO v2_team_meal_camps(id,team_id,owner_id,match_date,match_time,opponent,venue,competition,round_label,hotel,template_id,data_json,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)""", (key, team_id, owner_id, row["match_date"], row["match_time"], row["opponent"], row["venue"],
                                               row["competition"], row["round_label"], row["hotel"], row["template_id"], row["data_json"], now, now))
    return key


def delete_camp(c, team_id, camp_id):
    _get_camp(c, team_id, camp_id)
    c.execute("DELETE FROM v2_team_meal_camps WHERE id=?", (camp_id,))


# ---------- imagens ----------
def save_image(c, team_id, owner_id, encoded):
    _team(c, team_id)
    if not isinstance(encoded, str) or not encoded or len(encoded) > 12_000_000:
        raise ValueError("invalid_meal_image")
    try:
        raw = base64.b64decode(encoded, validate=True)
        with Image.open(io.BytesIO(raw)) as im:
            if im.format not in ("PNG", "JPEG", "WEBP") or im.width * im.height > 60_000_000:
                raise ValueError("invalid_meal_image")
            im = ImageOps.exif_transpose(im)
            im.thumbnail((1800, 1800), Image.Resampling.LANCZOS)
            out = io.BytesIO()
            if im.mode in ("RGBA", "LA", "P"):
                im.convert("RGBA").save(out, format="PNG", optimize=False)
            else:
                im.convert("RGB").save(out, format="JPEG", quality=86)
    except Exception as exc:
        raise ValueError("invalid_meal_image") from exc
    key = secrets.token_hex(16)
    c.execute("INSERT INTO v2_team_meal_images VALUES(?,?,?,?,?)",
              (key, team_id, owner_id, base64.b64encode(out.getvalue()).decode("ascii"), _now()))
    return key


def image(c, team_id, image_id):
    row = c.execute("SELECT image_base64 FROM v2_team_meal_images WHERE id=? AND team_id=?", (image_id, team_id)).fetchone()
    if not row:
        raise LookupError("not_found")
    raw = base64.b64decode(row["image_base64"])
    return raw, "image/png" if raw[:8] == b"\x89PNG\r\n\x1a\n" else "image/jpeg"
