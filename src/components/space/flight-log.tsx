"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { experience } from "@/lib/data";
import { flight, STATION_COORDS, STATIONS } from "@/lib/flight";
import { loadTexture } from "./texture-load";
import { RELIEF_B64, RELIEF_BOUNDS, RELIEF_H, RELIEF_MAX_M, RELIEF_W } from "@/lib/relief";

/* ── flight log ─────────────────────────────────────────────────────────────
   Experience, as a flight over the real ground it happened on: Lahore, then
   Islamabad, then Dubai, from the Karakoram down across the Gulf. The land is the
   real relief (open elevation data, raised ten times so the mountains read
   from this high) dressed in real cloud-free satellite imagery (Sentinel-2
   cloudless by EOX, from Copernicus data), graded a step toward the night
   around it and lit by its own slopes.

   The route flies between the cities as a raised arc, the way a flight path
   is drawn: a short hop to Islamabad and a long haul to Dubai. Behind the
   pin it is lit; ahead of it, a dotted plan. On the long leg the camera
   climbs and pulls back, the way a globe flies you from one city to another.

   The heights are one function, in JS, read from the baked grid; the ground's
   vertices are lifted by it once when the mesh is built, so the route and the
   pin sit on exactly the ground that is drawn. */

export const LOG_CENTER = new THREE.Vector3(0, 0, -1800);

/* ── where things are ────────────────────────────────────────────────────── */

const B = RELIEF_BOUNDS;
const MID_LAT = (B.lat0 + B.lat1) / 2;
const MID_LON = (B.lon0 + B.lon1) / 2;
const KM_PER_DEG = 111.32;
/** the world is this wide, west to east (about 14 scene units a degree) */
const SIZE_X = 408;
/** scene units per kilometre on the ground */
const PER_KM = SIZE_X / ((B.lon1 - B.lon0) * KM_PER_DEG * Math.cos((MID_LAT * Math.PI) / 180));
/** and this deep, north to south */
const SIZE_Z = (B.lat1 - B.lat0) * KM_PER_DEG * PER_KM;
/** how much the relief is raised, so mountains read from flight height */
const EXAGGERATE = 10;

/** a place on the earth, in the world's own coordinates (north is -z) */
export const toWorld = (lat: number, lon: number): [number, number] => [
  ((lon - MID_LON) / (B.lon1 - B.lon0)) * SIZE_X,
  -((lat - MID_LAT) / (B.lat1 - B.lat0)) * SIZE_Z,
];

/** where the opening shot looks: the middle of the UAE and Pakistan together */
export const OVERVIEW_AT = (() => {
  const [x, z] = toWorld(29.3, 64.7);
  return new THREE.Vector3(x, 0, z);
})();

/** the roles, newest first (as the data lists them): the flight starts
 *  with the current role and travels back through the earlier ones */
export const stations = experience;

/* ── height ──────────────────────────────────────────────────────────────── */

const relief = (() => {
  const bin = typeof atob === "function" ? atob(RELIEF_B64) : "";
  const out = new Float32Array(RELIEF_W * RELIEF_H);
  for (let i = 0; i < out.length && i < bin.length; i++) {
    const q = bin.charCodeAt(i) / 255;
    out[i] = q * q * RELIEF_MAX_M;
  }
  return out;
})();
const sample = (gx: number, gy: number) => {
  const x = Math.min(RELIEF_W - 1, Math.max(0, gx));
  const y = Math.min(RELIEF_H - 1, Math.max(0, gy));
  return relief[y * RELIEF_W + x];
};
/** the ground's height in scene units at world x, z (0 is sea level) */
export function terrainHeight(x: number, z: number) {
  const gx = (x / SIZE_X + 0.5) * RELIEF_W - 0.5;
  const gy = (z / SIZE_Z + 0.5) * RELIEF_H - 0.5;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const fx = gx - ix;
  const fy = gy - iy;
  const a = sample(ix, iy);
  const b = sample(ix + 1, iy);
  const c = sample(ix, iy + 1);
  const d = sample(ix + 1, iy + 1);
  const m = a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  return (m / 1000) * PER_KM * EXAGGERATE;
}

/* ── the route ───────────────────────────────────────────────────────────── */

/** how far above the surface the route and the pin sit */
const LIFT = 0.35;
const surface = (x: number, z: number) => Math.max(terrainHeight(x, z), 0);

/** station positions on the ground, in the world's own coordinates */
const GROUND = STATION_COORDS.map(({ lat, lon }) => toWorld(lat, lon));
export const stationPoints = GROUND.map(([x, z]) => new THREE.Vector3(x, surface(x, z), z));

