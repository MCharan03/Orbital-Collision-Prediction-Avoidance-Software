"""Train and evaluate the FORGE-X CDM risk model.

Usage (from the backend directory):
    python -m scripts.train_forgex
"""

from __future__ import annotations

import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from forgex import model as model_engine          # noqa: E402
from forgex.config import CORPUS_PATH, MODEL_PATH  # noqa: E402
from forgex.corpus import ensure_corpus          # noqa: E402
from forgex.features import compute_features, label_for_event  # noqa: E402


def main() -> int:
    corpus = ensure_corpus(force="--regenerate" in sys.argv)
    print(f"Corpus: {corpus['corpus_id']} "
          f"({corpus['event_count']} events, {corpus['message_count']} messages)")

    records = []
    for event in corpus["events"]:
        try:
            feature_row = compute_features(event)
        except Exception as exc:
            print(f"  skipped {event['event_id']}: {exc}")
            continue
        records.append({
            "event_id": event["event_id"],
            "tca": event["tca"],
            "features": feature_row["features"],
            "label": label_for_event(event),
        })

    bundle = model_engine.train(records, corpus["corpus_id"])
    model_engine.save_bundle(bundle)

    metrics = bundle["metrics"]
    test = metrics["test"]
    print("\nHeld-out chronological test set")
    print(f"  events      : {metrics['dataset']['test']} "
          f"({metrics['dataset']['positives_test']} dangerous)")
    print(f"  precision   : {test['precision']:.3f}")
    print(f"  recall      : {test['recall']:.3f}")
    print(f"  F1          : {test['f1']:.3f}")
    print(f"  PR-AUC      : {test['pr_auc']}")
    print(f"  Brier       : {test['brier']:.4f}")
    print(f"  baseline F1 : {metrics['baseline_rule']['f1']:.3f} (rule)")
    print(f"\nArtifact : {MODEL_PATH}")
    print(f"Corpus   : {CORPUS_PATH}")
    print(json.dumps(metrics["decision_metrics"], indent=2) if "decision_metrics" in metrics else "")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
