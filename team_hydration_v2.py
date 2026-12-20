"""Equipas · Hidratação (20/12/2026, aprovado no canvas «Equipas · Hidratação»).

Um teste de hidratação é um dia e um momento de recolha (ex.: 10/12/2026 · Pré-treino).
Em cada teste regista-se, por jogador, a densidade urinária (USG) e a cor da urina (1–8) e,
quando há sessão, o peso antes e depois e os líquidos ingeridos. A perda de peso, a taxa de
sudação, a reposição sugerida e o estado calculam-se sempre aqui, com os pontos de corte da
equipa (sugestão: densidade 1.020 — até lá verde, acima laranja).

Os jogadores elegíveis de um teste são os do plantel nesse dia (``v2_report_memberships``).
"""
from datetime import date, datetime, timezone
import math
import secrets
import time

import team_reports_v2 as teams

MOMENTS = ("Manhã em jejum", "Pré-treino", "Pré-jogo", "Pós-treino", "Outro")
# Sugestão The Mile (o nutricionista pode mudar tudo, por equipa).
DEFAULTS = {"usg_max": 1.020, "usg_severe": None, "color_max": 3, "loss_max": 2.0,
            "replace_pct": 150, "watch_runs": 2}
METRICS = ("usg", "urine_color", "loss_pct", "sweat_lph")


def initialize(c):
    c.execute("""CREATE TABLE IF NOT EXISTS v2_hydration_tests (
        id TEXT PRIMARY KEY, team_id TEXT NOT NULL REFERENCES v2_report_teams(id),
        tested_on TEXT NOT NULL, moment TEXT NOT NULL,
        session_minutes INTEGER, temperature_c REAL, created_at TEXT NOT NULL)""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_hydration_results (
        test_id TEXT NOT NULL REFERENCES v2_hydration_tests(id),
        athlete_id TEXT NOT NULL REFERENCES v2_athletes(id),
        usg REAL, urine_color INTEGER, weight_pre REAL, weight_post REAL, fluids_l REAL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY(test_id,athlete_id))""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_hydration_settings (
        team_id TEXT PRIMARY KEY REFERENCES v2_report_teams(id),
        usg_max REAL NOT NULL, usg_severe REAL, color_max INTEGER NOT NULL,
        loss_max REAL NOT NULL, replace_pct INTEGER NOT NULL, watch_runs INTEGER NOT NULL)""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_hydration_notes (
        team_id TEXT NOT NULL REFERENCES v2_report_teams(id),
        athlete_id TEXT NOT NULL REFERENCES v2_athletes(id),
        note TEXT NOT NULL, PRIMARY KEY(team_id,athlete_id))""")
    # 20/12/2026: hora do registo de cada jogador, guardada automaticamente na primeira gravação.
    if "recorded_at" not in _columns(c, "v2_hydration_results"):
        c.execute("ALTER TABLE v2_hydration_results ADD COLUMN recorded_at BIGINT")


def _columns(c, table):
    if hasattr(c, "conn"):
        rows = c.execute("SELECT column_name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name=?", (table,)).fetchall()
        return {r["column_name"] for r in rows}
    return {r["name"] for r in c.execute("PRAGMA table_info(" + table + ")").fetchall()}


def _now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _team(c, team_id):
    if not c.execute("SELECT 1 FROM v2_report_teams WHERE id=?", (team_id,)).fetchone():
        raise LookupError("unknown_team")


def _number(value, lo, hi, code, integer=False):
    if value in (None, ""):
        return None
    try:
        n = float(str(value).replace(",", "."))
    except (TypeError, ValueError):
        raise ValueError(code)
    if not math.isfinite(n) or not lo <= n <= hi:
        raise ValueError(code)
    if integer:
        if n != int(n):
            raise ValueError(code)
        return int(n)
    return n


# ---------- pontos de corte ----------
def settings(c, team_id):
    row = c.execute("SELECT * FROM v2_hydration_settings WHERE team_id=?", (team_id,)).fetchone()
    out = dict(DEFAULTS)
    if row:
        out.update({k: row[k] for k in DEFAULTS})
    out["is_default"] = row is None
    return out


