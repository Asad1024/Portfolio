"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { NOISE_3D } from "./glsl";
import { stackOrbits, type StackBand } from "@/lib/data";
import { techColor, techGlyph } from "../tech-icon";
import { flight } from "@/lib/flight";
import { PULL_MS } from "@/lib/hero-spot";

/** the system's own parts only work while the camera is in the system */
const inSystem = () => flight.chapter === "system" && systemLook.k > 0.01;

/* ── the hero solar system ──────────────────────────────────────────────────
   Fourteen technologies across eleven orbit lines, each tinted its own
   brand colour and carrying its own inclination. Every one travels the same
   way round, counterclockwise from above the plane, and at the same angular
   speed, so the evenly spread layout holds however long the page is open. It
   all runs off a single clock in useFrame; there is no per-body state, so the whole stack costs one
   render.

   The system is one part of the home page's single 3D scene (see universe),
   which owns the canvas and the camera. This file is only ever reached
   through that scene's dynamic() import with ssr:false. */

/* ── what a radius means ───────────────────────────────────────────────────
   Distance from the star is a layer of the stack, and it reads the same way
   every time: the further out a body sits, the further it is from the code
   being written.

     core        the language and the runtime everything else is written on
     frameworks  what the products are actually built with
     services    what those products talk to

   Anything added later goes in the band its role belongs to — the rule is
   only worth having if it survives the next technology.

   Radii and tilts are render concerns and live here; which technology
   belongs to which band is content and lives in data.ts. */
const BANDS: Record<StackBand["band"], { radius: number; tilt: number }> = {
  core: { radius: 3.7, tilt: 0.1 },
  frameworks: { radius: 5.6, tilt: -0.18 },
  services: { radius: 7.55, tilt: 0.26 },
};

/** How fast the whole system turns, in radians a second: a full turn in about 40s. */
const ORBIT_SPEED = 0.155;

/** Clear of the corona's outer shell (1.5 × 1.75 × 0.9 = 2.36) with room to
 *  spare, so nothing ever rides through the star. */
const MIN_RADIUS = 3.2;

/** One size for every body. Nothing else scales it but depth — see Planet. */
const BODY_SIZE = 0.36;

/** Where the camera sits. Its distance from the star is also what converts a
 *  body's world size into the fixed on-screen size its sprite is drawn at. */
export const CAMERA_POSITION: [number, number, number] = [0, 20.8, 22.7];
const CAMERA_DISTANCE = Math.hypot(...CAMERA_POSITION);

type Body = {
  tech: string;
  color: string;
  radius: number;
  speed: number;
  phase: number;
  tilt: number;
};

/* Every body is placed by (band, index) and its position is solved from the
   ring's own parametric equation in useFrame, so an icon cannot drift off the
   ellipse drawn for it — there is only one definition of where the ring is.

   Angles are handed out evenly around the full circle rather than hashed:
   scattering by hash is what left the bottom-left crowded and the right-hand
   side empty. Each band starts at a different angle so the three do not line
   up along one spoke. */
function buildBodies(): Body[] {
  return stackOrbits.flatMap((band, bandIndex) => {
    const { radius, tilt } = BANDS[band.band];
    if (radius < MIN_RADIUS) throw new Error(`${band.band} orbits inside the star`);

    return band.members.map((tech, i) => ({
      tech,
      // monochrome marks (Next.js, OpenAI, Prisma) are officially black-or-white;
      // on this dark field that means white, not a stand-in tint
      color: techColor(tech, "#e8ecf5"),
      radius,
      tilt,
      phase: (i / band.members.length) * Math.PI * 2 + bandIndex * 0.7,
      // One speed for every band, so the system turns as one. With Kepler's
      // differing speeds (inner bands outrunning outer ones) the evenly spread
      // layout drifted apart within a minute: icons on different rings lined
      // up and piled on top of each other, and only a reload set them right.
      speed: -ORBIT_SPEED,
    }));
  });
}

/** Sprite size of the halo, and the value a flare scales up from. */
const HALO_SIZE = 11.5;

/* ── sun ────────────────────────────────────────────────────────────────── */

const CORONA_VERT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec3 vLocal;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    vLocal  = position;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vView = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

/* Photosphere: value-noise fBm sampled in object space and drifting on two
   different time scales, so the granulation churns instead of sliding. Without
   it the core is just a blown-out disc and reads as a moon, not a star. */
