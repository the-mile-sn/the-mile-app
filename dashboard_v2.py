"""Read-only overview data for The Mile admin dashboard.

No schema changes or writes. Uses the same calendar classification and
effective-prescription resolver as the existing athlete calendar endpoint.
"""
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import calendar_v2
import events_v2
import day_colors_v2
import microcycles_v2
import prescription_effective_v2

MEALS = microcycles_v2.MEALS


def resolved_week_days(c, athlete_id, start_iso, end_iso, matches, model,
                       overrides, variants, responses, today):
    """One effective day per date. Preserve post-match and manual meal priority."""
    calculated = calendar_v2.classify_range(
        start_iso, end_iso, [item["match_date"] for item in matches])
    days = calendar_v2.effective_days(c, athlete_id, calculated)
    baseline = {row["name"]: row["meals"] for row in model["classifications"]}
    resolved = []
    for day in days:
        # An unclassified automatic day uses the configured Geral nutrition.
        # Explicit Geral, Off and Off (+1/+2) are already resolved by effective_days.
        classification = day["classification"] or "Geral"
        meals = prescription_effective_v2.resolve_day(
            day["date"], classification, baseline.get(classification, {}),
            overrides, variants, matches, responses, today)
        resolved.append({
            "date": day["date"], "classification": classification,
            "classification_source": day.get("classification_source", "automatic"),
            "needs_confirmation": day["classification"] is None and day.get("classification_override") is None,
            "is_off": bool(day.get("is_off")),
            "colors": {meal: meals[meal]["color"] for meal in MEALS}
        })
    return resolved



def day_activity(c, day):
    """Read-only game, calendar and birthday events for one selected Dashboard day.

    The booking source remains Agendamentos; this endpoint only supplies
    athlete-related events which are not appointment records.
    """
    if not isinstance(day, str):
        raise ValueError("invalid_dashboard_date")
    try:
        selected = date.fromisoformat(day)
    except ValueError:
        raise ValueError("invalid_dashboard_date")
    if selected.isoformat() != day:
        raise ValueError("invalid_dashboard_date")

    games = [
        {"athlete_id": r["athlete_id"], "name": r["name"],
         "match_id": r["id"], "time": r["match_time"]}
        for r in c.execute(
            """SELECT m.id,m.athlete_id,a.name,m.match_time
               FROM v2_match_events m
               JOIN v2_athletes a ON a.id=m.athlete_id
               WHERE m.match_date=? AND a.archived_at IS NULL
               ORDER BY CASE WHEN m.match_time IS NULL THEN 1 ELSE 0 END,
                        m.match_time,a.name""", (day,)).fetchall()
    ]
    events = [
        {"athlete_id": r["athlete_id"], "name": r["name"],
         "event_id": r["id"], "kind": r["kind"],
         "title": r["title"], "session": r["session"]}
        for r in c.execute(
            """SELECT e.id,e.athlete_id,a.name,e.kind,e.title,e.session
               FROM v2_calendar_events e
               JOIN v2_athletes a ON a.id=e.athlete_id
               WHERE e.event_date=? AND e.kind IN ('travel','other')
                 AND a.archived_at IS NULL
               ORDER BY CASE WHEN e.session='morning' THEN 0 ELSE 1 END,a.name""",
            (day,)).fetchall()
    ]
    birthdays = [
        {"athlete_id": r["id"], "name": r["name"]}
        for r in c.execute(
            """SELECT a.id,a.name,u.birth_date
               FROM v2_athletes a
               JOIN v2_player_links l ON l.athlete_id=a.id
               JOIN users u ON u.id=l.user_id
               WHERE a.archived_at IS NULL AND u.role='player'
                 AND u.active=1 AND u.birth_date IS NOT NULL
               ORDER BY a.name"""
        ).fetchall()
        if str(r["birth_date"])[5:10] == day[5:10]
    ]
    return {"date": day, "games": games, "events": events,
            "birthdays": birthdays, "read_only": True}


def followup_ids(c):
    """Clientes de acompanhamento (19/12/2026): o Microciclo semanal do Início mostra só estes.

    Ficam de fora os clientes de Consulta e os que só existem numa Equipa
    (sem acompanhamento nem consulta individual). Não muda nada nos dados.
    """
    import microcycles_v2
    import team_reports_v2
    team_only = team_reports_v2.exclusive_team_ids(c)
    return {r["id"] for r in c.execute(
        "SELECT id,service_mode FROM v2_athletes WHERE archived_at IS NULL").fetchall()
        if microcycles_v2.normalize_service_mode(r["service_mode"]) == "acompanhamento"
        and r["id"] not in team_only}


