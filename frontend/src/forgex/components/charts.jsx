import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { num, sci } from '../format';

const AXIS = {
  stroke: 'rgba(255,255,255,0.16)',
  tick: { fill: '#7B8AA1', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' },
};

function ChartTip({ active, payload, label, unit = '', xLabel = '' }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="fx-chart-tip">
      <div style={{ color: 'var(--text-2)', marginBottom: 4 }}>
        {xLabel} {typeof label === 'number' ? label.toFixed(1) : label}
      </div>
      {payload.map((row) => (
        <div className="fx-chart-tip-row" key={row.dataKey || row.name}>
          <span>{row.name}</span>
          <strong>
            {typeof row.value === 'number' ? num(row.value, row.value < 10 ? 3 : 1) : row.value}
            {unit}
          </strong>
        </div>
      ))}
    </div>
  );
}

export function ChartFrame({ children, height = 200 }) {
  return (
    <div style={{ width: '100%', height, minWidth: 0, position: 'relative' }}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 520, height }}>
        {children}
      </ResponsiveContainer>
    </div>
  );
}

/** Miss-distance history with the 48-hour cutoff drawn as a hard boundary. */
export function RiskTrendChart({ history, cutoffHours = 48, height = 220 }) {
  const rows = (history || [])
    .filter((row) => row.hours_before_tca !== null && row.miss_distance_m !== null)
    .map((row) => ({
      hours: Number(row.hours_before_tca.toFixed(2)),
      miss: Number(row.miss_distance_m),
      pc: row.collision_probability,
      used: row.used_at_cutoff,
    }))
    .sort((a, b) => b.hours - a.hours);

  if (!rows.length) {
    return <p className="fx-muted" style={{ fontSize: '0.78rem' }}>No CDM history available.</p>;
  }

  const maxHours = Math.max(...rows.map((r) => r.hours), cutoffHours + 6);

  return (
    <ChartFrame height={height}>
      <AreaChart data={rows} margin={{ top: 14, right: 20, bottom: 10, left: 0 }}>
        <defs>
          <linearGradient id="fxTrendFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#5FDCFF" stopOpacity={0.32} />
            <stop offset="60%" stopColor="#5FDCFF" stopOpacity={0.07} />
            <stop offset="100%" stopColor="#5FDCFF" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="rgba(255,255,255,0.05)" strokeDasharray="2 5" vertical={false} />
        <XAxis
          dataKey="hours"
          type="number"
          reversed
          domain={[maxHours, 0]}
          tick={AXIS.tick}
          stroke={AXIS.stroke}
          tickLine={false}
          tickFormatter={(v) => `${Number(v).toFixed(0)}h`}
        />
        <YAxis
          tick={AXIS.tick}
          stroke={AXIS.stroke}
          tickLine={false}
          width={54}
          tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${v}`)}
        />
        <Tooltip content={<ChartTip unit=" m" xLabel="T−" />} cursor={{ stroke: 'rgba(255,255,255,0.18)' }} />
        <ReferenceLine
          x={cutoffHours}
          stroke="#FFC266"
          strokeDasharray="4 4"
          label={{ value: '48H CUTOFF', fill: '#FFD89A', fontSize: 9, position: 'insideTopRight', fontFamily: 'JetBrains Mono, monospace' }}
        />
        <Area
          type="monotone"
          dataKey="miss"
          name="Miss distance"
          stroke="#5FDCFF"
          strokeWidth={2}
          fill="url(#fxTrendFill)"
          dot={{ r: 2.2, fill: '#5FDCFF', strokeWidth: 0 }}
          activeDot={{ r: 4, fill: '#BDEEFF' }}
          isAnimationActive={false}
        />
      </AreaChart>
    </ChartFrame>
  );
}

/** Calibration: predicted probability versus observed frequency. */
export function CalibrationChart({ bins, height = 210 }) {
  const rows = (bins || [])
    .filter((bin) => bin.count > 0 && bin.mean_predicted !== null)
    .map((bin) => ({
      x: Number(bin.mean_predicted),
      observed: bin.observed_rate,
      ideal: Number(bin.mean_predicted),
      count: bin.count,
    }));

  if (!rows.length) {
    return <p className="fx-muted" style={{ fontSize: '0.78rem' }}>No test predictions to calibrate against.</p>;
  }

  return (
    <ChartFrame height={height}>
      <LineChart data={rows} margin={{ top: 12, right: 18, bottom: 18, left: 0 }}>
        <CartesianGrid stroke="rgba(255,255,255,0.05)" strokeDasharray="2 5" vertical={false} />
        <XAxis dataKey="x" type="number" domain={[0, 1]} tick={AXIS.tick} stroke={AXIS.stroke} tickLine={false} tickFormatter={(v) => Number(v).toFixed(1)} />
        <YAxis domain={[0, 1]} tick={AXIS.tick} stroke={AXIS.stroke} tickLine={false} width={40} tickFormatter={(v) => Number(v).toFixed(1)} />
        <Tooltip content={<ChartTip xLabel="Predicted" />} cursor={{ stroke: 'rgba(255,255,255,0.18)' }} />
        <Line type="linear" dataKey="ideal" name="Perfect calibration" stroke="#7B8AA1" strokeDasharray="4 4" dot={false} strokeWidth={1} isAnimationActive={false} />
        <Line type="monotone" dataKey="observed" name="Observed rate" stroke="#A295FF" strokeWidth={2} dot={{ r: 3, fill: '#A295FF', strokeWidth: 0 }} activeDot={{ r: 4.5 }} isAnimationActive={false} />
      </LineChart>
    </ChartFrame>
  );
}

/** Precision–recall curve computed from the real held-out scores. */
export function PrCurveChart({ points, height = 210 }) {
  if (!points?.length) {
    return <p className="fx-muted" style={{ fontSize: '0.78rem' }}>No test predictions available.</p>;
  }
  return (
    <ChartFrame height={height}>
      <AreaChart data={points} margin={{ top: 12, right: 18, bottom: 18, left: 0 }}>
        <defs>
          <linearGradient id="fxPrFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#4FDC9F" stopOpacity={0.3} />
            <stop offset="100%" stopColor="#4FDC9F" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="rgba(255,255,255,0.05)" strokeDasharray="2 5" vertical={false} />
        <XAxis dataKey="recall" type="number" domain={[0, 1]} tick={AXIS.tick} stroke={AXIS.stroke} tickLine={false} tickFormatter={(v) => Number(v).toFixed(1)} />
        <YAxis domain={[0, 1]} tick={AXIS.tick} stroke={AXIS.stroke} tickLine={false} width={40} tickFormatter={(v) => Number(v).toFixed(1)} />
        <Tooltip content={<ChartTip xLabel="Recall" />} cursor={{ stroke: 'rgba(255,255,255,0.18)' }} />
        <Area
          type="stepAfter"
          dataKey="precision"
          name="Precision"
          stroke="#4FDC9F"
          strokeWidth={2}
          fill="url(#fxPrFill)"
          dot={{ r: 2.6, fill: '#8DF0C4', strokeWidth: 0 }}
          activeDot={{ r: 4.5 }}
          isAnimationActive={false}
        />
      </AreaChart>
    </ChartFrame>
  );
}

/** Horizontal bar comparison used by the risk-distribution panel. */
export function DistributionBars({ items }) {
  const max = Math.max(1, ...items.map((item) => item.count));
  return (
    <div className="fx-stack" style={{ gap: 14 }}>
      {items.map((item) => (
        <div key={item.label} style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          <div className="fx-between">
            <span className="fx-label" style={{ color: item.color || 'var(--text-3)' }}>{item.label}</span>
            <span className="fx-mono" style={{ fontSize: '0.78rem' }}>{num(item.count)}</span>
          </div>
          <div className="fx-bar" style={{ height: 5 }}>
            <div
              className="fx-bar-fill"
              data-tone={item.tone}
              style={{ width: `${(item.count / max) * 100}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

export function PcLabel({ value }) {
  if (value === null || value === undefined) return <span className="fx-dim">not reported</span>;
  return <span className="fx-mono">{sci(value)}</span>;
}
