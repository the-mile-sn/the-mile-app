"""Consultas: registo de cada consulta (Nota e Fecho) sobre as marcações já existentes.

Aditivo: só cria a tabela consult_sessions. Lê marcações (internas e pagas no
site) e perfis de clientes de consulta; nunca altera marcações, pagamentos nem
perfis. Uma consulta fechada fica só de leitura.
"""
import json
import time
import uuid
from datetime import date, timedelta

from appointments_catalog_v2 import ORG_ID
import consult_clients_v2 as clients
import body_comp_v2 as body
import body_assessments_v2 as assessments
import consult_forms_v2 as forms

INDICATORS = ("adherence", "energy", "sleep", "digestion", "hunger", "hydration")
REVIEW = ("done", "partial", "no")
DIFFICULTIES = ("time", "night_hunger", "late_training", "travel", "weekends", "eating_out", "cooking", "cravings")
JSON_FIELDS = {"review_json": "review", "difficulties_json": "difficulties",
               "materials_json": "materials", "meal_notes_json": "meal_notes"}
NEXT_ACTIONS = ("", "link", "book")
TEXT_LIMIT = 6000


def initialize(c):
    c.executescript("""
    CREATE TABLE IF NOT EXISTS consult_sessions (
        id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL,
        client_id TEXT NOT NULL,
        booking_kind TEXT NOT NULL CHECK(booking_kind IN ('manual','shopify')),
        booking_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')),
        note_text TEXT NOT NULL DEFAULT '',
        indicators_json TEXT NOT NULL DEFAULT '{}',
        internal_note TEXT NOT NULL DEFAULT '',
        plan_changes TEXT NOT NULL DEFAULT '',
        objectives_json TEXT NOT NULL DEFAULT '[]',
        next_weeks INTEGER,
        next_action TEXT NOT NULL DEFAULT '',
        version INTEGER NOT NULL DEFAULT 1 CHECK(version > 0),
        created_by TEXT,
        updated_by TEXT,
        closed_by TEXT,
        closed_at BIGINT,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL,
        UNIQUE(org_id, booking_kind, booking_id)
    );
    CREATE INDEX IF NOT EXISTS consult_sessions_by_client
        ON consult_sessions(org_id, client_id, created_at);

    """)
    # Consulta reaberta para corrigir depois de fechada (10/12/2026): só uma coluna nova e vazia.
    if "edited_at" not in _columns(c, "consult_sessions"):
        c.execute("ALTER TABLE consult_sessions ADD COLUMN edited_at BIGINT")
    # Fase 3 (10/12/2026): ponto de situação dos objetivos, dificuldades, materiais e notas por
    # refeição do plano. Colunas novas, vazias por omissão; nada do que existe muda.
    _merge_internal_notes(c)
    # Notas da consulta aplicadas em Planos (visto): tabela à parte, não mexe na versão da sessão.
    c.execute("""CREATE TABLE IF NOT EXISTS consult_plan_applied (
        session_id TEXT NOT NULL, item_key TEXT NOT NULL, applied_at BIGINT NOT NULL, applied_by TEXT,
        PRIMARY KEY(session_id, item_key))""")
    have = _columns(c, "consult_sessions")
    for col, default in (("review_json", "'{}'"), ("difficulties_json", "'{}'"),
                         ("materials_json", "'[]'"), ("meal_notes_json", "'{}'")):
        if col not in have:
            c.execute(f"ALTER TABLE consult_sessions ADD COLUMN {col} TEXT NOT NULL DEFAULT {default}")
    # Perfis «por confirmar» com que a equipa já trabalhou passam a confirmados (16/12/2026).
    import consult_clients_v2
    consult_clients_v2.confirm_worked_on(c)


def _columns(c, table):
    if hasattr(c, "conn"):
        rows = c.execute("SELECT column_name FROM information_schema.columns "
                         "WHERE table_schema=current_schema() AND table_name=?", (table,)).fetchall()
        return {r["column_name"] for r in rows}
    return {r["name"] for r in c.execute("PRAGMA table_info(" + table + ")").fetchall()}


def _basics(c, client_id, org_id):
    row = c.execute("""SELECT sex,birth_date,height_cm,ethnicity,arm_point_cm,thigh_point_cm FROM consult_clients
        WHERE org_id=? AND id=?""", (org_id, client_id)).fetchone()
    return dict(row) if row else {"sex": "", "birth_date": "", "height_cm": None, "ethnicity": "none",
                                  "arm_point_cm": None, "thigh_point_cm": None}


