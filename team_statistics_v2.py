"""Pure descriptive statistics for collective reports.

No database writes, permissions changes or dependencies on the web layer.
Input values must be comparable measurements in the same units/method.
"""
from math import isfinite
from statistics import mean, stdev
from collections import defaultdict


def clean(values):
    return sorted(float(v) for v in values
                  if isinstance(v, (int, float)) and not isinstance(v, bool)
                  and isfinite(v))


def percentile(values, p):
    """Linear interpolation (inclusive quantile, type 7)."""
    if not 0 <= p <= 100:
        raise ValueError("invalid_percentile")
    xs = clean(values)
    if not xs:
        return None
    i = (len(xs) - 1) * p / 100
    lo = int(i)
    hi = min(lo + 1, len(xs) - 1)
    return xs[lo] + (xs[hi] - xs[lo]) * (i - lo)


def describe(values):
    xs = clean(values)
    n = len(xs)
    if not n:
        return {"n": 0, "mean": None, "median": None, "sd": None,
                "min": None, "max": None, "range": None, "iqr": None,
                "percentiles": {str(p): None for p in (10, 25, 50, 75, 90)},
                "boxplot": None}
    ps = {str(p): percentile(xs, p) for p in (10, 25, 50, 75, 90)}
    return {"n": n, "mean": mean(xs), "median": ps["50"],
            "sd": stdev(xs) if n > 1 else None,
            "min": xs[0], "max": xs[-1], "range": xs[-1] - xs[0],
            "iqr": ps["75"] - ps["25"],
            "percentiles": ps,
            "boxplot": [xs[0], ps["25"], ps["50"], ps["75"], xs[-1]]
            if n > 1 else None,
            "whiskers": "min_max", "sd_method": "sample"}


def percentile_rank(values, value):
    """Midrank empirical percentile; ties share the same percentile."""
    xs = clean(values)
    if len(xs) < 2 or not clean([value]):
        return None
    return 100 * (sum(x < value for x in xs)
                  + 0.5 * sum(x == value for x in xs)) / len(xs)


def overview(series):
    """One series per unique athlete ID, already scoped by period/method."""
    per_athlete = {key: describe(values) for key, values in series.items()}
    all_values = [v for values in series.values() for v in clean(values)]
    means = [s["mean"] for s in per_athlete.values() if s["n"]]
    return {"individual": per_athlete, "all_assessments": describe(all_values),
            "athlete_means": describe(means)}


def snapshot(records):
    """One comparable observation per athlete for a selected moment.

    Records: athlete_id, position (GR/DC/DL/MED/AV or None), value.
    Reject duplicate athlete IDs instead of silently double-counting.
    Unknown positions contribute to the squad, not positional groups.
    """
    seen = set()
    groups = defaultdict(list)
    rows = []
    for r in records:
        key = r["athlete_id"]
        if key in seen:
            raise ValueError("duplicate_athlete")
        seen.add(key)
        if not clean([r["value"]]):
            continue
        rows.append(r)
        if r.get("position") in ("GR", "DC", "DL", "MED", "AV"):
            groups[r["position"]].append(r["value"])
    values = [r["value"] for r in rows]
    return {"squad": describe(values),
            "positions": {p: describe(groups[p]) for p in ("GR", "DC", "DL", "MED", "AV")},
            "individual": {r["athlete_id"]: {
                "value": r["value"],
                "squad_percentile": percentile_rank(values, r["value"]),
                "position_percentile": percentile_rank(groups[r.get("position")], r["value"])
            } for r in rows}}
