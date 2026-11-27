# FORGE-X — Enterprise System Architecture

> Internal Architecture Document · v2.0 · Classification: Engineering

---

## 1. SYSTEM DEFINITION

**"Forge-X is an autonomous space traffic management system that continuously monitors orbital environments by ingesting live ephemeris data, propagating trajectories via SGP4, scoring collision risk through dual physics+ML models, and autonomously generating avoidance maneuvers — resulting in a self-healing orbital safety network that operates without human intervention."**

### Core System Loop

```
┌─────────────────────────────────────────────────────────────────┐
│                    FORGE-X CONTROL LOOP (60s cycle)             │
│                                                                 │
│  ┌─────────┐   ┌──────────┐   ┌──────────────┐   ┌──────────┐ │
│  │  INGEST  │──▶│ PROPAGATE│──▶│  INTELLIGENCE │──▶│ DECISION │ │
│  │ TLE/OMM  │   │  SGP4    │   │  Risk + ML   │   │ Maneuver │ │
│  └─────────┘   └──────────┘   └──────────────┘   └──────────┘ │
│       ▲                                                │        │
│       │         ┌──────────┐   ┌──────────────┐        │        │
│       └─────────│ FEEDBACK │◀──│    ACTION     │◀───────┘        │
│                 │ Telemetry│   │  Execute/Log  │                 │
│                 └──────────┘   └──────────────┘                 │
└─────────────────────────────────────────────────────────────────┘
```

| Phase | What Happens | Current Implementation |
|-------|-------------|----------------------|
| **INPUT** | Fetch TLE/OMM from CelesTrak, cache 2h | `tle_service.py` → CelesTrak GP API |
| **PROPAGATE** | SGP4 → TEME → ECEF → Geodetic for all sats | `orbit_service.py` → `sgp4.api.Satrec` |
| **INTELLIGENCE** | Pairwise collision detect + RF model scoring | `collision_service.py` + `ml_service.py` |
| **DECISION** | Priority negotiation → optimal ΔH maneuver | `resolver_service.py` + `maneuver_service.py` |
| **ACTION** | Apply maneuver, update visualization state | Frontend re-render + deviation trail |
| **FEEDBACK** | 60s polling refresh, 24h forecast re-compute | `Dashboard.jsx` interval + `forecast_service.py` |

---

## 2. HIGH-LEVEL ARCHITECTURE

```mermaid
graph TB
    subgraph "Data Layer"
        CT["CelesTrak API"] --> TLE["TLE Service<br/>Cache: 2h TTL"]
    end

    subgraph "Simulation Engine"
        TLE --> SGP4["Orbit Propagator<br/>SGP4 + TEME/ECEF"]
        SGP4 --> WM["World Model<br/>Positions + Velocities"]
    end

    subgraph "Intelligence Engine"
        WM --> CD["Collision Detector<br/>O(n²) Pairwise"]
        CD --> PHY["Physics Risk<br/>Multi-factor Scoring"]
        CD --> ML["ML Risk<br/>Random Forest"]
        PHY --> FUSE["Risk Fusion"]
        ML --> FUSE
    end

    subgraph "Decision Engine"
        FUSE --> EV["Event Engine<br/>Alerts + Forecast"]
        FUSE --> RES["Resolver<br/>Priority Negotiation"]
        RES --> MAN["Maneuver Planner<br/>ΔH Optimization"]
    end

    subgraph "API Layer"
        EV --> API["Flask REST API<br/>12 Blueprints"]
        MAN --> API
        WM --> API
    end

    subgraph "Visualization Layer"
        API --> R3F["3D Globe<br/>React Three Fiber"]
        API --> UI["Dashboard UI<br/>React + Framer Motion"]
    end
```

### Component Specifications

| Component | Responsibility | Input | Output | Tech + Rationale |
|-----------|---------------|-------|--------|-----------------|
| **Simulation Engine** | Orbital mechanics computation | TLE/OMM data | Position/velocity vectors | SGP4 (industry standard), NumPy |
| **Intelligence Engine** | Threat assessment & prediction | Position pairs | Risk scores + classifications | Scikit-learn RF, custom physics model |
| **Decision Engine** | Autonomous conflict resolution | Collision events | Maneuver commands | Priority-based negotiation protocol |
| **API Layer** | Service orchestration & exposure | Internal service calls | JSON REST responses | Flask (lightweight, blueprint-modular) |
| **Visualization Layer** | Real-time 3D operational picture | API data streams | Interactive 3D globe + panels | Three.js/R3F (GPU-accelerated WebGL) |

