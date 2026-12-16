"""The Mile: internal manual appointments (stage 4.1).

This is NOT a Shopify, Sesami, or Google Calendar connector. An internal
appointment only reserves time inside this database. Never mark it paid.
All writes use transaction locks to protect against concurrent double-booking.
"""
import re
import secrets
import time
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from appointments_catalog_v2 import ORG_ID, MODES
import appointments_availability_v2 as availability
import appointments_google_v2 as google
import appointments_checkout_v2 as checkout
import appointments_rules_v2 as rules


def initialize(c):
    """Additive, repeatable migration; no existing appointment data is touched."""
    c.executescript("""
    CREATE TABLE IF NOT EXISTS appt_bookings (
        id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL,
        professional_id TEXT NOT NULL,
        service_id TEXT NOT NULL,
        mode TEXT NOT NULL CHECK(mode IN ('presencial','online')),
        day TEXT NOT NULL,
        start_minute INTEGER NOT NULL CHECK(start_minute BETWEEN 0 AND 1439),
        end_minute INTEGER NOT NULL CHECK(end_minute BETWEEN 1 AND 1440),
        start_utc BIGINT NOT NULL,
        end_utc BIGINT NOT NULL,
        customer_name TEXT NOT NULL,
        customer_email TEXT NOT NULL DEFAULT '',
        customer_phone TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'scheduled'
            CHECK(status IN ('scheduled','cancelled')),
        source TEXT NOT NULL DEFAULT 'manual' CHECK(source='manual'),
        payment_status TEXT NOT NULL DEFAULT 'not_linked'
            CHECK(payment_status='not_linked'),
        shopify_order_id TEXT,
        google_event_id TEXT,
        version INTEGER NOT NULL DEFAULT 1,
        created_by TEXT,
        updated_by TEXT,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL,
        CHECK(start_minute < end_minute AND start_utc < end_utc),
        CHECK(version > 0),
        FOREIGN KEY(org_id, professional_id)
            REFERENCES appt_professionals(org_id, id),
        FOREIGN KEY(org_id, service_id)
            REFERENCES appt_services(org_id, id)
    );
    CREATE INDEX IF NOT EXISTS appt_bookings_by_date
        ON appt_bookings(org_id,day,start_minute);
    CREATE INDEX IF NOT EXISTS appt_bookings_by_professional
        ON appt_bookings(org_id,professional_id,start_utc,end_utc);
    CREATE UNIQUE INDEX IF NOT EXISTS appt_bookings_unique_active_start
        ON appt_bookings(org_id,professional_id,start_utc)
        WHERE status='scheduled';

    CREATE TABLE IF NOT EXISTS appt_booking_history (
        id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL,
        booking_id TEXT NOT NULL,
        actor_id TEXT,
        action TEXT NOT NULL CHECK(action IN ('created','rescheduled','cancelled')),
        previous_day TEXT,
        previous_start TEXT,
        current_day TEXT,
        current_start TEXT,
        created_at BIGINT NOT NULL,
        FOREIGN KEY(booking_id) REFERENCES appt_bookings(id)
    );
    CREATE INDEX IF NOT EXISTS appt_booking_history_by_booking
        ON appt_booking_history(org_id,booking_id,created_at);

    -- Presence confirmation ("Confirmada"): only when the client confirms or
    -- the team marks it. Paying on Shopify does NOT confirm attendance.
    CREATE TABLE IF NOT EXISTS appt_booking_attendance (
        org_id TEXT NOT NULL,
        booking_source TEXT NOT NULL CHECK(booking_source IN ('manual','shopify')),
        booking_id TEXT NOT NULL,
        method TEXT NOT NULL DEFAULT 'admin' CHECK(method IN ('admin','client')),
        confirmed_by TEXT,
        confirmed_at BIGINT NOT NULL,
        PRIMARY KEY(org_id, booking_source, booking_id)
    );

    -- Faltas (12/12/2026): só indicação para a equipa. Guarda o dia e a hora em que a
    -- pessoa faltou; reagendar continua possível e a falta fica no histórico.
    CREATE TABLE IF NOT EXISTS appt_booking_no_shows (
        org_id TEXT NOT NULL,
        booking_source TEXT NOT NULL CHECK(booking_source IN ('manual','shopify')),
        booking_id TEXT NOT NULL,
        missed_day TEXT NOT NULL,
        missed_start_minute INTEGER NOT NULL,
        marked_by TEXT,
        marked_at BIGINT NOT NULL,
        PRIMARY KEY(org_id, booking_source, booking_id, missed_day, missed_start_minute)
    );

    -- Nome na agenda (12/12/2026): quem vem à consulta, quando não é quem marcou
    -- ou pagou (ex.: a mãe paga, a filha é a cliente). Não altera a encomenda.
    CREATE TABLE IF NOT EXISTS appt_booking_names (
        org_id TEXT NOT NULL,
        booking_source TEXT NOT NULL CHECK(booking_source IN ('manual','shopify')),
        booking_id TEXT NOT NULL,
        display_name TEXT NOT NULL,
        updated_by TEXT,
        updated_at BIGINT NOT NULL,
        PRIMARY KEY(org_id, booking_source, booking_id)
    );

    -- Tipo de consulta (16/12/2026): 1.ª consulta ou seguimento, quando o serviço
    -- escolhido no site não corresponde. Só muda o percurso da consulta no backoffice;
    -- a encomenda, o preço e a fatura ficam como estão.
    CREATE TABLE IF NOT EXISTS appt_booking_visit_kinds (
        org_id TEXT NOT NULL,
        booking_source TEXT NOT NULL CHECK(booking_source IN ('manual','shopify')),
        booking_id TEXT NOT NULL,
        first_visit INTEGER NOT NULL CHECK(first_visit IN (0,1)),
        updated_by TEXT,
        updated_at BIGINT NOT NULL,
        PRIMARY KEY(org_id, booking_source, booking_id)
    );

    -- Nota interna de cada marcação (07/12/2026), para as do backoffice e as
    -- pagas no site. Só a equipa vê; nunca vai para o site nem para a Shopify.
    CREATE TABLE IF NOT EXISTS appt_booking_notes (
        org_id TEXT NOT NULL,
        booking_source TEXT NOT NULL CHECK(booking_source IN ('manual','shopify')),
        booking_id TEXT NOT NULL,
        note TEXT NOT NULL,
        updated_by TEXT,
        updated_at BIGINT NOT NULL,
        PRIMARY KEY(org_id, booking_source, booking_id)
    );
    """)