def save_settings(c, team_id, payload):
    _team(c, team_id)
    usg_max = _number(payload.get("usg_max"), 1.000, 1.050, "invalid_hydration_settings")
    severe = _number(payload.get("usg_severe"), 1.000, 1.050, "invalid_hydration_settings")
    color = _number(payload.get("color_max"), 1, 8, "invalid_hydration_settings", integer=True)
    loss = _number(payload.get("loss_max"), 0.1, 10, "invalid_hydration_settings")
    repl = _number(payload.get("replace_pct"), 50, 300, "invalid_hydration_settings", integer=True)
    runs = _number(payload.get("watch_runs"), 1, 10, "invalid_hydration_settings", integer=True)
    if None in (usg_max, color, loss, repl, runs) or (severe is not None and severe <= usg_max):
        raise ValueError("invalid_hydration_settings")
    c.execute("DELETE FROM v2_hydration_settings WHERE team_id=?", (team_id,))
    c.execute("""INSERT INTO v2_hydration_settings(team_id,usg_max,usg_severe,color_max,loss_max,replace_pct,watch_runs)
        VALUES(?,?,?,?,?,?,?)""", (team_id, round(usg_max, 3), round(severe, 3) if severe is not None else None,
                                   color, round(loss, 1), repl, runs))


# ---------- testes ----------
def _test_fields(payload):
    day = teams.valid_date(payload.get("tested_on"))
    moment = str(payload.get("moment") or "").strip()
    if not moment or len(moment) > 60:
        raise ValueError("invalid_hydration_test")
    minutes = _number(payload.get("session_minutes"), 5, 600, "invalid_session_minutes", integer=True)
    temp = _number(payload.get("temperature_c"), -20, 55, "invalid_temperature")
    return day, moment, minutes, temp


def create_test(c, team_id, payload):
    _team(c, team_id)
    day, moment, minutes, temp = _test_fields(payload)
    if c.execute("SELECT 1 FROM v2_hydration_tests WHERE team_id=? AND tested_on=? AND moment=?",
                 (team_id, day, moment)).fetchone():
        raise ValueError("duplicate_hydration_test")
    key = secrets.token_hex(16)
    c.execute("INSERT INTO v2_hydration_tests VALUES(?,?,?,?,?,?,?)", (key, team_id, day, moment, minutes, temp, _now()))
    return key


def _get_test(c, team_id, test_id):
    row = c.execute("SELECT * FROM v2_hydration_tests WHERE id=? AND team_id=?", (test_id, team_id)).fetchone()
    if not row:
        raise LookupError("hydration_test_not_found")
    return dict(row)


def update_test(c, team_id, test_id, payload):
    _get_test(c, team_id, test_id)
    day, moment, minutes, temp = _test_fields(payload)
    if c.execute("SELECT 1 FROM v2_hydration_tests WHERE team_id=? AND tested_on=? AND moment=? AND id<>?",
                 (team_id, day, moment, test_id)).fetchone():
        raise ValueError("duplicate_hydration_test")
    c.execute("UPDATE v2_hydration_tests SET tested_on=?,moment=?,session_minutes=?,temperature_c=? WHERE id=?",
              (day, moment, minutes, temp, test_id))


def delete_test(c, team_id, test_id):
    _get_test(c, team_id, test_id)
    c.execute("DELETE FROM v2_hydration_results WHERE test_id=?", (test_id,))
    c.execute("DELETE FROM v2_hydration_tests WHERE id=?", (test_id,))


def _eligible(c, team_id, day):
    rows = c.execute("""SELECT DISTINCT m.athlete_id FROM v2_report_memberships m
        WHERE m.team_id=? AND m.started_on<=? AND (m.ended_on IS NULL OR m.ended_on>=?)""",
                     (team_id, day, day)).fetchall()
    return {r["athlete_id"] for r in rows}


