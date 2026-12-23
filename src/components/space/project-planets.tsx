"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { readStore } from "@/lib/storage";
import { loadTexture } from "./texture-load";
import { NOISE_3D } from "./glsl";
import { getImageProps, type StaticImageData } from "next/image";
import { flight, flightProjects, FIRST_PLANET, TINT } from "@/lib/flight";
import { tuneLight } from "@/lib/tune";
import { beat } from "@/lib/pulse";
import { mulberry32, speckMaterial } from "./solar-system";

/* ── the project planets ────────────────────────────────────────────────────
   Every showcase project is a world of its own, strung out beyond the sun
   along the Descent. Each is built from the same parts — a shaded surface, an
   atmosphere, one feature that says what the product does, and a screen of
   its real interface floating beside it — so they read as one family, but no
   two are alike.

   Where they sit is a render concern and lives here; the camera rig in the
   universe reads `planetLayout` to know where to fly. */

/** whether a part of a world is worth updating this frame */
type Live = () => boolean;

type Feature = "moons" | "halo" | "waves" | "rings" | "segments" | "scanner" | "cage" | "forge";

/** what each world carries, from what the product does */
const FEATURE: Record<string, Feature> = {
  "outbound-copilot": "moons", // four outreach channels in orbit
  sparkcue: "halo", // a whisper in your ear: a thin overlay ring
  "voice-agents": "waves", // calls going out as rings of sound
  "booking-platform": "rings", // a ringed calendar of slots
  "sales-crm": "segments", // a pipeline broken into stages
  siteharvest: "scanner", // a satellite sweeping the surface
  codevault: "cage", // the code stays locked inside
  mailforge: "forge", // molten seams and mailboxes in orbit
};

/* ── what each world is made of ───────────────────────────────────────────
   Each is a real kind of planet, in its project's colour family: a gas
   giant with bands and a storm, an ocean world and a green one under drifting
   cloud, an ice moon split by cracks, a cratered rock, a lava world. */

const KIND = { gas: 0, terra: 1, ice: 2, rock: 3, lava: 4 } as const;
type Look = {
  kind: (typeof KIND)[keyof typeof KIND];
  /** four colours whose meaning depends on the kind (see SURFACE_FRAG) */
  c: [string, string, string, string];
  /** the atmosphere's colour and strength */
  atm: [string, number];
  /** terra: the sea level; gas: 1 for a great storm */
  sea?: number;
  /** gas: how strongly the belts stand out (an ice giant's are faint) */
  band?: number;
};
const LOOK: Record<string, Look> = {
  // a Jupiter: cream zones, tan and rust belts, a red storm
  "outbound-copilot": { kind: KIND.gas, c: ["#eadcc3", "#c99b6c", "#8c5636", "#b9553a"], atm: ["#ecc9a0", 0.35], sea: 1 },
  // an ocean world, mostly sea, with a little land under thick cloud
  sparkcue: { kind: KIND.terra, c: ["#0b3a68", "#4d6a37", "#b59c6c", "#8b847a"], atm: ["#6fb6ff", 0.95], sea: 0.56 },
  // a green world, more land than sea
  "voice-agents": { kind: KIND.terra, c: ["#0d4848", "#4b7a28", "#9b904c", "#706a5c"], atm: ["#8fd7c4", 0.75], sea: 0.45 },
  // an ice giant in indigo, softly banded
  "booking-platform": { kind: KIND.gas, c: ["#86a0e2", "#6a82cf", "#b4c4f4", "#4a5fb0"], atm: ["#9fb2ff", 0.6], sea: 0, band: 0.4 },
  // a hot red giant
  "sales-crm": { kind: KIND.gas, c: ["#d98d6c", "#a8452f", "#6c2218", "#f2c2a2"], atm: ["#ff9b82", 0.4], sea: 1 },
  // an ice moon, its crust split by long reddish cracks
  siteharvest: { kind: KIND.ice, c: ["#eef3f7", "#b4c7d8", "#8a6450", "#d7e6f2"], atm: ["#cfe6ff", 0.25] },
  // bare rock, old and cratered
  codevault: { kind: KIND.rock, c: ["#94908a", "#5b5853", "#b7b2aa", "#4a4743"], atm: ["#ffffff", 0] },
  // a lava world: black crust over molten seams
  mailforge: { kind: KIND.lava, c: ["#1c1613", "#3e2c23", "#ff7a1a", "#ffd08a"], atm: ["#ff7a30", 0.55] },
};
const DEFAULT_LOOK: Look = LOOK.codevault;

export type PlanetSpot = {
  slug: string;
  center: THREE.Vector3;
  radius: number;
  /** where the camera sits to look at it */
  eye: THREE.Vector3;
  /** the camera's right and up while it looks, for placing the screen */
  right: THREE.Vector3;
  up: THREE.Vector3;
};

const RADII = [3.0, 2.5, 2.8, 2.6, 2.7, 2.35, 2.5, 2.65];

/* Strung out along -z, alternating sides and drifting down, so from each
   planet the next is already visible deeper in the field. The camera looks
   from the side the flight came from, a little above, so the sun behind it
   lights each world three-quarters on. */
export const planetLayout: PlanetSpot[] = flightProjects.map((p, i) => {
  const side = i % 2 === 0 ? 1 : -1;
  const radius = RADII[i % RADII.length];
  const center = new THREE.Vector3(side * 6.5, -3 - Math.sin(i * 1.3) * 2.2, -34 - i * 26);
  const dir = new THREE.Vector3(-side * 0.42, 0.3, 1).normalize();
  // the rig moves the camera along this line to suit the viewport (see universe)
  const eye = center.clone().addScaledVector(dir, radius * 6);
  const fwd = dir.clone().negate();
  const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
  const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
  return { slug: p.slug, center, radius, eye, right, up };
});

/* ── surface ─────────────────────────────────────────────────────────────── */

