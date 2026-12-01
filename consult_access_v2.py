"""Acesso à app dos clientes de Consulta (01/12/2026).

Regra decidida com a equipa: um cliente em modo «consulta» só entra na app
enquanto tiver uma próxima consulta agendada (hoje ou depois). Os clientes de
acompanhamento não são afetados. Só leitura: as tabelas de consultas e
marcações são geridas pelo backoffice.
"""
TABLES = ("consult_clients", "consult_client_bookings", "appt_bookings",
          "appt_checkout_holds", "appt_shopify_confirmations")


def _existing_tables(c):
    # Verificar antes de consultar: em PostgreSQL uma consulta falhada
    # estragaria a transação do pedido.
    marks = ",".join("?" for _ in TABLES)
    if hasattr(c, "conn"):
        rows = c.execute("SELECT table_name AS name FROM information_schema.tables "
                         "WHERE table_schema=current_schema() AND table_name IN (" + marks + ")",
                         TABLES).fetchall()
    else:
        rows = c.execute("SELECT name FROM sqlite_master WHERE type='table' AND name IN (" + marks + ")",
                         TABLES).fetchall()
    return {row["name"] for row in rows}


def player_mode(c, user_id):
    row = c.execute("""SELECT a.id,a.service_mode FROM v2_player_links l
        JOIN v2_athletes a ON a.id=l.athlete_id WHERE l.user_id=?""", (user_id,)).fetchone()
    if not row:
        return None, None
    mode = row["service_mode"]
    return row["id"], ("consulta" if mode in ("consulta", "wellness") else "acompanhamento")


def _has_link_column(c):
    if hasattr(c, "conn"):
        return bool(c.execute("SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() "
                              "AND table_name='consult_clients' AND column_name='athlete_id'").fetchone())
    return any(row["name"] == "athlete_id" for row in c.execute("PRAGMA table_info(consult_clients)").fetchall())


def has_upcoming_consultation(c, athlete_id, today):
    tables = _existing_tables(c)
    # Até o backoffice criar a ligação, nenhum cliente de Consulta tem consulta ligada.
    if not {"consult_clients", "consult_client_bookings"} <= tables or not _has_link_column(c):
        return False
    base = """FROM consult_clients k JOIN consult_client_bookings l
        ON l.org_id=k.org_id AND l.client_id=k.id"""
    where = " WHERE k.athlete_id=? AND k.merged_into IS NULL AND k.status!='archived'"
    if "appt_bookings" in tables and c.execute(
            "SELECT 1 " + base + " JOIN appt_bookings b ON b.org_id=l.org_id AND b.id=l.booking_id"
            + where + " AND l.booking_kind='manual' AND b.status!='cancelled' AND b.day>=? LIMIT 1",
            (athlete_id, today)).fetchone():
        return True
    if {"appt_checkout_holds", "appt_shopify_confirmations"} <= tables and c.execute(
            "SELECT 1 " + base + " JOIN appt_checkout_holds h ON h.org_id=l.org_id AND h.id=l.booking_id"
            " JOIN appt_shopify_confirmations s ON s.org_id=h.org_id AND s.hold_id=h.id"
            + where + " AND l.booking_kind='shopify' AND h.day>=? LIMIT 1",
            (athlete_id, today)).fetchone():
        return True
    return False


def access_allowed(c, user, today):
    """True para tudo o que não seja um jogador em modo consulta sem próxima consulta."""
    if not user or user["role"] != "player":
        return True
    athlete_id, mode = player_mode(c, user["id"])
    if mode != "consulta":
        return True
    return has_upcoming_consultation(c, athlete_id, today)
