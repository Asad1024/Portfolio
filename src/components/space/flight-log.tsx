"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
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

  // weather: soft clouds drifting over the land, and their shadows
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * vnoise(p);
      p = p * 2.03 + vec2(17.0, 9.0);
      a *= 0.5;
    }
    return v;
  }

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

    // weather, drifting slowly east on the wind: a cloud's shadow falls a
    // little to the south-east of it, away from the sun in the north-west.
    // Thinner in the overview, so the map still reads as a map
    vec2 wind = vec2(uTime * 0.014, uTime * 0.005);
    vec2 cp = vWorld.xz * 0.02 + wind;
    float cloud = smoothstep(0.56, 0.86, fbm(cp));
    float shade = smoothstep(0.56, 0.86, fbm(cp - vec2(0.09, 0.1)));
    float weather = 1.0 - ov * 0.55;
    col *= 1.0 - shade * 0.38 * weather;
    col = mix(col, vec3(0.62, 0.7, 0.8) * (0.55 + 0.45 * lit), cloud * 0.5 * weather);
    // the sun's glint on open water, sliding as the camera moves
    vec3 view = normalize(cameraPosition - vWorld);
    vec3 half_ = normalize(view + normalize(vec3(-0.5, 0.62, -0.6)));
    float ripple = 0.6 + 0.4 * vnoise(vWorld.xz * 0.35 + uTime * 0.3);
    col += vec3(0.5, 0.75, 0.9) * sea * pow(max(half_.y, 0.0), 220.0) * 0.6 * ripple * (1.0 - cloud);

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

/** 0 resting over a city, 1 well into a leg: from where the flight is */
const inFlight = (log: number) => Math.min(1, Math.abs(log - Math.round(log)) * 5);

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

/* ── landmarks ─────────────────────────────────────────────────────────────
   Each city's best-known building, drawn as a sculpture of light beside its
   pin: the Burj Khalifa in Dubai, the Faisal Mosque in Islamabad, the
   Minar-e-Pakistan in Lahore. Built from a handful of turned and stacked
   shapes (a few hundred triangles each), shaded as a hologram: edges bright,
   faces faint, scan lines drifting up. Each rises out of the ground, drawn
   from the base up, as the flight arrives over its city, and sinks back as
   it leaves. Light rather than modelled stone on purpose: at this height a
   realistic model would read as a toy, and would weigh megabytes. */

const lathe = (pts: [number, number][], seg: number, rot = 0) => {
  const g = new THREE.LatheGeometry(
    pts.map(([r, y]) => new THREE.Vector2(r, y)),
    seg,
    rot,
  );
  return g.toNonIndexed();
};
const at = (g: THREE.BufferGeometry, x: number, y: number, z: number) => {
  g.translate(x, y, z);
  return g;
};
const cyl = (r0: number, r1: number, h: number, seg = 8) => at(new THREE.CylinderGeometry(r1, r0, h, seg, 1, true).toNonIndexed(), 0, h / 2, 0);

function burjKhalifa() {
  // a tower stepping in as it climbs, with three wings that each stop
  // lower (the Y-shaped plan), and the spire
  const core = lathe([[0.42, 0], [0.4, 1.4], [0.33, 2.6], [0.25, 3.7], [0.17, 4.6], [0.1, 5.4], [0.05, 6.1], [0.015, 7.2], [0, 7.3]], 6);
  const wings = [0, 1, 2].map((i) => {
    const a = (i / 3) * Math.PI * 2;
    const top = 2.6 + i * 1.1;
    return at(lathe([[0.26, 0], [0.24, top * 0.6], [0.14, top], [0, top + 0.05]], 6), Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36);
  });
  const geo = mergeGeometries([core, ...wings]);
  // the tallest building on earth, but not taller than the city's name
  geo.scale(0.68, 0.68, 0.68);
  return { geo, top: 7.3 * 0.68 };
}