---

## 3. MODULE RESTRUCTURING

### Module 1: World Model (Orbit + Environment)

**Purpose**: Single source of truth for the orbital environment state.

**Key Functions**:
- `propagate_all()` — Batch SGP4 propagation
- `teme_to_ecef()` / `ecef_to_geodetic()` — Frame conversions
- `get_space_weather()` — Environmental hazard state

**Data Structure**:
```python
@dataclass
class OrbitalState:
    timestamp: datetime          # Current epoch
    satellites: dict[int, SatellitePosition]  # NORAD_ID → state
    environment: SpaceWeather    # Solar/meteor conditions
    density_map: dict[int, int]  # Alt_band → sat_count
```

### Module 2: Agents (Satellites)

**Purpose**: Individual satellite identity, telemetry, and priority classification.

**Key Functions**:
- `get_priority_score()` — CREWED(100) > SCIENCE(80) > COMMERCIAL(60) > DEFAULT(40)
- `get_fuel_state()` — Deterministic fuel simulation
- `classify_constellation()` — Group membership

**Data Structure**:
```python
@dataclass
class SatelliteAgent:
    norad_id: int
    name: str
    constellation: str       # STARLINK, GPS, ISS...
    priority: int            # 40-100
    fuel_pct: float          # 15.0-95.0
    position: SatellitePosition
    risk_level: str          # LOW/MEDIUM/HIGH
    weather_exposure: float  # 0.0-1.0
```

### Module 3: Physics Engine

**Purpose**: All orbital mechanics and astrodynamics computation.

**Key Functions**:
- `create_satrec_from_omm()` — OMM → SGP4 Satrec
- `propagate_from_satrec()` — Time-step propagation
- `simulate_altitude_change()` — ΔH maneuver simulation
- `compute_distance_km()` / `compute_relative_velocity()` — Pairwise metrics

**Data Structure**:
```python
@dataclass
class PropagationResult:
    x_teme, y_teme, z_teme: float     # Position (km)
    vx_teme, vy_teme, vz_teme: float  # Velocity (km/s)
    lat, lon, alt: float               # Geodetic
    time: str                          # ISO timestamp
```

### Module 4: Intelligence Engine (AI + Prediction)

**Purpose**: Dual-model risk assessment with explainability.

**Key Functions**:
- `calculate_risk_score()` — Physics: 60% distance + 25% urgency + 15% velocity
- `predict_ml_risk()` — RF model: distance, rel_vel, alt_diff, TCA, orbit_type
- Risk fusion: `final_risk = ml_level if ml_score > phys_score else phys_level`

**Data Structure**:
```python
@dataclass
class RiskAssessment:
    physics_risk: {"score": int, "level": str}
    ml_risk: {"score": int, "level": str, "confidence": float, "reason": list}
    disagreement: str | None   # "Early Warning" or "Low Confidence Physics Alert"
    final_risk: str
```

### Module 5: Event Engine (Collision, Anomaly, Alerts)

**Purpose**: Detect, classify, and emit system events.

**Key Functions**:
- `detect_current_collisions()` — Real-time O(n²) scan
- `predict_closest_approaches()` — 72h forward propagation
- `generate_24h_forecast()` — Hourly risk buckets + trend analysis
- `get_collision_summary()` — Aggregate statistics

**Data Structure**:
```python
@dataclass
class CollisionEvent:
    sat1_name, sat2_name: str
    min_distance_km: float
    time_of_closest_approach: str
    relative_velocity_km_s: float
    risk_score: int              # 0-100
    risk_level: str              # LOW/MEDIUM/HIGH
```

### Module 6: Decision Engine (Avoidance + Negotiation)

**Purpose**: Autonomous conflict resolution protocol.

**Key Functions**:
- `determine_maneuver_target()` — Priority-based yielding
- `autocalculate_maneuver()` — Step-search optimal ΔH (±0.5 to ±10 km)
- Escalation: Unresolvable → `[CRITICAL] Human operator required`

**Protocol Flow**:
```
1. NEGOTIATE → Compare priority tiers
2. DECISION  → Lower priority yields (fuel tiebreaker)
3. SIMULATE  → Test ΔH steps: [0.5, 1, 2, 3, 5, 10] km
4. ACTION    → Apply smallest safe maneuver
5. CRITICAL  → Escalate if no solution found
```

