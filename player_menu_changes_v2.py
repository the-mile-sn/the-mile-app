"""Player menu category change (28/11).

A player whose lunch or dinner menu is a *category* (e.g. "Carne branca") may
swap it for another category from the backoffice list. The change replaces the
planned menu, so chefs and the backoffice see the new category straight away.

Rules (decided 28/11):
- only menus that already exist as a category or as free text (e.g. "Estágio")
  can be changed (free text since 28/11), and a meal with no menu yet can get
  one (28/11, «Adicionar menu»); dishes are never touched. The player picks a category or writes their own free text (max. 200
  characters), both since 28/11;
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
    # Free text can be swapped too (28/11): remember the original kind to restore it.
    from microcycles_v2 import _table_columns
    if "original_kind" not in _table_columns(c, "v2_player_menu_changes"):
        c.execute("ALTER TABLE v2_player_menu_changes ADD COLUMN original_kind TEXT NOT NULL DEFAULT 'category'")


TEXT_MAX = 200


def change_category(c, athlete_id, user_id, menu_date, meal, value, today, kind="category"):
    """Replace a category/free-text menu with a category or the player's own text.

    Returns the saved menu or raises ValueError(code)."""
    from calendar_v2 import parse_day
    try:
        day = parse_day(menu_date).isoformat()
    except (ValueError, TypeError):
        raise ValueError("invalid_menu_date")
    if meal not in ("lunch", "dinner"):
        raise ValueError("invalid_meal")
    if kind not in ("category", "text"):
        raise ValueError("invalid_menu_kind")
    if not isinstance(value, str) or not value.strip():
        raise ValueError("invalid_menu_category" if kind == "category" else "invalid_menu_text")
    value = value.strip()
    if kind == "category" and value not in CATEGORIES:
        raise ValueError("invalid_menu_category")
    if kind == "text" and len(value) > TEXT_MAX:
        raise ValueError("invalid_menu_text")
    if day < today:
        raise ValueError("menu_change_closed")
    row = c.execute("""SELECT kind,value FROM v2_weekly_menus
        WHERE athlete_id=? AND menu_date=? AND meal=?""",
                    (athlete_id, day, meal)).fetchone()
    if row and row["kind"] not in ("category", "text"):
        raise ValueError("menu_not_category")
    if not row and not c.execute("SELECT 1 FROM v2_athletes WHERE id=?", (athlete_id,)).fetchone():
        raise ValueError("menu_not_category")
    # No menu yet: the player adds one. original_kind 'none' marks it as added.
    current, current_kind = (row["value"], row["kind"]) if row else ("", "none")
    if current_kind != kind or current != value:
        previous = c.execute("""SELECT original_value,original_kind FROM v2_player_menu_changes
            WHERE athlete_id=? AND menu_date=? AND meal=?""",
                             (athlete_id, day, meal)).fetchone()
        original = previous["original_value"] if previous else current
        original_kind = previous["original_kind"] if previous else current_kind
        if row:
            c.execute("""UPDATE v2_weekly_menus SET kind=?,value=? WHERE athlete_id=?
                AND menu_date=? AND meal=? AND kind IN ('category','text')""",
                      (kind, value, athlete_id, day, meal))
        else:
            c.execute("""INSERT INTO v2_weekly_menus(athlete_id,menu_date,meal,kind,value)
                VALUES(?,?,?,?,?)""", (athlete_id, day, meal, kind, value))
        if value == original and original_kind == kind:
            # Back to what was planned: no longer a player change.
            c.execute("""DELETE FROM v2_player_menu_changes
                WHERE athlete_id=? AND menu_date=? AND meal=?""",
                      (athlete_id, day, meal))
        else:
            c.execute("""INSERT INTO v2_player_menu_changes(athlete_id,menu_date,
                meal,original_value,new_value,changed_by,changed_at,original_kind)
                VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(athlete_id,menu_date,meal)
                DO UPDATE SET new_value=excluded.new_value,
                changed_by=excluded.changed_by,changed_at=excluded.changed_at""",
                      (athlete_id, day, meal, original, value, user_id,
                       int(time.time() * 1000), original_kind))
        c.commit()
    return {"menu_date": day, "meal": meal, "kind": kind, "value": value}


def annotate(c, athlete_id, menus):
    """Mark menus whose current category is a player's change (still in force)."""
    if not menus:
        return menus
    dates = [m["menu_date"] for m in menus]
    rows = c.execute("""SELECT menu_date,meal,original_value,new_value,original_kind
        FROM v2_player_menu_changes WHERE athlete_id=?
        AND menu_date BETWEEN ? AND ?""",
                     (athlete_id, min(dates), max(dates))).fetchall()
    changes = {(r["menu_date"], r["meal"]): r for r in rows}
    for menu in menus:
        change = changes.get((menu["menu_date"], menu["meal"]))
        # Valid only while the menu still holds the player's category; any later
        # backoffice/chef write (other category, dish or text) silently wins.
        if change and menu.get("kind") in ("category", "text") and menu.get("value") == change["new_value"]:
            menu["changed_by_player"] = True
            menu["original_value"] = change["original_value"]
            if change["original_kind"] == "none":
                menu["added_by_player"] = True
    return menus