def save_assessment(c, session_id, payload, actor, org_id=ORG_ID, now=None):
    """Grava as medições da avaliação desta consulta na tabela comum das Avaliações."""
    if not isinstance(payload, dict):
        raise ValueError("invalid_request")
    row = c.execute("SELECT * FROM consult_sessions WHERE org_id=? AND id=?",
                    (org_id, session_id)).fetchone()
    if not row:
        raise LookupError("session_not_found")
    if row["status"] == "closed":
        raise ValueError("session_closed")
    b = _linked_booking(c, row["booking_kind"], row["booking_id"], org_id)
    return assessments.save_for_session(c, row, b["day"], payload, actor, org_id, now)


def _hhmm(minutes):
    return "%02d:%02d" % divmod(int(minutes), 60)


def _linked_bookings(c, org_id, client_id=None):
    """Marcações ligadas a perfis (internas agendadas + pagas no site)."""
    extra = " AND l.client_id=?" if client_id else ""
    args = (org_id, client_id) if client_id else (org_id,)
    manual = c.execute(f"""SELECT l.client_id,'manual' AS kind,b.id,b.day,b.start_minute,b.end_minute,
            b.mode,s.name AS service_name,p.name AS professional_name,b.professional_id,b.service_id
        FROM consult_client_bookings l
        JOIN appt_bookings b ON b.org_id=l.org_id AND b.id=l.booking_id
        JOIN appt_services s ON s.org_id=b.org_id AND s.id=b.service_id
        JOIN appt_professionals p ON p.org_id=b.org_id AND p.id=b.professional_id
        WHERE l.org_id=? AND l.booking_kind='manual' AND b.status='scheduled'{extra}""", args).fetchall()
    paid = c.execute(f"""SELECT l.client_id,'shopify' AS kind,h.id,h.day,h.start_minute,h.end_minute,
            h.mode,s.name AS service_name,p.name AS professional_name,h.professional_id,h.service_id
        FROM consult_client_bookings l
        JOIN appt_checkout_holds h ON h.org_id=l.org_id AND h.id=l.booking_id
        JOIN appt_services s ON s.org_id=h.org_id AND s.id=h.service_id
        JOIN appt_professionals p ON p.org_id=h.org_id AND p.id=h.professional_id
        WHERE l.org_id=? AND l.booking_kind='shopify' AND h.status='confirmed'{extra}""", args).fetchall()
    out = [dict(r) for r in list(manual) + list(paid)]
    # Tipo corrigido à mão na agenda/consulta (16/12/2026) prevalece sobre o nome do serviço.
    try:
        import appointments_bookings_v2 as bookings_v2
        fixed = bookings_v2.visit_kind_overrides(c, org_id, [b["id"] for b in out])
    except Exception:
        fixed = {}
    for b in out:
        b["first_visit"] = fixed.get((b["kind"], b["id"]), _first_visit(b["service_name"]))
        b["first_visit_changed"] = (b["kind"], b["id"]) in fixed
    return out


def _sessions_by_booking(c, org_id, client_id=None):
    extra = " AND client_id=?" if client_id else ""
    args = (org_id, client_id) if client_id else (org_id,)
    rows = c.execute(f"SELECT * FROM consult_sessions WHERE org_id=?{extra}", args).fetchall()
    return {(r["booking_kind"], r["booking_id"]): dict(r) for r in rows}


def _followup_service(c, service_id, org_id=ORG_ID):
    """Serviço da próxima consulta: a variante de seguimento quando existe (ex.: …-first → …-followup)."""
    if not service_id:
        return None
    if service_id.endswith("-first"):
        candidate = service_id[:-len("-first")] + "-followup"
        if c.execute("SELECT 1 FROM appt_services WHERE org_id=? AND id=? AND active=1", (org_id, candidate)).fetchone():
            return candidate
    return service_id


def _first_visit(service_name):
    name = (service_name or "").lower()
    return "primeira" in name


def _item(b, names, session):
    return {
        "client_id": b["client_id"], "client_name": names.get(b["client_id"], ""),
        "kind": b["kind"], "booking_id": b["id"], "date": b["day"],
        "start": _hhmm(b["start_minute"]), "end": _hhmm(b["end_minute"]),
        "mode": b["mode"], "service_name": b["service_name"],
        "professional_name": b["professional_name"], "professional_id": b["professional_id"],
        "service_id": b.get("service_id"),
        "first_visit": b["first_visit"] if "first_visit" in b else _first_visit(b["service_name"]),
        "first_visit_changed": bool(b.get("first_visit_changed")),
        "session_id": session["id"] if session else None,
        "session_status": session["status"] if session else None,
    }


