"""Avaliações de composição corporal: um só registo para jogadores e clientes de consulta.

A tabela ``body_assessments`` guarda só as medições diretas (peso, altura, pregas e
perímetros, sempre em kg, cm e mm). Sexo, idade, etnia, posição e pontos de corte
vêm da ficha da pessoa; os resultados são sempre calculados por ``body_comp_v2``.

Pessoa: um jogador (``athlete_id``), um cliente de consulta (``consult_client_id``)
ou os dois, quando o perfil de Consulta está ligado ao perfil da app.

Transição: a app dos jogadores, as notificações e a pesquisa de avaliações antigas
ainda leem ``v2_body_assessments``. Enquanto essa ligação não for confirmada como
estável, cada gravação aqui reescreve a linha correspondente dessa tabela com os
valores calculados (``_project``). Ninguém escreve lá diretamente. As avaliações
copiadas da tabela antiga só passam a mostrar valores recalculados na app depois de
a equipa rever e aplicar o recálculo (``review`` / ``apply_recalc``).
"""
import json
import time
import uuid
from datetime import date

import body_comp_v2 as body
import growth_who
from appointments_catalog_v2 import ORG_ID

PAGE_SIZE = 25
STATE_COPIED = "legacy_copied_v1"
STATE_APPLIED = "recalc_applied_v1"

# Tabela antiga (formato que a app lê) ⇄ medições da tabela comum.
LEGACY_MEASURES = {
    "back": "subscapular", "triceps": "triceps", "biceps": "biceps", "suprailiac": "suprailiac",
    "supraspinal": "supraspinal", "abdominal_skin": "abdominal", "thigh_skin": "thigh", "calf_skin": "calf",
    "weight": "weight_kg",
    "arm_right_relaxed": "arm_relaxed", "arm_right_flexed": "arm_flexed", "chest": "chest", "waist": "waist",
    "abdominal_perimeter": "abdominal_girth", "glute": "hip", "thigh_right": "thigh_mid",
    "thigh_left": "thigh_mid_left", "calf_right": "calf_girth", "calf_left": "calf_girth_left",
}
# Valores de resultado que a tabela antiga guardava e que passam a ser calculados.
LEGACY_RESULTS = ("sum_8", "body_fat", "bmi", "muscle_index", "arm_muscle", "thigh_muscle",
                  "calf_muscle", "sum_perimeters")


def _columns(c, table):
    if hasattr(c, "conn"):
        rows = c.execute("SELECT column_name FROM information_schema.columns "
                         "WHERE table_schema=current_schema() AND table_name=?", (table,)).fetchall()
        return {row["column_name"] for row in rows}
    return {row["name"] for row in c.execute("PRAGMA table_info(" + table + ")").fetchall()}


def initialize(c):
    """Migração aditiva e repetível. Corre depois de microcycles, consultas e assessments_v2."""
    c.executescript("""
    CREATE TABLE IF NOT EXISTS body_assessments (
        id TEXT PRIMARY KEY,
        athlete_id TEXT,
        consult_client_id TEXT,
        assessed_on TEXT NOT NULL,
        measures_json TEXT NOT NULL DEFAULT '{}',
        equation TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published')),
        source TEXT NOT NULL DEFAULT 'manual' CHECK(source IN ('manual','consult','legacy')),
        consult_session_id TEXT UNIQUE,
        legacy_id TEXT UNIQUE,
        legacy_results_json TEXT NOT NULL DEFAULT '{}',
        version INTEGER NOT NULL DEFAULT 1 CHECK(version > 0),
        created_by TEXT,
        updated_by TEXT,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL,
        CHECK(athlete_id IS NOT NULL OR consult_client_id IS NOT NULL)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS body_assessments_athlete_day
        ON body_assessments(athlete_id, assessed_on) WHERE athlete_id IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS body_assessments_client_day
        ON body_assessments(consult_client_id, assessed_on) WHERE consult_client_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS body_assessments_by_day ON body_assessments(assessed_on);
    CREATE TABLE IF NOT EXISTS body_assessment_state (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        created_at BIGINT NOT NULL
    );
    """)
    athletes = _columns(c, "v2_athletes")
    if "ethnicity" not in athletes:
        c.execute("ALTER TABLE v2_athletes ADD COLUMN ethnicity TEXT NOT NULL DEFAULT 'none' "
                  "CHECK(ethnicity IN ('none','african','asian'))")
    if "skinfold_cutoffs" not in athletes:
        c.execute("ALTER TABLE v2_athletes ADD COLUMN skinfold_cutoffs TEXT")
    if "skinfold_cutoffs" not in _columns(c, "consult_clients"):
        c.execute("ALTER TABLE consult_clients ADD COLUMN skinfold_cutoffs TEXT")
    # Cores das pregas (pontos de corte) por pessoa: NULL = por defeito (jogadores sim, consultas não).
    if "skinfold_colors" not in athletes:
        c.execute("ALTER TABLE v2_athletes ADD COLUMN skinfold_colors INTEGER")
    if "skinfold_colors" not in _columns(c, "consult_clients"):
        c.execute("ALTER TABLE consult_clients ADD COLUMN skinfold_colors INTEGER")
    _copy_existing(c)


def _state(c, key):
    row = c.execute("SELECT value FROM body_assessment_state WHERE key=?", (key,)).fetchone()
    return row["value"] if row else None


def _set_state(c, key, value):
    c.execute("INSERT INTO body_assessment_state(key,value,created_at) VALUES(?,?,?) "
              "ON CONFLICT(key) DO NOTHING", (key, value, int(time.time())))


