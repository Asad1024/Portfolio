"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { NOISE_2D } from "./glsl";
import { flight } from "@/lib/flight";
import { mulberry32, speckMaterial } from "./solar-system";

/* ── event horizon ──────────────────────────────────────────────────────────
   Contact, as the end of the flight. A black hole sits in the dark: a
   horizon that hides every star behind it, a hot disk of matter turning
   around it (brighter on the side coming toward you), the far side of that
   disk bent up over the top by its gravity, and a slow rain of dust spiralling
   in. Scrolling on falls the camera into it, and the page comes out white on
   the other side. */

export const HOLE_CENTER = new THREE.Vector3(0, 0, -3400);
const R = 2.2;

const DISK_VERT = /* glsl */ `
  varying vec2 vPos;
  void main() {
    vPos = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const NOISE = /* glsl */ `
  ${NOISE_2D}
  float fbm(vec2 p) { float s = 0.0; float a = 0.5; for (int i = 0; i < 4; i++) { s += a * vnoise2(p); p *= 2.1; a *= 0.5; } return s; }
`;

/* The disk, in its own plane: hottest at the inner edge and fading out,
   streaked by turbulence that turns faster inside than out. */
const DISK_FRAG = /* glsl */ `
  ${NOISE}
  uniform float uTime;
  uniform float uInner;
  uniform float uOuter;
  uniform float uBoost;
  varying vec2 vPos;
  void main() {
    float r = length(vPos);
    float a = atan(vPos.y, vPos.x);
    float t = (r - uInner) / (uOuter - uInner);
    if (t < 0.0 || t > 1.0) discard;
    float spin = uTime * (0.9 / (0.3 + t * 2.0));
    float streak = fbm(vec2(a * 3.0 + spin, r * 1.6));
    float heat = pow(1.0 - t, 1.8);
    // the side turning toward the camera is brighter
    float doppler = 0.55 + 0.45 * cos(a + 1.2);
    vec3 hot = vec3(1.0, 0.97, 0.9);
    vec3 warm = vec3(1.0, 0.62, 0.25);
    vec3 cool = vec3(0.55, 0.2, 0.08);
    vec3 col = mix(cool, mix(warm, hot, heat), heat + 0.2);
    float alpha = heat * (0.45 + 0.75 * streak) * doppler * smoothstep(0.0, 0.06, t) * uBoost;
    gl_FragColor = vec4(col * (1.0 + heat * 1.4), alpha);
    #include <colorspace_fragment>
  }
`;

/* The far half of the disk, bent up over the horizon: a ring facing the
   camera, bright along its top and bottom arcs and dim at the sides. */
const ARC_FRAG = /* glsl */ `
  ${NOISE}
  uniform float uTime;
  uniform float uBoost;
  varying vec2 vPos;
  void main() {
    float r = length(vPos);
    float a = atan(vPos.y, vPos.x);
    float inner = ${(R * 1.04).toFixed(3)};
    float outer = ${(R * 1.9).toFixed(3)};
    float t = (r - inner) / (outer - inner);
    if (t < 0.0 || t > 1.0) discard;
    float arcs = pow(abs(sin(a)), 1.6);
    float streak = fbm(vec2(a * 4.0 - uTime * 0.6, r * 2.0));
    float heat = pow(1.0 - t, 2.4);
    vec3 col = mix(vec3(1.0, 0.6, 0.25), vec3(1.0, 0.96, 0.88), heat);
    float alpha = heat * arcs * (0.5 + 0.6 * streak) * uBoost;
    gl_FragColor = vec4(col * 1.3, alpha);
    #include <colorspace_fragment>
  }
`;

const RING_FRAG = /* glsl */ `
  uniform float uBoost;
  varying vec2 vPos;
  void main() {
    float r = length(vPos);
    float d = abs(r - ${(R * 1.02).toFixed(3)});
    float a = exp(-d * d * 900.0) * uBoost;
    gl_FragColor = vec4(vec3(1.0, 0.95, 0.85), a);
    #include <colorspace_fragment>
  }
