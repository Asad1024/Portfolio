"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { flight, novaMorph, NOVA, smoothstep } from "@/lib/flight";
import { Sun, glowTexture, mulberry32 } from "./solar-system";

/* ── supernova ──────────────────────────────────────────────────────────────
   Capabilities, as one event. A star waits at the end of a warp; scrolling
   collapses it to a point, it detonates, and the dust it throws out does not
   drift away: it gathers into the shape of each kind of work in turn.

     1  AI systems            a neural network, layer to layer
     2  Multi-tenant SaaS     the stack, slab on slab, database to screen
     3  Payments & infra      a card, chip and number
     4  Desktop & mobile      a window and a phone on the same API

   Every particle carries its place in all five arrangements (the burst and
   the four shapes) as attributes, and the vertex shader moves it between
   them, so the whole morph is one draw call and costs the CPU nothing. Each
   particle leaves a beat late or early and swings out a little on the way,
   so the dust flows from one shape into the next instead of sliding. */

export const NOVA_CENTER = new THREE.Vector3(0, 0, -900);
export const NOVA_COLORS = ["#22d3ee", "#818cf8", "#f59e0b", "#34d399"];

const N = typeof window !== "undefined" && window.innerWidth < 768 ? 4200 : 7000;

type Pts = Float32Array;

function sampler(seed: number) {
  const r = mulberry32(seed);
  return { r, g: () => r() + r() - 1 };
}

/** points spaced evenly along a list of segments, each segment getting its
    share by length: even spacing is what makes a line of dust read as a
    clean line rather than a scatter */
function onSegments(out: Pts, from: number, count: number, segs: [THREE.Vector3, THREE.Vector3][], jitter: number, seed: number) {
  const { g } = sampler(seed);
  const lens = segs.map(([a, b]) => a.distanceTo(b));
  const total = lens.reduce((s, l) => s + l, 0);
  let i = 0;
  const put = (a: THREE.Vector3, b: THREE.Vector3, t: number) => {
    const j = (from + i++) * 3;
    out[j] = a.x + (b.x - a.x) * t + g() * jitter;
    out[j + 1] = a.y + (b.y - a.y) * t + g() * jitter;
    out[j + 2] = a.z + (b.z - a.z) * t + g() * jitter;
  };
  segs.forEach(([a, b], k) => {
    const n = k === segs.length - 1 ? count - i : Math.round((count * lens[k]) / total);
    for (let m = 0; m < n && i < count; m++) put(a, b, (m + 0.5) / n);
  });
  // rounding can leave a few over: they go round the first segment again
  for (let m = 0; i < count; m++) put(segs[0][0], segs[0][1], ((m * 0.618) % 1 + 1) % 1);
}

/** points spread evenly over the surface of small spheres (a Fibonacci
    lattice), so each node is a crisp bead rather than a fuzzy clump */
function onSpheres(out: Pts, from: number, count: number, centres: THREE.Vector3[], radius: number) {
  const per = Math.ceil(count / centres.length);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const c = centres[i % centres.length];
    const m = Math.floor(i / centres.length);
    const y = 1 - ((m + 0.5) / per) * 2;
    const r = Math.sqrt(1 - y * y);
    const a = m * golden;
    const j = (from + i) * 3;
    out[j] = c.x + Math.cos(a) * r * radius;
    out[j + 1] = c.y + y * radius;
    out[j + 2] = c.z + Math.sin(a) * r * radius;
  }
}

/** the outline (and some fill) of a rounded rectangle in a plane */
function rectSegs(cx: number, cy: number, z: number, w: number, h: number, rad: number) {
  const segs: [THREE.Vector3, THREE.Vector3][] = [];
  const pts: THREE.Vector3[] = [];
  const corners = [
    [cx + w / 2 - rad, cy + h / 2 - rad, 0],
    [cx - w / 2 + rad, cy + h / 2 - rad, Math.PI / 2],
    [cx - w / 2 + rad, cy - h / 2 + rad, Math.PI],
    [cx + w / 2 - rad, cy - h / 2 + rad, Math.PI * 1.5],
  ];
  for (const [x, y, a0] of corners)
    for (let k = 0; k <= 6; k++) {
      const a = a0 + (k / 6) * (Math.PI / 2);
      pts.push(new THREE.Vector3(x + Math.cos(a) * rad, y + Math.sin(a) * rad, z));
    }
  for (let i = 0; i < pts.length; i++) segs.push([pts[i], pts[(i + 1) % pts.length]]);
  return segs;
}