### Module 7: Visualization Engine

**Purpose**: Real-time 3D operational picture.

**Key Components**:
- `Scene.jsx` — Canvas + lighting + post-processing
- `Earth.jsx` — Blue Marble globe + atmosphere shader
- `Satellite.jsx` — Risk-colored sprites + selection animation
- `CollisionZone.jsx` — Expanding sphere rings + shockwave ripples
- `CollisionBeam.jsx` — Dashed risk-colored connection lines

---

## 4. CORE EXECUTION FLOW

```
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 FORGE-X RUNTIME LOOP — 60-SECOND CYCLE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

 STEP 1 │ INGEST
        │ → tle_service.fetch_tle_data(group)
        │ → Check cache (2h TTL) → Hit? Return cached
        │ → Miss? GET celestrak.org/NORAD/elements/gp.php
        │ → Parse OMM JSON → Normalize → Cache to disk
        │
 STEP 2 │ PROPAGATE
        │ → orbit_service.propagate_all(satellites, now)
        │ → For each satellite: OMM → Satrec → SGP4(jd, fr)
        │ → TEME(x,y,z,vx,vy,vz) → ECEF → Geodetic(lat,lon,alt)
        │ → Output: {norad_id → SatellitePosition} map
        │
 STEP 3 │ DETECT
        │ → collision_service.detect_current_collisions()
        │ → Filter co-located modules (ISS/CSS keyword match)
        │ → O(n²) pairwise: distance < 100km? → CollisionEvent
        │ → Filter docked components: dist < 1km && vel < 0.01
        │
 STEP 4 │ SCORE (DUAL MODEL)
        │ → risk_service: 0.6·f_dist + 0.25·f_urgency + 0.15·f_vel
        │ → ml_service: RF(distance, rel_vel, alt_diff, TCA, orbit_type)
        │ → Disagreement detection: ML↑Physics → "Early Warning"
        │ → Final risk = max(physics, ML) with confidence weighting
        │
 STEP 5 │ FORECAST
        │ → forecast_service.generate_24h_forecast()
        │ → 720 time steps (120s intervals) × n² pairs
        │ → Bucket into 24 hourly windows
        │ → Linear regression → ESCALATING / STABLE / DEESCALATING
        │
 STEP 6 │ EMIT EVENTS
        │ → Sort collisions by risk_score DESC
        │ → Build collision_summary (high/medium/low counts)
        │ → Package: {positions, collisions, summary, forecast}
        │
 STEP 7 │ DECIDE (ON DEMAND — User triggers)
        │ → resolver: Priority negotiation for each collision pair
        │ → maneuver: Step-search ΔH [0.5→10 km]
        │ → Until: risk_score < 30 OR exhausted → escalate
        │
 STEP 8 │ RENDER
        │ → API → JSON → React state update
        │ → Three.js scene: positions → sprite transforms
        │ → Collision beams + zones + labels update
        │ → Forecast panel + alert cards re-render

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
```

---

## 5. HERO FEATURES (3 ONLY)

### 🎯 Hero 1: Dual-Model Collision Intelligence

**What**: Physics risk scoring + Random Forest ML prediction running in parallel, with disagreement detection and AI explainability.

**Why this matters**: This is the system's brain. No other hackathon project has dual-model risk fusion with disagreement badges ("Early Warning" when ML sees danger physics misses). This is how real SSA systems work — never trust a single model.

### 🎯 Hero 2: Autonomous Collision Resolver

**What**: One-click resolution. Priority-based negotiation (Crewed→Science→Commercial), fuel-aware tie-breaking, step-search ΔH optimization with live negotiation feed.

**Why this matters**: This is the system's autonomy. It goes from "we detected a problem" to "we solved it without human intervention." The negotiation feed streaming in real-time is the WOW moment that makes judges understand this isn't a dashboard — it's an autonomous agent.

### 🎯 Hero 3: 3D Digital Twin with Live Collision Visualization

**What**: Full-fidelity 3D Earth with real satellite positions, collision beams, expanding risk zones, and cinematic camera focus on threats.

**Why this matters**: This is the system's face. Judges see it and immediately understand scale. The collision zones with shockwave rings + beams connecting satellite pairs make invisible orbital mechanics visible and visceral.

