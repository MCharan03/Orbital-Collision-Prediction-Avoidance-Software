"""Temporal feature engineering with a strict 48-hour prediction cutoff.

The cutoff rule (SW-5) is enforced in exactly one place — `split_messages` — so that
training, inference and the API all share the same definition and the result is
reproducible and auditable.
"""

from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone

import numpy as np

from .config import PREDICTION_CUTOFF_HOURS

FEATURE_NAMES = [
    "n_messages",
    "miss_latest_m",
    "miss_min_m",
    "miss_max_m",
    "miss_mean_m",
    "miss_range_m",
    "miss_trend_m_per_h",
    "miss_delta_m",
    "miss_trend_ratio",
    "rel_vel_latest_km_s",
    "rel_vel_mean_km_s",
    "pc_latest_log10",
    "pc_max_log10",
    "pc_delta_log10",
    "sigma_t_latest_m",
    "sigma_growth_ratio",
    "obs_span_hours",
    "mean_interval_hours",
    "hours_to_tca_at_cutoff",
    "altitude_km",
    "hard_body_radius_m",
]

FEATURE_LABELS = {
    "n_messages": "CDM messages before cutoff",
    "miss_latest_m": "Latest miss distance (m)",
    "miss_min_m": "Minimum historical miss (m)",
    "miss_max_m": "Maximum historical miss (m)",
    "miss_mean_m": "Mean miss distance (m)",
    "miss_range_m": "Miss-distance spread (m)",
    "miss_trend_m_per_h": "Miss-distance trend (m/h)",
    "miss_delta_m": "Miss-distance change (m)",
    "miss_trend_ratio": "Normalised approach rate",
    "rel_vel_latest_km_s": "Latest relative velocity (km/s)",
    "rel_vel_mean_km_s": "Mean relative velocity (km/s)",
    "pc_latest_log10": "Latest Pc (log10)",
    "pc_max_log10": "Peak Pc (log10)",
    "pc_delta_log10": "Pc change (log10)",
    "sigma_t_latest_m": "Latest along-track σ (m)",
    "sigma_growth_ratio": "Covariance growth ratio",
    "obs_span_hours": "Observation span (h)",
    "mean_interval_hours": "Mean message interval (h)",
    "hours_to_tca_at_cutoff": "Hours to TCA at cutoff",
    "altitude_km": "Altitude (km)",
    "hard_body_radius_m": "Hard-body radius (m)",
}

# Sentinel for absent optional values (Pc is not always reported by a provider).
PC_SENTINEL_LOG10 = -14.0


def parse_time(value) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except (ValueError, TypeError):
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def split_messages(event: dict, cutoff_hours: int = PREDICTION_CUTOFF_HOURS) -> dict:
    """Split an event's CDM history at `TCA − cutoff_hours`.

    A message is usable only when `creation_time <= cutoff`. Messages created exactly at
    the cutoff are included; anything later is excluded and returned for transparency.
    """
    tca = parse_time(event.get("tca"))
    if tca is None:
        raise ValueError("event has no valid TCA")

    cutoff = tca - timedelta(hours=cutoff_hours)
    used, excluded = [], []

    for message in sorted(event.get("messages", []), key=lambda m: str(m.get("creation_time"))):
        created = parse_time(message.get("creation_time"))
        if created is None:
            continue
        (used if created <= cutoff else excluded).append(message)

    return {
        "tca": tca,
        "cutoff": cutoff,
        "cutoff_hours": cutoff_hours,
        "messages_used": used,
        "messages_excluded": excluded,
    }


def _slope(xs: list[float], ys: list[float]) -> float:
    if len(xs) < 2:
        return 0.0
    x = np.asarray(xs, dtype=float)
    y = np.asarray(ys, dtype=float)
    x_centered = x - x.mean()
    denom = float((x_centered ** 2).sum())
    if denom <= 1e-12:
        return 0.0
    return float((x_centered * (y - y.mean())).sum() / denom)


