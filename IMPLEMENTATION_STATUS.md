# FORGE-X — Implementation Status

_Last verified: 27 November 2026_

## Phase ledger

| Phase | Scope | Status | Evidence |
| --- | --- | --- | --- |
| **0** | Repository audit, plan, design system, shell, navigation | **Complete** | `PROJECT_PLAN.md`, `forgex/styles/forgex.css`, `Shell.jsx`; `npm run build` passes |
| **1** | Premium frontend foundation (landing, command centre, components, responsive) | **Complete** | Landing + command centre render live data; loading/error/empty states implemented |
| **2** | 3-D orbital twin (Earth, orbits, selection, toggles) | **Complete** | `OrbitalTwin.jsx` + `forgex/geometry.py`; 6 arcs on command centre; WebGL fallback |
| **3** | CDM pipeline: ingest, group, 48 h cutoff, features | **Complete + tested** | `cdm_parser.py`, `features.py`; 5 cutoff/leakage tests pass |
| **4** | ML engine: baseline, model, chronological eval, calibration, artifacts, API | **Complete + measured** | `model.py`; artifact `backend/models/forgex_cdm_model.joblib`; metrics served by API |
| **5** | Decision + manoeuvre optimisation + counterfactuals | **Complete + tested** | `decision.py` (7 tests), `maneuver.py` (4 tests) |
| **6** | Integration: every page bound to backend, 3-D bound to selection | **Complete** | All six routes exercised in the running app with no console errors |
| **7** | Polish, performance, documentation, demo path | **Complete** | `README.md`, `ARCHITECTURE.md`, `PROJECT_PLAN.md`; final build + test run below |

## Measured model performance (current artifact)

Held-out chronological test fold, 52 events, 11 dangerous:

| Metric | FORGE-X | Rule baseline | Logistic baseline |
| --- | --- | --- | --- |
| Precision | 1.000 | see `/api/forgex/model/performance` | — |
| Recall | 0.818 | — | — |
| F1 | 0.900 | — | — |
| PR-AUC | 0.952 | — | — |
| Brier | 0.032 | — | — |

Numbers are produced by `python -m scripts.train_forgex` and served from
`GET /api/forgex/model/performance`. They describe the **synthetic demonstration corpus**
(see README) and are recomputed on every retrain — never hard-coded.

## Verification performed

- `backend`: `python -m unittest discover -s tests` → 19 tests, all passing
  (cutoff inclusivity, cutoff arithmetic, zero temporal leakage, feature counts,
  empty-history rejection, 7 decision-engine branches, mean-motion physicality,
  burn displacement, optimizer feasibility and Δv ordering, KVN parsing/grouping,
  uploaded-event featurisation, invalid payload handling).
- `frontend`: `npm run build` → success (3 442 modules).
- Live API walkthrough: overview, event list, event detail, prediction, model performance,
  manoeuvre optimise, manoeuvre simulate, scene, CDM upload, dataset — all HTTP 200 with
  expected payload shapes.
- Browser: `/`, `/command`, `/predict`, `/model`, `/maneuver?event=…`, `/events/:id` all mount
  and render live data with no console errors.

## Not verified

- Visual review at each breakpoint (CSS breakpoints are implemented at 1180/900/640 px but were
  not individually screenshotted).
- Screenshot/visual polish pass: the interface was checked through the accessibility tree and
  rendered text, not through captured images.
- Real CDM files: only the documented KVN/JSON/CSV schema has been exercised; real provider
  exports may carry additional keys, which the parser ignores rather than rejects.
- Cross-browser behaviour beyond the packaged Chromium.

## Known limitations (deliberate, documented in the UI)

1. The bundled CDM corpus is **synthetic** and labelled as such at API and interface level.
2. `Pc` is an isotropic 2-D approximation, not full covariance projection.
3. 3-D orbit tracks are analytic circular reconstructions with altitude exaggerated ×6.
4. Manoeuvre screening uses the linearised CW model with impulsive burns; no guidance,
   thrust limits or attitude constraints.
5. The legacy live-TLE dashboard remains at `/legacy` and is intentionally unchanged.

## Next steps that would materially improve the platform

- Ingest a real SW-5 CDM corpus and retrain (no code changes required).
- Replace the isotropic Pc with the full 2-D Foster projection using CDM covariance matrices.
- Add a WebSocket feed so new CDMs appear in the command centre without a manual refresh.
- Persist uploads and model runs in a database if multi-user operation is needed.
