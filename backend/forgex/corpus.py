"""Deterministic synthetic CDM corpus.

WHY THIS FILE EXISTS
--------------------
The challenge supplies CDM histories; none were present in the repository. To keep the
platform demonstrable *and* honest, this module generates a reproducible corpus of CDM
message histories with an explicitly declared synthetic provenance. Every API payload
carries `synthetic: true` and `source: "SYNTHETIC_DEMO_CORPUS"`.

The generator is physically motivated but is NOT an ephemeris source:
  * miss-distance observations converge toward the final value as TCA approaches,
  * covariance grows with time-to-TCA,
  * a subset of events are resolved by an operator manoeuvre after the cutoff,
  * probability of collision uses an isotropic 2-D approximation.
The real pipeline (`cdm_parser.py` + `features.py` + `model.py`) is dataset-agnostic and
works on genuine CCSDS CDM histories uploaded through the API.
"""

from __future__ import annotations

import hashlib
import json
import math
import os
from datetime import datetime, timedelta, timezone

import numpy as np

from .config import CORPUS_EVENTS, CORPUS_ID, CORPUS_MAX_AGE_DAYS, CORPUS_PATH, CORPUS_SEED, DATA_DIR

MESSAGE_OFFSETS_H = [72.0, 66.0, 60.0, 54.0, 51.0, 49.0, 48.0, 42.0, 36.0, 30.0,
                     24.0, 18.0, 12.0, 8.0, 6.0, 4.0, 2.0, 1.0]

_NAMED_OBJECTS = [
    ("ISS (ZARYA)", 25544, "NASA", "PAYLOAD"),
    ("CSS (TIANHE)", 48274, "CMSA", "PAYLOAD"),
    ("HUBBLE SPACE TELESCOPE", 20580, "NASA", "PAYLOAD"),
    ("SENTINEL-2A", 40697, "ESA", "PAYLOAD"),
    ("SENTINEL-6A", 46984, "ESA / EUMETSAT", "PAYLOAD"),
    ("TERRA", 25994, "NASA", "PAYLOAD"),
    ("AQUA", 27424, "NASA", "PAYLOAD"),
    ("LANDSAT 9", 49260, "USGS / NASA", "PAYLOAD"),
    ("NOAA 20 (JPSS-1)", 43013, "NOAA", "PAYLOAD"),
    ("SUOMI NPP", 37849, "NOAA", "PAYLOAD"),
    ("METOP-C", 43689, "EUMETSAT", "PAYLOAD"),
    ("SWARM-B", 39452, "ESA", "PAYLOAD"),
    ("GRACE-FO 1", 43476, "NASA / GFZ", "PAYLOAD"),
    ("ICESAT-2", 43613, "NASA", "PAYLOAD"),
    ("COSMOS 2251 DEB", 34427, "UNKNOWN", "DEBRIS"),
    ("FENGYUN 1C DEB", 30923, "UNKNOWN", "DEBRIS"),
    ("IRIDIUM 33 DEB", 33776, "UNKNOWN", "DEBRIS"),
    ("CZ-6A DEB", 45611, "UNKNOWN", "DEBRIS"),
    ("SL-16 R/B", 22285, "UNKNOWN", "ROCKET BODY"),
    ("ARIANE 5 R/B", 28532, "UNKNOWN", "ROCKET BODY"),
]

_CONSTELLATIONS = [
    ("STARLINK", 44000, "SpaceX", "PAYLOAD"),
    ("ONEWEB", 47000, "Eutelsat OneWeb", "PAYLOAD"),
    ("IRIDIUM NEXT", 41900, "Iridium", "PAYLOAD"),
    ("GALILEO", 41500, "EU / ESA", "PAYLOAD"),
    ("GPS III", 43800, "USSF", "PAYLOAD"),
    ("GLOBALSTAR", 45300, "Globalstar", "PAYLOAD"),
]


def _object_pool() -> list[tuple[str, int, str, str]]:
    """Build a deterministic object pool (named catalogues + constellation members)."""
    pool = list(_NAMED_OBJECTS)
    for idx, (prefix, base, operator, obj_type) in enumerate(_CONSTELLATIONS):
        for k in range(6):
            pool.append((f"{prefix}-{1000 + idx * 137 + k * 13}", base + k * 7 + idx, operator, obj_type))
    return pool


def _iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def _pc(miss_m: float, sigma_m: float, hard_body_m: float) -> float:
    """Isotropic 2-D probability of collision approximation.

    Pc ≈ (R² / 2σ²) · exp(−d² / 2σ²).  Documented simplification; it deliberately
    ignores the full 2-D covariance projection used operationally (Foster/Chan).
    """
    sigma = max(25.0, float(sigma_m))
    ratio = (hard_body_m ** 2) / (2.0 * sigma ** 2)
    exponent = -0.5 * (max(0.0, miss_m) / sigma) ** 2
    value = ratio * math.exp(exponent)
    return float(min(max(value, 0.0), 0.5))


