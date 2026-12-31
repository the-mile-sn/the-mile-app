"""Read-only, session-scoped recipe queries for the player app.

The backoffice owns recipe editing, publication, and dish/recipe associations.
This module never changes those records. Category access and assigned-menu
access are separate, deliberate authorisation paths.
"""
import json
import re


RECIPE_ID = re.compile(r"^[a-f0-9]{24}$")


def initialize(c):
    """Create only the shared recipe structures when a player deployment starts.

    This is additive and does not edit any existing recipe or permission.
    """
    c.execute("""CREATE TABLE IF NOT EXISTS v2_recipe_categories (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at BIGINT NOT NULL
    )""")
    from microcycles_v2 import _table_columns
    if "cover_recipe_id" not in _table_columns(c, "v2_recipe_categories"):
        c.execute("ALTER TABLE v2_recipe_categories ADD COLUMN cover_recipe_id TEXT")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_recipe_library (
        id TEXT PRIMARY KEY,
        category_id TEXT NOT NULL REFERENCES v2_recipe_categories(id),
        name TEXT NOT NULL,
        recipe_type TEXT NOT NULL CHECK(recipe_type IN ('standard','adaptable')),
        status TEXT NOT NULL CHECK(status IN ('draft','published')),
        servings INTEGER NOT NULL DEFAULT 1,
        sections_json TEXT NOT NULL DEFAULT '[]',
        steps_json TEXT NOT NULL DEFAULT '[]',
        notes TEXT NOT NULL DEFAULT '',
        photo_key TEXT,
        source_document TEXT NOT NULL DEFAULT '',
        source_page INTEGER,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL
    )""")
    # Shared additive migration; old recipes retain category visibility.
    if hasattr(c, "conn"):
        c.execute("""ALTER TABLE v2_recipe_library ADD COLUMN IF NOT EXISTS visibility
            TEXT NOT NULL DEFAULT 'category' CHECK(visibility IN ('category','associated'))""")
    elif "visibility" not in _table_columns(c, "v2_recipe_library"):
        c.execute("""ALTER TABLE v2_recipe_library ADD COLUMN visibility
            TEXT NOT NULL DEFAULT 'category' CHECK(visibility IN ('category','associated'))""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_athlete_recipe_category_access (
        athlete_id TEXT NOT NULL REFERENCES v2_athletes(id),
        category_id TEXT NOT NULL REFERENCES v2_recipe_categories(id),
        PRIMARY KEY (athlete_id, category_id)
    )""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_dish_recipe_links (
        dish_id TEXT NOT NULL REFERENCES v2_dish_library(id),
        recipe_id TEXT NOT NULL REFERENCES v2_recipe_library(id),
        position INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (dish_id,recipe_id)
    )""")
    c.execute("CREATE INDEX IF NOT EXISTS v2_recipe_library_category_status ON v2_recipe_library(category_id,status)")
    c.execute("CREATE INDEX IF NOT EXISTS v2_dish_recipe_links_recipe_idx ON v2_dish_recipe_links(recipe_id)")


def library_for_athlete(c, athlete_id):
    """Independent library: only published recipes in allowed categories."""
    rows = c.execute("""SELECT r.id,r.name,r.category_id,cat.name AS category,
                               r.servings,r.updated_at,r.photo_key,
                               CASE WHEN EXISTS (SELECT 1 FROM v2_recipe_library cover
                                   WHERE cover.id=cat.cover_recipe_id AND cover.category_id=cat.id
                                   AND cover.status='published' AND cover.visibility='category')
                                   THEN cat.cover_recipe_id ELSE NULL END AS cover_recipe_id
        FROM v2_recipe_library r
        JOIN v2_recipe_categories cat ON cat.id=r.category_id
        JOIN v2_athlete_recipe_category_access access
          ON access.category_id=r.category_id
        WHERE access.athlete_id=? AND r.status='published' AND r.visibility='category'
        ORDER BY cat.name,r.name""", (athlete_id,)).fetchall()
    return [{**{key: row[key] for key in
                ("id", "name", "category_id", "category", "servings", "updated_at")},
             "has_photo": bool(row["photo_key"]),
             "category_cover_recipe_id":row["cover_recipe_id"]} for row in rows]


def _menu_dish_access_sql():
    # An unresolved legacy name is usable only when it uniquely identifies
    # one dish. Never guess between two dishes with the same name.
    return """m.kind='dish' AND
       (m.dish_id=d.id OR
        (m.dish_id IS NULL AND m.value=d.name_pt AND
         (SELECT COUNT(*) FROM v2_dish_library exact
          WHERE exact.name_pt=m.value)=1))"""


def dish_assigned_to_athlete(c, athlete_id, dish_id):
    row = c.execute("""SELECT 1 FROM v2_weekly_menus m
        JOIN v2_dish_library d ON d.id=? AND d.active=1
        WHERE m.athlete_id=? AND """+_menu_dish_access_sql()+""" LIMIT 1""",
        (dish_id, athlete_id)).fetchone()
    return bool(row)


def dish_recipe_counts(c, athlete_id):
    """Counts only published recipes on dishes in this athlete's menus."""
    rows = c.execute("""SELECT l.dish_id,COUNT(DISTINCT l.recipe_id) AS n
        FROM v2_dish_recipe_links l
        JOIN v2_recipe_library r ON r.id=l.recipe_id AND r.status='published'
        JOIN v2_dish_library d ON d.id=l.dish_id AND d.active=1
        JOIN v2_weekly_menus m ON m.athlete_id=? AND """+_menu_dish_access_sql()+"""
        GROUP BY l.dish_id""", (athlete_id,)).fetchall()
    return {row["dish_id"]: row["n"] for row in rows}


