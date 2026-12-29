"""Contas de nutricionista no backoffice (fase 2, 18/12/2026).

Segurança por omissão: o papel «nutritionist» NÃO é «admin». Todas as rotas do backoffice que
chamam admin(user) ou verificam role='admin' continuam a recusar estas contas. Cada zona só abre
para nutricionistas quando for revista uma a uma, com os acessos guardados aqui.
"""
import json
import re
import secrets
import time

ROLE = "nutritionist"
# Zona → valores possíveis. «own» = só as clientes em que está na Equipa.
AREAS = {
    "consultas": ("none", "own", "all"),
    "agenda": ("none", "own", "all"),
    "acompanhamentos": ("none", "own", "all"),
    "planeamento": ("none", "own", "all"),
    "planos": ("none", "own", "all"),
    "avaliacoes": ("none", "own", "all"),
    "formularios": ("none", "own", "all"),
    "mensagens": ("none", "own", "all"),
    "app": ("none", "own", "all"),
    "criar": ("none", "consulta", "ambos"),
}
DEFAULT_ACCESS = {key: values[0] for key, values in AREAS.items()}
# O que uma conta de nutricionista pode pedir à API. Tudo o resto é recusado antes de chegar às rotas.
OPEN_PATHS = frozenset({"/api/me", "/api/login", "/api/logout", "/api/change-password"})
OPEN_PREFIXES = ("/api/v2/admin/consultations", "/api/v2/admin/appointments/", "/api/v2/body-assessments",
                 "/api/v2/food-plan-drafts", "/api/v2/admin/work/")
OPEN_PATTERNS = (re.compile(r"^/api/v2/athletes/[0-9A-Za-z_-]{1,64}/photo$"),
                 re.compile(r"^/api/v2/admin/consult-clients/(link|[0-9a-f]{32})$"))


def path_open(path):
    if is_plan_path(path) or is_clients_path(path) or is_planning_path(path) or is_home_path(path):
        return True
    return (path in OPEN_PATHS or any(path.startswith(p) for p in OPEN_PREFIXES)
            or any(p.match(path) for p in OPEN_PATTERNS))


def can_see_athlete(c, user, athlete_id):
    """Fotografia e dados básicos de um perfil: administradores sempre; nutricionistas só os seus
    (pela Equipa ou por uma cliente de consulta sua)."""
    if user["role"] == "admin":
        return True
    if user["role"] != ROLE:
        return False
    if athlete_id in own_athletes(c, user["id"]):
        return True
    # Avaliações «Todas» (18/12/2026): vê a fotografia de qualquer pessoa avaliada.
    if "all" in (access_of(c, user["id"]).get("avaliacoes"), access_of(c, user["id"]).get("planos")):
        return True
    try:
        allowed = consult_scope(c, user)
    except PermissionError:
        return False
    row = c.execute("SELECT id FROM consult_clients WHERE athlete_id=? AND merged_into IS NULL", (athlete_id,)).fetchone()
    return bool(row) and (allowed is None or row["id"] in allowed)


