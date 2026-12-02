"""Internal team reporting storage. Existing athlete assessments remain unchanged."""
from datetime import date
import secrets
import time
import math
import base64
import io
from PIL import Image, ImageOps
import assessments_v2
import team_statistics_v2 as stats

INDICATORS = {key for fields in assessments_v2.FIELDS.values() for key, _, _ in fields}

POSITIONS = ("GR", "DC", "DL", "MED", "AV")


def initialize(c):
    c.execute("""CREATE TABLE IF NOT EXISTS v2_report_teams (
        id TEXT PRIMARY KEY, club TEXT NOT NULL, name TEXT NOT NULL,
        UNIQUE(club,name))""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_report_player_details (
        athlete_id TEXT PRIMARY KEY REFERENCES v2_athletes(id),
        birth_date TEXT NOT NULL, arm_distance REAL, thigh_distance REAL,
        photo_base64 TEXT)""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_report_client_services (
        athlete_id TEXT PRIMARY KEY REFERENCES v2_athletes(id),
        individual_followup INTEGER NOT NULL CHECK(individual_followup IN (0,1)),
        individual_consultation INTEGER NOT NULL CHECK(individual_consultation IN (0,1)))""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_report_emblems (
        team_id TEXT PRIMARY KEY REFERENCES v2_report_teams(id),
        image_base64 TEXT NOT NULL)""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_report_memberships (
        team_id TEXT NOT NULL REFERENCES v2_report_teams(id),
        athlete_id TEXT NOT NULL REFERENCES v2_athletes(id),
        started_on TEXT NOT NULL, ended_on TEXT, position TEXT,
        PRIMARY KEY(team_id,athlete_id,started_on))""")

    c.execute("""CREATE TABLE IF NOT EXISTS v2_report_references (
        team_id TEXT NOT NULL REFERENCES v2_report_teams(id),
        indicator TEXT NOT NULL, cohort TEXT NOT NULL, effective_on TEXT NOT NULL,
        low REAL NOT NULL, middle REAL NOT NULL, high REAL NOT NULL,
        PRIMARY KEY(team_id,indicator,cohort,effective_on))""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_report_moments (
        id TEXT PRIMARY KEY, team_id TEXT NOT NULL REFERENCES v2_report_teams(id),
        name TEXT NOT NULL, started_on TEXT NOT NULL, ended_on TEXT NOT NULL)""")


def save_reference(c, team_id, indicator, cohort, effective_on, limits):
    valid_date(effective_on)
    if indicator not in INDICATORS or cohort not in ("GR","FIELD","DC","DL","MED","AV"):
        raise ValueError("invalid_reference")
    if not isinstance(limits,list) or len(limits)!=3 or len(stats.clean(limits))!=3:
        raise ValueError("invalid_limits")
    if not limits[0]<limits[1]<limits[2]:
        raise ValueError("invalid_limits")
    c.execute("""INSERT INTO v2_report_references
        (team_id,indicator,cohort,effective_on,low,middle,high) VALUES(?,?,?,?,?,?,?)
        ON CONFLICT(team_id,indicator,cohort,effective_on) DO UPDATE SET
        low=excluded.low,middle=excluded.middle,high=excluded.high""",
        (team_id,indicator,cohort,effective_on,*limits))


def references(c, team_id):
    return [dict(r) for r in c.execute("""SELECT * FROM v2_report_references
        WHERE team_id=? ORDER BY effective_on,indicator,cohort""",(team_id,)).fetchall()]


def classify(refs, indicator, position, day, value):
    if position not in POSITIONS:
        return None
    candidates=[r for r in refs if r["indicator"]==indicator and r["cohort"]==position and r["effective_on"]<=day]
    if not candidates and position!="GR":
        candidates=[r for r in refs if r["indicator"]==indicator and r["cohort"]=="FIELD" and r["effective_on"]<=day]
    if not candidates:
        return None
    r=max(candidates,key=lambda x:x["effective_on"])
    return 1 if value<r["low"] else 2 if value<r["middle"] else 3 if value<=r["high"] else 4