def booking_client(c, kind, booking_id, org_id=ORG_ID):
    return _linked_booking(c, kind, booking_id, org_id)["client_id"]


def session_client(c, session_id, org_id=ORG_ID):
    row = c.execute("SELECT client_id FROM consult_sessions WHERE org_id=? AND id=?", (org_id, session_id)).fetchone()
    if not row:
        raise LookupError("not_found")
    return row["client_id"]


def athlete_client(c, athlete_id, org_id=ORG_ID):
    row = c.execute("SELECT id FROM consult_clients WHERE org_id=? AND athlete_id=? AND merged_into IS NULL",
                    (org_id, athlete_id)).fetchone()
    if not row:
        raise LookupError("not_found")
    return row["id"]


def workspace(c, today=None, org_id=ORG_ID, allowed=None):
    """Listas da página Consultas: Hoje, Por tratar, Próximos dias e Todos.
    allowed: conjunto de clientes que a conta pode ver (None = todas)."""
    today = today or date.today()
    iso = today.isoformat()
    soon = (today + timedelta(days=14)).isoformat()
    since = (today - timedelta(days=90)).isoformat()
    names = {r["id"]: r["name"] for r in c.execute(
        "SELECT id,name FROM consult_clients WHERE org_id=?", (org_id,)).fetchall()}
    sessions = _sessions_by_booking(c, org_id)
    out = {"today": [], "pending": [], "upcoming": []}
    for b in _linked_bookings(c, org_id):
        if allowed is not None and b["client_id"] not in allowed:
            continue
        s = sessions.get((b["kind"], b["id"]))
        item = _item(b, names, s)
        if b["day"] == iso:
            out["today"].append(item)
        elif since <= b["day"] < iso and not (s and s["status"] == "closed"):
            out["pending"].append(item)
        elif iso < b["day"] <= soon:
            out["upcoming"].append(item)
    for key in out:
        out[key].sort(key=lambda x: (x["date"], x["start"]), reverse=(key == "pending"))
    out["clients"] = [r for r in clients.list_clients(c, "", "active", org_id, iso)["clients"]
                      if allowed is None or r["id"] in allowed]
    _attach_photos(c, out["clients"], org_id)
    out["date"] = iso
    return out


def _attach_photos(c, rows, org_id=ORG_ID):
    """Fotografia (miniatura) de cada cliente de consulta, quando existe (17/12/2026)."""
    try:
        import consult_app_link_v2
        link = {r["id"]: r["athlete_id"] for r in c.execute(
            "SELECT id,athlete_id FROM consult_clients WHERE org_id=? AND athlete_id IS NOT NULL", (org_id,)).fetchall()}
        urls = consult_app_link_v2.photo_urls(c, set(link.values()))
    except Exception:
        link, urls = {}, {}
    for r in rows:
        r["photo_url"] = urls.get(link.get(r["id"]), "")
    return rows


def _public(s):
    if not s:
        return None
    data = dict(s)
    data["indicators"] = json.loads(data.pop("indicators_json") or "{}")
    data["objectives"] = json.loads(data.pop("objectives_json") or "[]")
    for col, key in JSON_FIELDS.items():
        empty = "[]" if key == "materials" else "{}"
        data[key] = json.loads(data.pop(col, None) or empty)
    return data


def client_view(c, client_id, today=None, org_id=ORG_ID):
    """Ficha do cliente na página Consultas: perfil, consultas e percurso."""
    today = today or date.today()
    profile = clients.get_client(c, client_id, org_id, today.isoformat())
    _attach_photos(c, [profile], org_id)
    sessions = _sessions_by_booking(c, org_id, client_id)
    bookings = sorted(_linked_bookings(c, org_id, client_id), key=lambda b: (b["day"], b["start_minute"]))
    names = {client_id: profile.get("name", "")}
    items = [_item(b, names, sessions.get((b["kind"], b["id"]))) for b in bookings]
    iso = today.isoformat()
    upcoming = [i for i in items if i["date"] >= iso and i["session_status"] != "closed"]
    # Consultas de dias anteriores ainda por fechar: têm de continuar acessíveis na ficha.
    pending = [i for i in reversed(items) if i["date"] < iso and i["session_status"] != "closed"]
    history = []
    for i in reversed(items):
        s = sessions.get((i["kind"], i["booking_id"]))
        if s and s["status"] == "closed":
            p = _public(s)
            history.append({**i, "note_text": p["note_text"], "objectives": p["objectives"],
                            "plan_changes": p["plan_changes"], "indicators": p["indicators"],
                            "closed_at": p["closed_at"], "edited_at": p.get("edited_at"),
                            "next_weeks": p.get("next_weeks"), "internal_note": p.get("internal_note", "")})
    _, series = assessments.history(c, assessments.resolve_person(c, "c:" + client_id, org_id), org_id)
    trend = [{"date": a["assessed_on"], "weight_kg": a["measures"].get("weight_kg"),
              "fat_pct": a["results"].get("fat_pct"), "muscle_kg": a["results"].get("muscle_kg"),
              "bmi": a["results"].get("bmi"), "waist_cm": a["measures"].get("waist"),
              "sum8": a["results"].get("sum8"), "smi": a["results"].get("smi")}
             for a in series]
    return {"profile": profile, "assessments": trend, "form": forms.for_client(c, client_id, org_id), "next": upcoming[0] if upcoming else None,
            "upcoming": upcoming, "pending": pending, "history": history,
            "total": len(items), "closed": len(history)}