def legacy_to_measures(legacy):
    """Converte as medições da tabela antiga para a tabela comum (altura m → cm)."""
    out = {}
    for old, new in LEGACY_MEASURES.items():
        v = legacy.get(old)
        if isinstance(v, (int, float)) and not isinstance(v, bool) and v > 0:
            out[new] = round(float(v), 2)
    h = legacy.get("height")
    if isinstance(h, (int, float)) and not isinstance(h, bool) and h > 0:
        out["height_cm"] = round(float(h) * 100 if h < 3 else float(h), 1)
    return out


def _copy_existing(c):
    """Cópia única das avaliações antigas (jogadores e consultas) para a tabela comum.

    Ids determinísticos + ON CONFLICT: seguro se vários processos arrancarem ao mesmo tempo.
    As medições são copiadas sem validação de intervalos (são históricas); os valores de
    resultado antigos ficam em ``legacy_results_json`` só para a revisão do recálculo.
    """
    if _state(c, STATE_COPIED):
        return
    for r in c.execute("""SELECT id,athlete_id,assessed_on,measurements,averages,status,created_at
            FROM v2_body_assessments""").fetchall():
        try:
            legacy = json.loads(r["measurements"] or "{}")
        except ValueError:
            legacy = {}
        old = {k: legacy[k] for k in LEGACY_RESULTS if legacy.get(k) is not None}
        c.execute("""INSERT INTO body_assessments
            (id,athlete_id,assessed_on,measures_json,equation,status,source,legacy_id,legacy_results_json,
             created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING""",
                  ("lg_" + r["id"], r["athlete_id"], r["assessed_on"],
                   json.dumps(legacy_to_measures(legacy), sort_keys=True), "",
                   r["status"] if r["status"] in ("draft", "published") else "draft",
                   "legacy", r["id"], json.dumps(old, sort_keys=True), r["created_at"], r["created_at"]))
    if "consult_assessments" in _tables(c):
        for r in c.execute("""SELECT a.*,cl.athlete_id AS linked_athlete FROM consult_assessments a
                LEFT JOIN consult_clients cl ON cl.org_id=a.org_id AND cl.id=a.client_id""").fetchall():
            athlete = r["linked_athlete"]
            if athlete and c.execute("SELECT 1 FROM body_assessments WHERE athlete_id=? AND assessed_on=?",
                                     (athlete, r["assessed_on"])).fetchone():
                athlete = None  # já há uma avaliação do jogador neste dia: fica só no perfil de Consulta
            c.execute("""INSERT INTO body_assessments
                (id,athlete_id,consult_client_id,assessed_on,measures_json,equation,status,source,
                 consult_session_id,created_by,updated_by,created_at,updated_at)
                VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING""",
                      ("cs_" + r["id"], athlete, r["client_id"], r["assessed_on"], r["measures_json"],
                       r["equation"], "draft", "consult", r["session_id"], r["created_by"], r["updated_by"],
                       r["created_at"], r["updated_at"]))
    _set_state(c, STATE_COPIED, "1")


def _tables(c):
    if hasattr(c, "conn"):
        return {r["table_name"] for r in c.execute(
            "SELECT table_name FROM information_schema.tables WHERE table_schema=current_schema()").fetchall()}
    return {r["name"] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}


# ---------- pessoas e fichas ----------

def _athlete_profile(c, athlete_id):
    row = c.execute("""SELECT a.id,a.name,a.height_cm,a.field_position,a.arm_point,a.thigh_point,
            a.ethnicity,a.skinfold_cutoffs,a.skinfold_colors,a.service_mode,a.archived_at,COALESCE(u.sex,a.sex) AS sex,u.birth_date,
            u.id AS user_id,CASE WHEN u.photo IS NOT NULL THEN 1 ELSE 0 END AS has_photo
        FROM v2_athletes a LEFT JOIN v2_player_links l ON l.athlete_id=a.id
        LEFT JOIN users u ON u.id=l.user_id AND u.role='player' WHERE a.id=?""", (athlete_id,)).fetchone()
    if not row:
        return None
    result=dict(row)
    if not result.get("birth_date") and "v2_report_player_details" in _tables(c):
        details=c.execute("SELECT birth_date FROM v2_report_player_details WHERE athlete_id=?",(athlete_id,)).fetchone()
        if details:
            result["birth_date"]=details["birth_date"]
    return result


def _client_profile(c, client_id, org_id=ORG_ID):
    row = c.execute("""SELECT id,name,height_cm,arm_point_cm,thigh_point_cm,ethnicity,skinfold_cutoffs,skinfold_colors,
            sex,birth_date,athlete_id,status FROM consult_clients WHERE org_id=? AND id=?""",
                    (org_id, client_id)).fetchone()
    return dict(row) if row else None


def person_key(athlete_id=None, client_id=None):
    return ("c:" + client_id) if client_id else ("a:" + athlete_id)


def resolve_person(c, key, org_id=ORG_ID):
    """``a:<athlete>`` ou ``c:<cliente>`` → ids das duas fichas (quando ligadas)."""
    if not isinstance(key, str) or len(key) > 80 or key[:2] not in ("a:", "c:"):
        raise LookupError("person_not_found")
    ident = key[2:]
    if key.startswith("c:"):
        client = _client_profile(c, ident, org_id)
        if not client:
            raise LookupError("person_not_found")
        return {"athlete_id": client["athlete_id"], "consult_client_id": ident}
    if not _athlete_profile(c, ident):
        raise LookupError("person_not_found")
    linked = c.execute("SELECT id FROM consult_clients WHERE org_id=? AND athlete_id=?",
                       (org_id, ident)).fetchone()
    return {"athlete_id": ident, "consult_client_id": linked["id"] if linked else None}


