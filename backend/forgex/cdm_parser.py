"""CDM ingestion: CCSDS-style KVN, JSON and CSV payloads → normalised events.

Genuine CDM files are key-value notation (KVN). This parser accepts the subset of keys
that matters for risk prediction and tolerates missing fields, which real CDMs often have.
"""

from __future__ import annotations

import csv
import io
import json
import uuid
from datetime import datetime, timezone

from .features import parse_time

# CCSDS CDM keys → internal field names.
_KVN_ALIASES = {
    "CREATION_DATE": "creation_time",
    "CREATION_TIME": "creation_time",
    "TCA": "tca",
    "TIME_OF_CLOSEST_APPROACH": "tca",
    "MISS_DISTANCE": "miss_distance_m",
    "RELATIVE_SPEED": "relative_velocity_m_s",
    "RELATIVE_VELOCITY": "relative_velocity_m_s",
    "COLLISION_PROBABILITY": "collision_probability",
    "PC": "collision_probability",
    "HARD_BODY_RADIUS": "hard_body_radius_m",
    "SAT1_OBJECT": "sat1_name",
    "SAT2_OBJECT": "sat2_name",
    "OBJECT1": "sat1_name",
    "OBJECT2": "sat2_name",
    "SAT1_NORAD_ID": "sat1_norad_id",
    "SAT2_NORAD_ID": "sat2_norad_id",
    "NORAD_CAT_ID1": "sat1_norad_id",
    "NORAD_CAT_ID2": "sat2_norad_id",
    "SAT1_OPERATOR": "sat1_operator",
    "SAT2_OPERATOR": "sat2_operator",
    "SAT1_ALTITUDE": "altitude_km",
    "SAT2_ALTITUDE": "altitude_km",
    "ALTITUDE": "altitude_km",
    "SIGMA_R": "sigma_r_m",
    "SIGMA_T": "sigma_t_m",
    "SIGMA_N": "sigma_n_m",
    "RELATIVE_POSITION_R": "rel_r_m",
    "RELATIVE_POSITION_T": "rel_t_m",
    "RELATIVE_POSITION_N": "rel_n_m",
    "EVENT_ID": "event_id",
    "CONJUNCTION_ID": "event_id",
    "MESSAGE_ID": "message_id",
    "ORBIT_REGIME": "orbit_regime",
}


def _to_float(value):
    if value is None:
        return None
    text = str(value).strip()
    if not text or text.upper() in {"N/A", "NAN", "NULL", "NONE", "-"}:
        return None
    # CCSDS values sometimes carry units in brackets.
    if "[" in text:
        text = text.split("[")[0]
    try:
        return float(text)
    except ValueError:
        return None


def _normalise_message(raw: dict, index: int) -> dict | None:
    mapping = {}
    for key, value in raw.items():
        norm_key = str(key).strip().upper().replace(" ", "_")
        mapping[_KVN_ALIASES.get(norm_key, norm_key.lower())] = value

    creation = parse_time(mapping.get("creation_time"))
    tca = parse_time(mapping.get("tca"))
    if creation is None or tca is None:
        return None

    miss = _to_float(mapping.get("miss_distance_m"))
    if miss is None:
        return None

    rel_speed = _to_float(mapping.get("relative_velocity_m_s"))
    rel_km_s = _to_float(mapping.get("relative_velocity_km_s"))
    if rel_km_s is None:
        rel_km_s = (rel_speed / 1000.0) if rel_speed is not None else None

    covariance = {
        "sigma_r_m": _to_float(mapping.get("sigma_r_m")),
        "sigma_t_m": _to_float(mapping.get("sigma_t_m")),
        "sigma_n_m": _to_float(mapping.get("sigma_n_m")),
    }
    covariance = {k: v for k, v in covariance.items() if v is not None}

    rel_r = _to_float(mapping.get("rel_r_m"))
    rel_t = _to_float(mapping.get("rel_t_m"))
    rel_n = _to_float(mapping.get("rel_n_m"))
    relative_position = {}
    if rel_r is not None or rel_t is not None or rel_n is not None:
        relative_position = {"r": rel_r or 0.0, "t": rel_t or 0.0, "n": rel_n or 0.0}

    return {
        "message_id": str(mapping.get("message_id") or f"UPL-{index:03d}"),
        "creation_time": creation.isoformat().replace("+00:00", "Z"),
        "tca": tca.isoformat().replace("+00:00", "Z"),
        "sat1": {
            "name": str(mapping.get("sat1_name") or "OBJECT-1"),
            "norad_id": int(_to_float(mapping.get("sat1_norad_id")) or 0),
            "operator": str(mapping.get("sat1_operator") or "UNKNOWN"),
            "object_type": str(mapping.get("sat1_object_type") or "UNKNOWN"),
        },
        "sat2": {
            "name": str(mapping.get("sat2_name") or "OBJECT-2"),
            "norad_id": int(_to_float(mapping.get("sat2_norad_id")) or 0),
            "operator": str(mapping.get("sat2_operator") or "UNKNOWN"),
            "object_type": str(mapping.get("sat2_object_type") or "UNKNOWN"),
        },
        "miss_distance_m": miss,
        "relative_velocity_km_s": rel_km_s,
        "relative_position_rtn_m": relative_position,
        "collision_probability": _to_float(mapping.get("collision_probability")),
        "hard_body_radius_m": _to_float(mapping.get("hard_body_radius_m")) or 10.0,
        "covariance": covariance,
        "orbit_regime": str(mapping.get("orbit_regime") or "UNKNOWN"),
        "altitude_km": _to_float(mapping.get("altitude_km")) or 0.0,
        "source": "UPLOADED_CDM",
    }


