# FORGE-X — Project Plan

**AI-Powered Satellite Collision Risk Prediction and Manoeuvre Decision System**
Challenge SW-5 · Predict Early. Decide Smart. Prevent Collisions.

---

## 1. Repository audit — findings

The repository already contained a working, real-data space-traffic demonstrator named
*Orbi-X / Forge-X*. Nothing was deleted; the existing system remains available.

| Area | What exists | State |
| --- | --- | --- |
| Frontend | React 19 + Vite 6 + React Router 7 + R3F/drei/postprocessing + Framer Motion + Recharts | Builds; `node_modules` installed |
| 3D stack | `frontend/src/components/Globe/*` — Earth shader, atmosphere, clouds, orbital grid, collision beams/zones, satellite sprites, orbit trails, cinematic camera | Working, high quality, **reused** |
| Landing | `components/Landing/*` — hero, features, stats, footer | Working, **replaced** by the new FORGE-X landing (old route kept at `/legacy`) |
| Dashboard | `components/Dashboard/*`, `Alerts/*`, `Forecast/*`, `Sidebar/*` | Working live-TLE dashboard, kept at `/legacy` |
| Backend | Flask app factory + 12 blueprints, service layer | Runs; SGP4 propagation real |
| Orbital mechanics | `services/orbit_service.py` — SGP4, TEME→ECEF→geodetic | Correct, production-quality |
| ML | `models/rf_collision_model.joblib` — Random Forest over *current* proximity features | Trained, but **not** a CDM-history risk predictor |
| Data pipeline | CelesTrak TLE ingest + 2 h cache | Works |
| CDM support | **None** — no CDM ingestion, no 48 h cutoff, no event grouping | Missing (the core of SW-5) |
| Docs | `README.md` (2 lines), `implementation_plan.md` (aspirational) | Incomplete |

### Key gap

The existing system predicts *present-day proximity* from live TLEs. Challenge SW-5 requires
predicting the **final collision risk of a conjunction event from its CDM history available
at least 48 hours before TCA**, plus calibrated confidence, a decision, and an explanation.
That whole vertical did not exist.

### Reuse decisions

- Keep **React/Vite/R3F/Flask/SGP4/scikit-learn** — already compatible.
- Keep the existing `Globe` primitives (Earth, atmosphere, stars) for the new orbital twin.
- Keep the legacy live-TLE dashboard reachable so no working functionality is lost.
- Add a self-contained `backend/forgex/` domain package and a `frontend/src/forgex/` app shell.
- Do **not** add PostgreSQL/Redis — file-backed artifacts are sufficient and keep install simple.

---

## 2. Architecture

```
backend/forgex/
  config.py      thresholds, paths, decision policy
  corpus.py      deterministic synthetic CDM corpus generator (labelled SYNTHETIC)
  cdm_parser.py  CDM KVN / JSON ingestion + normalisation + validation
  features.py    strict 48 h cutoff + temporal feature engineering
  model.py       baseline vs ML, chronological split, calibration, metrics, ablation
  decision.py    MANOEUVRE / NO MANOEUVRE / HUMAN REVIEW (independent of the model)
  maneuver.py    CW linearised encounter model, candidate search, secondary screening
  geometry.py    circular-orbit reconstruction for the 3D twin
  service.py     singleton orchestrator + caches + API payload assembly
backend/routes/forgex_routes.py
backend/scripts/train_forgex.py

frontend/src/forgex/
  app/           routes, shell, navigation
  pages/         Landing, CommandCenter, Prediction, EventDetail, Maneuver, ModelPerformance
  components/    OrbitalTwin, RiskGauge, Timeline, charts, primitives
  styles/        FORGE-X design tokens + layout
```

---

## 3. Phase sequence and acceptance criteria

| Phase | Scope | Acceptance criteria |
| --- | --- | --- |
| **0** | Audit, plan, design tokens, shell, navigation, theme | App builds; all six routes render with real data or honest empty states |
| **1** | Premium frontend foundation: landing, command center, components, responsive | Build passes; navigation works; no console errors |
| **2** | 3D orbital twin: Earth, orbits, encounter focus, toggles, timeline | Interactive scene driven by event data, not decorative |
| **3** | CDM pipeline: ingest, group, 48 h cutoff, features, persistence | Reproducible; automated cutoff/leakage tests pass |
| **4** | ML engine: baseline + model, chronological eval, calibration, artifacts, API | Metrics computed on held-out chronological test split; honest NOT TRAINED state |
| **5** | Decision + manoeuvre optimisation + counterfactuals | Decisions reproducible from thresholds; Δv physics computed |
| **6** | Integration: every page bound to backend; 3D bound to selection | End-to-end flow works |
| **7** | Polish, performance, demo script | Build + tests green; documented demo path |

---

## 4. Scientific rules enforced

1. The 48-hour cutoff is computed from `TCA − 48 h`; every message with
   `creation_time <= cutoff` is used, every later message is excluded and shown as excluded.
2. The cutoff is stored per event and returned to the client for inspection.
3. Labels come **only** from the final CDM (at/after TCA). No post-cutoff field is a feature.
4. Train/validation/test splits are chronological by TCA; an event's messages never span splits.
5. Class imbalance is handled in training only (`class_weight="balanced"`).
6. Model metrics are computed, never authored. If no artifact exists, the API returns
   `status: "NOT_TRAINED"` with zero numbers and the UI shows an explicit state.
7. Synthetic data is labelled `SYNTHETIC_DEMO_CORPUS` at corpus, API and UI level.
8. `Pc` uses a documented isotropic 2-D approximation and is only shown when covariance is present.
9. Manoeuvre output is decision **support**; all recommendations require human approval.

---

## 5. Demo workflow (reproducible)

1. `python run.py` (or backend + frontend separately).
2. Landing → **ENTER COMMAND CENTER**.
3. Command Center: system status, risk distribution, 3D twin, upcoming approaches.
4. **Risk Prediction**: pick an event, inspect messages, see the 48 h cutoff split and features,
   read the prediction, confidence and decision rationale.
5. **Event Detail**: full CDM history, risk trend, actual outcome versus prediction.
6. **Manoeuvre Simulator**: compare NO MANOEUVRE vs optimised burn, see Δv, fuel, secondary risk.
7. **Model Performance**: real precision/recall/F1/PR-AUC, confusion matrix, calibration, baseline.
