import { motion, AnimatePresence } from 'framer-motion';
import { ShieldAlert, ShieldCheck, AlertCircle } from 'lucide-react';

/* ── helpers ── */
const fmtDist = (km) => {
  if (km == null) return '—';
  if (km < 1)    return `${(km * 1000).toFixed(0)}`;
  if (km < 100)  return `${km.toFixed(2)}`;
  return `${km.toFixed(0)}`;
};
const fmtDistUnit = (km) => km != null && km < 1 ? 'm' : 'km';
const fmtVel = (v) => v == null ? '—' : `${v.toFixed(2)}`;
const orbSpd = (pos) => {
  if (!pos?.vx) return null;
  return Math.sqrt(pos.vx ** 2 + pos.vy ** 2 + pos.vz ** 2);
};
const fmtTCA = (iso) => {
  try {
    const diff = new Date(iso) - Date.now();
    if (diff < 0) return 'Past';
    const h = Math.floor(diff / 3_600_000);
    const m = Math.floor((diff % 3_600_000) / 60_000);
    return h > 0 ? `in ${h}h ${m}m` : `in ${m}m`;
  } catch { return 'N/A'; }
};

/* risk badge */
const RB = {
  HIGH:   'border-red-500/60 bg-red-500/20 text-red-400',
  MEDIUM: 'border-amber-400/60 bg-amber-500/20 text-amber-300',
  LOW:    'border-emerald-400/50 bg-emerald-500/15 text-emerald-300',
};
const rb = (r) => RB[(r || 'LOW').toUpperCase()] || RB.LOW;

/* speed bar — always red gradient like reference */
function SpeedBar({ speed }) {
  if (speed == null) return null;
  const pct = Math.min((speed / 8.5) * 100, 100);
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-[4px] rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.06)' }}>
        <div className="h-full rounded-full" style={{
          width: `${pct}%`,
          background: 'linear-gradient(90deg,#b91c1c,#ef4444)',
          boxShadow: '0 0 6px rgba(239,68,68,0.5)',
        }} />
      </div>
      <span className="shrink-0 w-[52px] text-right text-[10px] font-mono text-white/55">
        {speed.toFixed(2)} <span className="text-white/30 text-[9px]">km/s</span>
      </span>
    </div>
  );
}

/* single card */
function AlertCard({ c, i, systemState, onClick }) {
  const riskResolved = i === 0 && systemState === 'RESOLVE';
  const displayRisk  = riskResolved ? 'LOW' : (c.risk_level || 'LOW');
  const phyLevel = c.physics_risk?.level || displayRisk;
  const mlLevel  = c.ml_risk?.level;
  const spd1 = orbSpd(c.sat1_position);
  const spd2 = orbSpd(c.sat2_position);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ type: 'spring', stiffness: 200, damping: 24 }}
      onClick={() => onClick?.(c)}
      style={{ background: 'rgba(6,10,24,0.92)', border: '1px solid rgba(255,255,255,0.09)' }}
      className="rounded-xl cursor-pointer hover:border-white/16 transition-all duration-150 overflow-hidden"
    >
      {/* name + badges */}
      <div className="flex items-center justify-between gap-2 px-3 pt-3 pb-2">
        <span className="text-[11px] font-bold text-white leading-tight truncate">
          {c.sat1_name} <span className="text-white/30 font-normal">→</span> {c.sat2_name}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          <span className={`text-[8px] font-black rounded border px-1.5 py-0.5 ${rb(phyLevel)}`}>
            PHY {c.physics_risk?.score ?? c.risk_score ?? 0}
          </span>
          {c.ml_risk && (
            <span className={`text-[8px] font-black rounded border px-1.5 py-0.5 ${rb(mlLevel)}`}>
              AI {c.ml_risk.confidence != null
                ? `${(c.ml_risk.confidence * 100).toFixed(0)}%`
                : c.ml_risk.score}
            </span>
          )}
        </div>
      </div>

      {/* divider */}
      <div style={{ height: 1, background: 'rgba(255,255,255,0.06)', margin: '0 12px' }} />

      {/* two big values */}
      <div className="grid grid-cols-2 px-3 py-2.5 gap-2">
        <div>
          <div className="text-[8px] font-semibold tracking-[0.12em] text-white/35 mb-0.5">MIN DISTANCE</div>
          <div className="flex items-baseline gap-1 leading-none">
            <span className="font-['Orbitron'] text-[26px] font-black text-red-500 leading-none">
              {fmtDist(c.min_distance_km)}
            </span>
            <span className="text-[11px] font-bold text-red-500/70">{fmtDistUnit(c.min_distance_km)}</span>
          </div>
        </div>
        <div>
          <div className="text-[8px] font-semibold tracking-[0.12em] text-white/35 mb-0.5">REL. VELOCITY</div>
          <div className="flex items-baseline gap-1 leading-none">
            <span className="font-['Orbitron'] text-[26px] font-black text-white leading-none">
              {fmtVel(c.relative_velocity_km_s)}
            </span>
            <span className="text-[11px] text-white/40">km/s</span>
          </div>
        </div>
      </div>

      {/* orbital speed bars */}
      {(spd1 != null || spd2 != null) && (
        <div className="px-3 pb-3">
          <div className="text-[8px] tracking-[0.1em] text-white/28 mb-1.5 font-medium">
            ORBITAL SPEEDS (TARGET 1 / TARGET 2)
          </div>
          <div className="space-y-1.5">
            {spd1 != null && <SpeedBar speed={spd1} />}
            {spd2 != null && <SpeedBar speed={spd2} />}
          </div>
        </div>
      )}

      {/* footer */}
      <div style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}
        className="flex items-center justify-between px-3 py-2">
        <span className="text-[9px] text-white/35">
          TCA: <span className="text-white/55">{fmtTCA(c.time_of_closest_approach)}</span>
        </span>
        <span className={`text-[9px] font-black tracking-wider ${
          displayRisk === 'HIGH' ? 'text-red-400'
          : displayRisk === 'MEDIUM' ? 'text-amber-300'
          : 'text-cyan-400'
        }`}>
          {displayRisk} RISK
        </span>
      </div>
    </motion.div>
  );
}

/* main */
export default function AlertsPanel({ collisions, onAlertClick, systemState }) {
  return (
    <div className="flex flex-col h-full">

      {/* ── SECTION HEADER ── */}
      <div className="flex items-center gap-2 px-4 pt-4 pb-3 shrink-0"
        style={{ borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
        <AlertCircle size={13} className="text-red-400 shrink-0" />
        <span className="text-[10px] font-bold tracking-[0.18em] text-cyan-200 uppercase">
          Collision Alerts
        </span>
        {collisions?.length > 0 && (
          <span className="ml-auto flex items-center justify-center rounded-full
            border border-red-400/50 bg-red-500/20 text-red-400
            text-[9px] font-bold min-w-[20px] h-5 px-1.5">
            {collisions.length}
          </span>
        )}
      </div>

      {/* ── ALERT LIST ── */}
      <div className="flex-1 overflow-y-auto py-2 px-2 space-y-2">
        {!collisions || collisions.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 h-full text-emerald-400/50">
            <ShieldCheck size={32} strokeWidth={1.5} />
            <div className="text-[10px] font-bold tracking-widest">ALL CLEAR</div>
          </div>
        ) : (
          <AnimatePresence>
            {collisions.map((c, i) => (
              <AlertCard key={`${c.sat1_norad_id}-${c.sat2_norad_id}`}
                c={c} i={i} systemState={systemState} onClick={onAlertClick} />
            ))}
          </AnimatePresence>
        )}
      </div>
    </div>
  );
}
