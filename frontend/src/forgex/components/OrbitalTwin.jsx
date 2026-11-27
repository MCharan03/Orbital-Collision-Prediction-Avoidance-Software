import { Component, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';

import Earth from '../../components/Globe/Earth';
import { usePrefersReducedMotion } from '../hooks';
import { getLive } from '../api';

/* Altitude is exaggerated so that LEO shells are legible next to a unit-radius Earth.
   The exaggeration is disclosed in the interface — this is a schematic, not a plot. */
const ALTITUDE_EXAGGERATION = 6;

const RISK_COLOURS = {
  CRITICAL: '#FF6172',
  ELEVATED: '#FFC266',
  WATCH: '#5FDCFF',
  NOMINAL: '#4FDC9F',
  UNKNOWN: '#7B8AA1',
};

class SceneBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) return this.props.fallback;
    return this.props.children;
  }
}

/**
 * Keeps the globe inside the frame on narrow viewports. A fixed camera works on
 * desktop but a tall, narrow canvas has almost no horizontal field of view, so
 * the sphere falls outside it. Fit the camera to the short edge instead.
 */
function FrameCamera({ radius = 1.07 }) {
  const { camera, size } = useThree();

  useEffect(() => {
    if (!size.width || !size.height || !camera.isPerspectiveCamera) return;
    const aspect = size.width / size.height;
    const verticalHalf = THREE.MathUtils.degToRad(camera.fov) / 2;
    const horizontalHalf = Math.atan(Math.tan(verticalHalf) * aspect);
    const distance = THREE.MathUtils.clamp(radius / Math.sin(Math.min(horizontalHalf, 1.2)), 3.25, 8.5);
    const direction = camera.position.clone().normalize();
    camera.position.copy(direction.multiplyScalar(distance));
    camera.updateProjectionMatrix();
  }, [camera, size.width, size.height, radius]);

  return null;
}

function exaggerate(points) {
  return points.map(([x, y, z]) => {
    const radius = Math.hypot(x, y, z) || 1;
    const scale = (1 + (radius - 1) * ALTITUDE_EXAGGERATION) / radius;
    return [x * scale, y * scale, z * scale];
  });
}

/** Measures the real container box so the WebGL surface never mounts at zero width. */
function useElementSize() {
  const ref = useRef(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;

    const measure = () => {
      const rect = element.getBoundingClientRect();
      setSize((prev) => (
        Math.abs(prev.width - rect.width) < 1 && Math.abs(prev.height - rect.height) < 1
          ? prev
          : { width: rect.width, height: rect.height }
      ));
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  return [ref, size];
}

/** Polls the live CelesTrak/SGP4 object set. Failure is surfaced, never invented. */
function useLiveObjects(enabled) {
  const [state, setState] = useState({ data: null, error: null, loading: Boolean(enabled) });

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    let timer = null;

    const load = () => {
      getLive()
        .then((data) => !cancelled && setState({ data, error: null, loading: false }))
        .catch((error) => !cancelled && setState((prev) => ({ data: prev.data, error, loading: false })));
    };

    load();
    timer = window.setInterval(load, 60000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [enabled]);

  return state;
}

function OrbitCurve({ points, color, opacity = 0.5, emphasized = false }) {
  const geometry = useMemo(() => {
    const curve = new THREE.BufferGeometry().setFromPoints(
      exaggerate(points).map((p) => new THREE.Vector3(...p)),
    );
    return curve;
  }, [points]);

  return (
    <line geometry={geometry}>
      <lineBasicMaterial
        color={color}
        transparent
        opacity={emphasized ? Math.min(1, opacity + 0.3) : opacity}
        depthWrite={false}
      />
    </line>
  );
}

/** Real tracked objects, positioned by SGP4 from live GP elements. */
function LiveObjects({ objects }) {
  const core = useMemo(() => new Float32Array(objects.length * 3), [objects.length]);
  for (let i = 0; i < objects.length; i += 1) {
    core[i * 3] = objects[i].x;
    core[i * 3 + 1] = objects[i].y;
    core[i * 3 + 2] = objects[i].z;
  }

  return (
    <group>
      <points>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[core, 3]} />
        </bufferGeometry>
        <pointsMaterial
          color="#BFEFFF"
          size={0.019}
          sizeAttenuation
          transparent
          opacity={0.85}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
      <points>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[core, 3]} />
        </bufferGeometry>
        <pointsMaterial
          color="#5FDCFF"
          size={0.055}
          sizeAttenuation
          transparent
          opacity={0.12}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </group>
  );
}

function Node({ position, color, size = 0.016, onClick, label }) {
  return (
    <mesh position={position} onClick={onClick} aria-label={label}>
      <sphereGeometry args={[size, 12, 12]} />
      <meshBasicMaterial color={color} />
    </mesh>
  );
}