const SURFACE_FRAG = /* glsl */ `
  uniform vec3  uHot;
  uniform vec3  uCool;
  uniform float uTime;
  /** 0 seen from afar (the hero), 1 once the disc fills much of the screen */
  uniform float uNear;
  /* the loops count to uniforms (always 5 and 1), not to numbers written
     in: Windows' shader compiler unrolls a loop with a fixed count at every
     call, and froze the page while it did */
  uniform int   uOctaves;
  uniform int   uReach;
  varying vec3  vNormal;
  varying vec3  vView;
  varying vec3  vLocal;

  ${NOISE_3D}
  float fbm(vec3 p) {
    float s = 0.0;
    float a = 0.5;
    for (int i = 0; i < uOctaves; i++) {
      s += a * vnoise3(p);
      p *= 2.02;
      a *= 0.5;
    }
    return s;
  }

  /* cells: the distance to the nearest and second-nearest of a scatter of
     points. Granules are the cells, the dark lanes between them are where
     the two distances meet. */
  vec2 worley(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    float d1 = 9.0;
    float d2 = 9.0;
    for (int a = -uReach; a <= uReach; a++)
    for (int b = -uReach; b <= uReach; b++)
    for (int c = -uReach; c <= uReach; c++) {
      vec3 g = vec3(float(a), float(b), float(c));
      vec3 o = vec3(hash3(i + g), hash3(i + g + 19.1), hash3(i + g + 41.3));
      float d = length(g + o - f);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
    }
    return vec2(d1, d2);
  }

  void main() {
    vec3 p = normalize(vLocal);
    float mu = abs(dot(normalize(vView), normalize(vNormal)));

    // the large slow churn under everything
    float n = fbm(p * 3.2 + vec3(0.0, uTime * 0.04, 0.0));
    // granulation: bright cells of rising gas split by dark lanes, warped so
    // they are not perfect polygons, drifting so the surface boils
    vec3 gp = p * 46.0 + (vec3(fbm(p * 6.0 + uTime * 0.05), fbm(p * 6.0 + 7.3), 0.0) - 0.5) * 2.4;
    vec2 w = worley(gp + vec3(uTime * 0.12, 0.0, uTime * 0.07));
    float cell = smoothstep(0.0, 0.4, w.y - w.x);
    // a granule only shows once it is a few pixels across: smaller, it would
    // only shimmer, so it fades into the even glow it averages to
    float px = length(fwidth(gp));
    float seen = 1.0 - smoothstep(0.18, 0.45, px);
    float heat = smoothstep(0.22, 0.88, n);
    vec3 col = mix(uCool, uHot, heat);
    // the cells burn white, the lanes between them sink to the star's own
    // deeper colour rather than to grey, so it reads as plasma, not ice
    // close up the cells soften further, so it reads as glowing gas
    col = mix(col, uCool * uCool * 0.95, (1.0 - cell) * mix(0.22, 0.1, uNear) * seen);
    col *= 1.0 + (1.0 - w.x) * 0.08 * seen;
    // faculae: brighter patches that show up toward the limb
    col *= 1.0 + smoothstep(0.62, 0.8, n) * (1.0 - mu) * 0.3;
    // limb darkening: the edge is cooler and dimmer, as a real star's is
    col *= 0.7 + 0.42 * pow(mu, 0.55);
    // the centre of the disc burns through into the glare; close up, more
    // of the face does
    col = mix(col, uHot, pow(mu, mix(6.0, 2.2, uNear)) * mix(0.3, 0.55, uNear));

    gl_FragColor = vec4(col, 1.0);
  }
`;

/* Fresnel rim, brightest where the sphere turns away from the camera, with a
   slow breathing pulse. Additive + BackSide so it reads as atmosphere around
   the core rather than a shell in front of it. */

/* Both colours sit close to, but mostly within, 1.0. They used to be pushed
   several times over so a bloom pass had something to catch; with the glow
   done in-scene there is nothing to catch it, and everything above 1.0 simply
   clamps — which flattened the whole photosphere to a uniform white disc and
   threw away the fBm detail underneath.

   Keep hot and cool reasonably close: a wide spread turns the noise into
   high-contrast patches and the star starts reading as a planet with
   continents. */
const hotOf = (c: string) =>
  new THREE.Color(c).lerp(new THREE.Color("#ffffff"), 0.86).multiplyScalar(1.14);
const coolOf = (c: string) =>
  new THREE.Color(c).lerp(new THREE.Color("#ffffff"), 0.46);

/* The star's outer glow, drawn in-scene rather than by a bloom pass.

   Postprocessing renders through a composer that writes opaque pixels, which
   turns a transparent canvas into a visible rectangle — fine when the canvas
   filled the viewport, obvious the moment it sits in a column beside the type.
   An additive radial sprite gives the same soft falloff, keeps the canvas
   transparent so the page's own nebula shows through, and costs one quad
   instead of a full-screen multi-pass blur. */