### Why others are secondary

| Feature | Role | Why Secondary |
|---------|------|--------------|
| 24h Forecast | Supporting intelligence | Enhances Hero 1 but isn't independently compelling |
| Time Simulation | Debug/exploration tool | Useful but not a "capability" |
| Space Weather (ASWAN) | Environmental awareness | Adds realism but doesn't drive core value |
| Maneuver Slider | Manual override | Undermined by Hero 2's autonomy |
| Space Feed | Context | Not core to the system's mission |

---

## 6. DEMO STORY (2 Minutes)

### Opening (0:00-0:15) — The Hook

> *"Every 10 seconds, two objects in orbit come within collision distance. One piece of debris can destroy a $400M satellite and create 10,000 more fragments. This is the Kessler Syndrome — and nobody has a real-time autonomous solution. Until now."*

**Screen**: Landing page → Click "ENTER MISSION CONTROL" → Cinematic transition to 3D globe loading.

### Act 1 (0:15-0:45) — The World

> *"Forge-X is a real-time digital twin of Earth's orbital environment. These are live satellite positions from NORAD, propagated using the same SGP4 algorithm used by the US Space Force."*

**Actions**: Globe auto-rotates. Point at satellite clusters. Select "Space Stations" group. Hover over ISS — tooltip shows altitude, velocity, risk level. Select ISS — camera smoothly focuses, orbit trail renders.

### Act 2 (0:45-1:15) — The Intelligence

> *"The system runs two independent risk models — physics-based and AI — simultaneously. When they disagree, that's when it gets interesting."*

**Actions**: Click a HIGH-risk alert card → Alert Modal opens. Point to Physics vs AI scores. Show the "Early Warning" disagreement badge. Show the AI explainability reasons. Point to the collision beam glowing red on the globe behind the modal.

### ⚡ WOW MOMENT (1:15-1:40) — The Autonomy

> *"Now watch. One button. The system negotiates which satellite should move, calculates the minimum safe maneuver, and executes — completely autonomously."*

**Actions**: Close modal. Click "⚡ AUTONOMOUS RESOLUTION START". Negotiation Feed panel streams in real-time:
- `[NEGOTIATE] Evaluating ISS (CREWED: 100) vs STARLINK-4721 (COMMERCIAL: 60)`
- `[DECISION] STARLINK-4721 must yield`
- `[SIMULATE] Calculating minimal Delta-H...`
- `[ACTION] STARLINK-4721 assigned +2.0 km altitude maneuver`

> *"Crewed vehicles never move. The commercial satellite yields. Minimum fuel, maximum safety."*

### Closing (1:40-2:00) — The Vision

> *"This isn't a dashboard. It's an autonomous space traffic management operating system. Every satellite is an agent. Every collision is a negotiation. Every resolution is automatic. The future of space safety runs itself."*

**Screen**: Pull back to full globe view with all collision zones visible. Toggle "Rotate" on for cinematic spin.

---

## 7. ENTERPRISE-GRADE IMPROVEMENTS

### Scalability

| Problem | Current State | Production Solution |
|---------|--------------|-------------------|
| O(n²) collision detection | Works for ~100 sats | KD-Tree spatial indexing (`scipy.spatial.KDTree`) |
| Blocking API calls | Synchronous Flask | Async with `FastAPI` + `uvicorn` workers |
| Single process | One Python process | Celery task queue for forecast/prediction jobs |
| No persistence | In-memory + file cache | PostgreSQL + TimescaleDB for time-series |

### Performance

| Optimization | Implementation |
|-------------|---------------|
| Pre-filter by orbital shell | Skip pairs with >200km altitude difference |
| Satrec object pooling | Build once, reuse across time steps (already done ✓) |
| WebGL instancing | `InstancedMesh` for 1000+ satellite sprites |
| Lazy forecast | Compute on background thread, serve cached results |

### Fault Tolerance

| Failure Mode | Mitigation |
|-------------|-----------|
| CelesTrak down | Stale cache fallback (already exists ✓), secondary source (Space-Track) |
| ML model missing | Physics-only fallback (already exists ✓) |
| SGP4 propagation error | Skip satellite, log, continue (already exists ✓) |
| WebGL crash | ErrorBoundary component (already exists ✓) |

### Real-Time Streaming (Future)

