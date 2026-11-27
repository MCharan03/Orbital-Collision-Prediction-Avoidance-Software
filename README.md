# FORGE-X

**AI-Powered Satellite Collision Risk Prediction and Manoeuvre Decision System**
Challenge SW-5 · *Predict Early. Decide Smart. Prevent Collisions.*

FORGE-X predicts the **final collision risk of a conjunction event** using only the
Conjunction Data Message (CDM) history available **at least 48 hours before Time of Closest
Approach**, estimates how much to trust that prediction, and converts it into an operational
recommendation — **MANOEUVRE**, **NO MANOEUVRE**, or **HUMAN REVIEW** — with a physical
explanation and a counterfactual manoeuvre comparison.

---

## What is actually implemented

| Capability | Status | Where |
| --- | --- | --- |
| CDM ingestion (CCSDS KVN, JSON, CSV) | Working | `backend/forgex/cdm_parser.py` |
| Event grouping by object pair + TCA | Working | `cdm_parser.py` |
| Strict `TCA − 48 h` cutoff, reproducible | Working + tested | `features.py` |
| 21 temporal features, cutoff-safe | Working + tested | `features.py` |
| Baseline rule + logistic + gradient boosting | Working | `model.py` |
| Chronological split, calibration, metrics | Working, measured | `model.py` |
| Feature attribution from the live model | Working | `model.py` |
| Decision engine (independent of the model) | Working + tested | `decision.py` |
| Manoeuvre candidate search (CW physics) | Working + tested | `maneuver.py` |
| Secondary conjunction screening | Working | `maneuver.py` |
| 3-D orbital twin | Working | `frontend/src/forgex/components/OrbitalTwin.jsx` |
| Interactive command centre, 6 pages | Working | `frontend/src/forgex/pages/*` |

---

## Stack

- **Frontend** — React 19, Vite 6, React Three Fiber 9 / drei 10 / three.js, Framer Motion, Recharts
- **Backend** — Flask 3, NumPy, Pandas, scikit-learn 1.8, joblib, sgp4
- No database, no message queue, no external service: the platform runs from a file-backed
  corpus and a joblib model artifact, so installation is one command per side.

---

## Quick start

```bash
# 1. Backend (Python) — port 5000
cd backend
./venv/Scripts/python.exe -m pip install -r requirements.txt     # first run only
./venv/Scripts/python.exe -m scripts.train_forgex                # optional: retrain
./venv/Scripts/python.exe app.py

# 2. Frontend (Node) — port 5173, proxies /api → :5000
cd frontend
npm install                                                      # first run only
npm run dev
```

Or both at once from the repository root:

```bash
python run.py
```

Open <http://127.0.0.1:5173>.

If the backend is not running, every page shows an explicit **LINK DOWN** state with a retry
button rather than silently empty panels.

---

## Pages

| Route | Page | Purpose |
| --- | --- | --- |
| `/` | Landing | 3-D Earth, live corpus stats, entry point |
| `/command` | Command Center | System status, risk distribution, 3-D twin, ranked conjunctions |
| `/predict` | CDM Risk Prediction | Message timeline with the cutoff boundary, features, prediction, decision, attribution, CDM upload |
| `/events/:id` | Collision Event Details | Full CDM history, risk trend, outcome vs prediction, manoeuvre assessment |
| `/maneuver` | Manoeuvre Simulator | Manual burn, optimised candidates, no-burn vs burn comparison, secondary warnings |
| `/model` | Model Performance | Real held-out metrics, confusion matrix, PR curve, calibration, baselines |
| `/legacy` | Legacy live-TLE ops | The original SGP4/CelesTrak dashboard, preserved unchanged |

---

## Scientific method

1. **Cutoff.** For each event the model sees only messages with
   `creation_time ≤ TCA − 48 h`. Later messages are returned to the UI flagged `EXCL` and are
   never read by `compute_features`. A unit test mutates every post-cutoff message and asserts
   the feature vector does not move.
