"""Explicit Free actual-consumption request contract, separate from estimates."""
import os
import consumption_source_v2 as source
import consumption_nutrition_v2 as nutrition
import consumption_records_v2 as records


def prepare(c, athlete_id, body):
    # Reject option references, prescribed edits, client macros, athlete IDs,
    # unrelated colours and event/timing fields rather than ignoring them.
    allowed = {"free_meal", "date", "meal", "status", "additional", "skipped", "consumed_color"}
    if not isinstance(body, dict) or body.get("free_meal") is not True or set(body) - allowed:
        raise ValueError("invalid_free_consumption_request")
    date, meal = body.get("date"), body.get("meal")
    if body.get("status") == "none":
        if body.get("skipped") is not True:
            raise ValueError("invalid_skipped_meal")
    elif "skipped" in body:
        raise ValueError("invalid_skipped_meal")
    confirmed_estimate = body.get("status") == "all"
    if confirmed_estimate:
        if body.get("additional") not in (None, []):
            raise ValueError("unexpected_edits")
        # A separate gate prevents writing nullable estimated macros before
        # both apps' consumption readers and summaries have been validated.
        if os.environ.get("MILE_FREE_ESTIMATE_CONFIRM_ENABLED") != "1":
            return None
    selected = body.get("consumed_color")
    if selected not in (None, "free"):
        raise ValueError("invalid_consumed_color")
    current = (source.free_actual_source(c, athlete_id, date, meal, consumed_color=selected)
               if selected is not None else source.free_actual_source(c, athlete_id, date, meal))
    if not current:
        return None
    if confirmed_estimate:
        if current.get("provisional"):
            raise ValueError("invalid_free_estimate")
        values = current["nutrition"]
        if not isinstance(values, dict) or any(
            key not in values or not (
                (key != "kcal" and values[key] is None)
                or (type(values[key]) in (int, float) and 0 <= values[key] < 1000000)
            ) for key in records.NUTRIENTS
        ):
            raise ValueError("invalid_free_estimate")
        return current, {"foods": [], "nutrition": {k: values[k] for k in records.NUTRIENTS}}
    library = nutrition.active_library(c)
    actual = nutrition.calculate_free_consumption(
        library, body.get("status"), additional=body.get("additional"))
    for food in actual["foods"]:
        ref = library[food["id"]]
        food["display_name"] = ref.get("display_name") or ref.get("name") or "Alimento"
    return current, actual


def preview(c, athlete_id, body):
    prepared = prepare(c, athlete_id, body)
    if prepared is None:
        return None
    current, actual = prepared
    visible = current["nutrition"] if current["show_nutrition"] else None
    planned = visible
    if current.get("planned_color", "free") != "free":
        original = source.current_source(c, athlete_id, body["date"], body["meal"])
        if not original:
            return None
        # Use the same first-option fallback as the ordinary colour preview.
        planned = nutrition.calculate(original["options"][0], nutrition.active_library(c), "all")["nutrition"]
    if body["status"] == "all":
        return {"nutrition": visible, "planned": planned, "estimated": True}
    return {"nutrition": actual["nutrition"], "planned": planned}


def save(c, athlete_id, body):
    prepared = prepare(c, athlete_id, body)
    if prepared is None:
        return None
    current, actual = prepared
    estimated = body["status"] == "all"
    prescription = {"option": None, "color": "free", "planned_color": current.get("planned_color", "free"),
                    "draft_id": current["draft_id"],
                    "origin": "free_estimate_confirmed" if estimated else "free_actual",
                    "skipped": body.get("skipped") is True}
    # One record per meal. A confirmed estimate stores only the numeric
    # snapshot and provenance, never the reference-food list.
    records.save_record(c, athlete_id=athlete_id, meal_date=body["date"],
                        meal_key=body["meal"], status=body["status"],
                        option_ref=None, source_draft_id=current["draft_id"],
                        prescription=prescription, consumed_foods=actual["foods"],
                        nutrition=actual["nutrition"])
    if estimated:
        return {"saved": True, "estimated": True,
                "nutrition": actual["nutrition"] if current["show_nutrition"] else None}
    return {"saved": True, "nutrition": actual["nutrition"]}