/** each leg's length on the ground, in scene units */
export const legLengths = GROUND.slice(1).map(([x, z], i) => Math.hypot(x - GROUND[i][0], z - GROUND[i][1]));

/** The route, flown: each leg is a raised arc over the ground, highest at
    its middle and higher the longer it is. Every leg has the same number of
    points, so station k sits exactly at getPoint(k / (STATIONS - 1)); the
    long leg is simply flown faster. */
const PER_LEG = 90;
export const route = (() => {
  const pts: THREE.Vector3[] = [];
  for (let k = 0; k < GROUND.length - 1; k++) {
    const [x0, z0] = GROUND[k];
    const [x1, z1] = GROUND[k + 1];
    const arc = legLengths[k] * 0.07;
    for (let i = k === 0 ? 0 : 1; i <= PER_LEG; i++) {
      const s = i / PER_LEG;
      const x = x0 + (x1 - x0) * s;
      const z = z0 + (z1 - z0) * s;
      // clear of the ground under it, with a little room to spare
      let ground = 0;
      for (let j = -3; j <= 3; j++) {
        const sj = Math.min(1, Math.max(0, s + j / (PER_LEG * 2)));
        ground = Math.max(ground, surface(x0 + (x1 - x0) * sj, z0 + (z1 - z0) * sj));
      }
      const ends = Math.min(1, Math.min(s, 1 - s) * 8);
      const base = surface(x, z) * (1 - ends) + ground * ends;
      pts.push(new THREE.Vector3(x, base + LIFT + Math.sin(Math.PI * s) * arc, z));
    }
  }
  return new THREE.CatmullRomCurve3(pts, false, "centripetal");
})();

export const logParam = (log: number) => Math.min(1, Math.max(0, log / (STATIONS - 1)));

/** how far along the drawn route (by length) a getPoint parameter falls */
const ROUTE_LENGTHS = route.getLengths(1200);
const arcOf = (t: number) => {
  const f = t * 1200;
  const i = Math.min(1199, Math.floor(f));
  const l = ROUTE_LENGTHS[i] + (ROUTE_LENGTHS[i + 1] - ROUTE_LENGTHS[i]) * (f - i);
  return l / ROUTE_LENGTHS[1200];
};

/* ── ground ──────────────────────────────────────────────────────────────── */

