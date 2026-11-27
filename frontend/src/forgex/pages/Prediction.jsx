import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Shell from '../components/Shell';
import EventTimeline from '../components/EventTimeline';
import { DecisionCard, ExplanationCard, PredictionSummary } from '../components/PredictionCard';
import {
  ActionBadge,
  Badge,
  BandBadge,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHead,
  Panel,
  FeatureRow,
} from '../components/primitives';
import { useFetch } from '../hooks';
import { getEvent, getEvents, uploadCdm } from '../api';
import { metres, num, pct, sci, utc } from '../format';

function formatFeature(name, value) {
  if (value === null || value === undefined) return '—';
  if (name.startsWith('pc_')) {
    if (name === 'pc_delta_log10') return `${value >= 0 ? '+' : ''}${Number(value).toFixed(2)}`;
    return sci(10 ** Number(value));
  }
  if (name.startsWith('miss_') || name.endsWith('_m')) {
    if (name.includes('ratio') || name.includes('per_h')) return num(value, 1);
    return num(value, 0);
  }
  if (name === 'sigma_growth_ratio') return `${Number(value).toFixed(2)}×`;
  if (name === 'n_messages') return `${Number(value).toFixed(0)}`;
  if (name === 'rel_vel_latest_km_s' || name === 'rel_vel_mean_km_s') return `${Number(value).toFixed(2)} km/s`;
  if (name.endsWith('_hours')) return `${Number(value).toFixed(1)} h`;
  if (name === 'altitude_km') return `${num(value, 0)} km`;
  return num(value, 2);
}

