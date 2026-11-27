"""Manoeuvre candidates and counterfactual encounter simulation.

The encounter is modelled with the linearised Clohessy–Wiltshire (Hill) equations about a
circular reference orbit. An impulsive burn at lead time τ before TCA displaces the relative
position vector at TCA by:

    Δx = (sin θ / n) Δvx + (2/n)(1 − cos θ) Δvy
    Δy = (2/n)(cos θ − 1) Δvx + (1/n)(4 sin θ − 3θ) Δvy
    Δz = (sin θ / n) Δvz ,      θ = n τ,  n = sqrt(μ / a³)

This is a real, standard linearised model applied to CDM-derived relative states. It is a
screening/decision-support tool: it is NOT an operational flight-dynamics solution and every
recommendation requires human approval.
"""

from __future__ import annotations

import math

import numpy as np

from .config import (
    DEFAULT_ISP_S,
    DEFAULT_SPACECRAFT_MASS_KG,
    EARTH_MU_KM3_S2,
    EARTH_RADIUS_KM,
    MANOEUVRE_TARGET_MISS_M,
    STANDARD_GRAVITY,
)

DIRECTIONS = {
    "ALONG_TRACK_POS": ("T", 1.0, "Prograde along-track"),
    "ALONG_TRACK_NEG": ("T", -1.0, "Retrograde along-track"),
    "RADIAL_OUT": ("R", 1.0, "Radial outward"),
    "RADIAL_IN": ("R", -1.0, "Radial inward"),
    "CROSS_TRACK_POS": ("N", 1.0, "Cross-track north"),
    "CROSS_TRACK_NEG": ("N", -1.0, "Cross-track south"),
}

LEAD_TIME_CANDIDATES_H = [0.5, 1.0, 2.0, 4.0, 6.0, 12.0, 24.0]
MAGNITUDE_CANDIDATES_MS = [0.01, 0.02, 0.03, 0.05, 0.08, 0.12, 0.2, 0.3, 0.5, 0.75, 1.0, 1.5, 2.0]


def mean_motion_rad_s(altitude_km: float) -> float:
    a = max(EARTH_RADIUS_KM + 160.0, EARTH_RADIUS_KM + float(altitude_km or 550.0))
    return math.sqrt(EARTH_MU_KM3_S2 / a ** 3)


def cw_displacement(dv_ms: float, direction: str, tau_s: float, n: float) -> np.ndarray:
    """Relative-position displacement at TCA (metres, RTN) from an impulsive burn."""
    theta = n * max(1.0, tau_s)
    sin_t, cos_t = math.sin(theta), math.cos(theta)
    k = 1.0 / n

    if direction == "R":
        dvx, dvy, dvz = dv_ms, 0.0, 0.0
    elif direction == "T":
        dvx, dvy, dvz = 0.0, dv_ms, 0.0
    else:
        dvx, dvy, dvz = 0.0, 0.0, dv_ms

    dx = k * sin_t * dvx + 2.0 * k * (1.0 - cos_t) * dvy
    dy = 2.0 * k * (cos_t - 1.0) * dvx + k * (4.0 * sin_t - 3.0 * theta) * dvy
    dz = k * sin_t * dvz
    return np.array([dx, dy, dz])


def relative_state(features: dict, latest_message: dict | None) -> np.ndarray:
    rtn = (latest_message or {}).get("relative_position_rtn_m") or {}
    r = float(rtn.get("r") or 0.0)
    t = float(rtn.get("t") or 0.0)
    n = float(rtn.get("n") or 0.0)
    if abs(r) + abs(t) + abs(n) < 1e-6:
        t = float(features.get("miss_latest_m") or 0.0)
    return np.array([r, t, n])


def probability_of_collision(miss_m: float, sigma_m: float, hard_body_m: float) -> float:
    sigma = max(25.0, float(sigma_m))
    ratio = (float(hard_body_m) ** 2) / (2.0 * sigma ** 2)
    return float(min(0.5, max(0.0, ratio * math.exp(-0.5 * (max(0.0, miss_m) / sigma) ** 2))))