def _build_event(index: int, anchor: datetime, pool: list) -> dict:
    rng = np.random.default_rng(CORPUS_SEED + index * 7919)

    # ── Orbital regime decides the scene reconstruction parameters ──────────
    roll = rng.random()
    if roll < 0.46:
        regime, alt = "LEO_SUN_SYNCHRONOUS", float(rng.uniform(520, 820))
        inclination = float(rng.normal(97.9, 0.8))
    elif roll < 0.92:
        regime, alt = "LEO", float(rng.uniform(380, 950))
        inclination = float(rng.uniform(41.0, 72.0))
    else:
        regime, alt = "MEO", float(rng.uniform(1900, 2400))
        inclination = float(rng.uniform(55.0, 65.0))

    idx_a = int(rng.integers(0, len(pool)))
    idx_b = int(rng.integers(0, len(pool) - 1))
    if idx_b >= idx_a:
        idx_b += 1
    sat_a, sat_b = pool[idx_a], pool[idx_b]

    # ── Latent final encounter geometry ────────────────────────────────────
    band = rng.random()
    if band < 0.30:
        # Includes 1.0–1.4 km events that are labelled benign — the label boundary is
        # physical, not a clean geometric gap.
        true_miss = float(rng.uniform(30.0, 1400.0))
    elif band < 0.52:
        # The operationally hard band: 48 h out these are genuinely undecidable.
        true_miss = float(rng.uniform(1000.0, 3200.0))
    else:
        true_miss = float(rng.uniform(2800.0, 60000.0))      # benign

    # Operator manoeuvres after the 48 h cutoff resolve ~15% of events. These are the
    # genuine "false positive" tail: history looks threatening, the outcome is safe.
    manoeuvred = bool(rng.random() < 0.15)
    if manoeuvred:
        true_miss = float(rng.uniform(3500.0, 25000.0))

    hard_body = float(rng.uniform(4.0, 18.0))
    sigma_tca = float(rng.uniform(200.0, 1400.0))
    relative_velocity = float(rng.uniform(9.0, 15.5) if regime != "MEO" else rng.uniform(3.0, 6.0))

    # Start of the observed history relative to the final truth. A wide spread means the
    # 48 h snapshot is often a poor estimate — exactly the problem SW-5 is about.
    start_factor = float(np.clip(rng.lognormal(mean=0.0, sigma=0.80), 0.25, 3.2))
    wobble_amp = float(rng.uniform(0.03, 0.20))
    wobble_phase = float(rng.uniform(0, 2 * math.pi))

    tca = anchor - timedelta(days=40) + timedelta(hours=index * (90.0 * 24.0 / CORPUS_EVENTS))
    tca = tca.replace(minute=int(rng.integers(0, 60)), second=int(rng.integers(0, 60)), microsecond=0)

    event_id = f"CX-{tca.year}-{index + 1:04d}"
    messages = []
    for slot, offset_h in enumerate(MESSAGE_OFFSETS_H):
        jitter = float(rng.normal(0, 0.18))
        created = tca - timedelta(hours=max(0.4, offset_h + jitter))

        # Convergence in log space: older messages sit further from the final truth and
        # never become negative, so small miss distances stay physically meaningful.
        age = min(1.0, max(0.0, offset_h / 72.0))
        log_true = math.log(max(true_miss, 1.0))
        drift = math.log(max(0.25, start_factor)) * (age ** 1.15)
        wobble = wobble_amp * math.sin(wobble_phase + slot * 0.9) * (0.4 + age)
        # Uncertainty grows with time-to-TCA and with the covariance magnitude.
        sigma_log = 0.08 + 0.30 * age + 0.00012 * sigma_tca * (1.0 + 1.8 * age)
        observed = math.exp(log_true + drift + wobble + float(rng.normal(0, sigma_log)))

        if slot == len(MESSAGE_OFFSETS_H) - 1:
            observed = true_miss                      # final CDM ≈ truth

        # Covariance degrades with time-to-TCA.
        sigma_scale = 1.0 + 2.4 * age
        sigma_r = sigma_tca * sigma_scale * float(rng.uniform(0.85, 1.15))
        sigma_t = sigma_tca * sigma_scale * float(rng.uniform(0.85, 1.15))
        sigma_n = sigma_tca * sigma_scale * 0.8 * float(rng.uniform(0.85, 1.15))

        phase = float(rng.uniform(0, math.pi))
        rel_r = 0.0
        rel_t = observed * math.cos(phase)
        rel_n = observed * math.sin(phase)

        pc_available = rng.random() < 0.88
        sigma_eff = math.sqrt((sigma_r ** 2 + sigma_t ** 2) / 2.0)
        pc_value = round(_pc(observed, sigma_eff, hard_body), 12) if pc_available else None

        messages.append({
            "message_id": f"CDM-{event_id}-{slot + 1:02d}",
            "creation_time": _iso(created),
            "tca": _iso(tca),
            "sat1": {"name": sat_a[0], "norad_id": sat_a[1], "operator": sat_a[2], "object_type": sat_a[3]},
            "sat2": {"name": sat_b[0], "norad_id": sat_b[1], "operator": sat_b[2], "object_type": sat_b[3]},
            "miss_distance_m": round(observed, 2),
            "relative_velocity_km_s": round(relative_velocity + float(rng.normal(0, 0.05)), 4),
            "relative_position_rtn_m": {"r": round(rel_r, 2), "t": round(rel_t, 2), "n": round(rel_n, 2)},
            "collision_probability": pc_value,
            "hard_body_radius_m": round(hard_body, 2),
            "covariance": {
                "sigma_r_m": round(sigma_r, 2),
                "sigma_t_m": round(sigma_t, 2),
                "sigma_n_m": round(sigma_n, 2),
            },
            "orbit_regime": regime,
            "altitude_km": round(alt + float(rng.normal(0, 3.0)), 2),
            "source": "SYNTHETIC_DEMO_CORPUS",
        })

    messages.sort(key=lambda m: m["creation_time"])

    # Scene reconstruction parameters (demo-only, used purely for the 3D geometry).
    scene = {
        "altitude_km": round(alt, 2),
        "inclination_deg": round(inclination, 3),
        "raan_a_deg": round(float(rng.uniform(0, 360)), 3),
        "raan_b_deg": round(float(rng.uniform(0, 360)), 3),
        "altitude_b_km": round(alt + float(rng.uniform(-18, 18)), 2),
    }

    return {
        "event_id": event_id,
        "tca": _iso(tca),
        "sat1": messages[0]["sat1"],
        "sat2": messages[0]["sat2"],
        "orbit_regime": regime,
        "altitude_km": round(alt, 2),
        "scene": scene,
        "manoeuvred_after_cutoff": manoeuvred,
        "final_outcome": {
            "final_miss_distance_m": round(true_miss, 2),
            "final_pc": round(_pc(true_miss, math.sqrt((sigma_tca ** 2 + sigma_tca ** 2) / 2), hard_body), 12),
            "dangerous": bool(true_miss < 1000.0),
        },
        "messages": messages,
    }