def enable_role(c):
    """Acrescenta «nutritionist» à restrição de users.role, sem mexer em contas existentes.
    Mesmo método da conta Chef (chef_accounts_v2.enable_role)."""
    if hasattr(c, "conn"):
        rows = c.execute("SELECT conname, pg_get_constraintdef(oid) AS definition FROM pg_constraint "
                         "WHERE conrelid='users'::regclass AND contype='c'").fetchall()
        checks = [r for r in rows if "role" in r["definition"].lower()]
        if len(checks) != 1:
            raise RuntimeError("Unexpected users role constraints; refusing migration")
        definition = checks[0]["definition"].lower()
        if "'nutritionist'" in definition:
            return
        if not all(f"'{r}'" in definition for r in ("admin", "player", "chef")):
            raise RuntimeError("Unexpected users role values; refusing migration")
        name = checks[0]["conname"].replace('"', '""')
        c.execute('ALTER TABLE users DROP CONSTRAINT "' + name + '"')
        c.execute('ALTER TABLE users ADD CONSTRAINT "' + name + '" '
                  "CHECK (role IN ('admin','player','chef','nutritionist'))")
        return
    row = c.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'").fetchone()
    if not row:
        raise RuntimeError("Missing users table")
    ddl = row["sql"]
    if re.search(r"CHECK\s*\(\s*role\s+IN\s*\([^)]*'nutritionist'", ddl, re.I):
        return
    pattern = r"CHECK\s*\(\s*role\s+IN\s*\(\s*'admin'\s*,\s*'player'\s*,\s*'chef'\s*\)\s*\)"
    if not re.search(pattern, ddl, re.I):
        raise RuntimeError("Unexpected SQLite role constraint; refusing nutritionist migration")
    c.commit()
    c.execute("PRAGMA foreign_keys=OFF")
    try:
        if c.execute("PRAGMA foreign_keys").fetchone()[0] != 0:
            raise RuntimeError("Could not disable SQLite FK checks for atomic rebuild")
        c.execute("BEGIN IMMEDIATE")
        dependents = [r["sql"] for r in c.execute(
            "SELECT sql FROM sqlite_master WHERE type IN ('index','trigger') AND tbl_name='users' "
            "AND sql IS NOT NULL ORDER BY type,name").fetchall()]
        new_ddl = re.sub(pattern, "CHECK(role IN ('admin','player','chef','nutritionist'))", ddl, count=1, flags=re.I)
        new_ddl = re.sub(r"^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[\"\[]?users[\"\]]?",
                         "CREATE TABLE users_nutritionist_role_upgrade", new_ddl, count=1, flags=re.I)
        columns = [r["name"] for r in c.execute("PRAGMA table_info(users)").fetchall()]
        escaped = ",".join('"' + col.replace('"', '""') + '"' for col in columns)
        c.execute(new_ddl)
        c.execute(f"INSERT INTO users_nutritionist_role_upgrade({escaped}) SELECT {escaped} FROM users")
        c.execute("DROP TABLE users")
        c.execute("ALTER TABLE users_nutritionist_role_upgrade RENAME TO users")
        for sql in dependents:
            c.execute(sql)
        if c.execute("PRAGMA foreign_key_check").fetchall():
            raise RuntimeError("SQLite FK integrity check failed: migration rolled back")
        c.commit()
    except Exception:
        c.rollback()
        raise
    finally:
        c.execute("PRAGMA foreign_keys=ON")


def initialize(c):
    c.execute("""CREATE TABLE IF NOT EXISTS v2_staff_access (
        user_id TEXT PRIMARY KEY,
        access TEXT NOT NULL,
        updated_at BIGINT NOT NULL,
        updated_by TEXT NOT NULL
    )""")


def _admin(c, actor):
    if not c.execute("SELECT 1 FROM users WHERE id=? AND role='admin' AND active=1", (actor,)).fetchone():
        raise PermissionError("forbidden")


def clean_access(value):
    if not isinstance(value, dict) or set(value) - set(AREAS):
        raise ValueError("invalid_access")
    out = dict(DEFAULT_ACCESS)
    for key, val in value.items():
        if val not in AREAS[key]:
            raise ValueError("invalid_access")
        out[key] = val
    return out


def access_of(c, user_id):
    """Acessos de uma nutricionista; sem registo, nenhum."""
    row = c.execute("SELECT access FROM v2_staff_access WHERE user_id=?", (user_id,)).fetchone()
    if not row:
        return dict(DEFAULT_ACCESS)
    try:
        return clean_access(json.loads(row["access"]))
    except (ValueError, TypeError):
        return dict(DEFAULT_ACCESS)


def _set_access(c, user_id, access, actor, now=None):
    c.execute("""INSERT INTO v2_staff_access(user_id,access,updated_at,updated_by) VALUES(?,?,?,?)
        ON CONFLICT(user_id) DO UPDATE SET access=excluded.access,updated_at=excluded.updated_at,
          updated_by=excluded.updated_by""", (user_id, json.dumps(access, sort_keys=True), now or int(time.time()), actor))


def team_view(c, actor):
    """Definições › Equipa: contas do backoffice (administradores e nutricionistas)."""
    _admin(c, actor)
    import athlete_care_team_v2 as team
    links = {uid: pid for pid, uid in team._links(c).items()}
    rows = c.execute("""SELECT id,name,email,role,active,(password IS NOT NULL) AS activated FROM users
        WHERE role IN ('admin',?) ORDER BY role,name,id""", (ROLE,)).fetchall()
    out = []
    # Estado da verificação em dois passos (27/12/2026): só se mostra quando o servidor a tem configurada.
    try:
        import staff_2fa_v2 as twofa
        has_2fa = twofa.available()
    except Exception:
        twofa, has_2fa = None, False
    for r in rows:
        item = {"id": r["id"], "name": r["name"], "email": r["email"], "role": r["role"],
                "active": bool(r["active"]), "activated": bool(r["activated"]),
                "professional_id": links.get(r["id"])}
        if has_2fa:
            try:
                item["two_factor"] = bool(twofa.enabled(c, r["id"]))
            except Exception:
                pass
        if r["role"] == ROLE:
            item["access"] = access_of(c, r["id"])
        out.append(item)
    return {"accounts": out, "areas": {k: list(v) for k, v in AREAS.items()}}


