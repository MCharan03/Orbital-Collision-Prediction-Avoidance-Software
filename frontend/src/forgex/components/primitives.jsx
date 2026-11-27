import { motion } from 'framer-motion';
import { toneFor } from '../format';

export function Panel({ title, eyebrow, actions, children, flush = false, accent, className = '', bodyStyle, style }) {
  return (
    <section className={`fx-panel ${className}`} data-accent={accent} style={style}>
      {(title || actions) && (
        <header className="fx-panel-head">
          <div className="fx-panel-title">
            {eyebrow && <span className="fx-label">{eyebrow}</span>}
            {title && <h3 style={{ fontSize: '0.9rem', fontWeight: 500 }}>{title}</h3>}
          </div>
          {actions && <div className="fx-row">{actions}</div>}
        </header>
      )}
      <div className="fx-panel-body" data-flush={flush || undefined} style={bodyStyle}>
        {children}
      </div>
    </section>
  );
}

export function Stat({ label, value, unit, note, tone }) {
  return (
    <div className="fx-stat">
      <span className="fx-label">{label}</span>
      <span className="fx-stat-value" style={tone ? { color: `var(--${tone})` } : undefined}>
        {value}
        {unit && <small>{unit}</small>}
      </span>
      {note && <span className="fx-stat-note">{note}</span>}
    </div>
  );
}

export function Badge({ children, tone = 'muted', dot = false }) {
  return (
    <span className="fx-badge" data-tone={tone}>
      {dot && <span className="fx-dot" data-tone={tone} />}
      {children}
    </span>
  );
}

export function BandBadge({ band }) {
  return <Badge tone={toneFor(band)} dot>{band}</Badge>;
}

export function ActionBadge({ action }) {
  return <Badge tone={toneFor(action)} dot>{action}</Badge>;
}

export function Gauge({ value, size = 132, label = 'PROBABILITY', sublabel, tone }) {
  const probability = value === null || value === undefined ? 0 : Math.max(0, Math.min(1, Number(value)));
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const resolvedTone = tone || (probability >= 0.7 ? 'red' : probability >= 0.4 ? 'amber' : probability >= 0.2 ? 'cyan' : 'green');

  return (
    <div className="fx-gauge">
      <svg width={size} height={size} viewBox="0 0 132 132" role="img" aria-label={`${label} ${(probability * 100).toFixed(1)} percent`}>
        <circle cx="66" cy="66" r={radius} fill="none" stroke="rgba(244,247,251,0.08)" strokeWidth="5" />
        <circle
          cx="66"
          cy="66"
          r={radius}
          fill="none"
          stroke={`var(--${resolvedTone})`}
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - probability)}
          transform="rotate(-90 66 66)"
          style={{ transition: 'stroke-dashoffset 700ms cubic-bezier(0.22, 1, 0.36, 1)' }}
        />
        <text x="66" y="62" textAnchor="middle" fill="var(--text)" fontFamily="JetBrains Mono, monospace" fontSize="24" letterSpacing="-1">
          {value === null || value === undefined ? '—' : (probability * 100).toFixed(probability >= 0.995 ? 1 : 0)}
        </text>
        <text x="66" y="80" textAnchor="middle" fill="var(--text-3)" fontFamily="JetBrains Mono, monospace" fontSize="8" letterSpacing="1.6">
          PERCENT
        </text>
      </svg>
      <span className="fx-gauge-label">{label}</span>
      {sublabel && <span className="fx-gauge-label" style={{ color: `var(--${resolvedTone})` }}>{sublabel}</span>}
    </div>
  );
}

export function Meter({ value, tone = 'cyan', height = 3 }) {
  const pctValue = Math.max(0, Math.min(1, Number(value) || 0));
  return (
    <div className="fx-bar" style={{ height }}>
      <div className="fx-bar-fill" data-tone={tone} style={{ width: `${pctValue * 100}%` }} />
    </div>
  );
}

export function LoadingState({ message = 'Acquiring telemetry…' }) {
  return (
    <div className="fx-state">
      <div className="fx-spinner" />
      <span className="fx-label">{message}</span>
    </div>
  );
}

export function ErrorState({ error, onRetry, hint }) {
  return (
    <div className="fx-state">
      <Badge tone="red" dot>LINK DOWN</Badge>
      <h3>Backend unreachable</h3>
      <p>{error?.message || 'The API did not respond.'}</p>
      {hint && <p style={{ fontSize: '0.74rem' }}>{hint}</p>}
      {onRetry && (
        <button type="button" className="fx-btn" onClick={onRetry} style={{ marginTop: 6 }}>
          Retry connection
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title = 'Nothing to display', description, action }) {
  return (
    <div className="fx-state">
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}

export function FeatureRow({ label, value, emphasis }) {
  return (
    <div className="fx-feature" data-emphasis={emphasis || undefined}>
      <span className="fx-muted">{label}</span>
      <span className="fx-feature-value">{value}</span>
    </div>
  );
}

export function ContributionBars({ contributions }) {
  if (!contributions?.length) {
    return <p className="fx-muted" style={{ fontSize: '0.76rem' }}>No attribution available.</p>;
  }
  const max = Math.max(...contributions.map((c) => Math.abs(c.contribution)), 0.001);
  return (
    <div className="fx-stack" style={{ gap: 0 }}>
      {contributions.map((item) => {
        const share = Math.abs(item.contribution) / max;
        const positive = item.contribution >= 0;
        const width = `${(share * 50).toFixed(1)}%`;
        return (
          <div className="fx-contrib" key={item.feature}>
            <div>
              <div className="fx-between" style={{ marginBottom: 4 }}>
                <span className="fx-truncate" title={item.label}>{item.label}</span>
                <span className="fx-mono fx-dim" style={{ fontSize: '0.64rem' }}>
                  {positive ? '↑ risk' : '↓ risk'}
                </span>
              </div>
              <div className="fx-contrib-track">
                <div className="fx-contrib-axis" />
                <div
                  className="fx-contrib-fill"
                  style={{
                    width,
                    left: positive ? '50%' : undefined,
                    right: positive ? undefined : '50%',
                    background: positive ? 'var(--red)' : 'var(--green)',
                    opacity: 0.75,
                  }}
                />
              </div>
            </div>
            <span className="fx-mono" style={{ fontSize: '0.7rem', textAlign: 'right', color: positive ? 'var(--red)' : 'var(--green)' }}>
              {positive ? '+' : '−'}{Math.abs(item.contribution).toFixed(3)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function FadeIn({ children, delay = 0, className }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

export function PageHead({ eyebrow, title, description, actions }) {
  return (
    <div className="fx-page-head">
      <div className="fx-page-title">
        {eyebrow && <span className="fx-eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
        {description && <p className="fx-muted" style={{ fontSize: '0.84rem', maxWidth: 720 }}>{description}</p>}
      </div>
      {actions && <div className="fx-page-actions">{actions}</div>}
    </div>
  );
}
