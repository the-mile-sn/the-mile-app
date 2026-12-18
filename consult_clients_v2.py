"""Clientes de consulta: perfil central de quem faz consultas (fase 1).

Totalmente aditivo: tabelas novas com o prefixo ``consult_``. Não altera
utilizadores (jogadores, chefs, admins) nem as tabelas de agendamento.
As marcações ligam-se ao perfil através de uma tabela de ligação, sem
mexer em ``appt_bookings`` nem em ``appt_checkout_holds``.
"""
import json
import re
import time
import uuid
from datetime import date

from appointments_catalog_v2 import ORG_ID

STATUSES = ("pending", "confirmed", "archived")
SEXES = ("", "F", "M")
ETHNIC = ("none", "african", "asian")
BOOKING_KINDS = ("manual", "shopify")
EMAIL = re.compile(r"^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,24}$")


def initialize(c):
    """Migração aditiva e repetível."""
    c.executescript("""
    CREATE TABLE IF NOT EXISTS consult_clients (
        id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL,
        name TEXT NOT NULL,
        email TEXT NOT NULL DEFAULT '',
        phone TEXT NOT NULL DEFAULT '',
        birth_date TEXT NOT NULL DEFAULT '',
        sex TEXT NOT NULL DEFAULT '' CHECK(sex IN ('','F','M')),
        height_cm REAL,
        status TEXT NOT NULL DEFAULT 'pending'
            CHECK(status IN ('pending','confirmed','archived')),
        active_professional_id TEXT,
        guardian_name TEXT NOT NULL DEFAULT '',
        guardian_email TEXT NOT NULL DEFAULT '',
        guardian_phone TEXT NOT NULL DEFAULT '',
        guardian_relation TEXT NOT NULL DEFAULT '',
        arm_point_cm REAL,
        thigh_point_cm REAL,
        ethnicity TEXT NOT NULL DEFAULT 'none'
            CHECK(ethnicity IN ('none','african','asian')),
        notes TEXT NOT NULL DEFAULT '',
        merged_into TEXT,
        version INTEGER NOT NULL DEFAULT 1 CHECK(version > 0),
        created_by TEXT,
        updated_by TEXT,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS consult_clients_by_email
        ON consult_clients(org_id,email);
    CREATE INDEX IF NOT EXISTS consult_clients_by_guardian_email
        ON consult_clients(org_id,guardian_email);
    CREATE TABLE IF NOT EXISTS consult_client_bookings (
        org_id TEXT NOT NULL,
        booking_kind TEXT NOT NULL CHECK(booking_kind IN ('manual','shopify')),
        booking_id TEXT NOT NULL,
        client_id TEXT NOT NULL REFERENCES consult_clients(id),
        linked_by TEXT NOT NULL CHECK(linked_by IN ('auto','manual')),
        linked_at BIGINT NOT NULL,
        PRIMARY KEY(org_id,booking_kind,booking_id)
    );
    CREATE INDEX IF NOT EXISTS consult_client_bookings_by_client
        ON consult_client_bookings(org_id,client_id);
    CREATE TABLE IF NOT EXISTS consult_client_audit (
        id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL,
        client_id TEXT NOT NULL,
        actor TEXT,
        action TEXT NOT NULL,
        detail TEXT NOT NULL DEFAULT '{}',
        created_at BIGINT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS consult_client_audit_by_client
        ON consult_client_audit(org_id,client_id,created_at);
    """)
    _add_ethnicity(c)
    _add_full_name(c)


def _add_full_name(c):
    """``full_name`` (nome completo, do formulário) e ``name_source`` (de onde vem o nome que aparece).

    name_source: booking (veio da marcação), form (do formulário) ou team (escrito pela equipa).
    O formulário só substitui o nome quando ainda é o da marcação. Repetível.
    """
    columns = _columns(c, "consult_clients")
    if "weight_kg" not in columns:
        # Peso inicial (do formulário ou da equipa): o mesmo que a app usa como peso inicial.
        c.execute("ALTER TABLE consult_clients ADD COLUMN weight_kg REAL")
    if "full_name" not in columns:
        c.execute("ALTER TABLE consult_clients ADD COLUMN full_name TEXT NOT NULL DEFAULT ''")
    if "name_source" not in columns:
        c.execute("ALTER TABLE consult_clients ADD COLUMN name_source TEXT NOT NULL DEFAULT 'team'")
    # Perfis criados pelas marcações cujo nome a equipa nunca alterou: o nome é o da marcação.
    # Repetível (corre em cada arranque): só toca em perfis ainda «team», sem nome completo e sem
    # alteração de nome registada. O padrão vai como parâmetro (o Postgres não aceita «%» literal).
    c.execute("""UPDATE consult_clients SET name_source='booking'
        WHERE name_source='team' AND full_name='' AND created_by='system' AND NOT EXISTS (
            SELECT 1 FROM consult_client_audit a WHERE a.org_id=consult_clients.org_id
            AND a.client_id=consult_clients.id AND a.action IN ('updated','updated_from_form')
            AND a.detail LIKE ?)""", ('%"name"%',))