function glowTexture(color: string) {
  const c = new THREE.Color(color);
  const rgb = `${(c.r * 255) | 0}, ${(c.g * 255) | 0}, ${(c.b * 255) | 0}`;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  /* One continuous falloff to zero alpha, and nothing drawn on top of it.
     Two back-side corona shells used to sit over this, and a sphere's alpha
     necessarily stops at its own silhouette — so each shell ended on a hard
     circle and the star wore two or three concentric rims. A gradient has no
     silhouette to stop at.

     The curve is deliberately front-loaded: bright core, quick shoulder, then
     a long tail that is nearly gone by 55% of the sprite. That is what keeps
     the innermost band clear of the glare rather than swimming in it. */
  g.addColorStop(0.0, "rgba(255,255,255,0.95)");
  g.addColorStop(0.08, `rgba(${rgb},0.85)`);
  g.addColorStop(0.16, `rgba(${rgb},0.42)`);
  g.addColorStop(0.26, `rgba(${rgb},0.17)`);
  g.addColorStop(0.4, `rgba(${rgb},0.06)`);
  g.addColorStop(0.62, `rgba(${rgb},0.015)`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* The glow that hugs the star's edge, for when it is seen close. The sprite
   is 5.4 across against a disc of 3 (radius 1.5 → 0.278 of the sprite), so
   the light is strongest right at the limb and gone a radius further out. */
function coronaTexture(color: string) {
  const c = new THREE.Color(color).lerp(new THREE.Color("#ffffff"), 0.35);
  const rgb = `${(c.r * 255) | 0}, ${(c.g * 255) | 0}, ${(c.b * 255) | 0}`;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0.0, `rgba(${rgb},0.65)`);
  g.addColorStop(0.5, `rgba(${rgb},0.65)`);
  g.addColorStop(0.56, `rgba(${rgb},0.46)`);
  g.addColorStop(0.68, `rgba(${rgb},0.2)`);
  g.addColorStop(0.84, `rgba(${rgb},0.06)`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** How long a flare takes to fall back to nothing, in seconds. */
const FLARE_DECAY = 1.4;

export function Sun({ color, live = inSystem }: { color: string; live?: () => boolean }) {
  const core = useRef<THREE.Mesh>(null);
  const halo = useRef<THREE.Sprite>(null);
  const lamp = useRef<THREE.PointLight>(null);

  /* Kept in a ref, not state: a flare is a value that changes every frame for
     a second and a half, and routing that through React would re-render the
     scene sixty times to say the star is slightly brighter. */
  const flare = useRef(0);
  useEffect(() => {
    const onCommand = () => {
      flare.current = 1;
    };
    window.addEventListener("shell-command", onCommand);
    window.addEventListener("sun-flare", onCommand);
    return () => {
      window.removeEventListener("shell-command", onCommand);
      window.removeEventListener("sun-flare", onCommand);
    };
  }, []);
  const glow = useMemo(() => glowTexture(color), [color]);
  useEffect(() => () => glow?.dispose(), [glow]);

  /* The uniform objects are memoised (stable identity, safe to read while
     rendering) but the per-frame clock is written through each material's own
     ref inside useFrame. Driving it the other way — mutating the memo directly
     — is the usual R3F shorthand, but it reads as mutating render state and is
     genuinely harder to reason about; going through the material keeps every
     write outside of render. */
  const surfaceMat = useRef<THREE.ShaderMaterial>(null);

  const surfaceUniforms = useMemo(
    () => ({
      uHot: { value: hotOf(color) },
      uCool: { value: coolOf(color) },
      uTime: { value: 0 },
      uNear: { value: 0 },
      uOctaves: { value: 5 },
      uReach: { value: 1 },
    }),
    [color],
  );
  const corona = useMemo(() => coronaTexture(color), [color]);
  useEffect(() => () => corona?.dispose(), [corona]);
  const coronaRef = useRef<THREE.Sprite>(null);
  const at = useMemo(() => new THREE.Vector3(), []);
  useFrame((state, delta) => {
    if (!live()) return;
    const t = state.clock.elapsedTime;
    if (surfaceMat.current) surfaceMat.current.uniforms.uTime.value = t;
    if (core.current) core.current.rotation.y = t * 0.05;

    /* How big the disc is on screen. From the hero it is a small bright
       ball, and its own halo is glow enough; when the flight passes close the
       disc fills the screen, the halo is hidden behind it, and without a glow
       hugging its edge it reads as a pale solid ball rather than a star. */
    if (core.current) {
      core.current.getWorldPosition(at);
      const cam = state.camera as THREE.PerspectiveCamera;
      const d = at.distanceTo(cam.position);
      const fov = ((cam.fov ?? 50) * Math.PI) / 180;
      const px = ((1.5 * 0.9) / (Math.max(d, 0.01) * Math.tan(fov / 2))) * (state.size.height / 2);
      const near = THREE.MathUtils.smoothstep(px, 140, 360);
      if (surfaceMat.current) surfaceMat.current.uniforms.uNear.value = near;
      if (coronaRef.current) {
        (coronaRef.current.material as THREE.SpriteMaterial).opacity = near * 0.9;
        coronaRef.current.visible = near > 0.01;
      }
    }

    /* Decays on wall-clock delta rather than frame count, so a flare lasts
       the same second and a half on a 60Hz screen and a 144Hz one. Eased
       cubically: a flare should go off hard and fade slowly, not ramp down
       linearly like a dimmer. */
    if (flare.current > 0) {
      flare.current = Math.max(0, flare.current - delta / FLARE_DECAY);
      const f = flare.current * flare.current * flare.current;
      if (halo.current) halo.current.scale.setScalar(HALO_SIZE * (1 + f * 0.34));
      if (lamp.current) lamp.current.intensity = 220 + f * 460;
      if (core.current) core.current.scale.setScalar(1 + f * 0.06);
    }
  });

  return (
    <group>
      {/* The star is two things and only two: a photosphere that writes
          depth, so bodies genuinely pass behind it, and one gradient halo
          above it. They scale together so the bloom keeps its relationship to
          the sphere. The light stays outside that scaling — its reach is in
          world units and has nothing to do with how big the sphere looks. */}
      <group scale={0.9}>
        {glow && (
          <sprite ref={halo} scale={[HALO_SIZE, HALO_SIZE, 1]} raycast={() => null}>
            <spriteMaterial
              map={glow}
              transparent
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </sprite>
        )}

        {corona && (
          <sprite ref={coronaRef} scale={[5.4, 5.4, 1]} visible={false} raycast={() => null}>
            <spriteMaterial
              map={corona}
              transparent
              opacity={0}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </sprite>
        )}

        <mesh ref={core}>
          <sphereGeometry args={[1.5, 64, 64]} />
          <shaderMaterial
            vertexShader={CORONA_VERT}
            ref={surfaceMat}
            fragmentShader={SURFACE_FRAG}
            uniforms={surfaceUniforms}
            toneMapped={false}
          />
        </mesh>
      </group>

      <pointLight ref={lamp} intensity={220} distance={90} decay={2} color={color} />
    </group>
  );
}

/** How present the system's own marks are, 0–1. The universe lowers it as
 *  the camera leaves the system behind: the marks are drawn at a fixed pixel
 *  size, so far off they would otherwise hang at full size over the planets. */
export const systemLook = { k: 1 };

const FULL = new THREE.Color("#ffffff");
const RECEDED = new THREE.Color("#5a6b7a");

/* The cursor, for the bodies near it. The scene takes no pointer events (it
   sits behind the page), so it is read off the window: a mouse only, since
   a finger on a phone is scrolling. One listener for every body. */
const cursor = { x: 0, y: 0, at: -1e9, on: false };
function watchCursor() {
  if (cursor.on || typeof window === "undefined") return;
  cursor.on = true;
  window.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType !== "mouse") return;
      cursor.x = e.clientX;
      cursor.y = e.clientY;
      cursor.at = performance.now();
    },
    { passive: true },
  );
}
const NDC = new THREE.Vector3();
const AT_CURSOR = new THREE.Vector3();
/** how far the cursor reaches, in pixels, and how far a body leans to it (a share of the gap) */
const REACH_PX = 120;
const LEAN = 0.22;
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/* ── orbits + planets ───────────────────────────────────────────────────── */

/* The sign of the tilt matters and is easy to get backwards. A ring lies in
   the XY plane, so Rx(-π/2 - tilt) sweeps (cos a, -sin a·sinθ, -sin a·cosθ),
   which is the same closed curve the planet walks in useFrame traced in the
   opposite direction. Rx(-π/2 + tilt) mirrors Z instead, and the planets then
   ride an ellipse that visibly isn't the one drawn for them. */
