"""Equipa da cliente (backoffice). Desde 17/12/2026 é a única atribuição:
- nutricionista responsável + profissionais adicionais;
- um membro é uma conta do backoffice (id da conta) ou uma profissional da agenda
  ("p:<id da profissional>"); uma profissional ligada a uma conta conta como essa conta;
- nas clientes de Consulta, a responsável é a «nutricionista das consultas»
  (consult_clients.active_professional_id) — as duas ficam sempre iguais.
A tabela antiga v2_athlete_care_team mantém-se (só leitura, para a migração)."""
import time

PREFIX = "p:"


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
    # Equipa nova: membro = conta ou profissional da agenda.
    c.execute("""CREATE TABLE IF NOT EXISTS v2_client_team (
        athlete_id TEXT NOT NULL,
        member_id TEXT NOT NULL,
        is_primary INTEGER NOT NULL CHECK(is_primary IN (0,1)),
        assigned_at BIGINT NOT NULL,
        assigned_by TEXT NOT NULL,
        PRIMARY KEY(athlete_id,member_id)
    )""")
    c.execute("""CREATE UNIQUE INDEX IF NOT EXISTS v2_client_team_primary
        ON v2_client_team(athlete_id) WHERE is_primary=1""")
    c.execute("CREATE INDEX IF NOT EXISTS v2_client_team_member ON v2_client_team(member_id,athlete_id)")
    # Profissional da agenda ↔ conta do backoffice (uma para uma).
    c.execute("""CREATE TABLE IF NOT EXISTS v2_professional_accounts (
        professional_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL UNIQUE,
        linked_at BIGINT NOT NULL,
        linked_by TEXT NOT NULL
    )""")
    c.execute("CREATE TABLE IF NOT EXISTS v2_client_team_migrations (key TEXT PRIMARY KEY, done_at BIGINT NOT NULL)")
    _migrate(c)


def _has_table(c, name):
    if hasattr(c, "conn"):
        return bool(c.execute("SELECT 1 FROM information_schema.tables WHERE table_schema=current_schema() AND table_name=?",
                              (name,)).fetchone())
    return bool(c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (name,)).fetchone())


def _migrate(c):
    """Uma só vez: copia a equipa antiga e põe a nutricionista das consultas como responsável."""
    if c.execute("SELECT 1 FROM v2_client_team_migrations WHERE key='from_care_team'").fetchone():
        return
    now = int(time.time())
    for r in c.execute("SELECT athlete_id,staff_id,is_primary,assigned_at,assigned_by FROM v2_athlete_care_team").fetchall():
        if not c.execute("SELECT 1 FROM v2_client_team WHERE athlete_id=? AND member_id=?",
                         (r["athlete_id"], r["staff_id"])).fetchone():
            c.execute("""INSERT INTO v2_client_team(athlete_id,member_id,is_primary,assigned_at,assigned_by)
                VALUES(?,?,?,?,?)""", (r["athlete_id"], r["staff_id"], r["is_primary"], r["assigned_at"], r["assigned_by"]))
    c.execute("INSERT INTO v2_client_team_migrations(key,done_at) VALUES('from_care_team',?)", (now,))


def migrate_consult(c):
    """Uma só vez, depois das tabelas da Consulta: a nutricionista das consultas passa a responsável."""
    if c.execute("SELECT 1 FROM v2_client_team_migrations WHERE key='consult_primary'").fetchone():
        return
    now = int(time.time())
    for r in c.execute("""SELECT athlete_id,active_professional_id FROM consult_clients
            WHERE athlete_id IS NOT NULL AND active_professional_id IS NOT NULL
              AND active_professional_id<>'' AND merged_into IS NULL""").fetchall():
        _consult_primary(c, r["athlete_id"], PREFIX + r["active_professional_id"], "system", now)
    c.execute("INSERT INTO v2_client_team_migrations(key,done_at) VALUES('consult_primary',?)", (now,))
    auto_link_by_email(c)


