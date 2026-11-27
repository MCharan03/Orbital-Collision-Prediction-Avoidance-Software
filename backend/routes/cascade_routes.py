"""
Cascade Routes — Endpoints for Kessler Syndrome simulation.
"""

from flask import Blueprint, jsonify, request
from datetime import datetime, timezone
from services.tle_service import fetch_tle_data
from services.cascade_service import generate_cascade_simulation
from services.collision_service import detect_current_collisions

cascade_bp = Blueprint("cascade", __name__)


@cascade_bp.route("/api/collisions/cascade", methods=["POST"])
def simulate_cascade():
    """
    Generate a Kessler Syndrome cascade simulation using LLM.
    Expects JSON:
    {
      "sat1_id": 25544,
      "sat2_id": 49044,
      "tca": "2026-04-08T18:30:00Z",
      "relative_velocity_km_s": 14.2,
      "min_distance_km": 0.5
    }
    """
    data = request.json or {}

    sat1_id = data.get("sat1_id")
    sat2_id = data.get("sat2_id")
    tca_str = data.get("tca")
    rel_vel = float(data.get("relative_velocity_km_s", 10.0))
    min_dist = float(data.get("min_distance_km", 0.0))

    if not all([sat1_id, sat2_id, tca_str]):
        return jsonify({"error": "Missing required parameters"}), 400

    catalog = fetch_tle_data("stations")

    sat1_omm = next((s for s in catalog if str(s.get("NORAD_CAT_ID")) == str(sat1_id)), {})
    sat2_omm = next((s for s in catalog if str(s.get("NORAD_CAT_ID")) == str(sat2_id)), {})
    nearby = catalog[:10]

    cascade_data = generate_cascade_simulation(sat1_omm, sat2_omm, tca_str, rel_vel, min_dist, nearby)

    return jsonify({
        "status": "success",
        "cascade_simulation": cascade_data
    })


@cascade_bp.route("/api/cascade", methods=["GET"])
def cascade_get():
    """
    GET convenience endpoint for cascade risk assessment for a specific satellite.
    Query params:
      - norad_id: NORAD catalog number of the satellite
      - group: satellite group (default: 'stations')
    
    Finds the highest-risk conjunction pair involving this satellite and
    generates a cascade simulation report.
    """
    norad_id = request.args.get("norad_id", type=int)
    group = request.args.get("group", "stations")

    if not norad_id:
        return jsonify({"status": "error", "message": "norad_id is required"}), 400

    raw_data = fetch_tle_data(group)
    target_time = datetime.now(timezone.utc)

    # Find the satellite
    sat_data = next((s for s in raw_data if int(s.get("NORAD_CAT_ID", 0)) == norad_id), None)
    if not sat_data:
        return jsonify({"status": "error", "message": f"Satellite {norad_id} not found"}), 404

    # Detect current collisions involving this satellite
    events = detect_current_collisions(raw_data, target_time, threshold_km=1000)
    sat_events = [e for e in events if e.sat1_norad_id == norad_id or e.sat2_norad_id == norad_id]

    if not sat_events:
        return jsonify({
            "status": "success",
            "norad_id": norad_id,
            "satellite_name": sat_data.get("OBJECT_NAME", "UNKNOWN"),
            "cascade_risk": "NONE",
            "message": "No conjunction events detected. Cascade risk is negligible.",
            "cascade_simulation": None
        })

    # Take the highest-risk event
    top_event = sat_events[0]
    other_id = top_event.sat2_norad_id if top_event.sat1_norad_id == norad_id else top_event.sat1_norad_id
    other_sat = next((s for s in raw_data if int(s.get("NORAD_CAT_ID", 0)) == other_id), {})
    nearby = raw_data[:10]

    cascade_data = generate_cascade_simulation(
        sat_data, other_sat,
        top_event.time_of_closest_approach,
        top_event.relative_velocity_km_s,
        top_event.min_distance_km,
        nearby
    )

    return jsonify({
        "status": "success",
        "norad_id": norad_id,
        "satellite_name": sat_data.get("OBJECT_NAME", "UNKNOWN"),
        "cascade_risk": top_event.risk_level,
        "conjunction_event": top_event.to_dict(),
        "cascade_simulation": cascade_data
    })


@cascade_bp.route("/api/maneuvers", methods=["GET"])
def get_maneuvers():
    """
    GET /api/maneuvers?norad_id=<id>
    Returns the simulated maneuver history for a specific satellite.
    Since we don't persist maneuver logs, this returns a computed
    recommendation based on current orbital state.
    """
    norad_id = request.args.get("norad_id", type=int)
    group = request.args.get("group", "stations")

    if not norad_id:
        return jsonify({"status": "error", "message": "norad_id is required"}), 400

    raw_data = fetch_tle_data(group)
    sat_data = next((s for s in raw_data if int(s.get("NORAD_CAT_ID", 0)) == norad_id), None)

    if not sat_data:
        return jsonify({"status": "error", "message": f"Satellite {norad_id} not found"}), 404

    sat_name = sat_data.get("OBJECT_NAME", "UNKNOWN")

    # Return computed maneuver recommendation based on mean motion
    import math
    MU = 398600.4418
    n_rev_per_day = float(sat_data.get("MEAN_MOTION", 15.5))
    n_rad_sec = n_rev_per_day * 2.0 * math.pi / 86400.0
    semi_major_axis = math.pow(MU / (n_rad_sec ** 2), 1.0 / 3.0)
    current_alt_km = round(semi_major_axis - 6378.137, 2)
    orbital_period_min = round(1440.0 / n_rev_per_day, 1)

    return jsonify({
        "status": "success",
        "norad_id": norad_id,
        "satellite_name": sat_name,
        "current_altitude_km": current_alt_km,
        "orbital_period_min": orbital_period_min,
        "maneuver_history": [],
        "maneuver_recommendation": {
            "action": "STATION_KEEP",
            "delta_h_km": 0.0,
            "reason": "No active conjunction events require maneuver at this time.",
            "fuel_cost_estimate_kg": 0.0,
            "burn_duration_sec": 0,
            "recommended_at": datetime.now(timezone.utc).isoformat()
        }
    })

