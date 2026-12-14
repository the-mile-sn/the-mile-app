"""Shared rollout scope for General and Free. No database or identity writes.

The global feature switches remain separate. On Render, absence of an explicit
athlete allowlist is fail-closed. Local fixtures retain their existing defaults.
The two services must receive the same allowlist before a production pilot.
"""
import os

SCOPE_KEY = "MILE_GENERAL_FREE_PILOT_ATHLETE_IDS"
SPECIAL_COLORS = frozenset(("general", "free"))
SPECIAL_TYPES = frozenset(("Plano geral", "Plano livre"))


def eligible(athlete_id):
    """Exact, case-sensitive athlete identifier; never a player username."""
    if athlete_id is None or not str(athlete_id).strip():
        return False
    scope = os.environ.get(SCOPE_KEY)
    if scope is None:
        return not bool(os.environ.get("RENDER_SERVICE_ID"))
    return str(athlete_id) in {part.strip() for part in scope.split(",") if part.strip()}


def allowed_color(athlete_id, color):
    return color not in SPECIAL_COLORS or eligible(athlete_id)


def filter_colors(athlete_id, colors):
    return [color for color in colors if allowed_color(athlete_id, color)]


def require_color(athlete_id, color):
    if not allowed_color(athlete_id, color):
        raise ValueError("invalid_color")


def require_plan(athlete_id, plan_type):
    if plan_type in SPECIAL_TYPES and not eligible(athlete_id):
        raise ValueError("special_plan_rollout_pending")
