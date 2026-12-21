"""Equipas: grupos de clientes (plantel com datas de entrada e saída) e avaliações coletivas.

Uma avaliação coletiva é só um intervalo de dias. As avaliações de cada jogador são as
avaliações normais da tabela comum (``body_assessments``) e os resultados vêm sempre dos
mesmos cálculos da ficha individual (``body_assessments_v2`` / ``body_comp_v2``).
Nada aqui lê a tabela antiga (``v2_body_assessments``) nem guarda resultados próprios.
Posição, data de nascimento, altura, pontos do braço/coxa e pontos de corte vêm da ficha.
"""
from datetime import date
import secrets
import time
import math
import base64
import io
from PIL import Image, ImageOps
from decimal import Decimal, ROUND_HALF_UP

import team_statistics_v2 as stats

# Grupos dos gráficos coletivos. A posição de cada jogador é a da ficha (lista fina);
# aqui só se agrupa.
POSITIONS = ("GR", "DC", "DL", "MED", "AV")
FIELD_POSITIONS = POSITIONS  # Guarda-redes, Defesa central, Defesa lateral, Médio, Avançado
# Códigos antigos (lista fina) → posição atual; usados na migração e para ler dados antigos.
LEGACY_POSITIONS = {"DD": "DL", "DE": "DL", "MDC": "MED", "MC": "MED", "MOC": "MED", "ED": "AV", "EE": "AV", "PL": "AV"}
GROUP = {"GR": "GR", "DC": "DC", "DD": "DL", "DE": "DL", "DL": "DL", "MDC": "MED", "MC": "MED",
         "MOC": "MED", "MED": "MED", "ED": "AV", "EE": "AV", "PL": "AV", "AV": "AV"}
# Os 4 indicadores principais da ficha individual (mesmos nomes e cálculos).
METRICS = ("sum_8", "body_fat", "weight", "smi")
# As 8 pregas (média do plantel em cada avaliação coletiva, para o boneco do relatório).
SKINFOLDS = ("subscapular", "triceps", "biceps", "suprailiac", "supraspinal", "abdominal", "thigh", "calf")


def group_of(position):
    return GROUP.get(str(position or "").strip().upper()) if position else None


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

    # 03/12: as posições passam a ser só GR, DC, DL, MED e AV (converte as antigas).
    for old,new in LEGACY_POSITIONS.items():
        c.execute("UPDATE v2_athletes SET field_position=? WHERE field_position=?",(new,old))
        c.execute("UPDATE v2_report_memberships SET position=? WHERE position=?",(new,old))
    c.execute("UPDATE v2_athletes SET field_position=NULL WHERE field_position='Outro'")
    c.execute("UPDATE v2_report_memberships SET position=NULL WHERE position='Outro'")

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
    """Lista de equipas: plantel atual e última avaliação coletiva."""
    today=date.today().isoformat()
    teams=[dict(r) for r in c.execute(
        "SELECT t.id,t.club,t.name,CASE WHEN e.team_id IS NULL THEN 0 ELSE 1 END AS has_emblem FROM v2_report_teams t LEFT JOIN v2_report_emblems e ON e.team_id=t.id ORDER BY t.club,t.name").fetchall()]
    for t in teams:
        t["squad"]=c.execute("""SELECT COUNT(DISTINCT athlete_id) AS n FROM v2_report_memberships
            WHERE team_id=? AND started_on<=? AND (ended_on IS NULL OR ended_on>=?)""",(t["id"],today,today)).fetchone()["n"]
        last=c.execute("""SELECT name,started_on,ended_on FROM v2_report_moments WHERE team_id=?
            ORDER BY started_on DESC LIMIT 1""",(t["id"],)).fetchone()
        t["last_moment"]=dict(last) if last else None
    return teams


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
    if position is not None and position not in FIELD_POSITIONS and position not in POSITIONS:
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
    # A posição vive na ficha: só se preenche quando a ficha ainda não tem nenhuma.
    if position in FIELD_POSITIONS:
        c.execute("""UPDATE v2_athletes SET field_position=? WHERE id=?
            AND (field_position IS NULL OR field_position='')""",(position,athlete_id))