/* Lit from the front. The half of each ring nearest the camera burns at full
   strength and the far half falls away behind the star, so the three bands
   read as hoops in space rather than as flat outlines drawn on the page.
   "Front" is measured against the camera's heading on the ground plane, so it
   stays correct when the camera is dragged round. */
const ORBIT_VERT = /* glsl */ `
  uniform float uRadius;
  varying float vFront;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vec3 heading = normalize(vec3(cameraPosition.x, 0.0, cameraPosition.z));
    vFront = dot(world.xyz, heading) / uRadius;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;
const ORBIT_FRAG = /* glsl */ `
  uniform vec3  uColor;
  uniform float uOpacity;
  varying float vFront;
  void main() {
    float front = smoothstep(-1.0, 1.0, vFront);
    gl_FragColor = vec4(uColor, uOpacity * (0.22 + 0.78 * front));
    #include <colorspace_fragment>
  }
`;

function OrbitPath({
  radius,
  tilt,
  color,
  opacity,
  width = 0.012,
}: {
  radius: number;
  tilt: number;
  color: string;
  opacity: number;
  width?: number;
}) {
  const uniforms = useMemo(
    () => ({
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity },
      uRadius: { value: radius },
    }),
    [color, opacity, radius],
  );
  return (
    <mesh rotation={[-Math.PI / 2 - tilt, 0, 0]} raycast={() => null}>
      <ringGeometry args={[radius - width, radius + width, 256]} />
      <shaderMaterial
        vertexShader={ORBIT_VERT}
        fragmentShader={ORBIT_FRAG}
        uniforms={uniforms}
        transparent
        side={THREE.DoubleSide}
        depthWrite={false}
      />
    </mesh>
  );
}

/* Seeded, so the dust lands in the same place on every load. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* Soft round points that twinkle on their own clocks. Shared by the dust belt
   and the comet trails: both are a stream of glowing specks and differ only
   in where the specks are and how bright each one is. */
const SPECK_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute float aSeed;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uTwinkle;
  varying float vAlpha;
  void main() {
    float tw = 1.0 - uTwinkle * (0.5 + 0.5 * sin(uTime * (0.8 + aSeed * 2.2) + aSeed * 40.0));
    vAlpha = aAlpha * tw;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uPixelRatio;
    gl_Position = projectionMatrix * mv;
  }
`;
const SPECK_FRAG = /* glsl */ `
  uniform vec3 uColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d) * vAlpha;
    if (a < 0.003) discard;
    gl_FragColor = vec4(uColor, a);
    #include <colorspace_fragment>
  }
`;

function speckMaterial(color: THREE.Color, twinkle: number) {
  return new THREE.ShaderMaterial({
    vertexShader: SPECK_VERT,
    fragmentShader: SPECK_FRAG,
    uniforms: {
      uColor: { value: color },
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 1.75) },
      uTwinkle: { value: twinkle },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/* A thin belt of dust between the frameworks and the services — the one bit
   of texture that makes the system feel inhabited rather than diagrammed.
   Drifts the same way round as the bodies, only slower. */
const BELT_RADIUS = 6.2;
const BELT_WIDTH = 0.42;
const BELT_COUNT = 900;

function DustBelt({ color }: { color: string }) {
  const spin = useRef<THREE.Group>(null);
  const cloud = useRef<THREE.Points>(null);
  const { geometry, material } = useMemo(() => {
    const rand = mulberry32(42);
    const pos = new Float32Array(BELT_COUNT * 3);
    const size = new Float32Array(BELT_COUNT);
    const alpha = new Float32Array(BELT_COUNT);
    const seed = new Float32Array(BELT_COUNT);
    for (let i = 0; i < BELT_COUNT; i++) {
      const a = rand() * Math.PI * 2;
      // triangular spread: dense along the centre line, thinning at the edges
      const off = (rand() + rand() - 1) * BELT_WIDTH;
      const r = BELT_RADIUS + off;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = (rand() - 0.5) * 0.14;
      pos[i * 3 + 2] = Math.sin(a) * r;
      const big = rand() < 0.06;
      size[i] = big ? 3.2 + rand() * 1.6 : 1.2 + rand() * 1.4;
      alpha[i] = (big ? 0.85 : 0.35 + rand() * 0.35) * (1 - Math.abs(off) / (BELT_WIDTH * 1.1));
      seed[i] = rand();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    geo.setAttribute("aAlpha", new THREE.BufferAttribute(alpha, 1));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    const col = new THREE.Color(color).lerp(new THREE.Color("#ffffff"), 0.35);
    return { geometry: geo, material: speckMaterial(col, 0.55) };
  }, [color]);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  useFrame((state) => {
    if (!inSystem()) return;
    const t = state.clock.elapsedTime;
    const mat = cloud.current?.material as THREE.ShaderMaterial | undefined;
    if (mat) mat.uniforms.uTime.value = t;
    if (spin.current) spin.current.rotation.y = t * 0.035;
  });

  // tilted roughly halfway between the two bands it sits between
  return (
    <group rotation={[0.04, 0, 0]}>
      <group ref={spin}>
        <points ref={cloud} geometry={geometry} material={material} raycast={() => null} />
      </group>
    </group>
  );
}

/* The comet tail each body drags behind it: a stream of specks along its own
   ring, brightest and widest at the body and fading to nothing. It is solved
   from the same parametric ring as the body, so it can only ever lie on the
   orbit drawn for it. Constant length in world units, so inner and outer
   tails look alike rather than the outer ones sweeping further round. */
const TRAIL_POINTS = 70;
const TRAIL_LENGTH = 2.4;

function useTrail(body: Body, accent: string) {
  return useMemo(() => {
    const pos = new Float32Array(TRAIL_POINTS * 3);
    const size = new Float32Array(TRAIL_POINTS);
    const alpha = new Float32Array(TRAIL_POINTS);
    const seed = new Float32Array(TRAIL_POINTS);
    for (let i = 0; i < TRAIL_POINTS; i++) {
      const f = 1 - i / (TRAIL_POINTS - 1); // 1 at the head, 0 at the tail
      size[i] = 1.4 + f * 3.4;
      alpha[i] = f * f * 0.55;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    geo.setAttribute("aAlpha", new THREE.BufferAttribute(alpha, 1));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));

    // near-black marks (Next.js) would vanish under additive blending, so
    // those borrow the accent; everything else keeps its own brand colour
    let col = new THREE.Color(body.color);
    const hsl = { h: 0, s: 0, l: 0 };
    col.getHSL(hsl);
    if (hsl.l < 0.3) col = new THREE.Color(accent);
    col.lerp(new THREE.Color("#ffffff"), 0.15);

    return { geometry: geo, material: speckMaterial(col, 0) };
  }, [body.color, accent]);
}

/* ── launch ───────────────────────────────────────────────────────────────
   The arrival moment. Until the hero says the page is ready, every body sits
   inside the star and the rings are collapsed to nothing; then the rings open
   out and each technology is flung from the star, spiralling out and
   overshooting a touch before it settles into its orbit. Module state rather
   than React state, because it is read every frame by every body. Reset on
   each mount so coming back to the page plays it again. */
const LAUNCH_MS = 1700;
const launch = { at: -1, reduced: false };

function launchK(delayMs = 0) {
  if (launch.reduced) return 1;
  if (launch.at < 0) return 0;
  return clamp01((performance.now() - launch.at - delayMs) / LAUNCH_MS);
}

function easeOutBack(x: number) {
  const c1 = 1.4;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

/** The rings and dust open out from the star on launch. */
function LaunchGroup({ children }: { children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    if (!ref.current || !inSystem()) return;
    const k = launchK(0);
    const e = 1 - Math.pow(1 - k, 3);
    ref.current.scale.setScalar(Math.max(0.0001, e));
    ref.current.rotation.y = (1 - e) * 1.6;
  });
  return <group ref={ref}>{children}</group>;
}

/* ── the launch's flash and shock waves ────────────────────────────────────
   The light that bursts from the star as the planets are flung out, and two
   rings of it racing outward. They used to be page elements (gradient discs
   some 3,300px across at their widest, scaled by CSS) over the scene: the
   browser had to paint those huge layers afresh on the very frames of the
   launch, and on a first visit that painting stalled the screen for a fifth
   of a second at a time. Drawn here, in the scene's own pass, they are one
   flat square each, shaded in a few instructions, with nothing to paint.
   Same sizes, timing, easing and colours as the elements were. */

/** CSS's cubic-bezier(x1, y1, x2, y2) as a function of 0–1 */
function bezier(x1: number, y1: number, x2: number, y2: number) {
  const at = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (at(x1, x2, mid) < x) lo = mid;
      else hi = mid;
    }
    return at(y1, y2, (lo + hi) / 2);
  };
}