/** Pulsing closest-approach marker. Animation is done in the frame loop, not in state. */
function ApproachMarker({ position, color, active, reduced }) {
  const ringRef = useRef();
  const coreRef = useRef();

  useFrame(({ clock }) => {
    if (!ringRef.current) return;
    const t = reduced ? 0.5 : (clock.elapsedTime * 0.55) % 1;
    const scale = 1 + t * 2.1;
    ringRef.current.scale.setScalar(scale);
    ringRef.current.material.opacity = (1 - t) * (active ? 0.75 : 0.35);
    if (coreRef.current) {
      const pulse = reduced ? 1 : 1 + Math.sin(clock.elapsedTime * 2.4) * 0.18;
      coreRef.current.scale.setScalar(pulse);
    }
  });

  return (
    <group position={position}>
      <mesh ref={coreRef}>
        <sphereGeometry args={[active ? 0.022 : 0.015, 14, 14]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.03, 0.036, 40]} />
        <meshBasicMaterial color={color} transparent opacity={0.5} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
    </group>
  );
}

/** Small satellite travelling along the selected orbit (purely illustrative motion). */
function Traveler({ points, color, speed = 0.035 }) {
  const ref = useRef();
  const path = useMemo(() => exaggerate(points), [points]);

  useFrame(({ clock }) => {
    if (!ref.current || path.length < 2) return;
    const t = ((clock.elapsedTime * speed) % 1) * (path.length - 1);
    const i = Math.floor(t);
    const next = path[(i + 1) % path.length];
    const current = path[i];
    const f = t - i;
    ref.current.position.set(
      current[0] + (next[0] - current[0]) * f,
      current[1] + (next[1] - current[1]) * f,
      current[2] + (next[2] - current[2]) * f,
    );
  });

  return (
    <mesh ref={ref}>
      <sphereGeometry args={[0.013, 10, 10]} />
      <meshBasicMaterial color={color} />
    </mesh>
  );
}

function ReferenceShell({ altitudeKm, color }) {
  const radius = 1 + (altitudeKm / 6371) * ALTITUDE_EXAGGERATION;
  return (
    <mesh rotation={[Math.PI / 2, 0, 0]}>
      <ringGeometry args={[radius - 0.002, radius, 128]} />
      <meshBasicMaterial color={color} transparent opacity={0.16} side={THREE.DoubleSide} depthWrite={false} />
    </mesh>
  );
}

