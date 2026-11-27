import { Link, useParams } from 'react-router-dom';
import Shell from '../components/Shell';
import EventTimeline from '../components/EventTimeline';
import { DecisionCard, ExplanationCard, OutcomeCard, PredictionSummary } from '../components/PredictionCard';
import { RiskTrendChart } from '../components/charts';
import {
  ActionBadge,
  Badge,
  BandBadge,
  ErrorState,
  LoadingState,
  PageHead,
  Panel,
  Stat,
} from '../components/primitives';
import { useFetch } from '../hooks';
import { getEvent } from '../api';
import { metres, pct, sci, utc } from '../format';

export default function EventDetail() {
  const { eventId } = useParams();
  const { data, loading, error, reload } = useFetch(() => getEvent(eventId), [eventId]);

  if (loading && !data) {
    return (
      <Shell>
        <LoadingState message="Loading conjunction record…" />
      </Shell>
    );
  }

  if (error) {
    return (
      <Shell>
        <ErrorState error={error} onRetry={reload} hint="The event may not exist in this catalogue." />
      </Shell>
    );
  }

  const event = data.event;
  const prediction = data.prediction;
  const plan = data.maneuver;
  const recommended = plan?.recommended;

  return (
    <Shell model={{ status: prediction?.model_status }}>
      <PageHead
        eyebrow={`Conjunction record · ${event.event_id}`}
        title={`${event.sat1?.name} × ${event.sat2?.name}`}
        description={`Time of closest approach ${utc(event.tca)}. Prediction uses ${event.messages_used} of ${event.messages_total} CDM messages.`}
        actions={
          <>
            <BandBadge band={event.risk_band} />
            <ActionBadge action={event.action} />
            <Link to={`/maneuver?event=${event.event_id}`} className="fx-btn" data-variant="primary" data-size="sm">
              Manoeuvre simulator
            </Link>
          </>
        }
      />

      <div className="fx-stat-grid" style={{ marginBottom: 14 }}>
        <Stat label="Predicted risk" value={prediction?.probability !== null && prediction?.probability !== undefined ? pct(prediction.probability, 1) : '—'} note={`Confidence ${prediction?.confidence !== null && prediction?.confidence !== undefined ? pct(prediction.confidence) : '—'}`} tone={prediction?.band === 'CRITICAL' ? 'red' : undefined} />
        <Stat label="Latest miss (pre-cutoff)" value={metres(event.latest_miss_m)} note={`${event.messages_used} CDM messages before cutoff`} />
        <Stat label="Relative velocity" value={event.relative_velocity_km_s ? Number(event.relative_velocity_km_s).toFixed(2) : '—'} unit="km/s" note={event.orbit_regime?.replaceAll('_', ' ')} />
        <Stat label="Reported Pc" value={event.pc_latest !== null && event.pc_latest !== undefined ? sci(event.pc_latest) : '—'} note={event.pc_latest !== null && event.pc_latest !== undefined ? 'latest pre-cutoff CDM' : 'not reported by provider'} />
      </div>

      <div className="fx-split" style={{ marginBottom: 14 }}>
        <Panel title="Risk history" eyebrow="Miss distance (m) · hours before TCA" flush>
          <div style={{ padding: '10px 8px 4px' }}>
            <RiskTrendChart history={data.history} cutoffHours={event.cutoff_hours} height={320} />
          </div>
          <div style={{ padding: '0 14px 12px', display: 'flex', gap: 18, flexWrap: 'wrap' }}>
            <span className="fx-label">Cutoff {utc(event.cutoff)}</span>
            <span className="fx-label">TCA {utc(event.tca)}</span>
            <span className="fx-label" style={{ marginLeft: 'auto' }}>
              {data.history.length} messages · {event.messages_excluded} excluded
            </span>
          </div>
        </Panel>

        <div className="fx-stack">
          <Panel title="Orbit identification" eyebrow="Objects">
            <div className="fx-sat-row">
              <span className="fx-sat-name">{event.sat1?.name}</span>
              <Badge tone="cyan">OBJECT A</Badge>
              <span className="fx-sat-meta">NORAD {event.sat1?.norad_id || '—'}</span>
              <span className="fx-sat-meta" style={{ textAlign: 'right' }}>{event.sat1?.operator || 'UNKNOWN'}</span>
              <span className="fx-sat-meta">{event.sat1?.object_type || '—'}</span>
            </div>
            <div className="fx-sat-row">
              <span className="fx-sat-name">{event.sat2?.name}</span>
              <Badge tone="violet">OBJECT B</Badge>
              <span className="fx-sat-meta">NORAD {event.sat2?.norad_id || '—'}</span>
              <span className="fx-sat-meta" style={{ textAlign: 'right' }}>{event.sat2?.operator || 'UNKNOWN'}</span>
              <span className="fx-sat-meta">{event.sat2?.object_type || '—'}</span>
            </div>
            <div className="fx-divider" />
            <div className="fx-between">
              <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Prediction cutoff</span>
              <span className="fx-mono" style={{ fontSize: '0.72rem', color: 'var(--amber)' }}>TCA − {event.cutoff_hours} h</span>
            </div>
            <div className="fx-between" style={{ marginTop: 8 }}>
              <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Data provenance</span>
              <Badge tone={data.synthetic ? 'amber' : 'green'}>{data.synthetic ? 'SYNTHETIC CORPUS' : 'UPLOADED CDM'}</Badge>
            </div>
          </Panel>

          <OutcomeCard outcome={data.outcome} />
        </div>
      </div>

      <div className="fx-split-r">
        <div className="fx-stack">
          <PredictionSummary event={event} prediction={prediction} />
          <DecisionCard decision={data.decision} />
          <ExplanationCard explanation={data.explanation} />
        </div>

        <div className="fx-stack">
          <Panel title="CDM message history" eyebrow="Full record" flush>
            <EventTimeline history={data.history} cutoffHours={event.cutoff_hours} cutoff={event.cutoff} />
          </Panel>

          <Panel
            title="Manoeuvre assessment"
            eyebrow="Counterfactual"
            actions={<Link to={`/maneuver?event=${event.event_id}`} className="fx-btn" data-size="sm" data-variant="ghost">Open simulator →</Link>}
          >
            {recommended ? (
              <div className="fx-stack" style={{ gap: 10 }}>
                <div className="fx-between">
                  <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Recommended burn</span>
                  <span className="fx-mono" style={{ fontSize: '0.8rem' }}>
                    {recommended.delta_v_ms.toFixed(2)} m/s · {recommended.direction_label}
                  </span>
                </div>
                <div className="fx-between">
                  <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Miss distance</span>
                  <span className="fx-mono" style={{ fontSize: '0.8rem' }}>
                    {metres(plan.no_manoeuvre.miss_distance_m)} → <span style={{ color: 'var(--green)' }}>{metres(recommended.miss_after_m)}</span>
                  </span>
                </div>
                <div className="fx-between">
                  <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Propellant</span>
                  <span className="fx-mono" style={{ fontSize: '0.8rem' }}>{recommended.propellant_kg.toFixed(3)} kg</span>
                </div>
                <div className="fx-between">
                  <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Burn epoch</span>
                  <span className="fx-mono" style={{ fontSize: '0.8rem' }}>TCA − {recommended.lead_hours} h</span>
                </div>
                {recommended.secondary_risk_flag && (
                  <Badge tone="amber" dot>SECONDARY CONJUNCTION WARNING</Badge>
                )}
                <p className="fx-dim" style={{ fontSize: '0.7rem', lineHeight: 1.55 }}>
                  {plan.ranking_basis}. Linearised Clohessy–Wiltshire screening — requires human approval.
                </p>
              </div>
            ) : (
              <p className="fx-muted" style={{ fontSize: '0.78rem' }}>
                No feasible burn reaches the target miss distance within the search space.
              </p>
            )}
          </Panel>
        </div>
      </div>
    </Shell>
  );
}
