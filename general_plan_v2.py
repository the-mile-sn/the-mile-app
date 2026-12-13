"""Staged, pure rules for the General plan; no database or live endpoint writes."""
import os
from datetime import datetime
from zoneinfo import ZoneInfo

# Independent opt-in; production remains on the original contract by default.
ENABLED = os.environ.get('MILE_GENERAL_PLAN_ENABLED') == '1'


def general_fallback(day, classification, model_row, manual, available_slots,
                     published_at, *, service_mode):
    """Offer General only for an unconfigured day, without overriding decisions.

    A configured row, including intentionally blank meals, is authoritative.
    Manual values (including 'none') win. For existing competitive days no
    fallback is inferred; explicitly selecting General will be a separate path.
    Do not retroactively introduce the newly published plan into earlier dates.
    This function is not yet called by live readers.
    """
    if not available_slots or published_at is None:
        return {}
    first = datetime.fromtimestamp(published_at, ZoneInfo("Europe/Lisbon")).date().isoformat()
    if day < first or model_row.get("configured") or any(model_row.get("meals", {}).values()):
        return {}
    if service_mode not in ("consulta", "wellness") and classification not in (None, "Geral"):
        return {}
    return {slot: "general" for slot in available_slots if slot not in manual}
