"""Ligação entre o perfil de Consulta e o perfil de app (01/12/2026).

Uma pessoa = um cliente. O perfil de Consulta (``consult_clients``) guarda o
que é das consultas; o perfil de app (``v2_athletes`` + login) guarda planos,
consumos, peso e avaliações da app. Este módulo só acrescenta a ligação entre
os dois (``consult_clients.athlete_id``) e o modo ``consulta`` no perfil de app.

Regras decididas com a equipa:
- o acesso à app de um cliente de Consulta é dado só quando a equipa o ativa;
- perfis parecidos são apenas propostos, nunca ligados automaticamente;
- o acesso à app em modo consulta fica ativo enquanto houver uma próxima
  consulta agendada (ver ``consult_access_active``).
Nada aqui altera marcações, pagamentos, consultas ou planos.
"""
import secrets
import time
import unicodedata
from datetime import date

import consult_clients_v2 as clients
import microcycles_v2
from appointments_catalog_v2 import ORG_ID


def initialize(c):
    """Migração aditiva e repetível (depois de consult_clients_v2.initialize)."""
    if "athlete_id" not in clients._columns(c, "consult_clients"):
        c.execute("ALTER TABLE consult_clients ADD COLUMN athlete_id TEXT")
    c.execute("CREATE UNIQUE INDEX IF NOT EXISTS consult_clients_by_athlete "
              "ON consult_clients(athlete_id) WHERE athlete_id IS NOT NULL")
    # Equipa da cliente (17/12/2026): a nutricionista das consultas passa a responsável.
    import athlete_care_team_v2
    if athlete_care_team_v2._has_table(c, "v2_client_team_migrations"):
        athlete_care_team_v2.migrate_consult(c)
    # Fotografia de quem ainda não tem conta na app (17/12/2026). Ao criar o acesso,
    # passa para a conta (users.photo) e sai daqui.
    c.execute("""CREATE TABLE IF NOT EXISTS v2_athlete_photos (
        athlete_id TEXT PRIMARY KEY,
        photo BYTEA NOT NULL,
        photo_mime TEXT,
        updated_at BIGINT NOT NULL)""")


def save_athlete_photo(c, athlete_id, photo, mime, now=None):
    c.execute("""INSERT INTO v2_athlete_photos(athlete_id,photo,photo_mime,updated_at) VALUES(?,?,?,?)
        ON CONFLICT(athlete_id) DO UPDATE SET photo=excluded.photo,photo_mime=excluded.photo_mime,
          updated_at=excluded.updated_at""", (athlete_id, photo, mime, now or int(time.time())))


def athlete_photo(c, athlete_id):
    return c.execute("SELECT photo,photo_mime FROM v2_athlete_photos WHERE athlete_id=?",
                     (athlete_id,)).fetchone()


def athletes_with_photo(c):
    return {r["athlete_id"] for r in c.execute("SELECT athlete_id FROM v2_athlete_photos").fetchall()}


