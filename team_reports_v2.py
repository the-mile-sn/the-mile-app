"""Internal team reporting storage. Existing athlete assessments remain unchanged."""
from datetime import date
import secrets
import assessments_v2
import team_statistics_v2 as stats

POSITIONS = ("GR", "DC", "DL", "MED", "AV")


def initialize(c):
    c.execute("""CREATE TABLE IF NOT EXISTS v2_report_teams (
        id TEXT PRIMARY KEY, club TEXT NOT NULL, name TEXT NOT NULL,
        UNIQUE(club,name))""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_report_memberships (
        team_id TEXT NOT NULL REFERENCES v2_report_teams(id),
        athlete_id TEXT NOT NULL REFERENCES v2_athletes(id),
        started_on TEXT NOT NULL, ended_on TEXT, position TEXT,
        PRIMARY KEY(team_id,athlete_id,started_on))""")


def create_team(c, club, name):
    club, name = str(club or "").strip(), str(name or "").strip()
    if not club or not name or max(len(club),len(name)) > 120:
        raise ValueError("invalid_team")
    key = secrets.token_hex(16)
    c.execute("INSERT INTO v2_report_teams(id,club,name) VALUES(?,?,?)",
              (key,club,name))
    return key


def list_teams(c):
    return [dict(r) for r in c.execute(
        "SELECT id,club,name FROM v2_report_teams ORDER BY club,name").fetchall()]


def valid_date(value):
    if not isinstance(value,str) or date.fromisoformat(value).isoformat() != value:
        raise ValueError("invalid_date")
    return value


def add_membership(c, team_id, athlete_id, started_on, position=None, ended_on=None):
    valid_date(started_on)
    if ended_on is not None:
        valid_date(ended_on)
        if ended_on < started_on:
            raise ValueError("invalid_membership_dates")
    if position is not None and position not in POSITIONS:
        raise ValueError("invalid_position")
    if not c.execute("SELECT id FROM v2_report_teams WHERE id=?",(team_id,)).fetchone():
        raise ValueError("unknown_team")
    if not c.execute("SELECT id FROM v2_athletes WHERE id=?",(athlete_id,)).fetchone():
        raise ValueError("unknown_athlete")
    overlap = c.execute("""SELECT 1 FROM v2_report_memberships
        WHERE team_id=? AND athlete_id=? AND started_on<=?
        AND (ended_on IS NULL OR ended_on>=?)""",
        (team_id,athlete_id,ended_on or "9999-12-31",started_on)).fetchone()
    if overlap:
        raise ValueError("overlapping_membership")
    c.execute("""INSERT INTO v2_report_memberships
        (team_id,athlete_id,started_on,ended_on,position) VALUES(?,?,?,?,?)""",
        (team_id,athlete_id,started_on,ended_on,position))


def memberships(c,team_id):
    return [dict(r) for r in c.execute("""SELECT m.*,a.name
        FROM v2_report_memberships m JOIN v2_athletes a ON a.id=m.athlete_id
        WHERE m.team_id=? ORDER BY a.name,m.started_on""",(team_id,)).fetchall()]


def active_on(m, day):
    return m["started_on"] <= day and (m["ended_on"] is None or day <= m["ended_on"])


def report(c, team_id, indicator, start, end, formula_note=None):
    """Published, date-scoped anthropometry only; no cross-membership history.
    Exact assessment dates are not treated as multi-day sessions.
    Formula notes must match explicitly; unknown method is not verified.
    """
    valid_date(start); valid_date(end)
    if start > end or indicator not in assessments_v2.KEYS:
        raise ValueError("invalid_report")
    if not c.execute("SELECT id FROM v2_report_teams WHERE id=?",(team_id,)).fetchone():
        raise ValueError("unknown_team")
    members = memberships(c,team_id)
    by_day = {}
    series = {}
    latest = {}
    available_notes = set()
    for aid in sorted({m["athlete_id"] for m in members}):
        own = [m for m in members if m["athlete_id"] == aid]
        for a in assessments_v2.rows(c,aid,public=True):
            day = a["assessed_on"]
            if not start <= day <= end:
                continue
            member = next((m for m in own if active_on(m,day)),None)
            value = a["measurements"].get(indicator)
            if member is None or not stats.clean([value]):
                continue
            note = a.get("formula_note") or ""
            available_notes.add(note)
            if note != (formula_note or ""):
                continue
            row = {"athlete_id":aid,"name":member["name"],"position":member["position"],
                   "value":value,"assessed_on":day}
            by_day.setdefault(day,[]).append(row)
            series.setdefault(aid,[]).append(value)
            if active_on(member,end):
                latest[aid] = row
    return {"indicator":indicator,"start":start,"end":end,
            "formula_note":formula_note or "","available_formula_notes":sorted(available_notes),
            "current":{"rows":list(latest.values()),"statistics":stats.snapshot(latest.values()),
                       "eligible":len({m["athlete_id"] for m in members if active_on(m,end)})},
            "history":[{"date":day,"rows":rows,"statistics":stats.snapshot(rows)}
                       for day,rows in sorted(by_day.items())],
            "overview":stats.overview(series)}