def auto_link_by_email(c):
    """Uma só vez: profissional da agenda e conta de administrador com o mesmo email são a mesma pessoa."""
    if c.execute("SELECT 1 FROM v2_client_team_migrations WHERE key='auto_link_email'").fetchone():
        return
    now = int(time.time())
    if _has_table(c, "appt_professionals"):
        linked_p, linked_u = set(_links(c)), set(_links(c).values())
        for p in c.execute("SELECT id,email FROM appt_professionals WHERE email IS NOT NULL AND email<>''").fetchall():
            users = c.execute("SELECT id FROM users WHERE role='admin' AND active=1 AND lower(email)=lower(?)",
                              (p["email"],)).fetchall()
            if len(users) == 1 and p["id"] not in linked_p and users[0]["id"] not in linked_u:
                link(c, users[0]["id"], {"professional_id": p["id"], "user_id": users[0]["id"]})
                linked_p.add(p["id"]); linked_u.add(users[0]["id"])
    c.execute("INSERT INTO v2_client_team_migrations(key,done_at) VALUES('auto_link_email',?)", (now,))


def _admin(c, actor):
    if not c.execute("SELECT 1 FROM users WHERE id=? AND role='admin' AND active=1", (actor,)).fetchone():
        raise PermissionError("forbidden")


def _links(c):
    """{professional_id: user_id}"""
    return {r["professional_id"]: r["user_id"] for r in c.execute(
        "SELECT professional_id,user_id FROM v2_professional_accounts").fetchall()}


def _professionals(c):
    if not _has_table(c, "appt_professionals"):
        return []
    return [dict(r) for r in c.execute("SELECT id,name,active FROM appt_professionals ORDER BY name,id").fetchall()]


def _options(c):
    """Quem pode ser atribuída: profissionais ativas da agenda e contas de administrador
    que ainda não estão ligadas a uma profissional."""
    links = _links(c)
    linked_users = set(links.values())
    out = [{"id": PREFIX + p["id"], "name": p["name"], "kind": "professional", "user_id": links.get(p["id"])}
           for p in _professionals(c) if p["active"]]
    # Uma conta de administrador com o mesmo nome de uma profissional ativa é a mesma pessoa:
    # aparece só uma vez (como profissional), mesmo que a ligação ainda não tenha sido feita.
    taken = {" ".join((o["name"] or "").split()).casefold() for o in out}
    out += [{"id": r["id"], "name": r["name"] or "", "kind": "account", "user_id": r["id"]}
            for r in c.execute("SELECT id,name FROM users WHERE role='admin' AND active=1 ORDER BY name,id").fetchall()
            if r["id"] not in linked_users and " ".join((r["name"] or "").split()).casefold() not in taken]
    return out


def _names(c):
    names = {PREFIX + p["id"]: p["name"] + ("" if p["active"] else " (inativa)") for p in _professionals(c)}
    for r in c.execute("SELECT id,name,active FROM users WHERE role='admin'").fetchall():
        names.setdefault(r["id"], (r["name"] or "") + ("" if r["active"] else " (inativo)"))
    return names


def identities(c, actor):
    """Os membros que representam esta conta: a própria conta e a profissional ligada."""
    ids = {actor}
    ids |= {PREFIX + pid for pid, uid in _links(c).items() if uid == actor}
    return ids


def mine(c, actor):
    _admin(c, actor)
    ids = sorted(identities(c, actor))
    marks = ",".join("?" for _ in ids)
    return {r["athlete_id"] for r in c.execute(f"""SELECT t.athlete_id
        FROM v2_client_team t JOIN v2_athletes a ON a.id=t.athlete_id
        WHERE t.member_id IN ({marks}) AND a.archived_at IS NULL""", ids).fetchall()}


