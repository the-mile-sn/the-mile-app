"""Persisted booking rules shared by public calendar, manual bookings and checkout.

Only the admin API can update these rules. Existing holds retain their stored
expires_at when settings change. No Shopify or Google side effects on save.

As regras de 07/12/2026 (intervalo entre consultas, marcar até e antecedência
mínima) têm valores por omissão iguais ao comportamento anterior, por isso nada
muda até alguém as guardar no backoffice.
"""
import time
from appointments_catalog_v2 import ORG_ID

DEFAULT_INTERVAL_MINUTES = 15
DEFAULT_CHECKOUT_HOLD_MINUTES = 15
DEFAULT_BUFFER_MINUTES = 0
DEFAULT_MAX_DAYS_AHEAD = 60
DEFAULT_MIN_NOTICE_MINUTES = 0
ALLOWED_START_INTERVALS = (5, 10, 15, 20, 30, 60)
ALLOWED_CHECKOUT_HOLD_MINUTES = (5, 10, 15, 20, 30)
ALLOWED_BUFFER_MINUTES = (0, 5, 10, 15, 20, 30)
ALLOWED_MAX_DAYS_AHEAD = (14, 30, 45, 60, 90, 120, 180)
ALLOWED_MIN_NOTICE_MINUTES = (0, 60, 120, 240, 720, 1440, 2880)
EXTRA = {
    "buffer_minutes": (DEFAULT_BUFFER_MINUTES, ALLOWED_BUFFER_MINUTES),
    "max_days_ahead": (DEFAULT_MAX_DAYS_AHEAD, ALLOWED_MAX_DAYS_AHEAD),
    "min_notice_minutes": (DEFAULT_MIN_NOTICE_MINUTES, ALLOWED_MIN_NOTICE_MINUTES),
}
BASE_KEYS = {"start_interval_minutes", "checkout_hold_minutes", "version"}


def initialize(c):
    c.executescript("""
    CREATE TABLE IF NOT EXISTS appt_booking_rules (
      org_id TEXT PRIMARY KEY,
      start_interval_minutes INTEGER NOT NULL DEFAULT 15
        CHECK (start_interval_minutes IN (5,10,15,20,30,60)),
      checkout_hold_minutes INTEGER NOT NULL DEFAULT 15
        CHECK (checkout_hold_minutes IN (5,10,15,20,30)),
      version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
      updated_at BIGINT NOT NULL
    );
    """)
    if hasattr(c, "conn"):
        cols = {r["column_name"] for r in c.execute(
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_schema=current_schema() AND table_name='appt_booking_rules'").fetchall()}
    else:
        cols = {r["name"] for r in c.execute("PRAGMA table_info(appt_booking_rules)").fetchall()}
    for name, (default, _allowed) in EXTRA.items():
        if name not in cols:
            c.execute("ALTER TABLE appt_booking_rules ADD COLUMN %s INTEGER NOT NULL DEFAULT %d"
                      % (name, default))


def get(c, org_id=ORG_ID):
    row = c.execute("""SELECT start_interval_minutes, checkout_hold_minutes,
        buffer_minutes, max_days_ahead, min_notice_minutes,
        version, updated_at FROM appt_booking_rules WHERE org_id=?""",
        (org_id,)).fetchone()
    if row is None:
        result = {
            "start_interval_minutes": DEFAULT_INTERVAL_MINUTES,
            "checkout_hold_minutes": DEFAULT_CHECKOUT_HOLD_MINUTES,
            "version": 0,
            "updated_at": None,
        }
        result.update({name: default for name, (default, _a) in EXTRA.items()})
        return result
    result = {
        "start_interval_minutes": int(row["start_interval_minutes"]),
        "checkout_hold_minutes": int(row["checkout_hold_minutes"]),
        "version": int(row["version"]),
        "updated_at": int(row["updated_at"]),
    }
    result.update({name: int(row[name]) for name in EXTRA})
    return result


def save(c, data, org_id=ORG_ID):
    # Aceita o formato antigo (só intervalo e retenção) e o completo.
    if not isinstance(data, dict) or not BASE_KEYS <= set(data) or not set(data) <= BASE_KEYS | set(EXTRA):
        raise ValueError("invalid_booking_rules")
    start, hold, expected = (
        data["start_interval_minutes"], data["checkout_hold_minutes"],
        data["version"])
    if (type(start) is not int or start not in ALLOWED_START_INTERVALS or
            type(hold) is not int or hold not in ALLOWED_CHECKOUT_HOLD_MINUTES or
            type(expected) is not int or expected < 0):
        raise ValueError("invalid_booking_rules")
    current = get(c, org_id)
    extra = {}
    for name, (_default, allowed) in EXTRA.items():
        value = data.get(name, current[name])
        if type(value) is not int or value not in allowed:
            raise ValueError("invalid_booking_rules")
        extra[name] = value
    if current["version"] != expected:
        raise ValueError("stale_booking_rules")
    now = int(time.time())
    if current["version"] == 0:
        result = c.execute("""INSERT INTO appt_booking_rules (
          org_id,start_interval_minutes,checkout_hold_minutes,buffer_minutes,
          max_days_ahead,min_notice_minutes,version,updated_at
        ) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(org_id) DO NOTHING""",
        (org_id, start, hold, extra["buffer_minutes"], extra["max_days_ahead"],
         extra["min_notice_minutes"], 1, now))
        if result.rowcount != 1:
            raise ValueError("stale_booking_rules")
    else:
        result = c.execute("""UPDATE appt_booking_rules SET
          start_interval_minutes=?, checkout_hold_minutes=?, buffer_minutes=?,
          max_days_ahead=?, min_notice_minutes=?, updated_at=?,
          version=version+1 WHERE org_id=? AND version=?""",
          (start, hold, extra["buffer_minutes"], extra["max_days_ahead"],
           extra["min_notice_minutes"], now, org_id, expected))
        if result.rowcount != 1:
            raise ValueError("stale_booking_rules")
    return get(c, org_id)