def _linked_booking(c, kind, booking_id, org_id):
    if kind not in ("manual", "shopify") or not isinstance(booking_id, str) or len(booking_id) > 70:
        raise ValueError("invalid_booking")
    row = c.execute("""SELECT client_id FROM consult_client_bookings
        WHERE org_id=? AND booking_kind=? AND booking_id=?""", (org_id, kind, booking_id)).fetchone()
    if not row:
        raise LookupError("booking_not_linked")
    found = [b for b in _linked_bookings(c, org_id, row["client_id"])
             if b["kind"] == kind and b["id"] == booking_id]
    if not found:
        raise LookupError("booking_not_found")
    return found[0]


def start(c, kind, booking_id, actor, org_id=ORG_ID, now=None):
    """Abre (ou retoma) o registo da consulta desta marcação."""
    now = now or int(time.time())
    b = _linked_booking(c, kind, booking_id, org_id)
    existing = c.execute("""SELECT * FROM consult_sessions
        WHERE org_id=? AND booking_kind=? AND booking_id=?""", (org_id, kind, booking_id)).fetchone()
    if not existing:
        c.execute("""INSERT INTO consult_sessions
            (id,org_id,client_id,booking_kind,booking_id,created_by,updated_by,created_at,updated_at)
            VALUES(?,?,?,?,?,?,?,?,?)
            ON CONFLICT(org_id,booking_kind,booking_id) DO NOTHING""",
                  (uuid.uuid4().hex, org_id, b["client_id"], kind, booking_id, actor, actor, now, now))
    return session(c, kind, booking_id, org_id)


def session(c, kind, booking_id, org_id=ORG_ID):
    b = _linked_booking(c, kind, booking_id, org_id)
    row = c.execute("""SELECT * FROM consult_sessions
        WHERE org_id=? AND booking_kind=? AND booking_id=?""", (org_id, kind, booking_id)).fetchone()
    previous = c.execute("""SELECT * FROM consult_sessions
        WHERE org_id=? AND client_id=? AND status='closed' AND NOT (booking_kind=? AND booking_id=?)
        ORDER BY closed_at DESC LIMIT 1""", (org_id, b["client_id"], kind, booking_id)).fetchone()
    client = c.execute("SELECT name,notes,email,phone FROM consult_clients WHERE org_id=? AND id=?",
                       (org_id, b["client_id"])).fetchone()
    names = {b["client_id"]: client["name"] if client else ""}
    basics = _basics(c, b["client_id"], org_id)
    assessment = assessments.for_session(c, row["id"]) if row else None
    prev_assessment = assessments.previous_for_client(c, b["client_id"], assessment["id"] if assessment else None, org_id)
    age = body.age_on(basics.get("birth_date"), b["day"])
    person = assessments.profile(c, assessments.resolve_person(c, "c:" + b["client_id"], org_id), org_id)
    return {"booking": _item(b, names, row), "session": _public(row), "previous": _public(previous),
            "profile_notes": client["notes"] if client else "",
            "contact": {"name": client["name"], "email": client["email"], "phone": client["phone"]} if client else None,
            "followup_service_id": _followup_service(c, b.get("service_id"), org_id),
            "client": {**basics, "age": age},
            "assessment": assessment,
            "previous_assessment": prev_assessment,
            "default_equation": person["default_equation"],
            # Cores da soma das 8 pregas (pontos de corte da pessoa), só se estiverem ligadas para ela.
            "skinfold": {"colors": person["skinfold_colors"], "cutoffs": person["cutoffs"]},
            "equations": body.equations_for(basics.get("sex"), age),
            "form": forms.for_client(c, b["client_id"], org_id),
            "plans": _safe_plans(c, b["client_id"], org_id),
            "plan_athlete_id": _athlete_for(c, b["client_id"], org_id),
            "applied": _applied(c, row["id"]) if row else {}}


