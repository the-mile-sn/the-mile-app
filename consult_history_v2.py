"""Registos de consultas anteriores (16/12/2026).

Notas de consultas feitas antes do backoffice: só data e notas, por cliente.
Não criam marcações na agenda nem contam como consultas feitas no backoffice.
Aparecem na ficha (Consultas) e no painel «Notas» de uma consulta, junto com
as notas das consultas feitas no backoffice.
"""
import re
import time
import uuid
from datetime import date

from appointments_catalog_v2 import ORG_ID

NOTE_LIMIT = 8000
DAY = re.compile(r"\d{4}-\d{2}-\d{2}\Z")


def initialize(c):
    c.executescript("""
    CREATE TABLE IF NOT EXISTS consult_history_notes (
        id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL,
        client_id TEXT NOT NULL,
        day TEXT NOT NULL,
        note_text TEXT NOT NULL DEFAULT '',
        version INTEGER NOT NULL DEFAULT 1 CHECK(version > 0),
        created_by TEXT,
        updated_by TEXT,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS consult_history_notes_by_client
        ON consult_history_notes(org_id, client_id, day);
    """)


def _clean(payload):
    if not isinstance(payload, dict) or set(payload) - {"day", "note", "version"}:
        raise ValueError("invalid_request")
    day, note = payload.get("day"), payload.get("note")
    if not isinstance(day, str) or not DAY.fullmatch(day):
        raise ValueError("invalid_date")
    try:
        when = date.fromisoformat(day)
    except ValueError:
        raise ValueError("invalid_date") from None
    if when > date.today() or when.year < 2000:
        raise ValueError("invalid_date")
    if not isinstance(note, str) or not note.strip() or len(note) > NOTE_LIMIT:
        raise ValueError("invalid_note")
    return day, note.strip()


def _client(c, client_id, org_id):
    row = c.execute("SELECT id,status FROM consult_clients WHERE org_id=? AND id=?",
                    (org_id, client_id)).fetchone()
    if not row:
        raise LookupError("client_not_found")
    return row


def _public(r):
    return {"id": r["id"], "day": r["day"], "note": r["note_text"], "version": r["version"],
            "created_at": r["created_at"], "updated_at": r["updated_at"]}


def for_client(c, client_id, org_id=ORG_ID):
    rows = c.execute("""SELECT * FROM consult_history_notes WHERE org_id=? AND client_id=?
        ORDER BY day DESC, created_at DESC""", (org_id, client_id)).fetchall()
    return [_public(r) for r in rows]


def create(c, client_id, payload, actor, org_id=ORG_ID, now=None):
    _client(c, client_id, org_id)
    day, note = _clean(payload)
    now = now or int(time.time())
    nid = uuid.uuid4().hex
    c.execute("""INSERT INTO consult_history_notes
        (id,org_id,client_id,day,note_text,version,created_by,updated_by,created_at,updated_at)
        VALUES(?,?,?,?,?,1,?,?,?,?)""", (nid, org_id, client_id, day, note, actor, actor, now, now))
    return _public(c.execute("SELECT * FROM consult_history_notes WHERE id=?", (nid,)).fetchone())


def _row(c, client_id, note_id, org_id):
    row = c.execute("SELECT * FROM consult_history_notes WHERE org_id=? AND client_id=? AND id=?",
                    (org_id, client_id, note_id)).fetchone()
    if not row:
        raise LookupError("note_not_found")
    return row


def update(c, client_id, note_id, payload, actor, org_id=ORG_ID, now=None):
    row = _row(c, client_id, note_id, org_id)
    day, note = _clean(payload)
    if payload.get("version") != row["version"]:
        raise ValueError("stale_note")
    now = now or int(time.time())
    c.execute("""UPDATE consult_history_notes SET day=?,note_text=?,version=version+1,updated_by=?,updated_at=?
        WHERE id=? AND version=?""", (day, note, actor, now, note_id, row["version"]))
    return _public(c.execute("SELECT * FROM consult_history_notes WHERE id=?", (note_id,)).fetchone())


def delete(c, client_id, note_id, org_id=ORG_ID):
    _row(c, client_id, note_id, org_id)
    c.execute("DELETE FROM consult_history_notes WHERE id=?", (note_id,))
    return {"deleted": note_id}


def move(c, source_id, target_id, org_id=ORG_ID):
    """Ao juntar perfis, os registos anteriores passam para o perfil que fica."""
    return c.execute("UPDATE consult_history_notes SET client_id=? WHERE org_id=? AND client_id=?",
                     (target_id, org_id, source_id)).rowcount


def count(c, client_id, org_id=ORG_ID):
    return c.execute("SELECT COUNT(*) AS n FROM consult_history_notes WHERE org_id=? AND client_id=?",
                     (org_id, client_id)).fetchone()["n"]


def past_notes(c, client_id, exclude_session=None, org_id=ORG_ID):
    """Painel «Notas»: consultas anteriores (backoffice e registos antigos), da mais recente
    para a mais antiga, com a avaliação do mesmo dia quando existe."""
    import consult_sessions_v2 as sessions
    import body_assessments_v2 as assessments
    _client(c, client_id, org_id)
    bookings = {(b["kind"], b["id"]): b for b in sessions._linked_bookings(c, org_id, client_id)}
    out = []
    for s in c.execute("""SELECT id,booking_kind,booking_id,note_text,status,closed_at FROM consult_sessions
            WHERE org_id=? AND client_id=?""", (org_id, client_id)).fetchall():
        if s["id"] == exclude_session or not (s["note_text"] or "").strip():
            continue
        b = bookings.get((s["booking_kind"], s["booking_id"]))
        if not b:
            continue
        out.append({"source": "session", "id": s["id"], "day": b["day"], "note": s["note_text"],
                    "first_visit": sessions._first_visit(b["service_name"]),
                    "professional_name": b["professional_name"]})
    for h in for_client(c, client_id, org_id):
        out.append({"source": "history", "id": h["id"], "day": h["day"], "note": h["note"]})
    by_day = {}
    try:
        _prof, series = assessments.history(c, assessments.resolve_person(c, "c:" + client_id, org_id), org_id)
        for a in series:
            by_day.setdefault(a["assessed_on"], a["id"])
    except LookupError:
        pass
    today = date.today().isoformat()
    out = [x for x in out if x["day"] <= today]
    for x in out:
        x["assessment_id"] = by_day.get(x["day"])
    out.sort(key=lambda x: x["day"], reverse=True)
    return {"notes": out}