const WAVE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
// kind 0: a ring (the shock wave's gradient stops, in fractions of its
// radius); kind 1: the flash, white at the heart to the accent and out
const WAVE_FRAG = /* glsl */ `
  uniform float uKind;
  uniform float uOpacity;
  uniform vec4 uInner;
  uniform vec4 uLine;
  uniform vec4 uGlow;
  varying vec2 vUv;
  vec4 mixc(vec4 a, vec4 b, float t) { return mix(a, b, clamp(t, 0.0, 1.0)); }
  void main() {
    float r = length(vUv - 0.5) * 2.0;
    if (r >= 1.0) discard;
    vec4 c;
    if (uKind < 0.5) {
      vec4 clear = vec4(uInner.rgb, 0.0);
      if (r < 0.93) c = clear;
      else if (r < 0.9685) c = mixc(clear, uInner, (r - 0.93) / 0.0385);
      else if (r < 0.9695) c = mixc(uInner, uLine, (r - 0.9685) / 0.001);
      else if (r < 0.971) c = uLine;
      else if (r < 0.9725) c = mixc(uLine, uGlow, (r - 0.971) / 0.0015);
      else c = mixc(uGlow, vec4(uGlow.rgb, 0.0), (r - 0.9725) / 0.0275);
    } else {
      vec4 white = vec4(1.0, 1.0, 1.0, 0.95);
      vec4 mid = vec4(uLine.rgb, 0.6);
      if (r < 0.30) c = mixc(white, mid, r / 0.30);
      else c = mixc(mid, vec4(uLine.rgb, 0.0), (r - 0.30) / 0.38);
    }
    gl_FragColor = vec4(c.rgb, c.a * uOpacity);
  }
`;

type Wave = {
  /** across at scale 1, from the viewport's width and height in px */
  size: (w: number, h: number) => number;
  delay: number;
  duration: number;
  ease: (x: number) => number;
  /** scale and opacity at 0–1 of the way through */
  scale: (e: number) => number;
  opacity: (e: number, x: number) => number;
  kind: 0 | 1;
  colors: (accent: THREE.Color, violet: THREE.Color) => [THREE.Vector4, THREE.Vector4, THREE.Vector4];
};
const v4 = (c: THREE.Color, a: number) => new THREE.Vector4(c.r, c.g, c.b, a);
const waveEase = bezier(0.12, 0.6, 0.2, 1);
const WAVES: Wave[] = [
  {
    // the flash: 46vmin, 0.2 to 2.6, in over the first 18%, out by the end
    size: (w, h) => 0.46 * Math.min(w, h),
    delay: 0,
    duration: 1400,
    ease: bezier(0.2, 0.7, 0.2, 1),
    scale: (e) => 0.2 + 2.4 * e,
    opacity: (e) => (e < 0.18 ? e / 0.18 : 1 - (e - 0.18) / 0.82),
    kind: 1,
    colors: (a) => [v4(a, 0), v4(a, 1), v4(a, 0)],
  },
  {
    size: (w, h) => 1.2 * Math.max(w, h),
    delay: 80,
    duration: 2100,
    ease: waveEase,
    scale: (e) => 0.04 + 1.88 * e,
    opacity: (e) => 0.95 * (1 - e),
    kind: 0,
    colors: (a) => [v4(a, 0.18), v4(a, 0.75), v4(a, 0.45)],
  },
  {
    size: (w, h) => 1.2 * Math.max(w, h),
    delay: 380,
    duration: 2500,
    ease: waveEase,
    scale: (e) => 0.04 + 1.88 * e,
    opacity: (e) => 0.95 * (1 - e),
    kind: 0,
    colors: (_a, v) => [v4(v, 0), v4(v, 0.7), v4(v, 0.45)],
  },
];