SOURCES = ("manual", "shopify")


def clear_confirmation(c, source, identifier, org_id=ORG_ID):
    """A new day/time needs a new confirmation."""
    c.execute("""DELETE FROM appt_booking_attendance
        WHERE org_id=? AND booking_source=? AND booking_id=?""",
        (org_id, source, identifier))


def set_confirmation(c, identifier, payload, actor, org_id=ORG_ID, method="admin"):
    """Mark (or unmark) that the client confirmed presence. Never touches payment."""
    if not isinstance(payload, dict):
        raise ValueError("invalid_request")
    source, confirmed = payload.get("source"), payload.get("confirmed")
    if source not in SOURCES or type(confirmed) is not bool:
        raise ValueError("invalid_request")
    if not isinstance(identifier, str) or not re.fullmatch(r"[0-9a-f]{32}", identifier):
        raise LookupError("booking_not_found")
    if source == "manual":
        row = c.execute("""SELECT status FROM appt_bookings
            WHERE org_id=? AND id=?""", (org_id, identifier)).fetchone()
        active = row is not None and row["status"] == "scheduled"
    else:
        row = c.execute("""SELECT status FROM appt_checkout_holds
            WHERE org_id=? AND id=?""", (org_id, identifier)).fetchone()
        active = row is not None and row["status"] == "confirmed"
    if row is None:
        raise LookupError("booking_not_found")
    if not active:
        raise ValueError("booking_cancelled")
    if confirmed:
        c.execute("""INSERT INTO appt_booking_attendance
            (org_id,booking_source,booking_id,method,confirmed_by,confirmed_at)
            VALUES(?,?,?,?,?,?)
            ON CONFLICT(org_id,booking_source,booking_id) DO NOTHING""",
            (org_id, source, identifier, method, actor, int(time.time())))
    else:
        clear_confirmation(c, source, identifier, org_id)
    return {"id": identifier, "source": source, "confirmed": confirmed}


NOTE_MAX = 2000


def set_note(c, identifier, payload, actor, org_id=ORG_ID):
    """Grava (ou apaga, se vazia) a nota interna de uma marcação."""
    if not isinstance(payload, dict) or set(payload) - {"source", "note"}:
        raise ValueError("invalid_request")
    source, note = payload.get("source"), payload.get("note")
    if source not in SOURCES or not isinstance(note, str):
        raise ValueError("invalid_request")
    note = note.replace("\r\n", "\n").strip()
    if len(note) > NOTE_MAX:
        raise ValueError("note_too_long")
    if not isinstance(identifier, str) or not re.fullmatch(r"[0-9a-f]{32}", identifier):
        raise LookupError("booking_not_found")
    table = "appt_bookings" if source == "manual" else "appt_checkout_holds"
    row = c.execute("SELECT 1 FROM " + table + " WHERE org_id=? AND id=?",
                    (org_id, identifier)).fetchone()
    if row is None:
        raise LookupError("booking_not_found")
    if note:
        c.execute("""INSERT INTO appt_booking_notes
            (org_id,booking_source,booking_id,note,updated_by,updated_at)
            VALUES(?,?,?,?,?,?)
            ON CONFLICT(org_id,booking_source,booking_id)
            DO UPDATE SET note=excluded.note, updated_by=excluded.updated_by,
                updated_at=excluded.updated_at""",
            (org_id, source, identifier, note, actor, int(time.time())))
    else:
        c.execute("""DELETE FROM appt_booking_notes
            WHERE org_id=? AND booking_source=? AND booking_id=?""",
            (org_id, source, identifier))
    return {"id": identifier, "source": source, "note": note}


def _booking_slot(c, source, identifier, org_id):
    if source == "manual":
        row = c.execute("SELECT day,start_minute,status FROM appt_bookings WHERE org_id=? AND id=?",
                        (org_id, identifier)).fetchone()
        return row, row is not None and row["status"] == "scheduled"
    row = c.execute("SELECT day,start_minute,status FROM appt_checkout_holds WHERE org_id=? AND id=?",
                    (org_id, identifier)).fetchone()
    return row, row is not None and row["status"] == "confirmed"


