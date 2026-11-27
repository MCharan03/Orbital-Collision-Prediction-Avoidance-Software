import { motion } from 'framer-motion';
import { SATELLITE_GROUPS } from '../../constants';
import CustomDropdown from './CustomDropdown';

/**
 * CommandBar — Slim 48px top bar. Identity + Stats + Hero Button.
 * Replaces the old Header + StatsPanel + tabs.
 */
export default function CommandBar({
  group,
  onGroupChange,
  satelliteCount,
  collisionSummary,
  lastUpdate,
  onAutoResolve,
  resolvingLoading,
  systemState,
  showTimeSlider,
  onToggleTimeSlider,
}) {
  const high = collisionSummary?.high_risk || 0;
  const medium = collisionSummary?.medium_risk || 0;
  const totalEvents = collisionSummary?.total_events || 0;
  const hasThreats = high > 0 || medium > 0;

  return (
    <motion.header
      className="command-bar"
      initial={{ y: -60, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 120, damping: 20 }}
    >
      {/* ── Left: Brand ── */}
      <div className="cb-brand">
        <div className="cb-logo">FX</div>
        <div className="cb-text">
          <div className="cb-title">FORGE-X</div>
          <div className="cb-subtitle">AUTONOMOUS SPACE TRAFFIC MANAGEMENT</div>
        </div>
      </div>

      {/* ── Center: Live Stats ── */}
      <div className="cb-stats">
        <div className="cb-stat">
          <span className="cb-stat-value accent">{satelliteCount || 0}</span>
          <span className="cb-stat-label">TRACKED</span>
        </div>
        <div className="cb-stat-divider" />
        <div className={`cb-stat ${high > 0 ? 'threat-pulse' : ''}`}>
          <span className={`cb-stat-value ${high > 0 ? 'danger' : 'safe'}`}>{high}</span>
          <span className="cb-stat-label">HIGH RISK</span>
        </div>
        <div className="cb-stat-divider" />
        <div className="cb-stat">
          <span className={`cb-stat-value ${medium > 0 ? 'warning' : 'safe'}`}>{medium}</span>
          <span className="cb-stat-label">MEDIUM</span>
        </div>
        <div className="cb-stat-divider" />
        <div className="cb-stat">
          <span className="cb-stat-value">{totalEvents}</span>
          <span className="cb-stat-label">EVENTS</span>
        </div>
      </div>

      {/* ── Right: Controls + Hero Button ── */}
      <div className="cb-controls">
        <div className="cb-live">
          <span className="cb-live-dot" />
          <span>LIVE</span>
        </div>

        <CustomDropdown
          value={group}
          options={SATELLITE_GROUPS}
          onChange={onGroupChange}
        />

        <button
          className="cb-time-btn"
          onClick={onToggleTimeSlider}
          title="Toggle time simulation"
        >
          ⏱
        </button>

        <motion.button
          className={`cb-resolve-btn ${systemState ? 'active' : ''} ${!hasThreats && !systemState ? 'clear' : ''}`}
          onClick={onAutoResolve}
          disabled={resolvingLoading || systemState !== null || !hasThreats}
          whileHover={hasThreats && !systemState ? { scale: 1.03 } : {}}
          whileTap={hasThreats && !systemState ? { scale: 0.97 } : {}}
        >
          {systemState
            ? `⚡ ${systemState}...`
            : resolvingLoading
              ? '⚡ INITIALIZING...'
              : hasThreats
                ? '⚡ AUTO-RESOLVE'
                : '✓ ALL CLEAR'
          }
        </motion.button>
      </div>
    </motion.header>
  );
}