def parse_kvn(text: str) -> list[dict]:
    """Parse CCSDS key-value notation. Blocks are separated by blank lines."""
    messages = []
    current: dict = {}
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped:
            if current:
                messages.append(current)
                current = {}
            continue
        if stripped.startswith("COMMENT") or stripped.startswith("#"):
            continue
        if "=" in stripped:
            key, value = stripped.split("=", 1)
        elif ":" in stripped:
            key, value = stripped.split(":", 1)
            if len(key) > 24:      # not a KVN key
                continue
        else:
            continue
        current[key.strip()] = value.strip()
    if current:
        messages.append(current)
    return messages


def parse_payload(filename: str, content: str) -> dict:
    """Parse an uploaded CDM file into normalised events.

    Returns {"events": [...], "warnings": [...], "format": str}.
    """
    warnings: list[str] = []
    events: list[dict] = []
    name = (filename or "").lower()

    raw_messages: list[dict] = []
    fmt = "unknown"

    if name.endswith(".json") or content.lstrip().startswith(("{", "[")):
        fmt = "json"
        try:
            data = json.loads(content)
        except json.JSONDecodeError as exc:
            return {"events": [], "warnings": [f"Invalid JSON: {exc}"], "format": fmt}

        if isinstance(data, dict):
            if "events" in data and isinstance(data["events"], list):
                events = data["events"]
            elif "messages" in data and isinstance(data["messages"], list):
                raw_messages = data["messages"]
            else:
                raw_messages = [data]
        elif isinstance(data, list):
            raw_messages = data
    elif name.endswith(".csv"):
        fmt = "csv"
        reader = csv.DictReader(io.StringIO(content))
        raw_messages = [dict(row) for row in reader]
    else:
        fmt = "kvn"
        raw_messages = parse_kvn(content)

    normalised = []
    for i, raw in enumerate(raw_messages):
        msg = _normalise_message(raw, i)
        if msg is None:
            warnings.append(f"message {i + 1} skipped: missing creation time, TCA or miss distance")
            continue
        normalised.append(msg)

    if events:
        # Already event-shaped JSON: validate minimally and keep grouping.
        valid = []
        for ev in events:
            if not ev.get("messages"):
                warnings.append(f"event {ev.get('event_id')} skipped: no messages")
                continue
            valid.append(ev)
        return {"events": valid, "warnings": warnings, "format": fmt}

    if not normalised:
        return {"events": [], "warnings": warnings or ["No valid CDM messages found"], "format": fmt}

    # Group messages into conjunction events by object pair + TCA (event identity).
    grouped: dict[str, list[dict]] = {}
    for msg in normalised:
        ids = sorted([msg["sat1"]["norad_id"], msg["sat2"]["norad_id"]])
        key = f"{ids[0]}-{ids[1]}-{msg['tca'][:19]}"
        grouped.setdefault(key, []).append(msg)

    built = []
    for key, messages in grouped.items():
        messages.sort(key=lambda m: m["creation_time"])
        first = messages[0]
        final = messages[-1]
        built.append({
            "event_id": f"UPL-{uuid.uuid5(uuid.NAMESPACE_URL, key).hex[:10].upper()}",
            "tca": first["tca"],
            "sat1": first["sat1"],
            "sat2": first["sat2"],
            "orbit_regime": first.get("orbit_regime", "UNKNOWN"),
            "altitude_km": first.get("altitude_km", 0.0),
            "scene": {
                "altitude_km": first.get("altitude_km", 550.0),
                "inclination_deg": 60.0,
                "raan_a_deg": 0.0,
                "raan_b_deg": 40.0,
                "altitude_b_km": first.get("altitude_km", 550.0) + 12.0,
            },
            "final_outcome": {
                "final_miss_distance_m": final["miss_distance_m"],
                "final_pc": final.get("collision_probability"),
                "dangerous": bool(final["miss_distance_m"] < 1000.0),
            },
            "manoeuvred_after_cutoff": False,
            "messages": messages,
            "source": "UPLOADED_CDM",
        })
        warnings.append(
            f"event {built[-1]['event_id']}: {len(messages)} messages, "
            f"label inferred from the final message"
        )

    return {"events": built, "warnings": warnings, "format": fmt}


def dataset_summary(corpus: dict) -> dict:
    generated = corpus.get("generated_at")
    try:
        dt = datetime.fromisoformat(str(generated).replace("Z", "+00:00"))
    except Exception:
        dt = None
    return {
        "corpus_id": corpus.get("corpus_id"),
        "synthetic": bool(corpus.get("synthetic")),
        "source": corpus.get("source"),
        "schema": corpus.get("schema"),
        "seed": corpus.get("seed"),
        "generated_at": generated,
        "generated_age_days": round((datetime.now(timezone.utc) - dt).total_seconds() / 86400.0, 2) if dt else None,
        "event_count": corpus.get("event_count"),
        "message_count": corpus.get("message_count"),
        "label_definition": corpus.get("label_definition"),
        "cutoff_hours": 48,
    }