def _columns(c, table):
    if hasattr(c, "conn"):
        rows = c.execute("SELECT column_name FROM information_schema.columns "
                         "WHERE table_schema=current_schema() AND table_name=?", (table,)).fetchall()
        return {row["column_name"] for row in rows}
    return {row["name"] for row in c.execute("PRAGMA table_info(" + table + ")").fetchall()}


def _add_ethnicity(c):
    """Uma só coluna de etnia (``ethnicity``: none/african/asian) para a equação de Lee.

    Bases antigas tinham ``ethnic_adjustment`` (só none/african). Copia os valores para
    ``ethnicity`` e remove a coluna antiga. Repetível: não faz nada se já estiver feito.
    """
    columns = _columns(c, "consult_clients")
    if "ethnicity" not in columns:
        c.execute("ALTER TABLE consult_clients ADD COLUMN ethnicity TEXT NOT NULL DEFAULT 'none' "
                  "CHECK(ethnicity IN ('none','african','asian'))")
    if "ethnic_adjustment" not in columns:
        return
    c.execute("UPDATE consult_clients SET ethnicity=ethnic_adjustment "
              "WHERE ethnic_adjustment='african' AND ethnicity='none'")
    if hasattr(c, "conn"):
        has_check = c.execute(
            "SELECT 1 FROM pg_constraint WHERE conrelid='consult_clients'::regclass "
            "AND contype='c' AND position('ethnicity' in pg_get_constraintdef(oid)) > 0").fetchone()
        if not has_check:
            c.execute("ALTER TABLE consult_clients ADD CONSTRAINT consult_clients_ethnicity_check "
                      "CHECK (ethnicity IN ('none','african','asian'))")
    c.execute("ALTER TABLE consult_clients DROP COLUMN ethnic_adjustment")


# ---------- validação ----------

def _text(value, field, maximum, required=False):
    if value is None:
        value = ""
    if not isinstance(value, str):
        raise ValueError("invalid_" + field)
    value = " ".join(value.split()) if field != "notes" else value.strip()
    if len(value) > maximum or (required and not value):
        raise ValueError("invalid_" + field)
    return value


def _email(value, field="email"):
    value = _text(value, field, 254).lower()
    if value and not EMAIL.match(value):
        raise ValueError("invalid_" + field)
    return value


def _number(value, field, low, high):
    if value in (None, ""):
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float, str)):
        raise ValueError("invalid_" + field)
    try:
        number = float(str(value).replace(",", "."))
    except ValueError:
        raise ValueError("invalid_" + field)
    if not (low <= number <= high):
        raise ValueError("invalid_" + field)
    return round(number, 1)


def _birth_date(value):
    value = _text(value, "birth_date", 10)
    if not value:
        return ""
    try:
        parsed = date.fromisoformat(value)
    except ValueError:
        raise ValueError("invalid_birth_date")
    if parsed.year < 1900 or parsed > date.today():
        raise ValueError("invalid_birth_date")
    return parsed.isoformat()


def _professional(c, value, org_id):
    if value in (None, ""):
        return None
    if not isinstance(value, str) or len(value) > 70:
        raise ValueError("invalid_professional")
    row = c.execute("SELECT id FROM appt_professionals WHERE org_id=? AND id=?",
                    (org_id, value)).fetchone()
    if not row:
        raise ValueError("invalid_professional")
    return value


EDITABLE = ("name", "full_name", "email", "phone", "birth_date", "sex", "height_cm", "weight_kg",
            "active_professional_id", "guardian_name", "guardian_email",
            "guardian_phone", "guardian_relation", "arm_point_cm",
            "thigh_point_cm", "ethnicity", "notes")


def _clean(c, payload, org_id, partial=False):
    if not isinstance(payload, dict):
        raise ValueError("invalid_payload")
    out = {}
    for key in EDITABLE:
        if partial and key not in payload:
            continue
        value = payload.get(key)
        if key == "name":
            out[key] = _text(value, "name", 120, required=True)
        elif key == "full_name":
            out[key] = _text(value, key, 160)
        elif key in ("email", "guardian_email"):
            out[key] = _email(value, key)
        elif key in ("phone", "guardian_phone"):
            out[key] = _text(value, key, 40)
        elif key == "guardian_name":
            out[key] = _text(value, key, 120)
        elif key == "guardian_relation":
            out[key] = _text(value, key, 40)
        elif key == "birth_date":
            out[key] = _birth_date(value)
        elif key == "sex":
            value = value or ""
            if value not in SEXES:
                raise ValueError("invalid_sex")
            out[key] = value
        elif key == "height_cm":
            out[key] = _number(value, key, 50, 250)
        elif key == "weight_kg":
            out[key] = _number(value, key, 20, 250)
        elif key in ("arm_point_cm", "thigh_point_cm"):
            out[key] = _number(value, key, 1, 100)
        elif key == "ethnicity":
            value = value or "none"
            if value not in ETHNIC:
                raise ValueError("invalid_ethnicity")
            out[key] = value
        elif key == "notes":
            out[key] = _text(value, "notes", 4000)
        elif key == "active_professional_id":
            out[key] = _professional(c, value, org_id)
    return out