function faisalMosque() {
  // the prayer hall as a tent with four folded faces, and four pencil
  // minarets standing apart at its corners
  const hall = lathe([[1.25, 0], [1.05, 0.25], [0.7, 0.8], [0.35, 1.45], [0, 2.1]], 4, Math.PI / 4);
  const minarets = [0, 1, 2, 3].flatMap((i) => {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const x = Math.cos(a) * 1.95;
    const z = Math.sin(a) * 1.95;
    return [at(cyl(0.09, 0.07, 3.3), x, 0, z), at(lathe([[0.075, 0], [0, 0.45]], 8), x, 3.3, z)];
  });
  return { geo: mergeGeometries([hall, ...minarets]), top: 3.75 };
}

/** a geometry with only what the hologram reads, so different kinds merge */
const bare = (g: THREE.BufferGeometry) => {
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (k !== "position" && k !== "normal") n.deleteAttribute(k);
  return n;
};

function minarEPakistan() {
  /* The Minar-e-Pakistan, as it stands in Iqbal Park:
       a raised platform in the shape of a five-pointed star
       the base, opening like a flower: curved ribs standing on the
         platform and leaning in to hold the shaft, with tall arched
         openings between them
       the shaft, tapering, ringed by bands where its storeys are
       the gallery near the top, a ring with a railing
       a short drum, the small dome, and the tall metal finial */
  const parts: THREE.BufferGeometry[] = [];

  // the star platform: its outline drawn as a thin band of light (a solid
  // star would glow as one bright slab), then a round step on it
  const outline = new THREE.CurvePath<THREE.Vector3>();
  const pt = (i: number) => {
    const r = i % 2 ? 0.72 : 1.5;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    return new THREE.Vector3(Math.cos(a) * r, 0.08, Math.sin(a) * r);
  };
  for (let i = 0; i < 10; i++) outline.add(new THREE.LineCurve3(pt(i), pt(i + 1)));
  parts.push(bare(new THREE.TubeGeometry(outline, 60, 0.03, 4, true)));
  parts.push(bare(at(new THREE.CylinderGeometry(0.98, 1.02, 0.12, 30, 1, true), 0, 0.22, 0)));

  // the flower: nine ribs, each a band curving from the platform's edge in
  // to the foot of the shaft, flaring out like a petal near the ground
  const RIBS = 9;
  for (let i = 0; i < RIBS; i++) {
    const ang = (i / RIBS) * Math.PI * 2;
    const c = Math.cos(ang);
    const sn = Math.sin(ang);
    const curve = new THREE.CubicBezierCurve3(
      new THREE.Vector3(c * 0.95, 0.28, sn * 0.95),
      new THREE.Vector3(c * 0.9, 0.75, sn * 0.9),
      new THREE.Vector3(c * 0.45, 1.05, sn * 0.45),
      new THREE.Vector3(c * 0.3, 1.55, sn * 0.3),
    );
    parts.push(bare(new THREE.TubeGeometry(curve, 18, 0.055, 5, false)));
  }
  // the inner drum the ribs embrace, and a ring tying their tops together
  parts.push(bare(at(new THREE.CylinderGeometry(0.24, 0.3, 1.2, 18, 1, true), 0, 0.88, 0)));
  parts.push(bare(at(new THREE.TorusGeometry(0.31, 0.035, 6, 24).rotateX(Math.PI / 2), 0, 1.55, 0)));

  // the shaft, tapering, fluted (sixteen faces), banded at its storeys
  parts.push(bare(at(new THREE.CylinderGeometry(0.2, 0.29, 3.05, 16, 1, true), 0, 1.55 + 1.525, 0)));
  for (const y of [2.15, 2.85, 3.55]) {
    const r = 0.29 - ((y - 1.55) / 3.05) * 0.09 + 0.02;
    parts.push(bare(at(new THREE.TorusGeometry(r, 0.022, 5, 20).rotateX(Math.PI / 2), 0, y, 0)));
  }

  // the gallery: a deck, its railing, and the posts
  parts.push(bare(at(new THREE.CylinderGeometry(0.4, 0.24, 0.12, 20), 0, 4.62, 0)));
  parts.push(bare(at(new THREE.TorusGeometry(0.4, 0.018, 5, 24).rotateX(Math.PI / 2), 0, 4.82, 0)));
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    parts.push(bare(at(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 4, 1, true), Math.cos(ang) * 0.4, 4.78, Math.sin(ang) * 0.4)));
  }

  // above it: a short drum, the dome, the finial
  parts.push(bare(at(new THREE.CylinderGeometry(0.17, 0.19, 0.42, 16, 1, true), 0, 4.89, 0)));
  parts.push(bare(lathe([[0.2, 5.1], [0.19, 5.18], [0.15, 5.3], [0.08, 5.38], [0.02, 5.42]], 16)));
  parts.push(bare(at(new THREE.CylinderGeometry(0.012, 0.022, 0.5, 6, 1, true), 0, 5.66, 0)));
  parts.push(bare(at(new THREE.SphereGeometry(0.035, 8, 6), 0, 5.52, 0)));

  const geo = mergeGeometries(parts);
  geo.scale(0.9, 0.9, 0.9);
  return { geo, top: 5.91 * 0.9 };
}

