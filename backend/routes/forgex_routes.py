"""FORGE-X API — CDM risk prediction, decisions, manoeuvres and model evaluation."""

from __future__ import annotations

import math
import time
from datetime import datetime, timezone

from flask import Blueprint, jsonify, request

from forgex.config import DANGEROUS_MISS_THRESHOLD_M, MANOEUVRE_TARGET_MISS_M
from forgex.service import forge_service
from services.orbit_service import propagate_all
from services.tle_service import fetch_tle_data

forge_bp = Blueprint("forgex", __name__)


def _error(message: str, status: int = 400):
    return jsonify({"status": "error", "message": message}), status


@forge_bp.route("/api/forgex/overview", methods=["GET"])
def overview():
    try:
        return jsonify(forge_service.overview())
    except Exception as exc:
        return _error(f"overview failed: {exc}", 500)


@forge_bp.route("/api/forgex/events", methods=["GET"])
def events():
    try:
        limit = min(260, max(1, int(request.args.get("limit", 60))))
    except ValueError:
        limit = 60
    payload = forge_service.list_events(
        limit=limit,
        risk=request.args.get("risk"),
        action=request.args.get("action"),
        regime=request.args.get("regime"),
        search=request.args.get("search"),
        sort=request.args.get("sort", "risk"),
    )
    return jsonify(payload)


@forge_bp.route("/api/forgex/events/<event_id>", methods=["GET"])
def event_detail(event_id: str):
    detail = forge_service.event_detail(event_id)
    if detail is None:
        return _error("event not found", 404)
    return jsonify(detail)


@forge_bp.route("/api/forgex/predict/<event_id>", methods=["GET", "POST"])
def predict_event(event_id: str):
    payload = forge_service.predict_event(event_id)
    if payload is None:
        return _error("event not found", 404)
    return jsonify(payload)


@forge_bp.route("/api/forgex/model/performance", methods=["GET"])
def model_performance():
    return jsonify(forge_service.model_performance())


@forge_bp.route("/api/forgex/model/retrain", methods=["POST"])
def model_retrain():
    try:
        return jsonify({"status": "success", "metrics": forge_service.retrain()})
    except Exception as exc:
        return _error(f"retraining failed: {exc}", 500)


@forge_bp.route("/api/forgex/maneuver/optimize", methods=["POST"])
def maneuver_optimize():
    body = request.get_json(silent=True) or {}
    event_id = body.get("event_id")
    if not event_id:
        return _error("event_id is required")
    try:
        target = float(body.get("target_miss_m", MANOEUVRE_TARGET_MISS_M))
    except (TypeError, ValueError):
        target = MANOEUVRE_TARGET_MISS_M
    payload = forge_service.maneuver_optimize(event_id, target)
    if payload is None:
        return _error("event not found", 404)
    return jsonify({"status": "success", **payload})


@forge_bp.route("/api/forgex/maneuver/simulate", methods=["POST"])
def maneuver_simulate():
    body = request.get_json(silent=True) or {}
    event_id = body.get("event_id")
    if not event_id:
        return _error("event_id is required")
    try:
        magnitude = float(body.get("magnitude_ms", 0.1))
        lead = float(body.get("lead_hours", 2.0))
        target = float(body.get("target_miss_m", MANOEUVRE_TARGET_MISS_M))
    except (TypeError, ValueError):
        return _error("magnitude_ms, lead_hours and target_miss_m must be numeric")
    if magnitude < 0 or magnitude > 25:
        return _error("magnitude_ms must be between 0 and 25")
    if lead <= 0 or lead > 72:
        return _error("lead_hours must be between 0 and 72")

    payload = forge_service.maneuver_simulate(
        event_id, body.get("direction", "ALONG_TRACK_POS"), magnitude, lead, target
    )
    if payload is None:
        return _error("event not found", 404)
    return jsonify({"status": "success", **payload})


@forge_bp.route("/api/forgex/cdm/upload", methods=["POST"])
def cdm_upload():
    content = None
    filename = "upload.cdm"

    if "file" in request.files:
        uploaded = request.files["file"]
        filename = uploaded.filename or filename
        content = uploaded.read().decode("utf-8", errors="replace")
    else:
        body = request.get_json(silent=True) or {}
        content = body.get("content")
        filename = body.get("filename", filename)

    if not content:
        return _error("no CDM content supplied (multipart 'file' or JSON 'content')")

    try:
        return jsonify(forge_service.upload(filename, content))
    except Exception as exc:
        return _error(f"upload failed: {exc}", 500)


@forge_bp.route("/api/forgex/scene", methods=["GET"])
def scene():
    payload = forge_service.scene(request.args.get("event_id"))
    if payload.get("status") == "error":
        return _error(payload.get("message", "scene failed"), 404)
    return jsonify(payload)


@forge_bp.route("/api/forgex/dataset", methods=["GET"])
def dataset():
    return jsonify(forge_service.dataset())


# ── Live tracked objects ────────────────────────────────────────────────────
# Real CelesTrak GP elements propagated with SGP4 to the request time. This is a
# situational-awareness layer only: it does not feed the collision model, whose
# inputs are strictly the historical CDM bytes.
LIVE_GROUPS = ("stations", "visual")
LIVE_CACHE_SECONDS = 20
_live_cache = {"at": 0.0, "payload": None}


@forge_bp.route("/api/forgex/live", methods=["GET"])
def live_objects():
    now = time.time()
    if _live_cache["payload"] and now - _live_cache["at"] < LIVE_CACHE_SECONDS:
        return jsonify(_live_cache["payload"])

    observed = datetime.now(timezone.utc)
    seen: dict[int, dict] = {}
    groups_used: list[str] = []
    failures: list[str] = []

    for group in LIVE_GROUPS:
        try:
            elements = fetch_tle_data(group)
        except Exception as exc:  # network or parse failure: degrade, do not fail the page
            failures.append(f"{group}: {exc}")
            continue
        if elements:
            groups_used.append(group)
        for position in propagate_all(elements, observed):
            if position.norad_id in seen:
                continue
            # propagate_* returns ECI coordinates in Earth radii; re-axis for the renderer.
            x, y, z = position.x, position.z, -position.y
            if not all(math.isfinite(v) for v in (x, y, z)):
                continue
            seen[position.norad_id] = {
                "norad_id": position.norad_id,
                "name": position.name,
                "x": round(x, 5),
                "y": round(y, 5),
                "z": round(z, 5),
                "alt_km": round(position.alt, 1),
                "group": group,
            }

    if not seen:
        return _error("no live objects available (CelesTrak unreachable)", 503)

    payload = {
        "status": "success",
        "source": "CelesTrak GP elements · SGP4 propagation",
        "time": observed.isoformat(),
        "groups": groups_used,
        "count": len(seen),
        "satellites": sorted(seen.values(), key=lambda row: row["name"]),
        "failures": failures,
    }
    _live_cache.update({"at": now, "payload": payload})
    return jsonify(payload)


@forge_bp.route("/api/forgex/config", methods=["GET"])
def config():
    return jsonify({
        "status": "success",
        "cutoff_hours": 48,
        "dangerous_miss_threshold_m": DANGEROUS_MISS_THRESHOLD_M,
        "manoeuvre_target_miss_m": MANOEUVRE_TARGET_MISS_M,
        "label_definition": "final miss distance < 1000 m",
    })
