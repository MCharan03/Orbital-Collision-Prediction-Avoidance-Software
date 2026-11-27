"""FORGE-X orchestration service.

Loads (or generates) the CDM corpus, builds cutoff-safe features, ensures a model artifact,
and assembles the payloads consumed by the command centre. All heavy work happens once and is
cached; model training is lazy.
"""

from __future__ import annotations

import json
import os
import threading
from datetime import datetime, timezone

from . import model as model_engine
from .cdm_parser import dataset_summary, parse_payload
from .config import DATA_DIR, DECISION_POLICY, MANOEUVRE_TARGET_MISS_M, PREDICTION_CUTOFF_HOURS
from .corpus import ensure_corpus
from .decision import decide
from .features import (
    FEATURE_LABELS,
    classify_band,
    compute_features,
    label_for_event,
    label_source,
    parse_time,
    safe_round,
)
from .geometry import event_scene, overview_scene
from .maneuver import optimize, simulate

UPLOADS_PATH = os.path.join(DATA_DIR, "uploads.json")


def _iso_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _policy_snapshot() -> dict:
    return {
        "manoeuvre_probability": DECISION_POLICY["manoeuvre_probability"],
        "no_manoeuvre_probability": DECISION_POLICY["no_manoeuvre_probability"],
        "min_confidence": DECISION_POLICY["min_confidence"],
        "review_band": [DECISION_POLICY["review_band_low"], DECISION_POLICY["review_band_high"]],
        "max_covariance_sigma_m": DECISION_POLICY["max_covariance_sigma_m"],
    }