def create(c, actor, body, activation):
    """Cria uma conta de nutricionista (sem palavra-passe) e devolve o link de ativação.
    Não envia emails: o link é dado a quem cria, para o enviar como quiser."""
    _admin(c, actor)
    if not isinstance(body, dict) or set(body) - {"name", "email", "professional_id", "access"}:
        raise ValueError("invalid_account")
    name = str(body.get("name", "")).strip()
    email = str(body.get("email", "")).strip().lower()
    if not (2 <= len(name) <= 120 and re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email) and len(email) <= 200):
        raise ValueError("invalid_account")
    if c.execute("SELECT 1 FROM users WHERE lower(email)=?", (email,)).fetchone():
        raise RuntimeError("email_exists")
    access = clean_access(body.get("access") or {})
    uid = secrets.token_hex(16)
    c.execute("INSERT INTO users(id,name,email,role,password,active) VALUES(?,?,?,?,NULL,1)", (uid, name, email, ROLE))
    _set_access(c, uid, access, actor)
    if body.get("professional_id"):
        import athlete_care_team_v2 as team
        team.link(c, actor, {"professional_id": body["professional_id"], "user_id": uid})
    return {"id": uid, "activation_url": activation(c, uid)}


def update(c, actor, uid, body):
    _admin(c, actor)
    target = c.execute("SELECT id FROM users WHERE id=? AND role=?", (uid, ROLE)).fetchone()
    if not target:
        raise LookupError("not_found")
    if not isinstance(body, dict) or not body or set(body) - {"access", "professional_id", "active"}:
        raise ValueError("invalid_account")
    if "access" in body:
        _set_access(c, uid, clean_access(body["access"]), actor)
    if "active" in body:
        if not isinstance(body["active"], bool):
            raise ValueError("invalid_account")
        c.execute("UPDATE users SET active=? WHERE id=? AND role=?", (int(body["active"]), uid, ROLE))
        if not body["active"]:
            c.execute("DELETE FROM sessions WHERE user_id=?", (uid,))
    if "professional_id" in body:
        import athlete_care_team_v2 as team
        current = next((p for p, u in team._links(c).items() if u == uid), None)
        if body["professional_id"]:
            team.link(c, actor, {"professional_id": body["professional_id"], "user_id": uid})
        elif current:
            team.link(c, actor, {"professional_id": current, "user_id": None})
    return team_view(c, actor)


def activation_link(c, actor, uid, activation):
    _admin(c, actor)
    if not c.execute("SELECT 1 FROM users WHERE id=? AND role=? AND active=1", (uid, ROLE)).fetchone():
        raise LookupError("not_found")
    return {"activation_url": activation(c, uid)}


# ---------- Âmbito de cada conta (parte 2: Consultas) ----------

RANK = {"none": 0, "own": 1, "all": 2}


def area(c, user, name):
    """None para administradores (tudo); para nutricionistas o nível da zona («own» ou «all»).
    Recusa (PermissionError) quem não tem acesso à zona."""
    if user["role"] == "admin":
        return None
    if user["role"] != ROLE:
        raise PermissionError("forbidden")
    level = access_of(c, user["id"]).get(name, "none")
    if RANK.get(level, 0) < 1:
        raise PermissionError("forbidden")
    return level


def professional_of(c, user_id):
    import athlete_care_team_v2 as team
    return next((p for p, u in team._links(c).items() if u == user_id), None)


def own_athletes(c, user_id):
    """Perfis (v2_athletes) em que a conta está na Equipa (diretamente ou pela profissional ligada)."""
    import athlete_care_team_v2 as team
    ids = sorted(team.identities(c, user_id))
    marks = ",".join("?" for _ in ids)
    return {r["athlete_id"] for r in c.execute(
        f"SELECT athlete_id FROM v2_client_team WHERE member_id IN ({marks})", ids).fetchall()}


def own_consult_clients(c, user_id):
    """Clientes de consulta da nutricionista: está na Equipa delas, ou tem (ou teve) marcações com ela."""
    out = set()
    athletes = own_athletes(c, user_id)
    if athletes:
        marks = ",".join("?" for _ in athletes)
        out |= {r["id"] for r in c.execute(
            f"SELECT id FROM consult_clients WHERE athlete_id IN ({marks}) AND merged_into IS NULL",
            sorted(athletes)).fetchall()}
    pid = professional_of(c, user_id)
    if pid:
        out |= {r["client_id"] for r in c.execute("""SELECT l.client_id FROM consult_client_bookings l
            JOIN appt_bookings b ON l.booking_kind='manual' AND b.id=l.booking_id WHERE b.professional_id=?""",
            (pid,)).fetchall()}
        out |= {r["client_id"] for r in c.execute("""SELECT l.client_id FROM consult_client_bookings l
            JOIN appt_checkout_holds h ON l.booking_kind='shopify' AND h.id=l.booking_id WHERE h.professional_id=?""",
            (pid,)).fetchall()}
    return out


