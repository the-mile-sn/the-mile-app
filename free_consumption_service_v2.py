"""Explicit Free actual-consumption request contract, separate from estimates."""
import consumption_source_v2 as source
import consumption_nutrition_v2 as nutrition
import consumption_records_v2 as records


def prepare(c, athlete_id, body):
    # Reject option references, prescribed edits, client macros, athlete IDs,
    # alternative colours and event/timing fields rather than ignoring them.
    allowed = {"free_meal", "date", "meal", "status", "additional", "skipped"}
    if not isinstance(body, dict) or body.get("free_meal") is not True or set(body) - allowed:
        raise ValueError("invalid_free_consumption_request")
    date, meal = body.get("date"), body.get("meal")
    if body.get("status") == "none":
        if body.get("skipped") is not True:
            raise ValueError("invalid_skipped_meal")
    elif "skipped" in body:
        raise ValueError("invalid_skipped_meal")
    current = source.free_actual_source(c, athlete_id, date, meal)
    if not current:
        return None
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
    return {"nutrition": actual["nutrition"],
            "planned": current["nutrition"] if current["show_nutrition"] else None}


def save(c, athlete_id, body):
    prepared = prepare(c, athlete_id, body)
    if prepared is None:
        return None
    current, actual = prepared
    prescription = {"option": None, "color": "free", "planned_color": "free",
                    "draft_id": current["draft_id"], "origin": "free_actual",
                    "skipped": body.get("skipped") is True}
    # Reuse the existing single-record store. No estimated nutrition or
    # reference foods are copied into the persisted actual intake.
    records.save_record(c, athlete_id=athlete_id, meal_date=body["date"],
                        meal_key=body["meal"], status=body["status"],
                        option_ref=None, source_draft_id=current["draft_id"],
                        prescription=prescription, consumed_foods=actual["foods"],
                        nutrition=actual["nutrition"])
    return {"saved": True, "nutrition": actual["nutrition"]}