def profile(c, ids, org_id=ORG_ID):
    """Dados da ficha usados nos cálculos: ficha de Consulta primeiro, depois a do jogador."""
    athlete = _athlete_profile(c, ids["athlete_id"]) if ids.get("athlete_id") else None
    client = _client_profile(c, ids["consult_client_id"], org_id) if ids.get("consult_client_id") else None
    first = client or athlete or {}
    pick = lambda key, alt=None: (client or {}).get(key) or (athlete or {}).get(alt or key)
    sex = pick("sex") or ""
    position = (athlete or {}).get("field_position") or ""
    owner = athlete if athlete else client or {}
    stored = owner.get("skinfold_cutoffs")
    # Jogadores (acompanhamento/equipas) usam as cores das pregas; clientes só de consulta não.
    colors_default = bool(athlete) and (athlete.get("service_mode") or "") not in ("consulta", "wellness")
    colors_set = owner.get("skinfold_colors")
    suggested = body.skinfold_suggestion(sex, position)
    try:
        custom = body.clean_cutoffs(json.loads(stored)) if stored else None
    except (ValueError, TypeError):
        custom = None
    return {
        "key": person_key(ids.get("athlete_id"), ids.get("consult_client_id")),
        "athlete_id": ids.get("athlete_id"), "consult_client_id": ids.get("consult_client_id"),
        "name": first.get("name", ""), "kind": "athlete" if athlete else "consult",
        "service": _service(athlete),
        "sex": sex, "birth_date": pick("birth_date") or "", "height_cm": pick("height_cm"),
        "ethnicity": pick("ethnicity") or "none", "field_position": position,
        "arm_point_cm": pick("arm_point_cm", "arm_point"), "thigh_point_cm": pick("thigh_point_cm", "thigh_point"),
        "cutoffs": custom or suggested, "cutoffs_suggested": suggested, "cutoffs_custom": bool(custom),
        "skinfold_colors": colors_default if colors_set is None else bool(colors_set),
        "skinfold_colors_default": colors_default, "skinfold_colors_custom": colors_set is not None,
        "default_equation": default_equation(athlete is not None, sex),
        # Fotografia do jogador (a mesma do Backoffice); clientes só de consulta ficam com as iniciais.
        "photo_url": _photo_url(c, athlete),
    }


def default_equation(is_athlete, sex):
    """Jogadores: Média de 4; jogadoras: Evans (3 pregas, população atlética); consultas: Peterson."""
    if is_athlete:
        return body.ATHLETE_FEMALE_EQUATION if sex == "F" else body.ATHLETE_EQUATION
    return body.DEFAULT_EQUATION


def set_cutoffs(c, ids, payload, actor, org_id=ORG_ID):
    """Pontos de corte da soma das 8 pregas desta pessoa; ``reset`` volta à sugestão.

    Ficam na ficha do jogador quando existe (é a que a app lê); senão na ficha de Consulta."""
    if "colors" in payload:
        # Ligar/desligar as cores das pregas desta pessoa (None = volta ao que é por defeito).
        colors = payload["colors"]
        if colors not in (True, False, None):
            raise ValueError("invalid_cutoffs")
        flag = None if colors is None else int(colors)
        if ids.get("athlete_id"):
            c.execute("UPDATE v2_athletes SET skinfold_colors=? WHERE id=?", (flag, ids["athlete_id"]))
        else:
            c.execute("UPDATE consult_clients SET skinfold_colors=?,version=version+1,updated_by=?,updated_at=? "
                      "WHERE org_id=? AND id=?", (flag, actor, int(time.time()), org_id, ids["consult_client_id"]))
        return profile(c, ids, org_id)
    value = None if payload.get("reset") else json.dumps(body.clean_cutoffs(payload.get("cutoffs")), sort_keys=True)
    if ids.get("athlete_id"):
        c.execute("UPDATE v2_athletes SET skinfold_cutoffs=? WHERE id=?", (value, ids["athlete_id"]))
    else:
        c.execute("UPDATE consult_clients SET skinfold_cutoffs=?,version=version+1,updated_by=?,updated_at=? "
                  "WHERE org_id=? AND id=?", (value, actor, int(time.time()), org_id, ids["consult_client_id"]))
    return profile(c, ids, org_id)


def _team_exclusion(c, column):
    if "v2_report_client_services" not in _tables(c):
        return ""
    return " AND NOT EXISTS (SELECT 1 FROM v2_report_client_services ts WHERE ts.athlete_id="+column+" AND ts.individual_followup=0 AND ts.individual_consultation=0 AND EXISTS (SELECT 1 FROM v2_report_memberships tm WHERE tm.athlete_id=ts.athlete_id))"


def _photo_url(c, athlete):
    """A da conta; sem conta, a guardada na ficha (17/12/2026)."""
    if not athlete:
        return ""
    if athlete.get("user_id") and athlete.get("has_photo"):
        return "/api/players/" + athlete["user_id"] + "/photo"
    if not athlete.get("user_id"):
        try:
            import consult_app_link_v2
            if consult_app_link_v2._has_photo_table(c) and consult_app_link_v2.athlete_photo(c, athlete["id"]):
                return "/api/v2/athletes/" + athlete["id"] + "/photo"
        except Exception:
            return ""
    return ""


def _service(athlete):
    """Tipo de cliente para mostrar: Consulta (sem perfil, ou perfil de consulta) ou Acompanhamento."""
    if not athlete:
        return "consulta"
    return "consulta" if (athlete.get("service_mode") or "") in ("consulta", "wellness") else "acompanhamento"