def propellant_kg(delta_v_ms: float, mass_kg: float = DEFAULT_SPACECRAFT_MASS_KG,
                  isp_s: float = DEFAULT_ISP_S) -> float:
    if delta_v_ms <= 0:
        return 0.0
    return float(mass_kg * (1.0 - math.exp(-delta_v_ms / (isp_s * STANDARD_GRAVITY))))


def _evaluate(base_r: np.ndarray, direction_key: str, magnitude: float, lead_hours: float,
              n: float, sigma: float, hard_body: float) -> dict:
    axis, sign, label = DIRECTIONS[direction_key]
    tau_s = lead_hours * 3600.0
    delta_r = cw_displacement(sign * magnitude, axis, tau_s, n)
    new_r = base_r + delta_r
    miss_before = float(np.linalg.norm(base_r))
    miss_after = float(np.linalg.norm(new_r))
    return {
        "direction": direction_key,
        "direction_label": label,
        "axis": axis,
        "sign": sign,
        "delta_v_ms": round(magnitude, 4),
        "lead_hours": lead_hours,
        "miss_before_m": round(miss_before, 1),
        "miss_after_m": round(miss_after, 1),
        "pc_before": round(probability_of_collision(miss_before, sigma, hard_body), 10),
        "pc_after": round(probability_of_collision(miss_after, sigma, hard_body), 10),
        "displacement_rtn_m": [round(float(v), 1) for v in delta_r],
        "propellant_kg": round(propellant_kg(magnitude), 3),
    }


def simulate(event: dict, features: dict, latest_message: dict | None,
             direction: str = "ALONG_TRACK_POS", magnitude_ms: float = 0.1,
             lead_hours: float = 2.0, target_miss_m: float = MANOEUVRE_TARGET_MISS_M,
             mass_kg: float = DEFAULT_SPACECRAFT_MASS_KG) -> dict:
    altitude = float(features.get("altitude_km") or event.get("altitude_km") or 550.0)
    n = mean_motion_rad_s(altitude)
    sigma = float(features.get("sigma_t_latest_m") or 400.0)
    hard_body = float(features.get("hard_body_radius_m") or 10.0)
    base_r = relative_state(features, latest_message)

    if direction not in DIRECTIONS:
        raise ValueError(f"unknown manoeuvre direction: {direction}")

    burn = _evaluate(base_r, direction, float(magnitude_ms), float(lead_hours), n, sigma, hard_body)
    burn["propellant_kg"] = round(propellant_kg(float(magnitude_ms), mass_kg), 3)
    burn["target_miss_m"] = target_miss_m
    burn["target_met"] = burn["miss_after_m"] >= target_miss_m
    burn["risk_reduction_pct"] = round(
        100.0 * (1.0 - (burn["pc_after"] / burn["pc_before"])) if burn["pc_before"] > 0 else 100.0, 2
    )
    burn["feasible"] = True

    return {
        "event_id": event.get("event_id"),
        "model": "linearised Clohessy–Wiltshire (circular reference orbit)",
        "reference_altitude_km": round(altitude, 2),
        "mean_motion_rad_s": n,
        "relative_state_rtn_m": [round(float(v), 1) for v in base_r],
        "no_manoeuvre": {
            "miss_distance_m": round(float(np.linalg.norm(base_r)), 1),
            "pc": round(probability_of_collision(float(np.linalg.norm(base_r)), sigma, hard_body), 10),
            "propellant_kg": 0.0,
            "secondary_risk": "unchanged",
        },
        "manoeuvre": burn,
        "assumptions": {
            "spacecraft_mass_kg": mass_kg,
            "specific_impulse_s": DEFAULT_ISP_S,
            "sigma_assumed_m": round(sigma, 1),
            "note": "Impulsive burn on a circular reference orbit; guidance, thrust limits and "
                    "attitude constraints are not modelled. Decision support only.",
        },
    }


