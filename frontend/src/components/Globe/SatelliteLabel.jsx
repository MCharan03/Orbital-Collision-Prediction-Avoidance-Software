/**
 * SatelliteLabel.jsx — Persistent floating 3D telemetry label for Digital Twin.
 */
import { useMemo } from 'react';
import { Html } from '@react-three/drei';
import { RISK_COLORS } from '../../constants';

export default function SatelliteLabel({ satellite, isSelected, visible = true }) {
  if (!visible || !satellite) return null;

  const {
    name,
    norad_id,
    x, y, z,
    alt,
    risk_level = 'LOW',
  } = satellite;

  const shouldShow = isSelected || risk_level === 'HIGH' || risk_level === 'MEDIUM';
  if (!shouldShow || x === undefined) return null;

  const riskClass = risk_level?.toLowerCase() || 'low';

  return (
    <group position={[x, y, z]}>
      {/* Sleek Vertical tether */}
      <mesh position={[0, 0.03, 0]}>
        <cylinderGeometry args={[0.001, 0.001, 0.06]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.2} />
      </mesh>

      <Html
        position={[0, 0.04, 0]}
        style={{ pointerEvents: 'none' }}
        center
        zIndexRange={[100, 0]}
      >
        <div className={`sat-target-lock ${isSelected ? 'active' : ''} risk-${riskClass}`}>
          {/* Target Reticle visual */}
          <div className="target-reticle">
            <div className="reticle-line v-line"></div>
            <div className="reticle-line h-line"></div>
            <div className="reticle-dot"></div>
          </div>
          
          <div className="target-data-panel">
            <div className="panel-header">
              <span className="target-name">{(name || '').substring(0, 20)}</span>
              <span className={`target-risk ${riskClass}`}>{risk_level}</span>
            </div>
            <div className="panel-divider" />
            <div className="panel-grid">
              <div className="panel-col">
                <span className="label">NORAD ID</span>
                <span className="value accent">{norad_id}</span>
              </div>
              <div className="panel-col">
                <span className="label">ALTITUDE</span>
                <span className="value">{alt?.toFixed(0)} <span className="unit">km</span></span>
              </div>
            </div>
          </div>
        </div>
      </Html>
    </group>
  );
}