`;

/** dust spiralling in, each speck on its own clock */
function Inflow() {
  const ref = useRef<THREE.Points>(null);
  const N = 1600;
  const { geometry, material, orbits } = useMemo(() => {
    const rand = mulberry32(31);
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(N * 3);
    const size = new Float32Array(N);
    const alpha = new Float32Array(N);
    const seed = new Float32Array(N);
    const o = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      o[i * 3] = rand() * Math.PI * 2; // angle
      o[i * 3 + 1] = rand(); // phase through the fall
      o[i * 3 + 2] = (rand() - 0.5) * 0.6; // height off the plane
      size[i] = 1 + rand() * 2;
      alpha[i] = 0.3 + rand() * 0.6;
      seed[i] = rand();
    }
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    geo.setAttribute("aAlpha", new THREE.BufferAttribute(alpha, 1));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    return { geometry: geo, material: speckMaterial(new THREE.Color("#ffd9a8"), 0.3), orbits: o };
  }, []);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  useFrame((state) => {
    const pts = ref.current;
    if (!pts || flight.chapter !== "horizon") return;
    const t = state.clock.elapsedTime;
    const pos = pts.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < N; i++) {
      const ph = (orbits[i * 3 + 1] + t * 0.05) % 1;
      const r = R * 1.1 + (1 - ph) * 16;
      const a = orbits[i * 3] + t * (2.4 / r) + ph * 6;
      pos.setXYZ(i, Math.cos(a) * r, orbits[i * 3 + 2] * r * 0.08, Math.sin(a) * r);
    }
    pos.needsUpdate = true;
    (pts.material as THREE.ShaderMaterial).uniforms.uTime.value = t;
  });
  return <points ref={ref} geometry={geometry} material={material} frustumCulled={false} raycast={() => null} />;
}

export function BlackHole() {
  const root = useRef<THREE.Group>(null);
  const tilt = useRef<THREE.Group>(null);
  const disk = useRef<THREE.ShaderMaterial>(null);
  const arc = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);

  const diskU = useMemo(() => ({ uTime: { value: 0 }, uInner: { value: R * 1.35 }, uOuter: { value: R * 4.6 }, uBoost: { value: 1 } }), []);
  const arcU = useMemo(() => ({ uTime: { value: 0 }, uBoost: { value: 1 } }), []);
  const ringU = useMemo(() => ({ uBoost: { value: 1 } }), []);

  useFrame((state) => {
    const on = flight.chapter === "horizon";
    if (root.current) root.current.visible = on;
    if (!on) return;
    const t = state.clock.elapsedTime;
    // falling in, everything turns faster and burns brighter
    const fall = flight.hole;
    const boost = 1 + fall * 1.4;
    if (disk.current) {
      disk.current.uniforms.uTime.value = t * (1 + fall * 3);
      disk.current.uniforms.uBoost.value = boost;
    }
    // the lensed arc and photon ring always face the camera
    for (const m of [arc.current, ring.current]) {
      if (!m) continue;
      m.quaternion.copy(state.camera.quaternion);
      const mat = m.material as THREE.ShaderMaterial;
      if (mat.uniforms.uTime) mat.uniforms.uTime.value = t;
      mat.uniforms.uBoost.value = boost;
    }
    if (tilt.current) tilt.current.rotation.z = Math.sin(t * 0.1) * 0.04;
  });

  return (
    <group ref={root} position={HOLE_CENTER} visible={false}>
      {/* the horizon: pure black, and it hides what is behind it */}
      <mesh renderOrder={2} raycast={() => null}>
        <sphereGeometry args={[R, 64, 64]} />
        {/* both sides, so falling through it is black all round */}
        <meshBasicMaterial color="#000000" side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={arc} renderOrder={1} raycast={() => null}>
        <planeGeometry args={[R * 4, R * 4]} />
        <shaderMaterial vertexShader={DISK_VERT} fragmentShader={ARC_FRAG} uniforms={arcU} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
      <mesh ref={ring} renderOrder={3} raycast={() => null}>
        <planeGeometry args={[R * 2.4, R * 2.4]} />
        <shaderMaterial vertexShader={DISK_VERT} fragmentShader={RING_FRAG} uniforms={ringU} transparent depthWrite={false} depthTest={false} blending={THREE.AdditiveBlending} />
      </mesh>
      <group ref={tilt} rotation={[-Math.PI / 2 + 0.16, 0, 0]}>
        {/* the disk, nearly edge-on */}
        <mesh renderOrder={4} raycast={() => null}>
          <ringGeometry args={[R * 1.35, R * 4.6, 160, 1]} />
          <shaderMaterial
            ref={disk}
            vertexShader={DISK_VERT}
            fragmentShader={DISK_FRAG}
            uniforms={diskU}
            transparent
            depthWrite={false}
            side={THREE.DoubleSide}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      </group>
      <group rotation={[0.16, 0, 0]}>
        <Inflow />
      </group>
    </group>
  );
}