def get(c, athlete, actor, read_only=False):
    # read_only: leitura pela ficha de uma nutricionista (já verificada por staff_accounts_v2).
    if not read_only:
        _admin(c, actor)
    if not c.execute("SELECT 1 FROM v2_athletes WHERE id=? AND archived_at IS NULL", (athlete,)).fetchone():
        raise LookupError("not_found")
    names = _names(c)
    rows = [dict(r) for r in c.execute("""SELECT member_id,is_primary FROM v2_client_team
        WHERE athlete_id=? ORDER BY is_primary DESC,member_id""", (athlete,)).fetchall()]
    members = [{"staff_id": r["member_id"], "is_primary": r["is_primary"],
                "name": (names.get(r["member_id"]) or "Profissional").replace(" (inativa)", "").replace(" (inativo)", ""),
                "active": int(not (names.get(r["member_id"]) or "").endswith(("(inativa)", "(inativo)")))}
               for r in rows]
    members.sort(key=lambda m: (-m["is_primary"], m["name"], m["staff_id"]))
    return {"primary_id": next((m["staff_id"] for m in members if m["is_primary"]), None),
            "additional_ids": [m["staff_id"] for m in members if not m["is_primary"]],
            "members": members, "professionals": [{"id": o["id"], "name": o["name"]} for o in _options(c)]}


def _write(c, athlete, primary, extra, actor, now=None):
    now = now or int(time.time())
    c.execute("DELETE FROM v2_client_team WHERE athlete_id=?", (athlete,))
    for member in ([primary] if primary else []) + [x for x in extra if x != primary]:
        c.execute("""INSERT INTO v2_client_team(athlete_id,member_id,is_primary,assigned_at,assigned_by)
            VALUES(?,?,?,?,?)""", (athlete, member, int(member == primary), now, actor))


def save(c, athlete, actor, body):
    _admin(c, actor)
    if hasattr(c, "conn"):
        c.execute("SELECT id FROM v2_athletes WHERE id=? FOR UPDATE", (athlete,)).fetchone()
    current = get(c, athlete, actor)
    if not isinstance(body, dict) or set(body) != {"primary_id", "additional_ids", "expected_primary_id", "expected_additional_ids"}:
        raise ValueError("invalid_team")
    primary = body["primary_id"]
    extra = body["additional_ids"]
    if ((primary is not None and (not isinstance(primary, str) or not primary))
            or not isinstance(extra, list) or len(extra) > 30
            or any(not isinstance(s, str) or not s for s in extra)
            or len(set(extra)) != len(extra) or primary in extra or (extra and not primary)):
        raise ValueError("invalid_team")
    if body["expected_primary_id"] != current["primary_id"] or body["expected_additional_ids"] != current["additional_ids"]:
        raise RuntimeError("team_changed")
    valid = {p["id"] for p in current["professionals"]}
    requested = ([primary] if primary else []) + extra
    # Quem já está na equipa pode ficar, mesmo que entretanto tenha sido desativada.
    if not set(requested) <= (valid | {m["staff_id"] for m in current["members"]}):
        raise ValueError("invalid_professional")
    if primary == current["primary_id"] and set(extra) == set(current["additional_ids"]):
        return current
    _write(c, athlete, primary, extra, actor)
    _to_consult(c, athlete, primary, actor)
    return get(c, athlete, actor)


def _to_consult(c, athlete, primary, actor):
    """Responsável da equipa → nutricionista das consultas (mesma pessoa)."""
    if not _has_table(c, "consult_clients"):
        return
    pid = None
    if primary and primary.startswith(PREFIX):
        pid = primary[len(PREFIX):]
    elif primary:
        pid = next((p for p, u in _links(c).items() if u == primary), None)
        if pid is None:
            return  # conta sem profissional da agenda: a nutricionista das consultas fica como está
    try:
        c.execute("""UPDATE consult_clients SET active_professional_id=?,version=version+1,updated_by=?,updated_at=?
            WHERE athlete_id=? AND merged_into IS NULL AND COALESCE(active_professional_id,'')<>COALESCE(?,'')""",
                  (pid, actor, int(time.time()), athlete, pid))
    except Exception:
        pass


def _consult_primary(c, athlete, member, actor, now=None):
    rows = {r["member_id"]: r["is_primary"] for r in c.execute(
        "SELECT member_id,is_primary FROM v2_client_team WHERE athlete_id=?", (athlete,)).fetchall()}
    current = next((m for m, p in rows.items() if p), None)
    if current == member:
        return
    # A responsável anterior fica como adicional: não perde o acesso sem alguém decidir.
    extra = [m for m in rows if m != member]
    _write(c, athlete, member, extra, actor, now)