```
Current:  Frontend polls /api/dashboard every 60s (HTTP GET)
Target:   WebSocket connection with server-push on state change

Implementation:
  - Flask-SocketIO or FastAPI WebSockets
  - Server computes diff: only send changed positions
  - Event-driven: collision detected → instant push
  - Heartbeat: 5s position updates, 60s full refresh
```

---

## 8. CODE STRUCTURE

```
forge-x/
├── run.py                          # Unified launcher (backend + frontend)
│
├── backend/
│   ├── app.py                      # Flask factory + blueprint registration
│   ├── config.py                   # All thresholds, constants, env vars
│   │
│   ├── core/                       # [NEW] Core domain models + protocols
│   │   ├── models.py               # SatelliteInfo, Position, CollisionEvent
│   │   └── constants.py            # Earth physics, risk levels, ISS/CSS keywords
│   │
│   ├── simulation/                  # World model + physics
│   │   ├── tle_service.py          # CelesTrak ingestion + caching
│   │   ├── orbit_service.py        # SGP4 propagation + frame conversion
│   │   └── maneuver_service.py     # ΔH altitude change simulation
│   │
│   ├── intelligence/                # Risk assessment + prediction
│   │   ├── collision_service.py    # Pairwise detection + closest approach
│   │   ├── risk_service.py         # Physics multi-factor scoring
│   │   ├── ml_service.py           # Random Forest prediction + explainability
│   │   ├── forecast_service.py     # 24h hourly risk buckets + trend
│   │   └── space_weather_service.py # ASWAN meteor/solar hazards
│   │
│   ├── decision/                    # Autonomous resolution
│   │   ├── resolver_service.py     # Priority negotiation protocol
│   │   ├── network_service.py      # Constellation rerouting
│   │   └── cascade_service.py      # Cascade failure analysis
│   │
│   ├── api/                         # REST endpoints (Flask Blueprints)
│   │   ├── satellite_routes.py
│   │   ├── position_routes.py
│   │   ├── collision_routes.py
│   │   ├── dashboard_routes.py     # Aggregated endpoint
│   │   └── resolver_routes.py
│   │
│   ├── models/                      # ML model artifacts
│   │   └── rf_collision_model.joblib
│   │
│   └── utils/
│       └── cache.py                # File-based caching with TTL
│
├── frontend/
│   ├── src/
│   │   ├── App.jsx                 # Router (Landing → Dashboard)
│   │   ├── main.jsx                # React entry point
│   │   │
│   │   ├── components/
│   │   │   ├── Globe/              # 3D visualization engine
│   │   │   │   ├── Scene.jsx       # Canvas + lighting + post-processing
│   │   │   │   ├── Earth.jsx       # Globe mesh + atmosphere + clouds
│   │   │   │   ├── Satellite.jsx   # Sprite + risk glow + selection ring
│   │   │   │   ├── CollisionZone.jsx   # Risk zone spheres + shockwaves
│   │   │   │   ├── CollisionBeam.jsx   # Dashed pair connection lines
│   │   │   │   ├── OrbitTrail.jsx      # 90-min trajectory path
│   │   │   │   ├── OrbitalGrid.jsx     # Lat/lon reference grid
│   │   │   │   ├── DensityField.jsx    # Altitude crowd shells
│   │   │   │   └── SatelliteLabel.jsx  # 3D floating telemetry cards
│   │   │   │
│   │   │   ├── Dashboard/          # Main layout + stats
│   │   │   ├── Alerts/             # Alert cards + modal + negotiation feed
│   │   │   ├── Forecast/           # 24h timeline + heatmap
│   │   │   ├── Sidebar/            # Satellite list
│   │   │   ├── ASWAN/              # Space weather panel
│   │   │   ├── UI/                 # Header + time controls
│   │   │   ├── Landing/            # Entry page
│   │   │   └── Feed/               # Intelligence news
│   │   │
│   │   ├── utils/
│   │   │   └── api.js              # Axios API client
│   │   │
│   │   └── constants/              # Frontend configuration
│   │
│   └── vite.config.js
│
└── docs/
    └── architecture.md             # This document
```

**Responsibility summary**: `simulation/` owns physics. `intelligence/` owns risk. `decision/` owns action. `api/` owns routing. `Globe/` owns 3D. `Dashboard/` owns layout. Clean separation — each folder has one reason to change.

---

## 9. PRODUCT POSITIONING

### One-Line Pitch