def consult_scope(c, user):
    """None = todas as clientes de consulta; senão o conjunto de ids que a conta pode ver."""
    level = area(c, user, "consultas")
    return None if level in (None, "all") else own_consult_clients(c, user["id"])


def require_client(allowed, client_id):
    if allowed is not None and client_id not in allowed:
        raise LookupError("not_found")   # 404: não revela que a cliente existe


# ---------- Agenda (parte 2b) ----------

_APPT = "/api/v2/admin/appointments/"
_BOOKING_ACTIONS = ("cancel", "no-show", "display-name", "visit-kind", "note", "confirmation")


def booking_professional(c, identifier):
    for table in ("appt_bookings", "appt_checkout_holds"):
        row = c.execute(f"SELECT professional_id FROM {table} WHERE id=?", (identifier,)).fetchone()
        if row:
            return row["professional_id"]
    raise LookupError("not_found")


def _own_booking(c, pid, identifier):
    if booking_professional(c, identifier) != pid:
        raise LookupError("not_found")


def agenda_guard(c, user, path, method, query, body):
    """Decide se um pedido de uma nutricionista à Agenda (ou à ligação de uma marcação a uma
    cliente) pode seguir. Devolve a query a usar (pode forçar a profissional). Recusa:
    PermissionError (403) para o que não é dela fazer; LookupError (404) para o que não é dela."""
    level = area(c, user, "agenda")
    pid = professional_of(c, user["id"])
    own = level == "own"
    if own and not pid:
        raise PermissionError("forbidden")   # «Só a sua» sem profissional ligada: nada para ver

    def same_pro(value):
        if own and value != pid:
            raise LookupError("not_found")

    # Marcar a próxima consulta a partir de Consultas.
    if path == "/api/v2/admin/consult-clients/link" and method == "POST":
        allowed = consult_scope(c, user)
        if (body or {}).get("kind") != "manual":
            raise PermissionError("forbidden")
        _own_booking(c, pid, (body or {}).get("booking_id")) if own else booking_professional(c, (body or {}).get("booking_id"))
        require_client(allowed, (body or {}).get("client_id"))
        # Mudar de ficha (18/12/2026): a ficha de onde sai também tem de ser dela.
        prev = c.execute("""SELECT client_id FROM consult_client_bookings WHERE booking_kind='manual'
            AND booking_id=?""", ((body or {}).get("booking_id"),)).fetchone()
        if prev:
            require_client(allowed, prev["client_id"])
        return query
    if path.startswith("/api/v2/admin/consult-clients/") and method == "GET":
        parts = path.strip("/").split("/")
        if len(parts) != 5:
            raise PermissionError("forbidden")
        require_client(consult_scope(c, user), parts[4])
        return query
    if not path.startswith(_APPT):
        raise PermissionError("forbidden")
    rest = path[len(_APPT):].split("/")
    if rest == ["catalog"] and method == "GET":
        return query
    if rest[0] in ("schedule", "calendar-month", "slots-preview") and len(rest) == 1 and method == "GET":
        if (query.get("any_professional") or [""])[0] == "1" and own:
            raise PermissionError("forbidden")
        same_pro((query.get("professional_id") or [""])[0])
        return query
    if rest == ["bookings"] and method == "GET":
        if own:
            query = {**query, "professional_id": [pid]}
        return query
    if rest == ["bookings"] and method == "POST":
        same_pro((body or {}).get("professional_id"))
        consult_id = (body or {}).get("consult_client_id")
        if consult_id:
            try:
                require_client(consult_scope(c, user), consult_id)
            except PermissionError:
                raise LookupError("not_found")
        return query
    # Disponibilidades (18/12/2026): cada uma define os seus horários e bloqueios.
    if rest in (["availability"], ["blocks"], ["availability", "copy"]) and method == "POST":
        same_pro((body or {}).get("professional_id"))
        return query
    if rest[0] in ("availability", "blocks") and len(rest) == 2 and method == "DELETE":
        if own:
            table = "appt_availability_periods" if rest[0] == "availability" else "appt_manual_blocks"
            row = c.execute(f"SELECT professional_id FROM {table} WHERE id=?", (rest[1],)).fetchone()
            if not row or row["professional_id"] != pid:
                raise LookupError("not_found")
        return query
    if rest[0] == "bookings" and len(rest) >= 2:
        paid = rest[1] == "paid"
        ident = rest[2] if paid and len(rest) >= 3 else rest[1]
        tail = rest[3:] if paid else rest[2:]
        if method == "DELETE":
            raise PermissionError("forbidden")   # eliminar de vez: só administradores
        ok = ((method == "POST" and len(tail) == 1 and tail[0] in _BOOKING_ACTIONS and (not paid or tail[0] == "cancel"))
              or (method == "GET" and tail == ["history"] and not paid)
              or (method == "PUT" and not tail))
        if not ok:
            raise PermissionError("forbidden")
        if own:
            _own_booking(c, pid, ident)
            if method == "PUT" and "professional_id" in (body or {}):
                same_pro((body or {}).get("professional_id"))
        return query
    raise PermissionError("forbidden")


