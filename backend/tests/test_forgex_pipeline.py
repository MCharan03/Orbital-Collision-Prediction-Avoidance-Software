"""Verification of the FORGE-X scientific pipeline.

Run from the backend directory:
    python -m unittest discover -s tests -v
"""

from __future__ import annotations

import os
import sys
import unittest
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from forgex.cdm_parser import parse_payload
from forgex.config import DECISION_POLICY
from forgex.decision import decide
from forgex.features import compute_features, split_messages
from forgex.maneuver import mean_motion_rad_s, optimize, simulate


def _message(message_id: str, created: datetime, tca: datetime, miss: float, pc=None) -> dict:
    return {
        "message_id": message_id,
        "creation_time": created.isoformat().replace("+00:00", "Z"),
        "tca": tca.isoformat().replace("+00:00", "Z"),
        "sat1": {"name": "SAT-A", "norad_id": 1, "operator": "TEST", "object_type": "PAYLOAD"},
        "sat2": {"name": "SAT-B", "norad_id": 2, "operator": "TEST", "object_type": "DEBRIS"},
        "miss_distance_m": miss,
        "relative_velocity_km_s": 11.0,
        "relative_position_rtn_m": {"r": 0.0, "t": miss, "n": 0.0},
        "collision_probability": pc,
        "hard_body_radius_m": 10.0,
        "covariance": {"sigma_r_m": 300.0, "sigma_t_m": 450.0, "sigma_n_m": 250.0},
        "orbit_regime": "LEO",
        "altitude_km": 550.0,
        "source": "TEST",
    }


def _event() -> dict:
    tca = datetime(2026, 5, 1, 12, 0, tzinfo=timezone.utc)
    return {
        "event_id": "TEST-1",
        "tca": tca.isoformat().replace("+00:00", "Z"),
        "sat1": {"name": "SAT-A", "norad_id": 1},
        "sat2": {"name": "SAT-B", "norad_id": 2},
        "orbit_regime": "LEO",
        "altitude_km": 550.0,
        "scene": {"altitude_km": 550.0, "inclination_deg": 60.0,
                  "raan_a_deg": 10.0, "raan_b_deg": 55.0, "altitude_b_km": 560.0},
        "final_outcome": {"final_miss_distance_m": 120.0, "final_pc": 1e-3, "dangerous": True},
        "manoeuvred_after_cutoff": False,
        "messages": [
            _message("M1", tca - timedelta(hours=60), tca, 4200.0, 1e-6),
            _message("M2", tca - timedelta(hours=54), tca, 3100.0, 2e-6),
            _message("M3", tca - timedelta(hours=48), tca, 2400.0, 4e-6),
            _message("M4", tca - timedelta(hours=24), tca, 900.0, 3e-5),
            _message("M5", tca - timedelta(hours=2), tca, 120.0, 1e-3),
        ],
    }


class CutoffTests(unittest.TestCase):
    def test_boundary_is_inclusive_and_later_messages_are_excluded(self):
        split = split_messages(_event(), 48)
        ids = [m["message_id"] for m in split["messages_used"]]
        self.assertEqual(ids, ["M1", "M2", "M3"])
        self.assertEqual([m["message_id"] for m in split["messages_excluded"]], ["M4", "M5"])

    def test_cutoff_timestamp_is_tca_minus_48h(self):
        split = split_messages(_event(), 48)
        tca = datetime(2026, 5, 1, 12, 0, tzinfo=timezone.utc)
        self.assertEqual(split["cutoff"], tca - timedelta(hours=48))

    def test_no_future_leakage(self):
        event = _event()
        baseline = compute_features(event)["features"]

        # Radically change post-cutoff messages: the feature vector must not move.
        event["messages"][3]["miss_distance_m"] = 1.0
        event["messages"][3]["collision_probability"] = 0.4
        event["messages"][4]["miss_distance_m"] = 0.5
        event["messages"][4]["covariance"] = {"sigma_t_m": 99999.0}
        mutated = compute_features(event)["features"]

        for key in baseline:
            self.assertAlmostEqual(baseline[key], mutated[key], places=9,
                                   msg=f"feature {key} leaked post-cutoff data")

    def test_features_respect_cutoff_counts(self):
        row = compute_features(_event())
        self.assertEqual(row["messages_used"], 3)
        self.assertEqual(row["messages_excluded"], 2)
        self.assertEqual(row["cutoff_hours"], 48)

    def test_empty_history_raises(self):
        event = _event()
        event["messages"] = [event["messages"][-1]]
        with self.assertRaises(ValueError):
            compute_features(event)