> **"Forge-X is the autonomous air traffic control system for space — detecting, scoring, and resolving satellite collisions in real-time without human intervention."**

### Target Users

| Segment | Who | Pain Point |
|---------|-----|-----------|
| **Space Agencies** | NASA, ESA, ISRO Conjunction Assessment teams | Manual CDM review bottleneck (18,000+ close approaches/day) |
| **Constellation Operators** | SpaceX, OneWeb, Amazon Kuiper | Managing collision avoidance for 5,000+ satellites at scale |
| **Defense/SSA** | US Space Command, 18th SDS | Real-time operational picture of orbital environment |
| **Insurance** | Space underwriters | Quantified collision risk scoring for premium calculation |

### Use Cases

1. **Real-time conjunction screening** — Replace manual CDM review with autonomous triage
2. **Fleet maneuver planning** — Constellation-wide avoidance coordination
3. **Regulatory compliance** — Demonstrate due diligence for space sustainability
4. **Training & simulation** — Time-warp scenarios for operator training

### Competitive Advantage

| vs. Competitor | Forge-X Edge |
|---------------|-------------|
| LeoLabs / ExoAnalytic | They sell data. We sell **decisions**. End-to-end from detection → resolution. |
| AGI STK | Desktop software, no AI, no autonomy. We're real-time + web-native. |
| Space-Track.org | Raw data only. We add intelligence, prediction, and autonomous action. |
| In-house tools | 12+ months to build. Forge-X works today with live data. |

---

## 10. CRITICAL REVIEW

### What Makes It Currently Weak

| Weakness | Impact | Root Cause |
|----------|--------|-----------|
| **Feature sprawl** | System feels like a demo showcase, not a product | 17 feature categories with no hierarchy |
| **No persistent state** | Every refresh starts from zero | File cache only, no database |
| **Synchronous backend** | Forecast endpoint blocks for 30+ seconds | Flask single-threaded, no task queue |
| **O(n²) collision detection** | Can't handle Starlink (~6000 sats) | No spatial indexing |
| **Mock fuel data** | Undermines "autonomous" claim | `hashlib.md5(norad_id)` for fuel simulation |
| **No WebSocket** | 60s polling = stale data | REST-only architecture |
| **147KB CSS file** | `missing_styles.css` is a maintenance nightmare | Ad-hoc style accumulation |

### What Makes It Strong

| Strength | Why It Matters |
|----------|---------------|
| **Real data pipeline** | Live CelesTrak → SGP4 → real positions. Not fake. |
| **Dual-model risk** | Physics + ML with disagreement detection — production-grade pattern |
| **Trained ML model** | Actual `rf_collision_model.joblib` artifact, not placeholder |
| **Autonomous resolution protocol** | Priority negotiation + fuel-aware + escalation — real decision-making |
| **3D visualization quality** | ACES tone mapping, bloom, Fresnel atmosphere, cinematic lighting |
| **Co-location filtering** | ISS/CSS module awareness — domain expertise signal |
| **Comprehensive data models** | `dataclass` models with `to_dict()` serialization — clean engineering |

### What Will Make It Top 3

> [!IMPORTANT]
> **The gap between "impressive demo" and "winning system" is narrative clarity.**

1. **Lead with the loop, not the features.** Open the demo by explaining the 6-step control loop. Judges should understand this is a *system* in the first 15 seconds.

2. **The Autonomous Resolver is the hero.** Every other team has "collision detection." Nobody else has "collision resolution." The negotiation feed streaming in real-time is the moment judges lean forward.

3. **Dual-model disagreement is your IP.** When Physics says LOW but AI says HIGH with an "Early Warning" badge — that's a story. That's what makes this enterprise-grade, not student-grade.

4. **Kill the noise.** Hide Space Feed, Time Slider, ASWAN panel by default. Surface them only on demand. The main screen should be: Globe + Alerts + Stats. Three things. Total clarity.

5. **The one-button test.** If a judge can press ONE button and understand the entire system's value, you win. That button is "⚡ AUTONOMOUS RESOLUTION START."

---

> [!TIP]
> **Summary for the team**: Your system has enterprise-grade bones. The physics is real, the ML is trained, the resolution protocol is sophisticated. The failure mode is presentation, not engineering. Restructure the UI to hide 70% of features, lead with the control loop narrative, and let the Autonomous Resolver be your closer. That's how you win.
