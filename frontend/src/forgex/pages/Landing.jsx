import { Link } from 'react-router-dom';
import OrbitalTwin from '../components/OrbitalTwin';
import { useFetch } from '../hooks';
import { getLive, getOverview } from '../api';
import { num, pct } from '../format';
import { Badge } from '../components/primitives';

function observationTime(iso) {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return `${String(date.getUTCHours()).padStart(2, '0')}:${String(date.getUTCMinutes()).padStart(2, '0')}Z`;
}

export default function Landing() {
  const { data } = useFetch(() => getOverview(), []);
  const { data: live, error: liveError } = useFetch(() => getLive(), []);

  const counts = data?.counts;
  const model = data?.model;
  const dataset = data?.dataset;
  const liveCount = live?.count ?? 0;

  return (
    <div className="fx fx-landing">
      <div className="fx-landing-canvas">
        <OrbitalTwin
          arcs={data?.scene?.arcs || []}
          height="100%"
          chrome={false}
          showToggles={false}
          autoRotate
          caption=""
        />
      </div>
      <div className="fx-landing-grade" />

      <div className="fx-landing-inner">
        <header className="fx-landing-head">
          <div className="fx-brand">
            <span className="fx-brand-mark" />
            <span className="fx-brand-name">FORGE<span>-X</span></span>
          </div>
          <span className="fx-eyebrow" style={{ marginLeft: 6 }}>ORBITAL RISK INTELLIGENCE</span>
          <div className="fx-nav-right">
            <span
              className="fx-live-chip"
              data-state={liveCount ? 'live' : liveError ? 'offline' : 'loading'}
              title={live?.source || undefined}
            >
              {liveCount ? <span className="fx-pulse" /> : <span className="fx-dot" data-tone={liveError ? 'amber' : 'muted'} />}
              {liveCount
                ? `LIVE TLE · ${num(liveCount)} OBJECTS · ${observationTime(live?.time) || 'now'}`
                : liveError
                  ? 'LIVE FEED OFFLINE'
                  : 'ACQUIRING LIVE FEED'}
            </span>
            <span className="fx-status">
              <span className="fx-dot" data-tone={model?.status === 'TRAINED' ? 'green' : 'amber'} />
              {model?.status === 'TRAINED' ? 'ENGINE ONLINE' : 'ENGINE OFFLINE'}
            </span>
            <Badge tone="amber">SW-5</Badge>
          </div>
        </header>

        <div className="fx-landing-body">
          <div className="fx-landing-content">
            <span className="fx-eyebrow">SATELLITE COLLISION RISK · MANOEUVRE DECISION</span>

            <h1 className="fx-landing-title">
              Predict early.<br />
              Decide smart.<br />
              <span>Prevent collisions.</span>
            </h1>

            <p className="fx-landing-lede">
              FORGE-X reads historical Conjunction Data Message histories, predicts the final
              collision risk of every event from what was knowable 48 hours before closest
              approach, and recommends a manoeuvre, a stand-down, or a human review.
            </p>

            <div className="fx-landing-cta">
              <Link to="/command" className="fx-btn" data-variant="primary" data-size="lg">
                Enter command center
              </Link>
              <Link to="/model" className="fx-btn" data-size="lg">
                Model evaluation →
              </Link>
            </div>

            <div className="fx-landing-meta">
              <div className="fx-landing-meta-item">
                <span className="fx-label">Conjunctions tracked</span>
                <span className="fx-landing-meta-value">{counts ? num(counts.events) : '—'}</span>
              </div>
              <div className="fx-landing-meta-item">
                <span className="fx-label">CDM messages</span>
                <span className="fx-landing-meta-value">{dataset ? num(dataset.message_count) : '—'}</span>
              </div>
              <div className="fx-landing-meta-item">
                <span className="fx-label">Test PR-AUC</span>
                <span className="fx-landing-meta-value">
                  {model?.test_pr_auc !== null && model?.test_pr_auc !== undefined
                    ? Number(model.test_pr_auc).toFixed(3)
                    : '—'}
                </span>
              </div>
              <div className="fx-landing-meta-item">
                <span className="fx-label">High-risk flagged</span>
                <span className="fx-landing-meta-value">
                  {counts ? num(counts.flagged_manoeuvre) : '—'}
                  {counts && counts.events ? (
                    <span className="fx-dim" style={{ fontSize: '0.7rem', marginLeft: 6 }}>{pct(counts.flagged_manoeuvre / counts.events)}</span>
                  ) : null}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="fx-landing-foot">
          <div>
            <span className="fx-label">01 · Temporal integrity</span>
            <p>
              Every feature is derived from messages created at or before TCA − 48 h. Later CDMs
              are excluded from the model and shown separately, so no future information leaks in.
            </p>
          </div>
          <div>
            <span className="fx-label">02 · Calibrated prediction</span>
            <p>
              Gradient-boosted trees with isotonic calibration, evaluated on a chronological
              hold-out split. Baseline, precision, recall, F1, PR-AUC and calibration are reported as measured.
            </p>
          </div>
          <div>
            <span className="fx-label">03 · Decision support</span>
            <p>
              A separate decision engine converts probability and evidence quality into
              MANOEUVRE, NO MANOEUVRE or HUMAN REVIEW. Recommendations always require human approval.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