function cssColor(name: string, fallback: string) {
  const v = typeof window === "undefined" ? "" : getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  try {
    return new THREE.Color(v || fallback);
  } catch {
    return new THREE.Color(fallback);
  }
}

function LaunchWaves({ color }: { color: string }) {
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const { camera, size } = useThree();
  const geometry = useMemo(() => new THREE.PlaneGeometry(1, 1), []);
  const materials = useMemo(() => {
    const accent = new THREE.Color(color);
    const violet = cssColor("--violet", "#8b5cf6");
    return WAVES.map((w) => {
      const [inner, line, glow] = w.colors(accent, violet);
      return new THREE.ShaderMaterial({
        vertexShader: WAVE_VERT,
        fragmentShader: WAVE_FRAG,
        uniforms: {
          uKind: { value: w.kind },
          uOpacity: { value: 0 },
          uInner: { value: inner },
          uLine: { value: line },
          uGlow: { value: glow },
        },
        transparent: true,
        depthTest: false,
        depthWrite: false,
      });
    });
  }, [color]);
  useEffect(
    () => () => {
      geometry.dispose();
      materials.forEach((m) => m.dispose());
    },
    [geometry, materials],
  );
  const at = useMemo(() => new THREE.Vector3(), []);
  const parentQ = useMemo(() => new THREE.Quaternion(), []);
  const parentS = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    const started = launch.at >= 0 && !launch.reduced;
    const t = started ? performance.now() - launch.at : -1;
    WAVES.forEach((w, i) => {
      const mesh = refs.current[i];
      if (!mesh) return;
      const x = (t - w.delay) / w.duration;
      if (!started || x < 0 || x >= 1) {
        mesh.visible = false;
        return;
      }
      mesh.visible = true;
      const e = w.ease(x);
      // facing the camera, and sized in screen pixels at the star's depth
      const parent = mesh.parent;
      if (parent) {
        parent.getWorldQuaternion(parentQ).invert();
        parent.getWorldScale(parentS);
      }
      mesh.quaternion.copy(parentQ).multiply(camera.quaternion);
      mesh.getWorldPosition(at);
      const dist = at.distanceTo(camera.position);
      const fov = (camera as THREE.PerspectiveCamera).fov ?? 50;
      const worldPerPx = (2 * dist * Math.tan((fov * Math.PI) / 360)) / size.height;
      const across = w.size(size.width, size.height) * w.scale(e) * worldPerPx;
      mesh.scale.set(across / (parentS.x || 1), across / (parentS.y || 1), 1);
      (mesh.material as THREE.ShaderMaterial).uniforms.uOpacity.value = w.opacity(e, x);
    });
  });
  return (
    <>
      {WAVES.map((_, i) => (
        <mesh
          key={i}
          ref={(m) => {
            refs.current[i] = m;
          }}
          geometry={geometry}
          material={materials[i]}
          renderOrder={20 + i}
          frustumCulled={false}
          visible={false}
        />
      ))}
    </>
  );
}

/* Each body is its technology's mark and nothing else — no name. The marks
   are recognisable on their own, and without labels there is nothing to
   collide when two bodies pass each other. Baked into one canvas texture per
   body so moving it costs nothing. The glyph fills the canvas bar a small
   margin, so the sprite's size is the icon's size. */
const CANVAS_W = 128;
const CANVAS_H = 128;
const ICON_PX = 112;
/** Icon height as a fraction of the sprite — used to size the sprite so the
 *  glyph itself lands at a predictable world size. */
const ICON_FRACTION = ICON_PX / CANVAS_H;

/* A handful of brand marks are a filled tile with the wordmark knocked out
   of it, which puts a solid coloured square next to fourteen bare glyphs.
   Drawn as their letters instead, in the same brand colour, so every body on
   screen is a mark on transparent background and nothing carries a backdrop
   the others don't. */
const LETTERFORMS: Record<string, string> = { TypeScript: "TS" };

function useGlyphTexture(tech: string, color: string) {
  const texture = useMemo(() => {
    const letters = LETTERFORMS[tech];
    const glyph = letters ? null : techGlyph(tech);
    if (!glyph && !letters) return null;
    const canvas = document.createElement("canvas");
    canvas.width = CANVAS_W;
    canvas.height = CANVAS_H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    /* Every mark sits on its own small planet: a shaded disc lit from the
       upper left, rimmed in the brand colour. Bare glyphs on black lost the
       dark marks (Next.js, Prisma, TypeScript) entirely and read as flat
       stickers; on a lit body each one is legible and reads as a thing in
       orbit. Marks too dark to show on the disc are lifted toward white. */
    const c = new THREE.Color(color);
    const hsl = { h: 0, s: 0, l: 0 };
    c.getHSL(hsl);
    const ink = hsl.l < 0.42 ? `#${c.clone().lerp(new THREE.Color("#e8ecf5"), 0.62).getHexString()}` : color;
    // normalised to #rrggbb so the alpha suffixes below are always valid
    const rim = hsl.l < 0.25 ? "#22d3ee" : `#${c.getHexString()}`;

    const cx = CANVAS_W / 2;
    const cy = CANVAS_H / 2;
    const R = CANVAS_W / 2 - 4;
    const body = ctx.createRadialGradient(cx - R * 0.38, cy - R * 0.42, R * 0.08, cx, cy, R);
    body.addColorStop(0, "#2a3346");
    body.addColorStop(0.55, "#111827");
    body.addColorStop(1, "#04060c");
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fillStyle = body;
    ctx.fill();
    // brand-tinted atmosphere on the lit side
    const tint = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.35, 0, cx, cy, R);
    tint.addColorStop(0, `${rim}38`);
    tint.addColorStop(1, `${rim}00`);
    ctx.fillStyle = tint;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = `${rim}aa`;
    ctx.stroke();

    const GLYPH_PX = ICON_PX * 0.64;
    ctx.save();
    ctx.translate((CANVAS_W - GLYPH_PX) / 2, (CANVAS_H - GLYPH_PX) / 2);
    if (letters) {
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = ink;
      ctx.font = `800 ${Math.round(GLYPH_PX * 0.62)}px ui-sans-serif, system-ui, sans-serif`;
      ctx.fillText(letters, GLYPH_PX / 2, GLYPH_PX / 2 + 2);
    } else {
      const scale = GLYPH_PX / 24;
      ctx.scale(scale, scale);
      const path = new Path2D(glyph!.path);
      if (glyph!.stroked) {
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.9;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.stroke(path);
      } else {
        ctx.fillStyle = ink;
        ctx.fill(path);
      }
    }
    ctx.restore();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }, [tech, color]);

  // textures hold GPU memory; a theme swap rebuilds them, so release the old
  useEffect(() => () => texture?.dispose(), [texture]);

  return texture;
}