def optimize(event: dict, features: dict, latest_message: dict,
             target_miss_m: float = MANOEUVRE_TARGET_MISS_M,
             secondary_events: list[dict] | None = None,
             mass_kg: float = DEFAULT_SPACECRAFT_MASS_KG) -> dict:
    altitude = float(features.get("altitude_km") or event.get("altitude_km") or 550.0)
    n = mean_motion_rad_s(altitude)
    sigma = float(features.get("sigma_t_latest_m") or 400.0)
    hard_body = float(features.get("hard_body_radius_m") or 10.0)
    base_r = relative_state(features, latest_message)
    miss_before = float(np.linalg.norm(base_r))
    pc_before = probability_of_collision(miss_before, sigma, hard_body)

    candidates = []
    for direction in DIRECTIONS:
        for lead in LEAD_TIME_CANDIDATES_H:
            for magnitude in MAGNITUDE_CANDIDATES_MS:
                candidate = _evaluate(base_r, direction, magnitude, lead, n, sigma, hard_body)
                if candidate["miss_after_m"] < target_miss_m:
                    continue
                candidate["propellant_kg"] = round(propellant_kg(magnitude, mass_kg), 3)
                candidate["risk_reduction_pct"] = round(
                    100.0 * (1.0 - candidate["pc_after"] / pc_before) if pc_before > 0 else 100.0, 2
                )
                candidates.append(candidate)

    candidates.sort(key=lambda c: (c["delta_v_ms"], c["lead_hours"]))

    # Drop near-duplicates: keep the cheapest burn for each direction/lead pair.
    seen = set()
    unique = []
    for candidate in candidates:
        key = (candidate["direction"], candidate["lead_hours"])
        if key in seen:
            continue
        seen.add(key)
        unique.append(candidate)

    ranked = unique[:6]

    if secondary_events:
        _screen_secondary(ranked, event, n, features, secondary_events, mass_kg)

    return {
        "event_id": event.get("event_id"),
        "model": "linearised Clohessy–Wiltshire candidate search",
        "target_miss_m": target_miss_m,
        "reference_altitude_km": round(altitude, 2),
        "search_space": {
            "directions": len(DIRECTIONS),
            "lead_times_h": LEAD_TIME_CANDIDATES_H,
            "magnitudes_ms": MAGNITUDE_CANDIDATES_MS,
            "evaluations": len(DIRECTIONS) * len(LEAD_TIME_CANDIDATES_H) * len(MAGNITUDE_CANDIDATES_MS),
        },
        "no_manoeuvre": {
            "miss_distance_m": round(miss_before, 1),
            "pc": round(pc_before, 10),
            "propellant_kg": 0.0,
        },
        "ranked": ranked,
        "recommended": ranked[0] if ranked else None,
        "infeasible": len(ranked) == 0,
        "ranking_basis": "minimum Δv that reaches the target miss distance, then earliest lead time",
        "assumptions": {
            "spacecraft_mass_kg": mass_kg,
            "specific_impulse_s": DEFAULT_ISP_S,
            "note": "Candidate ranking is a screening result for human approval, not an "
                    "autonomous command to a spacecraft.",
        },
    }


def _screen_secondary(ranked: list[dict], event: dict, n: float, features: dict,
                      secondary_events: list[dict], mass_kg: float) -> None:
    """Check each ranked burn against the same satellite's other conjunctions."""
    tca = event.get("tca")
    for candidate in ranked:
        burn_iso = None
        warnings = []
        for other in secondary_events:
            try:
                from .features import parse_time
                other_tca = parse_time(other.get("tca"))
                own_tca = parse_time(tca)
                if other_tca is None or own_tca is None:
                    continue
                burn_time = own_tca.timestamp() - candidate["lead_hours"] * 3600.0
                tau_s = other_tca.timestamp() - burn_time
                if tau_s <= 0 or tau_s > 7 * 86400:
                    continue
                delta_r = cw_displacement(
                    candidate["sign"] * candidate["delta_v_ms"],
                    candidate["axis"], tau_s, n,
                )
                other_state = relative_state(other.get("features") or {}, other.get("latest_message"))
                new_miss = float(np.linalg.norm(other_state + delta_r))
                old_miss = float(np.linalg.norm(other_state))
                if new_miss < 1500.0 and new_miss < old_miss:
                    warnings.append({
                        "event_id": other.get("event_id"),
                        "satellites": other.get("label"),
                        "tca": other.get("tca"),
                        "miss_before_m": round(old_miss, 1),
                        "miss_after_m": round(new_miss, 1),
                    })
            except Exception:
                continue
        candidate["secondary_conjunctions"] = warnings
        candidate["secondary_risk_flag"] = len(warnings) > 0