def memberships(c,team_id):
    """Plantel com os dados da ficha (posição, altura, pontos) e o tipo de conta.
    Peso e altura: os da avaliação publicada mais recente (altura: senão, a da ficha)."""
    rows=_memberships(c,team_id)
    import json as _json
    for m in rows:
        last=c.execute("""SELECT measures_json FROM body_assessments WHERE athlete_id=? AND status='published'
            ORDER BY assessed_on DESC,created_at DESC LIMIT 1""",(m["athlete_id"],)).fetchone()
        meas=_json.loads(last["measures_json"] or "{}") if last else {}
        num=lambda v: float(v) if v not in (None,"") else None
        m["last_weight_kg"]=num(meas.get("weight_kg"))
        m["last_height_cm"]=num(meas.get("height_cm")) or m.get("height_cm")
    return rows


def _memberships(c,team_id):
    return [dict(r) for r in c.execute("""SELECT m.*,a.name,a.height_cm,a.ethnicity,a.sex,a.arm_point,a.thigh_point,
        a.field_position,COALESCE(u.birth_date,d.birth_date) AS birth_date,d.arm_distance,d.thigh_distance,
        CASE WHEN d.photo_base64 IS NOT NULL THEN 1 ELSE 0 END AS has_team_photo,
        u.id AS user_id,CASE WHEN u.photo IS NOT NULL THEN 1 ELSE 0 END AS has_photo,
        CASE WHEN s.athlete_id IS NOT NULL AND s.individual_followup=0 AND s.individual_consultation=0
             THEN 1 ELSE 0 END AS team_only,
        a.service_mode,
        (SELECT MAX(b.assessed_on) FROM body_assessments b WHERE b.athlete_id=a.id AND b.status='published') AS last_assessed
        FROM v2_report_memberships m JOIN v2_athletes a ON a.id=m.athlete_id
        LEFT JOIN v2_report_player_details d ON d.athlete_id=a.id
        LEFT JOIN v2_player_links l ON l.athlete_id=a.id
        LEFT JOIN users u ON u.id=l.user_id AND u.role='player'
        LEFT JOIN v2_report_client_services s ON s.athlete_id=a.id
        WHERE m.team_id=? ORDER BY a.name,m.started_on""",(team_id,)).fetchall()]


def update_team_player(c,team_id,athlete_id,payload):
    """Perfil do jogador a partir das Equipas: nome, sexo, nascimento, posição, etnia, altura
    e distâncias do braço e da coxa (na ficha fica o ponto, metade da distância)."""
    if not c.execute("SELECT 1 FROM v2_report_memberships WHERE team_id=? AND athlete_id=?",(team_id,athlete_id)).fetchone():
        raise LookupError("membership_not_found")
    row=c.execute("SELECT * FROM v2_athletes WHERE id=?",(athlete_id,)).fetchone()
    name=str(payload.get("name") or "").strip()
    sex=payload.get("sex")
    ethnicity=payload.get("ethnicity") or "none"
    pos=payload.get("position") or None
    birth=valid_date(payload.get("birth_date"))
    if not 2<=len(name)<=120 or sex not in ("M","F") or ethnicity not in ("none","african","asian") \
            or (pos is not None and pos not in FIELD_POSITIONS) or birth>=date.today().isoformat():
        raise ValueError("invalid_team_player")
    def number(key,lo,hi):
        value=payload.get(key)
        if value in (None,""):
            return None
        try:
            value=float(str(value).replace(",","."))
        except (TypeError,ValueError):
            raise ValueError("invalid_"+key)
        if not math.isfinite(value) or not lo<=value<=hi:
            raise ValueError("invalid_"+key)
        return value
    height=number("height_cm",80,250)
    arm=number("arm_distance",2,100)
    thigh=number("thigh_distance",2,150)
    half=lambda d: float((Decimal(str(d))/2).quantize(Decimal("0.1"),rounding=ROUND_HALF_UP))
    c.execute("""UPDATE v2_athletes SET name=?,sex=?,ethnicity=?,field_position=?,height_cm=?,arm_point=?,thigh_point=?
        WHERE id=?""",(name,sex,ethnicity,pos,height if height is not None else row["height_cm"],
        half(arm) if arm is not None else None,half(thigh) if thigh is not None else None,athlete_id))
    import body_assessments_v2 as ba
    if "consult_clients" in ba._tables(c):
        c.execute("UPDATE consult_clients SET ethnicity=? WHERE athlete_id=?",(ethnicity,athlete_id))
    # A posição do plantel acompanha a da ficha (a ficha é a fonte).
    c.execute("UPDATE v2_report_memberships SET position=? WHERE team_id=? AND athlete_id=? AND ended_on IS NULL",(pos,team_id,athlete_id))
    linked=c.execute("""SELECT u.id FROM v2_player_links l JOIN users u ON u.id=l.user_id AND u.role='player'
        WHERE l.athlete_id=?""",(athlete_id,)).fetchone()
    if linked:
        c.execute("UPDATE users SET name=?,sex=?,birth_date=? WHERE id=?",(name,sex,birth,linked["id"]))
    if c.execute("SELECT 1 FROM v2_report_player_details WHERE athlete_id=?",(athlete_id,)).fetchone():
        c.execute("UPDATE v2_report_player_details SET birth_date=?,arm_distance=?,thigh_distance=? WHERE athlete_id=?",
                  (birth,arm,thigh,athlete_id))
    else:
        c.execute("INSERT INTO v2_report_player_details(athlete_id,birth_date,arm_distance,thigh_distance) VALUES(?,?,?,?)",
                  (athlete_id,birth,arm,thigh))


