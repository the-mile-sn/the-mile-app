"""Synthetic-only fixture for the isolated Render validation service."""
import os
import json
from datetime import date, timedelta


def seed(c):
    if os.environ.get("TM_TEAM_REPORTS_DEMO") != "1":
        return
    if os.environ.get("DATABASE_URL") or os.environ.get("MILE_BASE_URL") != "https://the-mile-team-reports-validation.onrender.com":
        raise RuntimeError("Demo fixtures require the isolated validation service")
    import team_reports_v2 as teams
    import microcycles_v2 as micro
    import assessments_v2 as assessments
    from app import password_hash
    password=os.environ.get("TM_TEAM_REPORTS_DEMO_PASSWORD","")
    if len(password)<16:
        raise RuntimeError("Demo password missing")
    c.execute("""INSERT INTO users(id,name,email,role,password,active)
        VALUES(?,?,?,?,?,1) ON CONFLICT(email) DO UPDATE SET password=excluded.password""",
        ("team-report-demo-admin","Administrador demonstração","demo-reports@example.invalid","admin",password_hash(password)))
    c.commit()
    existing = c.execute("SELECT id FROM v2_report_teams WHERE club=? AND name=?",("Clube fictício","Plantel demonstração")).fetchone()
    if existing:
        return
    tid=teams.create_team(c,"Clube fictício","Plantel demonstração")
    days=["2026-07-15","2026-09-15","2026-11-24"]
    for j,day in enumerate(days):
        teams.create_moment(c,tid,"Avaliação "+str(j+1),day,(date.fromisoformat(day)+timedelta(days=2)).isoformat())
    for cohort,limits in [("GR",[35,50,65]),("FIELD",[30,45,60])]:
        teams.save_reference(c,tid,"sum_8",cohort,"2026-07-01",limits)
    for i,pos in enumerate(["GR"]*3+["DC"]*5+["DL"]*4+["MED"]*6+["AV"]*5):
        aid=micro.create_athlete(c,"Demo · "+pos+" "+str(i+1).zfill(2))["id"]
        teams.add_membership(c,tid,aid,"2026-07-01",pos)
        for j,day in enumerate(days):
            if (i+j*3)%17==0:
                continue
            measured=(date.fromisoformat(day)+timedelta(days=i%3)).isoformat()
            total=round(33+(i*7%30)+[0,5,-3][j]+((i+j)%5-2)*.6,1)
            values={"sum_8":total,"weight":round(68+i*.85+j*.2,1),"body_fat":round(8+total/12,1),"bmi":round(21+i*.13,1)}
            weights=[.12,.11,.07,.13,.12,.16,.18,.11]
            for (key,_,_),weight in zip(assessments.SKINFOLDS,weights):
                values[key]=round(total*weight,1)
            for k,(key,_,_) in enumerate(assessments.PERIMETERS):
                values[key]=round([31,96,77,79,55,55,37,37][k]+i*.15+j*.1,1)
            assessments.save(c,aid,{"assessed_on":measured,"measurements":values,"publish":True},"demo")
    c.commit()
