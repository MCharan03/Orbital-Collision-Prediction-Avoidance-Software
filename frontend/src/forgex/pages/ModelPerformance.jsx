import { useMemo, useState } from 'react';
import Shell from '../components/Shell';
import { CalibrationChart, PrCurveChart, ChartFrame } from '../components/charts';
import {
  Badge,
  ErrorState,
  LoadingState,
  PageHead,
  Panel,
  Stat,
} from '../components/primitives';
import { useFetch } from '../hooks';
import { getPerformance, retrainModel } from '../api';
import { num, pct, prCurve, sci } from '../format';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

function MetricValue({ value, digits = 3 }) {
  if (value === null || value === undefined) return <span className="fx-dim">—</span>;
  return <span>{Number(value).toFixed(digits)}</span>;
}

export default function ModelPerformance() {
  const { data, loading, error, reload } = useFetch(() => getPerformance(), []);
  const [busy, setBusy] = useState(false);
  const [retrainMessage, setRetrainMessage] = useState(null);

  const curve = useMemo(() => {
    if (!data?.score_distribution) return [];
    return prCurve(data.score_distribution.dangerous, data.score_distribution.benign);
  }, [data]);

  async function handleRetrain() {
    setBusy(true);
    setRetrainMessage(null);
    try {
      const result = await retrainModel();
      setRetrainMessage(`Retrained · ${result.metrics?.version || 'new artifact'}`);
      reload();
    } catch (err) {
      setRetrainMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) {
    return (
      <Shell>
        <LoadingState message="Loading evaluation artifacts…" />
      </Shell>
    );
  }

  if (error) {
    return (
      <Shell>
        <ErrorState error={error} onRetry={reload} />
      </Shell>
    );
  }

  if (data.status === 'NOT_TRAINED') {
    return (
      <Shell>
        <PageHead eyebrow="Evaluation" title="Model Performance" />
        <Panel title="No model artifact" eyebrow="NOT TRAINED">
          <div className="fx-state">
            <Badge tone="amber" dot>NOT TRAINED</Badge>
            <h3>No evaluation results to show</h3>
            <p>{data.message}</p>
            <p className="fx-dim" style={{ fontSize: '0.74rem' }}>
              Train from the backend: <span className="fx-mono">python -m scripts.train_forgex</span>
            </p>
          </div>
        </Panel>
      </Shell>
    );
  }

  const test = data.test;
  const cm = test.confusion_matrix;
  const dataset = data.dataset;
  const decision = data.decision_metrics;
  const importance = (data.feature_importance || []).slice(0, 12);

  return (
    <Shell model={{ status: data.status }}>
      <PageHead
        eyebrow="Held-out chronological test set"
        title="Model Performance"
        description="Every figure below is computed from predictions on events the model never saw. The split is chronological by TCA, so the test set is strictly later in time than the training set."
        actions={
          <>
            <button type="button" className="fx-btn" data-size="sm" onClick={handleRetrain} disabled={busy}>
              {busy ? 'Training…' : 'Retrain model'}
            </button>
            <Badge tone="green" dot>TRAINED</Badge>
          </>
        }
      />

      {retrainMessage && (
        <div style={{ marginBottom: 14 }}>
          <Badge tone="cyan">{retrainMessage}</Badge>
        </div>
      )}

      <div className="fx-stat-grid" style={{ marginBottom: 14 }}>
        <Stat label="Precision" value={<MetricValue value={test.precision} />} note="Of flagged events, how many were dangerous" />
        <Stat label="Recall" value={<MetricValue value={test.recall} />} tone="cyan" note="Of dangerous events, how many were flagged" />
        <Stat label="F1" value={<MetricValue value={test.f1} />} note={`Operating threshold ${test.threshold}`} />
        <Stat label="PR-AUC" value={<MetricValue value={test.pr_auc} />} note={`Brier ${test.brier.toFixed(4)} · ROC-AUC ${test.roc_auc !== null ? test.roc_auc.toFixed(3) : '—'}`} />
      </div>

      <div className="fx-grid fx-grid-2" style={{ marginBottom: 14 }}>
        <Panel title="Confusion matrix" eyebrow={`${dataset.test} test events`}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 1, background: 'var(--line)', border: '1px solid var(--line)' }}>
            {[
              { key: 'tp', label: 'True positive', value: cm.tp, tone: 'linear-gradient(150deg, rgba(79,220,159,0.20), rgba(79,220,159,0.07))', colour: '#8DF0C4', note: 'dangerous → manoeuvre' },
              { key: 'fp', label: 'False positive', value: cm.fp, tone: 'linear-gradient(150deg, rgba(255,194,102,0.20), rgba(255,194,102,0.06))', colour: '#FFD89A', note: 'benign → manoeuvre' },
              { key: 'fn', label: 'False negative', value: cm.fn, tone: 'linear-gradient(150deg, rgba(255,97,114,0.22), rgba(255,97,114,0.07))', colour: '#FFAAB4', note: 'dangerous → stand down' },
              { key: 'tn', label: 'True negative', value: cm.tn, tone: 'linear-gradient(150deg, rgba(255,255,255,0.09), rgba(255,255,255,0.03))', colour: 'var(--text-2)', note: 'benign → stand down' },
            ].map((cell) => (
              <div key={cell.key} style={{ background: cell.tone, padding: 18, display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span className="fx-label">{cell.label}</span>
                <span className="fx-mono" style={{ fontSize: '1.7rem', color: cell.colour }}>{cell.value}</span>
                <span className="fx-dim" style={{ fontSize: '0.68rem' }}>{cell.note}</span>
              </div>
            ))}
          </div>
          <div className="fx-divider" />
          <div className="fx-between">
            <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Support (dangerous / benign)</span>
            <span className="fx-mono" style={{ fontSize: '0.78rem' }}>{test.support.positives} / {test.support.negatives}</span>
          </div>
          <div className="fx-between" style={{ marginTop: 6 }}>
            <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Accuracy</span>
            <span className="fx-mono" style={{ fontSize: '0.78rem' }}>{pct(test.accuracy, 1)}</span>
          </div>
        </Panel>

        <div className="fx-stack">
          <Panel title="Precision–recall curve" eyebrow="From held-out scores" flush>
            <div style={{ padding: '10px 12px 0' }}>
              <PrCurveChart points={curve} height={186} />
            </div>
            <div style={{ padding: '0 14px 12px' }}>
              <span className="fx-label">Average precision {test.pr_auc !== null ? test.pr_auc.toFixed(3) : '—'} · base rate {pct(test.support.positives / Math.max(1, test.support.positives + test.support.negatives), 1)}</span>
            </div>
          </Panel>
          <Panel title="Calibration" eyebrow="Predicted vs observed" flush>
            <div style={{ padding: '10px 12px 0' }}>
              <CalibrationChart bins={data.calibration} height={186} />
            </div>
            <div style={{ padding: '0 14px 12px' }}>
              <span className="fx-label">{dataset.calibration}</span>
            </div>
          </Panel>
        </div>
      </div>

      <div className="fx-split" style={{ marginBottom: 14 }}>
        <Panel title="Baseline comparison" eyebrow="Same test set" flush>
          <div className="fx-table-wrap">
          <table className="fx-table">
            <thead>
              <tr>
                <th>Model</th>
                <th className="num">Precision</th>
                <th className="num">Recall</th>
                <th className="num">F1</th>
                <th className="num">PR-AUC</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <div style={{ fontSize: '0.78rem' }}>FORGE-X gradient boosting</div>
                  <div className="fx-dim" style={{ fontSize: '0.66rem' }}>{data.model_type}</div>
                </td>
                <td className="num">{test.precision.toFixed(3)}</td>
                <td className="num">{test.recall.toFixed(3)}</td>
                <td className="num" style={{ color: 'var(--cyan)' }}>{test.f1.toFixed(3)}</td>
                <td className="num">{test.pr_auc !== null ? test.pr_auc.toFixed(3) : '—'}</td>
              </tr>
              <tr>
                <td>
                  <div style={{ fontSize: '0.78rem' }}>Operational rule baseline</div>
                  <div className="fx-dim" style={{ fontSize: '0.66rem' }}>
                    latest miss ≤ {num(data.baseline_rule.threshold_m, 0)} m (tuned on train)
                  </div>
                </td>
                <td className="num">{data.baseline_rule.precision.toFixed(3)}</td>
                <td className="num">{data.baseline_rule.recall.toFixed(3)}</td>
                <td className="num">{data.baseline_rule.f1.toFixed(3)}</td>
                <td className="num">{data.baseline_rule.pr_auc !== null ? data.baseline_rule.pr_auc.toFixed(3) : '—'}</td>
              </tr>
              <tr>
                <td>
                  <div style={{ fontSize: '0.78rem' }}>Logistic regression</div>
                  <div className="fx-dim" style={{ fontSize: '0.66rem' }}>miss distance + approach rate</div>
                </td>
                <td className="num">{data.baseline_logistic.precision.toFixed(3)}</td>
                <td className="num">{data.baseline_logistic.recall.toFixed(3)}</td>
                <td className="num">{data.baseline_logistic.f1.toFixed(3)}</td>
                <td className="num">{data.baseline_logistic.pr_auc !== null ? data.baseline_logistic.pr_auc.toFixed(3) : '—'}</td>
              </tr>
            </tbody>
          </table>
          </div>
          <div style={{ padding: '10px 14px', borderTop: '1px solid var(--line)' }}>
            <span className="fx-label">
              Train {dataset.train} · validation {dataset.validation} · test {dataset.test} · positives {dataset.positives_train}/{dataset.positives_validation}/{dataset.positives_test}
            </span>
          </div>
        </Panel>

        <Panel title="Decision engine on test set" eyebrow="Policy, not model">
          {decision?.available ? (
            <div className="fx-stack" style={{ gap: 8 }}>
              <div className="fx-metric-row">
                <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Missed dangerous events</span>
                <span className="fx-metric-value" style={{ color: decision.missed_dangerous_events ? 'var(--red)' : 'var(--green)' }}>
                  {decision.missed_dangerous_events}
                </span>
              </div>
              <div className="fx-metric-row">
                <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Unnecessary manoeuvres</span>
                <span className="fx-metric-value" style={{ color: decision.unnecessary_manoeuvres ? 'var(--amber)' : 'var(--green)' }}>
                  {decision.unnecessary_manoeuvres}
                </span>
              </div>
              <div className="fx-metric-row">
                <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Correct manoeuvres</span>
                <span className="fx-metric-value">{decision.correct_manoeuvres}</span>
              </div>
              <div className="fx-metric-row">
                <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Correct stand-downs</span>
                <span className="fx-metric-value">{decision.correct_standdown}</span>
              </div>
              <div className="fx-metric-row">
                <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Routed to human review</span>
                <span className="fx-metric-value">{decision.human_review}</span>
              </div>
              <div className="fx-divider" />
              <div className="fx-between">
                <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Mean probability (dangerous)</span>
                <span className="fx-mono" style={{ fontSize: '0.78rem' }}>{decision.mean_probability_dangerous !== null ? pct(decision.mean_probability_dangerous, 1) : '—'}</span>
              </div>
              <div className="fx-between" style={{ marginTop: 6 }}>
                <span className="fx-muted" style={{ fontSize: '0.78rem' }}>Mean probability (benign)</span>
                <span className="fx-mono" style={{ fontSize: '0.78rem' }}>{decision.mean_probability_benign !== null ? pct(decision.mean_probability_benign, 1) : '—'}</span>
              </div>
              <p className="fx-dim" style={{ fontSize: '0.7rem', marginTop: 6, lineHeight: 1.55 }}>
                Thresholds: manoeuvre ≥ {pct(data.thresholds?.manoeuvre_probability)} · stand down ≤ {pct(data.thresholds?.no_manoeuvre_probability)} · minimum confidence {pct(data.thresholds?.min_confidence)}.
                Large covariance or fewer than three CDMs force human review.
              </p>
            </div>
          ) : (
            <p className="fx-muted" style={{ fontSize: '0.78rem' }}>Decision metrics unavailable.</p>
          )}
        </Panel>
      </div>

      <div className="fx-grid fx-grid-2">
        <Panel title="Feature importance" eyebrow="Ablation on test fold" flush>
          <div style={{ padding: '8px 12px 12px' }}>
            <ChartFrame height={300}>
              <BarChart data={importance} layout="vertical" margin={{ top: 6, right: 18, bottom: 6, left: 8 }}>
                <CartesianGrid stroke="rgba(244,247,251,0.05)" horizontal={false} />
                <XAxis type="number" tick={{ fill: '#5D6B82', fontSize: 9, fontFamily: 'JetBrains Mono, monospace' }} stroke="rgba(244,247,251,0.2)" />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={168}
                  tick={{ fill: '#91A0B7', fontSize: 9 }}
                  stroke="rgba(244,247,251,0.2)"
                />
                <Tooltip
                  contentStyle={{ background: '#0B1322', border: '1px solid rgba(244,247,251,0.16)', borderRadius: 3, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                  formatter={(value) => [Number(value).toFixed(4), 'Δ probability']}
                />
                <Bar dataKey="importance" fill="#4DD9FF" radius={[0, 2, 2, 0]} barSize={9} isAnimationActive={false} />
              </BarChart>
            </ChartFrame>
          </div>
        </Panel>

        <Panel title="Evaluation integrity" eyebrow="Method">
          <div className="fx-stack" style={{ gap: 12 }}>
            <div>
              <span className="fx-label">Split policy</span>
              <p className="fx-muted" style={{ fontSize: '0.78rem', marginTop: 4, lineHeight: 1.6 }}>{dataset.split_policy}</p>
            </div>
            <div>
              <span className="fx-label">Feature window</span>
              <p className="fx-muted" style={{ fontSize: '0.78rem', marginTop: 4, lineHeight: 1.6 }}>
                Every feature is computed from CDM messages with creation_time ≤ TCA − 48 h.
                Post-cutoff messages are excluded before feature extraction, so no future observation can leak in.
              </p>
            </div>
            <div>
              <span className="fx-label">Class imbalance</span>
              <p className="fx-muted" style={{ fontSize: '0.78rem', marginTop: 4, lineHeight: 1.6 }}>
                Corrected with class weights during training only. The test distribution is left untouched.
              </p>
            </div>
            <div>
              <span className="fx-label">Calibration & artifact</span>
              <p className="fx-muted" style={{ fontSize: '0.78rem', marginTop: 4, lineHeight: 1.6 }}>
                {dataset.calibration}. Version <span className="fx-mono">{data.version}</span>, trained {data.trained_at?.slice(0, 16).replace('T', ' ')}Z.
                Brier score {sci(test.brier)}.
              </p>
            </div>
            <div className="fx-divider" />
            <Badge tone="amber">CORPUS: {data.dataset_info?.synthetic ? 'SYNTHETIC DEMONSTRATION DATA' : 'MEASURED'}</Badge>
            <p className="fx-dim" style={{ fontSize: '0.7rem', lineHeight: 1.55 }}>
              {data.dataset_info?.label_definition}. Metrics describe performance on this corpus only and are
              not a claim of operational accuracy on real conjunctions.
            </p>
          </div>
        </Panel>
      </div>
    </Shell>
  );
}
