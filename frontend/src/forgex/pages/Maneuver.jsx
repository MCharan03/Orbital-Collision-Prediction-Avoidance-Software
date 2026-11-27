import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Shell from '../components/Shell';
import OrbitalTwin from '../components/OrbitalTwin';
import {
  ActionBadge,
  Badge,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHead,
  Panel,
  Meter,
} from '../components/primitives';
import { useFetch } from '../hooks';
import { getEvent, getEvents, optimizeManeuver, simulateManeuver } from '../api';
import { metres, num, pct, sci } from '../format';

const DIRECTIONS = [
  { id: 'ALONG_TRACK_NEG', label: 'Along-track retrograde' },
  { id: 'ALONG_TRACK_POS', label: 'Along-track prograde' },
  { id: 'RADIAL_OUT', label: 'Radial outward' },
  { id: 'RADIAL_IN', label: 'Radial inward' },
  { id: 'CROSS_TRACK_POS', label: 'Cross-track north' },
  { id: 'CROSS_TRACK_NEG', label: 'Cross-track south' },
];

export default function Maneuver() {
  const [params] = useSearchParams();
  const events = useFetch(() => getEvents({ limit: 120, sort: 'risk' }), []);
  const [eventId, setEventId] = useState(params.get('event'));
  const [direction, setDirection] = useState('ALONG_TRACK_NEG');
  const [magnitude, setMagnitude] = useState(0.2);
  const [lead, setLead] = useState(2);
  const [simulation, setSimulation] = useState(null);
  const [simError, setSimError] = useState(null);
  const [plan, setPlan] = useState(null);
  const [planError, setPlanError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!eventId && events.data?.events?.length) setEventId(events.data.events[0].event_id);
  }, [events.data, eventId]);

  const detail = useFetch(
    () => (eventId ? getEvent(eventId) : Promise.resolve(null)),
    [eventId],
    { immediate: Boolean(eventId) },
  );

  useEffect(() => {
    if (!eventId) return undefined;
    let cancelled = false;
    setPlan(null);
    setSimulation(null);
    setPlanError(null);
    optimizeManeuver({ event_id: eventId })
      .then((result) => {
        if (cancelled) return;
        setPlan(result);
        if (result?.recommended) {
          setDirection(result.recommended.direction);
          setMagnitude(result.recommended.delta_v_ms);
          setLead(result.recommended.lead_hours);
        }
      })
      .catch((error) => !cancelled && setPlanError(error.message));
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  const arcs = useMemo(() => {
    if (!detail.data?.scene) return [];
    return [{
      ...detail.data.scene,
      event_id: detail.data.event.event_id,
      risk_level: detail.data.event.risk_band,
      probability: detail.data.event.probability,
    }];
  }, [detail.data]);

  async function runSimulation() {
    if (!eventId) return;
    setBusy(true);
    setSimError(null);
    try {
      const result = await simulateManeuver({
        event_id: eventId,
        direction,
        magnitude_ms: Number(magnitude),
        lead_hours: Number(lead),
      });
      setSimulation(result);
    } catch (error) {
      setSimError(error.message);
    } finally {
      setBusy(false);
    }
  }

  const simulationView = simulation?.manoeuvre || null;
  const baseline = simulation?.no_manoeuvre || plan?.no_manoeuvre || null;

  return (
    <Shell model={{ status: detail.data?.prediction?.model_status }}>
      <PageHead
        eyebrow="Counterfactual analysis"
        title="Manoeuvre Simulator"
        description="Evaluate avoidance burns against the CDM-derived encounter state. Calculations use the linearised Clohessy–Wiltshire equations about a circular reference orbit."
        actions={
          <span className="fx-status" style={{ color: 'var(--amber)' }}>
            <span className="fx-dot" data-tone="amber" />
            DECISION SUPPORT · HUMAN APPROVAL REQUIRED
          </span>
        }
      />

      {events.error && <ErrorState error={events.error} onRetry={events.reload} />}
      {events.loading && !events.data && <LoadingState message="Loading catalogue…" />}

      {events.data && (
        <div className="fx-maneuver">
          <div className="fx-stack">
            <Panel title="Conjunction" eyebrow="Select event">
              <select
                className="fx-select"
                value={eventId || ''}
                onChange={(e) => setEventId(e.target.value)}
              >
                {events.data.events.map((row) => (
                  <option key={row.event_id} value={row.event_id}>
                    {row.event_id} · {row.label}
                  </option>
                ))}
              </select>

              {detail.data?.event && (
                <>
                  <div className="fx-divider" />
                  <div className="fx-metric-row">
                    <span className="fx-muted" style={{ fontSize: '0.76rem' }}>Predicted risk</span>
                    <span className="fx-metric-value">{detail.data.event.probability !== null ? pct(detail.data.event.probability, 1) : '—'}</span>
                  </div>
                  <div className="fx-metric-row">
                    <span className="fx-muted" style={{ fontSize: '0.76rem' }}>Decision</span>
                    <ActionBadge action={detail.data.event.action} />
                  </div>
                  <div className="fx-metric-row">
                    <span className="fx-muted" style={{ fontSize: '0.76rem' }}>Latest miss</span>
                    <span className="fx-metric-value">{metres(detail.data.event.latest_miss_m)}</span>
                  </div>
                </>
              )}
            </Panel>

            <Panel title="Burn parameters" eyebrow="Manual candidate">
              <div className="fx-stack" style={{ gap: 14 }}>
                <div>
                  <span className="fx-label">Direction</span>
                  <select className="fx-select" style={{ marginTop: 6 }} value={direction} onChange={(e) => setDirection(e.target.value)}>
                    {DIRECTIONS.map((item) => (
                      <option key={item.id} value={item.id}>{item.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="fx-between">
                    <span className="fx-label">Δv magnitude</span>
                    <span className="fx-mono" style={{ fontSize: '0.78rem' }}>{Number(magnitude).toFixed(3)} m/s</span>
                  </div>
                  <input
                    className="fx-range"
                    style={{ marginTop: 8 }}
                    type="range"
                    min="0.01"
                    max="2"
                    step="0.01"
                    value={magnitude}
                    onChange={(e) => setMagnitude(e.target.value)}
                  />
                </div>

                <div>
                  <div className="fx-between">
                    <span className="fx-label">Burn epoch</span>
                    <span className="fx-mono" style={{ fontSize: '0.78rem' }}>TCA − {Number(lead).toFixed(1)} h</span>
                  </div>
                  <input
                    className="fx-range"
                    style={{ marginTop: 8 }}
                    type="range"
                    min="0.5"
                    max="24"
                    step="0.5"
                    value={lead}
                    onChange={(e) => setLead(e.target.value)}
                  />
                </div>

                <button type="button" className="fx-btn" data-variant="primary" onClick={runSimulation} disabled={busy || !eventId}>
                  {busy ? 'Propagating…' : 'Run simulation'}
                </button>
                {simError && <Badge tone="red">{simError}</Badge>}
              </div>
            </Panel>

            <Panel title="Secondary conjunctions" eyebrow="Screened after burn">
              {plan?.recommended?.secondary_conjunctions?.length ? (
                <div className="fx-stack" style={{ gap: 8 }}>
                  {plan.recommended.secondary_conjunctions.map((row) => (
                    <div key={row.event_id} className="fx-kv">
                      <span className="fx-mono" style={{ fontSize: '0.72rem' }}>{row.event_id}</span>
                      <span className="fx-muted" style={{ fontSize: '0.7rem' }}>{row.satellites}</span>
                      <span className="fx-mono" style={{ fontSize: '0.7rem', color: 'var(--amber)' }}>
                        {metres(row.miss_before_m)} → {metres(row.miss_after_m)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="fx-muted" style={{ fontSize: '0.76rem' }}>
                  No secondary conjunction for these objects is degraded by the recommended burn within ±7 days.
                </p>
              )}
            </Panel>
          </div>

          <div className="fx-stack">
            <Panel
              title="Encounter geometry"
              eyebrow="3-D reconstruction"
              flush
              actions={
                plan?.recommended ? (
                  <button
                    type="button"
                    className="fx-btn"
                    data-size="sm"
                    onClick={() => {
                      setDirection(plan.recommended.direction);
                      setMagnitude(plan.recommended.delta_v_ms);
                      setLead(plan.recommended.lead_hours);
                      runSimulation();
                    }}
                  >
                    Load recommended
                  </button>
                ) : null
              }
            >
              <OrbitalTwin arcs={arcs} height={300} showToggles={false} autoRotate={false} focus caption="Illustrative analytic orbits — not a propagated manoeuvre" />
            </Panel>

            {planError && <Badge tone="red">{planError}</Badge>}

            <div className="fx-compare">
              <div>
                <div className="fx-between">
                  <span className="fx-label">No manoeuvre</span>
                  <Badge tone="muted">BASELINE</Badge>
                </div>
                <div>
                  <div className="fx-metric-row">
                    <span className="fx-muted" style={{ fontSize: '0.76rem' }}>Miss distance</span>
                    <span className="fx-metric-value">{baseline ? metres(baseline.miss_distance_m) : '—'}</span>
                  </div>
                  <div className="fx-metric-row">
                    <span className="fx-muted" style={{ fontSize: '0.76rem' }}>Pc</span>
                    <span className="fx-metric-value">{baseline ? sci(baseline.pc) : '—'}</span>
                  </div>
                  <div className="fx-metric-row">
                    <span className="fx-muted" style={{ fontSize: '0.76rem' }}>Propellant</span>
                    <span className="fx-metric-value">0.000 kg</span>
                  </div>
                  <div className="fx-metric-row">
                    <span className="fx-muted" style={{ fontSize: '0.76rem' }}>Policy call</span>
                    <ActionBadge action={detail.data?.event?.action || 'HUMAN REVIEW'} />
                  </div>
                </div>
              </div>

              <div data-tone={simulationView ? 'active' : undefined}>
                <div className="fx-between">
                  <span className="fx-label">Proposed manoeuvre</span>
                  {simulationView ? (
                    <Badge tone={simulationView.target_met ? 'green' : 'amber'}>
                      {simulationView.target_met ? 'TARGET MET' : 'BELOW TARGET'}
                    </Badge>
                  ) : (
                    <Badge tone="muted">NOT SIMULATED</Badge>
                  )}
                </div>
                {simulationView ? (
                  <div>
                    <div className="fx-metric-row">
                      <span className="fx-muted" style={{ fontSize: '0.76rem' }}>Miss distance</span>
                      <span className="fx-metric-value" style={{ color: 'var(--cyan)' }}>{metres(simulationView.miss_after_m)}</span>
                    </div>
                    <div className="fx-metric-row">
                      <span className="fx-muted" style={{ fontSize: '0.76rem' }}>Pc</span>
                      <span className="fx-metric-value">{sci(simulationView.pc_after)}</span>
                    </div>
                    <div className="fx-metric-row">
                      <span className="fx-muted" style={{ fontSize: '0.76rem' }}>Δv</span>
                      <span className="fx-metric-value">{simulationView.delta_v_ms.toFixed(3)} m/s</span>
                    </div>
                    <div className="fx-metric-row">
                      <span className="fx-muted" style={{ fontSize: '0.76rem' }}>Propellant</span>
                      <span className="fx-metric-value">{simulationView.propellant_kg.toFixed(3)} kg</span>
                    </div>
                    <div className="fx-metric-row">
                      <span className="fx-muted" style={{ fontSize: '0.76rem' }}>Risk reduction</span>
                      <span className="fx-metric-value" style={{ color: 'var(--green)' }}>{simulationView.risk_reduction_pct.toFixed(1)}%</span>
                    </div>
                    <div style={{ marginTop: 8 }}>
                      <span className="fx-label">Burn at TCA − {simulationView.lead_hours} h</span>
                      <div style={{ marginTop: 6 }}>
                        <Meter value={Math.min(1, simulationView.miss_after_m / 5000)} tone="cyan" height={4} />
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="fx-muted" style={{ fontSize: '0.78rem' }}>
                    Set a burn and run the simulation to see the counterfactual encounter.
                  </p>
                )}
              </div>
            </div>

            <Panel
              title="Ranked candidates"
              eyebrow={plan ? `${plan.search_space.evaluations} evaluations` : 'optimising'}
              flush
              actions={plan?.recommended ? <Badge tone="cyan">MIN Δv = {plan.recommended.delta_v_ms.toFixed(2)} m/s</Badge> : null}
            >
              {!plan && !planError && <LoadingState message="Searching the burn space…" />}
              {plan && plan.ranked.length === 0 && (
                <EmptyState
                  title="No feasible burn"
                  description={`No candidate in the search space clears ${plan.target_miss_m} m of miss distance.`}
                />
              )}
              {plan && plan.ranked.length > 0 && (
                <div className="fx-scroll" style={{ maxHeight: 300 }}>
                  <div className="fx-table-wrap">
                  <table className="fx-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Direction</th>
                        <th className="num">Δv</th>
                        <th className="num">Epoch</th>
                        <th className="num">Miss after</th>
                        <th className="num">Pc after</th>
                        <th className="num">Propellant</th>
                        <th>Secondary</th>
                      </tr>
                    </thead>
                    <tbody>
                      {plan.ranked.map((row, index) => (
                        <tr
                          key={`${row.direction}-${row.lead_hours}`}
                          data-clickable="true"
                          onClick={() => {
                            setDirection(row.direction);
                            setMagnitude(row.delta_v_ms);
                            setLead(row.lead_hours);
                          }}
                        >
                          <td className="fx-mono fx-dim">{String(index + 1).padStart(2, '0')}</td>
                          <td style={{ fontSize: '0.74rem' }}>{row.direction_label}</td>
                          <td className="num">{row.delta_v_ms.toFixed(2)} m/s</td>
                          <td className="num">−{row.lead_hours}h</td>
                          <td className="num">{metres(row.miss_after_m)}</td>
                          <td className="num">{sci(row.pc_after)}</td>
                          <td className="num">{row.propellant_kg.toFixed(3)} kg</td>
                          <td>
                            {row.secondary_risk_flag
                              ? <Badge tone="amber">WARN</Badge>
                              : <Badge tone="green">CLEAR</Badge>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                </div>
              )}
              {plan && (
                <div style={{ padding: '10px 14px', borderTop: '1px solid var(--line)' }}>
                  <span className="fx-label">
                    {plan.ranking_basis} · target {num(plan.target_miss_m, 0)} m · reference altitude {num(plan.reference_altitude_km, 0)} km
                  </span>
                </div>
              )}
            </Panel>

            <p className="fx-dim" style={{ fontSize: '0.72rem', lineHeight: 1.6 }}>
              Model limitations: impulsive burns only, circular reference orbit, isotropic Pc approximation,
              no thrust-vector or attitude constraints, and no operational ephemeris. Outputs are screening
              estimates for an analyst to approve or reject.
            </p>
          </div>
        </div>
      )}
    </Shell>
  );
}