def _merge_internal_notes(c):
    """Fase 3: as Notas da consulta passaram a ser um só campo. A «Nota interna» antiga de cada
    consulta passa para o fim das Notas (linha em branco a separar). O texto original fica guardado
    em consult_internal_note_backup para se poder repor. Corre uma vez por consulta."""
    c.execute("""CREATE TABLE IF NOT EXISTS consult_internal_note_backup (
        session_id TEXT PRIMARY KEY, internal_note TEXT NOT NULL, note_text_before TEXT NOT NULL,
        version_before INTEGER NOT NULL, merged_at BIGINT NOT NULL)""")
    rows = c.execute("""SELECT id,note_text,internal_note,version FROM consult_sessions
        WHERE internal_note IS NOT NULL AND internal_note <> ''
        AND id NOT IN (SELECT session_id FROM consult_internal_note_backup)""").fetchall()
    now = int(time.time())
    for r in rows:
        before = r["note_text"] or ""
        note = r["internal_note"].strip()
        merged = (before.rstrip() + "\n\n" + note) if before.strip() else note
        c.execute("""INSERT INTO consult_internal_note_backup(session_id,internal_note,note_text_before,version_before,merged_at)
            VALUES (?,?,?,?,?)""", (r["id"], r["internal_note"], before, r["version"], now))
        # A versão sobe para que uma consulta aberta noutro separador não grave por cima sem recarregar.
        c.execute("UPDATE consult_sessions SET note_text=?, internal_note='', version=version+1 WHERE id=?",
                  (merged, r["id"]))
    if rows:
        print(f"[consultas] Nota interna junta às Notas em {len(rows)} consulta(s); cópia em consult_internal_note_backup", flush=True)


def _athlete_for(c, client_id, org_id):
    row = c.execute("SELECT athlete_id FROM consult_clients WHERE org_id=? AND id=?", (org_id, client_id)).fetchone()
    return (row["athlete_id"] if row and "athlete_id" in row.keys() else None) or None


def _applied(c, session_id):
    return {r["item_key"]: True for r in c.execute(
        "SELECT item_key FROM consult_plan_applied WHERE session_id=?", (session_id,)).fetchall()}


def _strategy_items(text):
    items = []
    for line in str(text or "").splitlines():
        line = line.strip().lstrip("-•*· ").strip()
        if line:
            items.append({"key": ("s:" + line)[:200], "text": line})
    return items


def plan_notes(c, athlete_id, plan_type, org_id=ORG_ID):
    """Notas da consulta mais recente da cliente ligada a este perfil, para ver em Planos.
    Só as que interessam ao plano: estratégia (uma linha por ponto), notas por refeição deste plano e objetivos."""
    if not athlete_id:
        return None
    clients = [r["id"] for r in c.execute("SELECT id FROM consult_clients WHERE org_id=? AND athlete_id=?",
                                          (org_id, athlete_id)).fetchall()]
    if not clients:
        return None
    marks = ",".join("?" * len(clients))
    rows = c.execute(f"""SELECT * FROM consult_sessions WHERE org_id=? AND client_id IN ({marks})
        ORDER BY COALESCE(closed_at, updated_at) DESC""", (org_id, *clients)).fetchall()
    prefix = str(plan_type or "") + "|"
    for row in rows:
        data = _public(row)
        meals = [{"key": "m:" + k, "meal_key": k[len(prefix):], "meal": k[len(prefix):].split(":", 1)[-1], "text": v}
                 for k, v in sorted((data.get("meal_notes") or {}).items(), key=lambda kv: kv[0]) if k.startswith(prefix)]
        strategy = _strategy_items(data.get("plan_changes"))
        if not (meals or strategy or data.get("objectives")):
            continue
        booking = c.execute("""SELECT b.day,p.name AS professional_name FROM appt_bookings b
            JOIN appt_professionals p ON p.org_id=b.org_id AND p.id=b.professional_id
            WHERE b.org_id=? AND b.id=?""", (org_id, row["booking_id"])).fetchone() if row["booking_kind"] == "manual" else \
            c.execute("""SELECT h.day,p.name AS professional_name FROM appt_checkout_holds h
            JOIN appt_professionals p ON p.org_id=h.org_id AND p.id=h.professional_id
            WHERE h.org_id=? AND h.id=?""", (org_id, row["booking_id"])).fetchone()
        return {"session_id": row["id"], "client_id": row["client_id"], "status": row["status"],
                "date": booking["day"] if booking else None,
                "professional_name": booking["professional_name"] if booking else "",
                "booking": {"kind": row["booking_kind"], "id": row["booking_id"]},
                "strategy": strategy, "meals": meals, "objectives": data.get("objectives") or [],
                "applied": _applied(c, row["id"])}
    return None