def from_consult(c, client_id, actor="system"):
    """Nutricionista das consultas → responsável da equipa (chamado quando muda na Consulta)."""
    row = c.execute("SELECT athlete_id,active_professional_id,merged_into FROM consult_clients WHERE id=?",
                    (client_id,)).fetchone()
    if not row or not row["athlete_id"] or row["merged_into"] or not row["active_professional_id"]:
        return
    member = PREFIX + row["active_professional_id"]
    user = _links(c).get(row["active_professional_id"])
    rows = {r["member_id"] for r in c.execute("SELECT member_id FROM v2_client_team WHERE athlete_id=?",
                                                (row["athlete_id"],)).fetchall()}
    if user and user in rows:
        # A conta já está na equipa: passa a ser representada pela profissional.
        c.execute("DELETE FROM v2_client_team WHERE athlete_id=? AND member_id=?", (row["athlete_id"], user))
    _consult_primary(c, row["athlete_id"], member, actor)


# ---------- Definições › Equipa: ligar profissionais da agenda às contas ----------

def links_view(c, actor):
    _admin(c, actor)
    links = _links(c)
    accounts = [dict(r) for r in c.execute(
        "SELECT id,name,email,role FROM users WHERE role IN ('admin','nutritionist') AND active=1 ORDER BY name,id").fetchall()]
    return {"professionals": [{"id": p["id"], "name": p["name"], "active": bool(p["active"]),
                               "user_id": links.get(p["id"])} for p in _professionals(c)],
            "accounts": accounts}


def link(c, actor, body):
    """Liga (ou desliga, com user_id null) uma profissional da agenda a uma conta."""
    _admin(c, actor)
    if not isinstance(body, dict) or set(body) != {"professional_id", "user_id"}:
        raise ValueError("invalid_link")
    pid, uid = body["professional_id"], body["user_id"]
    if not isinstance(pid, str) or not any(p["id"] == pid for p in _professionals(c)):
        raise LookupError("professional_not_found")
    if uid is not None and (not isinstance(uid, str) or not c.execute(
            "SELECT 1 FROM users WHERE id=? AND role IN ('admin','nutritionist') AND active=1", (uid,)).fetchone()):
        raise ValueError("invalid_account")
    c.execute("DELETE FROM v2_professional_accounts WHERE professional_id=?", (pid,))
    if uid is not None:
        c.execute("DELETE FROM v2_professional_accounts WHERE user_id=?", (uid,))
        c.execute("INSERT INTO v2_professional_accounts(professional_id,user_id,linked_at,linked_by) VALUES(?,?,?,?)",
                  (pid, uid, int(time.time()), actor))
        # A mesma pessoa: onde a conta estava na equipa, passa a estar a profissional.
        member = PREFIX + pid
        for r in c.execute("SELECT athlete_id,is_primary FROM v2_client_team WHERE member_id=?", (uid,)).fetchall():
            has = c.execute("SELECT is_primary FROM v2_client_team WHERE athlete_id=? AND member_id=?",
                            (r["athlete_id"], member)).fetchone()
            if has:
                if r["is_primary"] and not has["is_primary"]:
                    c.execute("UPDATE v2_client_team SET is_primary=0 WHERE athlete_id=? AND member_id=?", (r["athlete_id"], uid))
                    c.execute("UPDATE v2_client_team SET is_primary=1 WHERE athlete_id=? AND member_id=?", (r["athlete_id"], member))
                c.execute("DELETE FROM v2_client_team WHERE athlete_id=? AND member_id=?", (r["athlete_id"], uid))
            else:
                c.execute("UPDATE v2_client_team SET member_id=? WHERE athlete_id=? AND member_id=?",
                          (member, r["athlete_id"], uid))
    return links_view(c, actor)


def filter_dashboard(result, allowed, activity=False):
    if activity:
        for key in ("games", "events", "birthdays"):
            result[key] = [r for r in result.get(key, []) if r["athlete_id"] in allowed]
    else:
        result["players"] = [r for r in result["players"] if r["id"] in allowed]
        for key, rows in result["today_events"].items():
            result["today_events"][key] = [r for r in rows if r["athlete_id"] in allowed]
    return result