def set_no_show(c, identifier, payload, actor, org_id=ORG_ID, today=None):
    """Marca (ou anula) a falta na data/hora atual da marcação. Não mexe em pagamento,
    confirmação nem encomenda. Só para marcações de hoje ou de dias anteriores."""
    if not isinstance(payload, dict) or set(payload) - {"source", "no_show"}:
        raise ValueError("invalid_request")
    source, flag = payload.get("source"), payload.get("no_show")
    if source not in SOURCES or type(flag) is not bool:
        raise ValueError("invalid_request")
    if not isinstance(identifier, str) or not re.fullmatch(r"[0-9a-f]{32}", identifier):
        raise LookupError("booking_not_found")
    row, active = _booking_slot(c, source, identifier, org_id)
    if row is None:
        raise LookupError("booking_not_found")
    if not active:
        raise ValueError("booking_cancelled")
    today = today or datetime.now(ZoneInfo("Europe/Lisbon")).date().isoformat()
    if flag and row["day"] > today:
        raise ValueError("booking_in_future")
    if flag:
        c.execute("""INSERT INTO appt_booking_no_shows
            (org_id,booking_source,booking_id,missed_day,missed_start_minute,marked_by,marked_at)
            VALUES(?,?,?,?,?,?,?)
            ON CONFLICT(org_id,booking_source,booking_id,missed_day,missed_start_minute) DO NOTHING""",
            (org_id, source, identifier, row["day"], row["start_minute"], actor, int(time.time())))
    else:
        c.execute("""DELETE FROM appt_booking_no_shows WHERE org_id=? AND booking_source=?
            AND booking_id=? AND missed_day=? AND missed_start_minute=?""",
            (org_id, source, identifier, row["day"], row["start_minute"]))
    return {"id": identifier, "source": source, "no_show": flag}


def _attach_no_shows(c, org_id, items):
    """«no_show»: faltou na data/hora atual; «missed»: faltas anteriores (antes de reagendar)."""
    for item in items:
        item["no_show"] = False
        item["missed"] = []
    ids = [item["id"] for item in items]
    found = {}
    for start in range(0, len(ids), 200):
        chunk = ids[start:start + 200]
        marks = ",".join("?" for _ in chunk)
        for row in c.execute(f"""SELECT booking_source,booking_id,missed_day,missed_start_minute,marked_at
                FROM appt_booking_no_shows WHERE org_id=? AND booking_id IN ({marks})
                ORDER BY missed_day,missed_start_minute""", (org_id, *chunk)).fetchall():
            found.setdefault((row["booking_source"], row["booking_id"]), []).append(row)
    for item in items:
        for row in found.get((item["source"], item["id"]), []):
            minute = item.get("start_minute")
            if minute is None and item.get("start"):
                h, m = item["start"].split(":")
                minute = int(h) * 60 + int(m)
            if row["missed_day"] == item["date"] and row["missed_start_minute"] == minute:
                item["no_show"] = True
                item["no_show_at"] = row["marked_at"]
            else:
                item["missed"].append({"day": row["missed_day"], "start_minute": row["missed_start_minute"]})
    return items


def booking_history(c, identifier, source, org_id=ORG_ID):
    """Histórico de uma marcação (16/12/2026): criação, reagendamentos, cancelamento,
    confirmação, faltas e nome na agenda, do mais antigo para o mais recente."""
    if source not in SOURCES or not isinstance(identifier, str) or not re.fullmatch(r"[0-9a-f]{32}", identifier):
        raise LookupError("booking_not_found")
    row, _active = _booking_slot(c, source, identifier, org_id)
    if row is None:
        raise LookupError("booking_not_found")
    names = {}

    def who(uid):
        if not uid:
            return ""
        if uid not in names:
            u = c.execute("SELECT name FROM users WHERE id=?", (uid,)).fetchone()
            names[uid] = (u["name"] if u else "") or ""
        return names[uid]

    def when(day, start):
        return {"day": day, "start": start} if day else None

    events = []
    if source == "manual":
        for h in c.execute("""SELECT action,actor_id,previous_day,previous_start,current_day,current_start,created_at
                FROM appt_booking_history WHERE org_id=? AND booking_id=? ORDER BY created_at""",
                (org_id, identifier)).fetchall():
            events.append({"action": h["action"], "at": h["created_at"], "by": who(h["actor_id"]),
                           "from": when(h["previous_day"], h["previous_start"]),
                           "to": when(h["current_day"], h["current_start"])})
    else:
        paid = c.execute("""SELECT created_at FROM appt_shopify_confirmations WHERE org_id=? AND hold_id=?""",
                         (org_id, identifier)).fetchone()
        if paid:
            events.append({"action": "paid", "at": paid["created_at"], "by": ""})
        for h in c.execute("""SELECT action,reason,actor_id,previous_day,previous_start_minute,
                current_day,current_start_minute,created_at FROM appt_shopify_booking_changes
                WHERE org_id=? AND hold_id=? ORDER BY created_at""", (org_id, identifier)).fetchall():
            action = "rescheduled" if h["action"] == "rescheduled" else (
                "refunded" if h["reason"] == "shopify_refund" else
                "order_cancelled" if h["reason"] == "shopify_order_cancelled" else "cancelled")
            fmt = availability.display_time
            events.append({"action": action, "at": h["created_at"], "by": who(h["actor_id"]),
                           "from": when(h["previous_day"], fmt(h["previous_start_minute"]) if h["previous_start_minute"] is not None else None),
                           "to": when(h["current_day"], fmt(h["current_start_minute"]) if h["current_start_minute"] is not None else None)})
    conf = c.execute("""SELECT method,confirmed_by,confirmed_at FROM appt_booking_attendance
        WHERE org_id=? AND booking_source=? AND booking_id=?""", (org_id, source, identifier)).fetchone()
    if conf:
        events.append({"action": "confirmed", "at": conf["confirmed_at"],
                       "by": "cliente" if conf["method"] == "client" else who(conf["confirmed_by"])})
    for m in c.execute("""SELECT missed_day,missed_start_minute,marked_by,marked_at FROM appt_booking_no_shows
            WHERE org_id=? AND booking_source=? AND booking_id=?""", (org_id, source, identifier)).fetchall():
        events.append({"action": "no_show", "at": m["marked_at"], "by": who(m["marked_by"]),
                       "to": when(m["missed_day"], availability.display_time(m["missed_start_minute"]))})
    named = c.execute("""SELECT display_name,updated_by,updated_at FROM appt_booking_names
        WHERE org_id=? AND booking_source=? AND booking_id=?""", (org_id, source, identifier)).fetchone()
    if named:
        events.append({"action": "renamed", "at": named["updated_at"], "by": who(named["updated_by"]),
                       "name": named["display_name"]})
    kind = c.execute("""SELECT first_visit,updated_by,updated_at FROM appt_booking_visit_kinds
        WHERE org_id=? AND booking_source=? AND booking_id=?""", (org_id, source, identifier)).fetchone()
    if kind:
        events.append({"action": "visit_kind", "at": kind["updated_at"], "by": who(kind["updated_by"]),
                       "first_visit": bool(kind["first_visit"])})
    events.sort(key=lambda e: e["at"])
    return {"id": identifier, "source": source, "events": events}