const V = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);

function buildShapes() {
  const burst = new Float32Array(N * 3);
  const shapes = [0, 1, 2, 3].map(() => new Float32Array(N * 3));

  // the burst: a thick shell, thinning outward
  {
    const { r } = sampler(11);
    for (let i = 0; i < N; i++) {
      const u = r() * 2 - 1;
      const a = r() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      const rr = 7 + Math.pow(r(), 2.2) * 9;
      burst[i * 3] = Math.cos(a) * s * rr;
      burst[i * 3 + 1] = Math.sin(a) * s * rr;
      burst[i * 3 + 2] = u * rr;
    }
  }

  // 1 · a neural network: four layers of nodes, every node wired to the next
  // layer, laid out flat and evenly so it reads as a diagram, not a tangle
  {
    const layers = [3, 5, 5, 2];
    const nodes = layers.map((n, li) => Array.from({ length: n }, (_, k) => V(-5.2 + li * 4.0, (k - (n - 1) / 2) * 2.1, 0)));
    const segs: [THREE.Vector3, THREE.Vector3][] = [];
    // wires run from the edge of one bead to the edge of the next
    const R = 0.42;
    for (let l = 0; l < nodes.length - 1; l++)
      for (const a of nodes[l])
        for (const b of nodes[l + 1]) {
          const dir = b.clone().sub(a).normalize().multiplyScalar(R + 0.12);
          segs.push([a.clone().add(dir), b.clone().sub(dir)]);
        }
    const nNodes = Math.floor(N * 0.3);
    onSpheres(shapes[0], 0, nNodes, nodes.flat(), R);
    onSegments(shapes[0], nNodes, N - nNodes, segs, 0.012, 22);
    const m = new THREE.Matrix4().makeRotationY(-0.28);
    const v = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      v.fromArray(shapes[0], i * 3).applyMatrix4(m);
      v.toArray(shapes[0], i * 3);
    }
  }

  // 2 · the stack: three slabs, tilted toward the camera, database to screen
  {
    const segs: [THREE.Vector3, THREE.Vector3][] = [];
    const slab = (y: number, w: number, d: number) => {
      const c = [V(-w, y, -d), V(w, y, -d), V(w, y, d), V(-w, y, d)];
      const top = c.map((p) => p.clone().setY(y + 0.7));
      for (let i = 0; i < 4; i++) {
        segs.push([c[i], c[(i + 1) % 4]], [top[i], top[(i + 1) % 4]], [c[i], top[i]]);
      }
      // a grid on the top face, so each slab reads as a surface
      for (let k = 1; k < 5; k++) {
        const x = -w + (2 * w * k) / 5;
        segs.push([V(x, y + 0.7, -d), V(x, y + 0.7, d)]);
      }
    };
    slab(-3.4, 5, 3.2);
    slab(-0.6, 4.4, 2.8);
    slab(2.2, 3.8, 2.4);
    onSegments(shapes[1], 0, N, segs, 0.012, 31);
    // tip it toward the viewer so the faces open up
    const m = new THREE.Matrix4().makeRotationX(0.42).multiply(new THREE.Matrix4().makeRotationY(-0.5));
    const v = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      v.fromArray(shapes[1], i * 3).applyMatrix4(m);
      v.toArray(shapes[1], i * 3);
    }
  }

  // 3 · a card: rounded outline, a chip, a stripe of number groups, a contactless mark
  {
    const segs = rectSegs(0, 0, 0, 12, 7.6, 0.7);
    const chip = rectSegs(-3.6, 0.9, 0, 2, 1.5, 0.25);
    chip.push([V(-4.6, 0.9), V(-2.6, 0.9)], [V(-3.6, 0.15), V(-3.6, 1.65)]);
    const outline = Math.floor(N * 0.42);
    onSegments(shapes[2], 0, outline, segs, 0.01, 41);
    const chipN = Math.floor(N * 0.14);
    onSegments(shapes[2], outline, chipN, chip, 0.01, 42);
    // the number, four groups of four
    const digits: THREE.Vector3[] = [];
    for (let g = 0; g < 4; g++) for (let d = 0; d < 4; d++) digits.push(V(-4.8 + g * 2.6 + d * 0.5, -1.6));
    const digN = Math.floor(N * 0.16);
    onSpheres(shapes[2], outline + chipN, digN, digits, 0.13);
    // contactless waves, top right
    const waves: [THREE.Vector3, THREE.Vector3][] = [];
    for (let w = 0; w < 3; w++) {
      const rad = 0.5 + w * 0.45;
      for (let k = 0; k < 8; k++) {
        const a0 = -0.8 + (k / 8) * 1.6;
        const a1 = -0.8 + ((k + 1) / 8) * 1.6;
        waves.push([V(3.6 + Math.cos(a0) * rad, 1.8 + Math.sin(a0) * rad), V(3.6 + Math.cos(a1) * rad, 1.8 + Math.sin(a1) * rad)]);
      }
    }
    const rest = N - outline - chipN - digN;
    const waveN = Math.floor(rest * 0.55);
    onSegments(shapes[2], outline + chipN + digN, waveN, waves, 0.01, 44);
    // the cardholder's line and the expiry, as two short rules
    onSegments(shapes[2], outline + chipN + digN + waveN, N - outline - chipN - digN - waveN, [
      [V(-4.8, -2.7), V(-0.6, -2.7)],
      [V(1.6, -2.7), V(3.2, -2.7)],
    ], 0.01, 45);
    const m = new THREE.Matrix4().makeRotationY(-0.35).multiply(new THREE.Matrix4().makeRotationX(0.2));
    const v = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      v.fromArray(shapes[2], i * 3).applyMatrix4(m);
      v.toArray(shapes[2], i * 3);
    }
  }

  // 4 · a desktop window and a phone, side by side
  {
    const win = rectSegs(-1.8, 0.4, 0, 10, 7, 0.4);
    win.push([V(-6.8, 2.9), V(3.2, 2.9)]);
    // panes inside the window
    win.push(...rectSegs(-4.6, -0.4, 0, 3.2, 5.2, 0.2), ...rectSegs(0, 0.6, 0, 5.4, 3, 0.2), ...rectSegs(0, -2.1, 0, 5.4, 1.6, 0.2));
    const phone = rectSegs(5.4, -1, 1.2, 3.2, 6, 0.55);
    phone.push([V(4.9, 1.6, 1.2), V(5.9, 1.6, 1.2)]);
    phone.push(...rectSegs(5.4, -0.6, 1.2, 2.4, 3.4, 0.2));
    const dots = [V(-6.3, 3.3), V(-5.8, 3.3), V(-5.3, 3.3)];
    const a = Math.floor(N * 0.62);
    onSegments(shapes[3], 0, a, win, 0.01, 51);
    const b = Math.floor(N * 0.3);
    onSegments(shapes[3], a, b, phone, 0.01, 52);
    onSpheres(shapes[3], a + b, N - a - b, dots, 0.14);
    const m = new THREE.Matrix4().makeRotationY(-0.3);
    const v = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      v.fromArray(shapes[3], i * 3).applyMatrix4(m);
      v.toArray(shapes[3], i * 3);
    }
  }

  return { burst, shapes };
}