export default function Prediction() {
  const list = useFetch(() => getEvents({ limit: 100, sort: 'risk' }), []);
  const [selectedId, setSelectedId] = useState(null);
  const [search, setSearch] = useState('');
  const [uploadState, setUploadState] = useState({ busy: false, message: null, tone: 'muted' });
  const fileRef = useRef(null);

  useEffect(() => {
    if (!selectedId && list.data?.events?.length) setSelectedId(list.data.events[0].event_id);
  }, [list.data, selectedId]);

  const detail = useFetch(
    () => (selectedId ? getEvent(selectedId) : Promise.resolve(null)),
    [selectedId],
    { immediate: Boolean(selectedId) },
  );

  const visibleEvents = useMemo(() => {
    const rows = list.data?.events || [];
    if (!search.trim()) return rows;
    const needle = search.trim().toLowerCase();
    return rows.filter(
      (row) =>
        row.event_id.toLowerCase().includes(needle) ||
        row.label.toLowerCase().includes(needle) ||
        String(row.sat1?.norad_id).includes(needle) ||
        String(row.sat2?.norad_id).includes(needle),
    );
  }, [list.data, search]);

  async function handleUpload(file) {
    if (!file) return;
    setUploadState({ busy: true, message: 'Parsing CDM file…', tone: 'muted' });
    try {
      const result = await uploadCdm(file);
      if (result.accepted_count > 0) {
        setUploadState({
          busy: false,
          message: `Accepted ${result.accepted_count} event(s) from ${result.format.toUpperCase()} payload.`,
          tone: 'green',
        });
        list.reload();
        setSelectedId(result.accepted_events[0]);
      } else {
        setUploadState({
          busy: false,
          message: result.warnings?.[0] || 'No valid CDM messages were found in the file.',
          tone: 'amber',
        });
      }
    } catch (error) {
      setUploadState({ busy: false, message: error.message, tone: 'red' });
    }
  }

  const event = detail.data?.event;
  const prediction = detail.data?.prediction;

  return (
    <Shell model={{ status: prediction?.model_status }}>
      <PageHead
        eyebrow="SW-5 core capability"
        title="CDM Risk Prediction"
        description="Each event is scored from its CDM history alone, using only messages created at or before TCA − 48 h. Later messages are shown but never enter the model."
        actions={
          <>
            <input
              ref={fileRef}
              type="file"
              accept=".cdm,.json,.csv,.txt"
              style={{ display: 'none' }}
              onChange={(e) => handleUpload(e.target.files?.[0])}
            />
            <button
              type="button"
              className="fx-btn"
              data-size="sm"
              onClick={() => fileRef.current?.click()}
              disabled={uploadState.busy}
            >
              {uploadState.busy ? 'Uploading…' : 'Upload CDM file'}
            </button>
            {event && (
              <Link to={`/maneuver?event=${event.event_id}`} className="fx-btn" data-variant="primary" data-size="sm">
                Plan manoeuvre
              </Link>
            )}
          </>
        }
      />

      {uploadState.message && (
        <div style={{ marginBottom: 14 }}>
          <Badge tone={uploadState.tone} dot>{uploadState.message}</Badge>
        </div>
      )}

      {list.error && (
        <ErrorState error={list.error} onRetry={list.reload} hint="Is the Flask backend running on port 5000?" />
      )}

      {list.loading && !list.data && <LoadingState message="Loading conjunction catalogue…" />}

      {list.data && (
        <div className="fx-predict">
          <Panel title="Conjunctions" eyebrow={`${visibleEvents.length} shown`} flush>
            <div style={{ padding: 14, borderBottom: '1px solid var(--line)' }}>
              <input
                className="fx-input"
                placeholder="Search event or satellite"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="fx-scroll" style={{ maxHeight: 640 }}>
              {visibleEvents.length === 0 && (
                <p className="fx-muted" style={{ padding: 14, fontSize: '0.76rem' }}>No matching events.</p>
              )}
              {visibleEvents.map((row) => (
                <button
                  type="button"
                  key={row.event_id}
                  className="fx-list-item"
                  data-active={row.event_id === selectedId}
                  style={{ width: '100%', background: 'transparent', border: 'none', borderBottom: '1px solid rgba(244,247,251,0.045)', textAlign: 'left', font: 'inherit', color: 'inherit', cursor: 'pointer' }}
                  onClick={() => setSelectedId(row.event_id)}
                >
                  <div className="fx-list-main">
                    <span className="fx-mono fx-truncate" style={{ fontSize: '0.66rem', color: 'var(--text-3)' }}>
                      {row.event_id}
                    </span>
                    <span className="fx-truncate" style={{ fontSize: '0.76rem' }}>{row.label}</span>
                    <div className="fx-row" style={{ gap: 6, marginTop: 3 }}>
                      <BandBadge band={row.risk_band} />
                      <span className="fx-mono" style={{ fontSize: '0.64rem', color: 'var(--text-3)' }}>
                        {row.probability !== null ? pct(row.probability, 1) : '—'}
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </Panel>

          <div className="fx-stack">
            {detail.loading && <Panel><LoadingState message="Loading event history…" /></Panel>}
            {detail.error && <Panel><ErrorState error={detail.error} onRetry={detail.reload} /></Panel>}

            {detail.data && event && (
              <>
                <Panel
                  title={`${event.sat1?.name}  ×  ${event.sat2?.name}`}
                  eyebrow="Event under analysis"
                  actions={
                    <>
                      <BandBadge band={event.risk_band} />
                      <Link to={`/events/${event.event_id}`} className="fx-btn" data-size="sm" data-variant="ghost">
                        Full record →
                      </Link>
                    </>
                  }
                >
                  <div className="fx-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16 }}>
                    <div className="fx-kv">
                      <span className="fx-label">Event ID</span>
                      <span className="fx-mono" style={{ fontSize: '0.78rem' }}>{event.event_id}</span>
                    </div>
                    <div className="fx-kv">
                      <span className="fx-label">Time of closest approach</span>
                      <span className="fx-mono" style={{ fontSize: '0.78rem' }}>{utc(event.tca)}</span>
                    </div>
                    <div className="fx-kv">
                      <span className="fx-label">48 h cutoff</span>
                      <span className="fx-mono" style={{ fontSize: '0.78rem', color: 'var(--amber)' }}>{utc(event.cutoff)}</span>
                    </div>
                    <div className="fx-kv">
                      <span className="fx-label">Regime / altitude</span>
                      <span className="fx-mono" style={{ fontSize: '0.78rem' }}>
                        {event.orbit_regime?.replaceAll('_', ' ')} · {num(event.altitude_km, 0)} km
                      </span>
                    </div>
                  </div>

                  <div className="fx-divider" />

                  <div className="fx-grid fx-grid-2" style={{ gap: 20 }}>
                    <div>
                      <div className="fx-sat-row">
                        <span className="fx-sat-name">{event.sat1?.name}</span>
                        <span className="fx-mono" style={{ fontSize: '0.66rem', color: 'var(--text-3)' }}>OBJECT A</span>
                        <span className="fx-sat-meta">
                          NORAD {event.sat1?.norad_id || '—'} · {event.sat1?.operator || 'UNKNOWN'} · {event.sat1?.object_type || '—'}
                        </span>
                      </div>
                      <div className="fx-sat-row">
                        <span className="fx-sat-name">{event.sat2?.name}</span>
                        <span className="fx-mono" style={{ fontSize: '0.66rem', color: 'var(--text-3)' }}>OBJECT B</span>
                        <span className="fx-sat-meta">
                          NORAD {event.sat2?.norad_id || '—'} · {event.sat2?.operator || 'UNKNOWN'} · {event.sat2?.object_type || '—'}
                        </span>
                      </div>
                    </div>
                    <div className="fx-stack" style={{ gap: 8 }}>
                      <div className="fx-between">
                        <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Latest miss (pre-cutoff)</span>
                        <span className="fx-mono">{metres(event.latest_miss_m)}</span>
                      </div>
                      <div className="fx-between">
                        <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Relative velocity</span>
                        <span className="fx-mono">{event.relative_velocity_km_s ? `${Number(event.relative_velocity_km_s).toFixed(2)} km/s` : '—'}</span>
                      </div>
                      <div className="fx-between">
                        <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Reported Pc</span>
                        <span className="fx-mono">{event.pc_latest !== null && event.pc_latest !== undefined ? sci(event.pc_latest) : 'not reported'}</span>
                      </div>
                      <div className="fx-between">
                        <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Messages</span>
                        <span className="fx-mono">{event.messages_used} used / {event.messages_total} total</span>
                      </div>
                      <div className="fx-between">
                        <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Decision</span>
                        <ActionBadge action={event.action} />
                      </div>
                    </div>
                  </div>
                </Panel>

                <Panel title="CDM message timeline" eyebrow="48-hour cutoff visualised" flush>
                  <EventTimeline
                    history={detail.data.history}
                    cutoffHours={detail.data.event.cutoff_hours}
                    cutoff={detail.data.event.cutoff}
                  />
                </Panel>

                <Panel title="Event-level feature summary" eyebrow={`${detail.data.features.length} features`}>
                  <div className="fx-grid fx-grid-2" style={{ gap: 24 }}>
                    <div>
                      {detail.data.features.slice(0, Math.ceil(detail.data.features.length / 2)).map((feature) => (
                        <FeatureRow
                          key={feature.name}
                          label={feature.label}
                          value={formatFeature(feature.name, feature.value)}
                          emphasis={['miss_latest_m', 'miss_trend_m_per_h', 'n_messages', 'sigma_t_latest_m'].includes(feature.name)}
                        />
                      ))}
                    </div>
                    <div>
                      {detail.data.features.slice(Math.ceil(detail.data.features.length / 2)).map((feature) => (
                        <FeatureRow
                          key={feature.name}
                          label={feature.label}
                          value={formatFeature(feature.name, feature.value)}
                          emphasis={['pc_latest_log10', 'miss_trend_ratio', 'miss_delta_m'].includes(feature.name)}
                        />
                      ))}
                    </div>
                  </div>
                  <p className="fx-dim" style={{ fontSize: '0.7rem', marginTop: 10 }}>
                    Derived exclusively from the {event.messages_used} messages above the cutoff line.
                  </p>
                </Panel>
              </>
            )}
          </div>

          <div className="fx-stack">
            {detail.data && (
              <>
                <PredictionSummary event={event} prediction={prediction} />
                <DecisionCard decision={detail.data.decision} />
                <ExplanationCard explanation={detail.data.explanation} />
              </>
            )}
            {!detail.data && !detail.loading && !detail.error && (
              <Panel><EmptyState title="Select a conjunction" description="Choose an event from the catalogue to run the analysis." /></Panel>
            )}
          </div>
        </div>
      )}
    </Shell>
  );
}
