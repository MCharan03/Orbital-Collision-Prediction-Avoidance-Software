/**
 * CollisionBeam.jsx — Animated beam connecting two satellites in a collision pair.
 *
 * Renders a pulsing line between sat1 and sat2 with a midpoint distance label.
 * Color matches risk level. Used in Digital Twin mode for interactive collision viz.
 */
import { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, Line } from '@react-three/drei';
import * as THREE from 'three';
import { RISK_COLORS } from '../../constants';

export default function CollisionBeam({ collision, visible = true, systemState, isHighestRisk }) {
  const groupRef = useRef();

  const {
    sat1_position: p1,
    sat2_position: p2,
    risk_level,
    min_distance_km,
  } = collision;

  // Determine base color based on state
  let color = RISK_COLORS[risk_level] || RISK_COLORS.NONE;
  let opacity = 0.5;
  let lineWidth = risk_level === 'HIGH' ? 2.5 : risk_level === 'MEDIUM' ? 1.8 : 1.2;
  let glowWidth = risk_level === 'HIGH' ? 6 : 4;
  let glowOpacity = 0.12;

  if (systemState === 'SCAN') {
    color = '#ffffff';
    opacity = 0.8;
    lineWidth = 4;
    glowWidth = 8;
    glowOpacity = 0.3;
  } else if (systemState === 'DETECT' && isHighestRisk) {
    color = '#ff0000';
    opacity = 1.0;
    lineWidth = 4;
    glowWidth = 10;
    glowOpacity = 0.4;
  } else if (systemState === 'RESOLVE' && isHighestRisk) {
    color = '#22c55e'; // Green
    opacity = 0.2; // Fade out
    glowOpacity = 0;
  }

  const linePoints = useMemo(() => {
    if (!p1 || !p2) return null;
    return [
      [p1.x, p1.y, p1.z],
      [p2.x, p2.y, p2.z],
    ];
  }, [p1, p2]);

  const midpoint = useMemo(() => {
    if (!p1 || !p2) return null;
    return [
      (p1.x + p2.x) / 2,
      (p1.y + p2.y) / 2,
      (p1.z + p2.z) / 2,
    ];
  }, [p1, p2]);

  if (!visible || !linePoints || !midpoint) return null;

  return (
    <group ref={groupRef}>
      {/* Beam line */}
      <Line
        points={linePoints}
        color={color}
        lineWidth={lineWidth}
        transparent
        opacity={opacity}
        depthWrite={false}
        dashed
        dashSize={0.02}
        dashOffset={0}
        gapSize={0.01}
      />

      {/* Secondary glow line (wider, more transparent) */}
      {(risk_level === 'HIGH' || risk_level === 'MEDIUM' || systemState === 'SCAN') && systemState !== 'RESOLVE' && (
        <Line
          points={linePoints}
          color={color}
          lineWidth={glowWidth}
          transparent
          opacity={glowOpacity}
          depthWrite={false}
        />
      )}

      {/* Glowing midpoint sphere */}
      {systemState !== 'RESOLVE' && (
        <group position={midpoint}>
          <mesh>
            <sphereGeometry args={[systemState === 'DETECT' && isHighestRisk ? 0.015 : 0.008, 12, 12]} />
            <meshBasicMaterial
              color={new THREE.Color(color).multiplyScalar(systemState === 'DETECT' && isHighestRisk ? 4 : 3)}
              toneMapped={false}
              transparent
              opacity={systemState === 'DETECT' && isHighestRisk ? 1 : 0.7}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        </group>
      )}
    </group>
  );
}