def service_first_visit(service_name):
    """Pelo nome do serviço: «Primeira consulta …» é 1.ª consulta; o resto é seguimento."""
    return "primeira" in (service_name or "").lower()


def set_visit_kind(c, identifier, payload, actor, org_id=ORG_ID):
    """Corrige o tipo (1.ª consulta / seguimento) só para o backoffice. Igual ao do serviço → apaga."""
    if not isinstance(payload, dict) or set(payload) - {"source", "first_visit"}:
        raise ValueError("invalid_request")
    source, first = payload.get("source"), payload.get("first_visit")
    if source not in SOURCES or not isinstance(first, bool):
        raise ValueError("invalid_request")
    if not isinstance(identifier, str) or not re.fullmatch(r"[0-9a-f]{32}", identifier):
        raise LookupError("booking_not_found")
    table = "appt_bookings" if source == "manual" else "appt_checkout_holds"
    row = c.execute(f"""SELECT s.name FROM {table} b JOIN appt_services s ON s.org_id=b.org_id AND s.id=b.service_id
        WHERE b.org_id=? AND b.id=?""", (org_id, identifier)).fetchone()
    if row is None:
        raise LookupError("booking_not_found")
    auto = service_first_visit(row["name"])
    if first == auto:
        c.execute("""DELETE FROM appt_booking_visit_kinds
            WHERE org_id=? AND booking_source=? AND booking_id=?""", (org_id, source, identifier))
    else:
        c.execute("""INSERT INTO appt_booking_visit_kinds
            (org_id,booking_source,booking_id,first_visit,updated_by,updated_at) VALUES(?,?,?,?,?,?)
            ON CONFLICT(org_id,booking_source,booking_id)
            DO UPDATE SET first_visit=excluded.first_visit, updated_by=excluded.updated_by,
                updated_at=excluded.updated_at""",
            (org_id, source, identifier, int(first), actor, int(time.time())))
    return {"id": identifier, "source": source, "first_visit": first, "first_visit_changed": first != auto}


def visit_kind_overrides(c, org_id, ids):
    """{(source, id): bool} das marcações com o tipo corrigido à mão."""
    found = {}
    ids = list(ids)
    for start in range(0, len(ids), 200):
        chunk = ids[start:start + 200]
        marks = ",".join("?" for _ in chunk)
        for row in c.execute(f"""SELECT booking_source,booking_id,first_visit FROM appt_booking_visit_kinds
                WHERE org_id=? AND booking_id IN ({marks})""", (org_id, *chunk)).fetchall():
            found[(row["booking_source"], row["booking_id"])] = bool(row["first_visit"])
    return found


def _attach_visit_kinds(c, org_id, items):
    found = visit_kind_overrides(c, org_id, [i["id"] for i in items])
    for item in items:
        auto = service_first_visit(item.get("service_name"))
        key = (item.get("source") or "manual", item["id"])
        item["first_visit"] = found.get(key, auto)
        item["first_visit_changed"] = key in found
    return items


def set_display_name(c, identifier, payload, actor, org_id=ORG_ID):
    """Grava (ou apaga, se vazio ou igual ao da marcação) o nome que aparece na agenda."""
    if not isinstance(payload, dict) or set(payload) - {"source", "name"}:
        raise ValueError("invalid_request")
    source, name = payload.get("source"), payload.get("name")
    if source not in SOURCES or not isinstance(name, str):
        raise ValueError("invalid_request")
    name = " ".join(name.split())
    if name and not 2 <= len(name) <= 140:
        raise ValueError("invalid_display_name")
    if not isinstance(identifier, str) or not re.fullmatch(r"[0-9a-f]{32}", identifier):
        raise LookupError("booking_not_found")
    if source == "manual":
        row = c.execute("SELECT customer_name FROM appt_bookings WHERE org_id=? AND id=?",
                        (org_id, identifier)).fetchone()
    else:
        row = c.execute("""SELECT paid.customer_name FROM appt_checkout_holds h
            JOIN appt_shopify_confirmations paid ON paid.org_id=h.org_id AND paid.hold_id=h.id
            WHERE h.org_id=? AND h.id=?""", (org_id, identifier)).fetchone()
    if row is None:
        raise LookupError("booking_not_found")
    if name and name != (row["customer_name"] or "").strip():
        c.execute("""INSERT INTO appt_booking_names
            (org_id,booking_source,booking_id,display_name,updated_by,updated_at)
            VALUES(?,?,?,?,?,?)
            ON CONFLICT(org_id,booking_source,booking_id)
            DO UPDATE SET display_name=excluded.display_name, updated_by=excluded.updated_by,
                updated_at=excluded.updated_at""",
            (org_id, source, identifier, name, actor, int(time.time())))
    else:
        name = ""
        c.execute("""DELETE FROM appt_booking_names
            WHERE org_id=? AND booking_source=? AND booking_id=?""",
            (org_id, source, identifier))
    return {"id": identifier, "source": source, "display_name": name}