def set_applied(c, session_id, key, applied, user_id=None, org_id=ORG_ID):
    row = c.execute("SELECT id FROM consult_sessions WHERE org_id=? AND id=?", (org_id, session_id)).fetchone()
    if not row:
        raise LookupError("session_not_found")
    if not isinstance(key, str) or not 3 <= len(key) <= 200 or key[:2] not in ("s:", "m:"):
        raise ValueError("invalid_key")
    if type(applied) is not bool:
        raise ValueError("invalid_applied")
    c.execute("DELETE FROM consult_plan_applied WHERE session_id=? AND item_key=?", (session_id, key))
    if applied:
        c.execute("INSERT INTO consult_plan_applied(session_id,item_key,applied_at,applied_by) VALUES (?,?,?,?)",
                  (session_id, key, int(time.time()), user_id))
    return _applied(c, session_id)


def _safe_plans(c, client_id, org_id):
    # Os planos são só contexto: se algo falhar a ler, a consulta abre na mesma.
    try:
        return client_plans(c, client_id, org_id)
    except Exception:
        return []


def _food_names(c, ids):
    names = {}
    for fid in ids:
        row = c.execute("SELECT display_name FROM v2_food_library WHERE id=?", (fid,)).fetchone()
        if row:
            names[fid] = row["display_name"]
    return names


def _plan_meals(c, plan):
    meals = plan.get("meals") if isinstance(plan, dict) else None
    if not isinstance(meals, list) or not meals:
        return None
    ids = {f.get("id") for m in meals if isinstance(m, dict) for o in (m.get("options") or []) if isinstance(o, dict)
           for f in (o.get("foods") or []) if isinstance(f, dict) and f.get("id")}
    names = _food_names(c, ids)
    out = []
    for mi, meal in enumerate(meals):
        if not isinstance(meal, dict):
            continue
        name = str(meal.get("name") or "Refeição")
        options = []
        for oi, opt in enumerate(meal.get("options") or []):
            if not isinstance(opt, dict):
                continue
            foods = []
            for f in opt.get("foods") or []:
                if not isinstance(f, dict):
                    continue
                qty = f.get("display_quantity") or (("%g g" % f["grams"]) if f.get("grams") is not None else "")
                label = f.get("display_name") or f.get("label") or names.get(f.get("id")) or "Alimento"
                if f.get("alternative_to") is not None:
                    label = "Ou " + label
                foods.append({"qty": qty, "label": label})
            options.append({"title": str(opt.get("title") or "Opção " + str(oi + 1)), "foods": foods,
                            "notes": [str(n) for n in (opt.get("notes") or []) if isinstance(n, str)]})
        out.append({"key": f"{mi}:{name}"[:80], "name": name, "time": str(meal.get("time") or ""), "options": options})
    return out


def client_plans(c, client_id, org_id=ORG_ID):
    """Planos da cliente em Planos (só leitura), do mais recente para o mais antigo.
    Usa a versão guardada de cada plano (a mesma que sai no PDF), publicada ou não."""
    row = c.execute("SELECT athlete_id FROM consult_clients WHERE org_id=? AND id=?",
                    (org_id, client_id)).fetchone()
    aid = row["athlete_id"] if row and "athlete_id" in row.keys() else None
    if not aid:
        return []
    users = {str(r["user_id"]) for r in c.execute("SELECT user_id FROM v2_player_links WHERE athlete_id=?", (aid,)).fetchall()}
    pubs = {r["draft_id"]: r for r in c.execute("""SELECT draft_id,plan_type,snapshot_json,published_at,state
        FROM v2_food_plan_editor_publications WHERE athlete_id=?""", (aid,)).fetchall()}
    found = []
    for d in c.execute("SELECT id,content,updated_at FROM v2_food_plan_drafts ORDER BY updated_at DESC").fetchall():
        try:
            plan = json.loads(d["content"])
        except (TypeError, ValueError):
            continue
        if not isinstance(plan, dict):
            continue
        owner = str(plan.get("athlete_id") or "")
        if owner != str(aid) and not (not owner and str(plan.get("player_id") or "") in users):
            continue
        found.append((d["id"], plan, d["updated_at"]))
    seen = {x[0] for x in found}
    for draft_id, pub in pubs.items():
        if draft_id in seen:
            continue
        try:
            found.append((draft_id, json.loads(pub["snapshot_json"]), pub["published_at"] or 0))
        except (TypeError, ValueError):
            continue
    out = []
    for draft_id, plan, updated in sorted(found, key=lambda x: x[2] or 0, reverse=True):
        meals = _plan_meals(c, plan)
        if not meals:
            continue
        pub = pubs.get(draft_id)
        out.append({"draft_id": draft_id, "plan_type": str(plan.get("plan_type") or (pub["plan_type"] if pub else "") or "Plano"),
                    "updated_at": updated or None, "published_at": (pub["published_at"] or None) if pub else None,
                    "published": bool(pub), "meals": meals})
    return out


