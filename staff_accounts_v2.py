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
OPEN_PREFIXES = ()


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
    for r in rows:
        item = {"id": r["id"], "name": r["name"], "email": r["email"], "role": r["role"],
                "active": bool(r["active"]), "activated": bool(r["activated"]),
                "professional_id": links.get(r["id"])}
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