2. **Label.** Ground truth is the *final* event outcome: final miss distance `< 1000 m`.
   Labels come from data at/after TCA only and never enter the feature vector.
3. **Split.** Chronological by TCA — 60 / 20 / 20 train / validation / test. An event's
   messages cannot span folds.
4. **Imbalance.** `class_weight="balanced"` during training only.
5. **Calibration.** Isotonic regression fitted on the validation fold; probabilities are
   clipped to `[0.002, 0.998]` so the interface never claims certainty.
6. **Decision.** A separate policy module maps probability + evidence quality to an action.
   Large covariance, fewer than three CDMs, or low confidence force `HUMAN REVIEW`.
7. **Manoeuvre.** Linearised Clohessy–Wiltshire impulsive-burn model about a circular
   reference orbit; candidates ranked by minimum Δv that reaches a 2 km miss target, then
   screened against the same object's other conjunctions within ±7 days.
8. **Attribution.** Feature *blocks* are replaced with values drawn from the training
   distribution and the change in model probability is measured. No language model writes
   orbital numbers or probabilities.

### Data provenance — read this

The repository contained **no CDM dataset**, so the bundled corpus is
**synthetic and explicitly labelled as such** everywhere (API field `synthetic: true`,
source `SYNTHETIC_DEMO_CORPUS`, an amber `SYNTHETIC CORPUS` badge in the navigation, and a
note on the model page). It is generated by `backend/forgex/corpus.py` from a fixed seed and
models converging miss-distance histories, covariance growth and post-cutoff operator
manoeuvres.

The pipeline itself is dataset-agnostic. Upload real CCSDS CDM files through
**Risk Prediction → Upload CDM file** (or `POST /api/forgex/cdm/upload`) and they are parsed,
grouped, cut at 48 h, featurised and scored by the same code path.

**No metric on the Model Evaluation page is authored by hand.** Retrain and the numbers change.

---

## API

```
GET  /api/forgex/overview                 command-centre aggregate + 3-D scene arcs
GET  /api/forgex/events                   ?limit=&risk=&action=&regime=&search=&sort=
GET  /api/forgex/events/<event_id>        full record: history, features, prediction, decision, manoeuvre
GET  /api/forgex/predict/<event_id>       prediction only
GET  /api/forgex/model/performance        measured metrics or NOT_TRAINED
POST /api/forgex/model/retrain            retrain on the current corpus
POST /api/forgex/maneuver/optimize        {event_id, target_miss_m?}
POST /api/forgex/maneuver/simulate        {event_id, direction, magnitude_ms, lead_hours}
POST /api/forgex/cdm/upload               multipart file or {filename, content}
GET  /api/forgex/scene[?event_id=]        analytic orbit geometry
GET  /api/forgex/dataset                  corpus provenance
```

---

## Verification

```bash
cd backend && ./venv/Scripts/python.exe -m unittest discover -s tests -v
cd frontend && npm run build
```

The 19 backend tests cover: cutoff boundary inclusivity, cutoff timestamp derivation, absence
of temporal leakage, message counting, empty-history rejection, every decision-engine branch,
mean-motion physicality, burn displacement, optimizer feasibility/optimality, and KVN
ingestion + grouping.

---

## Honest limitations

- The bundled corpus is **synthetic**; performance numbers describe that corpus, not
  operational accuracy.
- `Pc` uses an isotropic 2-D approximation (`Pc ≈ R²/2σ² · exp(−d²/2σ²)`), not full
  Foster/Chan covariance projection.
- Orbit tracks in the 3-D view are **analytic circular reconstructions** from event regime,
  altitude and inclination, with altitude exaggerated ×6 for legibility. They are not
  ephemeris.
- The manoeuvre model is impulsive, circular-reference and has no thrust, attitude or
  guidance constraints.
- Nothing here commands a spacecraft. All recommendations require human approval.