def snapshot(c, week, today, athlete_ids=None):
    first = calendar_v2.parse_day(week)
    current = calendar_v2.parse_day(today)
    if first.weekday() != 0 or abs((first - current).days) > 366:
        raise ValueError("invalid_dashboard_week")
    last = first + timedelta(days=6)
    start_iso, end_iso = first.isoformat(), last.isoformat()
    players = microcycles_v2.list_athletes(c)
    if athlete_ids is not None:
        players=[p for p in players if p['id'] in athlete_ids]
    photos = {
        row["athlete_id"]: {"user_id": row["user_id"], "has_photo": bool(row["has_photo"])}
        for row in c.execute(
            """SELECT l.athlete_id,u.id AS user_id,
                      (u.photo IS NOT NULL) AS has_photo
               FROM v2_player_links l JOIN users u ON u.id=l.user_id
               WHERE u.role='player'"""
        ).fetchall()
    }
    # Sem conta na app: fotografia guardada na ficha (17/12/2026).
    try:
        import consult_app_link_v2
        if consult_app_link_v2._has_photo_table(c):
            for aid in consult_app_link_v2.athletes_with_photo(c):
                if not photos.get(aid, {}).get("has_photo"):
                    photos[aid] = {"user_id": None, "has_photo": True,
                                   "photo_url": "/api/v2/athletes/" + aid + "/photo?thumb=1"}
    except Exception:
        pass
    week_rows = []
    todays_games = []
    todays_events = []

    for athlete in players:
        aid = athlete["id"]
        model = microcycles_v2.get_model(c, aid)
        if model is None:
            continue
        matches = microcycles_v2.list_matches(c, aid)
        overrides = {
            (r["meal_date"], r["meal"]): r["color"]
            for r in day_colors_v2.list_colors(c, aid, start_iso, end_iso)
        }
        variants = {
            (r["classification"], r["scenario"], r["meal"]): r["color"]
            for r in c.execute(
                "SELECT classification,scenario,meal,color FROM v2_scenario_cells WHERE athlete_id=?",
                (aid,)).fetchall()
        }

        responses = []
        audits_by_record = {}
        for audit in c.execute(
            "SELECT id,record_type,record_id,new_json,created_at "
            "FROM v2_monitoring_audit WHERE athlete_id=? AND record_type='post_match' "
            "ORDER BY created_at,id", (aid,)).fetchall():
            raw = dict(audit)
            audits_by_record.setdefault(raw["record_id"], []).append(raw)
        for record in c.execute(
            "SELECT id,match_id,scenario,created_at "
            "FROM v2_post_match_responses WHERE athlete_id=?", (aid,)).fetchall():
            raw = dict(record)
            responses.append({
                "match_id": raw["match_id"],
                "revisions": prescription_effective_v2.revisions_from_audit(
                    raw, audits_by_record.get(raw["id"], []))
            })

        days = resolved_week_days(
            c, aid, start_iso, end_iso, matches, model,
            overrides, variants, responses, today)
        week_rows.append({"id": aid, "name": athlete["name"], "days": days, **photos.get(aid, {"user_id": None, "has_photo": False})})
        for match in matches:
            if match["match_date"] == today:
                todays_games.append({
                    "athlete_id": aid, "name": athlete["name"],
                    "match_id": match["id"], "time": match.get("match_time")
                })

        # Ordinary calendar events can supply real activities and reminders.
        # Do not repeat games or every regular training session in the overview.
        for event in events_v2.list_events(c, aid, today, today):
            if event["kind"] not in ("other", "travel"):
                continue
            todays_events.append({
                "athlete_id": aid, "name": athlete["name"],
                "event_id": event["id"], "kind": event["kind"],
                "title": event.get("title") or ("Viagem" if event["kind"] == "travel" else "Evento"),
                "session": event.get("session")
            })

    todays_games.sort(key=lambda x: (x["time"] is None, x["time"] or "", x["name"].lower()))
    todays_events.sort(key=lambda x: (x["session"] == "afternoon", x["name"].lower()))

    birthdays = []
    for row in c.execute(
        "SELECT a.id,a.name,u.birth_date FROM v2_athletes a "
        "JOIN v2_player_links l ON l.athlete_id=a.id "
        "JOIN users u ON u.id=l.user_id "
        "WHERE u.role='player' AND u.active=1 AND u.birth_date IS NOT NULL"
    ).fetchall():
        birth = row["birth_date"]
        if isinstance(birth, str) and len(birth) >= 10 and birth[5:10] == today[5:10]:
            birthdays.append({"athlete_id": row["id"], "name": row["name"]})
    birthdays.sort(key=lambda x: x["name"].lower())

    # Player-submitted forms only. Audit actor_id distinguishes an athlete's
    # submission from an administrator entering/correcting a monitoring record.
    # The timestamp is the latest PLAYER action, not an admin correction.
    cutoff = int((datetime.now(timezone.utc) - timedelta(days=7)).timestamp())
    recent_scope=""
    recent_params=[cutoff]
    if athlete_ids is not None:
        ids=sorted(athlete_ids)
        recent_scope=(" AND a.id IN ("+",".join("?" for _ in ids)+")") if ids else " AND 1=0"
        recent_params.extend(ids)

    recent = [
        {
            "athlete_id": r["athlete_id"], "name": r["name"],
            "kind": "post_match", "timestamp": r["submitted_at"],
            "match_date": r["match_date"]
        }
        for r in c.execute(
            "SELECT a.id AS athlete_id,a.name,m.match_date,"
            " MAX(aud.created_at) AS submitted_at "
            "FROM v2_post_match_responses r "
            "JOIN v2_athletes a ON a.id=r.athlete_id "
            "JOIN v2_match_events m ON m.id=r.match_id AND m.athlete_id=r.athlete_id "
            "JOIN v2_monitoring_audit aud ON aud.athlete_id=r.athlete_id "
            "AND aud.record_type='post_match' AND aud.record_id=r.id "
            "JOIN users actor ON actor.id=aud.actor_id AND actor.role='player' " +
            ("WHERE aud.created_at>=? "+recent_scope+" ") +
            "GROUP BY a.id,a.name,m.match_date,r.id "
            "ORDER BY submitted_at DESC LIMIT 40",
            tuple(recent_params)).fetchall()
    ]
    recent.extend([
        {
            "athlete_id": r["athlete_id"], "name": r["name"],
            "kind": "weight", "timestamp": r["submitted_at"],
            "weigh_date": r["weigh_date"], "weight_kg": r["weight_kg"]
        }
        for r in c.execute(
            "SELECT a.id AS athlete_id,a.name,w.weigh_date,w.weight_kg,"
            " MAX(aud.created_at) AS submitted_at "
            "FROM v2_daily_weighins w "
            "JOIN v2_athletes a ON a.id=w.athlete_id "
            "JOIN v2_monitoring_audit aud ON aud.athlete_id=w.athlete_id "
            "AND aud.record_type='weight' AND aud.record_id=w.id "
            "JOIN users actor ON actor.id=aud.actor_id AND actor.role='player' " +
            ("WHERE aud.created_at>=? "+recent_scope+" ") +
            "GROUP BY a.id,a.name,w.weigh_date,w.weight_kg,w.id "
            "ORDER BY submitted_at DESC LIMIT 40",
            tuple(recent_params)).fetchall()
    ])
    recent.sort(key=lambda x: x["timestamp"], reverse=True)
    recent = recent[:8]

    weights = [
        {"athlete_id": r["athlete_id"], "name": r["name"], "weight_kg": r["weight_kg"]}
        for r in c.execute(
            "SELECT a.id AS athlete_id,a.name,w.weight_kg "
            "FROM v2_daily_weighins w JOIN v2_athletes a ON a.id=w.athlete_id "
            "WHERE w.weigh_date=? ORDER BY a.name",
            (today,)).fetchall()
    ]

    return {
        "week_start": start_iso, "week_end": end_iso, "today": today,
        "meals": list(MEALS),
        "players": week_rows,
        "today_events": {
            "games": todays_games, "birthdays": birthdays,
            "events": todays_events,
            "recent_responses": recent, "weighins": weights
        },
        "read_only": True
    }
