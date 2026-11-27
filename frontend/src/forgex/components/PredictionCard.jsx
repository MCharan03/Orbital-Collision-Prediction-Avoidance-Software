import { ActionBadge, Badge, BandBadge, ContributionBars, Gauge, Meter, Panel } from './primitives';
import { pct, sci } from '../format';

export function PredictionSummary({ event, prediction }) {
  const probability = prediction?.probability ?? null;
  const hasModel = prediction?.model_status === 'TRAINED' && probability !== null;

  return (
    <Panel
      title="Final risk prediction"
      eyebrow="Model output"
      accent="cyan"
      actions={<Badge tone={hasModel ? 'cyan' : 'amber'}>{hasModel ? 'CALIBRATED' : 'NOT TRAINED'}</Badge>}
    >
      {hasModel ? (
        <div className="fx-stack" style={{ gap: 16 }}>
          <div className="fx-row" style={{ justifyContent: 'center', paddingTop: 4 }}>
            <Gauge
              value={probability}
              size={150}
              label="P(final collision risk)"
              sublabel={event?.risk_band}
            />
          </div>

          <div className="fx-stack" style={{ gap: 8 }}>
            <div className="fx-between">
              <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Confidence</span>
              <span className="fx-mono" style={{ fontSize: '0.8rem' }}>{pct(prediction.confidence, 0)}</span>
            </div>
            <Meter value={prediction.confidence} tone={prediction.confidence >= 0.65 ? 'cyan' : 'amber'} />
            <div className="fx-between">
              <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Predicted class</span>
              <Badge tone={prediction.probability >= 0.5 ? 'red' : 'green'}>{prediction.probability >= 0.5 ? 'DANGEROUS' : 'BENIGN'}</Badge>
            </div>
            <div className="fx-between">
              <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Risk band</span>
              <BandBadge band={event?.risk_band} />
            </div>
            <div className="fx-between">
              <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Model version</span>
              <span className="fx-mono" style={{ fontSize: '0.66rem', color: 'var(--text-3)' }}>
                {prediction.model_version || '—'}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="fx-state" style={{ padding: '28px 8px' }}>
          <Badge tone="amber" dot>MODEL NOT TRAINED</Badge>
          <p>No calibrated model artifact is loaded, so no probability is shown.</p>
          <p className="fx-dim" style={{ fontSize: '0.72rem' }}>
            Run <span className="fx-mono">python -m scripts.train_forgex</span> from the backend directory,
            or POST /api/forgex/model/retrain.
          </p>
        </div>
      )}
    </Panel>
  );
}

export function DecisionCard({ decision }) {
  if (!decision) return null;
  return (
    <Panel title="Manoeuvre decision" eyebrow="Policy engine" accent="violet">
      <div className="fx-stack" style={{ gap: 12 }}>
        <div className="fx-between">
          <ActionBadge action={decision.action} />
          <span className="fx-mono" style={{ fontSize: '0.62rem', color: 'var(--text-3)' }}>{decision.reason_code}</span>
        </div>

        <p style={{ fontSize: '0.8rem', color: 'var(--text-2)', lineHeight: 1.6 }}>{decision.rationale}</p>

        <div className="fx-divider" style={{ margin: '2px 0' }} />

        <ul style={{ margin: 0, paddingLeft: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 7 }}>
          {decision.reasons.map((reason, index) => (
            <li key={index} style={{ display: 'flex', gap: 8, fontSize: '0.75rem', color: 'var(--text-2)', lineHeight: 1.5 }}>
              <span className="fx-mono" style={{ color: 'var(--violet)', fontSize: '0.64rem', paddingTop: 2 }}>
                {String(index + 1).padStart(2, '0')}
              </span>
              <span>{reason}</span>
            </li>
          ))}
        </ul>

        {decision.thresholds && (
          <>
            <div className="fx-divider" style={{ margin: '2px 0' }} />
            <div className="fx-between">
              <span className="fx-label">Policy thresholds</span>
              <span className="fx-mono" style={{ fontSize: '0.62rem', color: 'var(--text-3)' }}>
                ≥ {pct(decision.thresholds.manoeuvre_probability)} / ≤ {pct(decision.thresholds.no_manoeuvre_probability)} / conf ≥ {pct(decision.thresholds.min_confidence)}
              </span>
            </div>
          </>
        )}
      </div>
    </Panel>
  );
}

export function ExplanationCard({ explanation }) {
  return (
    <Panel
      title="Why this prediction"
      eyebrow="Feature attribution"
      actions={<Badge tone="violet">ABLATION</Badge>}
    >
      {explanation?.available ? (
        <div className="fx-stack" style={{ gap: 12 }}>
          <p className="fx-muted" style={{ fontSize: '0.73rem', lineHeight: 1.55 }}>
            Each bar is the change in predicted probability when that feature group is replaced
            by values drawn from the training distribution. Computed by querying the live model —
            not generated text.
          </p>
          <ContributionBars contributions={explanation.top_contributions} />
        </div>
      ) : (
        <p className="fx-muted" style={{ fontSize: '0.78rem' }}>
          {explanation?.reason || 'No attribution available without a trained model.'}
        </p>
      )}
    </Panel>
  );
}

export function OutcomeCard({ outcome }) {
  if (!outcome) return null;
  return (
    <Panel title="Actual outcome" eyebrow="Post-event truth">
      <div className="fx-stack" style={{ gap: 8 }}>
        <div className="fx-between">
          <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Final miss distance</span>
          <span className="fx-mono" style={{ fontSize: '0.82rem' }}>{Number(outcome.final_miss_distance_m).toLocaleString('en-US', { maximumFractionDigits: 0 })} m</span>
        </div>
        <div className="fx-between">
          <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Final Pc</span>
          <span className="fx-mono" style={{ fontSize: '0.82rem' }}>{outcome.final_pc !== null ? sci(outcome.final_pc) : '—'}</span>
        </div>
        <div className="fx-between">
          <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Outcome label</span>
          <Badge tone={outcome.dangerous ? 'red' : 'green'} dot>{outcome.dangerous ? 'DANGEROUS' : 'BENIGN'}</Badge>
        </div>
        <div className="fx-between">
          <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Label threshold</span>
          <span className="fx-mono" style={{ fontSize: '0.72rem', color: 'var(--text-3)' }}>&lt; {outcome.threshold_m} m</span>
        </div>
        {outcome.manoeuvred_after_cutoff && (
          <div style={{ marginTop: 4 }}>
            <Badge tone="amber" dot>OPERATOR MANOEUVRE AFTER CUTOFF</Badge>
            <p className="fx-dim" style={{ fontSize: '0.7rem', marginTop: 6, lineHeight: 1.5 }}>
              This event was resolved by a burn the model could not see. A high predicted risk here is
              a defensible false alarm, not a modelling error.
            </p>
          </div>
        )}
      </div>
    </Panel>
  );
}