def current_plan(c, client_id, org_id=ORG_ID):
    plans = client_plans(c, client_id, org_id)
    return plans[0] if plans else None


def _text(value, field, limit=TEXT_LIMIT):
    if value is None:
        return ""
    if not isinstance(value, str) or len(value) > limit:
        raise ValueError("invalid_" + field)
    return value.strip()


def save(c, session_id, payload, actor, org_id=ORG_ID, now=None):
    if not isinstance(payload, dict):
        raise ValueError("invalid_request")
    now = now or int(time.time())
    row = c.execute("SELECT * FROM consult_sessions WHERE org_id=? AND id=?",
                    (org_id, session_id)).fetchone()
    if not row:
        raise LookupError("session_not_found")
    if row["status"] == "closed":
        raise ValueError("session_closed")
    if type(payload.get("version")) is not int or payload["version"] != row["version"]:
        raise ValueError("stale_session")
    fields = {}
    for key in ("note_text", "internal_note", "plan_changes"):
        if key in payload:
            fields[key] = _text(payload[key], key)
    if "indicators" in payload:
        raw = payload["indicators"]
        if not isinstance(raw, dict):
            raise ValueError("invalid_indicators")
        clean = {}
        for key, value in raw.items():
            if key not in INDICATORS or (value is not None and (type(value) is not int or not 1 <= value <= 5)):
                raise ValueError("invalid_indicators")
            if value is not None:
                clean[key] = value
        fields["indicators_json"] = json.dumps(clean, sort_keys=True)
    if "objectives" in payload:
        raw = payload["objectives"]
        if not isinstance(raw, list) or len(raw) > 10:
            raise ValueError("invalid_objectives")
        items = [_text(x, "objectives", 200) for x in raw]
        fields["objectives_json"] = json.dumps([x for x in items if x], ensure_ascii=False)
    if "review" in payload:
        raw = payload["review"]
        if not isinstance(raw, dict) or len(raw) > 10:
            raise ValueError("invalid_review")
        for key, value in raw.items():
            _text(key, "review", 200)
            if value not in REVIEW:
                raise ValueError("invalid_review")
        fields["review_json"] = json.dumps(raw, ensure_ascii=False, sort_keys=True)
    if "difficulties" in payload:
        raw = payload["difficulties"]
        if not isinstance(raw, dict) or set(raw) - {"tags", "text"}:
            raise ValueError("invalid_difficulties")
        tags = raw.get("tags") or []
        if not isinstance(tags, list) or any(t not in DIFFICULTIES for t in tags):
            raise ValueError("invalid_difficulties")
        clean = {"tags": [t for t in DIFFICULTIES if t in tags], "text": _text(raw.get("text"), "difficulties", 500)}
        fields["difficulties_json"] = json.dumps(clean, ensure_ascii=False)
    if "materials" in payload:
        raw = payload["materials"]
        if not isinstance(raw, list) or len(raw) > 20:
            raise ValueError("invalid_materials")
        clean = []
        for item in raw:
            if not isinstance(item, dict) or type(item.get("sent", False)) is not bool:
                raise ValueError("invalid_materials")
            label = _text(item.get("label"), "materials", 120)
            if label:
                clean.append({"label": label, "sent": item.get("sent", False)})
        fields["materials_json"] = json.dumps(clean, ensure_ascii=False)
    if "meal_notes" in payload:
        raw = payload["meal_notes"]
        if not isinstance(raw, dict) or len(raw) > 20:
            raise ValueError("invalid_meal_notes")
        clean = {}
        for key, value in raw.items():
            if not isinstance(key, str) or not 1 <= len(key) <= 80:
                raise ValueError("invalid_meal_notes")
            text = _text(value, "meal_notes", 300)
            if text:
                clean[key] = text
        fields["meal_notes_json"] = json.dumps(clean, ensure_ascii=False, sort_keys=True)
    if "next_weeks" in payload:
        weeks = payload["next_weeks"]
        if weeks is not None and (type(weeks) is not int or not 1 <= weeks <= 26):
            raise ValueError("invalid_next_weeks")
        fields["next_weeks"] = weeks
    if "next_action" in payload:
        if payload["next_action"] not in NEXT_ACTIONS:
            raise ValueError("invalid_next_action")
        fields["next_action"] = payload["next_action"]
    if not fields:
        return row["version"]
    sets = ",".join(f"{k}=?" for k in fields)
    changed = c.execute(f"""UPDATE consult_sessions SET {sets},updated_by=?,updated_at=?,version=version+1
        WHERE org_id=? AND id=? AND version=? AND status='open'""",
                        (*fields.values(), actor, now, org_id, session_id, row["version"]))
    if changed.rowcount != 1:
        raise ValueError("stale_session")
    return row["version"] + 1