# ---------- Avaliações (parte 2c) ----------

def assessment_scope(c, user):
    """None = todas as pessoas; senão o conjunto de chaves de pessoa (``a:`` / ``c:``) da conta.
    «Todas» deixa avaliar também jogadores de acompanhamento (sem abrir a ficha deles)."""
    level = area(c, user, "avaliacoes")
    if level in (None, "all"):
        return None
    athletes = own_athletes(c, user["id"])
    try:
        clients = consult_scope(c, user)
    except PermissionError:
        clients = set()
    clients = set(clients or ())
    keys = {"a:" + a for a in athletes} | {"c:" + x for x in clients}
    if athletes:
        marks = ",".join("?" for _ in athletes)
        keys |= {"c:" + r["id"] for r in c.execute(
            f"SELECT id FROM consult_clients WHERE athlete_id IN ({marks})", sorted(athletes)).fetchall()}
    if clients:
        marks = ",".join("?" for _ in clients)
        keys |= {"a:" + r["athlete_id"] for r in c.execute(
            f"SELECT athlete_id FROM consult_clients WHERE id IN ({marks}) AND athlete_id IS NOT NULL",
            sorted(clients)).fetchall()}
    return keys


def require_person(allowed, key):
    if allowed is not None and key not in allowed:
        raise LookupError("person_not_found")


def assessment_person(c, assessment_id):
    row = c.execute("SELECT athlete_id,consult_client_id FROM body_assessments WHERE id=?",
                    (assessment_id,)).fetchone()
    if not row:
        raise LookupError("assessment_not_found")
    return ("c:" + row["consult_client_id"]) if row["consult_client_id"] else ("a:" + row["athlete_id"])


# ---------- Planos (parte 2d) ----------

PLAN_PATHS = ("/api/v2/food-plan-drafts", "/api/v2/food-library", "/api/v2/recipes", "/api/v2/athletes")


def is_plan_path(path):
    return path in PLAN_PATHS or path.startswith("/api/v2/food-plan-drafts/") or (
        path.startswith("/api/v2/athletes/") and path.endswith("/reference-weights"))


def plan_athletes(c, user):
    """None = todos; senão os perfis (athlete_id) cujos planos a conta pode ver e editar:
    os seus jogadores e os perfis das suas clientes de consulta."""
    level = area(c, user, "planos")
    if level in (None, "all"):
        return None
    athletes = set(own_athletes(c, user["id"]))
    try:
        clients = consult_scope(c, user)
    except PermissionError:
        clients = set()
    if clients:
        marks = ",".join("?" for _ in clients)
        athletes |= {r["athlete_id"] for r in c.execute(
            f"SELECT athlete_id FROM consult_clients WHERE id IN ({marks}) AND athlete_id IS NOT NULL",
            sorted(clients)).fetchall()}
    return athletes


def _draft_athlete(c, ident):
    import food_plan_drafts_v2
    draft = food_plan_drafts_v2.get(c, ident)
    if draft is None:
        raise LookupError("not_found")
    return str(draft.get("athlete_id") or "")


def _body_athlete(c, body):
    athlete = str((body or {}).get("athlete_id") or "").strip()
    player = str((body or {}).get("player_id") or "").strip()
    if not athlete and player:
        row = c.execute("SELECT athlete_id FROM v2_player_links WHERE user_id=?", (player,)).fetchone()
        athlete = row["athlete_id"] if row else ""
    return athlete