def create_moment(c, team_id, name, start, end):
    valid_date(start);valid_date(end)
    name=str(name or "").strip()
    if not name or len(name)>120 or start>end:
        raise ValueError("invalid_moment")
    if c.execute("""SELECT 1 FROM v2_report_moments WHERE team_id=?
        AND started_on<=? AND ended_on>=?""",(team_id,end,start)).fetchone():
        raise ValueError("overlapping_moment")
    key=secrets.token_hex(16)
    c.execute("INSERT INTO v2_report_moments VALUES(?,?,?,?,?)",(key,team_id,name,start,end))
    return key


def moments(c,team_id):
    return [dict(r) for r in c.execute("""SELECT * FROM v2_report_moments
        WHERE team_id=? ORDER BY started_on""",(team_id,)).fetchall()]


def create_team(c, club, name, emblem=None):
    club, name = str(club or "").strip(), str(name or "").strip()
    if not club or not name or max(len(club),len(name)) > 120:
        raise ValueError("invalid_team")
    key = secrets.token_hex(16)
    c.execute("INSERT INTO v2_report_teams(id,club,name) VALUES(?,?,?)",
              (key,club,name))
    if emblem is not None:
        save_emblem(c,key,emblem)
    return key


def list_teams(c):
    return [dict(r) for r in c.execute(
        "SELECT t.id,t.club,t.name,CASE WHEN e.team_id IS NULL THEN 0 ELSE 1 END AS has_emblem FROM v2_report_teams t LEFT JOIN v2_report_emblems e ON e.team_id=t.id ORDER BY t.club,t.name").fetchall()]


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
    return [dict(r) for r in c.execute("""SELECT m.*,a.name,a.height_cm,a.ethnicity,a.sex,a.arm_point,a.thigh_point,
        d.arm_distance,d.thigh_distance,COALESCE(u.birth_date,d.birth_date) AS birth_date,
        CASE WHEN d.photo_base64 IS NOT NULL THEN 1 ELSE 0 END AS has_team_photo
        FROM v2_report_memberships m JOIN v2_athletes a ON a.id=m.athlete_id
        LEFT JOIN v2_report_player_details d ON d.athlete_id=a.id
        LEFT JOIN v2_player_links l ON l.athlete_id=a.id
        LEFT JOIN users u ON u.id=l.user_id
        WHERE m.team_id=? ORDER BY a.name,m.started_on""",(team_id,)).fetchall()]


def active_on(m, day):
    return m["started_on"] <= day and (m["ended_on"] is None or day <= m["ended_on"])


