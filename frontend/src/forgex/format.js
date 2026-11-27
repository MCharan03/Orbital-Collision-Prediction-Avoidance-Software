/** Small formatting helpers shared across FORGE-X pages. */

export const TONES = {
  CRITICAL: 'red',
  ELEVATED: 'amber',
  WATCH: 'cyan',
  NOMINAL: 'green',
  UNKNOWN: 'muted',
  MANOEUVRE: 'red',
  'NO MANOEUVRE': 'green',
  'HUMAN REVIEW': 'amber',
};

export function toneFor(value) {
  return TONES[value] || 'muted';
}

export function num(value, digits = 0) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return Number(value).toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function pct(value, digits = 0) {
  if (value === null || value === undefined) return '—';
  return `${(Number(value) * 100).toFixed(digits)}%`;
}

export function sci(value) {
  if (value === null || value === undefined) return '—';
  const n = Number(value);
  if (n === 0) return '0';
  if (n >= 1e-3 && n < 100) return n.toFixed(4);
  return n.toExponential(2);
}

export function utc(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  const iso = d.toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 19)}Z`;
}

export function utcShort(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toISOString().slice(5, 16).replace('T', ' ');
}

export function relativeTime(value) {
  if (!value) return '—';
  const target = new Date(value).getTime();
  if (Number.isNaN(target)) return '—';
  const delta = target - Date.now();
  const abs = Math.abs(delta);
  const hours = abs / 3.6e6;
  const sign = delta >= 0 ? 'in' : 'ago';
  if (hours < 1) return `${sign} ${Math.round(abs / 60000)} min`;
  if (hours < 48) return `${sign} ${hours.toFixed(1)} h`;
  return `${sign} ${(hours / 24).toFixed(1)} d`;
}

export function metres(value) {
  if (value === null || value === undefined) return '—';
  const n = Number(value);
  if (Math.abs(n) >= 10000) return `${num(n / 1000, 1)} km`;
  return `${num(n, 0)} m`;
}

/** Compute a precision–recall curve from real held-out scores. */
export function prCurve(dangerous, benign, thresholdCount = 40) {
  const positives = dangerous.length;
  if (!positives) return [];
  const all = [
    ...dangerous.map((score) => ({ score, label: 1 })),
    ...benign.map((score) => ({ score, label: 0 })),
  ].sort((a, b) => b.score - a.score);

  const points = [];
  let tp = 0;
  let fp = 0;
  const step = Math.max(1, Math.floor(all.length / thresholdCount));
  all.forEach((row, index) => {
    if (row.label === 1) tp += 1;
    else fp += 1;
    if (index % step === 0 || index === all.length - 1) {
      points.push({
        recall: tp / positives,
        precision: tp / Math.max(1, tp + fp),
        threshold: Number(row.score.toFixed(3)),
      });
    }
  });
  return points;
}