def save_results(c, team_id, test_id, results):
    """Grava as linhas recebidas. Uma linha sem nenhum valor apaga o registo desse jogador."""
    test = _get_test(c, team_id, test_id)
    if not isinstance(results, list):
        raise ValueError("invalid_hydration_result")
    members = {r["athlete_id"] for r in c.execute(
        "SELECT DISTINCT athlete_id FROM v2_report_memberships WHERE team_id=?", (team_id,)).fetchall()}
    for item in results:
        if not isinstance(item, dict) or item.get("athlete_id") not in members:
            raise ValueError("invalid_hydration_result")
        aid = item["athlete_id"]
        usg = _number(item.get("usg"), 1.000, 1.050, "invalid_usg")
        color = _number(item.get("urine_color"), 1, 8, "invalid_urine_color", integer=True)
        pre = _number(item.get("weight_pre"), 25, 200, "invalid_weight")
        post = _number(item.get("weight_post"), 25, 200, "invalid_weight")
        fluids = _number(item.get("fluids_l"), 0, 10, "invalid_fluids")
        if not test["session_minutes"]:
            pre = post = fluids = None
        if pre is not None and post is not None and abs(pre - post) > pre * 0.1:
            raise ValueError("invalid_weight_change")
        old = c.execute("SELECT recorded_at FROM v2_hydration_results WHERE test_id=? AND athlete_id=?", (test_id, aid)).fetchone()
        c.execute("DELETE FROM v2_hydration_results WHERE test_id=? AND athlete_id=?", (test_id, aid))
        if any(v is not None for v in (usg, color, pre, post, fluids)):
            # A hora fica a da primeira gravação (corrigir um valor não a muda).
            when = old["recorded_at"] if old and old["recorded_at"] else int(time.time())
            c.execute("""INSERT INTO v2_hydration_results(test_id,athlete_id,usg,urine_color,weight_pre,weight_post,fluids_l,updated_at,recorded_at)
                VALUES(?,?,?,?,?,?,?,?,?)""",
                      (test_id, aid, round(usg, 3) if usg is not None else None, color,
                       pre, post, fluids, _now(), when))


def save_note(c, team_id, athlete_id, note):
    _team(c, team_id)
    note = str(note or "").strip()
    if len(note) > 2000:
        raise ValueError("invalid_note")
    c.execute("DELETE FROM v2_hydration_notes WHERE team_id=? AND athlete_id=?", (team_id, athlete_id))
    if note:
        c.execute("INSERT INTO v2_hydration_notes VALUES(?,?,?)", (team_id, athlete_id, note))


# ---------- cálculos ----------
def derive(row, test, cfg):
    """Valores de um registo: os medidos e os calculados (perda, taxa de sudação, reposição, estado)."""
    if not row:
        return None
    usg, color, pre, post, fluids = row["usg"], row["urine_color"], row["weight_pre"], row["weight_post"], row["fluids_l"]
    lost = pre - post if pre is not None and post is not None else None
    loss = lost / pre * 100 if lost is not None and pre else None
    minutes = test.get("session_minutes")
    sweat = (lost + (fluids or 0)) / (minutes / 60) if lost is not None and minutes else None
    replace = lost * cfg["replace_pct"] / 100 if lost is not None and lost > 0 else None
    status = None
    if usg is not None:
        status = "severe" if cfg["usg_severe"] is not None and usg > cfg["usg_severe"] else \
            "dehydrated" if usg > cfg["usg_max"] else "hydrated"
    r = lambda v, d: round(v, d) if v is not None else None
    return {"usg": usg, "urine_color": color, "weight_pre": pre, "weight_post": post, "fluids_l": fluids,
            "recorded_at": row.get("recorded_at"), "lost_kg": r(lost, 2), "loss_pct": r(loss, 2), "sweat_lph": r(sweat, 2), "replace_l": r(replace, 2),
            "status": status, "color_ok": None if color is None else color <= cfg["color_max"],
            "loss_ok": None if loss is None else loss <= cfg["loss_max"]}


def _summary(values, cfg, eligible):
    out = {"eligible": eligible, "tested": sum(1 for v in values if v and v["usg"] is not None)}
    for k in METRICS:
        xs = [v[k] for v in values if v and v[k] is not None]
        out[k] = {"n": len(xs), "mean": round(sum(xs) / len(xs), 4) if xs else None,
                  "p25": teams.stats.percentile(xs, 25) if len(xs) > 1 else None,
                  "p75": teams.stats.percentile(xs, 75) if len(xs) > 1 else None}
    out["hydrated"] = sum(1 for v in values if v and v["status"] == "hydrated")
    out["dehydrated"] = sum(1 for v in values if v and v["status"] in ("dehydrated", "severe"))
    out["severe"] = sum(1 for v in values if v and v["status"] == "severe")
    return out