def _attach_display_names(c, org_id, items):
    """«display_name»: quem aparece na agenda; «customer_name» fica como veio (quem marcou/pagou)."""
    for item in items:
        item["display_name"] = ""
    ids = [item["id"] for item in items]
    found = {}
    for start in range(0, len(ids), 200):
        chunk = ids[start:start + 200]
        marks = ",".join("?" for _ in chunk)
        for row in c.execute(f"""SELECT booking_source,booking_id,display_name
                FROM appt_booking_names
                WHERE org_id=? AND booking_id IN ({marks})""",
                (org_id, *chunk)).fetchall():
            found[(row["booking_source"], row["booking_id"])] = row["display_name"]
    for item in items:
        item["display_name"] = found.get((item["source"], item["id"]), "")
    return items


def _attach_notes(c, org_id, items):
    for item in items:
        item["note"] = ""
    ids = [item["id"] for item in items]
    found = {}
    for start in range(0, len(ids), 200):
        chunk = ids[start:start + 200]
        marks = ",".join("?" for _ in chunk)
        for row in c.execute(f"""SELECT booking_source,booking_id,note
                FROM appt_booking_notes
                WHERE org_id=? AND booking_id IN ({marks})""",
                (org_id, *chunk)).fetchall():
            found[(row["booking_source"], row["booking_id"])] = row["note"]
    for item in items:
        item["note"] = found.get((item["source"], item["id"]), "")
    return items


def _attach_confirmations(c, org_id, items):
    for item in items:
        item["confirmed"] = False
        item["confirmed_at"] = None
        item["confirmation_method"] = None
    ids = [item["id"] for item in items]
    found = {}
    for start in range(0, len(ids), 200):
        chunk = ids[start:start + 200]
        marks = ",".join("?" for _ in chunk)
        for row in c.execute(f"""SELECT booking_source,booking_id,confirmed_at,method
                FROM appt_booking_attendance
                WHERE org_id=? AND booking_id IN ({marks})""",
                (org_id, *chunk)).fetchall():
            found[(row["booking_source"], row["booking_id"])] = row
    for item in items:
        row = found.get((item["source"], item["id"]))
        if row is not None:
            item["confirmed"] = True
            item["confirmed_at"] = row["confirmed_at"]
            item["confirmation_method"] = row["method"]
    return items


def _small_text(value, field, minimum=0, maximum=140):
    if value is None and minimum == 0:
        return ""
    if not isinstance(value, str):
        raise ValueError("invalid_" + field)
    cleaned = " ".join(value.strip().split())
    if not minimum <= len(cleaned) <= maximum:
        raise ValueError("invalid_" + field)
    return cleaned


def _customer(payload):
    name = _small_text(payload.get("customer_name"), "customer_name", 2, 140)
    email = _small_text(payload.get("customer_email"), "customer_email", 0, 254).lower()
    phone = _small_text(payload.get("customer_phone"), "customer_phone", 0, 45)
    if email and not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        raise ValueError("invalid_customer_email")
    return name, email, phone


def _acquire_transaction_locks(c, org_id, professional_ids):
    """Serialize writes per professional, even from simultaneous API workers."""
    ids = sorted(set(professional_ids))
    if hasattr(c, "conn"):
        # PostgreSQL READ COMMITTED sees the previous writer's commit after
        # waiting for this transaction-scoped advisory lock.
        for identifier in ids:
            c.execute("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))",
                      (org_id + ":" + identifier,))
    elif not c.in_transaction:
        # SQLite tests and local environments serialize before checking overlap.
        c.execute("BEGIN IMMEDIATE")


def _get(c, org_id, identifier):
    if not isinstance(identifier, str) or not re.fullmatch(r"[0-9a-f]{32}", identifier):
        raise LookupError("booking_not_found")
    row = c.execute("SELECT * FROM appt_bookings WHERE org_id=? AND id=?",
                    (org_id, identifier)).fetchone()
    if row is None:
        raise LookupError("booking_not_found")
    return row


def _flexible_flags(payload):
    """Só marcações do backoffice: «qualquer profissional» e «fora do horário aberto»."""
    any_pro = payload.get("any_professional", False)
    outside = payload.get("outside_hours", False)
    if not isinstance(any_pro, bool) or not isinstance(outside, bool):
        raise ValueError("invalid_request")
    return any_pro, outside