def plans_guard(c, user, path, method, query, body):
    """Planos para nutricionistas. Devolve o conjunto de perfis permitidos (None = todos), que a
    rota usa para filtrar listas. PermissionError → 403; LookupError → 404."""
    if path == "/api/v2/athletes" and method == "GET":
        # Lista de perfis: usada em Planos e em Clientes (18/12/2026); vale a mais larga das duas.
        scopes = []
        for fn in (plan_athletes, people_scope):
            try:
                scopes.append(fn(c, user))
            except PermissionError:
                pass
        try:
            scopes.append(planning_athletes(c, user))
        except PermissionError:
            pass
        if not scopes:
            raise PermissionError("forbidden")
        return None if any(s is None for s in scopes) else set().union(*scopes)
    try:
        allowed = plan_athletes(c, user)
    except PermissionError:
        # Sem Planos: o Planeamento também usa a biblioteca, as receitas e os pesos de referência.
        if path in ("/api/v2/food-library", "/api/v2/recipes"):
            library_guard(c, user, path, method)
            return planning_athletes(c, user)
        if method == "GET" and path.endswith("/reference-weights"):
            scope = planning_athletes(c, user)
            if path.endswith("/reference-weights") and scope is not None and path.split("/")[4] not in scope:
                raise LookupError("not_found")
            return scope
        raise

    def need(athlete):
        if allowed is not None and athlete not in allowed:
            raise LookupError("not_found")

    if path in ("/api/v2/food-library", "/api/v2/recipes"):
        library_guard(c, user, path, method)   # bibliotecas partilhadas: ver, adicionar, editar
        return allowed
    if path == "/api/v2/athletes":
        if method != "GET":
            raise PermissionError("forbidden")   # perfis: só leitura
        return allowed
    if path.startswith("/api/v2/athletes/"):
        if method != "GET":
            raise PermissionError("forbidden")
        need(path.split("/")[4])
        return allowed
    if path == "/api/v2/food-plan-drafts":
        if method == "POST":
            if (body or {}).get("id"):
                try:
                    need(_draft_athlete(c, str(body["id"])))
                except LookupError:
                    if allowed is not None:
                        raise
            need(_body_athlete(c, body))
        elif method != "GET":
            raise PermissionError("forbidden")
        return allowed
    rest = path[len("/api/v2/food-plan-drafts/"):].split("/")
    if rest == ["post-training-transfer"]:
        raise PermissionError("forbidden")   # transferência em lote: só administradores
    ok = ((len(rest) == 1 and method in ("GET", "DELETE"))
          or (len(rest) == 2 and rest[1] == "pdf" and method == "GET")
          or (len(rest) == 2 and rest[1] in ("publish", "discard") and method == "POST"))
    if not ok:
        raise PermissionError("forbidden")
    need(_draft_athlete(c, rest[0]))
    return allowed


# ---------- Clientes e ficha (parte 2f) ----------

_ATHLETE_PARTS = ("profile", "care-team", "access", "password-reset", "consult-profile", "microcycles",
                  "initial-language", "archive", "restore")


def is_clients_path(path):
    if path in ("/api/v2/admin/consult-clients", "/api/v2/admin/players-overview", "/api/v2/admin/chefs",
                "/api/admin/player-preview", "/api/v2/admin/archived-players"):
        return True
    if path.startswith("/api/v2/admin/consult-clients/"):
        return True
    bits = path.strip("/").split("/")
    return len(bits) == 5 and bits[:3] == ["api", "v2", "athletes"] and bits[4] in _ATHLETE_PARTS


def clients_level(c, user):
    """Clientes aparece a quem tem Consultas ou Acompanhamentos."""
    acc = access_of(c, user["id"])
    levels = [acc.get("consultas", "none"), acc.get("acompanhamentos", "none")]
    if all(v == "none" for v in levels):
        raise PermissionError("forbidden")
    return levels


def people_scope(c, user):
    """None = todas as pessoas; senão os perfis (athlete_id) que a conta vê em Clientes:
    os das suas clientes de consulta e os jogadores atribuídos (Equipa)."""
    consultas, acompanhamentos = clients_level(c, user)
    if consultas == "all" and acompanhamentos == "all":
        return None
    athletes = set()
    if consultas == "all":
        athletes |= {r["athlete_id"] for r in c.execute(
            "SELECT athlete_id FROM consult_clients WHERE athlete_id IS NOT NULL").fetchall()}
    elif consultas == "own":
        clients = own_consult_clients(c, user["id"])
        if clients:
            marks = ",".join("?" for _ in clients)
            athletes |= {r["athlete_id"] for r in c.execute(
                f"SELECT athlete_id FROM consult_clients WHERE id IN ({marks}) AND athlete_id IS NOT NULL",
                sorted(clients)).fetchall()}
    if acompanhamentos == "all":
        athletes |= {r["id"] for r in c.execute(
            "SELECT id FROM v2_athletes WHERE COALESCE(service_mode,'') NOT IN ('consulta','wellness')").fetchall()}
    elif acompanhamentos == "own":
        athletes |= set(own_athletes(c, user["id"]))
    return athletes