def search_people(c, query, org_id=ORG_ID, limit=20, allowed=None):
    """Pesquisa por nome em jogadores e clientes (uma entrada por pessoa).
    ``allowed``: só estas chaves de pessoa (contas de nutricionista com «Só as suas»)."""
    if allowed is not None:
        return [p for p in search_people(c, query, org_id, 1000) if p["key"] in allowed][:limit]
    q = "%" + str(query or "").strip().lower()[:80] + "%"
    out = []
    for r in c.execute("""SELECT id,name,athlete_id,(SELECT service_mode FROM v2_athletes a WHERE a.id=consult_clients.athlete_id) AS mode FROM consult_clients
            WHERE org_id=? AND status<>'archived' AND merged_into IS NULL AND LOWER(name) LIKE ?""" + _team_exclusion(c,"consult_clients.athlete_id") + " ORDER BY name LIMIT ?", (org_id, q, limit)).fetchall():
        out.append({"key": "c:" + r["id"], "name": r["name"],
                    "kind": "athlete" if r["athlete_id"] else "consult",
                    "service": _service({"service_mode": r["mode"]} if r["athlete_id"] else None)})
    linked = {r["athlete_id"] for r in c.execute(
        "SELECT athlete_id FROM consult_clients WHERE org_id=? AND athlete_id IS NOT NULL", (org_id,)).fetchall()}
    for r in c.execute("""SELECT id,name,service_mode FROM v2_athletes WHERE archived_at IS NULL AND LOWER(name) LIKE ?""" + _team_exclusion(c,"v2_athletes.id") + " ORDER BY name LIMIT ?", (q, limit)).fetchall():
        if r["id"] not in linked:
            out.append({"key": "a:" + r["id"], "name": r["name"], "kind": "athlete",
                        "service": _service({"service_mode": r["service_mode"]})})
    out.sort(key=lambda p: p["name"].lower())
    return out[:limit]


# ---------- avaliações ----------

def _where_person(ids):
    parts, args = [], []
    if ids.get("athlete_id"):
        parts.append("athlete_id=?"); args.append(ids["athlete_id"])
    if ids.get("consult_client_id"):
        parts.append("consult_client_id=?"); args.append(ids["consult_client_id"])
    return "(" + " OR ".join(parts) + ")", args


def _decode(row):
    data = dict(row)
    data["measures"] = json.loads(data.pop("measures_json") or "{}")
    data["legacy_results"] = json.loads(data.pop("legacy_results_json") or "{}")
    return data


def _with_results(c, record, prof=None, org_id=ORG_ID):
    prof = prof or profile(c, {"athlete_id": record["athlete_id"],
                               "consult_client_id": record["consult_client_id"]}, org_id)
    m = dict(record["measures"])
    # Altura: a medida nesta avaliação; senão a última medida antes desta data (crianças crescem);
    # senão a altura inicial da ficha.
    record["height_from"] = "assessment" if m.get("height_cm") else ""
    if not m.get("height_cm"):
        earlier = _height_before(c, record)
        if earlier:
            m["height_cm"], record["height_from"] = earlier, "previous"
        elif prof.get("height_cm"):
            m["height_cm"], record["height_from"] = float(prof["height_cm"]), "profile"
    record["height_cm"] = m.get("height_cm")
    age = body.age_on(prof["birth_date"], record["assessed_on"]) if prof["birth_date"] else None
    equation = record["equation"] or prof["default_equation"]
    record["results"] = body.compute(m, prof["sex"], age, prof["ethnicity"], equation)
    record["equation"] = equation
    record["age"] = age
    record["session_closed"] = bool(record.get("consult_session_id")
                                    and _session_closed(c, record["consult_session_id"], org_id))
    return record


def _height_before(c, record):
    ids = {"athlete_id": record.get("athlete_id"), "consult_client_id": record.get("consult_client_id")}
    if not (ids["athlete_id"] or ids["consult_client_id"]) or not record.get("assessed_on"):
        return None
    where, args = _where_person(ids)
    rows = c.execute("SELECT measures_json FROM body_assessments WHERE " + where +
                     " AND assessed_on<? ORDER BY assessed_on DESC,created_at DESC",
                     (*args, record["assessed_on"])).fetchall()
    for r in rows:
        try:
            h = json.loads(r["measures_json"] or "{}").get("height_cm")
        except ValueError:
            h = None
        if h:
            return float(h)
    return None


def latest_height(c, ids, org_id=ORG_ID):
    """Altura a propor numa nova avaliação: a última medida, senão a inicial da ficha."""
    h = _height_before(c, {**ids, "assessed_on": "9999-12-31"})
    return h or profile(c, ids, org_id).get("height_cm")


def history(c, ids, org_id=ORG_ID):
    where, args = _where_person(ids)
    rows = c.execute("SELECT * FROM body_assessments WHERE " + where + " ORDER BY assessed_on,created_at",
                     args).fetchall()
    prof = profile(c, ids, org_id)
    return prof, [_with_results(c, _decode(r), prof, org_id) for r in rows]


def get(c, assessment_id, org_id=ORG_ID):
    row = c.execute("SELECT * FROM body_assessments WHERE id=?", (assessment_id,)).fetchone()
    if not row:
        raise LookupError("assessment_not_found")
    return _with_results(c, _decode(row), None, org_id)


def preview(c, key, payload, org_id=ORG_ID):
    """Resultados calculados sem gravar (para a janela de nova avaliação)."""
    if not isinstance(payload, dict):
        raise ValueError("invalid_request")
    ids = resolve_person(c, key, org_id)
    measures = _with_height(c, ids, body.clean_measures(payload.get("measures") or {}), org_id)
    record = {"id": None, "athlete_id": ids["athlete_id"], "consult_client_id": ids["consult_client_id"],
              "assessed_on": _clean_date(payload.get("assessed_on") or date.today().isoformat()),
              "measures": measures, "equation": _clean_equation(payload.get("equation"))}
    return _with_results(c, record, None, org_id)