def close(c, session_id, version, actor, org_id=ORG_ID, now=None):
    now = now or int(time.time())
    row = c.execute("SELECT * FROM consult_sessions WHERE org_id=? AND id=?",
                    (org_id, session_id)).fetchone()
    if not row:
        raise LookupError("session_not_found")
    if row["status"] == "closed":
        raise ValueError("session_closed")
    if type(version) is not int or version != row["version"]:
        raise ValueError("stale_session")
    if row["closed_at"]:
        # Já tinha sido fechada: mantém a data do fecho original e regista a correção.
        changed = c.execute("""UPDATE consult_sessions SET status='closed',edited_at=?,
            updated_by=?,updated_at=?,version=version+1
            WHERE org_id=? AND id=? AND version=? AND status='open'""",
                            (now, actor, now, org_id, session_id, version))
    else:
        changed = c.execute("""UPDATE consult_sessions SET status='closed',closed_by=?,closed_at=?,
            updated_by=?,updated_at=?,version=version+1
            WHERE org_id=? AND id=? AND version=? AND status='open'""",
                            (actor, now, actor, now, org_id, session_id, version))
    if changed.rowcount != 1:
        raise ValueError("stale_session")
    import consult_clients_v2
    consult_clients_v2.confirm_if_pending(c, row["client_id"], actor, org_id, now, "consultation_closed")
    return version + 1


def reopen(c, session_id, version, actor, org_id=ORG_ID, now=None):
    """Volta a abrir uma consulta fechada para a corrigir; ao fechar outra vez fica marcada como editada."""
    now = now or int(time.time())
    row = c.execute("SELECT * FROM consult_sessions WHERE org_id=? AND id=?",
                    (org_id, session_id)).fetchone()
    if not row:
        raise LookupError("session_not_found")
    if row["status"] != "closed":
        raise ValueError("session_open")
    if type(version) is not int or version != row["version"]:
        raise ValueError("stale_session")
    changed = c.execute("""UPDATE consult_sessions SET status='open',updated_by=?,updated_at=?,version=version+1
        WHERE org_id=? AND id=? AND version=? AND status='closed'""",
                        (actor, now, org_id, session_id, version))
    if changed.rowcount != 1:
        raise ValueError("stale_session")
    return version + 1


def discard(c, session_id, org_id=ORG_ID):
    """Descarta uma consulta ainda aberta (ex.: aberta só para consultar):
    apaga o registo e a avaliação desta consulta; a marcação fica como estava."""
    row = c.execute("SELECT status,closed_at FROM consult_sessions WHERE org_id=? AND id=?",
                    (org_id, session_id)).fetchone()
    if not row:
        raise LookupError("session_not_found")
    # Uma consulta que já foi fechada (mesmo reaberta para corrigir) nunca é descartada.
    if row["status"] == "closed" or row["closed_at"]:
        raise ValueError("session_closed")
    linked = c.execute("SELECT id FROM body_assessments WHERE consult_session_id=?", (session_id,)).fetchone()
    if linked:
        assessments.delete(c, linked["id"], org_id)
    c.execute("DELETE FROM consult_plan_applied WHERE session_id=?", (session_id,))
    c.execute("DELETE FROM consult_sessions WHERE org_id=? AND id=? AND status='open'", (org_id, session_id))
    return {"ok": True}
