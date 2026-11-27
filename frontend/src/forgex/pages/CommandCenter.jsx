import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Shell from '../components/Shell';
import OrbitalTwin from '../components/OrbitalTwin';
import {
  ActionBadge,
  Badge,
  BandBadge,
  ErrorState,
  LoadingState,
  PageHead,
  Panel,
  Stat,
  Meter,
} from '../components/primitives';
import { DistributionBars } from '../components/charts';
import { useFetch } from '../hooks';
import { getOverview } from '../api';
import { num, pct, relativeTime, sci, utcShort, metres } from '../format';

const BAND_TONES = { CRITICAL: 'red', ELEVATED: 'amber', WATCH: 'cyan', NOMINAL: 'green' };
const BAND_COLOURS = { CRITICAL: '#FF6172', ELEVATED: '#FFC266', WATCH: '#5FDCFF', NOMINAL: '#4FDC9F' };

export default function CommandCenter() {
  const navigate = useNavigate();
  const [selected, setSelected] = useState(null);
  const { data, loading, error, reload } = useFetch(() => getOverview(), []);

  if (error) {
    return (
      <div className="fx fx-shell">
        <div className="fx-main">
          <ErrorState
            error={error}
            onRetry={reload}
            hint="Start the Flask backend (python run.py, or python app.py inside backend/) and retry."
          />
        </div>
      </div>
    );
  }

  if (loading && !data) {
    return (
      <Shell>
        <LoadingState message="Loading conjunction catalogue…" />
      </Shell>
    );
  }

  const counts = data.counts;
  const model = data.model;
  const arcs = data.scene?.arcs || [];
  const activeArc = arcs.find((arc) => arc.event_id === selected);

  return (
    <Shell model={model}>
      <PageHead
        eyebrow="Operational picture"
        title="Command Center"
        description="Live triage of the conjunction catalogue. Risk bands come from the calibrated model; decisions come from the separate policy engine."
        actions={
          <>
            <Link to="/legacy" className="fx-btn" data-variant="ghost" data-size="sm">Legacy live-TLE ops →</Link>
            <button type="button" className="fx-btn" data-size="sm" onClick={reload}>Refresh</button>
            <Link to="/predict" className="fx-btn" data-variant="primary" data-size="sm">Analyse event</Link>
          </>
        }
      />

      <div className="fx-stat-grid" style={{ marginBottom: 14 }}>
        <Stat
          label="Conjunctions tracked"
          value={num(counts.events)}
          note={`${num(data.dataset?.message_count)} CDM messages before cutoff`}
        />
        <Stat
          label="Manoeuvre recommended"
          value={num(counts.flagged_manoeuvre)}
          tone="red"
          note={`${pct(counts.flagged_manoeuvre / Math.max(1, counts.events))} of catalogue`}
        />
        <Stat
          label="Human review queue"
          value={num(counts.human_review)}
          tone="amber"
          note="Ambiguous probability or weak evidence"
        />
        <Stat
          label="Mean confidence"
          value={data.avg_confidence !== null ? pct(data.avg_confidence) : '—'}
          note={model?.status === 'TRAINED' ? `Model ${model.version?.slice(-10)}` : 'Model not trained'}
        />
      </div>

      <div className="fx-split" style={{ marginBottom: 14 }}>
        <Panel
          title="Orbital digital twin"
          eyebrow="3-D"
          flush
          actions={
            activeArc ? (
              <button type="button" className="fx-btn" data-size="sm" onClick={() => navigate(`/events/${activeArc.event_id}`)}>
                Open {activeArc.event_id}
              </button>
            ) : (
              <span className="fx-label">Click a marker to inspect</span>
            )
          }
        >
          <OrbitalTwin
            arcs={arcs}
            selectedId={selected}
            onSelect={setSelected}
            height={470}
            caption="Analytic orbit reconstruction from event altitude and inclination · altitude exaggerated ×6"
          />
        </Panel>

        <div className="fx-stack">
          <Panel title="Risk distribution" eyebrow="Model output">
            <DistributionBars
              items={data.risk_distribution.map((row) => ({
                label: row.band,
                count: row.count,
                tone: BAND_TONES[row.band] || 'cyan',
                color: BAND_COLOURS[row.band],
              }))}
            />
          </Panel>

          <Panel title="Decision split" eyebrow="Policy engine" accent="violet">
            <div className="fx-stack" style={{ gap: 10 }}>
              {data.actions.map((row) => (
                <div key={row.action} className="fx-between">
                  <ActionBadge action={row.action} />
                  <span className="fx-mono" style={{ fontSize: '0.8rem' }}>{num(row.count)}</span>
                </div>
              ))}
              <div className="fx-divider" style={{ margin: '4px 0' }} />
              <div className="fx-kv">
                <span className="fx-label">Policy thresholds</span>
                <span className="fx-mono" style={{ fontSize: '0.68rem', color: 'var(--text-2)' }}>
                  MANOEUVRE ≥ 70% · STAND DOWN ≤ 20% · confidence ≥ 65%
                </span>
              </div>
            </div>
          </Panel>

          <Panel title="Model status" eyebrow="Prediction engine">
            <div className="fx-stack" style={{ gap: 8 }}>
              <div className="fx-between">
                <span className="fx-muted" style={{ fontSize: '0.78rem' }}>State</span>
                <Badge tone={model?.status === 'TRAINED' ? 'green' : 'amber'} dot>
                  {model?.status === 'TRAINED' ? 'TRAINED' : 'NOT TRAINED'}
                </Badge>
              </div>
              <div className="fx-metric-row">
                <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Test precision</span>
                <span className="fx-metric-value">{model?.test_precision !== null && model?.test_precision !== undefined ? model.test_precision.toFixed(3) : '—'}</span>
              </div>
              <div className="fx-metric-row">
                <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Test recall</span>
                <span className="fx-metric-value">{model?.test_recall !== null && model?.test_recall !== undefined ? model.test_recall.toFixed(3) : '—'}</span>
              </div>
              <Link to="/model" className="fx-btn" data-size="sm" style={{ marginTop: 4, width: '100%' }}>
                Full evaluation
              </Link>
            </div>
          </Panel>
        </div>
      </div>

      <div className="fx-split-r">
        <div className="fx-stack">
          <Panel title="Upcoming closest approaches" eyebrow="TCA order" flush>
            <div className="fx-list">
              {data.closest_approaches.map((event) => (
                <div
                  key={event.event_id}
                  className="fx-list-item"
                  role="button"
                  tabIndex={0}
                  onClick={() => navigate(`/events/${event.event_id}`)}
                  onKeyDown={(e) => e.key === 'Enter' && navigate(`/events/${event.event_id}`)}
                >
                  <div style={{ width: 3, alignSelf: 'stretch', background: BAND_COLOURS[event.risk_band], borderRadius: 2 }} />
                  <div className="fx-list-main">
                    <span className="fx-truncate" style={{ fontSize: '0.78rem' }}>{event.label}</span>
                    <span className="fx-mono" style={{ fontSize: '0.64rem', color: 'var(--text-3)' }}>
                      {event.event_id} · TCA {utcShort(event.tca)} · {relativeTime(event.tca)}
                    </span>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="fx-mono" style={{ fontSize: '0.74rem' }}>{metres(event.latest_miss_m)}</div>
                    <div className="fx-mono" style={{ fontSize: '0.64rem', color: 'var(--text-3)' }}>
                      {event.probability !== null ? pct(event.probability) : '—'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="System status" eyebrow="Sources" flush>
            <div className="fx-list">
              {data.system_status.map((row) => (
                <div key={row.name} className="fx-list-item" style={{ cursor: 'default' }}>
                  <span
                    className="fx-dot"
                    data-tone={row.status === 'MEASURED' || row.status === 'TRAINED' || row.status === 'ONLINE' ? 'green' : row.status === 'ENFORCED' ? 'cyan' : 'amber'}
                  />
                  <div className="fx-list-main">
                    <span style={{ fontSize: '0.78rem' }}>{row.name}</span>
                    <span className="fx-mono" style={{ fontSize: '0.63rem', color: 'var(--text-3)' }}>{row.detail}</span>
                  </div>
                  <span className="fx-badge" data-tone={row.status === 'ENFORCED' ? 'cyan' : 'muted'}>{row.status}</span>
                </div>
              ))}
            </div>
          </Panel>
        </div>

        <Panel
          title="Highest predicted risk"
          eyebrow="Ranked by calibrated probability"
          flush
          actions={<Link to="/predict" className="fx-btn" data-size="sm" data-variant="ghost">Open analyser →</Link>}
        >
          <div className="fx-scroll fx-table-wrap" style={{ maxHeight: 420 }}>
            <table className="fx-table">
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Conjunction</th>
                  <th>TCA</th>
                  <th className="num">Miss</th>
                  <th className="num">P(final)</th>
                  <th>Band</th>
                  <th>Decision</th>
                </tr>
              </thead>
              <tbody>
                {data.highest_risk.map((event) => (
                  <tr
                    key={event.event_id}
                    data-clickable="true"
                    onClick={() => navigate(`/events/${event.event_id}`)}
                  >
                    <td className="fx-mono" style={{ fontSize: '0.7rem', color: 'var(--text-2)' }}>{event.event_id}</td>
                    <td>
                      <div className="fx-truncate" style={{ maxWidth: 260, fontSize: '0.76rem' }}>{event.label}</div>
                      <div style={{ marginTop: 4 }}>
                        <Meter value={event.probability || 0} tone={BAND_TONES[event.risk_band]} />
                      </div>
                    </td>
                    <td className="fx-mono" style={{ fontSize: '0.7rem', color: 'var(--text-2)' }}>{utcShort(event.tca)}</td>
                    <td className="num">{metres(event.latest_miss_m)}</td>
                    <td className="num" style={{ color: BAND_COLOURS[event.risk_band] }}>{pct(event.probability, 1)}</td>
                    <td><BandBadge band={event.risk_band} /></td>
                    <td><ActionBadge action={event.action} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ padding: '10px 14px', borderTop: '1px solid var(--line)', display: 'flex', gap: 14, flexWrap: 'wrap' }}>
            <span className="fx-label">Corpus</span>
            <span className="fx-mono" style={{ fontSize: '0.64rem', color: 'var(--text-3)' }}>
              {data.dataset.corpus_id} · {data.dataset.synthetic ? 'SYNTHETIC DEMONSTRATION DATA' : 'MEASURED DATA'}
            </span>
          </div>
        </Panel>
      </div>
    </Shell>
  );
}