def _client_athlete(c, client_id):
    row = c.execute("SELECT athlete_id FROM consult_clients WHERE id=?", (client_id,)).fetchone()
    if not row:
        raise LookupError("not_found")
    return row["athlete_id"]


def _app_level(c, user):
    level = access_of(c, user["id"]).get("app", "none")
    if level == "none":
        raise PermissionError("forbidden")
    return level


def clients_guard(c, user, path, method, query, body):
    """Clientes e ficha para nutricionistas. Devolve (query, pessoas permitidas)."""
    people = people_scope(c, user)

    def need(athlete):
        if people is not None and athlete not in people:
            raise LookupError("not_found")

    if path == "/api/v2/admin/players-overview" and method == "GET":
        return query, people
    if path == "/api/v2/admin/chefs" and method == "GET":
        return query, people   # a rota devolve só os Chefs dos seus jogadores
    if path == "/api/admin/player-preview" and method == "POST":
        row = c.execute("SELECT athlete_id FROM v2_player_links WHERE user_id=?",
                        (str((body or {}).get("user_id") or ""),)).fetchone()
        if not row:
            raise LookupError("not_found")
        need(row["athlete_id"])   # «Entrar na app» (só leitura) das suas pessoas
        return query, people
    if path.startswith("/api/v2/athletes/"):
        bits = path.strip("/").split("/")
        athlete, part = bits[3], bits[4]
        need(athlete)
        if part in ("archive", "restore"):
            raise PermissionError("forbidden")
        if part in ("profile", "care-team", "microcycles", "access", "initial-language") and method == "GET":
            return query, people
        if part == "care-team":
            raise PermissionError("forbidden")   # a Equipa só é alterada por administradores
        if part == "profile" and method == "PUT":
            row = c.execute("SELECT service_mode FROM v2_athletes WHERE id=?", (athlete,)).fetchone()
            wanted = (body or {}).get("service_mode")
            if row and wanted and wanted != (row["service_mode"] or "") and access_of(c, user["id"]).get("criar") != "ambos":
                raise PermissionError("forbidden")   # mudar o tipo de cliente
            return query, people
        if part in ("access", "password-reset", "initial-language") and method in ("POST", "PUT"):
            _app_level(c, user)
            return query, people
        if part == "consult-profile" and method == "POST":
            area(c, user, "agenda")
            return query, people
        raise PermissionError("forbidden")
    # Clientes de consulta
    rest = path[len("/api/v2/admin/consult-clients"):].strip("/").split("/") if path != "/api/v2/admin/consult-clients" else []
    if not rest:
        if method == "GET":
            return query, people
        if method == "POST":
            if access_of(c, user["id"]).get("criar") not in ("consulta", "ambos"):
                raise PermissionError("forbidden")
            return query, people
        raise PermissionError("forbidden")
    if rest == ["link"]:
        return agenda_guard(c, user, path, method, query, body), people
    if rest[0] in ("unassigned", "birthdays"):
        raise PermissionError("forbidden")
    client = rest[0]
    try:
        clients = consult_scope(c, user)
    except PermissionError:
        clients = None
        need(_client_athlete(c, client))   # jogador atribuído com perfil de consulta
    else:
        require_client(clients, client)
    if len(rest) == 1 and method in ("GET", "PUT"):
        if method == "PUT" and "active_professional_id" in (body or {}):
            row = c.execute("SELECT active_professional_id FROM consult_clients WHERE id=?", (client,)).fetchone()
            if row and (body or {}).get("active_professional_id") != row["active_professional_id"]:
                raise PermissionError("forbidden")   # nutricionista responsável: só administradores
        return query, people
    if len(rest) == 2 and rest[1] == "confirm" and method == "POST":
        return query, people
    if len(rest) == 2 and rest[1] == "app" and method == "GET":
        return query, people
    if len(rest) == 2 and rest[1] == "app-access" and method == "POST":
        _app_level(c, user)
        return query, people
    if len(rest) >= 2 and rest[1] == "history-notes" and method in ("GET", "POST", "PUT", "DELETE"):
        return query, people
    raise PermissionError("forbidden")   # arquivar, juntar, eliminar, ligar perfis: administradores


def claim_new_client(c, athlete_id, user_id):
    """Cliente criada por uma nutricionista sem profissional na agenda: fica na Equipa dela."""
    import time as _time
    if c.execute("SELECT 1 FROM v2_client_team WHERE athlete_id=? AND is_primary=1", (athlete_id,)).fetchone():
        return
    c.execute("""INSERT INTO v2_client_team(athlete_id,member_id,is_primary,assigned_at,assigned_by)
        VALUES(?,?,1,?,?) ON CONFLICT(athlete_id,member_id) DO UPDATE SET is_primary=1""",
              (athlete_id, user_id, int(_time.time()), user_id))