const GROUND_VERT = /* glsl */ `
  attribute float aH;
  varying float vH;
  varying vec3 vWorld;
  varying vec3 vN;
  varying vec2 vUv;
  void main() {
    vH = aH;
    vN = normal;
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const GROUND_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uReady;
  // sharper pictures of the ground around each city, laid over the regional one
  uniform sampler2D uP0;
  uniform sampler2D uP1;
  uniform sampler2D uP2;
  uniform vec4 uR0;
  uniform vec4 uR1;
  uniform vec4 uR2;
  uniform vec3 uPOn;
  // borders: r Pakistan's and the UAE's area (soft), g their borders,
  // b the neighbours' borders
  uniform sampler2D uBorders;
  uniform float uBordersOn;
  // 1 while the camera is high over the whole country, 0 down at a city
  uniform float uOverview;
  uniform vec3 uLine;
  uniform float uTime;
  varying float vH;
  varying vec3 vWorld;
  varying vec3 vN;
  varying vec2 vUv;

  vec3 overlay(vec3 col, sampler2D t, vec4 r, float on) {
    vec2 q = (vUv - r.xy) / (r.zw - r.xy);
    // feathered in from its edges, so the sharper ground fades into the rest
    vec2 e = smoothstep(vec2(0.0), vec2(0.22), q) * smoothstep(vec2(1.0), vec2(0.78), q);
    float w = on * e.x * e.y;
    return w > 0.0 ? mix(col, texture2D(t, clamp(q, 0.0, 1.0)).rgb, w) : col;
  }

  void main() {
    float sea = 1.0 - step(0.0005, vH);
    vec3 n = normalize(vN);
    // the sun low in the north-west, as on a relief map
    float lit = clamp(dot(n, normalize(vec3(-0.5, 0.62, -0.6))), 0.0, 1.0);

    // the ground as it is from orbit, a step darker and cooler for the night
    vec3 photo = texture2D(uMap, vUv).rgb;
    photo = overlay(photo, uP0, uR0, uPOn.x);
    photo = overlay(photo, uP1, uR1, uPOn.y);
    photo = overlay(photo, uP2, uR2, uPOn.z);
    float L = dot(photo, vec3(0.2126, 0.7152, 0.0722));
    photo = mix(vec3(L), photo, 0.82);
    photo *= vec3(0.86, 0.94, 1.04) * 0.82;
    // open water: the source stitches its sea from many passes, in blocks of
    // slightly different blue; most of that is pulled toward one deep water,
    // keeping a little of the picture so the shallows still show
    vec3 deep = vec3(0.012, 0.045, 0.085);
    photo = mix(photo, deep + photo * 0.35, sea * 0.75);
    // before the picture arrives, a plain dark relief
    vec3 base = mix(vec3(0.03, 0.045, 0.06), vec3(0.004, 0.018, 0.04), sea);
    vec3 col = mix(base, photo, uReady);

    // the slopes modelled by the light, the sea left flat
    col *= mix(0.45 + 0.95 * lit, 1.0, sea);

    // the map: Pakistan and the UAE lit, the neighbours and the sea a step
    // back (the sea's mosaic seams hide in the dark), borders drawn
    vec3 bd = texture2D(uBorders, vUv).rgb * uBordersOn;
    float ov = uOverview;
    col *= mix(1.0, 0.36 + 0.64 * bd.r, ov * 0.9);
    col += vec3(0.03, 0.1, 0.13) * bd.r * ov;
    col = mix(col, vec3(0.012, 0.03, 0.05), sea * ov * 0.85);
    // drawn for the whole-country view; down at a city they are only a hint
    col += vec3(0.4, 0.88, 1.0) * (bd.g * (0.06 + 0.69 * ov) + bd.b * (0.02 + 0.26 * ov));
    // a faint sheen drifting on the water: broad and soft, since on water
    // this dark even a small, close-set ripple drew the sea in stripes
    col += uLine * sea * 0.005 * (0.5 + 0.5 * sin(vWorld.x * 0.045 + vWorld.z * 0.03 + uTime * 0.25));

    // atmosphere: far ground goes into a blue haze, then into the dark
    float dist = length(vWorld.xz - cameraPosition.xz) / (1.0 + ov * 2.0);
    col = mix(col, vec3(0.05, 0.09, 0.14), smoothstep(70.0, 190.0, dist) * 0.6);
    float fog = smoothstep(260.0, 120.0, dist);
    // the edges of the map fall away into the dark, like a globe's horizon.
    // Into the stars, too: faded to opaque black, the map's end showed as a
    // dark rectangle over the starfield wherever the camera saw past it
    // The fade is wide and its line wanders, so it reads as the ground
    // thinning into the dark rather than the end of a sheet
    vec2 edge = min(vUv, 1.0 - vUv);
    float wander = 0.025 * sin(vUv.x * 23.0 + 0.7) + 0.015 * sin(vUv.x * 57.0 + 2.1)
                 + 0.025 * sin(vUv.y * 19.0 + 1.3) + 0.015 * sin(vUv.y * 49.0);
    float rim = smoothstep(0.0, 0.26, min(edge.x, edge.y) + wander);
    gl_FragColor = vec4(col * fog, rim * smoothstep(0.0, 0.35, fog));
    #include <colorspace_fragment>
  }
`;

/* ── the route, drawn ────────────────────────────────────────────────────── */

const PATH_VERT = /* glsl */ `
  varying float vAlong;
  void main() {
    vAlong = uv.x;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const PATH_FRAG = /* glsl */ `
  uniform float uProgress;
  uniform float uTime;
  uniform vec3 uColor;
  varying float vAlong;
  void main() {
    float done = step(vAlong, uProgress);
    // ahead: a dotted plan; behind: a lit trail with a slow pulse running along it
    float dots = step(fract(vAlong * 160.0), 0.38);
    float pulse = 0.85 + 0.15 * sin(vAlong * 60.0 - uTime * 3.0);
    float a = mix(dots * 0.45, 0.95, done);
    vec3 col = mix(uColor * 0.85, uColor * 1.35 * pulse, done);
    gl_FragColor = vec4(col, a);
    #include <colorspace_fragment>
  }