const LANDMARKS: Record<string, () => { geo: THREE.BufferGeometry | null; top: number }> = {
  Dubai: burjKhalifa,
  Islamabad: faisalMosque,
  Lahore: minarEPakistan,
};

const HOLO_VERT = /* glsl */ `
  varying float vY;
  varying vec3 vN;
  varying vec3 vView;
  void main() {
    vY = position.y;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;
const HOLO_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uRise;
  uniform float uTop;
  uniform float uTime;
  varying float vY;
  varying vec3 vN;
  varying vec3 vView;
  void main() {
    float h = vY / uTop;
    if (h > uRise) discard;
    // edges catch the light, faces stay faint, so the form reads in outline
    float edge = 1.0 - abs(dot(normalize(vN), normalize(vView)));
    float rim = pow(edge, 1.6);
    float scan = 0.7 + 0.3 * smoothstep(0.35, 0.5, abs(fract(vY * 3.0 - uTime * 0.6) - 0.5));
    // the line being drawn, bright where the rise has reached
    float front = smoothstep(0.06, 0.0, uRise - h) * step(0.001, uRise) * (1.0 - step(0.999, uRise));
    // soft: where parts overlap the light adds up, so each stays dim alone
    vec3 col = uColor * (0.12 + 0.75 * rim) * scan + vec3(0.85, 0.97, 1.0) * front * 0.7;
    float a = (0.22 + 0.6 * rim) * scan * min(1.0, uRise * 4.0) + front;
    gl_FragColor = vec4(col * a, 1.0);
    #include <colorspace_fragment>
  }
`;

/** scratch for placing the landmarks, shared: they are placed one at a time */
const side = { right: new THREE.Vector3(), fwd: new THREE.Vector3() };

