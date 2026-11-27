"""Analytic orbit geometry for the 3-D orbital twin.

The 3-D view is reconstructed from each event's regime, altitude and inclination. This is
*analytic* circular-orbit geometry, not ephemeris: no TLE or CDM state vector positions are
invented. Provenance is returned alongside the geometry and surfaced in the interface.
"""

from __future__ import annotations

import math

import numpy as np

from .config import EARTH_RADIUS_KM


def _rotation(axis: str, angle: float) -> np.ndarray:
    c, s = math.cos(angle), math.sin(angle)
    if axis == "x":
        return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


def orbit_path(altitude_km: float, inclination_deg: float, raan_deg: float,
               points: int = 180, u0_deg: float = 0.0, span_deg: float = 360.0) -> np.ndarray:
    """Circular orbit sampled in Earth radii. Returns (points, 3)."""
    radius = (EARTH_RADIUS_KM + max(160.0, float(altitude_km))) / EARTH_RADIUS_KM
    u = np.radians(u0_deg + np.linspace(0.0, span_deg, points))
    local = np.stack([radius * np.cos(u), radius * np.sin(u), np.zeros_like(u)], axis=1)

    inc = math.radians(float(inclination_deg))
    raan = math.radians(float(raan_deg))
    tilt = np.array([[1, 0, 0], [0, math.cos(inc), -math.sin(inc)], [0, math.sin(inc), math.cos(inc)]])
    return local @ (tilt.T @ _rotation("z", raan).T).T


def position_at(altitude_km: float, inclination_deg: float, raan_deg: float,
                u_deg: float) -> list[float]:
    return [round(float(v), 6) for v in orbit_path(altitude_km, inclination_deg, raan_deg,
                                                   points=2, u0_deg=u_deg, span_deg=0.0)[0]]


def _closest_approach(path_a: np.ndarray, path_b: np.ndarray) -> tuple[float, list[float], int, int]:
    diff = path_a[:, None, :] - path_b[None, :, :]
    dist = np.linalg.norm(diff, axis=2)
    i, j = np.unravel_index(np.argmin(dist), dist.shape)
    midpoint = (path_a[i] + path_b[j]) / 2.0
    return float(dist[i, j]), [round(float(v), 6) for v in midpoint], int(i), int(j)


def event_scene(event: dict, risk_level: str = "NOMINAL", probability: float | None = None) -> dict:
    scene = event.get("scene") or {}
    altitude = float(scene.get("altitude_km") or event.get("altitude_km") or 550.0)
    altitude_b = float(scene.get("altitude_b_km") or altitude + 12.0)
    inclination = float(scene.get("inclination_deg") or 60.0)
    raan_a = float(scene.get("raan_a_deg") or 0.0)
    raan_b = float(scene.get("raan_b_deg") or 40.0)

    path_a = orbit_path(altitude, inclination, raan_a, points=150)
    path_b = orbit_path(altitude_b, inclination, raan_b, points=150)
    distance, midpoint, _, _ = _closest_approach(path_a, path_b)

    return {
        "event_id": event.get("event_id"),
        "sat1": event.get("sat1"),
        "sat2": event.get("sat2"),
        "risk_level": risk_level,
        "probability": probability,
        "tca": event.get("tca"),
        "orbit_a": [[round(float(v), 5) for v in p] for p in path_a[::2]],
        "orbit_b": [[round(float(v), 5) for v in p] for p in path_b[::2]],
        "sat1_position": position_at(altitude, inclination, raan_a, 0.0),
        "sat2_position": position_at(altitude_b, inclination, raan_b, 0.0),
        "approach_point": midpoint,
        "scene_altitude_km": altitude,
        "scene_inclination_deg": inclination,
        "geometry_note": "Analytic circular-orbit reconstruction from event regime, altitude and "
                         "inclination. Not ephemeris.",
    }


def overview_scene(events: list[dict]) -> dict:
    """Orbit arcs for the command-centre globe (a handful of representative events)."""
    arcs = []
    for event in events:
        scene = event_scene(
            event,
            risk_level=event.get("risk_band", "NOMINAL"),
            probability=event.get("probability"),
        )
        arcs.append({
            "event_id": scene["event_id"],
            "risk_level": scene["risk_level"],
            "probability": scene["probability"],
            "orbit_a": scene["orbit_a"],
            "orbit_b": scene["orbit_b"],
            "approach_point": scene["approach_point"],
            "sat1": scene["sat1"],
            "sat2": scene["sat2"],
            "tca": scene["tca"],
            "scene_altitude_km": scene["scene_altitude_km"],
        })
    return {
        "arcs": arcs,
        "geometry_note": "Analytic circular-orbit reconstruction; not ephemeris.",
    }
