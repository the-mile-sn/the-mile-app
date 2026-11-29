"""Backoffice-only client care team. No account roles or clinical data change."""
import time

def initialize(c):
    c.execute("""CREATE TABLE IF NOT EXISTS v2_athlete_care_team (
        athlete_id TEXT NOT NULL REFERENCES v2_athletes(id),
        staff_id TEXT NOT NULL REFERENCES users(id),
        is_primary INTEGER NOT NULL CHECK(is_primary IN (0,1)),
        assigned_at BIGINT NOT NULL,
        assigned_by TEXT NOT NULL REFERENCES users(id),
        PRIMARY KEY(athlete_id,staff_id)
    )""")
    c.execute("""CREATE UNIQUE INDEX IF NOT EXISTS v2_athlete_care_primary
        ON v2_athlete_care_team(athlete_id) WHERE is_primary=1""")
    c.execute("""CREATE INDEX IF NOT EXISTS v2_athlete_care_staff
        ON v2_athlete_care_team(staff_id,athlete_id)""")

def _admin(c,actor):
    if not c.execute("SELECT 1 FROM users WHERE id=? AND role='admin' AND active=1",(actor,)).fetchone():
        raise PermissionError("forbidden")

def mine(c,actor):
    _admin(c,actor)
    return {r["athlete_id"] for r in c.execute("""SELECT t.athlete_id
        FROM v2_athlete_care_team t JOIN v2_athletes a ON a.id=t.athlete_id
        WHERE t.staff_id=? AND a.archived_at IS NULL""",(actor,)).fetchall()}

def get(c,athlete,actor):
    _admin(c,actor)
    if not c.execute("SELECT 1 FROM v2_athletes WHERE id=? AND archived_at IS NULL",(athlete,)).fetchone():
        raise LookupError("not_found")
    people=[dict(r) for r in c.execute("SELECT id,name FROM users WHERE role='admin' AND active=1 ORDER BY name,id").fetchall()]
    rows=[dict(r) for r in c.execute("""SELECT t.staff_id,t.is_primary,u.name,u.active
        FROM v2_athlete_care_team t JOIN users u ON u.id=t.staff_id
        WHERE t.athlete_id=? ORDER BY t.is_primary DESC,u.name,t.staff_id""",(athlete,)).fetchall()]
    return {"primary_id":next((r["staff_id"] for r in rows if r["is_primary"]),None),
            "additional_ids":[r["staff_id"] for r in rows if not r["is_primary"]],
            "members":rows,"professionals":people}

def save(c,athlete,actor,body):
    _admin(c,actor)
    if hasattr(c,"conn"):
        c.execute("SELECT id FROM v2_athletes WHERE id=? FOR UPDATE",(athlete,)).fetchone()
    current=get(c,athlete,actor)
    if not isinstance(body,dict) or set(body)!={"primary_id","additional_ids","expected_primary_id","expected_additional_ids"}:
        raise ValueError("invalid_team")
    primary=body["primary_id"]
    extra=body["additional_ids"]
    if ((primary is not None and (not isinstance(primary,str) or not primary))
            or not isinstance(extra,list) or len(extra)>30
            or any(not isinstance(s,str) or not s for s in extra)
            or len(set(extra))!=len(extra) or primary in extra or (extra and not primary)):
        raise ValueError("invalid_team")
    if body["expected_primary_id"]!=current["primary_id"] or body["expected_additional_ids"]!=current["additional_ids"]:
        raise RuntimeError("team_changed")
    valid={p["id"] for p in current["professionals"]}
    requested=([primary] if primary else [])+extra
    if not set(requested)<=valid:
        raise ValueError("invalid_professional")
    if primary==current["primary_id"] and set(extra)==set(current["additional_ids"]):
        return current
    c.execute("DELETE FROM v2_athlete_care_team WHERE athlete_id=?",(athlete,))
    now=int(time.time())
    for staff in requested:
        c.execute("""INSERT INTO v2_athlete_care_team
            (athlete_id,staff_id,is_primary,assigned_at,assigned_by) VALUES(?,?,?,?,?)""",
            (athlete,staff,int(staff==primary),now,actor))
    return get(c,athlete,actor)

def filter_dashboard(result,allowed,activity=False):
    if activity:
        for key in ("games","events","birthdays"):
            result[key]=[r for r in result.get(key,[]) if r["athlete_id"] in allowed]
    else:
        result["players"]=[r for r in result["players"] if r["id"] in allowed]
        for key,rows in result["today_events"].items():
            result["today_events"][key]=[r for r in rows if r["athlete_id"] in allowed]
    return result