function SceneContent({ arcs, live, selectedId, onSelect, showOrbits, showShells, showLive, autoRotate, reduced, focus }) {
  const controlsRef = useRef();

  return (
    <>
      <FrameCamera />
      <color attach="background" args={['#03060C']} />
      <ambientLight intensity={0.1} color="#c8d8ff" />
      <directionalLight position={[12, 5, 8]} intensity={1.1} color="#fff8e8" />
      <pointLight position={[-8, -3, -6]} intensity={0.05} color="#3366cc" />

      <group>
        <Earth />

        {showShells && (
          <>
            <ReferenceShell altitudeKm={400} color="#5FDCFF" />
            <ReferenceShell altitudeKm={2020} color="#A295FF" />
          </>
        )}

        {showLive && live?.length > 0 && <LiveObjects objects={live} />}

        {showOrbits && arcs.map((arc) => {
          const selected = selectedId === arc.event_id;
          const colour = RISK_COLOURS[arc.risk_level] || RISK_COLOURS.UNKNOWN;
          return (
            <group key={arc.event_id}>
              <OrbitCurve points={arc.orbit_a} color={colour} opacity={selected ? 0.9 : 0.24} emphasized={selected} />
              <OrbitCurve points={arc.orbit_b} color={selected ? '#A295FF' : '#8A98AD'} opacity={selected ? 0.7 : 0.16} emphasized={selected} />
              {arc.approach_point && (
                <ApproachMarker
                  position={exaggerate([arc.approach_point])[0]}
                  color={colour}
                  active={selected}
                  reduced={reduced}
                />
              )}
              {selected && arc.orbit_a && <Traveler points={arc.orbit_a} color={colour} />}
            </group>
          );
        })}

        {arcs.map((arc) => {
          if (!arc.approach_point) return null;
          return (
            <mesh
              key={`hit-${arc.event_id}`}
              position={exaggerate([arc.approach_point])[0]}
              onClick={(event) => {
                event.stopPropagation();
                onSelect?.(arc.event_id);
              }}
            >
              <sphereGeometry args={[0.055, 8, 8]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
          );
        })}
      </group>

      <OrbitControls
        ref={controlsRef}
        enablePan={false}
        enableDamping
        dampingFactor={0.06}
        rotateSpeed={0.45}
        zoomSpeed={0.75}
        minDistance={1.6}
        maxDistance={selectedId && focus ? 5.2 : 7}
        autoRotate={autoRotate && !reduced}
        autoRotateSpeed={0.28}
      />
    </>
  );
}

export default function OrbitalTwin({
  arcs = [],
  selectedId,
  onSelect,
  height = 460,
  autoRotate = true,
  showToggles = true,
  chrome = true,
  caption,
  focus = false,
  live = true,
}) {
  const reduced = usePrefersReducedMotion();
  const [containerRef, size] = useElementSize();
  const [supported] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      const canvas = document.createElement('canvas');
      return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
    } catch {
      return false;
    }
  });
  const [orbits, setOrbits] = useState(true);
  const [shells, setShells] = useState(false);
  const [showLive, setShowLive] = useState(true);
  const [rotate, setRotate] = useState(autoRotate);

  const liveState = useLiveObjects(live);
  const liveObjects = liveState.data?.satellites || [];

  const normalised = useMemo(
    () => arcs.filter((arc) => arc && arc.orbit_a?.length && arc.orbit_b?.length),
    [arcs],
  );

  const liveStamp = useMemo(() => {
    const iso = liveState.data?.time;
    if (!iso) return null;
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return null;
    return `${String(date.getUTCHours()).padStart(2, '0')}:${String(date.getUTCMinutes()).padStart(2, '0')}Z`;
  }, [liveState.data]);

  const fallback = (
    <div className="fx-canvas-fallback">
      <strong style={{ color: 'var(--text-2)' }}>3-D ORBITAL VIEW UNAVAILABLE</strong>
      <span>This browser did not provide a WebGL context.</span>
      <span>The numeric risk data below remains fully available.</span>
    </div>
  );

  return (
    <div className="fx-canvas" ref={containerRef} style={{ height }}>
      {supported && size.width > 8 && size.height > 8 ? (
        <SceneBoundary fallback={fallback}>
          <Canvas
            style={{ width: '100%', height: '100%' }}
            camera={{ position: [0, 1.05, 3.3], fov: 45, near: 0.01, far: 100 }}
            dpr={[1, 1.7]}
            gl={{ antialias: true, powerPreference: 'high-performance', alpha: false }}
          >
            <Suspense fallback={null}>
              <SceneContent
                arcs={normalised}
                live={liveObjects}
                selectedId={selectedId}
                onSelect={onSelect}
                showOrbits={orbits}
                showShells={shells}
                showLive={showLive}
                autoRotate={rotate}
                reduced={reduced}
                focus={focus}
              />
            </Suspense>
          </Canvas>
        </SceneBoundary>
      ) : fallback}

      {chrome && <div className="fx-canvas-overlay">
        <div className="fx-canvas-tl">
          <span className="fx-label">Orbital twin</span>
          <span className="fx-mono" style={{ fontSize: '0.64rem', color: 'var(--text-3)' }}>
            {normalised.length} conjunction{normalised.length === 1 ? '' : 's'} plotted
          </span>
        </div>

        {showToggles && (
          <div className="fx-canvas-tr" style={{ pointerEvents: 'auto' }}>
            <button type="button" className="fx-toggle" data-on={orbits} onClick={() => setOrbits((v) => !v)}>Orbits</button>
            <button type="button" className="fx-toggle" data-on={shells} onClick={() => setShells((v) => !v)}>Shells</button>
            {live && (
              <button
                type="button"
                className="fx-toggle"
                data-on={showLive && liveObjects.length > 0}
                onClick={() => setShowLive((v) => !v)}
                title={liveState.error ? liveState.error.message : 'Live CelesTrak objects propagated with SGP4'}
              >
                Live
              </button>
            )}
            <button type="button" className="fx-toggle" data-on={rotate} onClick={() => setRotate((v) => !v)}>Rotate</button>
          </div>
        )}

        <div className="fx-canvas-bl">
          <div className="fx-canvas-legend">
            <span className="fx-legend-item"><span className="fx-legend-swatch" style={{ background: '#FF6172' }} />Critical</span>
            <span className="fx-legend-item"><span className="fx-legend-swatch" style={{ background: '#FFC266' }} />Elevated</span>
            <span className="fx-legend-item"><span className="fx-legend-swatch" style={{ background: '#5FDCFF' }} />Watch</span>
            <span className="fx-legend-item"><span className="fx-legend-swatch" style={{ background: '#4FDC9F' }} />Nominal</span>
          </div>
          {live && (
            <span
              className="fx-live-chip"
              data-state={liveObjects.length ? 'live' : liveState.error ? 'offline' : 'loading'}
              style={{ marginTop: 6 }}
              title={liveState.data?.source || undefined}
            >
              {liveObjects.length ? <span className="fx-pulse" /> : <span className="fx-dot" data-tone={liveState.error ? 'amber' : 'muted'} />}
              {liveObjects.length
                ? `${liveObjects.length} live objects · ${liveStamp || 'now'}`
                : liveState.error
                  ? 'live feed unavailable'
                  : 'acquiring live feed…'}
            </span>
          )}
        </div>

        <div className="fx-canvas-br">
          <span className="fx-mono" style={{ fontSize: '0.57rem', color: 'var(--text-3)', textAlign: 'right', lineHeight: 1.5 }}>
            {caption || 'Analytic orbit reconstruction · altitude exaggerated for legibility'}
          </span>
        </div>
      </div>}
    </div>
  );
}
