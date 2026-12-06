"""Optional recipe links on a plan option; no nutrient or portion writes."""
import re

RECIPE_ID = re.compile(r"^[a-f0-9]{24}$")


def normalize_links(raw, foods):
    """Use explicit primary-food positions, never names or inferred quantities."""
    if not isinstance(raw, list) or len(raw) > 20:
        raise ValueError("invalid_plan_recipe_links")
    seen_recipes, seen_foods, result = set(), set(), []
    for link in raw:
        if not isinstance(link, dict):
            raise ValueError("invalid_plan_recipe_links")
        rid = link.get("recipe_id")
        indices = link.get("food_indices")
        if (not isinstance(rid, str) or not RECIPE_ID.fullmatch(rid)
                or rid in seen_recipes or not isinstance(indices, list)
                or len(indices) > len(foods)):
            raise ValueError("invalid_plan_recipe_links")
        local = set()
        for i in indices:
            if (type(i) is not int or not 0 <= i < len(foods)
                    or i in local or i in seen_foods
                    or foods[i].get("kind", "food") != "food"
                    or foods[i].get("alternative_to") is not None):
                raise ValueError("invalid_plan_recipe_ingredient")
            local.add(i)
        seen_recipes.add(rid)
        seen_foods.update(local)
        result.append({"recipe_id": rid, "food_indices": sorted(local)})
    return result


def validate_plan_links(c, plan):
    """Only existing published recipes may be attached; adaptable links need ingredients."""
    for meal in plan.get("meals", []):
        for option in meal.get("options", []):
            for link in option.get("recipe_links", []):
                row = c.execute(
                    "SELECT recipe_type,status FROM v2_recipe_library WHERE id=?",
                    (link["recipe_id"],)).fetchone()
                if not row or row["status"] != "published":
                    raise ValueError("plan_recipe_unavailable")
                if row["recipe_type"] == "adaptable" and not link["food_indices"]:
                    raise ValueError("plan_recipe_ingredients_required")
                if row["recipe_type"] == "standard" and link["food_indices"]:
                    raise ValueError("plan_recipe_standard_no_ingredients")
