"""Staged publication history for General and Free only.

No live callers yet. The future writer must call record_transition in the
same transaction as the existing publication update. No commits, backfills
or changes to the current publication table are performed here.
"""
from datetime import date, datetime
from zoneinfo import ZoneInfo

TYPES = ("Plano geral", "Plano livre")
LISBON = ZoneInfo("Europe/Lisbon")


def initialize(c):
    c.execute("""
        CREATE TABLE IF NOT EXISTS v2_general_free_publication_history (
            athlete_id TEXT NOT NULL,
            plan_type TEXT NOT NULL,
            revision BIGINT NOT NULL,
            draft_id TEXT NOT NULL,
            snapshot_json TEXT,
            published_at BIGINT NOT NULL,
            effective_date TEXT NOT NULL,
            PRIMARY KEY (athlete_id, plan_type, revision)
        )
    """)


def _key(row):
    if row is None or row["state"] != "published" or row["plan_type"] not in TYPES:
        return None
    if not row["published_at"] or row["published_at"] < 0:
        return None
    return row["athlete_id"], row["plan_type"]


def _latest(c, key):
    return c.execute(
        "SELECT * FROM v2_general_free_publication_history "
        "WHERE athlete_id=? AND plan_type=? ORDER BY revision DESC LIMIT 1", key
    ).fetchone()


def _append(c, key, draft_id, snapshot, stamp):
    if type(stamp) is not int or stamp <= 0:
        raise ValueError("invalid_publication_time")
    latest = _latest(c, key)
    if latest and stamp < latest["published_at"]:
        raise ValueError("publication_history_out_of_order")
    revision = latest["revision"] + 1 if latest else 1
    effective = datetime.fromtimestamp(stamp, LISBON).date().isoformat()
    c.execute(
        "INSERT INTO v2_general_free_publication_history "
        "(athlete_id,plan_type,revision,draft_id,snapshot_json,published_at,effective_date) "
        "VALUES (?,?,?,?,?,?,?)",
        (*key, revision, draft_id, snapshot, stamp, effective)
    )


def record_transition(c, previous, current):
    """Record an approved version, or close the old type on reclassification.

    previous/current use the existing publication row shape. Only explicitly
    published snapshots are eligible. On first tracking, preserve the known
    previous snapshot, never infer any older versions.
    A null snapshot is a tombstone; it prevents reviving an obsolete type.
    """
    old_key, new_key = _key(previous), _key(current)
    if not old_key and not new_key:
        return
    if current is None or current["state"] != "published":
        raise ValueError("invalid_publication_transition")
    stamp = current["published_at"]
    if type(stamp) is not int or stamp <= 0:
        raise ValueError("invalid_publication_time")
    if old_key:
        latest = _latest(c, old_key)
        if latest is None:
            _append(c, old_key, previous["draft_id"], previous["snapshot_json"],
                    previous["published_at"])
        elif (latest["draft_id"], latest["snapshot_json"], latest["published_at"]) != (
                previous["draft_id"], previous["snapshot_json"], previous["published_at"]):
            # Do not silently fill a gap if a writer bypassed history.
            raise ValueError("publication_history_mismatch")
        if old_key != new_key:
            _append(c, old_key, previous["draft_id"], None, stamp)
    if new_key:
        latest = _latest(c, new_key)
        if old_key != new_key and latest and latest["snapshot_json"] is not None:
            raise ValueError("publication_history_conflict")
        _append(c, new_key, current["draft_id"], current["snapshot_json"], stamp)


def as_of(c, athlete_id, plan_type, day):
    """Return the last approved version effective on a Lisbon calendar day.

    Same-day re-publications use the last approved revision. Historical
    consumption remains its own immutable numerical snapshot.
    """
    if plan_type not in TYPES:
        raise ValueError("unsupported_history_type")
    if not isinstance(day, str) or date.fromisoformat(day).isoformat() != day:
        raise ValueError("invalid_history_date")
    row = c.execute(
        "SELECT * FROM v2_general_free_publication_history "
        "WHERE athlete_id=? AND plan_type=? AND effective_date<=? "
        "ORDER BY revision DESC LIMIT 1", (athlete_id, plan_type, day)
    ).fetchone()
    return dict(row) if row and row["snapshot_json"] is not None else None
