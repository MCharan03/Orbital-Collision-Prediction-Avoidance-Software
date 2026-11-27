# FORGE-X — Architecture

## 1. Layering

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Presentation — React 19 / Vite / R3F                                     │
│   forgex/pages/*            six routes, one shared shell                 │
│   forgex/components/*       OrbitalTwin, PredictionCard, EventTimeline,  │
│                             charts, primitives                           │
│   components/Globe/Earth    reused Earth shader (day/night/atmosphere)   │
└───────────────────────────────▲──────────────────────────────────────────┘
                                │ JSON over /api/forgex/*  (Vite proxy)
┌───────────────────────────────┴──────────────────────────────────────────┐
│ API — Flask blueprint  routes/forgex_routes.py                           │
└───────────────────────────────▲──────────────────────────────────────────┘
                                │
┌───────────────────────────────┴──────────────────────────────────────────┐
│ Orchestration — forgex/service.py                                        │
│   bootstrap: corpus → features → model → predictions (cached)            │
└──────▲──────────────▲───────────────▲──────────────▲─────────────────────┘
       │              │               │              │
┌──────┴─────┐ ┌──────┴──────┐ ┌──────┴─────┐ ┌──────┴──────┐
│ cdm_parser │ │  features   │ │   model    │ │  decision   │
│ corpus     │ │ (48 h rule) │ │ (train/eval│ │ (policy)    │
└────────────┘ └─────────────┘ │  /explain) │ └─────────────┘
                                └────────────┘
                       ┌────────────┴────────────┐
                       │      maneuver.py        │
                       │  CW encounter + search  │
                       └─────────────────────────┘
                       ┌─────────────────────────┐
                       │      geometry.py        │
                       │ analytic orbits for 3-D │
                       └─────────────────────────┘
```

The legacy live-TLE stack (`services/tle_service.py`, `orbit_service.py`,
`collision_service.py`, `ml_service.py`, 12 blueprints) is untouched and still serves
`/legacy`. FORGE-X is an additive vertical.

## 2. Request lifecycle

```
GET /api/forgex/events/<id>
  └─ ForgeService.event_detail(id)
       ├─ _bootstrap()                     (once per process)
       │    ├─ ensure_corpus()             load or regenerate backend/data/forgex/cdm_corpus.json
       │    ├─ _load_uploads()             re-attach uploaded events
       │    ├─ compute_features() × N      cutoff-safe feature rows, cached per event
       │    ├─ _ensure_model()             load artifact, or train + persist if corpus changed
       │    └─ _score_all()                batch inference + decision per event
       ├─ _summary(event)                  compact row for tables
       ├─ history[]                        every message + used_at_cutoff flag
       ├─ _explain(id)                     block ablation, cached per event
       ├─ optimize(event, ...)             burn candidates + secondary screening
       └─ event_scene(event)               analytic orbit paths
```

Model training is lazy but idempotent: the artifact is keyed by `corpus_id`, so a regenerated
corpus invalidates it automatically.

## 3. Feature contract (`features.py`)

`FEATURE_NAMES` is the single source of truth; `FEATURE_LABELS` supplies UI copy.
`split_messages()` is the **only** place the 48-hour rule exists:

```python
cutoff = tca - 48h
used     = [m for m in messages if parse(m.creation_time) <= cutoff]
excluded = [m for m in messages if parse(m.creation_time) >  cutoff]
```

Features: message count, latest/min/max/mean/range miss, miss trend (m/h) and change,
normalised approach rate, latest/mean relative velocity, latest/peak/delta `log10(Pc)`
(sentinel `−14` when absent), latest σ and covariance growth, observation span, mean interval,
hours-to-TCA at cutoff, altitude, hard-body radius.

## 4. Model contract (`model.py`)

```
Pipeline(SimpleImputer(median) → HistGradientBoostingClassifier(
        lr 0.06, 320 iters, 15 leaves, l2 1.5, class_weight="balanced"))
+ IsotonicRegression fitted on the validation fold
+ clip to [0.002, 0.998]
```

Split: sort records by TCA → 60 % train, next 20 % validation (calibration), last 20 % test.
Artifact bundle: version, trained_at, corpus_id, medians, background sample (40 training rows
used for attribution), pipeline, calibrator, threshold, metrics, and the test records needed to
evaluate the decision engine honestly.

Metrics are computed by `sklearn` on held-out predictions only. `status: "NOT_TRAINED"`
returns zero numbers and the UI renders an explicit state.

## 5. Decision contract (`decision.py`)

Escalation guards run first — covariance above 6 km σ, fewer than 3 CDMs, or confidence below
65 % → `HUMAN REVIEW`. Then:

| Condition | Action |
| --- | --- |
| `p ≥ 0.70` | `MANOEUVRE` |
| `p ≤ 0.20` | `NO MANOEUVRE` |
| otherwise | `HUMAN REVIEW` (AMBIGUOUS) |

`confidence = max(p, 1−p) × (0.60 + 0.40 · min(1, n_messages/4))`, so evidence quantity is
explicit in the number the operator sees.

## 6. Manoeuvre model (`maneuver.py`)

Linearised CW state transition for an impulsive burn at lead time τ (`θ = nτ`, `n = √(μ/a³)`):

```
Δx = (sinθ/n)·Δvx + (2/n)(1−cosθ)·Δvy
Δy = (2/n)(cosθ−1)·Δvx + (1/n)(4sinθ−3θ)·Δvy
Δz = (sinθ/n)·Δvz
```

`miss_after = ‖r_TCA + Δr‖`, `Pc` recomputed with the same covariance, propellant by
Tsiolkovsky (`Isp 220 s`, 1200 kg default). Search space: 6 directions × 7 lead times ×
13 magnitudes = 546 evaluations, filtered to `miss_after ≥ target`, ranked by
`(Δv, lead)`. The best burn per direction/lead pair is kept, then each survivor is screened
against the same object's other conjunctions.

## 7. 3-D twin

`geometry.py` builds circular orbits from `(altitude, inclination, RAAN)` — the corpus carries
`scene` parameters per event. Paths are sampled at 150 points, normalised to Earth radii, and
compared pairwise with a vectorised distance matrix to locate the geometric closest approach.

`OrbitalTwin.jsx` renders the reused Earth shader plus three.js line geometries, an
instanced-style marker set, a pulsing approach ring driven by `useFrame` (never React state),
and a single travelling marker on the selected orbit. Altitude is exaggerated ×6 and stated
in the caption. Controls: orbits, shells, auto-rotate; WebGL absence falls back to a stated
message; `prefers-reduced-motion` disables pulsing and auto-rotation.

## 8. Performance notes

- 260 events × 21 features are computed once and cached in the service singleton.
- Inference is batched (`predict_batch`) — one call for the whole catalogue.
- Explanations are computed per event on demand and memoised.
- The 3-D scene receives at most 8 arcs on the command centre and one on the event pages.
- Charts render from ≤ 60 points; PR curve is computed client-side from stored test scores.
- Frontend bundle: ~1.9 MB (three.js dominates). Build is code-split at the route level only
  for the legacy dashboard import.

## 9. Failure modes

| Failure | Behaviour |
| --- | --- |
| Backend down | `LINK DOWN` state with retry on every page |
| No model artifact | `NOT_TRAINED` everywhere; decisions fall back to `HUMAN REVIEW` |
| No messages before cutoff | Event rejected during upload with an explicit warning |
| WebGL unavailable | Stated fallback panel; numeric data unaffected |
| Malformed CDM | Parser returns warnings; valid messages still processed |
| Model/corpus mismatch | Artifact invalidated by `corpus_id` and retrained |