def published_for_dish(c, athlete_id, dish_id):
    """Return None for a dish not in the player's menu, [] for no recipes."""
    if not isinstance(dish_id, str) or not 4 <= len(dish_id) <= 60:
        return None
    if not dish_assigned_to_athlete(c, athlete_id, dish_id):
        return None
    rows = c.execute("""SELECT r.id,r.name,r.servings,r.updated_at,r.photo_key
        FROM v2_dish_recipe_links l
        JOIN v2_recipe_library r ON r.id=l.recipe_id AND r.status='published'
        WHERE l.dish_id=? ORDER BY l.position,l.recipe_id""", (dish_id,)).fetchall()
    return [{**{key: row[key] for key in ("id","name","servings","updated_at")},
             "has_photo": bool(row["photo_key"])} for row in rows]


def recipe_for_athlete(c, athlete_id, recipe_id):
    """A published recipe is visible via an allowed category OR an assigned dish.

    The latter does not grant access to the entire recipe category.
    """
    if not isinstance(recipe_id, str) or not RECIPE_ID.fullmatch(recipe_id):
        return None
    row = c.execute("""SELECT r.id,r.name,r.category_id,cat.name AS category,
                              r.servings,r.sections_json,r.steps_json,r.notes,
                              r.photo_key,r.updated_at
        FROM v2_recipe_library r
        JOIN v2_recipe_categories cat ON cat.id=r.category_id
        WHERE r.id=? AND r.status='published'
        AND ((r.visibility='category' AND EXISTS (
          SELECT 1 FROM v2_athlete_recipe_category_access access
          WHERE access.athlete_id=? AND access.category_id=r.category_id
        )) OR EXISTS (
          SELECT 1 FROM v2_dish_recipe_links l
          JOIN v2_dish_library d ON d.id=l.dish_id AND d.active=1
          JOIN v2_weekly_menus m ON m.athlete_id=? AND """+_menu_dish_access_sql()+"""
          WHERE l.recipe_id=r.id
        ))""", (recipe_id, athlete_id, athlete_id)).fetchone()
    if not row:
        return None
    recipe = {key: row[key] for key in
              ("id", "name", "category_id", "category", "servings", "notes", "updated_at")}
    recipe["sections"] = json.loads(row["sections_json"])
    recipe["steps"] = json.loads(row["steps_json"])
    recipe["photo_key"] = row["photo_key"]
    return recipe