def generate_corpus(anchor: datetime | None = None) -> dict:
    anchor = anchor or datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    pool = _object_pool()
    events = [_build_event(i, anchor, pool) for i in range(CORPUS_EVENTS)]
    events.sort(key=lambda e: e["tca"])

    fingerprint = hashlib.sha1(
        f"{CORPUS_ID}|{CORPUS_SEED}|{_iso(anchor)}|{len(events)}|corpus.py@4".encode("utf-8")
    ).hexdigest()[:16]

    return {
        "corpus_id": f"{CORPUS_ID}:{fingerprint}",
        "synthetic": True,
        "source": "SYNTHETIC_DEMO_CORPUS",
        "generator_version": "corpus.py@1",
        "seed": CORPUS_SEED,
        "generated_at": _iso(anchor),
        "event_count": len(events),
        "message_count": sum(len(e["messages"]) for e in events),
        "label_definition": "final_miss_distance_m < 1000 m (final CDM, at/after TCA)",
        "schema": "forgex-cdm-json-v1",
        "events": events,
    }


def _corpus_age_days(corpus: dict) -> float:
    try:
        generated = datetime.fromisoformat(corpus["generated_at"].replace("Z", "+00:00"))
    except Exception:
        return 1e9
    return (datetime.now(timezone.utc) - generated).total_seconds() / 86400.0


def ensure_corpus(force: bool = False) -> dict:
    """Load the cached corpus, regenerating only when missing/stale/explicitly forced."""
    if not force and os.path.exists(CORPUS_PATH):
        try:
            with open(CORPUS_PATH, "r", encoding="utf-8") as fh:
                corpus = json.load(fh)
            if _corpus_age_days(corpus) <= CORPUS_MAX_AGE_DAYS and corpus.get("events"):
                return corpus
        except Exception:
            pass

    corpus = generate_corpus()
    os.makedirs(DATA_DIR, exist_ok=True)
    with open(CORPUS_PATH, "w", encoding="utf-8") as fh:
        json.dump(corpus, fh)
    return corpus
