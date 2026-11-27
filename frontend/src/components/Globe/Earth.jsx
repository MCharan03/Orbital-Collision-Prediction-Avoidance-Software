import { useRef } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import * as THREE from 'three';

/* ── local textures (served from /public/textures/) ── */
const DAY_TEX    = '/textures/earth-day.jpg';
const NIGHT_TEX  = '/textures/earth-night.jpg';
const WATER_TEX  = '/textures/earth-water.png';
const CLOUDS_TEX = '/textures/earth-clouds.png';

/* ── atmosphere (Fresnel rim glow) ── */
const atmVert = `
  varying vec3 vNormal;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const atmFrag = `
  varying vec3 vNormal;
  void main() {
    float intensity = pow(0.65 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 3.0);
    gl_FragColor = vec4(0.15, 0.45, 1.0, 1.0) * intensity * 2.2;
  }
`;

/* ── night-side city lights blend shader ── */
const earthVert = `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vSunDir;
  uniform vec3 sunDirection;
  void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);
    vSunDir = normalize((viewMatrix * vec4(sunDirection, 0.0)).xyz);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const earthFrag = `
  uniform sampler2D dayTexture;
  uniform sampler2D nightTexture;
  uniform sampler2D waterTexture;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vSunDir;

  void main() {
    float cosAngle = dot(vNormal, vSunDir);
    // smooth transition between day and night
    float blend = smoothstep(-0.25, 0.25, cosAngle);

    vec4 day   = texture2D(dayTexture,   vUv);
    vec4 night = texture2D(nightTexture, vUv);
    vec4 water = texture2D(waterTexture, vUv);

    // specular highlight on water
    float spec = pow(max(0.0, cosAngle), 32.0) * water.r * 0.6;

    vec4 color = mix(night * 1.6, day, blend);
    color.rgb += spec * vec3(0.4, 0.6, 1.0);

    gl_FragColor = color;
  }
`;

export default function Earth() {
  const earthRef      = useRef();
  const cloudsRef     = useRef();
  const atmosphereRef = useRef();

  const [dayMap, nightMap, waterMap, cloudsMap] = useLoader(THREE.TextureLoader, [
    DAY_TEX, NIGHT_TEX, WATER_TEX, CLOUDS_TEX,
  ]);

  // Anisotropic filtering for sharpness
  [dayMap, nightMap, waterMap, cloudsMap].forEach(t => {
    t.anisotropy = 8;
  });

  const sunDir = new THREE.Vector3(1.2, 0.5, 1.0).normalize();

  useFrame(({ clock }) => {
    const dt = clock.getDelta ? 0.016 : 0.016;
    if (earthRef.current)      earthRef.current.rotation.y      += 0.0008;
    if (cloudsRef.current)     cloudsRef.current.rotation.y     += 0.0011;
    if (atmosphereRef.current) atmosphereRef.current.rotation.y += 0.0008;
  });

  return (
    <group rotation={[0, -Math.PI / 2.4, 0]}>
      {/* Outer atmosphere glow */}
      <mesh ref={atmosphereRef} scale={[1.18, 1.18, 1.18]}>
        <sphereGeometry args={[1, 64, 64]} />
        <shaderMaterial
          vertexShader={atmVert}
          fragmentShader={atmFrag}
          blending={THREE.AdditiveBlending}
          side={THREE.BackSide}
          transparent
          depthWrite={false}
        />
      </mesh>

      {/* Main Earth — city-lights blended shader */}
      <mesh ref={earthRef}>
        <sphereGeometry args={[1, 96, 96]} />
        <shaderMaterial
          uniforms={{
            dayTexture:   { value: dayMap },
            nightTexture: { value: nightMap },
            waterTexture: { value: waterMap },
            sunDirection: { value: sunDir },
          }}
          vertexShader={earthVert}
          fragmentShader={earthFrag}
        />
      </mesh>

      {/* Cloud layer */}
      <mesh ref={cloudsRef}>
        <sphereGeometry args={[1.006, 64, 64]} />
        <meshStandardMaterial
          map={cloudsMap}
          transparent
          opacity={0.35}
          depthWrite={false}
          blending={THREE.NormalBlending}
        />
      </mesh>

      {/* Subtle orbit rings */}
      {[
        { r: 1.55, t: 0.0015, rx: Math.PI/2.2,  ry:  0.10, rz: 0,         c:'#ffffff', o:0.45 },
        { r: 1.85, t: 0.0015, rx: Math.PI/1.8,  ry: -0.20, rz: 0,         c:'#38bdf8', o:0.35 },
        { r: 2.20, t: 0.0015, rx: Math.PI/2,    ry:  0.30, rz: Math.PI/4, c:'#a855f7', o:0.25 },
      ].map((ring, i) => (
        <mesh key={i} rotation={[ring.rx, ring.ry, ring.rz]}>
          <torusGeometry args={[ring.r, ring.t, 16, 180]} />
          <meshBasicMaterial color={ring.c} transparent opacity={ring.o} />
        </mesh>
      ))}
    </group>
  );
}
