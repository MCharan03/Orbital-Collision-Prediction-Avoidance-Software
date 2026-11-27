"""Manoeuvre decision engine.

Deliberately separated from the ML model: the model produces a calibrated probability,
this module turns a probability + evidence quality into an operational action using
configurable policy thresholds. Nothing here calls the model.
"""

from __future__ import annotations

from .config import DECISION_POLICY, DANGEROUS_MISS_THRESHOLD_M


def decide(probability: float | None, confidence: float | None, features: dict,
           policy: dict | None = None) -> dict:
    policy = {**DECISION_POLICY, **(policy or {})}
    thresholds = {
        "manoeuvre_probability": policy["manoeuvre_probability"],
        "no_manoeuvre_probability": policy["no_manoeuvre_probability"],
        "min_confidence": policy["min_confidence"],
        "review_band": [policy["review_band_low"], policy["review_band_high"]],
        "max_covariance_sigma_m": policy["max_covariance_sigma_m"],
    }

    if probability is None or confidence is None:
        return {
            "action": "HUMAN REVIEW",
            "reason_code": "NO_MODEL",
            "rationale": "No trained model is available, so the event cannot be triaged automatically.",
            "reasons": ["Model status: NOT TRAINED", "Operator assessment required"],
            "thresholds": thresholds,
        }

    reasons: list[str] = []
    sigma_t = float(features.get("sigma_t_latest_m") or 0.0)
    n_messages = float(features.get("n_messages") or 0.0)
    miss_latest = float(features.get("miss_latest_m") or 0.0)
    trend = float(features.get("miss_trend_m_per_h") or 0.0)
    pc_latest = float(features.get("pc_latest_log10") or -14.0)

    reasons.append(f"Calibrated dangerous-event probability {probability:.1%} (confidence {confidence:.0%})")
    reasons.append(f"Latest pre-cutoff miss distance {miss_latest:,.0f} m versus a "
                   f"{DANGEROUS_MISS_THRESHOLD_M:,.0f} m danger threshold")
    if trend < 0:
        reasons.append(f"Miss distance is closing at {abs(trend):,.0f} m/h across the history")
    elif trend > 0:
        reasons.append(f"Miss distance is opening at {trend:,.0f} m/h across the history")
    if pc_latest > -14.0:
        reasons.append(f"Reported Pc ≈ {10 ** pc_latest:.2e}")
    else:
        reasons.append("No Pc was reported before the cutoff; geometry features carry the prediction")

    # Escalation guards run before the probability bands.
    if sigma_t > policy["max_covariance_sigma_m"]:
        reasons.append(f"Along-track σ of {sigma_t:,.0f} m exceeds the "
                       f"{policy['max_covariance_sigma_m']:,.0f} m confidence limit")
        return {
            "action": "HUMAN REVIEW",
            "reason_code": "COVARIANCE_UNRELIABLE",
            "rationale": "Covariance is too large to trust an automated decision. An analyst must review.",
            "reasons": reasons,
            "thresholds": thresholds,
        }

    if n_messages < policy["min_messages_for_auto"]:
        reasons.append(f"Only {int(n_messages)} CDM message(s) before the cutoff — insufficient history")
        return {
            "action": "HUMAN REVIEW",
            "reason_code": "INSUFFICIENT_HISTORY",
            "rationale": "Too few CDM messages exist before the 48-hour cutoff to automate a decision.",
            "reasons": reasons,
            "thresholds": thresholds,
        }

    if confidence < policy["min_confidence"]:
        reasons.append(f"Confidence {confidence:.0%} is below the {policy['min_confidence']:.0%} automation floor")
        return {
            "action": "HUMAN REVIEW",
            "reason_code": "LOW_CONFIDENCE",
            "rationale": "The prediction is too uncertain for an automated recommendation.",
            "reasons": reasons,
            "thresholds": thresholds,
        }

    if probability >= policy["manoeuvre_probability"]:
        reasons.append("Probability exceeds the manoeuvre threshold; a collision-avoidance plan is recommended")
        return {
            "action": "MANOEUVRE",
            "reason_code": "HIGH_PROBABILITY",
            "rationale": "Predicted final risk is high and the evidence is well constrained. "
                         "Plan a collision-avoidance manoeuvre and route it for human approval.",
            "reasons": reasons,
            "thresholds": thresholds,
        }

    if probability <= policy["no_manoeuvre_probability"]:
        reasons.append("Probability is below the stand-down threshold; no manoeuvre is warranted")
        return {
            "action": "NO MANOEUVRE",
            "reason_code": "LOW_PROBABILITY",
            "rationale": "Predicted final risk is low. Hold the orbit and continue monitoring; "
                         "a burn here would spend propellant for no measurable risk reduction.",
            "reasons": reasons,
            "thresholds": thresholds,
        }

    reasons.append("Probability lies inside the review band between the stand-down and manoeuvre thresholds")
    return {
        "action": "HUMAN REVIEW",
        "reason_code": "AMBIGUOUS",
        "rationale": "The prediction is genuinely ambiguous. Neither burning propellant nor standing "
                     "down is clearly justified, so an analyst must decide.",
        "reasons": reasons,
        "thresholds": thresholds,
    }
