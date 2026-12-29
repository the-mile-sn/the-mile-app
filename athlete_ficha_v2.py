"""Ficha do acompanhamento (29/12/2026, canvas «Ficha em painel» aprovado).

Abre-se no Planeamento («Ficha») por cima do separador aberto. Junta o que já existe:
- anamnese: o mesmo formulário das Consultas. Se o perfil já tem ficha de Consulta ligada, usa o
  formulário dessa ficha; senão o formulário fica guardado para o perfil (``a:<atleta>``) e passa
  para a ficha de Consulta se o cliente mudar para Consulta;
- notas nutricionais: novas, por perfil (``athlete_nutrition_notes``), com data e autor;
- avaliações: as mesmas da página Avaliações (body_assessments_v2);
- planos publicados (o histórico com o resumo das alterações vem depois).

Só leitura sobre tudo o que já existia; escreve apenas nas notas e no link do formulário.
"""
import time
import uuid
from datetime import date

from appointments_catalog_v2 import ORG_ID

NOTE_LIMIT = 4000


def initialize(c):
    c.executescript("""
    CREATE TABLE IF NOT EXISTS athlete_nutrition_notes (
        id TEXT PRIMARY KEY,
        athlete_id TEXT NOT NULL,
        body TEXT NOT NULL,
        author_id TEXT,
        author_name TEXT NOT NULL DEFAULT '',
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS athlete_nutrition_notes_by_athlete
        ON athlete_nutrition_notes(athlete_id, created_at);
    """)


def _athlete(c, athlete_id):
    if not isinstance(athlete_id, str) or not 0 < len(athlete_id) <= 64:
        raise LookupError("not_found")
    row = c.execute("SELECT id,name FROM v2_athletes WHERE id=? AND archived_at IS NULL",
                    (athlete_id,)).fetchone()
    if not row:
        raise LookupError("not_found")
    return row


def form_key(c, athlete_id, org_id=ORG_ID):
    """Chave do formulário deste perfil: a ficha de Consulta ligada ou o próprio perfil."""
    import consult_app_link_v2 as link
    return link.linked_client_id(c, athlete_id, org_id) or ("a:" + athlete_id)


def _age(birth, today):
    try:
        b = date.fromisoformat(str(birth)[:10])
    except ValueError:
        return None
    return today.year - b.year - ((today.month, today.day) < (b.month, b.day))


def _profile(c, athlete_id, today):
    import body_assessments_v2 as assessments
    import microcycles_v2
    p = assessments._athlete_profile(c, athlete_id) or {}
    user = c.execute("""SELECT u.email FROM v2_player_links l JOIN users u ON u.id=l.user_id AND u.role='player'
        WHERE l.athlete_id=?""", (athlete_id,)).fetchone()
    return {"id": athlete_id, "name": p.get("name") or "", "email": (user["email"] if user else "") or "",
            "sex": p.get("sex") or "",
            "age": _age(p["birth_date"], today) if p.get("birth_date") else None,
            "position": p.get("field_position") or "",
            "service_mode": microcycles_v2.normalize_service_mode(p.get("service_mode"))}


def _assessments(c, athlete_id, org_id):
    import body_assessments_v2 as assessments
    try:
        _, series = assessments.history(c, assessments.resolve_person(c, "a:" + athlete_id, org_id), org_id)
    except LookupError:
        return []
    out = [{"date": a["assessed_on"], "weight_kg": a["measures"].get("weight_kg"),
            "fat_pct": a["results"].get("fat_pct"), "muscle_kg": a["results"].get("muscle_kg"),
            "id": a["id"]} for a in series]
    return list(reversed(out))[:6]


def _publications(c, athlete_id):
    import consult_clients_v2 as clients
    # Histórico com resumo automático (a partir de 29/12/2026); antes disso, só os planos publicados.
    if clients._columns(c, "v2_food_plan_publication_log"):
        import plan_publication_log_v2
        log = plan_publication_log_v2.for_athlete(c, athlete_id)
        if log:
            return [{**r, "state": "published"} for r in log]
    if not clients._columns(c, "v2_food_plan_editor_publications"):
        return []   # tabela ainda por criar (ambientes de teste)
    rows = c.execute("""SELECT plan_type,published_at,state FROM v2_food_plan_editor_publications
        WHERE athlete_id=? ORDER BY published_at DESC""", (athlete_id,)).fetchall()
    return [{"plan_type": r["plan_type"], "published_at": r["published_at"], "state": r["state"]} for r in rows]


def notes(c, athlete_id):
    rows = c.execute("""SELECT id,body,author_name,created_at,updated_at FROM athlete_nutrition_notes
        WHERE athlete_id=? ORDER BY created_at DESC""", (athlete_id,)).fetchall()
    return [dict(r) for r in rows]


def view(c, athlete_id, org_id=ORG_ID, today=None):
    import consult_forms_v2 as forms
    _athlete(c, athlete_id)
    today = today or date.today()
    key = form_key(c, athlete_id, org_id)
    return {"profile": _profile(c, athlete_id, today),
            "consult_client_id": None if key.startswith("a:") else key,
            "form": forms.for_client(c, key, org_id),
            "notes": notes(c, athlete_id),
            "assessments": _assessments(c, athlete_id, org_id),
            "publications": _publications(c, athlete_id)}


def ensure_form(c, athlete_id, actor, org_id=ORG_ID):
    import consult_forms_v2 as forms
    _athlete(c, athlete_id)
    return forms.ensure(c, form_key(c, athlete_id, org_id), actor, org_id)


def _clean(body):
    text = str(body or "").strip() if isinstance(body, str) else ""
    if not text or len(text) > NOTE_LIMIT:
        raise ValueError("invalid_note")
    return text


def add_note(c, athlete_id, body, user, now=None):
    _athlete(c, athlete_id)
    now = now or int(time.time())
    ident = uuid.uuid4().hex
    try:
        user = dict(user)
    except (TypeError, ValueError):
        user = {}
    c.execute("""INSERT INTO athlete_nutrition_notes(id,athlete_id,body,author_id,author_name,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?)""", (ident, athlete_id, _clean(body), user.get("id"),
                                   str(user.get("name") or "")[:80], now, now))
    return notes(c, athlete_id)


def update_note(c, athlete_id, note_id, body, now=None):
    _athlete(c, athlete_id)
    now = now or int(time.time())
    cur = c.execute("UPDATE athlete_nutrition_notes SET body=?,updated_at=? WHERE id=? AND athlete_id=?",
                    (_clean(body), now, note_id, athlete_id))
    if getattr(cur, "rowcount", 1) == 0:
        raise LookupError("not_found")
    return notes(c, athlete_id)


def delete_note(c, athlete_id, note_id):
    _athlete(c, athlete_id)
    cur = c.execute("DELETE FROM athlete_nutrition_notes WHERE id=? AND athlete_id=?", (note_id, athlete_id))
    if getattr(cur, "rowcount", 1) == 0:
        raise LookupError("not_found")
    return notes(c, athlete_id)