def team_sync(c, client_id, actor="system"):
    """Nutricionista das consultas → responsável da Equipa da cliente (a mesma atribuição)."""
    import athlete_care_team_v2 as team
    if team._has_table(c, "v2_client_team"):
        team.from_consult(c, client_id, actor)


def _audit(c, org_id, client_id, actor, action, detail=None, now=None):
    c.execute("""INSERT INTO consult_client_audit
        (id,org_id,client_id,actor,action,detail,created_at) VALUES(?,?,?,?,?,?,?)""",
              (uuid.uuid4().hex, org_id, client_id, actor, action,
               json.dumps(detail or {}, ensure_ascii=False), now or int(time.time())))


def _row(c, client_id, org_id):
    if not isinstance(client_id, str) or len(client_id) > 70:
        raise LookupError("client_not_found")
    row = c.execute("SELECT * FROM consult_clients WHERE org_id=? AND id=?",
                    (org_id, client_id)).fetchone()
    if not row:
        raise LookupError("client_not_found")
    return row


def _public(row, extra=None):
    data = {k: row[k] for k in (
        "id", "name", "full_name", "name_source", "email", "phone", "birth_date", "sex", "height_cm", "weight_kg", "status",
        "active_professional_id", "guardian_name", "guardian_email", "guardian_phone",
        "guardian_relation", "arm_point_cm", "thigh_point_cm", "ethnicity",
        "notes", "merged_into", "version", "created_at", "updated_at")}
    if extra:
        data.update(extra)
    return data


# ---------- escrita ----------