def person_view(c, key, org_id=ORG_ID):
    ids = resolve_person(c, key, org_id)
    prof, items = history(c, ids, org_id)
    age_now = body.age_on(prof["birth_date"], date.today().isoformat()) if prof["birth_date"] else None
    heights = [a["measures"].get("height_cm") for a in items if a["measures"].get("height_cm")]
    growth = growth_who.for_person(prof["sex"], prof["birth_date"], [{
        "id": a["id"], "assessed_on": a["assessed_on"], "weight_kg": a["measures"].get("weight_kg"),
        "height_cm": a.get("height_cm"),
        "bmi": (a["measures"]["weight_kg"] / (a["height_cm"] / 100) ** 2)
        if a["measures"].get("weight_kg") and a.get("height_cm") else None} for a in items])
    return {"person": prof, "assessments": items, "equations": body.equations_for(prof["sex"], age_now),
            "latest_height": heights[-1] if heights else prof.get("height_cm"),
            "growth": growth}


def list_page(c, query="", page=1, org_id=ORG_ID, allowed=None, filters=None):
    """Registo de todas as avaliações (mais recentes primeiro), com pesquisa por nome.
    ``allowed``: só as avaliações destas pessoas (contas de nutricionista com «Só as suas»)."""
    page = max(1, min(int(page or 1), 10000))
    keep = ""
    keep_args = ()
    if allowed is not None:
        athletes = sorted(k[2:] for k in allowed if k.startswith("a:")) or [""]
        clients = sorted(k[2:] for k in allowed if k.startswith("c:")) or [""]
        keep = (" AND (b.athlete_id IN (" + ",".join("?" for _ in athletes) + ") OR b.consult_client_id IN ("
                + ",".join("?" for _ in clients) + "))")
        keep_args = (*athletes, *clients)
    q = "%" + str(query or "").strip().lower()[:80] + "%"
    joins = """FROM body_assessments b
        LEFT JOIN v2_athletes a ON a.id=b.athlete_id
        LEFT JOIN consult_clients cl ON cl.org_id=? AND cl.id=b.consult_client_id
        WHERE LOWER(COALESCE(cl.name,a.name,'')) LIKE ?""" + _team_exclusion(c,"b.athlete_id") + keep
    # Filtros dos topos da tabela (19/12/2026): data, nome, tipo e estado, como num Excel.
    where, args, order = _list_filters(filters or {})
    base = joins + where
    total = c.execute("SELECT COUNT(*) AS n " + base, (org_id, q, *keep_args, *args)).fetchone()["n"]
    rows = c.execute("SELECT b.*,COALESCE(cl.name,a.name,'') AS person_name,a.service_mode AS person_mode " + base +
                     " ORDER BY " + order + " LIMIT ? OFFSET ?",
                     (org_id, q, *keep_args, *args, PAGE_SIZE, (page - 1) * PAGE_SIZE)).fetchall()
    # Valores para o filtro «Nome»: todas as pessoas com avaliações (sem os outros filtros).
    names = c.execute("SELECT DISTINCT b.athlete_id,b.consult_client_id,COALESCE(cl.name,a.name,'') AS person_name " + joins,
                      (org_id, "%%", *keep_args)).fetchall()
    people = sorted(({"key": person_key(r["athlete_id"], r["consult_client_id"]), "name": r["person_name"]}
                     for r in names), key=lambda x: x["name"].lower())
    items = []
    for r in rows:
        rec = _with_results(c, _decode(r), None, org_id)
        res = rec["results"]
        items.append({"id": rec["id"], "assessed_on": rec["assessed_on"], "name": r["person_name"],
                      "person": person_key(rec["athlete_id"], rec["consult_client_id"]),
                      "kind": "athlete" if rec["athlete_id"] else "consult", "status": rec["status"],
                      "service": _service({"service_mode": r["person_mode"]} if rec["athlete_id"] else None),
                      "source": rec["source"], "weight_kg": rec["measures"].get("weight_kg"),
                      "height_cm": rec.get("height_cm"), "height_from": rec.get("height_from"),
                      "measures": rec["measures"],
                      "sum8": res["sum8"], "fat_pct": res["fat_pct"], "muscle_kg": res["muscle_kg"],
                      "bmi": res.get("bmi"), "smi": res.get("smi"), "fat_kg": res.get("fat_kg"),
                      "girth_sum": res.get("girth_sum"),
                      "incomplete": bool(res["missing_skinfolds"])})
    return {"items": items, "page": page, "pages": max(1, -(-total // PAGE_SIZE)), "total": total,
            "people": people}


SORTS = {"date_desc": "b.assessed_on DESC,b.created_at DESC", "date_asc": "b.assessed_on ASC,b.created_at ASC",
         "name_asc": "LOWER(COALESCE(cl.name,a.name,'')) ASC,b.assessed_on DESC",
         "name_desc": "LOWER(COALESCE(cl.name,a.name,'')) DESC,b.assessed_on DESC"}


def _list_filters(f):
    """``f``: from/to (AAAA-MM-DD), people (chaves a:/c:), types (acompanhamento/consulta),
    status (published/draft), sort. Valores desconhecidos são ignorados."""
    where, args = "", []
    for key, op in (("from", ">="), ("to", "<=")):
        value = str(f.get(key) or "")
        if value:
            try:
                where += f" AND b.assessed_on {op} ?"; args.append(date.fromisoformat(value).isoformat())
            except ValueError:
                raise ValueError("invalid_date")
    people = [k for k in (f.get("people") or []) if isinstance(k, str) and k[:2] in ("a:", "c:")][:500]
    if people:
        athletes = [k[2:] for k in people if k.startswith("a:")] or [""]
        clients = [k[2:] for k in people if k.startswith("c:")] or [""]
        where += (" AND (b.athlete_id IN (" + ",".join("?" * len(athletes)) + ") OR b.consult_client_id IN ("
                  + ",".join("?" * len(clients)) + "))")
        args += [*athletes, *clients]
    types = {t for t in (f.get("types") or []) if t in ("acompanhamento", "consulta")}
    if len(types) == 1:
        consult = "(b.consult_client_id IS NOT NULL OR COALESCE(a.service_mode,'')='consulta')"
        where += " AND " + (consult if "consulta" in types else "NOT " + consult)
    status = [s for s in (f.get("status") or []) if s in ("published", "draft")]
    if len(status) == 1:
        where += " AND b.status=?"; args.append(status[0])
    return where, args, SORTS.get(f.get("sort"), SORTS["date_desc"])


def _clean_date(value):
    try:
        day = date.fromisoformat(str(value))
    except ValueError:
        raise ValueError("invalid_date")
    # Evita datas como 01/05/0004 (ano mal escrito) e datas no futuro distante.
    if not 1990 <= day.year <= date.today().year + 1:
        raise ValueError("invalid_date")
    return day.isoformat()


def _clean_equation(value):
    if value in (None, ""):
        return ""
    if value not in body.EQUATIONS:
        raise ValueError("invalid_equation")
    return value


def _check_day_free(c, ids, assessed_on, exclude_id=None):
    where, args = _where_person(ids)
    row = c.execute("SELECT id FROM body_assessments WHERE " + where + " AND assessed_on=? AND id<>?",
                    (*args, assessed_on, exclude_id or "")).fetchone()
    if row:
        raise ValueError("date_taken")


def _with_height(c, ids, measures, org_id, on=None):
    """Ao gravar: a altura medida; se não foi medida, a última medida antes desse dia, senão a altura
    inicial da ficha. Fica gravada na avaliação (as crianças crescem: mudar a ficha depois não a altera)."""
    if not measures.get("height_cm"):
        height = _height_before(c, {**ids, "assessed_on": on or "9999-12-31"}) \
            or profile(c, ids, org_id).get("height_cm")
        if height and 100 <= float(height) <= 230:
            measures["height_cm"] = round(float(height), 1)
    return measures


def _require_complete(measures, status):
    if status == "published" and any(not measures.get(k) for k in body.SKINFOLDS):
        raise ValueError("skinfolds_required")


def create(c, key, payload, actor, org_id=ORG_ID, now=None):
    if not isinstance(payload, dict):
        raise ValueError("invalid_request")
    ids = resolve_person(c, key, org_id)
    now = now or int(time.time())
    assessed_on = _clean_date(payload.get("assessed_on"))
    measures = _with_height(c, ids, body.clean_measures(payload.get("measures") or {}), org_id, assessed_on)
    status = payload.get("status", "draft")
    if status not in ("draft", "published"):
        raise ValueError("invalid_status")
    _require_complete(measures, status)
    _check_day_free(c, ids, assessed_on)
    _save_points(c, ids, payload.get("points"), actor, org_id, now)
    new_id = uuid.uuid4().hex
    c.execute("""INSERT INTO body_assessments
        (id,athlete_id,consult_client_id,assessed_on,measures_json,equation,status,source,
         legacy_id,created_by,updated_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)""",
              (new_id, ids["athlete_id"], ids["consult_client_id"], assessed_on,
               json.dumps(measures, sort_keys=True), _clean_equation(payload.get("equation")), status,
               "manual", new_id if ids["athlete_id"] else None, actor, actor, now, now))
    _project_person(c, ids["athlete_id"], org_id)
    return get(c, new_id, org_id)


def update(c, assessment_id, payload, actor, org_id=ORG_ID, now=None, allow_consult=False):
    if not isinstance(payload, dict):
        raise ValueError("invalid_request")
    now = now or int(time.time())
    row = c.execute("SELECT * FROM body_assessments WHERE id=?", (assessment_id,)).fetchone()
    if not row:
        raise LookupError("assessment_not_found")
    if row["consult_session_id"] and not allow_consult:
        if "assessed_on" in payload and payload["assessed_on"] != row["assessed_on"]:
            raise ValueError("date_from_consult")  # a data de uma avaliação de consulta é a da consulta
        if (set(payload) & {"measures", "equation", "points"}) and _session_closed(c, row["consult_session_id"], org_id):
            raise ValueError("session_closed")  # consulta fechada: medições só de leitura
    if type(payload.get("version")) is not int or payload["version"] != row["version"]:
        raise ValueError("stale_assessment")
    ids = {"athlete_id": row["athlete_id"], "consult_client_id": row["consult_client_id"]}
    fields = {}
    if "assessed_on" in payload:
        fields["assessed_on"] = _clean_date(payload["assessed_on"])
        _check_day_free(c, ids, fields["assessed_on"], assessment_id)
    measures = json.loads(row["measures_json"] or "{}")
    if "measures" in payload:
        measures = _with_height(c, ids, body.clean_measures(payload["measures"] or {}), org_id,
                                fields.get("assessed_on") or row["assessed_on"])
        fields["measures_json"] = json.dumps(measures, sort_keys=True)
    if "equation" in payload:
        fields["equation"] = _clean_equation(payload["equation"])
    status = payload.get("status", row["status"])
    if status not in ("draft", "published"):
        raise ValueError("invalid_status")
    _require_complete(measures, status)
    fields["status"] = status
    _save_points(c, ids, payload.get("points"), actor, org_id, now)
    if row["athlete_id"] and not row["legacy_id"]:
        fields["legacy_id"] = row["id"]
    sets = ",".join(k + "=?" for k in fields)
    changed = c.execute("UPDATE body_assessments SET " + sets + ",updated_by=?,updated_at=?,version=version+1 "
                        "WHERE id=? AND version=?", (*fields.values(), actor, now, assessment_id, row["version"]))
    if changed.rowcount != 1:
        raise ValueError("stale_assessment")
    _project_person(c, row["athlete_id"], org_id)
    return get(c, assessment_id, org_id)


def delete(c, assessment_id, org_id=ORG_ID):
    row = c.execute("SELECT athlete_id,legacy_id,consult_session_id FROM body_assessments WHERE id=?",
                    (assessment_id,)).fetchone()
    if not row:
        raise LookupError("assessment_not_found")
    if row["consult_session_id"] and _session_closed(c, row["consult_session_id"], org_id):
        raise ValueError("session_closed")
    c.execute("DELETE FROM body_assessments WHERE id=?", (assessment_id,))
    if row["legacy_id"]:
        c.execute("DELETE FROM v2_body_assessments WHERE id=?", (row["legacy_id"],))
    _project_person(c, row["athlete_id"], org_id)
    return {"deleted": True}


def _session_closed(c, session_id, org_id):
    s = c.execute("SELECT status FROM consult_sessions WHERE org_id=? AND id=?", (org_id, session_id)).fetchone()
    return None if not s else s["status"] == "closed"


def _save_points(c, ids, points, actor, org_id, now):
    """Pontos médios do braço e da coxa: medidos uma vez e guardados na ficha da pessoa."""
    if points in (None, {}):
        return
    if not isinstance(points, dict) or any(k not in ("arm_point_cm", "thigh_point_cm") for k in points):
        raise ValueError("invalid_points")
    import consult_clients_v2 as clients
    clean = {k: clients._number(v, "points", 1, 100) for k, v in points.items()}
    clean = {k: v for k, v in clean.items() if v is not None}
    if not clean:
        return
    if ids.get("consult_client_id"):
        current = c.execute("SELECT arm_point_cm,thigh_point_cm FROM consult_clients WHERE org_id=? AND id=?",
                            (org_id, ids["consult_client_id"])).fetchone()
        changed = {k: v for k, v in clean.items() if current and current[k] != v}
        if changed:
            sets = ",".join(k + "=?" for k in changed)
            c.execute("UPDATE consult_clients SET " + sets + ",version=version+1,updated_by=?,updated_at=? "
                      "WHERE org_id=? AND id=?", (*changed.values(), actor, now, org_id, ids["consult_client_id"]))
            clients._audit(c, org_id, ids["consult_client_id"], actor, "updated", {"fields": sorted(changed)}, now)
    else:
        mapping = {"arm_point_cm": "arm_point", "thigh_point_cm": "thigh_point"}
        sets = ",".join(mapping[k] + "=?" for k in clean)
        c.execute("UPDATE v2_athletes SET " + sets + " WHERE id=?", (*clean.values(), ids["athlete_id"]))


# ---------- consultas (a avaliação de cada consulta vive aqui) ----------

def for_session(c, session_id):
    row = c.execute("SELECT * FROM body_assessments WHERE consult_session_id=?", (session_id,)).fetchone()
    return get(c, row["id"]) if row else None


def previous_for_client(c, client_id, before_id, org_id=ORG_ID):
    ids = resolve_person(c, "c:" + client_id, org_id)
    where, args = _where_person(ids)
    row = c.execute("SELECT * FROM body_assessments WHERE " + where + " AND id<>? "
                    "ORDER BY assessed_on DESC,updated_at DESC LIMIT 1", (*args, before_id or "")).fetchone()
    return get(c, row["id"], org_id) if row else None


def save_for_session(c, session_row, day, payload, actor, org_id=ORG_ID, now=None):
    """Grava a avaliação de uma consulta aberta (a data é sempre a da consulta)."""
    now = now or int(time.time())
    existing = c.execute("SELECT * FROM body_assessments WHERE consult_session_id=?",
                         (session_row["id"],)).fetchone()
    data = {"measures": payload.get("measures") or {}, "equation": payload.get("equation") or "",
            "points": payload.get("points")}
    if existing:
        data["version"] = payload.get("version")
        return update(c, existing["id"], data, actor, org_id, now, allow_consult=True)
    ids = resolve_person(c, "c:" + session_row["client_id"], org_id)
    if ids["athlete_id"] and c.execute("SELECT 1 FROM body_assessments WHERE athlete_id=? AND assessed_on=?",
                                       (ids["athlete_id"], day)).fetchone():
        raise ValueError("date_taken")
    measures = _with_height(c, ids, body.clean_measures(data["measures"]), org_id, day)
    _check_day_free(c, ids, day)
    _save_points(c, ids, data["points"], actor, org_id, now)
    new_id = uuid.uuid4().hex
    c.execute("""INSERT INTO body_assessments
        (id,athlete_id,consult_client_id,assessed_on,measures_json,equation,status,source,consult_session_id,
         legacy_id,created_by,updated_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
              (new_id, ids["athlete_id"], ids["consult_client_id"], day, json.dumps(measures, sort_keys=True),
               _clean_equation(data["equation"]), "draft", "consult", session_row["id"],
               new_id if ids["athlete_id"] else None, actor, actor, now, now))
    _project_person(c, ids["athlete_id"], org_id)
    return get(c, new_id, org_id)


def attach_athlete(c, client_id, athlete_id, org_id=ORG_ID):
    """Perfil de Consulta ligado a um perfil de app: as avaliações passam a ser da mesma pessoa."""
    for r in c.execute("SELECT id,assessed_on FROM body_assessments WHERE consult_client_id=? AND athlete_id IS NULL",
                       (client_id,)).fetchall():
        if not c.execute("SELECT 1 FROM body_assessments WHERE athlete_id=? AND assessed_on=?",
                         (athlete_id, r["assessed_on"])).fetchone():
            c.execute("UPDATE body_assessments SET athlete_id=?,legacy_id=COALESCE(legacy_id,id) WHERE id=?",
                      (athlete_id, r["id"]))
    for r in c.execute("SELECT id,assessed_on FROM body_assessments WHERE athlete_id=? AND consult_client_id IS NULL",
                       (athlete_id,)).fetchall():
        if not c.execute("SELECT 1 FROM body_assessments WHERE consult_client_id=? AND assessed_on=?",
                         (client_id, r["assessed_on"])).fetchone():
            c.execute("UPDATE body_assessments SET consult_client_id=? WHERE id=?", (client_id, r["id"]))
    _project_person(c, athlete_id, org_id)


# ---------- transição: tabela antiga lida pela app ----------

def _legacy_values(rec):
    """Linha no formato antigo (o que a app mostra), a partir das medições e dos cálculos."""
    m, r = rec["measures"], rec["results"]
    out = {old: m[new] for old, new in LEGACY_MEASURES.items() if m.get(new) is not None}
    if m.get("height_cm"):
        out["height"] = round(m["height_cm"] / 100, 3)
    computed = {"sum_8": r["sum8"], "body_fat": r["fat_pct"], "bmi": r["bmi"], "muscle_index": r["smi"],
                "arm_muscle": r["corrected"].get("arm"), "thigh_muscle": r["corrected"].get("thigh"),
                "calf_muscle": r["corrected"].get("calf"), "sum_perimeters": r["girth_sum"]}
    out.update({k: v for k, v in computed.items() if v is not None})
    return out


def formula_note(equation):
    """Nota da equação de % MG mostrada na app (como as antigas «* Média de 4»)."""
    if equation not in body.EQUATIONS:
        return ""
    return "* " + ("Média de 4" if equation == "media4" else body.EQUATIONS[equation][0])


def _project_person(c, athlete_id, org_id=ORG_ID, notify=True):
    """Reescreve as linhas desta pessoa na tabela antiga a partir da tabela comum."""
    if not athlete_id:
        return
    import assessments_v2
    applied = bool(_state(c, STATE_APPLIED))
    rows = c.execute("SELECT * FROM body_assessments WHERE athlete_id=? ORDER BY assessed_on", (athlete_id,)).fetchall()
    linked = c.execute("SELECT id FROM consult_clients WHERE org_id=? AND athlete_id=?", (org_id, athlete_id)).fetchone()
    prof = profile(c, {"athlete_id": athlete_id, "consult_client_id": linked["id"] if linked else None}, org_id)
    published = []
    for row in rows:
        rec = _with_results(c, _decode(row), prof, org_id)
        values = _legacy_values(rec)
        if rec["status"] == "published":
            published.append(values)
        untouched = rec["source"] == "legacy" and rec["version"] == 1
        if untouched and not applied:
            continue  # o histórico só muda na app depois de rever e aplicar o recálculo
        averages = {}
        for avg, key in (("avg_skinfolds", "sum_8"), ("avg_weight", "weight"), ("avg_body_fat", "body_fat")):
            vals = [p[key] for p in published if p.get(key) is not None]
            if vals:
                averages[avg] = round(sum(vals) / len(vals), 2)
        assessments_v2.write_projection(c, rec["legacy_id"] or rec["id"], athlete_id, rec["assessed_on"],
                                        values, averages, rec["status"], formula_note(rec["equation"]),
                                        notify=notify)


def review(c, org_id=ORG_ID):
    """O que muda na app ao aplicar o recálculo, e avaliações sem as 8 pregas."""
    changes, incomplete = [], []
    rows = c.execute("""SELECT b.*,a.name AS person_name FROM body_assessments b
        LEFT JOIN v2_athletes a ON a.id=b.athlete_id WHERE b.source='legacy' AND b.version=1
        ORDER BY a.name,b.assessed_on""").fetchall()
    labels = {"body_fat": "% MG", "muscle_index": "Índice de massa muscular", "sum_8": "Soma de 8 pregas",
              "bmi": "IMC", "arm_muscle": "Músculo do braço", "thigh_muscle": "Músculo da coxa",
              "calf_muscle": "Músculo do gémeo", "sum_perimeters": "Soma de perímetros"}
    for row in rows:
        rec = _with_results(c, _decode(row), None, org_id)
        if rec["results"]["missing_skinfolds"]:
            incomplete.append({"id": rec["id"], "name": row["person_name"], "assessed_on": rec["assessed_on"],
                               "missing": rec["results"]["missing_skinfolds"], "status": rec["status"]})
        new = _legacy_values(rec)
        diffs = []
        for key, label in labels.items():
            before, after = rec["legacy_results"].get(key), new.get(key)
            if before is None and after is None:
                continue
            if before is None or after is None or abs(float(before) - float(after)) >= 0.05:
                diffs.append({"key": key, "label": label, "before": before, "after": after})
        if diffs:
            changes.append({"id": rec["id"], "name": row["person_name"], "assessed_on": rec["assessed_on"],
                            "status": rec["status"], "diffs": diffs})
    return {"pending": not _state(c, STATE_APPLIED), "changes": changes, "incomplete": incomplete,
            "total": len(rows)}


def apply_recalc(c, actor, org_id=ORG_ID):
    """Passa a mostrar na app os valores recalculados de todo o histórico copiado."""
    _set_state(c, STATE_APPLIED, actor or "1")
    for r in c.execute("SELECT DISTINCT athlete_id FROM body_assessments WHERE athlete_id IS NOT NULL").fetchall():
        # O recálculo do histórico não regista «atualizações» para notificar aos jogadores.
        _project_person(c, r["athlete_id"], org_id, notify=False)
    return review(c, org_id)


def reference_weight(c, athlete_id, on_date):
    """Peso da avaliação mais recente até ``on_date`` (rascunhos incluídos), para o peso de referência."""
    for r in c.execute("""SELECT assessed_on,measures_json FROM body_assessments
            WHERE athlete_id=? AND assessed_on<=? ORDER BY assessed_on DESC""", (athlete_id, on_date)).fetchall():
        try:
            value = json.loads(r["measures_json"] or "{}").get("weight_kg")
        except ValueError:
            continue
        if isinstance(value, (int, float)) and not isinstance(value, bool) and value > 0:
            return {"assessed_on": r["assessed_on"], "weight_kg": value}
    return None