def report(c, team_id, indicator, start, end, formula_note=None):
    """Published, date-scoped anthropometry only; no cross-membership history.
    Exact assessment dates are not treated as multi-day sessions.
    Formula notes must match explicitly; unknown method is not verified.
    """
    valid_date(start); valid_date(end)
    if start > end or indicator not in INDICATORS:
        raise ValueError("invalid_report")
    if not c.execute("SELECT id FROM v2_report_teams WHERE id=?",(team_id,)).fetchone():
        raise ValueError("unknown_team")
    members = memberships(c,team_id)
    refs = references(c,team_id)
    sessions = moments(c,team_id)
    by_day = {}
    series = {}
    latest = {}
    available_notes = set()
    # Equation labels affect derived fat estimates, not directly measured values.
    method_sensitive = indicator == "body_fat"
    published = {aid: assessments_v2.rows(c,aid,public=True) for aid in {m["athlete_id"] for m in members}}
    if method_sensitive:
        notes = {a.get("formula_note") or "" for aid,records in published.items() for a in records
                 if start<=a["assessed_on"]<=end and stats.clean([a["measurements"].get(indicator)])
                 and any(m["athlete_id"]==aid and active_on(m,a["assessed_on"]) for m in members)}
        if not formula_note and len(notes)==1:
            formula_note=next(iter(notes))
    for aid in sorted({m["athlete_id"] for m in members}):
        own = [m for m in members if m["athlete_id"] == aid]
        for a in published[aid]:
            day = a["assessed_on"]
            if not start <= day <= end:
                continue
            member = next((m for m in own if active_on(m,day)),None)
            value = a["measurements"].get(indicator)
            if member is None or not stats.clean([value]):
                continue
            note = a.get("formula_note") or ""
            available_notes.add(note)
            if method_sensitive and note != (formula_note or ""):
                continue
            row = {"athlete_id":aid,"name":member["name"],"position":member["position"],
                   "value":value,"assessed_on":day,
                   "reference_band":classify(refs,indicator,member["position"],day,value)}
            by_day.setdefault(day,[]).append(row)
            series.setdefault(aid,[]).append(value)
            if active_on(member,end):
                latest[aid] = row
    collective=[]
    for moment in sessions:
        if moment["started_on"]<start or moment["ended_on"]>end:
            continue
        selected={}
        for day,rows in sorted(by_day.items()):
            if moment["started_on"]<=day<=moment["ended_on"]:
                for row in rows:
                    selected[row["athlete_id"]]=row
        collective.append({**moment,"rows":list(selected.values()),
                           "statistics":stats.snapshot(selected.values()),
                           "eligible":len({m["athlete_id"] for m in members
                                           if m["started_on"]<=moment["ended_on"] and
                                           (m["ended_on"] is None or m["ended_on"]>=moment["started_on"])})})
    return {"moments":collective,"indicator":indicator,"start":start,"end":end,
            "formula_note":formula_note or "","available_formula_notes":sorted(available_notes),"method_sensitive":method_sensitive,
            "current":{"rows":list(latest.values()),"statistics":stats.snapshot(latest.values()),
                       "eligible":len({m["athlete_id"] for m in members if active_on(m,end)})},
            "history":[{"date":day,"rows":rows,"statistics":stats.snapshot(rows)}
                       for day,rows in sorted(by_day.items())],
            "overview":stats.overview(series)}


def contextualize(data, athlete_id, collective=False):
    """Use the same cohort statistics as the collective dashboard."""
    history=data["moments"] if collective else data["history"]
    current=(history[-1] if history else None) if collective else data["current"]
    def point(snapshot):
        if not snapshot:
            return None
        row=next((r for r in snapshot["rows"] if r["athlete_id"]==athlete_id),None)
        if row is None:
            return None
        statistics=snapshot["statistics"]
        position=statistics["positions"].get(row["position"])
        individual=statistics["individual"][athlete_id]
        return {**row,"squad":statistics["squad"],"position_stats":position,
                "squad_percentile":individual["squad_percentile"],
                "position_percentile":individual["position_percentile"]}
    timeline=[{"date":h.get("date",h.get("started_on")),"name":h.get("name"),
               "comparison":point(h)} for h in history]
    return {"current":point(current),"history":timeline,
            "individual_history":data["overview"]["individual"].get(athlete_id,stats.describe([]))}


def anthropometric_summary(c,team_id,start,end,formula_note=None,collective=False):
    """Summarize each existing indicator independently; never impute missing values."""
    result={}
    for group,fields in assessments_v2.FIELDS.items():
        result[group]=[]
        for key,label,unit in fields:
            data=report(c,team_id,key,start,end,formula_note)
            if collective:
                moments_data=data["moments"]
                current=moments_data[-1] if moments_data else None
                previous=moments_data[-2] if len(moments_data)>1 else None
            else:
                current=data["current"]
                previous=None
            stat=current["statistics"]["squad"] if current else stats.describe([])
            prior=previous["statistics"]["squad"] if previous else stats.describe([])
            result[group].append({"indicator":key,"label":label,"unit":unit,
                                  "statistics":stat,"previous":prior,
                                  "eligible":current["eligible"] if current else 0,"formula_note":data["formula_note"],"method_sensitive":data["method_sensitive"]})
    return result