def _validate_candidate(c, org_id, payload, exclude=None, now=None,
                        any_professional=False, outside_hours=False):
    if not isinstance(payload, dict):
        raise ValueError("invalid_request")
    pid, sid, mode = payload.get("professional_id"), payload.get("service_id"), payload.get("mode")
    if not isinstance(pid, str) or len(pid) > 70 or not pid:
        raise ValueError("invalid_professional")
    if not isinstance(sid, str) or len(sid) > 70 or not sid:
        raise ValueError("invalid_service")
    if mode not in MODES:
        raise ValueError("invalid_mode")
    p = availability._professional(c, org_id, pid)
    s = c.execute("SELECT * FROM appt_services WHERE org_id=? AND id=?", (org_id, sid)).fetchone()
    if s is None:
        raise LookupError("service_not_found")
    if any_professional:
        association = c.execute("""SELECT enabled FROM appt_service_formats
            WHERE org_id=? AND service_id=? AND mode=?""", (org_id, sid, mode)).fetchone()
    else:
        association = c.execute("""
            SELECT f.enabled FROM appt_professional_services ps
            JOIN appt_service_formats f ON f.org_id=ps.org_id
                AND f.service_id=ps.service_id AND f.mode=?
            WHERE ps.org_id=? AND ps.professional_id=? AND ps.service_id=?
        """, (mode, org_id, pid, sid)).fetchone()
    if not (p["active"] and (any_professional or p[mode+"_enabled"]) and s["active"] and
            association and association["enabled"]):
        raise ValueError("service_not_available")
    day = availability.clean_date(payload.get("date"))
    start = availability.clean_time(payload.get("start"))
    booking_rules = rules.get(c, org_id)
    interval_minutes = 5 if outside_hours else booking_rules["start_interval_minutes"]
    if start % interval_minutes:
        raise ValueError("start_not_on_quarter" if interval_minutes == 15 else "start_not_on_interval")
    end = start + int(s["duration_minutes"])
    if end > 1440:
        raise ValueError("invalid_interval")
    window = availability._valid_lisbon_window(day, start, end)
    if window is None:
        raise ValueError("invalid_dst_window")
    now = now or datetime.now(timezone.utc)
    if now.tzinfo is None:
        raise ValueError("invalid_now")
    local_today = now.astimezone(availability.LISBON).date()
    if day < local_today or day > local_today + timedelta(days=booking_rules["max_days_ahead"]):
        raise ValueError("outside_booking_window")
    start_utc = int(window[0].astimezone(timezone.utc).timestamp())
    end_utc = int(window[1].astimezone(timezone.utc).timestamp())
    if start_utc <= now.timestamp():
        raise ValueError("start_must_be_future")
    # Fora do horário aberto (só backoffice) ignora a folga e a antecedência mínima.
    buffer_seconds = 0 if outside_hours else booking_rules["buffer_minutes"] * 60
    if not outside_hours and start_utc < now.timestamp() + booking_rules["min_notice_minutes"] * 60:
        raise ValueError("min_notice")
    if not outside_hours:
        periods = c.execute("""
            SELECT start_minute,end_minute FROM appt_availability_periods
            WHERE org_id=? AND professional_id=? AND day=?
        """, (org_id, pid, day.isoformat())).fetchall()
        if not any(x["start_minute"] <= start and end <= x["end_minute"] for x in periods):
            raise ValueError("outside_availability")
        blocks = c.execute("""
            SELECT 1 FROM appt_manual_blocks
            WHERE org_id=? AND professional_id=? AND day=?
                AND start_minute<? AND end_minute>? LIMIT 1
        """, (org_id, pid, day.isoformat(), end, start)).fetchone()
        if blocks:
            raise ValueError("blocked_period")
    conflict = c.execute("""
        SELECT id FROM appt_bookings
        WHERE org_id=? AND professional_id=? AND status='scheduled'
          AND start_utc<? AND end_utc>? AND id<>? LIMIT 1
    """, (org_id, pid, end_utc + buffer_seconds, start_utc - buffer_seconds, exclude or "")).fetchone()
    if conflict:
        raise ValueError("booking_overlap")
    if checkout.active_conflict(c,org_id,pid,start_utc - buffer_seconds,end_utc + buffer_seconds,now):
        raise ValueError("checkout_hold_conflict")
    if outside_hours:
        # Fora do horário aberto: só não pode colidir com outra marcação (acima)
        # nem com um evento interno que bloqueia a agenda desta profissional.
        event = c.execute("""
            SELECT 1 FROM appt_manual_blocks m
            JOIN tm_internal_event_blocks e ON e.block_id=m.id
            WHERE m.org_id=? AND m.professional_id=? AND m.day=?
                AND m.start_minute<? AND m.end_minute>? LIMIT 1
        """, (org_id, pid, day.isoformat(), end, start)).fetchone()
        if event:
            raise ValueError("event_overlap")
        return (pid, sid, mode, day.isoformat(), start, end, start_utc, end_utc)
    # Read real Google free/busy under the same local booking lock. If the
    # provider cannot be reached, reject instead of accidentally double-booking.
    busy = google.busy_intervals(
        c, org_id, pid, window[0].astimezone(timezone.utc),
        window[1].astimezone(timezone.utc))
    if any(start_utc < int(stop.timestamp()) and int(begin.timestamp()) < end_utc
           for begin, stop in busy):
        raise ValueError("google_busy")
    return (pid, sid, mode, day.isoformat(), start, end, start_utc, end_utc)


def _audit(c, org_id, booking_id, actor, action, prev=None, current=None):
    c.execute("""INSERT INTO appt_booking_history
        (id,org_id,booking_id,actor_id,action,previous_day,previous_start,
         current_day,current_start,created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?)""", (
        secrets.token_hex(16), org_id, booking_id, actor, action,
        prev["day"] if prev else None,
        availability.display_time(prev["start_minute"]) if prev else None,
        current["day"] if current else None,
        availability.display_time(current["start_minute"]) if current else None,
        int(time.time())))