def _has_photo_table(c):
    # Sem SELECT a uma tabela que pode faltar: no Postgres isso estragava a transação.
    if hasattr(c, "conn"):
        return bool(c.execute("SELECT 1 FROM information_schema.tables WHERE table_schema=current_schema() "
                              "AND table_name='v2_athlete_photos'").fetchone())
    return bool(c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='v2_athlete_photos'").fetchone())


def photo_urls(c, athlete_ids=None):
    """{athlete_id: url da miniatura} de quem tem fotografia (da conta ou guardada na ficha)."""
    urls = {}
    for r in c.execute("""SELECT l.athlete_id,u.id AS user_id FROM v2_player_links l
            JOIN users u ON u.id=l.user_id AND u.role='player' WHERE u.photo IS NOT NULL""").fetchall():
        urls[r["athlete_id"]] = "/api/players/" + r["user_id"] + "/photo?thumb=1"
    if _has_photo_table(c):
        for aid in athletes_with_photo(c):
            urls.setdefault(aid, "/api/v2/athletes/" + aid + "/photo?thumb=1")
    if athlete_ids is not None:
        wanted = set(athlete_ids)
        urls = {k: v for k, v in urls.items() if k in wanted}
    return urls


def adopt_photo(c, athlete_id, user_id):
    """Ao criar a conta: a fotografia guardada na ficha passa a ser a da conta."""
    row = athlete_photo(c, athlete_id)
    if not row:
        return False
    c.execute("UPDATE users SET photo=?,photo_mime=? WHERE id=? AND role='player' AND photo IS NULL",
              (row["photo"], row["photo_mime"], user_id))
    c.execute("DELETE FROM v2_athlete_photos WHERE athlete_id=?", (athlete_id,))
    return True


def _norm(name):
    text = unicodedata.normalize("NFKD", str(name or "")).encode("ascii", "ignore").decode()
    return " ".join(text.lower().split())


def _athlete(c, athlete_id):
    if not isinstance(athlete_id, str) or not 1 <= len(athlete_id) <= 100:
        raise LookupError("athlete_not_found")
    row = c.execute("SELECT * FROM v2_athletes WHERE id=? AND archived_at IS NULL",
                    (athlete_id,)).fetchone()
    if not row:
        raise LookupError("athlete_not_found")
    return row


def linked_client_id(c, athlete_id, org_id=ORG_ID):
    row = c.execute("SELECT id FROM consult_clients WHERE org_id=? AND athlete_id=?",
                    (org_id, athlete_id)).fetchone()
    return row["id"] if row else None


def next_booking_day(c, client_id, today, org_id=ORG_ID):
    """Primeiro dia >= hoje de uma marcação não cancelada ligada ao cliente."""
    bookings = clients._bookings_for(c, [client_id], org_id).get(client_id, [])
    upcoming = [b["day"] for b in bookings if b["status"] != "cancelled" and b["day"] >= today]
    return min(upcoming) if upcoming else None


def app_status(c, client_id, org_id=ORG_ID, today=None):
    """Estado da app de um cliente de Consulta, para o backoffice."""
    row = clients._row(c, client_id, org_id)
    today = today or date.today().isoformat()
    if not row["athlete_id"]:
        return {"athlete_id": None}
    athlete = c.execute("SELECT id,name,service_mode,archived_at FROM v2_athletes WHERE id=?",
                        (row["athlete_id"],)).fetchone()
    access = c.execute("""SELECT u.username,u.active FROM v2_player_links l JOIN users u
        ON u.id=l.user_id AND u.role='player' WHERE l.athlete_id=?""", (row["athlete_id"],)).fetchone()
    mode = microcycles_v2.normalize_service_mode(athlete["service_mode"] if athlete else None)
    upcoming = next_booking_day(c, client_id, today, org_id)
    return {
        "athlete_id": row["athlete_id"],
        "athlete_name": athlete["name"] if athlete else None,
        "archived": bool(athlete and athlete["archived_at"]),
        "service_mode": mode,
        "username": access["username"] if access else None,
        "account_active": bool(access and access["active"]),
        "next_booking_day": upcoming,
        # Em acompanhamento, a regra das consultas não se aplica.
        "access_active": bool(access and access["active"]) and (mode != "consulta" or bool(upcoming)),
    }


def candidates(c, client_id, org_id=ORG_ID):
    """Perfis de app que podem ser a mesma pessoa (mesmo nome). Só propostas."""
    row = clients._row(c, client_id, org_id)
    if row["athlete_id"] and not _replaceable(c, row["athlete_id"]):
        return []
    target = _norm(row["name"])
    if not target:
        return []
    out = []
    from body_assessments_v2 import _team_exclusion
    for a in c.execute("""SELECT a.id,a.name,a.service_mode,u.username FROM v2_athletes a
            LEFT JOIN v2_player_links l ON l.athlete_id=a.id
            LEFT JOIN users u ON u.id=l.user_id AND u.role='player'
            WHERE a.archived_at IS NULL
              AND NOT EXISTS (SELECT 1 FROM consult_clients k WHERE k.athlete_id=a.id)
            """ + _team_exclusion(c,"a.id") + " ORDER BY a.name").fetchall():
        if _norm(a["name"]) == target:
            out.append({"athlete_id": a["id"], "name": a["name"], "username": a["username"],
                        "service_mode": microcycles_v2.normalize_service_mode(a["service_mode"])})
    return out[:10]


def _new_profile(c, row):
    """Perfil (v2_athletes) sem login, em modo consulta, a partir dos dados da cliente."""
    name = " ".join(str(row["name"] or "").split())[:120]
    if len(name) < 2:
        raise ValueError("invalid_athlete_name")
    weight = row["weight_kg"] if row["weight_kg"] and 20 <= float(row["weight_kg"]) <= 250 else None
    height = row["height_cm"] if row["height_cm"] and 50 <= float(row["height_cm"]) <= 250 else None
    athlete_id = secrets.token_hex(16)
    c.execute("INSERT INTO v2_athletes(id,name,created_at,weight_kg) VALUES(?,?,?,?)",
              (athlete_id, name, int(time.time()), weight))
    for classification in microcycles_v2.TYPES:
        c.execute("INSERT INTO v2_microcycle_rows(athlete_id,classification,configured) VALUES(?,?,0)",
                  (athlete_id, classification))
    c.execute("UPDATE v2_athletes SET service_mode='consulta',height_cm=?,ethnicity=? WHERE id=?",
              (height, row["ethnicity"] or "none", athlete_id))
    return athlete_id


def ensure_profile(c, client_id, actor, org_id=ORG_ID, now=None):
    """Quem está em Clientes existe em tudo o resto (Planos, Avaliações…): cada cliente confirmada
    tem um perfil, sem login nem acesso à app. Não cria se a cliente já tem perfil, se ainda está
    «por confirmar», se está arquivada, ou se já existe alguém com o mesmo nome (fica para ligar à mão).
    Devolve "created", "linked_already", "skipped" ou "candidates"."""
    row = clients._row(c, client_id, org_id)
    if row["athlete_id"]:
        return "linked_already"
    if row["status"] != "confirmed" or row["merged_into"]:
        return "skipped"
    if candidates(c, client_id, org_id):
        return "candidates"
    athlete_id = _new_profile(c, row)
    now = now or int(time.time())
    c.execute("UPDATE consult_clients SET athlete_id=?,version=version+1,updated_by=?,updated_at=? "
              "WHERE org_id=? AND id=?", (athlete_id, actor, now, org_id, client_id))
    clients._audit(c, org_id, client_id, actor, "profile_created", {"athlete_id": athlete_id}, now)
    _join_assessments(c, client_id, athlete_id, org_id)
    clients.team_sync(c, client_id, actor)
    return "created"


def backfill_profiles(c, org_id=ORG_ID):
    """No arranque: perfil para as clientes confirmadas que ainda não têm. Idempotente."""
    created, by_hand = 0, []
    # Todas as clientes confirmadas (as «por confirmar» só quando forem confirmadas).
    for row in c.execute("""SELECT id,name FROM consult_clients WHERE org_id=? AND status='confirmed'
            AND merged_into IS NULL AND (athlete_id IS NULL OR athlete_id='')
            ORDER BY name""", (org_id,)).fetchall():
        result = ensure_profile(c, row["id"], "system", org_id)
        if result == "created":
            created += 1
        elif result == "candidates":
            by_hand.append(row["name"])
    if created or by_hand:
        print(f"[clientes] perfis criados: {created}; por ligar à mão (mesmo nome): {len(by_hand)}"
              + (" — " + "; ".join(by_hand) if by_hand else ""), flush=True)
    return {"created": created, "by_hand": by_hand}


def move_profile_on_merge(c, source_id, target_id, org_id=ORG_ID):
    """Ao juntar clientes: se só a origem tinha perfil, o perfil passa para o destino."""
    src = clients._row(c, source_id, org_id)
    dst = clients._row(c, target_id, org_id)
    if src["athlete_id"] and not dst["athlete_id"]:
        c.execute("UPDATE consult_clients SET athlete_id=NULL WHERE org_id=? AND id=?", (org_id, source_id))
        c.execute("UPDATE consult_clients SET athlete_id=? WHERE org_id=? AND id=?", (src["athlete_id"], org_id, target_id))


def _replaceable(c, athlete_id):
    if c.execute("SELECT 1 FROM v2_player_links WHERE athlete_id=?", (athlete_id,)).fetchone():
        return False
    import body_assessments_v2
    tables = body_assessments_v2._tables(c)
    if "v2_food_plan_editor_publications" in tables and c.execute(
            "SELECT 1 FROM v2_food_plan_editor_publications WHERE athlete_id=?", (athlete_id,)).fetchone():
        return False
    like = '%"athlete_id": "' + athlete_id + '"%'
    like2 = '%"athlete_id":"' + athlete_id + '"%'
    if "v2_food_plan_drafts" in tables and c.execute(
            "SELECT 1 FROM v2_food_plan_drafts WHERE content LIKE ? OR content LIKE ?", (like, like2)).fetchone():
        return False
    return True


def link(c, client_id, athlete_id, actor, org_id=ORG_ID, now=None):
    """Liga um perfil de app existente a este cliente de Consulta (por decisão da equipa)."""
    row = clients._row(c, client_id, org_id)
    if row["status"] == "archived" or row["merged_into"]:
        raise ValueError("client_archived")
    _athlete(c, athlete_id)
    if linked_client_id(c, athlete_id, org_id):
        raise ValueError("athlete_already_linked")
    now = now or int(time.time())
    previous = row["athlete_id"]
    if previous:
        # Só se troca o perfil criado automaticamente com a cliente enquanto ainda não é usado
        # (sem login nem planos). Assim ligar à pessoa certa nunca deixa um duplicado.
        if not _replaceable(c, previous):
            raise ValueError("already_linked")
        c.execute("UPDATE v2_athletes SET archived_at=? WHERE id=?", (now, previous))
        import body_assessments_v2
        if "body_assessments" in body_assessments_v2._tables(c):
            # As avaliações da cliente passam para o perfil certo (o _join_assessments abaixo volta a ligá-las).
            c.execute("UPDATE body_assessments SET athlete_id=NULL,legacy_id=NULL WHERE athlete_id=? AND consult_client_id=?",
                      (previous, client_id))
            if "v2_body_assessments" in body_assessments_v2._tables(c):
                c.execute("DELETE FROM v2_body_assessments WHERE athlete_id=?", (previous,))
        clients._audit(c, org_id, client_id, actor, "profile_replaced", {"from": previous, "to": athlete_id}, now)
    c.execute("UPDATE consult_clients SET athlete_id=?,version=version+1,updated_by=?,updated_at=? "
              "WHERE org_id=? AND id=?", (athlete_id, actor, now, org_id, client_id))
    c.execute("UPDATE v2_athletes SET service_mode='consulta' WHERE id=?", (athlete_id,))
    clients._audit(c, org_id, client_id, actor, "app_linked", {"athlete_id": athlete_id}, now)
    clients.confirm_if_pending(c, client_id, actor, org_id, now, "app_linked")
    clients.team_sync(c, client_id, actor)
    _join_assessments(c, client_id, athlete_id, org_id)
    return app_status(c, client_id, org_id)


def create_app_access(c, client_id, payload, actor, password_hash, org_id=ORG_ID, now=None):
    """Cria o perfil de app + login em modo consulta, a partir do perfil de Consulta."""
    row = clients._row(c, client_id, org_id)
    if row["status"] == "archived" or row["merged_into"]:
        raise ValueError("client_archived")
    existing = row["athlete_id"]
    if existing and c.execute("SELECT 1 FROM v2_player_links WHERE athlete_id=?", (existing,)).fetchone():
        raise ValueError("already_linked")
    if not isinstance(payload, dict):
        raise ValueError("invalid_payload")
    username = str(payload.get("username", "")).strip().lower()
    password = payload.get("password", "")
    sex = row["sex"] or payload.get("sex")
    if sex not in ("M", "F"):
        raise ValueError("invalid_sex")
    if not (username.isascii() and username.isalpha() and 4 <= len(username) <= 40) \
            or not isinstance(password, str) or not 12 <= len(password) <= 256:
        raise ValueError("invalid_credentials")
    if c.execute("SELECT id FROM users WHERE username=?", (username,)).fetchone():
        raise ValueError("username_exists")
    # Peso inicial: o dos dados pessoais do cliente (formulário/equipa); o do pedido só se faltar.
    weight = row["weight_kg"] if row["weight_kg"] else payload.get("weight_kg")
    # Perfil sem login (criado com a cliente): o acesso usa esse mesmo perfil, sem duplicar a pessoa.
    if existing:
        athlete = {"id": existing}
        if not c.execute("SELECT weight_kg FROM v2_athletes WHERE id=?", (existing,)).fetchone()["weight_kg"]:
            # Mesmas regras do peso inicial de um perfil novo.
            try:
                w = float(str(weight).replace(",", "."))
            except (TypeError, ValueError):
                raise ValueError("invalid_initial_weight")
            if not 20 <= w <= 250:
                raise ValueError("invalid_initial_weight")
            c.execute("UPDATE v2_athletes SET weight_kg=? WHERE id=?", (w, existing))
    else:
        athlete = microcycles_v2.create_athlete(c, row["name"], commit=False, weight_kg=weight)
    now = now or int(time.time())
    uid = secrets.token_hex(16)
    email = "v2-" + uid + "@accounts.internal.invalid"  # nunca usado para entrar
    c.execute("""INSERT INTO users(id,name,email,username,role,password,active,sex,birth_date)
                 VALUES(?,?,?,?,?,?,1,?,?)""",
              (uid, row["name"], email, username, "player", password_hash(password), sex,
               row["birth_date"] or None))
    c.execute("INSERT INTO v2_player_links(user_id,athlete_id,linked_at) VALUES(?,?,?)",
              (uid, athlete["id"], now))
    adopt_photo(c, athlete["id"], uid)
    c.execute("UPDATE v2_athletes SET service_mode='consulta',height_cm=? WHERE id=?",
              (row["height_cm"], athlete["id"]))
    c.execute("UPDATE consult_clients SET athlete_id=?,version=version+1,updated_by=?,updated_at=? "
              "WHERE org_id=? AND id=?", (athlete["id"], actor, now, org_id, client_id))
    c.execute("UPDATE v2_athletes SET ethnicity=? WHERE id=?", (row["ethnicity"] or "none", athlete["id"]))
    clients._audit(c, org_id, client_id, actor, "app_access_created",
                   {"athlete_id": athlete["id"], "username": username}, now)
    clients.team_sync(c, client_id, actor)
    _join_assessments(c, client_id, athlete["id"], org_id)
    return app_status(c, client_id, org_id)


def ensure_for_athlete(c, athlete_id, actor, org_id=ORG_ID):
    """Ao passar um cliente de Acompanhamento a Consulta: usa o perfil de
    Consulta ligado ou cria um a partir dos dados da app."""
    existing = linked_client_id(c, athlete_id, org_id)
    if existing:
        return existing
    athlete = _athlete(c, athlete_id)
    user = c.execute("""SELECT u.sex,u.birth_date FROM v2_player_links l JOIN users u
        ON u.id=l.user_id AND u.role='player' WHERE l.athlete_id=?""", (athlete_id,)).fetchone()
    height = athlete["height_cm"]
    payload = {"name": athlete["name"],
               "sex": (user["sex"] if user else None) or "",
               "birth_date": (user["birth_date"] if user else None) or "",
               "height_cm": height if height and 50 <= height <= 250 else None}
    client_id = clients.create(c, payload, actor, org_id)
    c.execute("UPDATE consult_clients SET athlete_id=?,ethnicity=? WHERE org_id=? AND id=?",
              (athlete_id, _athlete_ethnicity(athlete), org_id, client_id))
    clients._audit(c, org_id, client_id, actor, "app_linked",
                   {"athlete_id": athlete_id, "from": "acompanhamento"})
    clients.team_sync(c, client_id, actor)
    _join_assessments(c, client_id, athlete_id, org_id)
    # 29/12/2026: a anamnese preenchida enquanto Acompanhamento passa para a ficha de Consulta.
    if clients._columns(c, "consult_forms"):
        c.execute("UPDATE consult_forms SET client_id=? WHERE org_id=? AND client_id=? AND NOT EXISTS "
                  "(SELECT 1 FROM consult_forms f WHERE f.org_id=? AND f.client_id=?)",
                  (client_id, org_id, "a:" + athlete_id, org_id, client_id))
    return client_id


def _athlete_ethnicity(athlete):
    try:
        value = athlete["ethnicity"]
    except (KeyError, IndexError):
        value = None
    return value if value in ("none", "african", "asian") else "none"


def _join_assessments(c, client_id, athlete_id, org_id):
    """As avaliações das duas fichas passam a ser da mesma pessoa (tabela comum das Avaliações)."""
    import body_assessments_v2
    if "body_assessments" in body_assessments_v2._tables(c):
        body_assessments_v2.attach_athlete(c, client_id, athlete_id, org_id)


# ---------- ficha única (12/12/2026) ----------

SHARED_FIELDS = ("name", "sex", "birth_date", "height_cm", "weight_kg", "ethnicity")
CONSULT_FIELDS = ("full_name", "email", "phone", "guardian_name", "guardian_relation",
                  "guardian_email", "guardian_phone", "notes", "active_professional_id")


def consult_for_athlete(c, athlete_id, org_id=ORG_ID):
    return c.execute("SELECT * FROM consult_clients WHERE org_id=? AND athlete_id=? "
                     "AND status!='archived'", (org_id, athlete_id)).fetchone()


def sync_from_profile(c, athlete_id, shared, consult, actor, org_id=ORG_ID):
    """O que se guarda na ficha de Clientes passa para a ficha de Consulta ligada
    (mesma pessoa). ``shared``: campos comuns; ``consult``: campos só da Consulta."""
    row = consult_for_athlete(c, athlete_id, org_id)
    if not row:
        return None
    payload = {}
    for k, v in (shared or {}).items():
        if k not in SHARED_FIELDS or (k == "weight_kg" and v is None):
            continue  # sem peso na ficha: mantém o da Consulta
        try:
            clients._clean(c, {k: v}, org_id, partial=True)
        except ValueError:
            continue  # valor que a Consulta não aceita: não bloqueia a gravação da ficha
        payload[k] = v
    if isinstance(consult, dict):
        payload.update({k: v for k, v in consult.items() if k in CONSULT_FIELDS})
    payload["version"] = row["version"]
    clients.update(c, row["id"], payload, actor, org_id)
    return row["id"]