def save_emblem(c,team_id,encoded):
    if encoded == "":
        c.execute("DELETE FROM v2_report_emblems WHERE team_id=?",(team_id,))
        return
    if not isinstance(encoded,str) or len(encoded)>2800000:
        raise ValueError("invalid_emblem")
    try:
        raw=base64.b64decode(encoded,validate=True)
        with Image.open(io.BytesIO(raw)) as im:
            if im.format not in ("PNG","JPEG","WEBP") or im.width*im.height>4000000:
                raise ValueError("invalid_emblem")
            im=ImageOps.exif_transpose(im).convert("RGBA")
            im.thumbnail((512,512),Image.Resampling.LANCZOS)
            out=io.BytesIO()
            im.save(out,format="PNG")
        encoded=base64.b64encode(out.getvalue()).decode("ascii")
    except Exception as exc:
        raise ValueError("invalid_emblem") from exc
    c.execute("""INSERT INTO v2_report_emblems(team_id,image_base64) VALUES(?,?)
        ON CONFLICT(team_id) DO UPDATE SET image_base64=excluded.image_base64""",(team_id,encoded))


def team_details(c,team_id):
    row=c.execute("""SELECT t.id,t.club,t.name,e.image_base64 FROM v2_report_teams t
        LEFT JOIN v2_report_emblems e ON e.team_id=t.id WHERE t.id=?""",(team_id,)).fetchone()
    if not row:
        raise ValueError("unknown_team")
    return dict(row)


def edit_team(c,team_id,club,name,emblem=None):
    team_details(c,team_id)
    club,name=str(club or "").strip(),str(name or "").strip()
    if not club or not name or max(len(club),len(name))>120:
        raise ValueError("invalid_team")
    c.execute("UPDATE v2_report_teams SET club=?,name=? WHERE id=?",(club,name,team_id))
    if emblem is not None:
        save_emblem(c,team_id,emblem)


def set_client_services(c,athlete_id,followup,consultation):
    """Explicit opt-in classification; no implicit change to existing clients."""
    if type(followup) is not bool or type(consultation) is not bool:
        raise ValueError("invalid_client_services")
    if not c.execute("SELECT id FROM v2_athletes WHERE id=?",(athlete_id,)).fetchone():
        raise ValueError("unknown_athlete")
    c.execute("""INSERT INTO v2_report_client_services
        (athlete_id,individual_followup,individual_consultation) VALUES(?,?,?)
        ON CONFLICT(athlete_id) DO UPDATE SET
        individual_followup=excluded.individual_followup,
        individual_consultation=excluded.individual_consultation""",
        (athlete_id,int(followup),int(consultation)))


def client_services(c,athlete_id):
    row=c.execute("""SELECT individual_followup,individual_consultation
        FROM v2_report_client_services WHERE athlete_id=?""",(athlete_id,)).fetchone()
    return dict(row) if row else None


def exclusive_team_ids(c):
    """Legacy clients without explicit service settings retain existing visibility."""
    return {r["athlete_id"] for r in c.execute("""SELECT s.athlete_id
        FROM v2_report_client_services s
        WHERE s.individual_followup=0 AND s.individual_consultation=0
        AND EXISTS (SELECT 1 FROM v2_report_memberships m WHERE m.athlete_id=s.athlete_id)""").fetchall()}


def client_team_context(c,athlete_id):
    teams=[dict(r) for r in c.execute("""SELECT m.*,t.club,t.name
        FROM v2_report_memberships m JOIN v2_report_teams t ON t.id=m.team_id
        WHERE m.athlete_id=? ORDER BY m.started_on DESC""",(athlete_id,)).fetchall()]
    return {"services":client_services(c,athlete_id),"memberships":teams}


