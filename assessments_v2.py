"""Tabela antiga de avaliações (formato lido pela app dos jogadores).

Transição: só é escrita a partir da tabela comum ``body_assessments`` (ver
body_assessments_v2.py), com os valores já calculados. Elimina-se quando a app
passar a ler diretamente da tabela comum.
"""
import json
import time

SUMMARY = [
 ("sum_8","Soma de 8 pregas","mm"),
 ("weight","Peso corporal","kg"),
 ("body_fat","Gordura corporal","%"),
 ("bmi","IMC",""),
 ("muscle_index","Índice de massa muscular",""),
 ("arm_muscle","Músculo do braço","cm"),
 ("thigh_muscle","Músculo da coxa","cm"),
 ("calf_muscle","Músculo do gémeo","cm"),
 ("sum_perimeters","Soma de perímetros","cm"),
]
SKINFOLDS = [
 ("back","Costas","mm"),("triceps","Trícep","mm"),
 ("biceps","Bícep","mm"),("suprailiac","Suprailíaca","mm"),
 ("supraspinal","Supraespinal","mm"),("abdominal_skin","Abdominal","mm"),
 ("thigh_skin","Coxa","mm"),("calf_skin","Gémeo","mm"),
]
PERIMETERS = [
 ("arm_right_relaxed","Braço direito relaxado","cm"),("arm_right_flexed","Braço direito contraído","cm"),
 ("chest","Peitoral","cm"),("waist","Cintura","cm"),
 ("abdominal_perimeter","Abdominal","cm"),("glute","Glúteo","cm"),
 ("thigh_right","Coxa direita","cm"),("thigh_left","Coxa esquerda","cm"),
 ("calf_right","Gémeo direito","cm"),("calf_left","Gémeo esquerdo","cm"),
]
GENERAL=[("height","Altura","m")]
FIELDS = {"geral":GENERAL,"resumo":SUMMARY,"pregas":SKINFOLDS,"perimetros":PERIMETERS}
AVERAGES=[("avg_skinfolds","Média da soma de pregas","mm"),("avg_weight","Peso médio","kg"),("avg_body_fat","Gordura corporal média","%")]

def initialize(c):
 c.execute("""CREATE TABLE IF NOT EXISTS v2_body_assessments (
  id TEXT PRIMARY KEY,
  athlete_id TEXT NOT NULL,
  assessed_on TEXT NOT NULL,
  measurements TEXT NOT NULL,
  averages TEXT NOT NULL DEFAULT '{}',
  formula_note TEXT NOT NULL DEFAULT '',
  pdf_data """ + ("BYTEA" if __import__("os").environ.get("DATABASE_URL") else "BLOB") + """,
  status TEXT NOT NULL DEFAULT 'draft',
  created_at BIGINT NOT NULL,
  UNIQUE(athlete_id,assessed_on)
 )""")

def rows(c,athlete_id,public=False):
 sql="SELECT id,assessed_on,measurements,averages,formula_note,status,created_at FROM v2_body_assessments WHERE athlete_id=?"
 if public:sql+=" AND status='published'"
 sql+=" ORDER BY assessed_on ASC"
 data=c.execute(sql,(athlete_id,)).fetchall()
 result=[]
 for r in data:
  measurement=json.loads(r["measurements"])
  # Historical sheets may have received muscle perimeters after import.
  # Derive missing total for display only: never replace stored measurements.
  keys=("arm_muscle","thigh_muscle","calf_muscle")
  if measurement.get("sum_perimeters") is None and all(measurement.get(k) is not None for k in keys):
   measurement["sum_perimeters"]=round(sum(float(measurement[k]) for k in keys),3)
  result.append({**dict(r),"measurements":measurement,"averages":json.loads(r["averages"])})
 return result

def write_projection(c,record_id,athlete_id,assessed_on,measurements,averages,status,formula_note="",notify=True):
 """Linha desta tabela reescrita a partir da tabela comum (body_assessments_v2).

 Transição: a app, as notificações e o peso de referência dos ecrãs antigos ainda leem
 esta tabela. Os valores já vêm calculados; aqui só se grava o formato que a app conhece.
 """
 import notification_capture_v2 as capture
 previous=c.execute("SELECT assessed_on FROM v2_body_assessments WHERE id=?",(record_id,)).fetchone()
 days={assessed_on}|({previous["assessed_on"]} if previous else set())
 # notify=False: recálculo em bloco do histórico — não conta como avaliação atualizada.
 before={d:capture.before(c,lambda d=d:capture.assessment(c,athlete_id,d)) for d in days} if notify else {}
 if previous:
  c.execute("""UPDATE v2_body_assessments SET assessed_on=?,measurements=?,averages=?,formula_note=?,status=?
        WHERE id=? AND athlete_id=?""",(assessed_on,json.dumps(measurements),json.dumps(averages),formula_note,status,record_id,athlete_id))
 else:
  c.execute("""INSERT INTO v2_body_assessments(id,athlete_id,assessed_on,measurements,averages,formula_note,pdf_data,status,created_at)
        VALUES(?,?,?,?,?,?,?,?,?)""",(record_id,athlete_id,assessed_on,json.dumps(measurements),json.dumps(averages),formula_note,None,status,int(time.time())))
 for d,b in before.items():
  capture.after(c,b,lambda d=d:capture.assessment(c,athlete_id,d))