const VERT = /* glsl */ `
  attribute vec3 aBurst;
  attribute vec3 aS1;
  attribute vec3 aS2;
  attribute vec3 aS3;
  attribute vec3 aS4;
  attribute float aSeed;
  uniform float uMorph;
  uniform float uExplode;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uSize;
  // the cursor, on the screen (-1..1 both ways), and how hard it pushes
  uniform vec2 uPointer;
  uniform float uPush;
  uniform float uAspect;
  varying float vAlpha;
  varying float vMix;

  vec3 shapeAt(float k) {
    if (k < 0.5) return aBurst;
    if (k < 1.5) return aS1;
    if (k < 2.5) return aS2;
    if (k < 3.5) return aS3;
    return aS4;
  }

  void main() {
    // each particle leaves a little early or late, so the dust flows
    float lo = min(floor(uMorph), 4.0);
    float fr = uMorph - lo;
    float f = lo >= 4.0 ? 0.0 : smoothstep(0.0, 1.0, clamp((fr - aSeed * 0.3) / 0.7, 0.0, 1.0));
    vec3 a = shapeAt(lo);
    vec3 b = shapeAt(min(lo + 1.0, 4.0));
    vec3 p = mix(a, b, f);
    // swing out on the way between shapes
    float swing = sin(f * 3.14159);
    p += normalize(vec3(sin(aSeed * 91.0), cos(aSeed * 47.0), sin(aSeed * 13.0))) * swing * (1.5 + aSeed * 2.5);

    // the explosion throws everything out of the centre
    float e = uExplode;
    float thrown = 1.0 - pow(1.0 - clamp(e * (0.8 + aSeed * 0.4), 0.0, 1.0), 3.0);
    p = mix(vec3(0.0), p, thrown);

    // a slow shimmer, so a held shape is alive (small: a held shape stays crisp)
    p += vec3(sin(uTime * 0.9 + aSeed * 40.0), cos(uTime * 0.7 + aSeed * 30.0), sin(uTime * 0.8 + aSeed * 20.0)) * 0.015;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    // the cursor parts the dust: grains near it are pushed out of its way,
    // turning a little as they go, and flow back when it moves on. Done on
    // the screen, so it follows the pointer exactly whatever the camera does
    vec2 ndc = gl_Position.xy / gl_Position.w;
    vec2 d = (ndc - uPointer) * vec2(uAspect, 1.0);
    float r = length(d);
    float near = exp(-r * r / 0.024) * uPush;
    vec2 dir = r > 1e-4 ? d / r : vec2(0.0);
    vec2 off = (dir * (0.1 + 0.05 * aSeed) + vec2(-dir.y, dir.x) * 0.05 * (aSeed - 0.5)) * near;
    gl_Position.xy = (ndc + off / vec2(uAspect, 1.0)) * gl_Position.w;
    // near-uniform dots: a crisp shape wants every grain about the same size
    gl_PointSize = max(1.5, uSize * uPixelRatio * (0.85 + aSeed * 0.3) * (52.0 / -mv.z));
    vAlpha = (0.55 + 0.45 * aSeed) * smoothstep(0.0, 0.15, e) * (1.0 + 0.7 * near);
    vMix = aSeed;
  }
`;