const SURFACE_VERT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vWorld;
  varying vec3 vLocal;
  void main() {
    vLocal = position;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

/** how opaque a ring is at r (0 inner edge → 1 outer edge): fine ringlets,
 *  the great gap and a fainter one. Shared by the ring and the shadow it
 *  throws on its world, so the two always line up. */
const RING_PATTERN = /* glsl */ `
  float rh1(float x) { return fract(sin(x * 127.1) * 43758.5453); }
  float rn1(float x) { float i = floor(x); float f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(rh1(i), rh1(i + 1.0), f); }
  float ringBands(float r) { return rn1(r * 90.0) * 0.5 + rn1(r * 260.0) * 0.3 + rn1(r * 23.0) * 0.4; }
  float ringAlpha(float r) {
    if (r <= 0.0 || r >= 1.0) return 0.0;
    float a = smoothstep(0.0, 0.06, r) * smoothstep(1.0, 0.9, r) * (0.25 + 0.75 * ringBands(r));
    a *= 1.0 - (1.0 - smoothstep(0.0, 0.025, abs(r - 0.62))) * 0.95;
    a *= 1.0 - (1.0 - smoothstep(0.0, 0.012, abs(r - 0.86))) * 0.7;
    return a;
  }
`;

/** the noise and the height of each kind of surface, shared by the surface
 *  and the pass that bakes its relief.
 *
 *  Its loops count to uniforms (always 6 and 1: see LOOPS), not to numbers
 *  written in. With a number, Windows' shader compiler unrolls every loop
 *  at every call, and the surface, which calls fbm dozens of times, took
 *  eight seconds to compile and froze the page meanwhile. Counting to a
 *  uniform, each loop stays a loop: the same picture, compiled in a blink. */
/** what RELIEF_LIB's loops count to; every material using it passes these */
const LOOPS = () => ({ uOctaves: { value: 6 }, uReach: { value: 1 } });
const RELIEF_LIB = /* glsl */ `
  uniform int uOctaves;
  uniform int uReach;

  float fbm(vec3 p) {
    float s = 0.0; float a = 0.5;
    for (int i = 0; i < uOctaves; i++) { s += a * vnoise3(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; }
    return s / 0.985;
  }

  /** a thin line wherever the noise crosses its middle: cracks and seams */
  // antialiased: a line thinner than a pixel widens to a pixel and fades by
  // as much, instead of breaking into a dotted chain of hard pixels. How much
  // a pixel spans is judged from the point itself, not the noise: the GPU
  // takes derivatives once per 2x2 block of pixels, and the noise changes so
  // fast that its derivative jumped block to block, drawing thin cracks in
  // visible squares wherever the scene is drawn small (phones). The point's
  // own derivative barely changes between blocks.
  float seam(vec3 p, float w) {
    float n = abs(fbm(p) - 0.5);
    float fw = length(fwidth(p)) * 0.9;
    return (1.0 - smoothstep(0.0, w + fw * 1.5, n)) * (w / (w + fw * 0.75));
  }

  /** craters: the nearest of a scatter of points, shaped into a bowl and a rim */
  float craters(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    float h = 0.0;
    for (int x = -uReach; x <= uReach; x++)
    for (int y = -uReach; y <= uReach; y++)
    for (int z = -uReach; z <= uReach; z++) {
      vec3 g = vec3(float(x), float(y), float(z));
      vec3 c = i + g;
      float keep = step(0.45, hash3(c + 5.3));
      vec3 o = vec3(hash3(c), hash3(c + 17.1), hash3(c + 31.7));
      float r = 0.18 + 0.3 * hash3(c + 9.9);
      float d = length(g + o - f) / r;
      float bowl = d < 1.0 ? (d * d - 1.0) * 0.7 : 0.0;
      float rim = exp(-pow((d - 1.0) * 4.5, 2.0)) * 0.35;
      h += (bowl + rim) * keep;
    }
    return h;
  }

  /** the same line, without the screen-space antialiasing: for sampling the
      relief at a neighbouring point, where fwidth would mean nothing */
  float seamSoft(vec3 p, float w) {
    return 1.0 - smoothstep(0.0, w, abs(fbm(p) - 0.5));
  }

  /** the height of the surface at a point, for the worlds that have relief */
  float reliefAt(vec3 q, int kind) {
    float h;
    if (kind == 1) {
      vec3 wq = q * 1.6;
      vec3 warp = vec3(fbm(wq), fbm(wq + vec3(3.1, 7.7, 1.2)), fbm(wq + vec3(8.3, 2.2, 5.5)));
      h = fbm(q * 1.9 + (warp - 0.5) * 1.3);
    } else if (kind == 2) {
      h = fbm(q * 2.6) - seamSoft(q * 3.0, 0.07) * 0.03;
    } else if (kind == 3) {
      h = craters(q * 4.0) * 0.6 + craters(q * 9.0 + 3.0) * 0.25 + fbm(q * 6.0) * 0.15;
    } else {
      h = fbm(q * 2.4) - max(seamSoft(q * 2.8 + 1.3, 0.024), seamSoft(q * 6.0, 0.012) * 0.35) * 0.05;
    }
    return h;
  }

`;

const SURFACE_FRAG = /* glsl */ `
  uniform vec3  uC1;
  uniform vec3  uC2;
  uniform vec3  uC3;
  uniform vec3  uC4;
  uniform vec3  uAtm;
  uniform float uAtmK;
  uniform float uKind;
  uniform float uSea;
  uniform vec3  uLight;
  uniform float uTime;
  uniform float uSeed;
  uniform float uDim;
  uniform float uBand;
  uniform vec3  uCenter;
  uniform vec3  uRingN;
  uniform vec2  uRing;
  uniform sampler2D uRelief;
  uniform float uHasRelief;
  uniform float uReliefW;
  varying vec3 vNormal;
  varying vec3 vWorld;
  varying vec3 vLocal;

  ${NOISE_3D}
  ${RING_PATTERN}
  ${RELIEF_LIB}

  /** bump mapping: the surface picks up real light and shadow from its own
      relief, given how much the height changes one pixel across and one
      down. Measured from the baked relief, that is smooth per pixel; the
      GPU's own derivatives (dFdx of the height) come once per 2x2 block of
      pixels, which lit the relief in visible blocks wherever the scene is
      drawn at low resolution, as it is on phones. */
  vec3 bumped(vec3 N, float dhdx, float dhdy, float k) {
    vec3 dpdx = dFdx(vWorld);
    vec3 dpdy = dFdy(vWorld);
    vec3 r1 = cross(dpdy, N);
    vec3 r2 = cross(N, dpdx);
    float det = dot(dpdx, r1);
    vec3 grad = sign(det) * (dhdx * r1 + dhdy * r2) * k;
    // derivatives come per 2x2 block of pixels, so a sharp step in the height
    // would light whole blocks black or white: the tilt is capped
    float lim = abs(det) * 0.9;
    float m = length(grad);
    if (m > lim) grad *= lim / m;
    return normalize(abs(det) * N - grad);
  }

  /** the baked relief at a point on the unit sphere (see bakeRelief) */
  float reliefTex(vec3 p) {
    vec2 uv = vec2(atan(p.z, p.x) * 0.15915494 + 0.5, asin(clamp(p.y, -1.0, 1.0)) * 0.31830989 + 0.5);
    return texture2D(uRelief, uv).r;
  }

  void main() {
    vec3 p = normalize(vLocal);
    vec3 q = p + vec3(uSeed);
    vec3 S = normalize(vNormal);
    vec3 L = normalize(uLight);
    vec3 V = normalize(cameraPosition - vWorld);
    int kind = int(uKind + 0.5);

    vec3 albedo = uC1;
    float h = 0.0;
    float bumpK = 0.0;
    float wet = 0.0;
    float cloud = 0.0;
    vec3 glow = vec3(0.0);

    if (kind == 0) {
      // gas: belts and zones of uneven width (a profile of noise along the
      // latitude, not a sine), their edges torn into festoons and eddies by
      // the shear between them, fine streaks combed along the spin
      float lat = p.y;
      float prof = fbm(vec3(uSeed * 3.1, lat * 5.2, 0.5));
      // the shear is strongest where one band meets the next
      float edge = 1.0 - abs(smoothstep(0.38, 0.62, prof) * 2.0 - 1.0);
      vec3 flow = vec3(q.x * 3.2, q.y * 11.0, q.z * 3.2) + vec3(uTime * 0.01, 0.0, 0.0);
      float eddy = fbm(flow + fbm(flow * 1.7) * 1.8);
      lat += (eddy - 0.5) * (0.025 + 0.09 * edge);
      prof = fbm(vec3(uSeed * 3.1, lat * 5.2, 0.5));
      float fine = fbm(vec3(uSeed, lat * 26.0, 2.0));
      float zone = smoothstep(0.4, 0.6, prof);
      albedo = mix(uC2, uC1, mix(0.5, zone, uBand));
      albedo = mix(albedo, uC3, smoothstep(0.62, 0.8, fine) * 0.55 * uBand * (1.0 - zone));
      albedo *= 1.0 + (fine - 0.5) * 0.22 * uBand;
      albedo *= 0.92 + 0.16 * fbm(vec3(q.x * 8.0, q.y * 60.0, q.z * 8.0) + eddy);
      // the poles: the bands give way to a duller, darker cap
      float pole = smoothstep(0.62, 0.95, abs(p.y) + (eddy - 0.5) * 0.08);
      albedo = mix(albedo, uC2 * vec3(0.72, 0.74, 0.8), pole * 0.7);
      // a string of small white ovals riding one of the southern zones
      float zy = (p.y + 0.52) * 18.0;
      float lon = atan(p.z, p.x) * 3.0;
      float keepOval = step(0.55, fract(sin(floor(lon) * 12.9898 + uSeed * 7.0) * 43758.5453));
      float oval = (1.0 - smoothstep(0.12, 0.3, length(vec2(fract(lon) - 0.5, zy * 0.5)))) * keepOval;
      albedo = mix(albedo, uC1 * 1.08, oval * 0.75 * uBand);
      // the great storm, an oval swirl in the southern belt
      vec2 at = vec2(atan(p.z, p.x), p.y);
      vec2 sd = (at - vec2(0.9, -0.34)) * vec2(0.62, 1.75);
      float sr = length(sd);
      float swirl = fbm(vec3(sd * 9.0, 1.0) + vec3(sin(sr * 18.0), cos(sr * 18.0), 0.0) * 0.3);
      float storm = smoothstep(0.17, 0.07, sr) * uSea;
      albedo = mix(albedo, uC4 * (0.8 + 0.4 * swirl), storm);
    } else if (kind == 1) {
      // terra: continents from warped noise, seas, ice caps, and cloud
      vec3 wq = q * 1.6;
      vec3 warp = vec3(fbm(wq), fbm(wq + vec3(3.1, 7.7, 1.2)), fbm(wq + vec3(8.3, 2.2, 5.5)));
      h = fbm(q * 1.9 + (warp - 0.5) * 1.3);
      float land = smoothstep(uSea, uSea + 0.012, h);
      float hl = clamp((h - uSea) / (1.0 - uSea) * 2.4, 0.0, 1.0);
      float moist = fbm(q * 3.2 + vec3(2.0));
      vec3 ground = mix(uC3, uC2, smoothstep(0.38, 0.62, moist));
      ground = mix(ground, uC4, smoothstep(0.45, 0.95, hl));
      float depth = clamp((uSea - h) * 7.0, 0.0, 1.0);
      vec3 sea = mix(uC1 * 1.7, uC1 * 0.5, depth);
      albedo = mix(sea, ground, land);
      float cap = smoothstep(0.8, 0.9, abs(p.y) + (h - 0.5) * 0.35);
      albedo = mix(albedo, vec3(0.9, 0.93, 0.96), cap);
      wet = (1.0 - land) * (1.0 - cap);
      bumpK = land * 0.9;
      cloud = smoothstep(0.5, 0.76, fbm(q * 2.7 + (warp - 0.5) * 1.8 + vec3(uTime * 0.005, 0.0, 0.0)));
    } else if (kind == 2) {
      // ice: bright crust, a little mottled, split by cracks at two scales
      h = fbm(q * 2.6);
      albedo = mix(uC2, uC1, smoothstep(0.3, 0.72, h));
      float cracks = max(seam(q * 3.0, 0.016), seam(q * 6.4 + 4.0, 0.012) * 0.75);
      albedo = mix(albedo, uC3, cracks * 0.6);
      // the relief follows a softened crack, the colour the sharp one
      h -= seam(q * 3.0, 0.07) * 0.03;
      bumpK = 0.35;
      wet = 0.2;
    } else if (kind == 3) {
      // rock: grey regolith, dark maria, and craters at two sizes
      float maria = smoothstep(0.45, 0.62, fbm(q * 1.4));
      h = craters(q * 4.0) * 0.6 + craters(q * 9.0 + 3.0) * 0.25 + fbm(q * 6.0) * 0.15;
      albedo = mix(uC1, uC2, maria) * (0.86 + 0.28 * fbm(q * 12.0));
      albedo = mix(albedo, uC3, smoothstep(0.15, 0.3, h) * 0.35);
      bumpK = 1.4;
    } else {
      // lava: black crust over molten seams that glow whatever the light
      h = fbm(q * 2.4);
      // a few great rifts glow; the finer cracks only smoulder
      float molten = max(seam(q * 2.8 + 1.3, 0.024), seam(q * 6.0, 0.012) * 0.35);
      albedo = mix(uC1, uC2, h) * (1.0 - molten * 0.85);
      float pulse = 0.82 + 0.18 * sin(uTime * 1.4 + h * 12.0);
      glow = mix(uC3, uC4, molten * molten) * molten * pulse * 1.15;
      h -= molten * 0.05;
      bumpK = 0.6;
    }

    vec3 N = S;
    if (bumpK > 0.0) {
      if (uHasRelief > 0.0) {
        // the slope across and down the screen, read from the baked relief
        // either side of this point. Never over less than a texel and a half:
        // closer than that, the difference is mostly the rounding of the
        // stored heights, and the light picks it up as grain
        vec3 ex = dFdx(vLocal);
        vec3 ey = dFdy(vLocal);
        float texel = 6.2831853 / uReliefW * length(vLocal);
        float sx = max(1.0, 1.5 * texel / max(length(ex), 1e-6));
        float sy = max(1.0, 1.5 * texel / max(length(ey), 1e-6));
        float dhx = (reliefTex(normalize(vLocal + ex * sx)) - reliefTex(normalize(vLocal - ex * sx))) / (2.0 * sx);
        float dhy = (reliefTex(normalize(vLocal + ey * sy)) - reliefTex(normalize(vLocal - ey * sy))) / (2.0 * sy);
        // faded in as the bake lands, rather than popping
        N = bumped(S, dhx, dhy, bumpK * uHasRelief);
      }
      // not baked (yet, or the device can't): smooth, with no relief. The
      // GPU's own derivatives of the height come once per 2x2 block of
      // pixels, and lit the relief in visible squares
    }
    // the terminator is soft: light scatters a little past it
    float day = smoothstep(-0.14, 0.22, dot(S, L));
    vec3 col;
    if (kind == 0) {
      // clouds all the way down: a wide, soft wrap of light and a dark limb
      col = albedo * (smoothstep(-0.12, 1.0, dot(N, L)) * 1.12 + 0.008);
      col *= 0.55 + 0.45 * pow(max(dot(S, V), 0.0), 0.45);
    } else {
      col = albedo * (max(dot(N, L), 0.0) * day * 1.18 + 0.01);
    }
    // the sun's glint on water and ice
    vec3 H = normalize(L + V);
    col += vec3(1.0, 0.95, 0.85) * pow(max(dot(S, H), 0.0), 70.0) * 0.55 * wet * day;
    // cloud, lit on its own (it sits above the relief)
    vec3 cloudLit = vec3(0.97) * (max(dot(S, L), 0.0) * 1.12 + 0.012);
    col = mix(col, cloudLit, cloud * 0.88);
    // what glows by itself
    col += glow * (0.65 + 0.35 * (1.0 - day));

    // a ring's shadow, thrown across the world as a band of its own pattern
    if (uRing.y > 0.0) {
      float dn = dot(L, uRingN);
      if (abs(dn) > 0.001) {
        float t = dot(uCenter - vWorld, uRingN) / dn;
        if (t > 0.0) {
          vec3 hit = vWorld + L * t;
          float rr = (length(hit - uCenter) - uRing.x) / (uRing.y - uRing.x);
          col *= 1.0 - ringAlpha(rr) * 0.78;
        }
      }
    }

    // the atmosphere seen edge-on, on the lit side
    float mu = max(dot(S, V), 0.0);
    col += uAtm * pow(1.0 - mu, 3.0) * smoothstep(-0.25, 0.5, dot(S, L)) * uAtmK;

    // worlds further down the flight sink back into the dark
    col *= uDim;

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

/** the thin shell of air around a world, seen past its edge */
const ATMOS_FRAG = /* glsl */ `
  uniform vec3 uAtm;
  uniform float uAtmK;
  uniform vec3 uLight;
  uniform float uDim;
  varying vec3 vNormal;
  varying vec3 vWorld;
  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(cameraPosition - vWorld);
    float mu = abs(dot(N, V));
    // brightest just past the limb, gone at the shell's outer edge
    float f = pow(1.0 - mu, 2.0) * smoothstep(0.0, 0.35, mu);
    float lit = smoothstep(-0.3, 0.6, dot(N, normalize(uLight)));
    gl_FragColor = vec4(uAtm, f * lit * uAtmK * 1.4 * uDim);
    #include <colorspace_fragment>
  }