function Planet({
  body,
  order,
  accent,
}: {
  accent: string;
  body: Body;
  /** launch order: later bodies leave the star a beat after earlier ones */
  order: number;
}) {
  const group = useRef<THREE.Group>(null);
  const mesh = useRef<THREE.Object3D>(null);
  const material = useRef<THREE.SpriteMaterial>(null);
  const texture = useGlyphTexture(body.tech, body.color);
  const trail = useTrail(body, accent);
  const trailRef = useRef<THREE.Points>(null);
  useEffect(
    () => () => {
      trail.geometry.dispose();
      trail.material.dispose();
    },
    [trail],
  );

  // Sized from the glyph, not the sprite: the sprite is mostly transparent
  // padding and label, so scaling it directly makes the icons far bigger than
  // intended. Solve for the sprite height that lands the icon at iconWorld.
  //
  // The sprite is drawn without size attenuation, so it is exactly the same
  // number of pixels wherever it is on its orbit — perspective would otherwise
  // swell it on the near side and shrink it on the far side. Dividing by the
  // camera distance keeps it the size it used to be at the star's depth.
  // a touch larger now each mark sits on its own disc
  //
  // Without attenuation a sprite's size is a share of the screen's height,
  // while the orbits are framed to its width: on a tall, narrow phone the
  // icons came out large against their rings and piled into each other.
  // Narrow screens scale them down with the aspect, to two-thirds at most.
  const aspect = useThree((st) => st.size.width / Math.max(1, st.size.height));
  const narrow = Math.min(1, Math.max(0.66, aspect * 1.4));
  const iconWorld = BODY_SIZE * 3.1 * narrow;
  useEffect(watchCursor, []);
  /** how strongly the cursor has this body, eased */
  const near = useRef(0);
  const spriteH = iconWorld / ICON_FRACTION / CAMERA_DISTANCE;
  const spriteW = spriteH * (CANVAS_W / CANVAS_H);

  useFrame((state) => {
    if (!inSystem()) {
      if (group.current) group.current.visible = false;
      if (trailRef.current) trailRef.current.visible = false;
      return;
    }
    const t = state.clock.elapsedTime;
    // launch: radius grows out of the star with an overshoot, and the body
    // carries extra spin on the way so it spirals rather than slides out
    const k = launchK(order * 65);
    const out = 1 - Math.pow(1 - k, 3);
    const radius = body.radius * easeOutBack(k);
    const a = body.phase + t * body.speed + (1 - out) * 3.4;
    if (!group.current) return;
    if (trailRef.current) trailRef.current.visible = k > 0.05 && systemLook.k > 0.05;
    group.current.visible = k > 0 && systemLook.k > 0.01;

    // Trail: the angles this body has just come from. Speed is negative, so
    // "behind" is the larger angle.
    const tp = trailRef.current?.geometry.attributes.position as
      | THREE.BufferAttribute
      | undefined;
    if (tp) {
      const step = TRAIL_LENGTH / Math.max(radius, 0.5) / (TRAIL_POINTS - 1);
      const st = Math.sin(body.tilt);
      const ct = Math.cos(body.tilt);
      for (let i = 0; i < TRAIL_POINTS; i++) {
        const b = a + i * step;
        tp.setXYZ(
          i,
          Math.cos(b) * radius,
          Math.sin(b) * radius * st,
          Math.sin(b) * radius * ct,
        );
      }
      tp.needsUpdate = true;
    }

    /* The one definition of where this body is: the parametric point on its
       own ring, at its own angle. OrbitPath draws the same curve from the
       same radius and tilt, so the two cannot disagree. */
    group.current.position.set(
      Math.cos(a) * radius,
      Math.sin(a) * radius * Math.sin(body.tilt),
      Math.sin(a) * radius * Math.cos(body.tilt),
    );
    group.current.scale.setScalar(Math.min(1, 0.2 + k * 2));

    /* Depth changes a body's brightness, and only its brightness. The far
       half of a ring is further from the camera than the star is, so it reads
       as being behind it — dimmer and greyer — and the near half comes
       forward at full strength. Every icon is the same size wherever it is.
       The star's own sphere writes depth, so the bodies genuinely pass behind
       it rather than being faded by hand. */
    const distance = group.current.position.distanceTo(state.camera.position);
    const centre = state.camera.position.length();
    const depth = clamp01((centre + body.radius - distance) / (2 * body.radius));

    /* The cursor: a body near it comes up to full brightness and leans a
       little toward it, as if drawn, and settles back when it moves on. Its
       size never changes (see below). */
    let want = 0;
    let aimed = false;
    const m = mesh.current;
    if (m && performance.now() - cursor.at < 2500 && systemLook.k > 0.5) {
      group.current.getWorldPosition(NDC).project(state.camera);
      const r = state.gl.domElement.getBoundingClientRect();
      const px = ((NDC.x + 1) / 2) * r.width + r.left;
      const py = ((1 - NDC.y) / 2) * r.height + r.top;
      const gap = Math.hypot(px - cursor.x, py - cursor.y);
      want = Math.max(0, 1 - gap / REACH_PX);
      want = want * want * (3 - 2 * want);
      if (want > 0 || near.current > 0.001) {
        // the cursor's point at the body's own depth, in the body's frame
        AT_CURSOR.set(((cursor.x - r.left) / r.width) * 2 - 1, 1 - ((cursor.y - r.top) / r.height) * 2, NDC.z).unproject(state.camera);
        group.current.worldToLocal(AT_CURSOR);
        aimed = true;
      }
    }
    near.current += (want - near.current) * 0.12;
    if (m) {
      // aimed this frame: lean toward the cursor; otherwise drift home
      if (aimed) m.position.copy(AT_CURSOR).multiplyScalar(LEAN * near.current);
      else if (m.position.lengthSq() > 1e-8) m.position.multiplyScalar(0.88);
    }

    if (material.current) {
      const h = near.current;
      material.current.opacity = THREE.MathUtils.lerp((0.5 + depth * 0.42) * systemLook.k, systemLook.k, h);
      // multiplying toward a cool grey rather than tinting: what recedes
      // should lose presence, not gain a colour
      material.current.color.lerpColors(RECEDED, FULL, THREE.MathUtils.lerp(0.35 + depth * 0.65, 1, h));
    }

    /* One size, always. Depth reads through opacity and the pull toward
       grey above; hover reads through full brightness. Nothing rescales a
       body, because a sprite that keeps resampling never looks still. */
    if (mesh.current && !texture) mesh.current.rotation.y = t * 0.6;
  });

  return (
    <>
    <points
      ref={trailRef}
      geometry={trail.geometry}
      material={trail.material}
      frustumCulled={false}
      raycast={() => null}
    />
    <group ref={group}>
      {/* The body itself: the technology's own mark, billboarded so it always
          faces the camera. A tech with no glyph at all falls back to a lit
          sphere. (The scene sits behind the page and takes no pointer
          events, so there is no hover.) */}
      <group ref={mesh}>
        {texture ? (
          <sprite scale={[spriteW, spriteH, 1]} raycast={() => null}>
            <spriteMaterial
              ref={material}
              map={texture}
              sizeAttenuation={false}
              transparent
              toneMapped={false}
              depthWrite={false}
            />
          </sprite>
        ) : (
          <mesh raycast={() => null}>
            <sphereGeometry args={[BODY_SIZE, 32, 32]} />
            <meshStandardMaterial
              color={body.color}
              roughness={0.62}
              metalness={0.18}
              emissive={body.color}
              emissiveIntensity={0.22}
            />
          </mesh>
        )}
      </group>

    </group>
    </>
  );
}