def create_team_player(c,team_id,payload):
    """Create an athlete, not an app account; no invented initial weight."""
    name=str(payload.get("name") or "").strip()
    sex=payload.get("sex")
    ethnicity=payload.get("ethnicity")
    pos=payload.get("position")
    birth=valid_date(payload.get("birth_date"))
    start=valid_date(payload.get("started_on"))
    if not 2<=len(name)<=120 or sex not in ("M","F") or ethnicity not in ("none","african") or pos not in POSITIONS or birth>=date.today().isoformat():
        raise ValueError("invalid_team_player")
    def number(key,lo,hi,required=False):
        value=payload.get(key)
        if value in (None,"") and not required:
            return None
        try:
            value=float(value)
        except (TypeError,ValueError):
            raise ValueError("invalid_"+key)
        if not math.isfinite(value) or not lo<=value<=hi:
            raise ValueError("invalid_"+key)
        return value
    height=number("height_m",0.8,2.5,True)*100
    arm=number("arm_distance",0.1,100)
    thigh=number("thigh_distance",0.1,150)
    ap=number("arm_point",0.1,100)
    tp=number("thigh_point",0.1,150)
    if (arm is not None and ap is not None and ap>arm) or (thigh is not None and tp is not None and tp>thigh):
        raise ValueError("invalid_anthropometric_point")
    photo=payload.get("photo")
    if photo:
        try:
            if not isinstance(photo,str) or len(photo)>2800000:
                raise ValueError()
            with Image.open(io.BytesIO(base64.b64decode(photo,validate=True))) as im:
                if im.format not in ("PNG","JPEG","WEBP") or im.width*im.height>16000000:
                    raise ValueError()
                im=ImageOps.exif_transpose(im).convert("RGB")
                im.thumbnail((512,512))
                buf=io.BytesIO()
                im.save(buf,format="JPEG",quality=85)
                photo=base64.b64encode(buf.getvalue()).decode("ascii")
        except Exception as exc:
            raise ValueError("invalid_photo") from exc
    aid=secrets.token_hex(16)
    c.execute("""INSERT INTO v2_athletes(id,name,created_at,sex,ethnicity,height_cm,field_position,arm_point,thigh_point)
        VALUES(?,?,?,?,?,?,?,?,?)""",(aid,name,int(time.time()),sex,ethnicity,height,pos,ap,tp))
    import microcycles_v2
    for kind in microcycles_v2.TYPES:
        c.execute("INSERT INTO v2_microcycle_rows(athlete_id,classification,configured) VALUES(?,?,0)",(aid,kind))
    c.execute("INSERT INTO v2_report_player_details VALUES(?,?,?,?,?)",(aid,birth,arm,thigh,photo or None))
    add_membership(c,team_id,aid,start,pos)
    set_client_services(c,aid,False,False)
    return aid


def moment_roster(c,team_id,moment_id):
    moment=c.execute("SELECT * FROM v2_report_moments WHERE team_id=? AND id=?",(team_id,moment_id)).fetchone()
    if not moment:
        raise LookupError("moment_not_found")
    start,end=moment["started_on"],moment["ended_on"]
    members={}
    for member in memberships(c,team_id):
        if member["started_on"]<=end and (member["ended_on"] is None or member["ended_on"]>=start):
            aid=member["athlete_id"]
            if aid not in members or member["started_on"]>members[aid]["started_on"]:
                members[aid]=member
    result=[]
    for aid,member in sorted(members.items(),key=lambda item:item[1]["name"].casefold()):
        lo=max(start,member["started_on"])
        hi=min(end,member["ended_on"] or end)
        records=c.execute("""SELECT id,assessed_on,status FROM body_assessments
            WHERE athlete_id=? AND assessed_on>=? AND assessed_on<=?
            ORDER BY assessed_on DESC,created_at DESC""",(aid,lo,hi)).fetchall()
        records=[dict(r) for r in records]
        published=[r for r in records if r["status"]=="published"]
        result.append({"athlete_id":aid,"name":member["name"],"position":member["position"],
                       "start":lo,"end":hi,"assessments":records,
                       "status":"published" if published else ("draft" if records else "pending")})
    return {"moment":dict(moment),"players":result}