`;

/* ── markers ─────────────────────────────────────────────────────────────── */

/** a canvas texture, drawn once */
function paint(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (g) draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** the location pin: a teardrop in the route's colour with a white heart,
    drawn the way a map app draws one, tip at the bottom centre */
function pinTexture() {
  return paint(192, 256, (g) => {
    const cx = 96;
    const cy = 86;
    const r = 66;
    const tip = 244;
    const shape = () => {
      g.beginPath();
      // from the tip, up the tangent to the circle, over the top, and back
      const a = Math.asin(r / (tip - cy));
      g.moveTo(cx, tip);
      g.arc(cx, cy, r, Math.PI - a, Math.PI * 2 + a, false);
      g.closePath();
    };
    // glow
    g.save();
    g.shadowColor = "rgba(34, 211, 238, 0.75)";
    g.shadowBlur = 22;
    shape();
    const fill = g.createLinearGradient(0, cy - r, 0, tip);
    fill.addColorStop(0, "#8ff3ff");
    fill.addColorStop(0.45, "#22d3ee");
    fill.addColorStop(1, "#0b8fb0");
    g.fillStyle = fill;
    g.fill();
    g.restore();
    // a thin bright rim
    shape();
    g.lineWidth = 5;
    g.strokeStyle = "rgba(255,255,255,0.9)";
    g.stroke();
    // a soft highlight, top left, for a little volume
    const hl = g.createRadialGradient(cx - 26, cy - 30, 2, cx - 26, cy - 30, 60);
    hl.addColorStop(0, "rgba(255,255,255,0.55)");
    hl.addColorStop(1, "rgba(255,255,255,0)");
    shape();
    g.fillStyle = hl;
    g.fill();
    // the heart
    g.beginPath();
    g.arc(cx, cy, 25, 0, Math.PI * 2);
    g.fillStyle = "#ffffff";
    g.fill();
    g.beginPath();
    g.arc(cx, cy, 11, 0, Math.PI * 2);
    g.fillStyle = "#0e7490";
    g.fill();
  });
}

/** a soft round shadow, or a soft round glow */
function blobTexture(rgb: string) {
  return paint(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, `rgba(${rgb},1)`);
    r.addColorStop(0.45, `rgba(${rgb},0.45)`);
    r.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
  });
}

/** a station: a lit base on the ground, a hexagon around it, and a pulse
    rolling out while the pin is there */
function Station({ at, color, index, glow }: { at: THREE.Vector3; color: string; index: number; glow: THREE.Texture | null }) {
  const pulse = useRef<THREE.Mesh>(null);
  const halo = useRef<THREE.Mesh>(null);
  const on = useRef(0);
  useFrame((state) => {
    if (flight.chapter !== "log") return;
    const near = 1 - Math.min(1, Math.abs(flight.log - index));
    on.current += (near - on.current) * 0.08;
    const t = state.clock.elapsedTime;
    if (pulse.current) {
      const k = (t * 0.45 + index * 0.33) % 1;
      pulse.current.scale.setScalar(1 + k * 1.8);
      (pulse.current.material as THREE.MeshBasicMaterial).opacity = (1 - k) * on.current * 0.55;
    }
    if (halo.current) (halo.current.material as THREE.MeshBasicMaterial).opacity = 0.12 + on.current * 0.28;
  });
  return (
    <group position={at}>
      {glow && (
        <mesh ref={halo} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.2, 0]} raycast={() => null}>
          <planeGeometry args={[5, 5]} />
          <meshBasicMaterial map={glow} color={color} transparent opacity={0.3} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
        </mesh>
      )}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.3, 0]} raycast={() => null}>
        <ringGeometry args={[1.05, 1.17, 64]} />
        <meshBasicMaterial color={color} transparent opacity={0.85} side={THREE.DoubleSide} forceSinglePass depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.32, 0]} raycast={() => null}>
        <circleGeometry args={[0.32, 32]} />
        <meshBasicMaterial color={color} transparent opacity={0.95} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh ref={pulse} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.34, 0]} raycast={() => null}>
        <ringGeometry args={[1.1, 1.18, 64]} />
        <meshBasicMaterial color={color} transparent opacity={0} side={THREE.DoubleSide} forceSinglePass depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}

/** A small craft flying in along the route to the pin, again and again: a
    delta wing with a glowing trail, banking through the turns, fading out
    as it reaches the pin. It flies the last stretch only, the part the
    camera (low behind the pin) can see, coming up from the foot of the
    screen. It is what makes the drawn line read as a journey. */
const TRAIL = 36;
const craftGeometry = () => {
  // a dart: nose forward along +z, swept wings, a raised spine
  const v = [
    0, 0, 0.62, -0.46, 0, -0.32, 0, 0.09, -0.12,
    0, 0, 0.62, 0, 0.09, -0.12, 0.46, 0, -0.32,
    -0.46, 0, -0.32, 0, 0, -0.16, 0, 0.09, -0.12,
    0, 0.09, -0.12, 0, 0, -0.16, 0.46, 0, -0.32,
    0, 0, 0.62, 0.46, 0, -0.32, -0.46, 0, -0.32,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
};
function Craft({ glow }: { glow: THREE.Texture | null }) {
  const body = useRef<THREE.Group>(null);
  const halo = useRef<THREE.Sprite>(null);
  const hullMat = useRef<THREE.MeshBasicMaterial>(null);
  const line = useRef<THREE.Line>(null);
  /** where the trail stands: the phase last frame, and how many points are laid */
  const run = useRef({ lastPhase: 1, filled: 0 });
  const tmp = useMemo(() => ({ at: new THREE.Vector3(), ahead: new THREE.Vector3(), dir: new THREE.Vector3() }), []);
  const parts = useMemo(() => {
    const trail = new THREE.BufferGeometry();
    trail.setAttribute("position", new THREE.BufferAttribute(new Float32Array(TRAIL * 3), 3));
    trail.setAttribute("color", new THREE.BufferAttribute(new Float32Array(TRAIL * 3), 3));
    return { hull: craftGeometry(), trail };
  }, []);
  useEffect(
    () => () => {
      parts.hull.dispose();
      parts.trail.dispose();
    },
    [parts],
  );
  const lineObj = useMemo(() => {
    const m = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const l = new THREE.Line(parts.trail, m);
    l.frustumCulled = false;
    l.raycast = () => null;
    return l;
  }, [parts]);
  useEffect(() => () => (lineObj.material as THREE.Material).dispose(), [lineObj]);

  useFrame((state) => {
    const b = body.current;
    if (!b || flight.chapter !== "log") return;
    const flown = arcOf(logParam(flight.log));
    // not until there is a leg to fly
    const shown = Math.min(1, Math.max(0, (flown - 0.03) / 0.05));
    const from = Math.max(0, flown - 0.035);
    const phase = (state.clock.elapsedTime / 3.2) % 1;
    // easing in to the pin, as a craft comes in to land
    const u = from + (flown - from) * (1 - Math.pow(1 - phase, 1.6));
    const { at, ahead, dir } = tmp;
    const trail = line.current?.geometry;
    if (!trail) return;
    route.getPointAt(Math.max(0, u), at);
    route.getPointAt(Math.min(1, u + 0.004), ahead);
    dir.subVectors(ahead, at);
    if (dir.lengthSq() < 1e-8) dir.set(0, 0, 1);
    b.position.copy(at);
    b.lookAt(ahead);
    // bank into the turn: how much the heading swings over the next stretch
    route.getTangentAt(Math.min(1, u + 0.02), ahead);
    const turn = dir.normalize().x * ahead.z - dir.z * ahead.x;
    b.rotateZ(THREE.MathUtils.clamp(-turn * 18, -0.6, 0.6));
    // in at the first city, out as it reaches the pin
    const fade = shown * Math.min(1, phase * 12) * (1 - Math.max(0, (phase - 0.86) / 0.14));
    // about the same size on the screen, whether the camera is down at a
    // city or high over the country
    const far = b.getWorldPosition(ahead).distanceTo(state.camera.position);
    const size = Math.max(0.55, far * 0.022);
    b.scale.setScalar(size * (0.7 + 0.3 * fade));
    b.visible = fade > 0.01;
    if (hullMat.current) hullMat.current.opacity = fade;
    if (halo.current) {
      halo.current.position.copy(at);
      halo.current.scale.setScalar(size * 1.5);
      (halo.current.material as THREE.SpriteMaterial).opacity = 0.3 * fade;
    }
    // the trail: the last few positions, newest first, fading behind
    const pos = trail.attributes.position as THREE.BufferAttribute;
    const col = trail.attributes.color as THREE.BufferAttribute;
    const r = run.current;
    if (phase < r.lastPhase) r.filled = 0;
    r.lastPhase = phase;
    for (let i = TRAIL - 1; i > 0; i--) pos.setXYZ(i, pos.getX(i - 1), pos.getY(i - 1), pos.getZ(i - 1));
    pos.setXYZ(0, at.x, at.y, at.z);
    r.filled = Math.min(TRAIL, r.filled + 1);
    for (let i = 0; i < TRAIL; i++) {
      const k = i < r.filled ? Math.pow(1 - i / TRAIL, 1.6) * fade : 0;
      col.setXYZ(i, 0.5 * k, 0.9 * k, 1.0 * k);
      // unfilled points sit on the craft, so the line never jumps back
      if (i >= r.filled) pos.setXYZ(i, at.x, at.y, at.z);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
  });

  return (
    <>
      <primitive object={lineObj} ref={line} />
      {glow && (
        <sprite ref={halo} scale={[1.6, 1.6, 1]} raycast={() => null} renderOrder={7}>
          <spriteMaterial map={glow} color="#9be8ff" transparent opacity={0} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
        </sprite>
      )}
      <group ref={body}>
        <mesh geometry={parts.hull} raycast={() => null} renderOrder={8}>
          <meshBasicMaterial ref={hullMat} color="#e9fbff" transparent opacity={0} side={THREE.DoubleSide} toneMapped={false} />
        </mesh>
      </group>
    </>
  );
}

/** you are here: the pin, hovering a touch above its spot, with its shadow
    and a ring pulsing out on the ground beneath it */
function Pin({ shadow }: { shadow: THREE.Texture | null }) {
  const pin = useRef<THREE.Sprite>(null);
  const base = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const ring2 = useRef<THREE.Mesh>(null);
  const p = useMemo(() => new THREE.Vector3(), []);
  const tex = useMemo(() => pinTexture(), []);
  useEffect(() => () => tex.dispose(), [tex]);
  useFrame((state) => {
    if (flight.chapter !== "log") return;
    const t = state.clock.elapsedTime;
    route.getPoint(logParam(flight.log), p);
    if (base.current) base.current.position.copy(p);
    if (pin.current) {
      // a gentle hover, and a little lift while it travels
      const moving = Math.min(1, Math.abs(flight.velocity) * 6);
      pin.current.position.set(p.x, p.y + 0.35 + Math.sin(t * 2.2) * 0.18 + moving * 0.5, p.z);
    }
    for (const [r, off] of [
      [ring.current, 0],
      [ring2.current, 0.5],
    ] as const) {
      if (!r) continue;
      const k = (t * 0.6 + off) % 1;
      r.scale.setScalar(0.4 + k * 2.6);
      (r.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.8;
    }
  });
  return (
    <>
      <group ref={base}>
        {shadow && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.12, 0]} raycast={() => null} renderOrder={5}>
            <planeGeometry args={[2.2, 2.2]} />
            <meshBasicMaterial map={shadow} transparent opacity={0.6} depthWrite={false} toneMapped={false} />
          </mesh>
        )}
        <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.2, 0]} raycast={() => null} renderOrder={6}>
          <ringGeometry args={[0.9, 1.0, 48]} />
          <meshBasicMaterial color="#7fe9ff" transparent opacity={0} side={THREE.DoubleSide} forceSinglePass depthWrite={false} toneMapped={false} />
        </mesh>
        <mesh ref={ring2} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.2, 0]} raycast={() => null} renderOrder={6}>
          <ringGeometry args={[0.9, 1.0, 48]} />
          <meshBasicMaterial color="#7fe9ff" transparent opacity={0} side={THREE.DoubleSide} forceSinglePass depthWrite={false} toneMapped={false} />
        </mesh>
      </group>
      {/* drawn over everything, so a hill can never hide where you are */}
      <sprite ref={pin} center={[0.5, 0]} scale={[1.5, 2, 1]} renderOrder={10} raycast={() => null}>
        <spriteMaterial map={tex} transparent depthTest={false} depthWrite={false} toneMapped={false} />
      </sprite>
    </>
  );
}

/** satellite imagery of the whole region: Sentinel-2 cloudless 2016 by EOX
 *  (contains modified Copernicus Sentinel data), CC BY 4.0 */
const SATELLITE = "/geo/region.webp";
/** country borders over the same area, from Natural Earth (public domain) */
const BORDERS = "/geo/borders.png";
/** 1 while the opening shot is over the whole country, 0 down at a city */
const overview = () => {
  const x = Math.min(1, Math.max(0, -flight.log));
  return x * x * (3 - 2 * x);
};
/** names on the map while it is seen whole */
const COUNTRIES: { text: string; lat: number; lon: number; size: number }[] = [
  { text: "Pakistan", lat: 29.0, lon: 66.6, size: 2.6 },
  { text: "Afghanistan", lat: 33.6, lon: 65.2, size: 1.5 },
  { text: "Iran", lat: 31.0, lon: 56.5, size: 1.5 },
  { text: "India", lat: 27.0, lon: 75.6, size: 1.5 },
  { text: "Oman", lat: 22.2, lon: 57.4, size: 1.3 },
  { text: "United Arab Emirates", lat: 23.4, lon: 54.0, size: 1.2 },
];
/** the same imagery, sharper, around each city: 1.4° of longitude across,
 *  square on the ground, centred on the city (see STATION_COORDS) */
const PATCH_SPAN = 1.4;
const PATCHES = STATION_COORDS.map(({ lat, lon, place }) => {
  const dLat = PATCH_SPAN * Math.cos((lat * Math.PI) / 180);
  const u = (x: number) => (x - B.lon0) / (B.lon1 - B.lon0);
  const v = (y: number) => (y - B.lat0) / (B.lat1 - B.lat0);
  return {
    src: `/geo/${place.toLowerCase()}.webp`,
    rect: new THREE.Vector4(u(lon - PATCH_SPAN / 2), v(lat - dLat / 2), u(lon + PATCH_SPAN / 2), v(lat + dLat / 2)),
  };
});
const SEA_LABEL = (() => {
  const [x, z] = toWorld(23.4, 63.2);
  return new THREE.Vector3(x, 0, z);
})();

const COUNTRY_AT = (lat: number, lon: number) => {
  const [x, z] = toWorld(lat, lon);
  return new THREE.Vector3(x, surface(x, z), z);
};

/** a place name over the ground, as a globe labels it: a city just above its
 *  spot; a country (sized by `country`) large, and only in the opening shot */
function Label({ text, at, quiet = false, country }: { text: string; at: THREE.Vector3; quiet?: boolean; country?: number }) {
  const mat = useRef<THREE.SpriteMaterial>(null);
  useFrame(() => {
    if (country && mat.current) mat.current.opacity = overview() * 0.9;
  });
  const tex = useMemo(
    () =>
      paint(country ? 1024 : 512, 96, (g) => {
        g.font = `${quiet ? "italic 500 40px" : country ? "500 40px" : "600 44px"} ui-sans-serif, system-ui, "Segoe UI", sans-serif`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        const label = quiet ? text : text.toUpperCase();
        if ("letterSpacing" in g) (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = quiet ? "6px" : "8px";
        g.shadowColor = "rgba(0,0,0,0.85)";
        g.shadowBlur = 10;
        g.fillStyle = quiet ? "rgba(150,210,235,0.75)" : country ? "rgba(225,240,250,0.9)" : "rgba(255,255,255,0.95)";
        g.fillText(label, country ? 512 : 256, 48);
      }),
    [text, quiet, country],
  );
  useEffect(() => () => tex.dispose(), [tex]);
  const lift = quiet ? 0.6 : country ? 1 : 2.9;
  const scale: [number, number, number] = country ? [68 * country, 6.4 * country, 1] : quiet ? [22, 4.1, 1] : [8.5, 1.6, 1];
  return (
    <sprite position={[at.x, at.y + lift, at.z]} center={[0.5, 0]} scale={scale} renderOrder={9} raycast={() => null}>
      <spriteMaterial ref={mat} map={tex} transparent depthWrite={false} toneMapped={false} opacity={country ? 0 : 1} />
    </sprite>
  );
}

export function FlightLog() {
  const root = useRef<THREE.Group>(null);
  const ground = useRef<THREE.ShaderMaterial>(null);
  const path = useRef<THREE.ShaderMaterial>(null);

  const geo = useMemo(() => {
    const small = typeof window !== "undefined" && window.innerWidth < 768;
    const segX = small ? 220 : 340;
    const segZ = Math.round((segX * SIZE_Z) / SIZE_X);
    const g = new THREE.PlaneGeometry(SIZE_X, SIZE_Z, segX, segZ);
    g.rotateX(-Math.PI / 2);
    // lift every vertex by the ground (the sea stays flat at zero), and keep
    // the height for the shader to tell land from water
    const pos = g.attributes.position as THREE.BufferAttribute;
    const h = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      h[i] = terrainHeight(pos.getX(i), pos.getZ(i));
      pos.setY(i, h[i]);
    }
    g.setAttribute("aH", new THREE.BufferAttribute(h, 1));
    // smooth normals for the relief shading, from the grid's own neighbours,
    // with the slopes raised a little more so the plains still model (rows run +z)
    const row = segX + 1;
    const stepX = SIZE_X / segX;
    const stepZ = SIZE_Z / segZ;
    const nrm = g.attributes.normal as THREE.BufferAttribute;
    const at = (ix: number, iz: number) => pos.getY(Math.min(segZ, Math.max(0, iz)) * row + Math.min(segX, Math.max(0, ix)));
    const n = new THREE.Vector3();
    for (let iz = 0; iz <= segZ; iz++)
      for (let ix = 0; ix <= segX; ix++) {
        const dx = (at(ix + 1, iz) - at(ix - 1, iz)) / (2 * stepX);
        const dz = (at(ix, iz + 1) - at(ix, iz - 1)) / (2 * stepZ);
        n.set(-dx * 2.2, 1, -dz * 2.2).normalize();
        nrm.setXYZ(iz * row + ix, n.x, n.y, n.z);
      }
    g.computeBoundingSphere();
    return g;
  }, []);
  // the satellite pictures, fetched once the 3D has started: the region,
  // then the sharper ground around each city. Decoded off the main thread
  // and sent to the graphics card while the visitor is still on the hero
  // (see texture-load): the region alone is 4096 pixels wide, and sent up
  // the moment the flight first drew it, it held the scroll for most of a
  // second.
  const [map, setMap] = useState<THREE.Texture | null>(null);
  const [patches, setPatches] = useState<(THREE.Texture | null)[]>(() => PATCHES.map(() => null));
  const [borders, setBorders] = useState<THREE.Texture | null>(null);
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    let alive = true;
    const made: THREE.Texture[] = [];
    const aniso = gl.capabilities.getMaxAnisotropy();
    const prep = (t: THREE.Texture) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = aniso;
      made.push(t);
      return t;
    };
    loadTexture(
      BORDERS,
      (t) => {
        if (!alive) return t.dispose();
        // data, not a picture: read as stored
        t.colorSpace = THREE.NoColorSpace;
        t.anisotropy = aniso;
        made.push(t);
        setBorders(t);
      },
      { data: true },
    );
    loadTexture(SATELLITE, (t) => {
      if (!alive) return t.dispose();
      setMap(prep(t));
      PATCHES.forEach(({ src }, i) =>
        loadTexture(src, (pt) => {
          if (!alive) return pt.dispose();
          prep(pt);
          setPatches((was) => was.map((x, j) => (j === i ? pt : x)));
        }),
      );
    });
    return () => {
      alive = false;
      made.forEach((t) => t.dispose());
    };
  }, [gl]);
  const tube = useMemo(() => new THREE.TubeGeometry(route, 600, 0.14, 8, false), []);
  const glow = useMemo(() => blobTexture("255,255,255"), []);
  const shadow = useMemo(() => blobTexture("0,0,0"), []);
  useEffect(
    () => () => {
      geo.dispose();
      tube.dispose();
      glow.dispose();
      shadow.dispose();
    },
    [geo, tube, glow, shadow],
  );

  const groundUniforms = useMemo(
    () => ({
      uMap: { value: null as THREE.Texture | null },
      uReady: { value: 0 },
      uP0: { value: null as THREE.Texture | null },
      uP1: { value: null as THREE.Texture | null },
      uP2: { value: null as THREE.Texture | null },
      uR0: { value: PATCHES[0].rect },
      uR1: { value: PATCHES[1].rect },
      uR2: { value: PATCHES[2].rect },
      uPOn: { value: new THREE.Vector3() },
      uBorders: { value: null as THREE.Texture | null },
      uBordersOn: { value: 0 },
      uOverview: { value: 0 },
      uLine: { value: new THREE.Color("#5fd8ef") },
      uTime: { value: 0 },
    }),
    [],
  );
  const pathUniforms = useMemo(() => ({ uProgress: { value: 0 }, uTime: { value: 0 }, uColor: { value: new THREE.Color("#7fe9ff") } }), []);

  useFrame((state) => {
    const on = flight.chapter === "log";
    if (root.current) root.current.visible = on;
    if (!on) return;
    const t = state.clock.elapsedTime;
    if (path.current) {
      path.current.uniforms.uProgress.value = arcOf(logParam(flight.log));
      path.current.uniforms.uTime.value = t;
    }
    if (ground.current) {
      const u = ground.current.uniforms;
      u.uTime.value = t;
      u.uMap.value = map;
      // the picture fades in over the plain relief once it has arrived
      u.uReady.value = map ? Math.min(1, u.uReady.value + 0.04) : 0;
      u.uBorders.value = borders;
      u.uBordersOn.value = borders ? Math.min(1, u.uBordersOn.value + 0.05) : 0;
      u.uOverview.value = overview();
      const on = u.uPOn.value as THREE.Vector3;
      patches.forEach((tex, i) => {
        u[`uP${i}`].value = tex;
        on.setComponent(i, tex ? Math.min(1, on.getComponent(i) + 0.04) : 0);
      });
    }
  });

  return (
    <group ref={root} position={LOG_CENTER} visible={false}>
      <mesh geometry={geo} raycast={() => null} frustumCulled={false}>
        <shaderMaterial ref={ground} vertexShader={GROUND_VERT} fragmentShader={GROUND_FRAG} uniforms={groundUniforms} transparent />
      </mesh>
      <mesh geometry={tube} raycast={() => null}>
        <shaderMaterial ref={path} vertexShader={PATH_VERT} fragmentShader={PATH_FRAG} uniforms={pathUniforms} transparent depthWrite={false} />
      </mesh>
      {stationPoints.map((p, i) => (
        <Station key={i} at={p} color={stations[i]?.accent ?? "#22d3ee"} index={i} glow={glow} />
      ))}
      <Pin shadow={shadow} />
      <Craft glow={glow} />
      {STATION_COORDS.map((c, i) => (
        <Label key={c.place} text={c.place} at={stationPoints[i]} />
      ))}
      <Label text="Arabian Sea" at={SEA_LABEL} quiet />
      {COUNTRIES.map((c) => (
        <Label key={c.text} text={c.text} at={COUNTRY_AT(c.lat, c.lon)} country={c.size} />
      ))}
    </group>
  );
}