`;

/** moons and anything else small and solid: grey rock, lit by the same sun */
const ROCK_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uLight;
  varying vec3 vNormal;
  varying vec3 vWorld;
  varying vec3 vLocal;
  ${NOISE_3D}
  void main() {
    vec3 p = normalize(vLocal) * 3.0;
    float n = vnoise3(p) * 0.5 + vnoise3(p * 2.1) * 0.3 + vnoise3(p * 4.3) * 0.2;
    vec3 albedo = uColor * (0.7 + 0.5 * n);
    float d = max(dot(normalize(vNormal), normalize(uLight)), 0.0);
    gl_FragColor = vec4(albedo * (d * 1.15 + 0.02), 1.0);
    #include <colorspace_fragment>
  }
`;

function useRockMaterial(color: string, light: THREE.Vector3) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: SURFACE_VERT,
        fragmentShader: ROCK_FRAG,
        uniforms: {
          uColor: { value: new THREE.Color("#a7a29a").lerp(new THREE.Color(color), 0.18) },
          uLight: { value: light },
        },
      }),
    [color, light],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  return mat;
}

/* ── features ────────────────────────────────────────────────────────────── */

function Ring({
  radius,
  width,
  color,
  opacity,
  tilt = [0.4, 0, 0.18],
  dash = 0,
}: {
  radius: number;
  width: number;
  color: string;
  opacity: number;
  tilt?: [number, number, number];
  dash?: number;
}) {
  // a ring of arcs when dashed (pipeline stages), one band otherwise
  const parts = dash > 0 ? dash : 1;
  const gap = dash > 0 ? 0.18 : 0;
  return (
    <group rotation={tilt}>
      {Array.from({ length: parts }, (_, i) => {
        const len = (Math.PI * 2) / parts - gap;
        return (
          <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
            <ringGeometry args={[radius, radius + width, 128, 1, (i * Math.PI * 2) / parts, len]} />
            <meshBasicMaterial
              color={color}
              transparent
              opacity={opacity * (dash > 0 ? 0.55 + 0.45 * ((i % 3) / 2) : 1)}
              side={THREE.DoubleSide}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        );
      })}
    </group>
  );
}