def visible_clients(c, user_id):
    """Clientes de consulta da nutricionista (para a lista de Clientes)."""
    if access_of(c, user_id).get("consultas", "none") == "all":
        return {r["id"] for r in c.execute("SELECT id FROM consult_clients").fetchall()}
    if access_of(c, user_id).get("consultas", "none") == "own":
        return set(own_consult_clients(c, user_id))
    return set()


# ---------- Planeamento (parte 2g): acompanhamentos, planeamento, formulários e mensagens ----------

_LIBRARIES = ("/api/v2/food-library", "/api/v2/supplement-library", "/api/v2/dishes", "/api/v2/recipes")


def is_planning_path(path):
    bits = path.strip("/").split("/")
    if path.startswith("/api/v2/athletes/") and len(bits) >= 5 and bits[4] != "photo":
        return True   # a fotografia tem a sua própria verificação (can_see_athlete)
    if path == "/api/v2/admin/chef-activity" or path.startswith("/api/v2/admin/chat"):
        return True
    return any(path == p or path.startswith(p + "/") for p in _LIBRARIES)


def planning_athletes(c, user):
    """None = todos os jogadores; senão os atribuídos (Equipa)."""
    level = area(c, user, "planeamento")
    if level in (None, "all"):
        return None
    return set(own_athletes(c, user["id"]))


def planning_guard(c, user, path, method, query, body):
    """Planeamento dos jogadores atribuídos. Devolve o conjunto de jogadores permitidos."""
    if any(path == p or path.startswith(p + "/") for p in _LIBRARIES):
        library_guard(c, user, path, method)
        return None
    if path.startswith("/api/v2/admin/chat"):
        area(c, user, "mensagens")
        return planning_athletes_or_people(c, user)
    allowed = planning_athletes(c, user)

    def need(athlete):
        if allowed is not None and athlete not in allowed:
            raise LookupError("not_found")

    if path == "/api/v2/admin/chef-activity":
        if method != "GET":
            raise PermissionError("forbidden")
        athlete = (query.get("athlete_id") or [None])[0]
        if athlete is None:
            raise PermissionError("forbidden")   # pendentes de todos: só administradores
        need(athlete)
        return allowed
    bits = path.strip("/").split("/")
    need(bits[3])
    if bits[4] in ("archive", "restore", "access", "password-reset", "care-team", "consult-profile",
                   "initial-language"):
        raise PermissionError("forbidden")   # conta e Equipa: tratadas em Clientes
    return allowed


def planning_athletes_or_people(c, user):
    try:
        return planning_athletes(c, user)
    except PermissionError:
        return set(own_athletes(c, user["id"]))


_LIBRARY_ADMIN_ONLY = ("import", "transfer", "bulk", "export", "audit")


def library_guard(c, user, path, method):
    """Bibliotecas partilhadas (alimentos, suplementos, pratos, receitas), 18/12/2026: quem tem
    Planeamento ou Planos vê, adiciona e edita — fica disponível para toda a equipa. Eliminar e
    operações em lote (importar, transferir, exportar, auditorias) continuam com os administradores."""
    try:
        planning_athletes(c, user)
    except PermissionError:
        plan_athletes(c, user)
    if any(word in path for word in _LIBRARY_ADMIN_ONLY):
        raise PermissionError("forbidden")
    if method == "GET":
        return
    if method == "DELETE":
        raise PermissionError("forbidden")
    if method not in ("POST", "PUT", "PATCH"):
        raise PermissionError("forbidden")


# ---------- Início (parte 2h) ----------

HOME_PATHS = ("/api/v2/admin/dashboard", "/api/v2/admin/dashboard/activity", "/api/v2/admin/work/events",
              "/api/v2/admin/work/admins", "/api/v2/admin/consult-clients/birthdays")


def is_home_path(path):
    return path in HOME_PATHS


def home_scope(c, user):
    """Pessoas que a nutricionista vê no Início: as de Clientes e os jogadores do Planeamento."""
    scopes = []
    for fn in (people_scope, planning_athletes):
        try:
            scopes.append(fn(c, user))
        except PermissionError:
            pass
    if any(s is None for s in scopes) and scopes:
        return None
    return set().union(*scopes) if scopes else set()


def home_guard(c, user, path, method):
    """Início das nutricionistas: só leitura; reuniões internas da equipa visíveis a todas."""
    if method != "GET":
        raise PermissionError("forbidden")   # criar e editar reuniões: administradores
    if all(v in ("none", None) for k, v in access_of(c, user["id"]).items() if k != "criar"):
        raise PermissionError("forbidden")   # conta ainda sem nenhuma zona aberta
    return home_scope(c, user)