function Landmark({ place, at: spot, index, color }: { place: string; at: THREE.Vector3; index: number; color: string }) {
  const mat = useRef<THREE.ShaderMaterial>(null);
  const grp = useRef<THREE.Group>(null);
  const built = useMemo(() => LANDMARKS[place]?.() ?? null, [place]);
  useEffect(() => () => built?.geo?.dispose(), [built]);
  const uniforms = useMemo(
    () => ({ uColor: { value: new THREE.Color(color) }, uRise: { value: 0 }, uTop: { value: built?.top ?? 1 }, uTime: { value: 0 } }),
    [color, built],
  );
  const rise = useRef(0);
  const holder = useRef<THREE.Group>(null);
  useFrame((state, dt) => {
    if (flight.chapter !== "log" || !mat.current || !grp.current) return;
    /* Where it stands is worked out from the camera, not fixed on the map:
       always on the open side of the pin as the screen shows it (the right,
       away from the card, on a wide screen), and a little beyond the pin, so
       whatever direction the flight comes in from, the card never hides it.
       On a phone the card sits low and the name high, so it is smaller and
       tucked in close beside the pin. */
    const narrow = state.size.width < 768;
    const cam = state.camera;
    cam.getWorldDirection(side.fwd);
    side.fwd.y = 0;
    side.fwd.normalize();
    side.right.set(-side.fwd.z, 0, side.fwd.x);
    if (holder.current) {
      holder.current.position
        .copy(spot)
        .addScaledVector(side.right, narrow ? 2.3 : 3.8)
        .addScaledVector(side.fwd, narrow ? 0.6 : 1.4);
      holder.current.scale.setScalar(narrow ? 0.5 : 0.85);
    }
    // up as the flight arrives over its city, down as it leaves
    const near = flight.log < -0.5 ? 0 : 1 - Math.min(1, Math.abs(flight.log - index) * 1.6);
    rise.current += (near - rise.current) * (1 - Math.exp(-Math.min(dt, 0.1) * 3.2));
    const r = rise.current < 0.002 ? 0 : rise.current;
    const e = r * r * (3 - 2 * r);
    mat.current.uniforms.uRise.value = e;
    mat.current.uniforms.uTime.value = state.clock.elapsedTime;
    grp.current.visible = e > 0.002;
    grp.current.rotation.y = state.clock.elapsedTime * 0.05;
  });
  if (!built?.geo) return null;
  // beside the pin rather than under it, so neither hides the other (placed
  // each frame, above)
  return (
    <group ref={holder} position={spot}>
      <group ref={grp} visible={false}>
        <mesh geometry={built.geo} raycast={() => null} renderOrder={7} frustumCulled={false}>
          <shaderMaterial
            ref={mat}
            vertexShader={HOLO_VERT}
            fragmentShader={HOLO_FRAG}
            uniforms={uniforms}
            transparent
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>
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
  // shaded by hand, as light catches it: the nose and the spine bright, the
  // wing tips falling off into the accent, so it reads as a craft rather
  // than a flat white arrow
  const c: number[] = [];
  for (let i = 0; i < v.length; i += 3) {
    const [x, y, z] = [v[i], v[i + 1], v[i + 2]];
    const tip = Math.abs(x) > 0.3 ? 1 : 0;
    const nose = z > 0.5 ? 1 : 0;
    const spine = y > 0.05 ? 1 : 0;
    const k = Math.max(nose, spine * 0.85);
    c.push(0.13 + 0.82 * k - 0.05 * tip, 0.62 + 0.36 * k - 0.12 * tip, 0.78 + 0.22 * k - 0.1 * tip);
  }
  g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
  g.computeVertexNormals();
  return g;
};
function Craft({ glow }: { glow: THREE.Texture | null }) {
  const body = useRef<THREE.Group>(null);
  const halo = useRef<THREE.Sprite>(null);
  const hullMat = useRef<THREE.MeshBasicMaterial>(null);
  const line = useRef<THREE.Mesh>(null);
  const tmp = useMemo(() => ({ at: new THREE.Vector3(), ahead: new THREE.Vector3(), dir: new THREE.Vector3(), back: new THREE.Vector3(), side: new THREE.Vector3() }), []);
  const parts = useMemo(() => {
    // the trail: a ribbon, two points across at each step back along the
    // route, tapering to nothing (a line is one pixel wide at any size)
    const trail = new THREE.BufferGeometry();
    trail.setAttribute("position", new THREE.BufferAttribute(new Float32Array(TRAIL * 2 * 3), 3));
    trail.setAttribute("color", new THREE.BufferAttribute(new Float32Array(TRAIL * 2 * 3), 3));
    const index: number[] = [];
    for (let i = 0; i < TRAIL - 1; i++) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    trail.setIndex(index);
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
    const m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    const l = new THREE.Mesh(parts.trail, m);
    l.frustumCulled = false;
    l.raycast = () => null;
    return l;
  }, [parts]);
  useEffect(() => () => (lineObj.material as THREE.Material).dispose(), [lineObj]);

  useFrame((state) => {
    const b = body.current;
    if (!b || flight.chapter !== "log") return;
    /* The craft is where the scroll has flown to, exactly: it moves only as
       the page does, so it never runs ahead, loops or jumps. In the air
       between two cities it shows; over a city it sets down and the pin
       takes over. Read from where the page is, not how fast it moves, so
       it is as steady as the scroll itself. */
    const u = arcOf(logParam(flight.log));
    const air = flight.log <= 0 || flight.log >= STATIONS - 1 ? 0 : inFlight(flight.log);
    const { at, ahead, dir, back, side } = tmp;
    const trail = line.current?.geometry;
    if (!trail) return;
    route.getPointAt(u, at);
    route.getPointAt(Math.min(1, u + 0.004), ahead);
    dir.subVectors(ahead, at);
    if (dir.lengthSq() < 1e-8) dir.set(0, 0, 1);
    // a breath of lift and roll, as a craft rides the air
    const t = state.clock.elapsedTime;
    b.position.copy(at);
    b.position.y += Math.sin(t * 1.7) * 0.05 * air;
    b.lookAt(ahead.x, ahead.y + Math.sin(t * 1.7) * 0.05 * air, ahead.z);
    // bank into the turn: how much the heading swings over the next stretch
    route.getTangentAt(Math.min(1, u + 0.02), ahead);
    const turn = dir.normalize().x * ahead.z - dir.z * ahead.x;
    b.rotateZ(THREE.MathUtils.clamp(-turn * 18, -0.6, 0.6) + Math.sin(t * 1.1) * 0.04 * air);
    // about the same size on the screen, whether the camera is down at a
    // city or high over the country
    const far = b.getWorldPosition(ahead).distanceTo(state.camera.position);
    const size = Math.max(0.45, far * 0.017);
    b.scale.setScalar(size * (0.6 + 0.4 * air));
    b.visible = air > 0.01;
    if (hullMat.current) hullMat.current.opacity = air;
    if (halo.current) {
      halo.current.position.copy(at);
      halo.current.scale.setScalar(size * 1.5);
      (halo.current.material as THREE.SpriteMaterial).opacity = 0.3 * air;
    }
    // the trail: laid along the route just flown, fading behind the craft
    // (from the route itself, not from past frames, so it never stutters)
    const pos = trail.attributes.position as THREE.BufferAttribute;
    const col = trail.attributes.color as THREE.BufferAttribute;
    const reach = 0.05 * air;
    const width = size * 0.32;
    for (let i = 0; i < TRAIL; i++) {
      const f = i / (TRAIL - 1);
      const w = Math.max(0, u - f * reach);
      route.getPointAt(w, back);
      route.getTangentAt(w, side);
      // across the way it flies, level with the ground
      side.set(-side.z, 0, side.x).normalize().multiplyScalar(width * (1 - f) * 0.5);
      pos.setXYZ(i * 2, back.x + side.x, back.y, back.z + side.z);
      pos.setXYZ(i * 2 + 1, back.x - side.x, back.y, back.z - side.z);
      const k = Math.pow(1 - f, 1.6) * air * 0.8;
      col.setXYZ(i * 2, 0.45 * k, 0.88 * k, 1.0 * k);
      col.setXYZ(i * 2 + 1, 0.45 * k, 0.88 * k, 1.0 * k);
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
          <meshBasicMaterial ref={hullMat} vertexColors transparent opacity={0} side={THREE.DoubleSide} toneMapped={false} />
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
      // a gentle hover over a city; in the air the craft is the marker,
      // so the pin rises and fades out of its way. From where the flight
      // is, not how fast it moves (that jittered with every wheel tick)
      const air = flight.log <= 0 || flight.log >= STATIONS - 1 ? 0 : inFlight(flight.log);
      pin.current.position.set(p.x, p.y + 0.35 + Math.sin(t * 2.2) * 0.14 + air * 0.6, p.z);
      (pin.current.material as THREE.SpriteMaterial).opacity = 1 - air;
      pin.current.visible = air < 0.99;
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
      {STATION_COORDS.map((c, i) => (
        <Landmark key={c.place} place={c.place} at={stationPoints[i]} index={i} color={stations[i]?.accent ?? "#22d3ee"} />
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