function Moons({
  r,
  color,
  count,
  size = 0.22,
  cubes = false,
  live,
  light,
}: {
  r: number;
  color: string;
  count: number;
  size?: number;
  cubes?: boolean;
  live: Live;
  light: THREE.Vector3;
}) {
  const refs = useRef<(THREE.Object3D | null)[]>([]);
  const rock = useRockMaterial(color, light);
  useFrame((state) => {
    if (!live()) return;
    const t = state.clock.elapsedTime;
    refs.current.forEach((m, i) => {
      if (!m) return;
      const a = t * (0.35 + i * 0.07) + (i / count) * Math.PI * 2;
      const rr = r * (1.55 + (i % 2) * 0.35);
      const tilt = 0.35 + i * 0.22;
      m.position.set(Math.cos(a) * rr, Math.sin(a) * rr * Math.sin(tilt), Math.sin(a) * rr * Math.cos(tilt));
      // moons turn slowly; the mailboxes tumble
      if (cubes) m.rotation.set(t * 0.8, t * 0.6, 0);
      else m.rotation.y = t * 0.2;
    });
  });
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <mesh key={i} ref={(m) => void (refs.current[i] = m)} material={rock} raycast={() => null}>
          {cubes ? <boxGeometry args={[size * 1.4, size, size * 0.2]} /> : <sphereGeometry args={[size * (0.8 + (i % 3) * 0.2), 32, 32]} />}
        </mesh>
      ))}
    </>
  );
}

