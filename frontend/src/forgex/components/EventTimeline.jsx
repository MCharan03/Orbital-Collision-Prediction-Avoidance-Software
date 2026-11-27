import { Fragment } from 'react';
import { Badge } from './primitives';
import { num, sci } from '../format';

/**
 * CDM message timeline with an explicit 48-hour cutoff boundary.
 * Messages above the boundary were used by the model; messages below it were not.
 */
export default function EventTimeline({ history = [], cutoffHours = 48, cutoff }) {
  const used = history.filter((m) => m.used_at_cutoff);
  const excluded = history.filter((m) => !m.used_at_cutoff);

  if (!history.length) {
    return <p className="fx-muted" style={{ padding: 14, fontSize: '0.78rem' }}>No CDM messages for this event.</p>;
  }

  return (
    <div className="fx-timeline">
      <div className="fx-tl-row" style={{ background: 'rgba(5,7,11,0.35)', borderBottom: '1px solid var(--line)' }}>
        <span className="fx-label">T − TCA</span>
        <span className="fx-label">Message</span>
        <span className="fx-label" style={{ textAlign: 'right' }}>Miss</span>
        <span className="fx-label" style={{ textAlign: 'right' }}>Pc</span>
        <span className="fx-label" style={{ textAlign: 'right' }}>Used</span>
      </div>

      <div style={{ maxHeight: 380, overflowY: 'auto' }} className="fx-scroll">
        {used.map((message) => (
          <div className="fx-tl-row" data-used="true" key={message.message_id}>
            <span className="fx-mono" style={{ color: 'var(--text-2)' }}>
              {message.hours_before_tca !== null ? `${message.hours_before_tca.toFixed(1)}h` : '—'}
            </span>
            <span className="fx-mono fx-truncate" style={{ color: 'var(--text-3)', fontSize: '0.68rem' }}>
              {message.message_id}
            </span>
            <span className="fx-mono" style={{ textAlign: 'right' }}>{num(message.miss_distance_m, 0)} m</span>
            <span className="fx-mono" style={{ textAlign: 'right', color: 'var(--text-2)' }}>
              {message.collision_probability === null || message.collision_probability === undefined
                ? '—'
                : sci(message.collision_probability)}
            </span>
            <span style={{ textAlign: 'right' }}>
              <span className="fx-badge" data-tone="cyan">IN</span>
            </span>
          </div>
        ))}

        <div className="fx-tl-cutoff">
          <span style={{ fontSize: 10 }}>▼</span>
          PREDICTION CUTOFF · TCA − {cutoffHours}H
          <span style={{ marginLeft: 'auto', letterSpacing: 0.04, textTransform: 'none' }}>
            {cutoff ? `${cutoff.replace('T', ' ').slice(0, 16)}Z` : ''}
          </span>
          <Badge tone="amber">{used.length} used</Badge>
        </div>

        {excluded.map((message) => (
          <div className="fx-tl-row" data-excluded="true" key={message.message_id}>
            <span className="fx-mono">{message.hours_before_tca !== null ? `${message.hours_before_tca.toFixed(1)}h` : '—'}</span>
            <span className="fx-mono fx-truncate" style={{ fontSize: '0.68rem' }}>{message.message_id}</span>
            <span className="fx-mono" style={{ textAlign: 'right' }}>{num(message.miss_distance_m, 0)} m</span>
            <span className="fx-mono" style={{ textAlign: 'right' }}>
              {message.collision_probability === null || message.collision_probability === undefined
                ? '—'
                : sci(message.collision_probability)}
            </span>
            <span style={{ textAlign: 'right' }}>
              <span className="fx-badge" data-tone="muted">EXCL</span>
            </span>
          </div>
        ))}
      </div>

      <div style={{ padding: '9px 14px', borderTop: '1px solid var(--line)', display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        <span className="fx-label">{excluded.length} messages after cutoff excluded from the feature vector</span>
        <span className="fx-label" style={{ marginLeft: 'auto' }}>Temporal leakage: none</span>
      </div>
    </div>
  );
}