def end_membership(c,team_id,athlete_id,started_on,ended_on):
    """Saída do plantel: o histórico (e as avaliações) mantém-se."""
    valid_date(ended_on)
    row=c.execute("""SELECT started_on FROM v2_report_memberships WHERE team_id=? AND athlete_id=?
        AND started_on=?""",(team_id,athlete_id,started_on)).fetchone()
    if not row:
        raise LookupError("membership_not_found")
    if ended_on<row["started_on"]:
        raise ValueError("invalid_membership_dates")
    c.execute("""UPDATE v2_report_memberships SET ended_on=? WHERE team_id=? AND athlete_id=?
        AND started_on=?""",(ended_on,team_id,athlete_id,started_on))


def active_on(m, day):
    return m["started_on"] <= day and (m["ended_on"] is None or day <= m["ended_on"])


def save_emblem(c,team_id,encoded):
    if encoded == "":
        c.execute("DELETE FROM v2_report_emblems WHERE team_id=?",(team_id,))
        return
    if not isinstance(encoded,str) or len(encoded)>2800000:
        raise ValueError("invalid_emblem")
    try:
        raw=base64.b64decode(encoded,validate=True)
        with Image.open(io.BytesIO(raw)) as im:
            if im.format not in ("PNG","JPEG","WEBP") or im.width*im.height>40000000:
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
    """Cria o perfil de um jogador da equipa (sem conta da app nem peso inventado).

    Mede-se a distância do braço (acrómio–olecrânio) e a da coxa; na ficha fica o ponto
    médio (metade), que é a referência fixa dos locais de medição em todas as avaliações.
    """
    name=str(payload.get("name") or "").strip()
    sex=payload.get("sex")
    ethnicity=payload.get("ethnicity")
    pos=payload.get("position") or None  # pode ficar por preencher (escolhe-se depois na ficha)
    birth=valid_date(payload.get("birth_date"))
    start=valid_date(payload.get("started_on"))
    if not 2<=len(name)<=120 or sex not in ("M","F") or ethnicity not in ("none","african","asian") \
            or (pos is not None and pos not in FIELD_POSITIONS) or birth>=date.today().isoformat():
        raise ValueError("invalid_team_player")
    def number(key,lo,hi,required=False):
        value=payload.get(key)
        if value in (None,"") and not required:
            return None
        try:
            value=float(str(value).replace(",","."))
        except (TypeError,ValueError):
            raise ValueError("invalid_"+key)
        if not math.isfinite(value) or not lo<=value<=hi:
            raise ValueError("invalid_"+key)
        return value
    height=number("height_cm",80,250,True)
    arm=number("arm_distance",2,100)
    thigh=number("thigh_distance",2,150)
    # Metade da distância, arredondada a 0,1 cm (metades para cima, como na folha: 36,3 → 18,2).
    half=lambda d: float((Decimal(str(d))/2).quantize(Decimal("0.1"),rounding=ROUND_HALF_UP))
    arm_point=half(arm) if arm is not None else None
    thigh_point=half(thigh) if thigh is not None else None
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
        VALUES(?,?,?,?,?,?,?,?,?)""",(aid,name,int(time.time()),sex,ethnicity,height,pos,arm_point,thigh_point))
    import microcycles_v2
    for kind in microcycles_v2.TYPES:
        c.execute("INSERT INTO v2_microcycle_rows(athlete_id,classification,configured) VALUES(?,?,0)",(aid,kind))
    # Data de nascimento e fotografia de quem não tem conta da app (lidas pela ficha).
    c.execute("""INSERT INTO v2_report_player_details(athlete_id,birth_date,arm_distance,thigh_distance,photo_base64)
        VALUES(?,?,?,?,?)""",(aid,birth,arm,thigh,photo or None))
    add_membership(c,team_id,aid,start,pos)
    set_client_services(c,aid,False,False)
    return aid


def update_moment(c,team_id,moment_id,name,start,end):
    valid_date(start);valid_date(end)
    name=str(name or "").strip()
    if not name or len(name)>120 or start>end:
        raise ValueError("invalid_moment")
    if not c.execute("SELECT 1 FROM v2_report_moments WHERE team_id=? AND id=?",(team_id,moment_id)).fetchone():
        raise LookupError("moment_not_found")
    if c.execute("""SELECT 1 FROM v2_report_moments WHERE team_id=? AND id<>?
        AND started_on<=? AND ended_on>=?""",(team_id,moment_id,end,start)).fetchone():
        raise ValueError("overlapping_moment")
    c.execute("UPDATE v2_report_moments SET name=?,started_on=?,ended_on=? WHERE team_id=? AND id=?",
              (name,start,end,team_id,moment_id))


def delete_moment(c,team_id,moment_id):
    """Apaga só o intervalo; as avaliações dos jogadores ficam nas fichas."""
    c.execute("DELETE FROM v2_report_moments WHERE team_id=? AND id=?",(team_id,moment_id))


def _values(record):
    r=record["results"] or {}
    return {"sum_8":r.get("sum8"),"body_fat":r.get("fat_pct"),
            "weight":record["measures"].get("weight_kg"),"smi":r.get("smi")}


# ---------- pontos de corte da equipa (soma de 8 pregas), por posição ----------
# Ficam em v2_report_references (indicador "sum_8", um grupo por posição, com data de entrada
# em vigor): low = verde escuro até, middle = amarelo a partir de, high = vermelho a partir de.
# "FIELD" (versão anterior) vale para as posições de campo sem valor próprio.

def cutoffs_history(c,team_id):
    return [{"position":r["cohort"],"effective_on":r["effective_on"],
             "dark_max":r["low"],"yellow_min":r["middle"],"red_min":r["high"]}
            for r in c.execute("""SELECT cohort,effective_on,low,middle,high FROM v2_report_references
                WHERE team_id=? AND indicator='sum_8' ORDER BY effective_on,cohort""",(team_id,)).fetchall()]


def team_cutoffs_on(history,group,day):
    """Pontos de corte da equipa para um grupo de posição numa data (ou None)."""
    if not group:
        return None
    rows=[h for h in history if h["position"]==group and h["effective_on"]<=day]
    if not rows and group!="GR":
        rows=[h for h in history if h["position"]=="FIELD" and h["effective_on"]<=day]
    if not rows:
        return None
    r=max(rows,key=lambda h:h["effective_on"])
    return {"dark_max":r["dark_max"],"yellow_min":r["yellow_min"],"red_min":r["red_min"]}


def save_cutoffs(c,team_id,effective_on,positions):
    """Guarda os pontos de corte por posição a partir de uma data (o histórico mantém-se)."""
    import body_comp_v2 as body
    team_details(c,team_id)
    valid_date(effective_on)
    if not isinstance(positions,dict) or not positions or not set(positions)<=set(POSITIONS):
        raise ValueError("invalid_cutoffs")
    clean={g:body.clean_cutoffs(v) for g,v in positions.items()}
    for g,v in clean.items():
        c.execute("""INSERT INTO v2_report_references(team_id,indicator,cohort,effective_on,low,middle,high)
            VALUES(?,?,?,?,?,?,?) ON CONFLICT(team_id,indicator,cohort,effective_on) DO UPDATE SET
            low=excluded.low,middle=excluded.middle,high=excluded.high""",
            (team_id,"sum_8",g,effective_on,v["dark_max"],v["yellow_min"],v["red_min"]))


def cutoffs_view(c,team_id,day=None):
    import body_comp_v2 as body
    day=day or date.today().isoformat()
    history=cutoffs_history(c,team_id)
    current={g:team_cutoffs_on(history,g,day) for g in POSITIONS}
    return {"current":current,"history":history,
            "suggested":{g:body.skinfold_suggestion("M","GR" if g=="GR" else "") for g in POSITIONS}}


def category(value,cutoffs):
    """Mesma regra da ficha (pontos de corte da pessoa): 0 verde escuro … 3 vermelho."""
    if value is None or not cutoffs:
        return None
    if value>=cutoffs["red_min"]:
        return 3
    if value>=cutoffs["yellow_min"]:
        return 2
    if value>cutoffs["dark_max"]:
        return 1
    return 0


def _summary(values):
    s=stats.describe(values)
    p=s["percentiles"]
    return {"n":s["n"],"mean":s["mean"],"median":s["median"],"p25":p["25"],"p75":p["75"],
            "min":s["min"],"max":s["max"]}


def overview(c,team_id,moment_id=None,compare_id=None):
    """Tudo o que a Visão geral, as Avaliações e os relatórios precisam, numa só leitura.

    Em cada avaliação coletiva conta, por jogador, a avaliação publicada mais recente dentro
    do intervalo (e dentro do período em que estava no plantel). Rascunhos só contam para o estado.
    """
    import body_assessments_v2 as ba
    team=team_details(c,team_id)
    team["has_emblem"]=bool(team.pop("image_base64",None))
    moms=moments(c,team_id)
    members=memberships(c,team_id)
    history=cutoffs_history(c,team_id)
    def cut(person,record):
        """Pontos de corte da equipa para a posição; sem eles, os da ficha da pessoa."""
        g=group_of(person["profile"]["field_position"] or person["member"]["position"])
        return team_cutoffs_on(history,g,record["assessed_on"]) or person["profile"]["cutoffs"]
    latest={}
    for m in members:
        if m["athlete_id"] not in latest or m["started_on"]>latest[m["athlete_id"]]["started_on"]:
            latest[m["athlete_id"]]=m
    people={}
    for aid,m in latest.items():
        try:
            prof,items=ba.history(c,{"athlete_id":aid,"consult_client_id":None})
        except LookupError:
            continue
        people[aid]={"member":m,"profile":prof,"items":items,
                     "spans":[x for x in members if x["athlete_id"]==aid]}
    def eligible(person,mom):
        return any(s["started_on"]<=mom["ended_on"] and (s["ended_on"] is None or s["ended_on"]>=mom["started_on"])
                   for s in person["spans"])
    def pick(person,mom,status=None):
        inside=[a for a in person["items"] if mom["started_on"]<=a["assessed_on"]<=mom["ended_on"]
                and any(active_on(s,a["assessed_on"]) for s in person["spans"])
                and (status is None or a["status"]==status)]
        return inside[-1] if inside else None
    def snapshot(mom):
        rows=[]
        for aid,person in people.items():
            if not eligible(person,mom):
                continue
            pub=pick(person,mom,"published")
            rows.append((aid,person,pub,pick(person,mom)))
        done=[(aid,p,a) for aid,p,a,_ in rows if a]
        metrics={k:_summary([_values(a)[k] for _,_,a in done]) for k in METRICS}
        groups={g:{k:_summary([_values(a)[k] for _,p,a in done if group_of(p["profile"]["field_position"] or p["member"]["position"])==g])
                   for k in METRICS} for g in POSITIONS}
        def fold_mean(k):
            vals=[float(a["measures"][k]) for _,_,a in done if (a["measures"] or {}).get(k) not in (None,"")]
            return round(sum(vals)/len(vals),2) if vals else None
        skinfolds={k:fold_mean(k) for k in SKINFOLDS}
        cats=[0,0,0,0]
        for _,p,a in done:
            k=category(_values(a)["sum_8"],cut(p,a))
            if k is not None:
                cats[k]+=1
        return rows,{"id":mom["id"],"name":mom["name"],"started_on":mom["started_on"],"ended_on":mom["ended_on"],
                     "eligible":len(rows),"assessed":len(done),
                     "drafts":sum(1 for _,_,a,anyrec in rows if not a and anyrec),
                     "metrics":metrics,"groups":groups,"categories":cats,"skinfolds":skinfolds}
    # Soma de 8 pregas de cada jogador em cada avaliação coletiva (tabela de evolução do relatório).
    timeline={}
    evolution=[]
    for m in moms:
        rows,summary=snapshot(m)
        evolution.append(summary)
        for aid,person,pub,_ in rows:
            prof=person["profile"]
            entry=timeline.setdefault(aid,{"athlete_id":aid,"name":prof["name"],
                "group":group_of(prof["field_position"] or person["member"]["position"]),
                "active":active_on(person["member"],date.today().isoformat()),"values":{}})
            if pub:
                v=_values(pub)["sum_8"]
                entry["values"][m["id"]]={"sum_8":v,"category":category(v,cut(person,pub))}
    sum8_history=sorted((t for t in timeline.values() if t["values"]),
        key=lambda t:(POSITIONS.index(t["group"]) if t["group"] in POSITIONS else 99,t["name"].casefold()))
    # Por omissão: a avaliação coletiva mais recente que já tem avaliações publicadas.
    with_data=[m for m,e in zip(moms,evolution) if e["assessed"]]
    fallback=with_data[-1] if with_data else (moms[-1] if moms else None)
    current=next((m for m in moms if m["id"]==moment_id),fallback)
    compare=None
    if current:
        before=[m for m in moms if m["started_on"]<current["started_on"]]
        compare=next((m for m in moms if m["id"]==compare_id and m["id"]!=current["id"]),before[-1] if before else None)
    players=[]
    if current:
        rows,_=snapshot(current)
        for aid,person,pub,anyrec in rows:
            prof=person["profile"]
            prev=pick(person,compare,"published") if compare else None
            values=_values(pub) if pub else None
            prev_values=_values(prev) if prev else None
            players.append({"athlete_id":aid,"name":prof["name"],"position":prof["field_position"] or person["member"]["position"] or "",
                "group":group_of(prof["field_position"] or person["member"]["position"]),
                "status":"published" if pub else ("draft" if anyrec else "pending"),
                "record_id":(pub or anyrec or {}).get("id"),"assessed_on":(pub or anyrec or {}).get("assessed_on"),
                # Hora em que a avaliação foi guardada pela primeira vez (segundos desde 1970, UTC).
                "saved_at":(pub or anyrec or {}).get("created_at"),
                "values":values,"previous":prev_values,"cutoffs":cut(person,pub) if pub else None,
                "cutoffs_from":("team" if pub and team_cutoffs_on(history,group_of(prof["field_position"] or person["member"]["position"]),pub["assessed_on"]) else "person") if pub else None,
                "category":category(values["sum_8"],cut(person,pub)) if values else None,
                "previous_category":category(prev_values["sum_8"],cut(person,prev)) if prev_values else None,
                "window":[max(current["started_on"],person["member"]["started_on"]),
                          min(current["ended_on"],person["member"]["ended_on"] or current["ended_on"])]})
        players.sort(key=lambda p:p["name"].casefold())
    pick_id=lambda m:m["id"] if m else None
    return {"team":team,"moments":moms,"current":pick_id(current),"compare":pick_id(compare),
            "evolution":evolution,"players":players,"sum8_history":sum8_history,"cutoffs":cutoffs_view(c,team_id),
            "squad":len([m for m in latest.values() if active_on(m,date.today().isoformat())])}


def agenda(c,team_id,day,days=14):
    """Agenda da equipa (Visão geral, 21/12/2026): do dia escolhido até `days` dias depois.

    Junta, só para os jogadores do plantel em cada dia: jogos e viagens/eventos (os mesmos
    do Início), aniversários (data de nascimento do perfil), avaliações coletivas
    (antropometria) e testes de hidratação. Só leitura.
    """
    from datetime import timedelta
    start=date.fromisoformat(valid_date(day))
    end=start+timedelta(days=max(1,min(int(days),62))-1)
    s,e=start.isoformat(),end.isoformat()
    mem=[m for m in _memberships(c,team_id) if m["started_on"]<=e and (m["ended_on"] is None or m["ended_on"]>=s)]
    def active(aid,d):
        return any(m["athlete_id"]==aid and m["started_on"]<=d and (m["ended_on"] is None or m["ended_on"]>=d) for m in mem)
    ids=sorted({m["athlete_id"] for m in mem})
    items=[]
    if ids:
        marks=",".join("?"*len(ids))
        games={}
        for r in c.execute(f"""SELECT m.athlete_id,a.name,m.match_date,m.match_time,m.opponent,m.venue FROM v2_match_events m
            JOIN v2_athletes a ON a.id=m.athlete_id WHERE m.match_date BETWEEN ? AND ? AND m.athlete_id IN ({marks})""",(s,e,*ids)).fetchall():
            if not active(r["athlete_id"],r["match_date"]): continue
            g=games.setdefault((r["match_date"],r["match_time"] or ""),{"names":[],"opponent":"","venue":""})
            g["names"].append(r["name"])
            if r["opponent"] and not g["opponent"]: g["opponent"]=r["opponent"]
            if r["venue"] and not g["venue"]: g["venue"]=r["venue"]
        for (d,t),g in games.items():
            names=g["names"]
            place=" (casa)" if g["venue"]=="home" else " (fora)" if g["venue"]=="away" else ""
            items.append({"date":d,"time":t,"kind":"game","title":"Jogo"+(" · "+g["opponent"]+place if g["opponent"] else place),
                          "detail":str(len(names))+(" jogador" if len(names)==1 else " jogadores"),"people":sorted(names),
                          "ref":{"kind":"game","date":d,"time":t}})
        trainings={}
        for r in c.execute(f"""SELECT e.athlete_id,a.name,e.event_date,e.kind,e.title,e.session FROM v2_calendar_events e
            JOIN v2_athletes a ON a.id=e.athlete_id WHERE e.event_date BETWEEN ? AND ? AND e.kind='training'
            AND e.athlete_id IN ({marks})""",(s,e,*ids)).fetchall():
            if not active(r["athlete_id"],r["event_date"]): continue
            trainings.setdefault((r["event_date"],r["session"],r["title"]),[]).append(r["name"])
        for (d,sess,title),names in trainings.items():
            items.append({"date":d,"time":"","moment":"Manhã" if sess=="morning" else "Tarde","kind":"training","title":title or "Treino",
                          "detail":str(len(names))+(" jogador" if len(names)==1 else " jogadores"),"people":sorted(names),
                          "ref":{"kind":"training","date":d,"session":sess,"title":title}})
        for r in c.execute(f"""SELECT e.athlete_id,a.name,e.event_date,e.kind,e.title,e.session FROM v2_calendar_events e
            JOIN v2_athletes a ON a.id=e.athlete_id WHERE e.event_date BETWEEN ? AND ? AND e.kind IN ('travel','other')
            AND e.athlete_id IN ({marks})""",(s,e,*ids)).fetchall():
            if not active(r["athlete_id"],r["event_date"]): continue
            items.append({"date":r["event_date"],"time":"","moment":"Manhã" if r["session"]=="morning" else "Tarde" if r["session"]=="afternoon" else "",
                          "kind":"travel" if r["kind"]=="travel" else "event","title":r["title"] or ("Viagem" if r["kind"]=="travel" else "Evento"),"detail":r["name"]})
    d=start
    while d<=end:
        iso=d.isoformat()
        for m in mem:
            b=str(m.get("birth_date") or "")
            if len(b)>=10 and b[5:10]==iso[5:10] and active(m["athlete_id"],iso):
                age=d.year-int(b[:4]) if b[:4].isdigit() else None
                items.append({"date":iso,"time":"","moment":"Dia todo","kind":"birthday","title":"Aniversário"+(" · "+str(age)+" anos" if age else ""),"detail":m["name"]})
        d+=timedelta(days=1)
    for r in c.execute("""SELECT id,name,started_on,ended_on FROM v2_report_moments WHERE team_id=? AND started_on<=? AND ended_on>=?""",(team_id,e,s)).fetchall():
        d=max(start,date.fromisoformat(r["started_on"]))
        while d<=min(end,date.fromisoformat(r["ended_on"])):
            items.append({"date":d.isoformat(),"time":"","moment":"Dia todo","kind":"assessment","title":"Avaliação antropométrica","detail":r["name"],"ref":r["id"]})
            d+=timedelta(days=1)
    try:
        for r in c.execute("""SELECT id,tested_on,moment FROM v2_hydration_tests WHERE team_id=? AND tested_on BETWEEN ? AND ?""",(team_id,s,e)).fetchall():
            items.append({"date":r["tested_on"],"time":"","moment":r["moment"],"kind":"hydration","title":"Teste de hidratação","detail":r["moment"],"ref":r["id"]})
    except Exception:
        pass
    order={"game":0,"training":1,"travel":2,"event":3,"assessment":4,"hydration":5,"birthday":6}
    items.sort(key=lambda x:(x["date"],x.get("time") or "99:99",order.get(x["kind"],9),x["title"]))
    return {"from":s,"to":e,"items":items}


# ---------- jogos e treinos da equipa (21/12/2026) ----------
# Criados a partir da Visão geral da equipa (botão +), para todos os jogadores do plantel nesse
# dia. Ficam no calendário de cada jogador (os mesmos jogos e treinos do Início e do microciclo)
# e são estes jogos que os planos de estágio (Menus e refeições) vão buscar.
def _squad_on(c,team_id,day):
    if not c.execute("SELECT 1 FROM v2_report_teams WHERE id=?",(team_id,)).fetchone():
        raise LookupError("unknown_team")
    return [m for m in _memberships(c,team_id) if active_on(m,day)]


def add_team_entry(c,team_id,payload,actor):
    import microcycles_v2, events_v2
    kind=payload.get("kind")
    day=valid_date(payload.get("date"))
    squad=_squad_on(c,team_id,day)
    if not squad:
        raise ValueError("empty_squad_on_date")
    done,skipped=0,[]
    if kind=="game":
        hour=microcycles_v2.valid_match_time(payload.get("time") or None)
        rival=microcycles_v2.valid_opponent(payload.get("opponent"))
        place=microcycles_v2.valid_venue(payload.get("venue") or None)
        for m in squad:
            aid=m["athlete_id"]
            if c.execute("SELECT 1 FROM v2_match_events WHERE athlete_id=? AND match_date=?",(aid,day)).fetchone() or \
               c.execute("SELECT 1 FROM v2_calendar_events WHERE athlete_id=? AND event_date=? AND kind='off'",(aid,day)).fetchone():
                skipped.append(m["name"]); continue
            microcycles_v2.add_match(c,aid,day,hour,rival,place)
            done+=1
    elif kind=="training":
        session=payload.get("session")
        title=str(payload.get("title") or "Treino").strip() or "Treino"
        events_v2.validate_event(day,"training",session,title)
        for m in squad:
            aid=m["athlete_id"]
            if c.execute("SELECT 1 FROM v2_calendar_events WHERE athlete_id=? AND event_date=? AND session=? AND kind='training'",(aid,day,session)).fetchone():
                skipped.append(m["name"]); continue
            events_v2.create_event(c,aid,{"event_date":day,"kind":"training","session":session,"title":title},actor)
            done+=1
    else:
        raise ValueError("invalid_team_entry")
    return {"created":done,"skipped":sorted(set(skipped))}


def delete_team_entry(c,team_id,payload):
    kind=payload.get("kind")
    day=valid_date(payload.get("date"))
    ids=[m["athlete_id"] for m in _squad_on(c,team_id,day)]
    if not ids:
        return 0
    marks=",".join("?"*len(ids))
    if kind=="game":
        t=payload.get("time") or ""
        rows=c.execute(f"SELECT id FROM v2_match_events WHERE match_date=? AND COALESCE(match_time,'')=? AND athlete_id IN ({marks})",(day,t,*ids)).fetchall()
        for r in rows:
            c.execute("DELETE FROM v2_match_events WHERE id=?",(r["id"],))
        return len(rows)
    if kind=="training":
        rows=c.execute(f"SELECT id FROM v2_calendar_events WHERE event_date=? AND kind='training' AND session=? AND title=? AND athlete_id IN ({marks})",
                       (day,payload.get("session"),payload.get("title") or "",*ids)).fetchall()
        for r in rows:
            c.execute("DELETE FROM v2_calendar_events WHERE id=?",(r["id"],))
        return len(rows)
    raise ValueError("invalid_team_entry")