def compute_features(event: dict, cutoff_hours: int = PREDICTION_CUTOFF_HOURS) -> dict:
    """Build the event-level feature vector from messages before the cutoff only."""
    split = split_messages(event, cutoff_hours)
    used = split["messages_used"]
    tca, cutoff = split["tca"], split["cutoff"]

    if not used:
        raise ValueError(f"event {event.get('event_id')} has no CDM messages before the cutoff")

    times = [parse_time(m.get("creation_time")) for m in used]
    misses = [float(m.get("miss_distance_m") or 0.0) for m in used]
    rel_vels = [float(m.get("relative_velocity_km_s") or 0.0) for m in used]
    pcs = [m.get("collision_probability") for m in used]
    sigmas = [float((m.get("covariance") or {}).get("sigma_t_m") or 0.0) for m in used]

    hours_elapsed = [(t - times[0]).total_seconds() / 3600.0 for t in times]
    span = max(1e-6, hours_elapsed[-1])

    pc_valid = [(hours_elapsed[i], float(np.log10(max(float(p), 1e-14))))
                for i, p in enumerate(pcs) if p is not None and float(p) > 0]
    pc_latest = pc_valid[-1][1] if pc_valid else PC_SENTINEL_LOG10
    pc_max = max((v for _, v in pc_valid), default=PC_SENTINEL_LOG10)
    pc_first = pc_valid[0][1] if pc_valid else PC_SENTINEL_LOG10

    trend = _slope(hours_elapsed, misses)
    latest_miss = max(misses[-1], 1.0)
    latest_sigma = sigmas[-1] if sigmas[-1] > 0 else 0.0
    first_sigma = next((s for s in sigmas if s > 0), latest_sigma)

    features = {
        "n_messages": float(len(used)),
        "miss_latest_m": latest_miss,
        "miss_min_m": min(misses),
        "miss_max_m": max(misses),
        "miss_mean_m": float(np.mean(misses)),
        "miss_range_m": max(misses) - min(misses),
        "miss_trend_m_per_h": trend,
        "miss_delta_m": misses[-1] - misses[0],
        "miss_trend_ratio": (trend * span) / latest_miss,
        "rel_vel_latest_km_s": rel_vels[-1],
        "rel_vel_mean_km_s": float(np.mean(rel_vels)),
        "pc_latest_log10": pc_latest,
        "pc_max_log10": pc_max,
        "pc_delta_log10": pc_latest - pc_first,
        "sigma_t_latest_m": latest_sigma,
        "sigma_growth_ratio": (latest_sigma / first_sigma) if first_sigma > 0 else 1.0,
        "obs_span_hours": span,
        "mean_interval_hours": span / max(1, len(used) - 1),
        "hours_to_tca_at_cutoff": (tca - cutoff).total_seconds() / 3600.0,
        "altitude_km": float(used[-1].get("altitude_km") or 0.0),
        "hard_body_radius_m": float(used[-1].get("hard_body_radius_m") or 10.0),
    }

    return {
        "event_id": event.get("event_id"),
        "tca": event.get("tca"),
        "cutoff": cutoff.isoformat().replace("+00:00", "Z"),
        "cutoff_hours": cutoff_hours,
        "messages_used": len(used),
        "messages_excluded": len(split["messages_excluded"]),
        "used_message_ids": [m.get("message_id") for m in used],
        "features": features,
    }


def feature_vector(features: dict) -> list[float]:
    return [float(features.get(name, 0.0)) for name in FEATURE_NAMES]


def label_for_event(event: dict) -> int:
    """Ground truth comes from the final outcome only (never from pre-cutoff data)."""
    outcome = event.get("final_outcome") or {}
    if "dangerous" in outcome:
        return 1 if outcome["dangerous"] else 0
    final_miss = outcome.get("final_miss_distance_m")
    if final_miss is None:
        return 0
    return 1 if float(final_miss) < 1000.0 else 0


def label_source(event: dict) -> dict:
    """Explain where the label came from, for the UI and for auditability."""
    outcome = event.get("final_outcome") or {}
    return {
        "final_miss_distance_m": outcome.get("final_miss_distance_m"),
        "final_pc": outcome.get("final_pc"),
        "dangerous": bool(outcome.get("dangerous", False)),
        "threshold_m": 1000.0,
        "manoeuvred_after_cutoff": bool(event.get("manoeuvred_after_cutoff", False)),
    }


def classify_band(probability: float) -> str:
    if probability >= 0.7:
        return "CRITICAL"
    if probability >= 0.4:
        return "ELEVATED"
    if probability >= 0.2:
        return "WATCH"
    return "NOMINAL"


def safe_round(value, digits: int = 4):
    if value is None:
        return None
    if isinstance(value, float) and (math.isnan(value) or math.isinf(value)):
        return None
    return round(float(value), digits)