/* ── scene ──────────────────────────────────────────────────────────────── */

export function SystemScene({ bodies, accent }: { bodies: Body[]; accent: string }) {
  /* Shells are shared between technologies, so rings are drawn from the
     deduplicated set — one per shell — rather than one per body, which would
     stack a dozen coincident rings and blow out their opacity. */
  const shells = useMemo(() => {
    const seen = new Map<number, { radius: number; tilt: number }>();
    for (const b of bodies) if (!seen.has(b.radius)) seen.set(b.radius, { radius: b.radius, tilt: b.tilt });
    return [...seen.values()].sort((a, b) => a.radius - b.radius);
  }, [bodies]);

  return (
    <>
      <ambientLight intensity={0.16} />
      <Sun color={accent} />
      <LaunchWaves color={accent} />

      {/* Brightest nearest the star and fading outward, so the eye reads the
          bands as layers leading away from the centre rather than three
          equally weighted wires. */}
      <LaunchGroup>
      {shells.map((s, i) => (
        <OrbitPath
          key={s.radius}
          radius={s.radius}
          tilt={s.tilt}
          color={accent}
          opacity={0.62 - i * 0.14}
        />
      ))}

      <DustBelt color={accent} />
      </LaunchGroup>

      {bodies.map((b, i) => (
        <Planet
          key={b.tech}
          body={b}
          order={i}
          accent={accent}
        />
      ))}

    </>
  );
}

/* Reports the scene's first drawn frame. useFrame runs just before a frame
   renders, and the first render is where the shaders compile, so the report
   waits one more browser frame for that render to land. A single tick is
   enough: a held scene (frameloop "demand") only ever draws that one. */
export function FirstFrame({ onReady }: { onReady?: () => void }) {
  const told = useRef(false);
  useFrame(() => {
    if (told.current) return;
    told.current = true;
    requestAnimationFrame(() => onReady?.());
  });
  return null;
}

/** How far into the opening pull-back the camera still is: 1 before the
 *  launch (held close on the star, where the intro film left it), easing to
 *  0 over PULL_MS after it. Fast at first and settling slowly, the way a
 *  crane shot lands. */
export function launchPull() {
  if (launch.reduced) return 0;
  if (launch.at < 0) return 1;
  const k = clamp01((performance.now() - launch.at) / PULL_MS);
  return (1 - k) ** 3;
}

/* ── launch control ─────────────────────────────────────────────────────── */

/** Arms the launch for this mount and fires it once `launched` turns true. */
export function useLaunch(launched: boolean) {
  // a fresh mount waits for its own launch
  useEffect(() => {
    launch.at = -1;
    launch.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    return () => {
      launch.at = -1;
    };
  }, []);
  useEffect(() => {
    if (launched && launch.at < 0) launch.at = performance.now();
  }, [launched]);
}

/** The system's bodies, built once per mount. */
export function useBodies() {
  return useMemo(() => buildBodies(), []);
}

export type { Body };

/** Read once on mount: there is one palette (see the note in the universe). */
export function useAccent() {
  const [accent] = useState(
    () => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#22d3ee",
  );
  return accent;
}

export { mulberry32, speckMaterial, glowTexture, clamp01 };
