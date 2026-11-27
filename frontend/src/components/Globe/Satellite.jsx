import { useRef, useState, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { RISK_COLORS } from '../../constants';
/** Legacy hook kept available so the import resolves after the trim. */
export function useTLEPropagation() {
  return {
    active: false,
    refreshAll: async () => {},
    cancelAll: () => {},
    getSatelliteById: () => null,
    hasPositionFor: () => false,
  };
}

// Generate a procedural satellite icon sprite texture
function createSatelliteTexture(color) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const cx = size / 2;
  const cy = size / 2;

  // Clear canvas for a transparent background
  ctx.clearRect(0, 0, size, size);

  // Draw Satellite Emoji
  ctx.font = '64px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = color;
  ctx.shadowBlur = 15;
  ctx.fillText('🛰️', cx, cy + 4); // +4 for slight vertical optical alignment

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

// Cache textures per color
const textureCache = {};
function getSatelliteTexture(color) {
  if (!textureCache[color]) {
    textureCache[color] = createSatelliteTexture(color);
  }
  return textureCache[color];
}

export default function Satellite({ position, satrec, name, noradId, altitude, velocity, riskLevel = 'NONE', riskScore = 0, onClick, isSelected }) {
  const spriteRef = useRef();
  const glowRef = useRef();
  const ringRef = useRef();
  const groupRef = useRef();
  const [hovered, setHovered] = useState(false);

  const baseColor = RISK_COLORS[riskLevel] || RISK_COLORS.NONE;
  const isHighRisk = riskLevel === 'HIGH';
  const isMedium = riskLevel === 'MEDIUM';

  const bloomColor = useMemo(() => {
    const c = new THREE.Color(baseColor);
    if (isHighRisk) c.multiplyScalar(4.0);
    else if (isMedium) c.multiplyScalar(2.0);
    else c.multiplyScalar(1.2);
    return c;
  }, [baseColor, isHighRisk, isMedium]);

  const spriteTexture = useMemo(() => getSatelliteTexture(baseColor), [baseColor]);

  const spriteMaterial = useMemo(() => {
    return new THREE.SpriteMaterial({
      map: spriteTexture,
      color: 0xffffff, // White preserves the emoji colors
      transparent: true,
      blending: THREE.NormalBlending, // Normal blending so emoji doesn't wash out
      depthWrite: false,
      toneMapped: false,
    });
  }, [spriteTexture]);

  // Compute velocity arrow for Digital Twin
  const velocityArrow = useMemo(() => {
    if (!velocity || !velocity.vx) return null;
    const { vx, vy, vz } = velocity;
    const mag = Math.sqrt(vx * vx + vy * vy + vz * vz);
    if (mag < 0.01) return null;
    // Normalized direction, scaled for visibility
    const scale = 0.06;
    return new THREE.Vector3(vx / mag * scale, vy / mag * scale, vz / mag * scale);
  }, [velocity]);

  useFrame((state) => {
    // ── If we have a satrec, self-propagate position every frame ──
    if (satrec && groupRef.current) {
      const pos = propagateTLE(satrec, new Date());
      if (pos) {
        groupRef.current.position.set(pos.x, pos.y, pos.z);
      }
    }

    if (!spriteRef.current) return;
    const t = state.clock.elapsedTime;
    const baseScale = 0.045;

    if (isHighRisk) {
      const pulse = Math.sin(t * 5) * 0.4 + 1;
      const s = baseScale * pulse * (hovered ? 1.5 : 1);
      spriteRef.current.scale.set(s, s, 1);
      if (glowRef.current) {
        glowRef.current.scale.setScalar(pulse * 3);
        glowRef.current.material.opacity = 0.2 + Math.sin(t * 3) * 0.15;
      }
    } else if (isMedium) {
      const pulse = Math.sin(t * 2) * 0.15 + 1;
      const s = baseScale * pulse * (hovered ? 1.3 : 1);
      spriteRef.current.scale.set(s, s, 1);
    } else {
      const s = baseScale * (hovered ? 1.4 : 1);
      spriteRef.current.scale.set(s, s, 1);
    }

    if (ringRef.current && isSelected) {
      const ringScale = ((t * 1.2) % 1) * 4 + 1;
      ringRef.current.scale.setScalar(ringScale);
      ringRef.current.material.opacity = 1 - ((t * 1.2) % 1);
    }
  });

  // Static position fallback (when no satrec)
  const staticPos = (!satrec && position && position.length >= 3) ? position : [0, 0, 0];

  return (
    <group ref={groupRef} position={satrec ? [0, 0, 0] : staticPos}>
      {/* Satellite icon sprite */}
      <sprite
        ref={spriteRef}
        material={spriteMaterial}
        scale={[0.045, 0.045, 1]}
        onClick={(e) => { e.stopPropagation(); onClick?.(); }}
        onPointerOver={(e) => { e.stopPropagation(); setHovered(true); document.body.style.cursor = 'crosshair'; }}
        onPointerOut={(e) => { e.stopPropagation(); setHovered(false); document.body.style.cursor = 'auto'; }}
      />

      {/* Hover Tooltip */}
      {hovered && (
        <Html distanceFactor={5} style={{ pointerEvents: 'none' }}>
          <div className="sat-tooltip">
            <div className="sat-tooltip-name">{name || 'Unknown'}</div>
            <div className="sat-tooltip-row">
              <span className="label">NORAD</span>
              <span className="value">{noradId}</span>
            </div>
            {altitude !== undefined && (
              <div className="sat-tooltip-row">
                <span className="label">Altitude</span>
                <span className="value">{altitude?.toFixed(0)} km</span>
              </div>
            )}
            <div className="sat-tooltip-row">
              <span className="label">Risk</span>
              <span className="value" style={{ color: baseColor }}>{riskLevel}</span>
            </div>
            {riskScore > 0 && (
              <div className="sat-tooltip-row">
                <span className="label">Score</span>
                <span className="value">{riskScore}/100</span>
              </div>
            )}
            {velocity && (
              <div className="sat-tooltip-row">
                <span className="label">Velocity</span>
                <span className="value">{Math.sqrt(velocity.vx**2 + velocity.vy**2 + velocity.vz**2).toFixed(2)} km/s</span>
              </div>
            )}
          </div>
        </Html>
      )}

      {/* Velocity direction arrow (visible on hover/selected) */}
      {velocityArrow && (hovered || isSelected) && (
        <arrowHelper
          args={[
            velocityArrow.clone().normalize(),
            new THREE.Vector3(0, 0, 0),
            0.06,
            new THREE.Color(baseColor).getHex(),
            0.015,
            0.008,
          ]}
        />
      )}

      {/* Glow sphere for high/medium risk */}
      {(isHighRisk || isMedium) && (
        <mesh ref={glowRef}>
          <sphereGeometry args={[0.025, 16, 16]} />
          <meshBasicMaterial
            color={bloomColor}
            toneMapped={false}
            transparent
            opacity={0.2}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      )}

      {/* Selection ring */}
      {isSelected && (
        <mesh ref={ringRef} rotation={[Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.02, 0.025, 32]} />
          <meshBasicMaterial
            color={bloomColor}
            toneMapped={false}
            transparent
            opacity={0.8}
            side={THREE.DoubleSide}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      )}
    </group>
  );
}