function Waves({ r, color, live }: { r: number; color: string; live: Live }) {
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  useFrame((state) => {
    if (!live()) return;
    const t = state.clock.elapsedTime;
    refs.current.forEach((m, i) => {
      if (!m) return;
      const k = (t * 0.45 + i / 3) % 1;
      m.scale.setScalar(1 + k * 1.6);
      (m.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.4;
    });
  });
  return (
    <group rotation={[0.5, 0, 0.25]}>
      {[0, 1, 2].map((i) => (
        <mesh key={i} ref={(m) => void (refs.current[i] = m)} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
          <ringGeometry args={[r * 1.12, r * 1.13, 128]} />
          <meshBasicMaterial color={color} transparent side={THREE.DoubleSide} forceSinglePass depthWrite={false} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

const BEAM_VERT = /* glsl */ `
  uniform float uH;
  varying float vAlong;
  varying float vFacing;
  void main() {
    // 0 at the satellite (the apex, +y) to 1 at the ground (the mouth)
    vAlong = 0.5 - position.y / uH;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 n = normalize(normalMatrix * normal);
    vFacing = abs(dot(n, normalize(-mv.xyz)));
    gl_Position = projectionMatrix * mv;
  }
`;
const BEAM_FRAG = /* glsl */ `
  uniform vec3 uColor;
  varying float vAlong;
  varying float vFacing;
  void main() {
    float fall = smoothstep(1.0, 0.15, vAlong) * smoothstep(0.0, 0.08, vAlong);
    float edge = 1.0 - vFacing;
    gl_FragColor = vec4(uColor * (0.05 + 0.3 * edge * edge) * fall, 1.0);
  }
`;

function Scanner({ r, color, live }: { r: number; color: string; live: Live }) {
  const sat = useRef<THREE.Group>(null);
  const beamUniforms = useMemo(() => ({ uColor: { value: new THREE.Color(color) }, uH: { value: r * 0.64 } }), [color, r]);
  useFrame((state) => {
    if (!live()) return;
    const t = state.clock.elapsedTime * 0.4;
    if (!sat.current) return;
    const rr = r * 1.55;
    sat.current.position.set(Math.cos(t) * rr, Math.sin(t * 0.7) * r * 0.5, Math.sin(t) * rr);
    // the beam always points at the planet's centre
    sat.current.lookAt(0, 0, 0);
  });
  return (
    <group ref={sat}>
      <mesh raycast={() => null}>
        <boxGeometry args={[0.26, 0.26, 0.4]} />
        <meshBasicMaterial color="#e8ecf5" toneMapped={false} />
      </mesh>
      <mesh position={[0, 0, 0]} raycast={() => null}>
        <boxGeometry args={[1.1, 0.04, 0.22]} />
        <meshBasicMaterial color={color} toneMapped={false} />
      </mesh>
      {/* the beam: a cone from the satellite down to the surface, its point
          at the satellite (the cone's apex is its +y, turned here to face
          back along -z) and its mouth on the ground; light that thins out
          as it falls, and from the sides more than face on, so it never
          reads as a solid disc */}
      <mesh position={[0, 0, r * 0.32]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
        <coneGeometry args={[r * 0.3, r * 0.64, 40, 1, true]} />
        <shaderMaterial
          vertexShader={BEAM_VERT}
          fragmentShader={BEAM_FRAG}
          uniforms={beamUniforms}
          transparent
          side={THREE.DoubleSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

function Cage({ r, color, live }: { r: number; color: string; live: Live }) {
  const ref = useRef<THREE.LineSegments>(null);
  const geo = useMemo(() => new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(r * 1.35, 1)), [r]);
  useEffect(() => () => geo.dispose(), [geo]);
  useFrame((state) => {
    if (live() && ref.current) ref.current.rotation.set(state.clock.elapsedTime * 0.08, state.clock.elapsedTime * 0.12, 0);
  });
  return (
    <lineSegments ref={ref} geometry={geo} raycast={() => null}>
      <lineBasicMaterial color={color} transparent opacity={0.26} toneMapped={false} />
    </lineSegments>
  );
}

/** rings like a real ringed planet's: hundreds of fine bands of ice, a dark
    gap, thinning at both edges, lit by the same sun (see the booking world) */
const RING_VERT = /* glsl */ `
  varying vec3 vLocal;
  varying vec3 vWorld;
  void main() {
    vLocal = position;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const RING_FRAG = /* glsl */ `
  uniform vec3 uTint;
  uniform vec3 uLight;
  uniform float uInner;
  uniform float uOuter;
  uniform vec3 uCenter;
  uniform float uRadius;
  uniform vec3 uRingN;
  varying vec3 vLocal;
  varying vec3 vWorld;
  ${RING_PATTERN}
  void main() {
    float r = (length(vLocal.xy) - uInner) / (uOuter - uInner);
    float bands = ringBands(r);
    float a = ringAlpha(r);
    vec3 L = normalize(uLight);
    // dusty ice, warm grey, a touch of the world's colour
    vec3 col = mix(vec3(0.86, 0.82, 0.74), uTint, 0.18) * (0.72 + 0.5 * bands);
    // lit by how squarely the sun falls on the ring's plane; the thin parts
    // let some through, so the far face is dim rather than black
    float face = abs(dot(uRingN, L));
    col *= 0.35 + 0.85 * pow(face, 0.6);
    // the world's shadow across the rings, with a soft edge
    vec3 toC = uCenter - vWorld;
    float along = dot(toC, L);
    if (along > 0.0) {
      float miss = length(toC - L * along);
      col *= mix(0.05, 1.0, smoothstep(uRadius * 0.96, uRadius * 1.04, miss));
    }
    gl_FragColor = vec4(col, a * 0.88);
    #include <colorspace_fragment>
  }
`;

/** how the rings are tilted, and so the plane they shadow their world from */
const RING_TILT = new THREE.Euler(0.42, 0, 0.2);
const RING_N = new THREE.Vector3(0, 1, 0).applyEuler(RING_TILT);
const RING_SPAN = [1.3, 2.05] as const;

function PlanetRings({ r, color, light, center }: { r: number; color: string; light: THREE.Vector3; center: THREE.Vector3 }) {
  const inner = r * RING_SPAN[0];
  const outer = r * RING_SPAN[1];
  const uniforms = useMemo(
    () => ({
      uTint: { value: new THREE.Color(color) },
      uLight: { value: light },
      uInner: { value: inner },
      uOuter: { value: outer },
      uCenter: { value: center },
      uRadius: { value: r },
      uRingN: { value: RING_N },
    }),
    [color, light, inner, outer, center, r],
  );
  return (
    <group rotation={RING_TILT}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
        <ringGeometry args={[inner, outer, 192, 1]} />
        <shaderMaterial vertexShader={RING_VERT} fragmentShader={RING_FRAG} uniforms={uniforms} transparent side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
    </group>
  );
}

function FeatureFor({
  kind,
  r,
  color,
  live,
  light,
  center,
}: {
  kind: Feature;
  r: number;
  color: string;
  live: Live;
  light: THREE.Vector3;
  center: THREE.Vector3;
}) {
  switch (kind) {
    case "moons":
      return <Moons r={r} color={color} count={4} live={live} light={light} />;
    case "halo":
      return (
        <>
          <Ring radius={r * 1.5} width={0.03} color={color} opacity={0.8} tilt={[0.9, 0.2, 0.3]} />
          <Ring radius={r * 1.75} width={0.02} color="#e8ecf5" opacity={0.35} tilt={[-0.6, 0.1, -0.4]} />
          <Moons r={r * 0.95} color="#e8ecf5" count={1} size={0.2} live={live} light={light} />
        </>
      );
    case "waves":
      return <Waves r={r} color={color} live={live} />;
    case "rings":
      return (
        <PlanetRings r={r} color={color} light={light} center={center} />
      );
    case "segments":
      return <Ring radius={r * 1.45} width={r * 0.05} color={color} opacity={0.5} dash={5} tilt={[0.35, 0, -0.2]} />;
    case "scanner":
      return <Scanner r={r} color={color} live={live} />;
    case "cage":
      return <Cage r={r} color={color} live={live} />;
    case "forge":
      return <Moons r={r} color={color} count={6} size={0.2} cubes live={live} light={light} />;
  }
}

/* ── the screen ──────────────────────────────────────────────────────────── */


/** Fetched through Next's image optimizer, at a size a floating screen needs:
 *  the raw screenshots are full-resolution PNGs. The address comes from Next
 *  itself (getImageProps), so it always uses a width and quality the
 *  optimizer is configured to accept; a hand-built one asked for a quality it
 *  refused, and every screen failed in production. */
function useScreenTexture(image: StaticImageData | undefined) {
  const tex = useMemo(() => {
    if (!image || typeof window === "undefined") return null;
    const width = 540; // drawn at 2x, so the optimizer serves 1080 wide
    const { props } = getImageProps({
      src: image,
      alt: "",
      width,
      height: Math.round((width * image.height) / image.width),
    });
    // decoded off the main thread and sent up before the flight gets here
    // (see texture-load)
    const t = loadTexture(props.src, (loaded) => {
      loaded.userData.ready = true;
    });
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, [image]);
  useEffect(() => () => tex?.dispose(), [tex]);
  return tex;
}

/* Each world projects its interface as a hologram: a cone of light from a
   lens on its surface, and the screen built out of light at the end of it.
   Arriving at a world the beam comes on first and the screen builds up row
   by row from the projector's side; leaving, it collapses. The screenshot
   stays sharp enough to read: the hologram is in the light around it (scan
   lines finer than a pixel row of the image, a slow sweep, colour fringes
   towards the edges, a glowing frame), not in smearing the picture. */

/** world units of glow and corner marks around the picture */
const HOLO_MARGIN = 0.22;

const HOLO_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const HOLO_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uReady;
  uniform vec3 uTint;
  uniform float uTime;
  /** how far the build has got, 0 → 1 */
  uniform float uBuild;
  /** the whole plane, and the picture inside it, in world units */
  uniform vec2 uSize;
  uniform float uMargin;
  varying vec2 vUv;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  void main() {
    vec2 p = vUv * uSize;
    vec2 inner = uSize - 2.0 * uMargin;
    vec2 q = (p - uMargin) / inner; // the picture's own 0–1
    // distance outside the picture's edge (0 inside), and inside it to the edge
    vec2 out2 = max(max(-q, q - 1.0), 0.0) * inner;
    float outside = length(out2);
    float toEdge = min(min(q.x, 1.0 - q.x) * inner.x, min(q.y, 1.0 - q.y) * inner.y);

    // the build: rows of light rising from the projector's side
    float front = uBuild * 1.12 - 0.06;
    float built = smoothstep(front + 0.015, front - 0.015, q.y);
    // its bright leading edge, across the picture only, gone once it is up
    float across = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
    float edgeLine = exp(-pow((q.y - front) * 70.0, 2.0)) * across * (1.0 - smoothstep(0.9, 1.0, uBuild));

    // a ragged glitch just behind the building edge, and now and then after
    float row = floor(q.y * 90.0);
    float tick = floor(uTime * 18.0);
    float nearFront = exp(-pow((q.y - front) * 9.0, 2.0)) * (1.0 - smoothstep(0.9, 1.0, uBuild));
    float now = step(0.985, hash(vec2(tick, 3.7)));
    float jolt = (hash(vec2(row, tick)) - 0.5) * (nearFront * 0.05 + now * step(0.8, hash(vec2(row * 0.3, tick))) * 0.012);
    vec2 uv = vec2(q.x + jolt, q.y);

    vec3 col = vec3(0.0);
    float a = 0.0;
    if (q.x >= 0.0 && q.x <= 1.0 && q.y >= 0.0 && q.y <= 1.0) {
      // colour fringes, growing towards the edges like an imperfect lens
      vec2 c = uv - 0.5;
      vec2 split = c * (0.0025 + dot(c, c) * 0.006);
      vec3 img = vec3(texture2D(uMap, uv + split).r, texture2D(uMap, uv).g, texture2D(uMap, uv - split).b);
      img = mix(vec3(0.04, 0.07, 0.1), img, uReady);
      // projected light: lifted a little and leaning towards the world's tint
      float lum = dot(img, vec3(0.299, 0.587, 0.114));
      img = mix(img, uTint * (0.25 + lum * 1.25), 0.1) * 1.05;
      // scan lines, in screen pixels so they stay fine at any distance
      float scan = 0.93 + 0.07 * sin(gl_FragCoord.y * 1.9);
      // a band of brighter light sweeping slowly down
      float sweep = exp(-pow((fract(uTime * 0.11) * 1.4 - 0.2 - (1.0 - q.y)) * 9.0, 2.0)) * 0.16;
      col = img * scan + uTint * sweep;
      a = 0.9;
      // the frame, a fine line of light at the picture's edge
      float frame = smoothstep(0.02, 0.0, toEdge);
      col += uTint * frame * 0.9;
    }
    // corner marks just outside it
    vec2 o = max(abs(p - uSize * 0.5) - inner * 0.5, 0.0);
    vec2 cor = abs(p - uSize * 0.5) - inner * 0.5;
    float lx = step(0.05, cor.x) * step(cor.x, 0.075) * step(-0.28, cor.y) * step(cor.y, 0.075);
    float ly = step(0.05, cor.y) * step(cor.y, 0.075) * step(-0.28, cor.x) * step(cor.x, 0.075);
    float bracket = max(lx, ly) * step(0.0, o.x + o.y + 0.001);
    // a soft glow round it all
    float glow = exp(-outside * 9.0) * 0.32 * step(0.0001, outside);

    float flicker = 0.965 + 0.035 * sin(uTime * 41.0) * sin(uTime * 7.3);
    col = col + uTint * (bracket * 1.1 + edgeLine * 2.2);
    a = max(a * built, max(bracket * 0.9, glow) * smoothstep(0.0, 0.3, uBuild));
    a = max(a, edgeLine * 0.9);
    vec3 rgb = mix(uTint * 1.4, col, step(0.0001, a - glow));
    gl_FragColor = vec4(rgb * flicker, a * flicker);
    if (gl_FragColor.a < 0.004) discard;
  }
`;

const HOLO_BEAM_VERT = /* glsl */ `
  attribute float aK;
  varying float vK;
  void main() {
    vK = aK;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const HOLO_BEAM_FRAG = /* glsl */ `
  uniform vec3 uTint;
  uniform float uTime;
  uniform float uOn;
  uniform float uEdge;
  varying float vK;
  void main() {
    // brightest at the lens, thinning as it spreads; pulses climbing it
    float body = pow(1.0 - vK, 1.6) * 0.75 + 0.25;
    float pulse = 0.65 + 0.35 * sin((vK - uTime * 0.55) * 34.0);
    float a = body * pulse * uOn * mix(0.14, 0.6, uEdge);
    gl_FragColor = vec4(uTint * 1.3, a);
  }
`;

function Screen({ spot, image, color, live, near }: { spot: PlanetSpot; image: StaticImageData; color: string; live: Live; near: () => number }) {
  const tex = useScreenTexture(image);
  const aspect = image.width / image.height;
  const group = useRef<THREE.Group>(null);
  // a phone frames each world in a narrow column: the picture is a little
  // smaller there, and floats over the world's shoulder rather than beside it
  const phone = useThree((s) => s.size.width < 768);
  const w = spot.radius * (phone ? 1.15 : 1.35);
  const h = w / aspect;
  // beside the planet, a little forward and above, facing the camera that
  // looks at it: clear of the planet's edge, so the beam crosses open space
  const base = useMemo(
    () =>
      spot.center
        .clone()
        .addScaledVector(spot.right, spot.radius * (phone ? 1.08 : 1.35))
        .addScaledVector(spot.up, spot.radius * (phone ? 1.02 : 0.9))
        .addScaledVector(spot.eye.clone().sub(spot.center).normalize(), spot.radius * 0.45),
    [spot, phone],
  );
  /** the lens: on the planet's visible edge, out to the side and a little
      up, so the light rises across open space to the picture and is seen
      side-on rather than end-on */
  const lensAt = useMemo(
    () =>
      spot.center
        .clone()
        .addScaledVector(
          spot.right.clone().multiplyScalar(phone ? 0.8 : 0.94).addScaledVector(spot.up, phone ? 0.6 : 0.34).normalize(),
          spot.radius * 1.005,
        ),
    [spot, phone],
  );

  const holo = useMemo(
    () => ({
      uMap: { value: tex },
      uReady: { value: 0 },
      uTint: { value: new THREE.Color(color) },
      uTime: { value: 0 },
      uBuild: { value: 0 },
      uSize: { value: new THREE.Vector2(w + HOLO_MARGIN * 2, h + HOLO_MARGIN * 2) },
      uMargin: { value: HOLO_MARGIN },
    }),
    [tex, color, w, h],
  );

  /* The beam: a cone from the lens on the surface to the picture's corners,
     its faces faint and its edges brighter. Five points, rewritten each
     frame the screen moves. */
  const beam = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(15), 3));
    geo.setAttribute("aK", new THREE.BufferAttribute(new Float32Array([0, 1, 1, 1, 1]), 1));
    const faces = geo.clone();
    faces.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1]);
    const edges = geo.clone();
    edges.setIndex([0, 1, 0, 2, 0, 3, 0, 4]);
    geo.dispose();
    return { faces, edges };
  }, []);
  useEffect(
    () => () => {
      beam.faces.dispose();
      beam.edges.dispose();
    },
    [beam],
  );
  const beamUniforms = useMemo(
    () =>
      [0, 1].map((edge) => ({
        uTint: { value: new THREE.Color(color) },
        uTime: { value: 0 },
        uOn: { value: 0 },
        uEdge: { value: edge },
      })),
    [color],
  );

  /* Written every frame through refs, never through the memoised values:
     the same rule as the planets' own surfaces. */
  const holoMat = useRef<THREE.ShaderMaterial>(null);
  const faceMesh = useRef<THREE.Mesh>(null);
  const edgeLines = useRef<THREE.LineSegments>(null);
  const lens = useRef<THREE.Sprite>(null);
  const work = useRef({ v: new THREE.Vector3(), lens: new THREE.Vector3(), build: 0 });

  useFrame((state, delta) => {
    if (!group.current) return;
    // out of range it is dark, and builds afresh the next time it is reached
    if (!live()) {
      work.current.build = 0;
      return;
    }
    const t = state.clock.elapsedTime;
    const g = group.current;
    g.position.copy(base).addScaledVector(spot.up, Math.sin(t * 0.8 + spot.radius) * 0.12);
    g.lookAt(spot.eye);
    g.rotateY(-0.32);
    g.updateMatrixWorld();

    // arriving it builds over a second or so; leaving it collapses faster
    const job = work.current;
    const target = near() < 0.4 ? 1 : 0;
    const dt = Math.min(delta, 0.05);
    job.build = target > job.build ? Math.min(1, job.build + dt / 1.6) : Math.max(0, job.build - dt / 0.45);
    const k = job.build;
    // the beam comes on first, the picture builds after it
    const on = Math.min(1, k / 0.25);
    const build = Math.max(0, (k - 0.18) / 0.82);
    const hu = holoMat.current?.uniforms;
    if (hu) {
      hu.uTime.value = t;
      hu.uBuild.value = 1 - (1 - build) ** 2;
      hu.uReady.value = tex?.userData.ready ? 1 : 0;
    }
    for (const m of [faceMesh.current?.material, edgeLines.current?.material]) {
      const u = (m as THREE.ShaderMaterial | undefined)?.uniforms;
      if (!u) continue;
      u.uTime.value = t;
      u.uOn.value = on * on;
    }
    g.visible = k > 0.001;
    if (!faceMesh.current || !edgeLines.current) return;

    job.lens.copy(lensAt);
    const pos = faceMesh.current.geometry.getAttribute("position") as THREE.BufferAttribute;
    pos.setXYZ(0, job.lens.x, job.lens.y, job.lens.z);
    const corners = [
      [-w / 2, -h / 2],
      [w / 2, -h / 2],
      [w / 2, h / 2],
      [-w / 2, h / 2],
    ];
    corners.forEach(([x, y], i) => {
      job.v.set(x, y, 0);
      g.localToWorld(job.v);
      pos.setXYZ(i + 1, job.v.x, job.v.y, job.v.z);
    });
    pos.needsUpdate = true;
    // the two share one position buffer's worth of points; copy it across
    const epos = edgeLines.current.geometry.getAttribute("position") as THREE.BufferAttribute;
    (epos.array as Float32Array).set(pos.array as Float32Array);
    epos.needsUpdate = true;
    if (lens.current) {
      lens.current.position.copy(job.lens);
      lens.current.scale.setScalar(spot.radius * (0.22 + 0.04 * Math.sin(t * 6)) * on);
      lens.current.visible = on > 0.01;
    }
  });

  const glow = useMemo(() => {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.2, "rgba(255,255,255,0.55)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    return t;
  }, []);
  useEffect(() => () => glow?.dispose(), [glow]);

  return (
    <>
      {beamUniforms.map((uniforms, edge) => {
        const material = (
          <shaderMaterial
            vertexShader={HOLO_BEAM_VERT}
            fragmentShader={HOLO_BEAM_FRAG}
            uniforms={uniforms}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        );
        return edge ? (
          <lineSegments key="edges" ref={edgeLines} geometry={beam.edges} frustumCulled={false} raycast={() => null}>
            {material}
          </lineSegments>
        ) : (
          <mesh key="faces" ref={faceMesh} geometry={beam.faces} frustumCulled={false} raycast={() => null}>
            {material}
          </mesh>
        );
      })}
      <sprite ref={lens} raycast={() => null}>
        <spriteMaterial map={glow} color={color} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </sprite>
      <group ref={group}>
        <mesh raycast={() => null} renderOrder={2}>
          <planeGeometry args={[w + HOLO_MARGIN * 2, h + HOLO_MARGIN * 2]} />
          <shaderMaterial
            ref={holoMat}
            vertexShader={HOLO_VERT}
            fragmentShader={HOLO_FRAG}
            uniforms={holo}
            transparent
            depthWrite={false}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
      </group>
    </>
  );
}

/* ── one world ───────────────────────────────────────────────────────────── */

function World({ spot, index }: { spot: PlanetSpot; index: number }) {
  const project = flightProjects[index];
  const tint = TINT[spot.slug] ?? "#22d3ee";
  const body = useRef<THREE.Mesh>(null);
  const surface = useRef<THREE.ShaderMaterial>(null);
  const atmos = useRef<THREE.ShaderMaterial>(null);
  /** the baked relief, once it lands (see queueRelief) */
  const baked = useRef<{ tex: THREE.Texture; width: number } | null>(null);
  const root = useRef<THREE.Group>(null);
  const feature = useRef<THREE.Group>(null);
  const screen = useRef<THREE.Group>(null);
  const lit = useRef(1);

  const uniforms = useMemo(() => {
    const look = LOOK[spot.slug] ?? DEFAULT_LOOK;
    // light from the sun behind the camera, pushed to the planet's outer side
    const side = spot.center.x >= 0 ? 1 : -1;
    const toward = spot.center.clone().negate().normalize().add(new THREE.Vector3(side * 0.6, 0.45, 0)).normalize();
    /* then swung further round from the camera, to about 64°: a world lit
       nearly face-on reads as a flat disc; one with a clear night side and a
       soft terminator reads as a sphere hanging in space */
    const view = spot.eye.clone().sub(spot.center).normalize();
    const across = toward.clone().addScaledVector(view, -toward.dot(view)).normalize();
    const PHASE = (64 * Math.PI) / 180;
    const light = view.multiplyScalar(Math.cos(PHASE)).addScaledVector(across, Math.sin(PHASE)).normalize();
    const ringed = (FEATURE[spot.slug] ?? "halo") === "rings";
    return {
      uC1: { value: new THREE.Color(look.c[0]) },
      uC2: { value: new THREE.Color(look.c[1]) },
      uC3: { value: new THREE.Color(look.c[2]) },
      uC4: { value: new THREE.Color(look.c[3]) },
      uAtm: { value: new THREE.Color(look.atm[0]) },
      uAtmK: { value: look.atm[1] },
      uKind: { value: look.kind },
      uSea: { value: look.sea ?? 0 },
      uLight: { value: light },
      uTime: { value: 0 },
      uSeed: { value: index * 7.31 },
      uDim: { value: 1 },
      uBand: { value: look.band ?? 1 },
      uCenter: { value: spot.center },
      uRingN: { value: RING_N },
      // a world with rings is shadowed by them; the rest pass 0 and skip it
      uRing: { value: new THREE.Vector2(ringed ? spot.radius * RING_SPAN[0] : 0, ringed ? spot.radius * RING_SPAN[1] : 0) },
      uRelief: { value: null as THREE.Texture | null },
      uHasRelief: { value: 0 },
      uReliefW: { value: 1024 },
      ...LOOPS(),
    };
  }, [spot, index]);

  // a solid world's relief, baked once (a gas giant has none)
  useEffect(() => {
    const kind = uniforms.uKind.value;
    if (kind === 0) return;
    const stop = queueRelief(kind, uniforms.uSeed.value, (tex, width) => {
      baked.current = { tex, width };
    });
    return () => {
      stop();
      baked.current = null;
    };
  }, [uniforms]);

  useFrame((state) => {
    if (flight.chapter !== "system") {
      if (root.current) root.current.visible = false;
      return;
    }
    const t = state.clock.elapsedTime;
    const mat = surface.current;
    if (mat) {
      mat.uniforms.uTime.value = t;
      // the relief, handed to the material itself (each material holds its
      // own copy of the uniforms, so writing to the shared object reaches
      // neither), fading in over half a second once baked
      const relief = baked.current;
      if (relief && mat.uniforms.uRelief.value !== relief.tex) {
        mat.uniforms.uRelief.value = relief.tex;
        mat.uniforms.uReliefW.value = relief.width;
      }
      const has = mat.uniforms.uHasRelief;
      has.value = relief ? Math.min(1, has.value + 1 / 30) : 0;
    }
    if (body.current) body.current.rotation.y = t * 0.06 + index;
    // the world in view is lit in full; the ones ahead wait, dimmed, in the
    // dark; the ones behind are gone
    const d = FIRST_PLANET + index - flight.u;
    // and none of them shows in the hero: they come out of the dark as the
    // camera dives past the sun
    const emerge = Math.min(1, Math.max(0, (flight.u - 0.35) / 0.65));
    if (root.current) root.current.visible = d > -1.2 && d < 3.2 && emerge > 0;
    // tuned to a role, a world that doesn't fit stays in the dark (eased, so
    // re-tuning fades it rather than switching it)
    lit.current += (tuneLight(spot.slug) - lit.current) * 0.08;
    const dim = (d <= 0.5 ? 1 : Math.max(0.12, 1 - (d - 0.5) * 1.1)) * emerge * lit.current;
    if (mat) mat.uniforms.uDim.value = dim;
    // the glow dims with the world (it holds its own copy of the uniforms),
    // and beats, like a heart, while the product behind it is live (lib/pulse)
    const live = beat(spot.slug);
    const thump = live ? Math.pow(Math.max(0, Math.sin(t * 2.4)), 12) + 0.6 * Math.pow(Math.max(0, Math.sin(t * 2.4 - 0.5)), 12) : 0;
    if (atmos.current) atmos.current.uniforms.uDim.value = dim * (1 + live * (0.25 + 0.9 * thump));
    if (feature.current) feature.current.visible = d < 0.9;
    if (screen.current) screen.current.visible = Math.abs(d) < 0.7 && !flight.dive;
  });

  const image = project?.image;
  // a world's feature and screen move only while the camera is near it
  const near = useMemo(() => {
    const at = FIRST_PLANET + index;
    return {
      feature: () => flight.chapter === "system" && Math.abs(at - flight.u) < 0.9,
      screen: () => flight.chapter === "system" && Math.abs(at - flight.u) < 0.7,
      /** how far the camera is from this world's stop */
      distance: () => Math.abs(at - flight.u),
    };
  }, [index]);
  return (
    <group ref={root}>
      <group position={spot.center}>
        <mesh ref={body} raycast={() => null}>
          <sphereGeometry args={[spot.radius, 128, 128]} />
          <shaderMaterial ref={surface} vertexShader={SURFACE_VERT} fragmentShader={SURFACE_FRAG} uniforms={uniforms} />
        </mesh>
        <mesh scale={1.045} raycast={() => null}>
          <sphereGeometry args={[spot.radius, 64, 64]} />
          <shaderMaterial
            ref={atmos}
            vertexShader={SURFACE_VERT}
            fragmentShader={ATMOS_FRAG}
            uniforms={uniforms}
            transparent
            side={THREE.BackSide}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
        <group ref={feature}>
          <FeatureFor kind={FEATURE[spot.slug] ?? "halo"} r={spot.radius} color={tint} live={near.feature} light={uniforms.uLight.value} center={spot.center} />
        </group>
      </group>
      <group ref={screen}>
        {image && <Screen spot={spot} image={image} color={tint} live={near.screen} near={near.distance} />}
      </group>
    </group>
  );
}

/* ── baked relief ────────────────────────────────────────────────────────────
   Each solid world's height field, worked out once on the GPU into a
   latitude/longitude texture, so lighting its relief per pixel costs three
   texture reads rather than three runs of the noise. A bake is done a strip
   at a time, one strip a frame, oldest world first, so it never stalls the
   flight; until a world's is done it is lit the old way. */
const BAKE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;
const BAKE_FRAG = /* glsl */ `
  uniform float uSeed;
  uniform float uKind;
  varying vec2 vUv;
  ${NOISE_3D}
  ${RELIEF_LIB}
  void main() {
    float lon = (vUv.x - 0.5) * 6.28318531;
    float lat = (vUv.y - 0.5) * 3.14159265;
    vec3 p = vec3(cos(lat) * cos(lon), sin(lat), cos(lat) * sin(lon));
    gl_FragColor = vec4(reliefAt(p + vec3(uSeed), int(uKind + 0.5)), 0.0, 0.0, 1.0);
  }
`;
/** rows baked per frame */
const BAKE_ROWS = 32;
type BakeJob = (gl: THREE.WebGLRenderer) => boolean;
const bakeQueue: BakeJob[] = [];
let bakeRig: { scene: THREE.Scene; camera: THREE.Camera; quad: THREE.Mesh } | null = null;

function queueRelief(kind: number, seed: number, onDone: (tex: THREE.Texture, width: number) => void) {
  let rt: THREE.WebGLRenderTarget | null = null;
  let row = 0;
  let cancelled = false;
  const material = new THREE.ShaderMaterial({
    vertexShader: BAKE_VERT,
    fragmentShader: BAKE_FRAG,
    uniforms: { uSeed: { value: seed }, uKind: { value: kind }, ...LOOPS() },
    depthTest: false,
    depthWrite: false,
  });
  // the bake's shader, compiled before the first strip (see below)
  let shader: "no" | "wait" | "ok" = "no";
  const job: BakeJob = (gl) => {
    if (cancelled) return true;
    if (!rt) {
      // a float target to draw into; without one, the world keeps the old way
      const ext = gl.extensions;
      if (!gl.capabilities.isWebGL2 || !(ext.has("EXT_color_buffer_float") || ext.has("EXT_color_buffer_half_float"))) return true;
      // craters want the finest grain. A phone gets the same: at half, one
      // texel of relief spanned several pixels near the shadow line, and the
      // light stepped texel to texel there in visible squares
      const w = kind === 3 ? 2048 : 1024;
      // full floats where they can be filtered, half where they can't
      const full = ext.has("EXT_color_buffer_float") && ext.has("OES_texture_float_linear");
      rt = new THREE.WebGLRenderTarget(w, w / 2, {
        type: full ? THREE.FloatType : THREE.HalfFloatType,
        format: THREE.RedFormat,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        wrapS: THREE.RepeatWrapping,
        wrapT: THREE.ClampToEdgeWrapping,
        generateMipmaps: false,
        depthBuffer: false,
      });
    }
    if (!bakeRig) {
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
      quad.frustumCulled = false;
      const scene = new THREE.Scene();
      scene.add(quad);
      bakeRig = { scene, camera: new THREE.Camera(), quad };
    }
    bakeRig.quad.material = material;
    /* The bake's shader is handed to the browser to compile on its own
       threads, and the first strip waits for it: compiled by the first
       strip instead, it held the page for half a second, just after the
       intro had handed over. Compiled for the same kind of target it draws
       into, so it is the very program the strips will use (the bakes after
       the first share it, and find it ready). */
    if (shader !== "ok") {
      if (shader === "no") {
        shader = "wait";
        const was = gl.getRenderTarget();
        gl.setRenderTarget(rt);
        let ready: Promise<unknown> = Promise.resolve();
        try {
          ready = gl.compileAsync(bakeRig.scene, bakeRig.camera);
        } catch {
          // nothing lost: the first strip compiles it
        }
        gl.setRenderTarget(was);
        const go = () => void (shader = "ok");
        ready.then(go, go);
      }
      return false;
    }
    rt.scissor.set(0, row, rt.width, BAKE_ROWS);
    rt.scissorTest = true;
    const before = gl.getRenderTarget();
    const autoClear = gl.autoClear;
    gl.autoClear = false;
    gl.setRenderTarget(rt);
    gl.render(bakeRig.scene, bakeRig.camera);
    gl.setRenderTarget(before);
    gl.autoClear = autoClear;
    row += BAKE_ROWS;
    if (row < rt.height) return false;
    rt.scissorTest = false;
    onDone(rt.texture, rt.width);
    return true;
  };
  bakeQueue.push(job);
  return () => {
    cancelled = true;
    material.dispose();
    rt?.dispose();
  };
}

/* The bakes wait until the intro film has handed over and the hero's
   planets have been flung into orbit: those worlds are far down the page,
   and a strip baked every frame in the middle of the launch is what made it
   stutter. A returning visitor (no film: the root is marked data-booted
   before first paint) bakes at once. */
let bakeAfter = Infinity;
if (typeof window !== "undefined") {
  if (document.documentElement.hasAttribute("data-booted")) bakeAfter = 0;
  else window.addEventListener("boot-complete", () => (bakeAfter = Math.min(bakeAfter, performance.now() + 2600)), { once: true });
}

/** works through the bake queue, one strip a frame */
function ReliefBaker() {
  const gl = useThree((s) => s.gl);
  const asked = useRef(0);
  useFrame(() => {
    // loaded after the hand-over (the film skipped at once): the session
    // already says it is over, so the bakes start a moment later
    if (bakeAfter === Infinity && asked.current++ % 30 === 0 && readStore("session", "booted") === "1") bakeAfter = performance.now() + 2600;
    if (performance.now() < bakeAfter) return;
    const job = bakeQueue[0];
    if (job && job(gl)) bakeQueue.shift();
  });
  return null;
}

export function ProjectPlanets() {
  return (
    <>
      <ReliefBaker />
      {planetLayout.map((spot, i) => (
        <World key={spot.slug} spot={spot} index={i} />
      ))}
    </>
  );
}

/* ── the corridor ────────────────────────────────────────────────────────────
   Dust strewn along the whole flight path. Stars at infinity never move as
   the camera does; these are near enough to stream past, and they are what
   makes the flight read as speed. */
const DUST = 2600;

export function CorridorDust({ color }: { color: string }) {
  const ref = useRef<THREE.Points>(null);
  const { geometry, material } = useMemo(() => {
    const rand = mulberry32(7);
    const end = planetLayout.at(-1)?.center.z ?? -220;
    const pos = new Float32Array(DUST * 3);
    const size = new Float32Array(DUST);
    const alpha = new Float32Array(DUST);
    const seed = new Float32Array(DUST);
    for (let i = 0; i < DUST; i++) {
      const z = 30 + rand() * (end - 60);
      const a = rand() * Math.PI * 2;
      const r = 4 + Math.pow(rand(), 0.6) * 40;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = Math.sin(a) * r * 0.6 - 3;
      pos[i * 3 + 2] = z;
      size[i] = 1 + rand() * 2.2;
      alpha[i] = 0.25 + rand() * 0.55;
      seed[i] = rand();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    geo.setAttribute("aAlpha", new THREE.BufferAttribute(alpha, 1));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    return { geometry: geo, material: speckMaterial(new THREE.Color(color).lerp(new THREE.Color("#ffffff"), 0.55), 0.4) };
  }, [color]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  useFrame((state) => {
    if (flight.chapter !== "system") return;
    const mat = ref.current?.material as THREE.ShaderMaterial | undefined;
    if (mat) mat.uniforms.uTime.value = state.clock.elapsedTime;
  });
  return <points ref={ref} geometry={geometry} material={material} frustumCulled={false} raycast={() => null} />;
}