class ForgeService:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._ready = False
        self._corpus: dict | None = None
        self._events: list[dict] = []
        self._features: dict[str, dict] = {}
        self._bundle: dict | None = None
        self._predictions: dict[str, dict] = {}
        self._explanations: dict[str, dict] = {}
        self._uploads: list[dict] = []

    # ── bootstrap ────────────────────────────────────────────────────────────
    def _bootstrap(self) -> None:
        if self._ready:
            return
        corpus = ensure_corpus()
        self._corpus = corpus
        self._events = list(corpus.get("events", []))
        self._load_uploads()

        self._features = {}
        for event in self._events:
            try:
                self._features[event["event_id"]] = compute_features(event, PREDICTION_CUTOFF_HOURS)
            except Exception as exc:
                print(f"[FORGE-X] feature build failed for {event.get('event_id')}: {exc}")

        self._ensure_model()
        self._score_all()
        self._ready = True

    def _load_uploads(self) -> None:
        if not os.path.exists(UPLOADS_PATH):
            return
        try:
            with open(UPLOADS_PATH, "r", encoding="utf-8") as fh:
                payload = json.load(fh)
            for event in payload.get("events", []):
                self._events.append(event)
                try:
                    self._features[event["event_id"]] = compute_features(event, PREDICTION_CUTOFF_HOURS)
                except Exception:
                    continue
                self._uploads.append(event["event_id"])
        except Exception as exc:
            print(f"[FORGE-X] could not read uploads: {exc}")

    def _training_records(self) -> list[dict]:
        records = []
        for event in self._events:
            if event.get("source") == "UPLOADED_CDM":
                continue
            features = self._features.get(event["event_id"])
            if not features:
                continue
            records.append({
                "event_id": event["event_id"],
                "tca": event["tca"],
                "features": features["features"],
                "label": label_for_event(event),
            })
        return records

    def _ensure_model(self) -> None:
        bundle = model_engine.load_bundle()
        corpus_id = (self._corpus or {}).get("corpus_id")
        if bundle is not None and bundle.get("corpus_id") == corpus_id:
            self._bundle = bundle
            return
        try:
            records = self._training_records()
            bundle = model_engine.train(records, corpus_id or "unknown")
            model_engine.save_bundle(bundle)
            self._bundle = bundle
        except Exception as exc:
            print(f"[FORGE-X] model training failed: {exc}")
            self._bundle = None

    def _score_all(self) -> None:
        self._predictions = {}
        ids = [e["event_id"] for e in self._events if e["event_id"] in self._features]
        feature_dicts = [self._features[i]["features"] for i in ids]
        probabilities = model_engine.predict_batch(self._bundle, feature_dicts)

        for event_id, probability in zip(ids, probabilities):
            features = self._features[event_id]["features"]
            quality = 0.60 + 0.40 * min(1.0, float(features.get("n_messages", 0)) / 4.0)
            confidence = None
            if probability is not None:
                confidence = max(probability, 1.0 - probability) * quality
            decision = decide(probability, confidence, features)
            self._predictions[event_id] = {
                "probability": None if probability is None else round(probability, 4),
                "confidence": None if confidence is None else round(confidence, 4),
                "band": classify_band(probability) if probability is not None else "UNKNOWN",
                "decision": decision,
                "model_status": "TRAINED" if self._bundle else "NOT_TRAINED",
                "model_version": self._bundle["version"] if self._bundle else None,
            }

    # ── summaries ────────────────────────────────────────────────────────────
    def _event_index(self) -> dict[str, dict]:
        return {e["event_id"]: e for e in self._events}

    def _latest_message(self, event: dict) -> dict | None:
        feature_row = self._features.get(event["event_id"])
        if not feature_row:
            return None
        used = set(feature_row["used_message_ids"])
        used_messages = [m for m in event.get("messages", []) if m.get("message_id") in used]
        return used_messages[-1] if used_messages else None

    def _summary(self, event: dict) -> dict:
        feature_row = self._features.get(event["event_id"], {})
        features = feature_row.get("features", {})
        prediction = self._predictions.get(event["event_id"], {})
        latest = self._latest_message(event) or {}
        outcome = label_source(event)
        decision = prediction.get("decision") or {}

        return {
            "event_id": event["event_id"],
            "tca": event.get("tca"),
            "label": f"{event['sat1']['name']} vs {event['sat2']['name']}",
            "sat1": event.get("sat1"),
            "sat2": event.get("sat2"),
            "orbit_regime": event.get("orbit_regime", "UNKNOWN"),
            "altitude_km": safe_round(features.get("altitude_km") or event.get("altitude_km"), 1),
            "latest_miss_m": safe_round(features.get("miss_latest_m"), 1),
            "relative_velocity_km_s": safe_round(latest.get("relative_velocity_km_s"), 3),
            "pc_latest": latest.get("collision_probability"),
            "messages_used": feature_row.get("messages_used", 0),
            "messages_total": len(event.get("messages", [])),
            "cutoff": feature_row.get("cutoff"),
            "probability": prediction.get("probability"),
            "confidence": prediction.get("confidence"),
            "risk_band": prediction.get("band", "UNKNOWN"),
            "action": decision.get("action", "HUMAN REVIEW"),
            "action_reason": decision.get("reason_code"),
            "decision_rationale": decision.get("rationale"),
            "actual_dangerous": outcome.get("dangerous"),
            "final_miss_m": outcome.get("final_miss_distance_m"),
            "source": event.get("source", "SYNTHETIC_DEMO_CORPUS"),
        }

    # ── public payloads ──────────────────────────────────────────────────────
    def overview(self) -> dict:
        with self._lock:
            self._bootstrap()

        summaries = [self._summary(e) for e in self._events]
        predicted = [s for s in summaries if s["probability"] is not None]

        bands = {"CRITICAL": 0, "ELEVATED": 0, "WATCH": 0, "NOMINAL": 0, "UNKNOWN": 0}
        actions = {"MANOEUVRE": 0, "NO MANOEUVRE": 0, "HUMAN REVIEW": 0}
        for summary in summaries:
            bands[summary["risk_band"]] = bands.get(summary["risk_band"], 0) + 1
            actions[summary["action"]] = actions.get(summary["action"], 0) + 1

        now = datetime.now(timezone.utc)
        upcoming = []
        for event in self._events:
            tca = parse_time(event.get("tca"))
            if tca and tca > now:
                upcoming.append(tca)
        upcoming.sort()

        highest_risk = sorted(
            [s for s in summaries if s["probability"] is not None],
            key=lambda s: s["probability"], reverse=True,
        )[:8]

        upcoming_rows = [
            s for s in summaries
            if s["tca"] and parse_time(s["tca"]) and parse_time(s["tca"]) > now
        ]
        closest = sorted(upcoming_rows, key=lambda s: s["tca"])[:6]

        recent = sorted(
            [s for s in summaries if s["tca"]],
            key=lambda s: s["tca"], reverse=True,
        )[:8]

        metrics = self._bundle["metrics"] if self._bundle else None
        corpus_info = dataset_summary(self._corpus or {})

        scene_events = []
        index = self._event_index()
        for summary in highest_risk[:6]:
            event = dict(index[summary["event_id"]])
            event["risk_band"] = summary["risk_band"]
            event["probability"] = summary["probability"]
            scene_events.append(event)

        avg_confidence = (
            sum(s["confidence"] for s in predicted) / len(predicted) if predicted else None
        )

        return {
            "status": "success",
            "generated_at": _iso_now(),
            "synthetic": bool(corpus_info.get("synthetic")),
            "cutoff_hours": PREDICTION_CUTOFF_HOURS,
            "dataset": corpus_info,
            "counts": {
                "events": len(summaries),
                "predicted": len(predicted),
                "actual_dangerous": sum(1 for s in summaries if s["actual_dangerous"]),
                "flagged_manoeuvre": actions["MANOEUVRE"],
                "human_review": actions["HUMAN REVIEW"],
                "monitoring_only": actions["NO MANOEUVRE"],
                "upcoming_tca": len(upcoming),
            },
            "risk_distribution": [
                {"band": band, "count": count} for band, count in bands.items() if band != "UNKNOWN"
            ],
            "actions": [{"action": key, "count": value} for key, value in actions.items()],
            "avg_confidence": safe_round(avg_confidence, 4),
            "model": {
                "status": "TRAINED" if self._bundle else "NOT_TRAINED",
                "version": self._bundle["version"] if self._bundle else None,
                "trained_at": self._bundle["trained_at"] if self._bundle else None,
                "test_pr_auc": metrics["test"]["pr_auc"] if metrics else None,
                "test_recall": metrics["test"]["recall"] if metrics else None,
                "test_precision": metrics["test"]["precision"] if metrics else None,
                "test_f1": metrics["test"]["f1"] if metrics else None,
            },
            "system_status": self._system_status(corpus_info),
            "highest_risk": highest_risk,
            "closest_approaches": closest,
            "recent_activity": recent,
            "next_tca": upcoming[0].isoformat().replace("+00:00", "Z") if upcoming else None,
            "scene": overview_scene(scene_events),
        }

    def _system_status(self, corpus_info: dict) -> list[dict]:
        metrics = self._bundle["metrics"] if self._bundle else None
        return [
            {
                "name": "CDM corpus",
                "status": "ONLINE",
                "detail": f"{corpus_info.get('event_count', 0)} events · "
                          f"{corpus_info.get('message_count', 0)} messages · "
                          f"{'SYNTHETIC' if corpus_info.get('synthetic') else 'REAL'}",
            },
            {
                "name": "Prediction model",
                "status": "TRAINED" if self._bundle else "NOT TRAINED",
                "detail": self._bundle["version"] if self._bundle else "No artifact on disk",
            },
            {
                "name": "48-hour cutoff",
                "status": "ENFORCED",
                "detail": "Only CDMs with creation_time ≤ TCA − 48 h enter the feature vector",
            },
            {
                "name": "Test-set PR-AUC",
                "status": "MEASURED" if metrics else "UNAVAILABLE",
                "detail": f"{metrics['test']['pr_auc']:.3f}" if metrics and metrics["test"]["pr_auc"] is not None
                          else "—",
            },
        ]

    def list_events(self, limit: int = 60, risk: str | None = None, action: str | None = None,
                    regime: str | None = None, search: str | None = None,
                    sort: str = "risk") -> dict:
        with self._lock:
            self._bootstrap()

        summaries = [self._summary(e) for e in self._events]

        if risk:
            summaries = [s for s in summaries if s["risk_band"] == risk.upper()]
        if action:
            summaries = [s for s in summaries if s["action"] == action.upper()]
        if regime:
            summaries = [s for s in summaries if s["orbit_regime"] == regime]
        if search:
            needle = search.lower()
            summaries = [
                s for s in summaries
                if needle in s["event_id"].lower() or needle in s["label"].lower()
                or needle in str(s["sat1"].get("norad_id")) or needle in str(s["sat2"].get("norad_id"))
            ]

        if sort == "tca":
            summaries.sort(key=lambda s: s["tca"] or "")
        elif sort == "miss":
            summaries.sort(key=lambda s: s["latest_miss_m"] or 1e12)
        else:
            summaries.sort(key=lambda s: (s["probability"] is None, -(s["probability"] or 0)))

        return {
            "status": "success",
            "total": len(summaries),
            "returned": min(limit, len(summaries)),
            "events": summaries[:limit],
            "synthetic": bool((self._corpus or {}).get("synthetic")),
        }

    def event_detail(self, event_id: str) -> dict | None:
        with self._lock:
            self._bootstrap()

        event = self._event_index().get(event_id)
        if event is None:
            return None

        feature_row = self._features.get(event_id)
        if not feature_row:
            return None

        summary = self._summary(event)
        used_ids = set(feature_row["used_message_ids"])

        history = []
        for message in event.get("messages", []):
            created = parse_time(message.get("creation_time"))
            tca = parse_time(event.get("tca"))
            hours_before = (tca - created).total_seconds() / 3600.0 if created and tca else None
            covariance = message.get("covariance") or {}
            history.append({
                "message_id": message.get("message_id"),
                "creation_time": message.get("creation_time"),
                "tca": message.get("tca"),
                "hours_before_tca": safe_round(hours_before, 2),
                "miss_distance_m": message.get("miss_distance_m"),
                "relative_velocity_km_s": message.get("relative_velocity_km_s"),
                "collision_probability": message.get("collision_probability"),
                "sigma_t_m": covariance.get("sigma_t_m"),
                "used_at_cutoff": message.get("message_id") in used_ids,
                "relative_position_rtn_m": message.get("relative_position_rtn_m"),
                "hard_body_radius_m": message.get("hard_body_radius_m"),
                "altitude_km": message.get("altitude_km"),
                "source": message.get("source"),
            })

        explanation = self._explain(event_id)
        latest = self._latest_message(event) or {}
        maneuver_plan = None
        try:
            maneuver_plan = optimize(event, feature_row["features"], latest,
                                     target_miss_m=MANOEUVRE_TARGET_MISS_M,
                                     secondary_events=self._secondary_events(event))
        except Exception as exc:
            print(f"[FORGE-X] manoeuvre planning failed for {event_id}: {exc}")

        return {
            "status": "success",
            "synthetic": event.get("source") != "UPLOADED_CDM",
            "event": {
                **summary,
                "cutoff": feature_row["cutoff"],
                "cutoff_hours": feature_row["cutoff_hours"],
                "tca": event.get("tca"),
                "messages_used": feature_row["messages_used"],
                "messages_excluded": feature_row["messages_excluded"],
                "used_message_ids": feature_row["used_message_ids"],
                "orbit_regime": event.get("orbit_regime"),
                "scene": event.get("scene"),
                "source": event.get("source", "SYNTHETIC_DEMO_CORPUS"),
            },
            "history": history,
            "features": [
                {
                    "name": name,
                    "label": FEATURE_LABELS.get(name, name),
                    "value": value,
                }
                for name, value in feature_row["features"].items()
            ],
            "prediction": self._predictions.get(event_id, {}),
            "explanation": explanation,
            "decision": self._predictions.get(event_id, {}).get("decision"),
            "outcome": label_source(event),
            "maneuver": maneuver_plan,
            "scene": event_scene(event, summary["risk_band"], summary["probability"]),
        }

    def _secondary_events(self, event: dict) -> list[dict]:
        """Other conjunctions involving either object, within a seven-day window."""
        norads = {event["sat1"].get("norad_id"), event["sat2"].get("norad_id")}
        tca = parse_time(event.get("tca"))
        if tca is None:
            return []
        results = []
        for other in self._events:
            if other["event_id"] == event["event_id"]:
                continue
            other_norads = {other["sat1"].get("norad_id"), other["sat2"].get("norad_id")}
            if not (norads & other_norads):
                continue
            other_tca = parse_time(other.get("tca"))
            if other_tca is None or abs((other_tca - tca).total_seconds()) > 7 * 86400:
                continue
            feature_row = self._features.get(other["event_id"])
            if not feature_row:
                continue
            results.append({
                "event_id": other["event_id"],
                "label": f"{other['sat1']['name']} vs {other['sat2']['name']}",
                "tca": other.get("tca"),
                "features": feature_row["features"],
                "latest_message": self._latest_message(other),
            })
        return results[:12]

    def _explain(self, event_id: str) -> dict:
        if event_id in self._explanations:
            return self._explanations[event_id]
        feature_row = self._features.get(event_id)
        if not feature_row or self._bundle is None:
            return {"available": False, "reason": "No trained model artifact"}
        result = model_engine.predict(self._bundle, feature_row["features"], top_k=6)
        self._explanations[event_id] = result
        return result

    def predict_event(self, event_id: str) -> dict | None:
        with self._lock:
            self._bootstrap()
        if event_id not in self._features:
            return None
        return {
            "status": "success",
            "event_id": event_id,
            "prediction": self._predictions.get(event_id),
            "explanation": self._explain(event_id),
            "features": self._features[event_id]["features"],
            "cutoff": self._features[event_id]["cutoff"],
        }

    def model_performance(self) -> dict:
        with self._lock:
            self._bootstrap()
        if self._bundle is None:
            return {
                "status": "NOT_TRAINED",
                "message": "No model artifact exists. Train the model to populate real metrics.",
                "dataset": dataset_summary(self._corpus or {}),
            }
        payload = dict(self._bundle["metrics"])
        payload["dataset_info"] = dataset_summary(self._corpus or {})
        payload["artifact_path"] = "backend/models/forgex_cdm_model.joblib"
        payload["feature_labels"] = FEATURE_LABELS
        payload["decision_metrics"] = self._decision_metrics_on_test()
        payload["thresholds"] = _policy_snapshot()
        return payload

    def _decision_metrics_on_test(self) -> dict:
        """Evaluate the decision engine (not the model) on the held-out test fold."""
        records = (self._bundle or {}).get("test_records") or []
        if not records:
            return {"available": False}

        actions, probabilities, labels = [], [], []
        for row in records:
            features = row["features"]
            probability = row["probability"]
            quality = 0.60 + 0.40 * min(1.0, float(features.get("n_messages", 0)) / 4.0)
            confidence = max(probability, 1.0 - probability) * quality
            actions.append(decide(probability, confidence, features)["action"])
            probabilities.append(probability)
            labels.append(row["label"])

        missed = sum(1 for a, l in zip(actions, labels) if l == 1 and a == "NO MANOEUVRE")
        unnecessary = sum(1 for a, l in zip(actions, labels) if l == 0 and a == "MANOEUVRE")
        correct = sum(1 for a, l in zip(actions, labels) if l == 1 and a == "MANOEUVRE")
        standdown = sum(1 for a, l in zip(actions, labels) if l == 0 and a == "NO MANOEUVRE")
        return {
            "available": True,
            "events": len(records),
            "manoeuvre": actions.count("MANOEUVRE"),
            "no_manoeuvre": actions.count("NO MANOEUVRE"),
            "human_review": actions.count("HUMAN REVIEW"),
            "missed_dangerous_events": missed,
            "unnecessary_manoeuvres": unnecessary,
            "correct_manoeuvres": correct,
            "correct_standdown": standdown,
            "mean_probability_dangerous": round(
                sum(p for p, l in zip(probabilities, labels) if l == 1)
                / max(1, sum(1 for l in labels if l == 1)), 4),
            "mean_probability_benign": round(
                sum(p for p, l in zip(probabilities, labels) if l == 0)
                / max(1, sum(1 for l in labels if l == 0)), 4),
        }

    def retrain(self) -> dict:
        with self._lock:
            self._ready = False
            self._explanations = {}
            self._bundle = None
            self._bootstrap()
        return self.model_performance()

    def maneuver_simulate(self, event_id: str, direction: str, magnitude_ms: float,
                          lead_hours: float, target_miss_m: float = MANOEUVRE_TARGET_MISS_M) -> dict | None:
        with self._lock:
            self._bootstrap()
        event = self._event_index().get(event_id)
        feature_row = self._features.get(event_id)
        if event is None or feature_row is None:
            return None
        payload = simulate(
            event, feature_row["features"], self._latest_message(event),
            direction=direction, magnitude_ms=magnitude_ms,
            lead_hours=lead_hours, target_miss_m=target_miss_m,
        )
        return payload

    def maneuver_optimize(self, event_id: str, target_miss_m: float = MANOEUVRE_TARGET_MISS_M) -> dict | None:
        with self._lock:
            self._bootstrap()
        event = self._event_index().get(event_id)
        feature_row = self._features.get(event_id)
        if event is None or feature_row is None:
            return None
        payload = optimize(
            event, feature_row["features"], self._latest_message(event),
            target_miss_m=target_miss_m,
            secondary_events=self._secondary_events(event),
        )
        payload["no_manoeuvre"]["decision"] = self._predictions.get(event_id, {}).get("decision")
        return payload

    def scene(self, event_id: str | None = None) -> dict:
        with self._lock:
            self._bootstrap()
        if event_id:
            event = self._event_index().get(event_id)
            if event is None:
                return {"status": "error", "message": "event not found"}
            summary = self._summary(event)
            return {
                "status": "success",
                **event_scene(event, summary["risk_band"], summary["probability"]),
            }

        summaries = sorted(
            [self._summary(e) for e in self._events if self._predictions.get(e["event_id"], {}).get("probability") is not None],
            key=lambda s: s["probability"] or 0, reverse=True,
        )[:8]
        index = self._event_index()
        events = []
        for summary in summaries:
            event = dict(index[summary["event_id"]])
            event["risk_band"] = summary["risk_band"]
            event["probability"] = summary["probability"]
            events.append(event)
        return {"status": "success", **overview_scene(events)}

    def upload(self, filename: str, content: str) -> dict:
        parsed = parse_payload(filename, content)
        accepted = []
        with self._lock:
            self._bootstrap()
            for event in parsed["events"]:
                try:
                    feature_row = compute_features(event, PREDICTION_CUTOFF_HOURS)
                except Exception as exc:
                    parsed["warnings"].append(f"{event.get('event_id')}: {exc}")
                    continue
                event["source"] = "UPLOADED_CDM"
                self._events.append(event)
                self._features[event["event_id"]] = feature_row
                accepted.append(event["event_id"])

            if accepted:
                ids = [e["event_id"] for e in self._events if e["event_id"] in self._features]
                probs = model_engine.predict_batch(
                    self._bundle, [self._features[i]["features"] for i in ids]
                )
                for event_id, probability in zip(ids, probs):
                    features = self._features[event_id]["features"]
                    quality = 0.60 + 0.40 * min(1.0, float(features.get("n_messages", 0)) / 4.0)
                    confidence = max(probability, 1.0 - probability) * quality if probability is not None else None
                    self._predictions[event_id] = {
                        "probability": None if probability is None else round(probability, 4),
                        "confidence": None if confidence is None else round(confidence, 4),
                        "band": classify_band(probability) if probability is not None else "UNKNOWN",
                        "decision": decide(probability, confidence, features),
                        "model_status": "TRAINED" if self._bundle else "NOT_TRAINED",
                        "model_version": self._bundle["version"] if self._bundle else None,
                    }
                self._uploads.extend(accepted)
                self._persist_uploads()

        return {
            "status": "success",
            "format": parsed["format"],
            "accepted_events": accepted,
            "warnings": parsed["warnings"],
            "accepted_count": len(accepted),
            "predictions": [self._summary(self._event_index()[i]) for i in accepted],
        }

    def _persist_uploads(self) -> None:
        try:
            os.makedirs(DATA_DIR, exist_ok=True)
            index = self._event_index()
            events = [index[i] for i in self._uploads if i in index]
            with open(UPLOADS_PATH, "w", encoding="utf-8") as fh:
                json.dump({"events": events}, fh)
        except Exception as exc:
            print(f"[FORGE-X] could not persist uploads: {exc}")

    def dataset(self) -> dict:
        with self._lock:
            self._bootstrap()
        info = dataset_summary(self._corpus or {})
        return {
            "status": "success",
            **info,
            "message_count": (self._corpus or {}).get("message_count"),
            "uploaded_events": len(self._uploads),
            "explanation": "The bundled corpus is synthetic and clearly labelled. Upload real CCSDS CDM "
                           "histories through POST /api/forgex/cdm/upload to score genuine events.",
        }


forge_service = ForgeService()