def create(c, payload, actor, org_id=ORG_ID, now=None, status="confirmed"):
    now = now or int(time.time())
    data = _clean(c, payload, org_id)
    identifier = uuid.uuid4().hex
    c.execute("""INSERT INTO consult_clients
        (id,org_id,name,full_name,name_source,email,phone,birth_date,sex,height_cm,weight_kg,status,active_professional_id,
         guardian_name,guardian_email,guardian_phone,guardian_relation,arm_point_cm,
         thigh_point_cm,ethnicity,notes,created_by,updated_by,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
              (identifier, org_id, data["name"], data["full_name"],
               "booking" if actor == "system" else "team", data["email"], data["phone"],
               data["birth_date"], data["sex"], data["height_cm"], data["weight_kg"], status,
               data["active_professional_id"], data["guardian_name"], data["guardian_email"],
               data["guardian_phone"], data["guardian_relation"], data["arm_point_cm"],
               data["thigh_point_cm"], data["ethnicity"], data["notes"],
               actor, actor, now, now))
    _audit(c, org_id, identifier, actor, "created", {"status": status}, now)
    return identifier


def update(c, client_id, payload, actor, org_id=ORG_ID, now=None):
    now = now or int(time.time())
    row = _row(c, client_id, org_id)
    if row["status"] == "archived":
        raise ValueError("client_archived")
    version = payload.get("version") if isinstance(payload, dict) else None
    if not isinstance(version, int) or isinstance(version, bool) or version != row["version"]:
        raise ValueError("stale_client")
    data = _clean(c, payload, org_id, partial=True)
    if not data:
        return row["version"]
    changed = {k: v for k, v in data.items() if row[k] != v}
    if not changed:
        return row["version"]
    if "name" in changed:
        changed["name_source"] = "team"  # a equipa escolheu o nome: o formulário já não o muda
    assignments = ",".join(f"{k}=?" for k in changed)
    c.execute(f"""UPDATE consult_clients SET {assignments},version=version+1,
        updated_by=?,updated_at=? WHERE org_id=? AND id=? AND version=?""",
              (*changed.values(), actor, now, org_id, client_id, version))
    if "active_professional_id" in changed:
        team_sync(c, client_id, actor)
    # Regista os campos alterados; o ajuste da equação fica com valor (só equipa clínica).
    detail = {"fields": sorted(changed)}
    if "ethnicity" in changed:
        detail["ethnicity"] = changed["ethnicity"]
        # Perfil de app ligado: a mesma pessoa, a mesma etnia (cálculos das Avaliações).
        if "ethnicity" in _columns(c, "v2_athletes"):
            c.execute("UPDATE v2_athletes SET ethnicity=? WHERE id=(SELECT athlete_id FROM consult_clients "
                      "WHERE org_id=? AND id=?)", (changed["ethnicity"], org_id, client_id))
    if changed.get("weight_kg") is not None:
        # Perfil de app ligado: o peso inicial é o mesmo (entra no peso de referência dos planos).
        c.execute("UPDATE v2_athletes SET weight_kg=? WHERE id=(SELECT athlete_id FROM consult_clients "
                  "WHERE org_id=? AND id=?)", (changed["weight_kg"], org_id, client_id))
    _sync_to_profile(c, org_id, client_id, changed)
    _audit(c, org_id, client_id, actor, "updated", detail, now)
    return version + 1


def _sync_to_profile(c, org_id, client_id, changed):
    """Uma pessoa, uma ficha: nome, sexo, altura e nascimento iguais no perfil de
    Clientes (v2_athletes) e no login da app, quando existem."""
    link = c.execute("SELECT athlete_id FROM consult_clients WHERE org_id=? AND id=?",
                     (org_id, client_id)).fetchone()
    athlete_id = link["athlete_id"] if link else None
    if not athlete_id:
        return
    if "name" in changed:
        c.execute("UPDATE v2_athletes SET name=? WHERE id=?", (changed["name"], athlete_id))
    if "height_cm" in changed:
        c.execute("UPDATE v2_athletes SET height_cm=? WHERE id=?", (changed["height_cm"], athlete_id))
    user_fields = {k: changed[k] for k in ("name", "birth_date") if k in changed}
    if "sex" in changed:
        user_fields["sex"] = changed["sex"] or None
    if user_fields:
        sets = ",".join(f"{k}=?" for k in user_fields)
        c.execute(f"UPDATE users SET {sets} WHERE role='player' AND id IN "
                  "(SELECT user_id FROM v2_player_links WHERE athlete_id=?)",
                  (*user_fields.values(), athlete_id))


def set_status(c, client_id, status, expected_version, actor, org_id=ORG_ID, now=None):
    if status not in ("confirmed", "archived"):
        raise ValueError("invalid_status")
    now = now or int(time.time())
    row = _row(c, client_id, org_id)
    if expected_version != row["version"]:
        raise ValueError("stale_client")
    if row["status"] == status:
        return row["version"]
    c.execute("""UPDATE consult_clients SET status=?,version=version+1,updated_by=?,updated_at=?
        WHERE org_id=? AND id=? AND version=?""",
              (status, actor, now, org_id, client_id, expected_version))
    _audit(c, org_id, client_id, actor, "status", {"from": row["status"], "to": status}, now)
    return expected_version + 1


def merge(c, source_id, target_id, actor, org_id=ORG_ID, now=None):
    """Junta o perfil ``source`` ao ``target``: move as marcações e arquiva a origem."""
    if source_id == target_id:
        raise ValueError("invalid_merge")
    now = now or int(time.time())
    source = _row(c, source_id, org_id)
    target = _row(c, target_id, org_id)
    if source["merged_into"] or target["status"] == "archived":
        raise ValueError("invalid_merge")
    moved = c.execute("""UPDATE consult_client_bookings SET client_id=?,linked_by='manual',linked_at=?
        WHERE org_id=? AND client_id=?""", (target_id, now, org_id, source_id)).rowcount
    import consult_history_v2
    if "consult_history_notes" in __import__("body_assessments_v2")._tables(c):
        consult_history_v2.move(c, source_id, target_id, org_id)
    # 18/12/2026: os registos de consulta, as avaliações e o formulário vão com as marcações
    # (antes ficavam no perfil arquivado e deixavam de se ver na ficha que fica).
    _move_records(c, source_id, target_id, org_id)
    c.execute("""UPDATE consult_clients SET status='archived',merged_into=?,version=version+1,
        updated_by=?,updated_at=? WHERE org_id=? AND id=?""",
              (target_id, actor, now, org_id, source_id))
    _audit(c, org_id, source_id, actor, "merged_into", {"target": target_id, "bookings": moved}, now)
    _audit(c, org_id, target_id, actor, "merged_from", {"source": source_id, "bookings": moved}, now)
    return moved


def _tables(c):
    return __import__("body_assessments_v2")._tables(c)


def _move_assessments(c, rows, target_id):
    """Passa avaliações de consulta para outro perfil. Avaliação no mesmo dia já no destino: fica onde está."""
    moved = kept = 0
    for r in rows:
        clash = c.execute("SELECT 1 FROM body_assessments WHERE consult_client_id=? AND assessed_on=? AND id!=?",
                          (target_id, r["assessed_on"], r["id"])).fetchone()
        if clash:
            kept += 1
            continue
        c.execute("UPDATE body_assessments SET consult_client_id=? WHERE id=?", (target_id, r["id"]))
        moved += 1
    return moved, kept


def _move_records(c, source_id, target_id, org_id):
    """Ao juntar perfis: registos de consulta, avaliações e formulário passam para o perfil que fica.
    Nada é apagado: o que não pode passar (avaliação no mesmo dia, formulário já preenchido no destino)
    fica no perfil arquivado."""
    tables = _tables(c)
    if "consult_sessions" in tables:
        c.execute("UPDATE consult_sessions SET client_id=? WHERE org_id=? AND client_id=?", (target_id, org_id, source_id))
    if "body_assessments" in tables:
        rows = c.execute("SELECT id,assessed_on FROM body_assessments WHERE consult_client_id=?", (source_id,)).fetchall()
        _move_assessments(c, rows, target_id)
    if "consult_forms" in tables:
        src = c.execute("SELECT id,status FROM consult_forms WHERE org_id=? AND client_id=?", (org_id, source_id)).fetchone()
        dst = c.execute("SELECT id,status FROM consult_forms WHERE org_id=? AND client_id=?", (org_id, target_id)).fetchone()
        if src and not dst:
            c.execute("UPDATE consult_forms SET client_id=? WHERE id=?", (target_id, src["id"]))
        elif src and dst and src["status"] == "submitted" and dst["status"] != "submitted":
            # Fica o formulário preenchido; o que estava por preencher passa para o perfil arquivado.
            c.execute("UPDATE consult_forms SET client_id=? WHERE id=?", ("~" + source_id, dst["id"]))
            c.execute("UPDATE consult_forms SET client_id=? WHERE id=?", (target_id, src["id"]))
            c.execute("UPDATE consult_forms SET client_id=? WHERE id=?", (source_id, dst["id"]))


def repair_merged(c, org_id=ORG_ID):
    """Migração repetível (18/12/2026): fichas juntadas antes desta correção deixaram registos de
    consulta, avaliações e formulário no perfil arquivado. Passam para o perfil que ficou. Nada é apagado."""
    rows = c.execute("SELECT id,merged_into FROM consult_clients WHERE org_id=? AND merged_into IS NOT NULL",
                     (org_id,)).fetchall()
    into = {r["id"]: r["merged_into"] for r in rows}
    repaired = 0
    for source in into:
        target, seen = into[source], {source}
        while target in into and target not in seen:   # juntadas em cadeia: vai até à que ficou
            seen.add(target)
            target = into[target]
        if target in seen:
            continue
        before = c.execute("SELECT COUNT(*) AS n FROM consult_sessions WHERE org_id=? AND client_id=?",
                           (org_id, source)).fetchone()["n"] if "consult_sessions" in _tables(c) else 0
        _move_records(c, source, target, org_id)
        repaired += 1 if before else 0
    return repaired

def _move_booking_records(c, kind, booking_id, source_id, target_id, org_id):
    """Uma marcação muda de ficha: o registo dessa consulta e a avaliação feita nela vão com ela."""
    tables = _tables(c)
    if "consult_sessions" not in tables:
        return
    sessions = c.execute("""SELECT id FROM consult_sessions WHERE org_id=? AND client_id=?
        AND booking_kind=? AND booking_id=?""", (org_id, source_id, kind, booking_id)).fetchall()
    ids = [r["id"] for r in sessions]
    if ids and "body_assessments" in tables:
        marks = ",".join("?" * len(ids))
        rows = c.execute(f"SELECT id,assessed_on FROM body_assessments WHERE consult_session_id IN ({marks})", ids).fetchall()
        for r in rows:
            if c.execute("SELECT 1 FROM body_assessments WHERE consult_client_id=? AND assessed_on=? AND id!=?",
                         (target_id, r["assessed_on"], r["id"])).fetchone():
                raise ValueError("assessment_same_day")
        _move_assessments(c, rows, target_id)
    for sid in ids:
        c.execute("UPDATE consult_sessions SET client_id=? WHERE id=?", (target_id, sid))


def _booking_exists(c, kind, booking_id, org_id):
    if kind == "manual":
        return bool(c.execute("SELECT 1 FROM appt_bookings WHERE org_id=? AND id=?",
                              (org_id, booking_id)).fetchone())
    return bool(c.execute("""SELECT 1 FROM appt_checkout_holds h
        JOIN appt_shopify_confirmations p ON p.org_id=h.org_id AND p.hold_id=h.id
        WHERE h.org_id=? AND h.id=? AND h.status='confirmed'""", (org_id, booking_id)).fetchone())


def _booking_professional(c, kind, booking_id, org_id):
    if kind == "manual":
        row = c.execute("SELECT professional_id FROM appt_bookings WHERE org_id=? AND id=?",
                        (org_id, booking_id)).fetchone()
    else:
        row = c.execute("SELECT professional_id FROM appt_checkout_holds WHERE org_id=? AND id=?",
                        (org_id, booking_id)).fetchone()
    return row["professional_id"] if row else None


def _fill_professional(c, client_id, kind, booking_id, org_id, now):
    """Nutricionista ativa = profissional da 1.ª marcação ligada, só se ainda estiver vazia.

    Nunca substitui uma escolha feita à mão; pode ser mudada na ficha."""
    pid = _booking_professional(c, kind, booking_id, org_id)
    if not pid:
        return
    changed = c.execute("""UPDATE consult_clients SET active_professional_id=?,updated_at=?,version=version+1
        WHERE org_id=? AND id=? AND (active_professional_id IS NULL OR active_professional_id='')""",
                        (pid, now, org_id, client_id))
    if changed.rowcount:
        _audit(c, org_id, client_id, "system", "professional_auto", {"professional": pid}, now)
        team_sync(c, client_id)


def birthdays(c, day, org_id=ORG_ID):
    """Clientes de consulta (não arquivados) que fazem anos neste dia (AAAA-MM-DD)."""
    if not isinstance(day, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", day):
        raise ValueError("invalid_date")
    rows = c.execute("""SELECT id,name,birth_date,active_professional_id FROM consult_clients
        WHERE org_id=? AND status!='archived' AND merged_into IS NULL
          AND birth_date<>'' AND substr(birth_date,6,5)=?
        ORDER BY name""", (org_id, day[5:])).fetchall()
    out = []
    for r in rows:
        try:
            years = int(day[:4]) - int(r["birth_date"][:4])
        except ValueError:
            years = None
        out.append({"id": r["id"], "name": r["name"], "age": years,
                    "active_professional_id": r["active_professional_id"]})
    return {"date": day, "birthdays": out}


def link_booking(c, kind, booking_id, client_id, actor, org_id=ORG_ID, now=None):
    if kind not in BOOKING_KINDS or not isinstance(booking_id, str) or len(booking_id) > 70:
        raise ValueError("invalid_booking")
    now = now or int(time.time())
    row = _row(c, client_id, org_id)
    if row["status"] == "archived":
        raise ValueError("client_archived")
    if not _booking_exists(c, kind, booking_id, org_id):
        raise LookupError("booking_not_found")
    previous = c.execute("""SELECT client_id FROM consult_client_bookings
        WHERE org_id=? AND booking_kind=? AND booking_id=?""", (org_id, kind, booking_id)).fetchone()
    if previous:
        if previous["client_id"] != client_id:
            # Mudar a marcação de ficha (18/12/2026): o registo da consulta e a avaliação vão com ela.
            _move_booking_records(c, kind, booking_id, previous["client_id"], client_id, org_id)
        c.execute("""UPDATE consult_client_bookings SET client_id=?,linked_by='manual',linked_at=?
            WHERE org_id=? AND booking_kind=? AND booking_id=?""",
                  (client_id, now, org_id, kind, booking_id))
    else:
        c.execute("""INSERT INTO consult_client_bookings
            (org_id,booking_kind,booking_id,client_id,linked_by,linked_at) VALUES(?,?,?,?,?,?)""",
                  (org_id, kind, booking_id, client_id, "manual", now))
    _audit(c, org_id, client_id, actor, "booking_linked",
           {"kind": kind, "booking": booking_id,
            "from": previous["client_id"] if previous else None}, now)
    if previous and previous["client_id"] != client_id:
        _audit(c, org_id, previous["client_id"], actor, "booking_moved",
               {"kind": kind, "booking": booking_id, "to": client_id}, now)
    _fill_professional(c, client_id, kind, booking_id, org_id, now)
    confirm_if_pending(c, client_id, actor, org_id, now, "booking_linked")


def confirm_if_pending(c, client_id, actor, org_id=ORG_ID, now=None, reason=""):
    """Perfil criado por uma marcação do site («por confirmar») passa a confirmado quando a
    equipa trabalha com ele: associa uma marcação, liga à app ou fecha uma consulta (16/12/2026)."""
    row = c.execute("SELECT status,merged_into FROM consult_clients WHERE org_id=? AND id=?",
                    (org_id, client_id)).fetchone()
    if not row or row["status"] != "pending" or row["merged_into"]:
        return False
    now = now or int(time.time())
    c.execute("""UPDATE consult_clients SET status='confirmed',version=version+1,updated_by=?,updated_at=?
        WHERE org_id=? AND id=? AND status='pending'""", (actor, now, org_id, client_id))
    _audit(c, org_id, client_id, actor, "status", {"from": "pending", "to": "confirmed", "reason": reason}, now)
    return True


def confirm_worked_on(c, org_id=ORG_ID):
    """Migração repetível: confirma perfis «por confirmar» com que a equipa já trabalhou
    (marcação associada à mão ou consulta fechada no backoffice)."""
    rows = c.execute("""SELECT k.id FROM consult_clients k WHERE k.org_id=? AND k.status='pending'
        AND k.merged_into IS NULL AND (
          EXISTS(SELECT 1 FROM consult_client_bookings l WHERE l.org_id=k.org_id AND l.client_id=k.id
                 AND l.linked_by='manual')
          OR EXISTS(SELECT 1 FROM consult_sessions s WHERE s.org_id=k.org_id AND s.client_id=k.id
                 AND s.closed_at IS NOT NULL))""", (org_id,)).fetchall()
    for r in rows:
        confirm_if_pending(c, r["id"], "system", org_id, reason="worked_on")
    return len(rows)


# ---------- ligação automática ----------

def _unlinked(c, org_id):
    manual = c.execute("""SELECT 'manual' AS kind,b.id,b.customer_name AS name,
            b.customer_email AS email,b.customer_phone AS phone,b.day,b.start_minute,b.created_at
        FROM appt_bookings b
        LEFT JOIN consult_client_bookings l
          ON l.org_id=b.org_id AND l.booking_kind='manual' AND l.booking_id=b.id
        WHERE b.org_id=? AND l.booking_id IS NULL""", (org_id,)).fetchall()
    paid = c.execute("""SELECT 'shopify' AS kind,h.id,p.customer_name AS name,
            p.customer_email AS email,p.customer_phone AS phone,h.day,h.start_minute,p.created_at
        FROM appt_checkout_holds h
        JOIN appt_shopify_confirmations p ON p.org_id=h.org_id AND p.hold_id=h.id
        LEFT JOIN consult_client_bookings l
          ON l.org_id=h.org_id AND l.booking_kind='shopify' AND l.booking_id=h.id
        WHERE h.org_id=? AND h.status='confirmed' AND l.booking_id IS NULL""", (org_id,)).fetchall()
    return sorted([dict(r) for r in manual] + [dict(r) for r in paid],
                  key=lambda r: (r["created_at"] or 0, r["id"]))


def sync(c, org_id=ORG_ID, now=None):
    """Liga marcações sem perfil. Idempotente.

    - 1 perfil ativo com esse email (ou email do responsável): liga.
    - nenhum: cria um perfil "por confirmar" e liga.
    - vários, ou sem email: fica em "por associar" para decisão manual.
    """
    now = now or int(time.time())
    linked = created = skipped = 0
    for item in _unlinked(c, org_id):
        email = (item["email"] or "").strip().lower()
        if not email or not EMAIL.match(email):
            skipped += 1
            continue
        matches = c.execute("""SELECT id FROM consult_clients WHERE org_id=? AND status!='archived'
            AND (email=? OR guardian_email=?)""", (org_id, email, email)).fetchall()
        if len(matches) > 1:
            skipped += 1
            continue
        if matches:
            client_id = matches[0]["id"]
        else:
            name = " ".join((item["name"] or "").split())[:120] or email
            client_id = create(c, {"name": name, "email": email,
                                   "phone": (item["phone"] or "")[:40]},
                               "system", org_id, now, status="pending")
            created += 1
        c.execute("""INSERT INTO consult_client_bookings
            (org_id,booking_kind,booking_id,client_id,linked_by,linked_at) VALUES(?,?,?,?,?,?)
            ON CONFLICT(org_id,booking_kind,booking_id) DO NOTHING""",
                  (org_id, item["kind"], item["id"], client_id, "auto", now))
        _fill_professional(c, client_id, item["kind"], item["id"], org_id, now)
        linked += 1
    # Perfis já ligados antes desta regra: preenche a partir da 1.ª marcação.
    for row in c.execute("""SELECT l.client_id,l.booking_kind,l.booking_id FROM consult_client_bookings l
            JOIN consult_clients cc ON cc.org_id=l.org_id AND cc.id=l.client_id
            WHERE l.org_id=? AND (cc.active_professional_id IS NULL OR cc.active_professional_id='')
            ORDER BY l.linked_at,l.booking_id""", (org_id,)).fetchall():
        _fill_professional(c, row["client_id"], row["booking_kind"], row["booking_id"], org_id, now)
    return {"linked": linked, "created": created, "unassigned": skipped}


# ---------- leitura ----------

def _bookings_for(c, client_ids, org_id):
    if not client_ids:
        return {}
    marks = ",".join("?" for _ in client_ids)
    manual = c.execute(f"""SELECT l.client_id,'manual' AS kind,b.id,b.day,b.start_minute,b.end_minute,
            b.mode,b.status,s.name AS service_name,p.name AS professional_name,b.professional_id
        FROM consult_client_bookings l
        JOIN appt_bookings b ON b.org_id=l.org_id AND b.id=l.booking_id
        JOIN appt_services s ON s.org_id=b.org_id AND s.id=b.service_id
        JOIN appt_professionals p ON p.org_id=b.org_id AND p.id=b.professional_id
        WHERE l.org_id=? AND l.booking_kind='manual' AND l.client_id IN ({marks})""",
                       (org_id, *client_ids)).fetchall()
    paid = c.execute(f"""SELECT l.client_id,'shopify' AS kind,h.id,h.day,h.start_minute,h.end_minute,
            h.mode,CASE WHEN h.status='confirmed' THEN 'scheduled' ELSE 'cancelled' END AS status,
            s.name AS service_name,p.name AS professional_name,
            h.professional_id,c2.shopify_order_id
        FROM consult_client_bookings l
        JOIN appt_checkout_holds h ON h.org_id=l.org_id AND h.id=l.booking_id
        JOIN appt_shopify_confirmations c2 ON c2.org_id=h.org_id AND c2.hold_id=h.id
        JOIN appt_services s ON s.org_id=h.org_id AND s.id=h.service_id
        JOIN appt_professionals p ON p.org_id=h.org_id AND p.id=h.professional_id
        WHERE l.org_id=? AND l.booking_kind='shopify' AND l.client_id IN ({marks})""",
                     (org_id, *client_ids)).fetchall()
    # Faltas (indicação da equipa) na data/hora atual de cada marcação.
    import body_assessments_v2
    missed = set()
    if "appt_booking_no_shows" in body_assessments_v2._tables(c):
        for m in c.execute("""SELECT booking_source,booking_id,missed_day,missed_start_minute
                FROM appt_booking_no_shows WHERE org_id=?""", (org_id,)).fetchall():
            missed.add((m["booking_source"], m["booking_id"], m["missed_day"], m["missed_start_minute"]))
    out = {}
    for r in list(manual) + list(paid):
        r = dict(r)
        r["no_show"] = (r["kind"], r["id"], r["day"], r["start_minute"]) in missed
        out.setdefault(r.pop("client_id"), []).append(r)
    for items in out.values():
        items.sort(key=lambda r: (r["day"], r["start_minute"]))
    return out


def _summary(bookings, today):
    active = [b for b in bookings if b["status"] != "cancelled"]
    upcoming = [b for b in active if b["day"] >= today]
    past = [b for b in active if b["day"] < today]
    return {
        "bookings_count": len(active),
        "next_booking": upcoming[0] if upcoming else None,
        "last_booking": past[-1] if past else None,
    }


def list_clients(c, query="", status="active", org_id=ORG_ID, today=None):
    if status not in ("active", "pending", "confirmed", "archived", "all"):
        raise ValueError("invalid_status")
    if not isinstance(query, str) or len(query) > 120:
        raise ValueError("invalid_query")
    sql = "SELECT * FROM consult_clients WHERE org_id=? AND merged_into IS NULL"
    params = [org_id]
    from body_assessments_v2 import _team_exclusion
    sql += _team_exclusion(c,"consult_clients.athlete_id")
    if status == "active":
        sql += " AND status!='archived'"
    elif status != "all":
        sql += " AND status=?"
        params.append(status)
    q = " ".join(query.split()).lower()
    if q:
        sql += " AND (lower(name) LIKE ? OR email LIKE ? OR phone LIKE ? OR guardian_email LIKE ?)"
        like = f"%{q}%"
        params += [like, like, like, like]
    sql += " ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, lower(name) LIMIT 501"
    rows = c.execute(sql, tuple(params)).fetchall()
    today = today or date.today().isoformat()
    bookings = _bookings_for(c, [r["id"] for r in rows[:500]], org_id)
    clients = [_public(r, _summary(bookings.get(r["id"], []), today)) for r in rows[:500]]
    return {"clients": clients, "truncated": len(rows) > 500,
            "unassigned": len([u for u in _unlinked(c, org_id)])}


def get_client(c, client_id, org_id=ORG_ID, today=None):
    row = _row(c, client_id, org_id)
    today = today or date.today().isoformat()
    bookings = _bookings_for(c, [client_id], org_id).get(client_id, [])
    audit = c.execute("""SELECT action,detail,actor,created_at FROM consult_client_audit
        WHERE org_id=? AND client_id=? ORDER BY created_at DESC,id LIMIT 100""",
                      (org_id, client_id)).fetchall()
    events = []
    for a in audit:
        try:
            detail = json.loads(a["detail"] or "{}")
        except ValueError:
            detail = {}
        events.append({"action": a["action"], "detail": detail,
                       "actor": a["actor"], "at": a["created_at"]})
    data = _public(row, _summary(bookings, today))
    data["bookings"] = bookings
    data["events"] = events
    import consult_history_v2
    data["history_notes"] = consult_history_v2.for_client(c, client_id, org_id)
    reason, manual = delete_check(c, client_id, org_id)
    data["can_delete"] = reason is None
    data["delete_blocked_by"] = reason
    data["delete_removes_bookings"] = len(manual)
    return data


# ---------- eliminar de vez (12/12/2026) ----------
# Só para registos sem dados (enganos, testes, contactos só da agenda). Quem tem
# consultas, formulário, avaliações, perfil ou marcações pagas é arquivado.

def delete_check(c, client_id, org_id=ORG_ID):
    """Devolve (motivo, ids das marcações do backoffice a apagar). motivo None = pode."""
    import body_assessments_v2
    row = _row(c, client_id, org_id)
    tables = body_assessments_v2._tables(c)
    if row["status"] == "confirmed" or row["athlete_id"]:
        return "client_confirmed", []
    if c.execute("SELECT 1 FROM consult_clients WHERE org_id=? AND merged_into=?",
                 (org_id, client_id)).fetchone():
        return "client_has_merges", []
    links = c.execute("""SELECT booking_kind,booking_id FROM consult_client_bookings
        WHERE org_id=? AND client_id=?""", (org_id, client_id)).fetchall()
    if any(l["booking_kind"] == "shopify" for l in links):
        return "client_has_paid_bookings", []
    if "consult_sessions" in tables and c.execute(
            "SELECT 1 FROM consult_sessions WHERE org_id=? AND client_id=?", (org_id, client_id)).fetchone():
        return "client_has_consultations", []
    if "consult_forms" in tables and c.execute(
            "SELECT 1 FROM consult_forms WHERE org_id=? AND client_id=? AND status='submitted'",
            (org_id, client_id)).fetchone():
        return "client_has_form", []
    if "body_assessments" in tables and c.execute(
            "SELECT 1 FROM body_assessments WHERE consult_client_id=?", (client_id,)).fetchone():
        return "client_has_assessments", []
    if "consult_history_notes" in tables and c.execute(
            "SELECT 1 FROM consult_history_notes WHERE org_id=? AND client_id=?", (org_id, client_id)).fetchone():
        return "client_has_history", []
    return None, [l["booking_id"] for l in links]


def purge(c, client_id, org_id=ORG_ID):
    """Apaga o registo (as marcações do backoffice já foram apagadas antes)."""
    import body_assessments_v2
    reason, _ids = delete_check(c, client_id, org_id)
    if reason:
        raise ValueError(reason)
    if "consult_forms" in body_assessments_v2._tables(c):
        c.execute("DELETE FROM consult_forms WHERE org_id=? AND client_id=?", (org_id, client_id))
    c.execute("DELETE FROM consult_client_bookings WHERE org_id=? AND client_id=?", (org_id, client_id))
    c.execute("DELETE FROM consult_client_audit WHERE org_id=? AND client_id=?", (org_id, client_id))
    c.execute("DELETE FROM consult_clients WHERE org_id=? AND id=?", (org_id, client_id))


def unassigned(c, org_id=ORG_ID):
    return {"bookings": [
        {k: item[k] for k in ("kind", "id", "name", "email", "phone", "day", "start_minute")}
        for item in _unlinked(c, org_id)][:200]}