const FRAG = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uHeat;
  varying float vAlpha;
  varying float vMix;
  void main() {
    // a crisp round grain with a short soft edge, not a blur
    float d = length(gl_PointCoord - 0.5);
    float core = 1.0 - smoothstep(0.24, 0.5, d);
    float a = core * core * vAlpha;
    if (a < 0.003) discard;
    vec3 col = mix(uColorA, uColorB, vMix * vMix * 0.45);
    // white-hot just after the blast, cooling into colour
    col = mix(col, vec3(1.0, 0.97, 0.9), uHeat);
    gl_FragColor = vec4(col, a);
    #include <colorspace_fragment>
  }
`;

const tint = NOVA_COLORS.map((c) => new THREE.Color(c));
const WHITE = new THREE.Color("#ffffff");

export function Supernova({ behind }: { behind: () => boolean }) {
  const root = useRef<THREE.Group>(null);
  const cloud = useRef<THREE.Points>(null);
  const star = useRef<THREE.Group>(null);
  const halo = useRef<THREE.Sprite>(null);
  const flash = useRef<THREE.Sprite>(null);
  const ring = useRef<THREE.Mesh>(null);

  const { geometry, material } = useMemo(() => {
    const { burst, shapes } = buildShapes();
    const geo = new THREE.BufferGeometry();
    const seed = new Float32Array(N);
    const r = mulberry32(5);
    for (let i = 0; i < N; i++) seed[i] = r();
    // position is required by three; the shader reads the five arrangements
    geo.setAttribute("position", new THREE.BufferAttribute(burst, 3));
    geo.setAttribute("aBurst", new THREE.BufferAttribute(burst, 3));
    shapes.forEach((s, i) => geo.setAttribute(`aS${i + 1}`, new THREE.BufferAttribute(s, 3)));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 30);
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uMorph: { value: 0 },
        uExplode: { value: 0 },
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 1.75) },
        uSize: { value: 1.8 },
        uColorA: { value: tint[0].clone() },
        uColorB: { value: new THREE.Color("#ffffff") },
        uHeat: { value: 1 },
        uPointer: { value: new THREE.Vector2(9, 9) },
        uPush: { value: 0 },
        uAspect: { value: 1 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return { geometry: geo, material: mat };
  }, []);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  const glow = useMemo(() => glowTexture("#fff1cf"), []);
  const blue = useMemo(() => glowTexture("#9be8ff"), []);
  useEffect(
    () => () => {
      glow?.dispose();
      blue?.dispose();
    },
    [glow, blue],
  );

  const colA = useRef(new THREE.Color());
  /** the cursor on the screen, and when it last moved */
  const cursor = useRef({ x: 9, y: 9, at: -1e9 });
  useEffect(() => {
    // a mouse only: a finger dragging the page is scrolling, not pointing
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const c = cursor.current;
      c.x = (e.clientX / window.innerWidth) * 2 - 1;
      c.y = 1 - (e.clientY / window.innerHeight) * 2;
      c.at = performance.now();
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const nova = flight.nova;
    const on = flight.chapter === "supernova";
    if (root.current) root.current.visible = on;
    if (!on) return;

    // the star: whole, then collapsing to a hot point, then gone in the flash
    const c = smoothstep(NOVA.collapse[0], NOVA.collapse[1], nova);
    const e = smoothstep(NOVA.explode[0], NOVA.explode[1], nova);
    const starScale = Math.max(0.001, (1 - c * 0.92) * (1 - smoothstep(0.24, 0.3, nova)));
    if (star.current) {
      star.current.scale.setScalar(starScale * 1.6 * (1 + Math.sin(t * 9) * 0.03 * c));
      star.current.visible = starScale > 0.002;
    }
    if (halo.current) halo.current.scale.setScalar(Math.max(0.001, starScale * 26 * (1 + c * 0.6)));
    // the flash: one beat of white that fills the frame and falls away
    const f = smoothstep(0.22, 0.3, nova) * (1 - smoothstep(0.3, 0.6, nova));
    if (flash.current) {
      flash.current.scale.setScalar(10 + f * 140);
      (flash.current.material as THREE.SpriteMaterial).opacity = f;
    }
    // a shock ring rolling out with the blast
    if (ring.current) {
      ring.current.scale.setScalar(0.5 + e * 30);
      (ring.current.material as THREE.MeshBasicMaterial).opacity = (1 - e) * smoothstep(0.24, 0.3, nova) * 0.45;
    }

    const morph = novaMorph(nova);
    const mat = cloud.current?.material as THREE.ShaderMaterial | undefined;
    if (!mat) return;
    const u = mat.uniforms;
    u.uMorph.value = morph;
    u.uExplode.value = e;
    u.uTime.value = t;
    u.uHeat.value = 1 - smoothstep(0.3, 1.0, nova);
    // the dust takes each shape's colour as it arrives
    const k = Math.max(0, morph - 1);
    const lo = Math.floor(k);
    const c0 = colA.current;
    c0.copy(tint[Math.min(3, lo)]).lerp(tint[Math.min(3, lo + 1)], k - lo);
    if (morph < 1) c0.copy(tint[0]).lerp(WHITE, 1 - morph);
    u.uColorA.value.copy(c0);
    u.uSize.value = behind() ? 1.5 : 1.8;
    // the cursor parts a formed shape, while it moves and a moment after
    const cur = cursor.current;
    const live = morph >= 1 && !behind() && performance.now() - cur.at < 1400 ? 1 : 0;
    u.uPush.value += (live - u.uPush.value) * 0.08;
    u.uPointer.value.set(cur.x, cur.y);
    u.uAspect.value = state.size.width / Math.max(1, state.size.height);

    // the whole cloud turns slowly, tipped by the pointer through the rig
    if (cloud.current) {
      cloud.current.rotation.y = Math.sin(t * 0.18) * 0.35;
      cloud.current.rotation.x = Math.sin(t * 0.13) * 0.12;
    }
  });

  return (
    <group ref={root} position={NOVA_CENTER} visible={false}>
      {/* the star: the same living photosphere as the system's own sun */}
      <group ref={star}>
        <Sun color="#7fe9ff" live={() => flight.chapter === "supernova"} />
      </group>
      {blue && (
        <sprite ref={halo} raycast={() => null}>
          <spriteMaterial map={blue} transparent opacity={0.6} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
        </sprite>
      )}
      {glow && (
        <sprite ref={flash} raycast={() => null}>
          <spriteMaterial map={glow} transparent opacity={0} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
        </sprite>
      )}
      <mesh ref={ring} rotation={[-Math.PI / 2 + 0.3, 0, 0]} raycast={() => null}>
        <ringGeometry args={[0.985, 1, 128]} />
        <meshBasicMaterial color="#e8fbff" transparent opacity={0} side={THREE.DoubleSide} forceSinglePass depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
      <points ref={cloud} geometry={geometry} material={material} frustumCulled={false} raycast={() => null} />
    </group>
  );
}