class DecisionTests(unittest.TestCase):
    def _features(self, **overrides):
        base = {"n_messages": 6.0, "miss_latest_m": 800.0, "miss_trend_m_per_h": -120.0,
                "pc_latest_log10": -5.0, "sigma_t_latest_m": 400.0}
        base.update(overrides)
        return base

    def test_high_probability_high_confidence_recommends_manoeuvre(self):
        result = decide(0.92, 0.90, self._features())
        self.assertEqual(result["action"], "MANOEUVRE")

    def test_low_probability_high_confidence_stands_down(self):
        result = decide(0.04, 0.90, self._features(miss_latest_m=32000.0))
        self.assertEqual(result["action"], "NO MANOEUVRE")

    def test_review_band_forces_human_review(self):
        result = decide(0.5, 0.90, self._features())
        self.assertEqual(result["action"], "HUMAN REVIEW")
        self.assertEqual(result["reason_code"], "AMBIGUOUS")

    def test_low_confidence_forces_human_review(self):
        result = decide(0.9, DECISION_POLICY["min_confidence"] - 0.2, self._features())
        self.assertEqual(result["action"], "HUMAN REVIEW")
        self.assertEqual(result["reason_code"], "LOW_CONFIDENCE")

    def test_large_covariance_forces_human_review(self):
        result = decide(0.95, 0.95, self._features(sigma_t_latest_m=12000.0))
        self.assertEqual(result["action"], "HUMAN REVIEW")
        self.assertEqual(result["reason_code"], "COVARIANCE_UNRELIABLE")

    def test_insufficient_history_forces_human_review(self):
        result = decide(0.95, 0.95, self._features(n_messages=1.0))
        self.assertEqual(result["action"], "HUMAN REVIEW")
        self.assertEqual(result["reason_code"], "INSUFFICIENT_HISTORY")

    def test_no_model_forces_human_review(self):
        result = decide(None, None, self._features())
        self.assertEqual(result["action"], "HUMAN REVIEW")
        self.assertEqual(result["reason_code"], "NO_MODEL")


class ManeuverTests(unittest.TestCase):
    def setUp(self):
        self.event = _event()
        self.features = compute_features(self.event)["features"]
        self.latest = self.event["messages"][2]

    def test_mean_motion_of_leo_is_physical(self):
        n = mean_motion_rad_s(550.0)
        period = 2 * 3.141592653589793 / n
        self.assertGreater(period, 5400.0)
        self.assertLess(period, 6000.0)

    def test_along_track_burn_changes_miss_distance(self):
        baseline = simulate(self.event, self.features, self.latest)
        # DW: base relative state is along-track 2400 m (latest pre-cutoff CDM).
        self.assertAlmostEqual(baseline["no_manoeuvre"]["miss_distance_m"], 2400.0, delta=1.0)

        burn = simulate(self.event, self.features, self.latest, "ALONG_TRACK_NEG", 0.5, 2.0)
        self.assertNotAlmostEqual(burn["manoeuvre"]["miss_after_m"], 2400.0, places=2)
        self.assertGreater(burn["manoeuvre"]["delta_v_ms"], 0.0)
        self.assertGreater(burn["manoeuvre"]["propellant_kg"], 0.0)

    def test_optimizer_returns_feasible_minimum_delta_v(self):
        result = optimize(self.event, self.features, self.latest, target_miss_m=2000.0)
        self.assertGreater(len(result["ranked"]), 0)
        best = result["ranked"][0]
        self.assertGreaterEqual(best["miss_after_m"], 2000.0)
        self.assertLessEqual(best["delta_v_ms"], 2.0)
        for candidate in result["ranked"][1:]:
            self.assertGreaterEqual(candidate["delta_v_ms"], best["delta_v_ms"] - 1e-9)

    def test_delta_v_increase_never_reduces_miss_monotonically_for_same_burn(self):
        small = simulate(self.event, self.features, self.latest, "ALONG_TRACK_NEG", 0.1, 2.0)
        large = simulate(self.event, self.features, self.latest, "ALONG_TRACK_NEG", 0.4, 2.0)
        self.assertGreater(large["manoeuvre"]["miss_after_m"], small["manoeuvre"]["miss_after_m"])


class ParserTests(unittest.TestCase):
    KVN = """
CCSDS_CDM_VERS = 1.0
CREATION_DATE = 2026-04-30T00:00:00Z
TCA = 2026-05-02T12:00:00Z
MISS_DISTANCE = 1500
RELATIVE_SPEED = 11000
SAT1_OBJECT = ALPHA-1
SAT2_OBJECT = BETA-2
SAT1_NORAD_ID = 111
SAT2_NORAD_ID = 222
SIGMA_T = 300
COLLISION_PROBABILITY = 1.2e-5

CCSDS_CDM_VERS = 1.0
CREATION_DATE = 2026-05-02T06:00:00Z
TCA = 2026-05-02T12:00:00Z
MISS_DISTANCE = 400
RELATIVE_SPEED = 11050
SAT1_OBJECT = ALPHA-1
SAT2_OBJECT = BETA-2
SAT1_NORAD_ID = 111
SAT2_NORAD_ID = 222
SIGMA_T = 280
"""

    def test_kvn_messages_group_into_one_event(self):
        result = parse_payload("sample.cdm", self.KVN)
        self.assertEqual(result["format"], "kvn")
        self.assertEqual(len(result["events"]), 1)
        event = result["events"][0]
        self.assertEqual(len(event["messages"]), 2)
        self.assertEqual(event["sat1"]["norad_id"], 111)
        self.assertAlmostEqual(event["messages"][0]["relative_velocity_km_s"], 11.0, places=3)
        self.assertEqual(event["final_outcome"]["final_miss_distance_m"], 400.0)

    def test_features_can_be_built_from_uploaded_event(self):
        event = parse_payload("sample.cdm", self.KVN)["events"][0]
        # Only the first message is before the 48 h cutoff (TCA - 60 h); the second
        # message arrives 30 h before TCA and must be excluded.
        row = compute_features(event)
        self.assertEqual(row["messages_used"], 1)

    def test_invalid_payload_reports_warning(self):
        result = parse_payload("broken.cdm", "not a cdm at all")
        self.assertEqual(result["events"], [])
        self.assertTrue(result["warnings"])


if __name__ == "__main__":
    unittest.main()