def _published_recipe(c, recipe_id):
    row=c.execute("""SELECT r.id,r.name,r.category_id,cat.name AS category,
        r.recipe_type,r.servings,r.sections_json,r.steps_json,r.notes,r.photo_key,r.updated_at
        FROM v2_recipe_library r JOIN v2_recipe_categories cat ON cat.id=r.category_id
        WHERE r.id=? AND r.status='published'""",(recipe_id,)).fetchone()
    if not row:
        return None
    recipe=dict(row)
    recipe["sections"]=json.loads(recipe.pop("sections_json"))
    recipe["steps"]=json.loads(recipe.pop("steps_json"))
    return recipe


def plan_recipe_for_athlete(c, athlete_id, draft_id, option_ref_value, recipe_id, link_ref_value, language="pt"):
    """Read only the specific recipe/ingredient mapping in this athlete's approved snapshot."""
    from food_plan_player_v2 import _approved, _library, _format_grams
    from meal_option_selection_v2 import option_ref
    from plan_recipe_links_v2 import recipe_catalog, public_links
    if not (isinstance(recipe_id,str) and RECIPE_ID.fullmatch(recipe_id)
            and isinstance(option_ref_value,str) and re.fullmatch(r"[a-f0-9]{64}",option_ref_value)
            and isinstance(link_ref_value,str) and re.fullmatch(r"[a-f0-9]{64}",link_ref_value)):
        return None
    plans=_approved(c,athlete_id)
    entry=next((p for p in plans.values() if p["draft_id"]==draft_id),None)
    if not entry:
        return None
    catalog=recipe_catalog(c,[entry["content"]])
    match=None
    for mi, meal in enumerate(entry["content"].get("meals") or []):
        for oi, option in enumerate(meal.get("options") or []):
            if option_ref(option)!=option_ref_value:
                continue
            for link in public_links(option,catalog):
                if link["recipe_id"]==recipe_id and link["link_ref"]==link_ref_value:
                    match=(mi,oi,link)
                    break
            if match:break
        if match:break
    if not match:
        return None
    recipe=_published_recipe(c,recipe_id)
    if not recipe or recipe["recipe_type"]!=match[2]["recipe_type"]:
        return None
    import app_content_i18n_v2
    recipe=app_content_i18n_v2.localise_recipe_detail(c,recipe,language=language)
    if recipe["recipe_type"]=="adaptable":
        mi,oi,link=match
        library=_library(c)
        if language in ("en","es"):
            plans,library=app_content_i18n_v2.localise_published_plans(c,plans,library,language=language)
        display=next(p for p in plans.values() if p["draft_id"]==draft_id)
        option=display["content"]["meals"][mi]["options"][oi]
        selected=set(link["food_indices"])
        ingredients=[]
        foods=option.get("foods") or []
        for i,food in enumerate(foods):
            if i not in selected and food.get("alternative_to") not in selected:
                continue
            reference=library.get(food.get("id"))
            if not reference or food.get("grams") is None:
                return None
            name=food.get("display_name") or reference.get("display_name") or ""
            if food.get("alternative_to") is not None:
                name={"en":"or ","es":"o "}.get(language,"ou ")+name
            amount=food.get("display_quantity") or _format_grams(food["grams"])
            ingredients.append({"name":name,"quantity":amount,"unit":""})
        if not ingredients:return None
        recipe["sections"]=[{"title":"","ingredients":ingredients}]
    return recipe


def plan_recipe_photo_for_athlete(c, athlete_id, recipe_id):
    """Plan access grants only this linked photo, not the recipe category."""
    from food_plan_player_v2 import _approved
    from plan_recipe_links_v2 import recipe_catalog, public_links
    if not isinstance(recipe_id,str) or not RECIPE_ID.fullmatch(recipe_id):
        return None
    plans=[p["content"] for p in _approved(c,athlete_id).values()]
    catalog=recipe_catalog(c,plans)
    if recipe_id not in catalog:
        return None
    for plan in plans:
        for meal in plan.get("meals") or []:
            for option in meal.get("options") or []:
                if any(link["recipe_id"]==recipe_id for link in public_links(option,catalog)):
                    return _published_recipe(c,recipe_id)
    return None
