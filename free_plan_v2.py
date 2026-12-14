"""Draft-only contract for free meals. No persistence or live-reader side effects."""
import math
import os

# Preview only; do not activate in production until all surfaces are validated.
ENABLED = os.environ.get('MILE_FREE_PLAN_ENABLED') == '1'

FIELDS = ("kcal", "protein_g", "carbs_g", "fat_g")


def validate_settings(value):
    """Normalize independent display flags and one exclusive estimate mode.

    In food mode the existing food/recipe calculator remains authoritative.
    In manual mode macros may be unknown, never silently replaced by zero.
    The estimate is not a consumption record.
    """
    if not isinstance(value, dict):
        raise ValueError("invalid_free_meal")
    mode = value.get("mode", "foods")
    if mode not in ("foods", "manual"):
        raise ValueError("invalid_free_estimate_mode")
    result = {"mode": mode}
    for key, default in (("show_foods", False), ("show_nutrition", True)):
        flag = value.get(key, default)
        if type(flag) is not bool:
            raise ValueError("invalid_free_visibility")
        result[key] = flag
    guidance = value.get("guidance", "")
    if not isinstance(guidance, str) or len(guidance) > 4000:
        raise ValueError("invalid_free_guidance")
    result["guidance"] = guidance.strip()
    if mode == "manual":
        raw = value.get("manual_nutrition")
        if not isinstance(raw, dict):
            raise ValueError("invalid_free_estimate")
        manual = {}
        for key in FIELDS:
            amount = raw.get(key)
            if amount is None and key != "kcal":
                manual[key] = None
                continue
            if type(amount) not in (int, float) or not 0 <= amount <= 100000 or not math.isfinite(amount):
                raise ValueError("invalid_free_estimate")
            manual[key] = float(amount)
        result["manual_nutrition"] = manual
    return result


def meal_estimate(meal, option_values):
    """Use one estimate source only, independent of presentation and consumption.

    option_values is the existing branch-specific food calculator. It returns
    a (nutrition, provisional) tuple. Missing manually entered macros remain
    None, while kcal stays available to planned daily totals.
    """
    settings = validate_settings(meal.get("free_meal", {}))
    if settings["mode"] == "manual":
        return dict(settings["manual_nutrition"]), False
    options = meal.get("options") or []
    if not options:
        raise ValueError("missing_free_estimate")
    values = [option_values(option) for option in options]
    totals = {}
    for key in FIELDS:
        amounts = [nutrition[key] for nutrition, _ in values]
        if any(type(n) not in (int, float) or not math.isfinite(n) or n < 0 for n in amounts):
            raise ValueError("invalid_free_estimate")
        totals[key] = sum(amounts) / len(amounts)
    return totals, any(pending for _, pending in values)


def add_estimates(left, right):
    """Propagate unknown values instead of falsely presenting a zero macro."""
    return {key: None if left[key] is None or right[key] is None else left[key]+right[key]
            for key in FIELDS}


def public_meal(meal, option_values, reference_options):
    """An estimate is not an editable consumption option.

    Food examples are only serialized if specifically approved for display.
    Planned nutrition remains available for daily totals even if the meal card
    hides its own estimate.
    """
    settings = validate_settings(meal.get("free_meal", {}))
    totals, provisional = meal_estimate(meal, option_values)
    result = {
        "estimated": True, "nutrition": totals, "provisional": provisional,
        "show_foods": settings["show_foods"],
        "show_nutrition": settings["show_nutrition"],
        "guidance": settings["guidance"], "reference_only": True,
    }
    if settings["show_foods"]:
        result["reference_options"] = reference_options(meal)
    return result
