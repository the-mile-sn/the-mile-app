"""Draft-only contract for free meals. No persistence or live-reader side effects."""
import math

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