def create(c, payload, actor, org_id=ORG_ID, now=None):
    if not isinstance(payload, dict):
        raise ValueError("invalid_request")
    name, email, phone = _customer(payload)
    pid = payload.get("professional_id")
    if not isinstance(pid, str) or not pid or len(pid)>70:
        raise ValueError("invalid_professional")
    _acquire_transaction_locks(c, org_id, [pid])
    any_pro, outside = _flexible_flags(payload)
    v = _validate_candidate(c, org_id, payload, now=now,
                            any_professional=any_pro, outside_hours=outside)
    identifier = secrets.token_hex(16)
    timestamp = int(time.time())
    c.execute("""INSERT INTO appt_bookings
        (id,org_id,professional_id,service_id,mode,day,start_minute,end_minute,
        start_utc,end_utc,customer_name,customer_email,customer_phone,status,source,
        payment_status,version,created_by,updated_by,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,'scheduled','manual','not_linked',1,?,?,?,?)""",
        (identifier, org_id, *v, name, email, phone, actor, actor, timestamp, timestamp))
    row = _get(c, org_id, identifier)
    _audit(c, org_id, identifier, actor, "created", current=row)
    return identifier


def reschedule(c, identifier, payload, actor, org_id=ORG_ID, now=None):
    if not isinstance(payload, dict):
        raise ValueError("invalid_request")
    current = _get(c, org_id, identifier)
    pid = payload.get("professional_id")
    if not isinstance(pid, str) or not pid or len(pid)>70:
        raise ValueError("invalid_professional")
    _acquire_transaction_locks(c, org_id, [current["professional_id"], pid])
    current = _get(c, org_id, identifier)
    version = payload.get("version")
    if type(version) is not int or version != current["version"]:
        raise ValueError("stale_booking")
    if current["status"] != "scheduled":
        raise ValueError("booking_cancelled")
    name, email, phone = _customer(payload)
    any_pro, outside = _flexible_flags(payload)
    v = _validate_candidate(c, org_id, payload, exclude=identifier, now=now,
                            any_professional=any_pro, outside_hours=outside)
    updated = int(time.time())
    result = c.execute("""UPDATE appt_bookings SET
        professional_id=?,service_id=?,mode=?,day=?,start_minute=?,end_minute=?,
        start_utc=?,end_utc=?,customer_name=?,customer_email=?,customer_phone=?,
        version=version+1,updated_by=?,updated_at=?
        WHERE id=? AND org_id=? AND version=? AND status='scheduled'""",
        (*v, name, email, phone, actor, updated, identifier, org_id, version))
    if result.rowcount != 1:
        raise ValueError("stale_booking")
    new = _get(c, org_id, identifier)
    _audit(c, org_id, identifier, actor, "rescheduled", current, new)
    if (new["day"], new["start_minute"]) != (current["day"], current["start_minute"]):
        clear_confirmation(c, "manual", identifier, org_id)
    return identifier


def cancel(c, identifier, expected_version, actor, org_id=ORG_ID):
    current = _get(c, org_id, identifier)
    _acquire_transaction_locks(c, org_id, [current["professional_id"]])
    current = _get(c, org_id, identifier)
    if type(expected_version) is not int or expected_version != current["version"]:
        raise ValueError("stale_booking")
    if current["status"] == "cancelled":
        raise ValueError("booking_cancelled")
    now = int(time.time())
    result = c.execute("""UPDATE appt_bookings
        SET status='cancelled',version=version+1,updated_by=?,updated_at=?
        WHERE org_id=? AND id=? AND version=? AND status='scheduled'""",
        (actor, now, org_id, identifier, expected_version))
    if result.rowcount != 1:
        raise ValueError("stale_booking")
    _audit(c, org_id, identifier, actor, "cancelled", prev=current)


def delete(c, identifier, actor, org_id=ORG_ID):
    """Apaga de vez uma marcação do backoffice (enganos e testes). Só marcações
    sem pagamento (as do site vêm da Shopify e não passam por aqui). Recusa se
    já houver registo de consulta, para não perder notas clínicas."""
    current = _get(c, org_id, identifier)
    _acquire_transaction_locks(c, org_id, [current["professional_id"]])
    current = _get(c, org_id, identifier)
    if c.execute("""SELECT 1 FROM consult_sessions
            WHERE org_id=? AND booking_kind='manual' AND booking_id=?""",
            (org_id, identifier)).fetchone():
        raise ValueError("booking_has_session")
    c.execute("""DELETE FROM appt_booking_attendance
        WHERE org_id=? AND booking_source='manual' AND booking_id=?""", (org_id, identifier))
    c.execute("""DELETE FROM consult_client_bookings
        WHERE org_id=? AND booking_kind='manual' AND booking_id=?""", (org_id, identifier))
    c.execute("""DELETE FROM appt_booking_notes
        WHERE org_id=? AND booking_source='manual' AND booking_id=?""", (org_id, identifier))
    c.execute("""DELETE FROM appt_booking_names
        WHERE org_id=? AND booking_source='manual' AND booking_id=?""", (org_id, identifier))
    c.execute("""DELETE FROM appt_booking_no_shows
        WHERE org_id=? AND booking_source='manual' AND booking_id=?""", (org_id, identifier))
    c.execute("""DELETE FROM appt_booking_visit_kinds
        WHERE org_id=? AND booking_source='manual' AND booking_id=?""", (org_id, identifier))
    c.execute("DELETE FROM appt_booking_history WHERE org_id=? AND booking_id=?",
              (org_id, identifier))
    c.execute("DELETE FROM appt_bookings WHERE org_id=? AND id=?", (org_id, identifier))
    return identifier


