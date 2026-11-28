"""Player menu category change (28/11).

A player whose lunch or dinner menu is a *category* (e.g. "Carne branca") may
swap it for another category from the backoffice list. The change replaces the
planned menu, so chefs and the backoffice see the new category straight away.

Rules (decided 28/11):
- only menus that already exist with kind='category' can be changed; dishes,
  free text and unassigned meals are never touched;
- only from the player's own "today" (device day) onwards: past days are locked;
- the target must be one of the backoffice categories.

Each change is kept in v2_player_menu_changes (latest change per meal), so the
chef app can show "Alterado pelo jogador" and the original category is known.
A later backoffice or chef write to the same meal clears that mark.
"""
import time

CATEGORIES = ("Carne branca", "Carne vermelha", "Peixe magro", "Peixe gordo",
              "Livre", "Pós-jogo", "Mix")


def initialize(c):
    c.execute("""CREATE TABLE IF NOT EXISTS v2_player_menu_changes (
        athlete_id TEXT NOT NULL REFERENCES v2_athletes(id),
        menu_date TEXT NOT NULL,
        meal TEXT NOT NULL CHECK(meal IN ('lunch','dinner')),
        original_value TEXT NOT NULL,
        new_value TEXT NOT NULL,
        changed_by TEXT NOT NULL REFERENCES users(id),
        changed_at BIGINT NOT NULL,
        PRIMARY KEY (athlete_id, menu_date, meal)
    )""")


def change_category(c, athlete_id, user_id, menu_date, meal, value, today):
    """Replace a category menu. Returns the saved menu or raises ValueError(code)."""
    from calendar_v2 import parse_day
    try:
        day = parse_day(menu_date).isoformat()
    except (ValueError, TypeError):
        raise ValueError("invalid_menu_date")
    if meal not in ("lunch", "dinner"):
        raise ValueError("invalid_meal")
    if not isinstance(value, str) or value.strip() not in CATEGORIES:
        raise ValueError("invalid_menu_category")
    value = value.strip()
    if day < today:
        raise ValueError("menu_change_closed")
    row = c.execute("""SELECT kind,value FROM v2_weekly_menus
        WHERE athlete_id=? AND menu_date=? AND meal=?""",
                    (athlete_id, day, meal)).fetchone()
    if not row or row["kind"] != "category":
        raise ValueError("menu_not_category")
    current = row["value"]
    if current != value:
        previous = c.execute("""SELECT original_value FROM v2_player_menu_changes
            WHERE athlete_id=? AND menu_date=? AND meal=?""",
                             (athlete_id, day, meal)).fetchone()
        original = previous["original_value"] if previous else current
        c.execute("""UPDATE v2_weekly_menus SET value=? WHERE athlete_id=?
            AND menu_date=? AND meal=? AND kind='category'""",
                  (value, athlete_id, day, meal))
        if value == original:
            # Back to what was planned: no longer a player change.
            c.execute("""DELETE FROM v2_player_menu_changes
                WHERE athlete_id=? AND menu_date=? AND meal=?""",
                      (athlete_id, day, meal))
        else:
            c.execute("""INSERT INTO v2_player_menu_changes(athlete_id,menu_date,
                meal,original_value,new_value,changed_by,changed_at)
                VALUES(?,?,?,?,?,?,?) ON CONFLICT(athlete_id,menu_date,meal)
                DO UPDATE SET new_value=excluded.new_value,
                changed_by=excluded.changed_by,changed_at=excluded.changed_at""",
                      (athlete_id, day, meal, original, value, user_id,
                       int(time.time() * 1000)))
        c.commit()
    return {"menu_date": day, "meal": meal, "kind": "category", "value": value}


def annotate(c, athlete_id, menus):
    """Mark menus whose current category is a player's change (still in force)."""
    if not menus:
        return menus
    dates = [m["menu_date"] for m in menus]
    rows = c.execute("""SELECT menu_date,meal,original_value,new_value
        FROM v2_player_menu_changes WHERE athlete_id=?
        AND menu_date BETWEEN ? AND ?""",
                     (athlete_id, min(dates), max(dates))).fetchall()
    changes = {(r["menu_date"], r["meal"]): r for r in rows}
    for menu in menus:
        change = changes.get((menu["menu_date"], menu["meal"]))
        # Valid only while the menu still holds the player's category; any later
        # backoffice/chef write (other category, dish or text) silently wins.
        if change and menu.get("kind") == "category" and menu.get("value") == change["new_value"]:
            menu["changed_by_player"] = True
            menu["original_value"] = change["original_value"]
    return menus