def _tests(c, team_id):
    return [dict(r) for r in c.execute("""SELECT * FROM v2_hydration_tests WHERE team_id=?
        ORDER BY tested_on,created_at""", (team_id,)).fetchall()]


def _results(c, test_ids):
    if not test_ids:
        return {}
    marks = ",".join("?" * len(test_ids))
    out = {}
    for r in c.execute(f"SELECT * FROM v2_hydration_results WHERE test_id IN ({marks})", tuple(test_ids)).fetchall():
        out[(r["test_id"], r["athlete_id"])] = dict(r)
    return out


def overview(c, team_id, test_id=None, compare_id=None):
    """Dashboard e registo: lista de testes com médias, jogadores do teste escolhido e comparação."""
    _team(c, team_id)
    cfg = settings(c, team_id)
    tests = _tests(c, team_id)
    res = _results(c, [t["id"] for t in tests])
    members = teams.memberships(c, team_id)
    info = {}
    for m in members:
        info[m["athlete_id"]] = m
    evolution = []
    for t in tests:
        eligible = _eligible(c, team_id, t["tested_on"])
        tested = {aid for (tid, aid) in res if tid == t["id"]}
        ids = eligible | tested
        vals = [derive(res.get((t["id"], aid)), t, cfg) for aid in ids]
        evolution.append({**t, **_summary(vals, cfg, len(ids))})
    current = next((t for t in tests if t["id"] == test_id), tests[-1] if tests else None)
    if test_id and (not current or current["id"] != test_id):
        raise ValueError("hydration_test_not_found")
    compare = None
    if current:
        earlier = [t for t in tests if (t["tested_on"], t["created_at"]) < (current["tested_on"], current["created_at"])]
        compare = next((t for t in earlier if t["id"] == compare_id), None) if compare_id else None
        if compare is None and earlier:
            # Por defeito compara com o teste anterior do mesmo tipo (com ou sem sessão).
            same = [t for t in earlier if bool(t["session_minutes"]) == bool(current["session_minutes"])]
            compare = (same or earlier)[-1]
    players = []
    if current:
        ids = _eligible(c, team_id, current["tested_on"]) | {aid for (tid, aid) in res if tid == current["id"]}
        order = [t["id"] for t in tests if (t["tested_on"], t["created_at"]) <= (current["tested_on"], current["created_at"])]
        for aid in ids:
            m = info.get(aid) or {}
            pos = m.get("field_position") or m.get("position")
            row = derive(res.get((current["id"], aid)), current, cfg)
            prev = derive(res.get((compare["id"], aid)), compare, cfg) if compare else None
            # Testes seguidos acima do ponto de corte, até ao teste escolhido (para «A acompanhar»).
            run = 0
            for tid in reversed(order):
                r = res.get((tid, aid))
                if not r or r["usg"] is None:
                    continue
                if r["usg"] > cfg["usg_max"]:
                    run += 1
                else:
                    break
            players.append({"athlete_id": aid, "name": m.get("name") or "—", "position": pos,
                            "group": teams.group_of(pos), "values": row, "previous": prev, "run": run})
    return {"settings": cfg, "moments": list(MOMENTS), "tests": evolution,
            "current": current["id"] if current else None, "compare": compare["id"] if compare else None,
            "players": players}


def player(c, team_id, athlete_id):
    """Histórico de um jogador nos testes da equipa (ficha de hidratação)."""
    _team(c, team_id)
    cfg = settings(c, team_id)
    tests = _tests(c, team_id)
    res = _results(c, [t["id"] for t in tests])
    history = []
    for t in tests:
        row = res.get((t["id"], athlete_id))
        if row:
            history.append({"test": t, "values": derive(row, t, cfg)})
    note = c.execute("SELECT note FROM v2_hydration_notes WHERE team_id=? AND athlete_id=?", (team_id, athlete_id)).fetchone()
    member = next((m for m in teams.memberships(c, team_id) if m["athlete_id"] == athlete_id), None)
    if not member and not history:
        raise LookupError("membership_not_found")
    pos = (member or {}).get("field_position") or (member or {}).get("position")
    return {"athlete_id": athlete_id, "name": (member or {}).get("name"), "position": pos,
            "group": teams.group_of(pos), "settings": cfg, "history": history, "note": note["note"] if note else ""}