def _public_booking(row):
    return {
        "id": row["id"],
        "professional_id": row["professional_id"],
        "service_id": row["service_id"],
        "professional_name": row["professional_name"],
        "service_name": row["service_name"],
        "service_category": row["service_category"],
        "mode": row["mode"],
        "date": row["day"],
        "start": availability.display_time(row["start_minute"]),
        "end": availability.display_time(row["end_minute"]),
        "customer_name": row["customer_name"],
        "customer_email": row["customer_email"],
        "customer_phone": row["customer_phone"],
        "status": row["status"],
        "source": "manual",
        "payment_status": "not_linked",
        "shopify_order_id": None,
        "google_event_id": None,
        "version": row["version"],
    }



def _paid_shopify_booking(row):
    """Admin-only confirmed payments; not editable via manual-booking routes."""
    return {
        "id": row["id"],
        "professional_id": row["professional_id"],
        "service_id": row["service_id"],
        "professional_name": row["professional_name"],
        "service_name": row["service_name"],
        "service_category": row["service_category"],
        "mode": row["mode"],
        "date": row["day"],
        "start": availability.display_time(row["start_minute"]),
        "end": availability.display_time(row["end_minute"]),
        "customer_name": row["customer_name"],
        "customer_email": row["customer_email"],
        "customer_phone": row["customer_phone"],
        "status": "cancelled" if row["status"] == "released" else "scheduled",
        "source": "shopify",
        "payment_status": "paid",
        "shopify_order_id": row["shopify_order_id"],
        "google_event_id": None,
        "version": row["updated_at"],
    }


def list_bookings(c, from_day, to_day, professional_id="", service_id="", status="all",
                  org_id=ORG_ID):
    first, last = availability.clean_date(from_day), availability.clean_date(to_day)
    if first > last or (last-first).days > 92:
        raise ValueError("invalid_range")
    if status not in ("all", "scheduled", "cancelled"):
        raise ValueError("invalid_status")
    for value in (professional_id, service_id):
        if not isinstance(value, str) or len(value)>70:
            raise ValueError("invalid_filter")
    sql = """SELECT b.*,p.name AS professional_name,s.name AS service_name,s.category AS service_category
        FROM appt_bookings b
        JOIN appt_professionals p ON p.id=b.professional_id AND p.org_id=b.org_id
        JOIN appt_services s ON s.id=b.service_id AND s.org_id=b.org_id
        WHERE b.org_id=? AND b.day BETWEEN ? AND ?"""
    params = [org_id, first.isoformat(), last.isoformat()]
    if professional_id:
        sql += " AND b.professional_id=?"
        params.append(professional_id)
    if service_id:
        sql += " AND b.service_id=?"
        params.append(service_id)
    if status!="all":
        sql += " AND b.status=?"
        params.append(status)
    sql += " ORDER BY b.day,b.start_minute,b.id LIMIT 301"
    rows = c.execute(sql, tuple(params)).fetchall()
    local = [_public_booking(row) for row in rows]
    paid = []
    # Pagas no site: ativas ('confirmed') e, em «Todas»/«Canceladas», as canceladas
    # ('released': cancelamento/reembolso na Shopify ou cancelada no backoffice).
    paid_states = {"all": ("confirmed", "released"), "scheduled": ("confirmed",),
                   "cancelled": ("released",)}[status]
    if paid_states:
        sql_paid = """SELECT h.*,p.name AS professional_name,
            s.name AS service_name,s.category AS service_category,paid.customer_name,paid.customer_email,
            paid.customer_phone,paid.shopify_order_id
            FROM appt_checkout_holds h
            JOIN appt_shopify_confirmations paid
              ON paid.org_id=h.org_id AND paid.hold_id=h.id
            JOIN appt_professionals p
              ON p.org_id=h.org_id AND p.id=h.professional_id
            JOIN appt_services s
              ON s.org_id=h.org_id AND s.id=h.service_id
            WHERE h.org_id=? AND h.day BETWEEN ? AND ?
              AND h.status IN (""" + ",".join("?" for _ in paid_states) + ")"
        paid_params = [org_id, first.isoformat(), last.isoformat(), *paid_states]
        if professional_id:
            sql_paid += " AND h.professional_id=?"
            paid_params.append(professional_id)
        if service_id:
            sql_paid += " AND h.service_id=?"
            paid_params.append(service_id)
        sql_paid += " ORDER BY h.day,h.start_minute,h.id LIMIT 301"
        paid = [_paid_shopify_booking(row) for row in
                c.execute(sql_paid, tuple(paid_params)).fetchall()]
    _attach_confirmations(c, org_id, local + paid)
    _attach_notes(c, org_id, local + paid)
    _attach_display_names(c, org_id, local + paid)
    _attach_no_shows(c, org_id, local + paid)
    _attach_visit_kinds(c, org_id, local + paid)
    all_rows = sorted(local + paid, key=lambda x: (
        x["date"], x["start"], x["id"]))
    return {
        "bookings": all_rows[:300],
        "truncated": len(all_rows)>300,
        "timezone": "Europe/Lisbon",
        "internal_only": not bool(paid),
        "integrations": {"sesami": False, "google": False, "shopify": bool(paid)}
    }
