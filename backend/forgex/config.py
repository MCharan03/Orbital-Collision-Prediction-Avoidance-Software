"""FORGE-X configuration — paths, scientific thresholds and decision policy."""

from __future__ import annotations

import os

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))   # backend/
DATA_DIR = os.path.join(BASE_DIR, "data", "forgex")
CORPUS_PATH = os.path.join(DATA_DIR, "cdm_corpus.json")
MODELS_DIR = os.path.join(BASE_DIR, "models")
MODEL_PATH = os.path.join(MODELS_DIR, "forgex_cdm_model.joblib")
METRICS_PATH = os.path.join(DATA_DIR, "model_metrics.json")

# ── Task definition ──────────────────────────────────────────────────────────
# SW-5: use only CDM messages available at least this many hours before TCA.
PREDICTION_CUTOFF_HOURS = 48

# The classification target is the *final* event outcome: a conjunction whose
# final miss distance falls below this threshold is operationally dangerous.
DANGEROUS_MISS_THRESHOLD_M = 1000.0

HARD_BODY_RADIUS_M = 10.0

# ── Demo corpus ──────────────────────────────────────────────────────────────
CORPUS_SEED = 20260214
CORPUS_EVENTS = 260
CORPUS_ID = "forgex-synthetic-cdm-v1"
CORPUS_MAX_AGE_DAYS = 30

# ── Decision policy (kept deliberately separate from the ML model) ──────────
DECISION_POLICY = {
    "manoeuvre_probability": 0.70,
    "no_manoeuvre_probability": 0.20,
    "min_confidence": 0.65,
    "review_band_low": 0.35,
    "review_band_high": 0.65,
    "max_covariance_sigma_m": 6000.0,
    "min_messages_for_auto": 3,
}

# ── Manoeuvre optimisation defaults ─────────────────────────────────────────
MANOEUVRE_TARGET_MISS_M = 2000.0
DEFAULT_SPACECRAFT_MASS_KG = 1200.0
DEFAULT_ISP_S = 220.0
STANDARD_GRAVITY = 9.80665

EARTH_MU_KM3_S2 = 398600.4418
EARTH_RADIUS_KM = 6371.0
