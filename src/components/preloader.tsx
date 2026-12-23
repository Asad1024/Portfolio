"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useScrollLock } from "@/lib/use-scroll-lock";
import { sound } from "@/lib/sound";
import { readStore, writeStore } from "@/lib/storage";
import { HERO_PULL, heroSpot, heroStarRadius, measureSettled } from "@/lib/hero-spot";
import { getGuest, takeGuestFromUrl } from "@/lib/guest";

/* ── first visit: the name, made of light ───────────────────────────────────
   It starts on its own, the moment the page loads: no doors, no choice.

     the point   black, and one point of light, breathing
     the galaxy  it gives way, and a galaxy unfurls out of it, seen tilted:
                 a warm golden core, two blue-white arms wound round it,
                 knots of pink where stars are being born, a violet haze,
                 the inner parts turning faster than the outer
     the name    light streams out of the galaxy into the letters of the
                 name, filling it left to right, each mote on a curved path
                 through depth, while the camera swings round and pushes
                 through the galaxy, which falls away behind. As the light
                 settles, the letters resolve into solid type, left to right,
                 and a sweep of light passes over them
     landing     the name glides, whole, to the hero's own name, at its size
                 and place; light peels off it and spirals into a single
                 point where the hero's star is, which flares, and the film
                 lifts off a page already in place (the scene's camera takes
                 the shot from there: see hero-spot)

   Every mote is one vertex. Its whole path, from the point to the disc to
   the name to the hero, is worked out in the vertex shader from the clock,
   so a frame costs the processor a handful of numbers whatever the count,
   and a slow machine draws fewer frames, never a slower film.

   With a visitor's name (lib/guest), the light writes theirs first: it
   streams out of the galaxy into their name, holds there a moment under a
   line of welcome, then lifts off it and streams on into mine. Everything
   after that runs GUEST_MS later; without a name the film is as above.

   Sound is off unless the visitor turns it on (the toggle in the corner);
   browsers only allow it after a press anyway. Any key, wheel or tap skips.
   Once per browser session. */

/* Every time below is ms from the start. */
/** the point gives way */
const BURST_MS = 650;
/** the light starts to leave the galaxy for the name */
const STREAM_MS = 2000;
/** the letters resolve into solid type, from the left, over REVEAL_SPAN */
const REVEAL_MS = 3200;
const REVEAL_SPAN = 900;
/** the name is whole and lit: a sweep of light passes over it */
const HOLD_MS = 4700;
/** the name lets go: it glides to the hero's name, its light to the star */
const LAND_MS = 5600;
/** how long the glide to the hero's name takes */
const GLIDE_MS = 1150;
/** at the landing the film's dark clears off the page over this long, so
    the hero's star, and its planets launching into orbit, are seen whole */
const CLEAR_MS = 900;
/** the page is told the film is over (its planets launch) this long into
    the landing */
const BOOT_AFTER_LAND_MS = 450;
const FILM_MS = LAND_MS + 1800;
const FADE_MS = 500;
/** how much longer the film runs when it writes a visitor's name first */
const GUEST_MS = 2700;
/** how long the point may breathe, waiting for the web fonts and for the
    scene behind to be built, before the film starts anyway */
const READY_WAIT_MS = 1600;

/** the name's width, in the film's own units */
const NAME_W = 2;
/** how far the camera is from the name once it is whole */
const DIST = 2.4;

type RGB = [number, number, number];
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (t: number) => t * t * (3 - 2 * t);
const easeOut = (t: number) => 1 - (1 - t) ** 3;
/** a colour from the page's own theme */
function themeRGB(name: string, fallback: RGB): RGB {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const m = /^#([0-9a-f]{6})$/i.exec(v);
  if (!m) return fallback;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/* ── the motes ──────────────────────────────────────────────────────────────
   kind 0  part of the name: settles into the letters, then gives way to
           the solid type
   kind 1  the same, and at the landing peels off the name and falls into
           the hero's star
   kind 2  a far star, sitting still in the dark behind it all
   kind 3  the galaxy only: never leaves it, and fades as the camera
           pushes through */

const VERT = /* glsl */ `
  attribute vec3 aName;
  attribute vec2 aLand;
  attribute vec4 aSeed;
  attribute float aKind;
  /** where this mote sits in the visitor's name, when there is one */
  attribute vec3 aGuest;

  uniform float uT;
  uniform vec2 uView;
  uniform float uF;
  uniform float uYaw;
  uniform float uPitch;
  uniform float uDist;
  uniform vec2 uCenter;
  uniform vec2 uStar;
  uniform float uSize;
  uniform float uDpr;
  uniform vec3 uAccent;
  /** the galaxy's brightness: less where it is drawn small and its light
      piles up (a phone) */
  uniform float uGal;
  /** the film clearing off the page at the landing, 0–1 */
  uniform float uClear;
  /** the glow pass: the same motes, bigger and faint (0 for the motes) */
  uniform float uGlow;
  /** GUEST_MS when the film writes a visitor's name first, else 0 */
  uniform float uG;

  varying float vA;
  varying vec3 vC;

  const float NAME_W = ${NAME_W.toFixed(1)};
  const float PI = 3.14159265;

  vec2 project(vec3 p, out float depth) {
    float cy = cos(uYaw), sy = sin(uYaw);
    vec3 q = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy);
    float cp = cos(uPitch), sp = sin(uPitch);
    q = vec3(q.x, q.y * cp - q.z * sp, q.y * sp + q.z * cp);
    depth = max(0.2, uDist - q.z);
    return uCenter + vec2(q.x, -q.y) * uF / depth;
  }

  float ss(float a, float b, float x) { return smoothstep(a, b, x); }
  float hash(float n) { return fract(sin(n) * 43758.5453); }

  /* A place in a galaxy for a mote, from its seeds, and its colour and
     brightness: a warm bulge; two logarithmic arms, golden near the core and
     blue-white further out, studded with clumps of pink; a faint violet haze
     between them. The inner parts turn faster than the outer. eb unfurls it
     from the point. Seen tilted, and turned a little off level. */
  vec3 galaxy(vec4 sd, float eb, float t, out vec3 c, out float lit, out float r) {
    float g1 = max(1e-4, hash(sd.x * 91.7 + sd.y * 13.1));
    float g2 = hash(sd.z * 57.3 + sd.w * 7.7);
    vec2 gn = sqrt(-2.0 * log(g1)) * vec2(cos(6.2832 * g2), sin(6.2832 * g2));
    float pick = sd.w;
    float ang;
    float thick;
    if (pick < 0.17) {
      // the bulge
      r = abs(gn.x) * 0.085 + 0.004;
      ang = sd.y * 6.2832;
      thick = 0.06;
      c = mix(vec3(1.0, 0.78, 0.5), vec3(1.0, 0.94, 0.82), sd.z);
      lit = 1.25;
    } else if (pick < 0.85) {
      // the arms
      float arm = step(0.5, fract(pick * 7.13)) * PI;
      float knot = fract(pick * 31.7);
      vec2 nudge = vec2(0.0);
      if (knot < 0.07) {
        // a knot where stars are being born: a small round clump on the arm
        float k = floor(sd.z * 13.0);
        r = 0.28 + (k + 0.5) / 13.0 * 0.64;
        ang = arm + log(r / 0.07) * 2.35 + (hash(k + arm) - 0.5) * 0.22;
        nudge = gn * 0.016;
        c = mix(vec3(1.0, 0.42, 0.7), vec3(0.95, 0.55, 1.0), hash(k * 3.1 + arm));
        lit = 1.45;
      } else {
        r = 0.07 + pow(sd.z, 0.9) * 0.93;
        ang = arm + log(r / 0.07) * 2.35 + gn.x * (0.1 + 0.2 * r);
        c = mix(vec3(1.0, 0.86, 0.66), vec3(0.6, 0.76, 1.0), smoothstep(0.08, 0.5, r));
        c = mix(c, vec3(0.82, 0.92, 1.0), step(0.93, sd.y) * 0.8);
        lit = 1.0;
      }
      thick = 0.03;
      // (knots are scattered round their centre, not along the arm)
      ang += 0.0;
      r = length(vec2(cos(ang) * r, sin(ang) * r) + nudge);
      ang = atan(sin(ang) * r + nudge.y, cos(ang) * r + nudge.x);
    } else {
      // the haze between the arms
      r = pow(sd.z, 0.65) * 1.05;
      ang = sd.y * 6.2832;
      thick = 0.05;
      c = mix(vec3(0.55, 0.62, 0.95), vec3(0.78, 0.7, 1.0), sd.x * 0.6);
      lit = 0.3;
    }
    // turning, faster inside; and swirling open as it unfurls
    ang += t * 0.00038 / (0.18 + r) + (1.0 - eb) * 2.2;
    float rad = r * eb;
    vec3 p = vec3(cos(ang) * rad, sin(ang) * rad, gn.y * thick * eb);
    // tilted away, and turned off level
    p = vec3(p.x, p.y * 0.46 - p.z * 0.89, p.y * 0.89 + p.z * 0.46);
    float tc = cos(-0.32), ts = sin(-0.32);
    return vec3(p.x * tc - p.y * ts, p.x * ts + p.y * tc, p.z) * 1.08;
  }

  void main() {
    float t = uT;
    float depth;
    vec2 s;
    float size;
    float a = 1.0;
    vec3 col = vec3(1.0);

    if (aKind > 1.5 && aKind < 2.5) {
      // a far star: comes out of the dark and twinkles, moving only as the
      // camera swings
      s = project(aName, depth);
      a = ss(0.0, 900.0, t - aSeed.x * 600.0) * (0.35 + 0.65 * aSeed.y) * (0.75 + 0.25 * sin(t * 0.003 + aSeed.z * 40.0)) * 0.55;
      size = (0.8 + aSeed.z * 1.2) * uDpr;
      a *= 1.0 - uClear;
      col = aSeed.w < 0.2 ? vec3(1.0, 0.82, 0.62) : aSeed.w < 0.45 ? vec3(0.7, 0.8, 1.0) : vec3(1.0);
    } else {
      // the galaxy, as this mote's place in it
      float b0 = ${BURST_MS.toFixed(1)} + aSeed.x * 220.0;
      float b = ss(b0, b0 + 1300.0 + aSeed.y * 350.0, t);
      float eb = 1.0 - pow(1.0 - b, 3.0);
      vec3 gcol;
      float glit;
      float gr;
      vec3 disc = galaxy(aSeed, eb, t, gcol, glit, gr);
      float born = ss(b0 - 40.0, b0 + 200.0, t);

      if (aKind > 2.5) {
        // the galaxy only: as the camera pushes through, it grows past the
        // frame and falls away
        float through = ss(${STREAM_MS.toFixed(1)} + 100.0, ${STREAM_MS.toFixed(1)} + 1400.0, t);
        disc *= 1.0 + through * 0.45;
        disc.z += through * 0.35;
        s = project(disc, depth);
        size = uSize * uDpr * (${DIST.toFixed(1)} / depth) * (0.45 + aSeed.y * 0.6) * (glit > 1.2 ? 1.25 : 1.0);
        col = gcol;
        a = born * glit * 0.62 * uGal * (1.0 - through) * (1.0 - through) * (0.85 + 0.15 * sin(t * 0.004 + aSeed.w * 50.0));
      } else {
        // the name, measured across: the letters fill from the left
        float u = aName.x / NAME_W + 0.5;

        // with a visitor's name, the light goes there first: out of the
        // galaxy into their letters, held, glinting, and everything after
        // runs uG later
        vec3 from = disc;
        float fg = 0.0;
        float garc = 0.0;
        if (uG > 0.0) {
          float g0 = ${STREAM_MS.toFixed(1)} + (aGuest.x / NAME_W + 0.5) * 700.0 + aSeed.w * 420.0;
          fg = ss(g0, g0 + 1200.0, t);
          from = mix(disc, aGuest, fg);
          garc = sin(fg * PI);
          from.z += garc * (0.16 + aSeed.z * 0.2);
          from.y += garc * (aSeed.x - 0.5) * 0.1;
          // a slow drift while it holds, so the name breathes
          from.y += fg * sin(t * 0.0021 + aSeed.y * 6.2832) * 0.006;
        }
        float tn = t - uG;

        // out of the galaxy (or their name) into my letters, each on a
        // curve through depth
        float f0 = ${STREAM_MS.toFixed(1)} + u * 700.0 + aSeed.w * 420.0;
        float f = ss(f0, f0 + 1200.0, tn);
        vec3 p = mix(from, aName, f);
        float arc = sin(f * PI);
        p.z += arc * (0.16 + aSeed.z * 0.2);
        p.y += arc * (aSeed.x - 0.5) * 0.1;
        float lit = max(f, fg);

        s = project(p, depth);
        size = uSize * uDpr * (${DIST.toFixed(1)} / depth) * mix(0.8, 1.0, lit);

        // the solid type takes over from the motes, from the left
        float rv = ${REVEAL_MS.toFixed(1)} + u * ${REVEAL_SPAN.toFixed(1)};
        float held = 1.0 - ss(rv, rv + 400.0, tn);

        if (aKind > 0.5) {
          // at the landing, light peels off the name and spirals into the
          // star, faster as it nears
          float l0 = ${LAND_MS.toFixed(1)} + 60.0 + aSeed.x * 380.0 + u * 160.0;
          float l = ss(l0, l0 + 1150.0, tn);
          vec2 d = s - uStar;
          float turn = l * l * 3.2 * (aSeed.z > 0.5 ? 1.0 : -1.0);
          float c = cos(turn), sn = sin(turn);
          d = vec2(d.x * c - d.y * sn, d.x * sn + d.y * c);
          s = uStar + d * (1.0 - smoothstep(0.0, 1.0, l));
          size *= 1.0 - l * 0.55;
          // lit again as it leaves, swallowed as it arrives
          held = max(held, ss(0.0, 0.12, l) * (1.0 - ss(0.86, 1.0, l)) * 0.55);
        }

        // light: the galaxy's own colours, cooling to a clear white touched
        // with the site's colour in the name
        vec3 named = mix(vec3(1.0), uAccent, 0.15 + aSeed.z * 0.25);
        col = mix(gcol, named, ss(0.0, 0.7, lit));
        // the visitor's name a touch warmer than mine, so the two read apart
        col = mix(col, vec3(1.0, 0.9, 0.72), fg * (1.0 - f) * 0.45);
        a = born * held * mix(glit * uGal, 1.0, lit) * (aKind < 0.5 ? 0.9 : 0.75) * (0.85 + 0.15 * sin(t * 0.004 + aSeed.w * 50.0));
        // brighter in flight than at rest, so the streams read
        a *= 1.0 + (arc + garc) * 0.5;
      }
    }

    vA = a * mix(1.0, 0.07, uGlow);
    vC = col;
    gl_PointSize = max(1.0, size * mix(1.0, 5.0, uGlow));
    // gone (the galaxy fallen away, a mote given way to the solid name):
    // not drawn at all, rather than drawn and thrown away pixel by pixel
    if (a < 0.002) gl_PointSize = 0.0;
    gl_Position = vec4(s.x / uView.x * 2.0 - 1.0, 1.0 - s.y / uView.y * 2.0, 0.0, 1.0);
  }
`;

const FRAG = /* glsl */ `
  precision mediump float;
  varying float vA;
  varying vec3 vC;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float a = exp(-dot(d, d) * 12.8) * vA;
    if (a < 0.003) discard;
    gl_FragColor = vec4(vC * a, a);
  }
`;

/* The name, drawn once in the hero's own face and sampled into points: each
   point's place across and down the word (0–1) puts it in the film's name
   and on the hero's, so the two line up glyph for glyph. */
function sampleName(text: string, look: CSSStyleDeclaration | null, count: number) {
  const size = 180;
  const heroSize = look ? parseFloat(look.fontSize) || size : size;
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  const font = `${look?.fontWeight || 600} ${size}px ${look?.fontFamily || "sans-serif"}`;
  const spacing = ((look ? parseFloat(look.letterSpacing) : 0) || 0) * (size / heroSize);
  const fit = () => {
    ctx.font = font;
    (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${spacing}px`;
  };
  fit();
  const m = ctx.measureText(text);
  const ascent = m.fontBoundingBoxAscent || size * 0.9;
  const descent = m.fontBoundingBoxDescent || size * 0.25;
  const w = Math.ceil(m.width);
  const h = Math.ceil(ascent + descent);
  c.width = w;
  c.height = h;
  fit(); // resizing the canvas resets its state
  ctx.fillStyle = "#fff";
  ctx.fillText(text, 0, ascent);
  const data = ctx.getImageData(0, 0, w, h).data;
  const inked: number[] = [];
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (data[(y * w + x) * 4 + 3] > 140) inked.push(x, y);
  const n = inked.length / 2;
  if (!n) return null;
  const u = new Float32Array(count);
  const v = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const k = Math.floor(Math.random() * n);
    u[i] = (inked[k * 2] + Math.random() * 2) / w;
    v[i] = (inked[k * 2 + 1] + Math.random() * 2) / h;
  }
  // how much of the word's box is ink, for sizing the motes
  return { u, v, aspect: h / w, ink: (n * 4) / (w * h), width: w };
}

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    if (process.env.NODE_ENV !== "production") console.error(gl.getShaderInfoLog(sh));
    return null;
  }
  return sh;
}

type Phase = "idle" | "film" | "exit" | "gone";

export function Preloader() {
  const [phase, setPhase] = useState<Phase>("idle");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointRef = useRef<HTMLDivElement>(null);
  const flareRef = useRef<HTMLDivElement>(null);
  const flareAt = useRef<HTMLDivElement>(null);
  const roleRef = useRef<HTMLParagraphElement>(null);
  const welcomeRef = useRef<HTMLParagraphElement>(null);
  const [guest, setGuestName] = useState("");
  const nameRef = useRef<HTMLDivElement>(null);
  const nameInk = useRef<HTMLSpanElement>(null);
  const nameSheen = useRef<HTMLSpanElement>(null);
  const nameCover = useRef<HTMLSpanElement>(null);
  const finish = useRef<() => void>(() => {});
  const boot = useRef<() => void>(() => {});
  const filmRef = useRef<HTMLDivElement>(null);
  const soundOn = useSyncExternalStore(
    (fn) => sound.subscribe(fn),
    () => sound.on,
    () => false,
  );

  useScrollLock(phase === "film");

  /* The page keeps a scrollbar's room even while it is locked (globals.css),
     and the browser paints that strip above everything, so a full-frame film
     would stop short of the right edge. The room is let go while the film
     owns the screen and given back as it fades, when the page behind is
     still covered (the film measures the page as it will be then: see
     measureSettled). */
  useEffect(() => {
    if (phase !== "film") return;
    const root = document.documentElement;
    const before = root.style.scrollbarGutter;
    root.style.scrollbarGutter = "auto";
    return () => {
      root.style.scrollbarGutter = before;
    };
  }, [phase]);

  /* Both branches set state on mount, and that is the only shape this can
     take: the server has no session and always renders the cover, so the
     phase cannot be seeded from sessionStorage without a hydration mismatch. */
  /* eslint-disable react-hooks/set-state-in-effect -- explained above */
  useEffect(() => {
    // a link made for someone (?for=Name) is read before anything else
    takeGuestFromUrl();
    setGuestName(getGuest());
    if (readStore("session", "booted") === "1") {
      setPhase("gone");
      window.dispatchEvent(new CustomEvent("boot-complete"));
      sound.resumeIfWanted();
      return;
    }
    const timers: ReturnType<typeof setTimeout>[] = [];
    let ended = false;
    let told = false;
    // the page is told the film is over: the hero launches its planets
    boot.current = () => {
      if (told) return;
      told = true;
      writeStore("session", "booted", "1");
      window.dispatchEvent(new CustomEvent("boot-complete"));
    };
    finish.current = () => {
      if (ended) return;
      ended = true;
      timers.forEach(clearTimeout);
      writeStore("session", "booted", "1");
      setPhase("exit");
      delete document.documentElement.dataset.filming;
      // played through, the page was told at the landing; skipped, it is
      // told part way through the fade, so the launch is seen rather than
      // played behind it
      timers.push(setTimeout(() => boot.current(), FADE_MS * 0.45));
      // taken down once the hero's planets have settled into orbit:
      // tearing down the film's canvas mid-launch made the launch stutter
      // (it is invisible and lets every press through meanwhile)
      timers.push(setTimeout(() => setPhase("gone"), FADE_MS + 2200));
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) finish.current();
    else setPhase("film");
    return () => timers.forEach(clearTimeout);
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  // once it is rolling, anything that says "I'm here for the site" ends it
  // (the sound toggle excepted: it stops its own press from getting here)
  useEffect(() => {
    if (phase !== "film") return;
    const skip = () => finish.current();
    const SKIP = ["keydown", "wheel", "touchstart", "pointerdown"] as const;
    SKIP.forEach((type) => window.addEventListener(type, skip, { passive: true }));
    return () => SKIP.forEach((type) => window.removeEventListener(type, skip));
  }, [phase]);

  const rolling = phase === "film";

  useEffect(() => {
    if (!rolling) return;
    const canvas = canvasRef.current;
    // with alpha: at the landing the film's dark clears and its light is laid
    // over the page itself
    const gl = canvas?.getContext("webgl", { antialias: false, alpha: true, powerPreference: "high-performance" });
    if (!canvas || !gl) {
      finish.current();
      return;
    }

    let raf = 0;
    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    // the canvas's own box, not the window's: where a scrollbar keeps its
    // gutter, the window is wider than the frame the film is shown in
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    // the name's centre, a little above the middle of the frame
    const center = { x: w / 2, y: h * 0.45 };
    const place = (el: HTMLElement | null, x: number, y: number) => {
      if (el) el.style.translate = `${x}px ${y}px`;
    };
    place(pointRef.current, center.x, center.y);

    const start = async () => {
      // the name is drawn in the hero's own face, so it waits for the fonts;
      // and the scene behind is built (its shaders compiled) while the point
      // breathes, rather than in a stall halfway through the film
      const sceneReady = new Promise<void>((r) => window.addEventListener("scene-ready", () => r(), { once: true }));
      await Promise.race([Promise.all([document.fonts?.ready, sceneReady]), new Promise((r) => setTimeout(r, READY_WAIT_MS))]);
      if (cancelled) return;
      if (pointRef.current) pointRef.current.style.animation = "none";

      const target = document.getElementById("hero-name");
      const look = target ? getComputedStyle(target) : null;
      const small = w < 700;
      const count = small ? 3800 : 8000;
      const sample = sampleName("Asad Shah", look, count);
      if (!sample) {
        finish.current();
        return;
      }
      // the visitor's name, when there is one: drawn the same way, as wide
      // as it is beside mine (a short name is not blown up to fill the frame)
      const guestName = getGuest();
      const guestSample = guestName ? sampleName(guestName, look, count) : null;
      const G = guestSample ? GUEST_MS : 0;
      const guestW = guestSample ? NAME_W * Math.min(1.05, Math.max(0.5, guestSample.width / (sample.width || 1))) : 0;
      // where the hero writes its name, and where its star is, as the page
      // will be laid out once the film lifts
      const land = target
        ? measureSettled(() => {
            const r = document.createRange();
            r.selectNodeContents(target);
            return r.getBoundingClientRect();
          })
        : null;
      const spot = heroSpot(w, h);
      const star = { x: spot.x * w, y: spot.y * h, r: heroStarRadius(spot, HERO_PULL) };

      // the lens: the whole name spans most of the frame, never too tall
      const nameW = Math.min(w * 0.84, h * 1.5, 1080);
      const focal = (nameW * DIST) / NAME_W;
      const nameH = nameW * sample.aspect;
      // motes as big as the ink allows: solid letters, not a scatter
      const perMote = (nameW * nameH * sample.ink) / count;
      const size = Math.min(3.6, Math.max(1.5, Math.sqrt(perMote) * 2));

      const stars = small ? 220 : 420;
      // the galaxy's own motes, which never leave it
      const galaxyOnly = small ? 2600 : 7000;
      const lit = count + galaxyOnly;
      const total = lit + stars;
      const aName = new Float32Array(total * 3);
      const aLand = new Float32Array(total * 2);
      const aSeed = new Float32Array(total * 4);
      const aKind = new Float32Array(total);
      const aGuest = new Float32Array(total * 3);
      for (let i = 0; i < total; i++) {
        for (let k = 0; k < 4; k++) aSeed[i * 4 + k] = Math.random();
        if (i >= count && i < lit) {
          aKind[i] = 3;
        } else if (i < count) {
          const u = sample.u[i];
          const v = sample.v[i];
          aName[i * 3] = (u - 0.5) * NAME_W;
          aName[i * 3 + 1] = (0.5 - v) * NAME_W * sample.aspect;
          aName[i * 3 + 2] = (Math.random() - 0.5) * 0.05;
          if (guestSample) {
            // a little above where mine will be, so the hand-over lifts
            aGuest[i * 3] = (guestSample.u[i] - 0.5) * guestW;
            aGuest[i * 3 + 1] = (0.5 - guestSample.v[i]) * guestW * guestSample.aspect + 0.04;
            aGuest[i * 3 + 2] = (Math.random() - 0.5) * 0.05;
          }
          // a third of the light goes to the star; with no hero name to land
          // on, all of it does
          aKind[i] = !land || Math.random() < 0.32 ? 1 : 0;
          if (land) {
            aLand[i * 2] = land.left + u * land.width;
            aLand[i * 2 + 1] = land.top + v * land.height;
          }
        } else {
          // far stars, on a shell behind the name
          const th = Math.random() * Math.PI * 2;
          const r = 3 + Math.random() * 4;
          aName[i * 3] = Math.cos(th) * r * 1.6;
          aName[i * 3 + 1] = Math.sin(th) * r * 0.9;
          aName[i * 3 + 2] = -2 - Math.random() * 6;
          aKind[i] = 2;
        }
      }

      const vs = compile(gl, gl.VERTEX_SHADER, VERT);
      const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
      const prog = gl.createProgram();
      if (!vs || !fs || !prog) {
        finish.current();
        return;
      }
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        finish.current();
        return;
      }
      gl.useProgram(prog);
      const attr = (name: string, data: Float32Array, n: number) => {
        const loc = gl.getAttribLocation(prog, name);
        if (loc < 0) return;
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 0, 0);
      };
      attr("aName", aName, 3);
      attr("aLand", aLand, 2);
      attr("aSeed", aSeed, 4);
      attr("aKind", aKind, 1);
      attr("aGuest", aGuest, 3);
      const U = (name: string) => gl.getUniformLocation(prog, name);
      const uT = U("uT");
      const uYaw = U("uYaw");
      const uPitch = U("uPitch");
      const uDist = U("uDist");
      const uGlow = U("uGlow");
      const uClear = U("uClear");
      gl.uniform2f(U("uView"), w, h);
      gl.uniform1f(U("uG"), G);
      gl.uniform1f(U("uF"), focal);
      gl.uniform2f(U("uCenter"), center.x, center.y);
      gl.uniform2f(U("uStar"), star.x, star.y);
      gl.uniform1f(U("uSize"), size);
      gl.uniform1f(U("uDpr"), dpr);
      // the galaxy is drawn about as wide as the name: on a narrow screen
      // its motes crowd into a smaller patch, so each gives less light
      gl.uniform1f(U("uGal"), Math.min(1, Math.max(0.45, nameW / 900)));
      const accent = themeRGB("--accent", [34, 211, 238]);
      gl.uniform3f(U("uAccent"), accent[0] / 255, accent[1] / 255, accent[2] / 255);
      // light adds up: where the streams cross they glow
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);

      /* The name as solid type, in the hero's own face, laid exactly over
         the motes' name; at the landing it glides onto the hero's name.
         Measured once, unscaled; after that only its transform changes. */
      const nm = nameRef.current;
      const ink = nameInk.current;
      let glide: null | { ox: number; oy: number; w: number; from: [number, number, number]; to: [number, number, number] | null } = null;
      if (nm && ink && look) {
        nm.style.fontFamily = look.fontFamily;
        nm.style.fontWeight = look.fontWeight;
        nm.style.fontSize = look.fontSize;
        nm.style.letterSpacing = look.letterSpacing;
        nm.style.lineHeight = look.lineHeight;
        const box = nm.getBoundingClientRect();
        const rg = document.createRange();
        rg.selectNodeContents(ink);
        const r = rg.getBoundingClientRect();
        if (r.width > 0) {
          const ox = r.left - box.left;
          const oy = r.top - box.top;
          const k1 = nameW / r.width;
          const from: [number, number, number] = [center.x - nameW / 2 - ox * k1, center.y - (r.height * k1) / 2 - oy * k1, k1];
          const k2 = land ? land.width / r.width : 0;
          const to: [number, number, number] | null = land ? [land.left - ox * k2, land.top - oy * k2, k2] : null;
          glide = { ox, oy, w: r.width, from, to };
          nm.style.transform = `translate(${from[0]}px, ${from[1]}px) scale(${k1})`;
          // the panel: clear for its first soft stretch, then the film's dark
          const soft = r.width * 0.09;
          const cover = nameCover.current;
          if (cover) {
            cover.style.background = `linear-gradient(90deg, transparent 0, #020309 ${(soft * 2).toFixed(1)}px)`;
            cover.style.transform = `translateX(${(ox - soft * 3 - 90).toFixed(1)}px)`;
          }
          nm.style.opacity = "1";
        }
      }
      let named = 0;
      let woke = false;
      let pointGone = false;

      // the role sits under the name while it is whole
      if (roleRef.current) roleRef.current.style.top = `${center.y + nameH * 0.62}px`;
      // the welcome sits under the visitor's name while it holds
      if (welcomeRef.current && guestSample) {
        const gh = (guestW / NAME_W) * nameW * guestSample.aspect;
        welcomeRef.current.style.top = `${center.y - (0.04 / NAME_W) * nameW + gh * 0.62}px`;
      }
      place(flareAt.current, star.x, star.y);
      const flareSize = star.r * 2;

      const t0 = performance.now();
      // for stepping the film frame by frame while developing
      if (process.env.NODE_ENV !== "production") (window as unknown as { __introT0: number }).__introT0 = t0;
      let cued = 0;
      // the end is on a timer too, so a throttled tab still gets there
      timers.push(setTimeout(() => finish.current(), FILM_MS + G + 400));

      const draw = (now: number) => {
        if (cancelled) return;
        // T is the film's own clock; t runs G behind it, so everything from
        // my name onwards keeps its timing when a visitor's name comes first
        const T = now - t0;
        const t = T - G;
        if (t < FILM_MS + FADE_MS) raf = requestAnimationFrame(draw);
        if (t >= FILM_MS) finish.current();

        // the camera: swung round and low at first, settling square-on to
        // the name as it pushes in; by the landing it no longer matters
        const settle = easeOut(clamp01(T / (HOLD_MS + 200)));
        // the landing: the dark clears off the page, the page is told (its
        // planets launch into orbit, in view), and the hero's own name is
        // held back until the film's lands on it
        const clear = smooth(clamp01((t - LAND_MS - 450) / CLEAR_MS));
        gl.uniform1f(uClear, clear);
        if (filmRef.current) filmRef.current.style.backgroundColor = `rgba(2, 3, 9, ${(1 - clear).toFixed(3)})`;
        // (only on a change: touching the root's attributes makes the browser
        // look over the styles of the whole page)
        const filming = t >= LAND_MS && t < LAND_MS + GLIDE_MS;
        if (filming !== "filming" in document.documentElement.dataset) {
          if (filming) document.documentElement.dataset.filming = "1";
          else delete document.documentElement.dataset.filming;
        }
        if (t >= LAND_MS + BOOT_AFTER_LAND_MS) boot.current();
        // the scene behind wakes while the name holds still (see hero)
        if (!woke && t >= HOLD_MS - 150) {
          woke = true;
          window.dispatchEvent(new CustomEvent("scene-wake"));
        }
        gl.uniform1f(uT, T);
        gl.uniform1f(uYaw, 0.62 * (1 - settle));
        gl.uniform1f(uPitch, 0.32 * (1 - settle));
        gl.uniform1f(uDist, DIST + 1.3 * (1 - settle));
        gl.clear(gl.COLOR_BUFFER_BIT);
        // a soft glow under the motes, so the letters read as light rather
        // than a scatter of grains; then the motes themselves
        gl.uniform1f(uGlow, 1);
        gl.drawArrays(gl.POINTS, 0, lit);
        gl.uniform1f(uGlow, 0);
        gl.drawArrays(gl.POINTS, 0, total);

        // the solid name: revealed from the left as the motes settle (a soft
        // edge, matched to where the motes give way), lit by a sweep, then
        // gliding onto the hero's name
        if (nm && glide) {
          if (t >= REVEAL_MS - 300 && named === 0) named = 1;
          if (named === 1) {
            const edge = (t - 150 - REVEAL_MS) / REVEAL_SPAN;
            const soft = glide.w * 0.09;
            const x = glide.ox + edge * glide.w;
            const cover = nameCover.current;
            if (cover) cover.style.transform = `translateX(${Math.max(glide.ox - soft * 3 - 90, x - soft).toFixed(1)}px)`;
            if (edge > 1.3) {
              named = 2;
              if (cover) cover.style.display = "none";
            }
          }
          if (named === 2 && t >= HOLD_MS) {
            named = 3;
            nameSheen.current?.classList.add("is-lit");
          }
          if (named === 3 && t >= LAND_MS) {
            named = 4;
            if (!glide.to) nm.style.opacity = "0";
          }
          // landed: the hero's own name is under it now; it fades off it
          if (named === 4 && t >= LAND_MS + GLIDE_MS) {
            named = 5;
            // (after the hero's name has faded up under it: two half-faded
            // copies would dip)
            nm.style.transition = "opacity 0.3s ease 0.7s";
            nm.style.opacity = "0";
          }
          if (named === 4 && glide.to) {
            const g = clamp01((t - LAND_MS) / GLIDE_MS);
            const e = g < 0.5 ? 4 * g * g * g : 1 - (-2 * g + 2) ** 3 / 2;
            const [x0, y0, k0] = glide.from;
            const [x1, y1, k1] = glide.to;
            // a slight lift on the way, so it flies rather than slides
            const lift = Math.sin(e * Math.PI) * -18;
            nm.style.transform = `translate(${x0 + (x1 - x0) * e}px, ${y0 + (y1 - y0) * e + lift}px) scale(${k0 + (k1 - k0) * e})`;
          }
        }

        // the point, breathing, then giving way
        // (left alone once it is gone: a slow frame must not leave it lit)
        if (pointRef.current && !pointGone) {
          if (T >= BURST_MS + 450) pointGone = true;
          const pop = clamp01((T - BURST_MS + 80) / 220);
          const k = T < BURST_MS ? (0.8 + Math.sin(T * 0.008) * 0.2) * (0.6 + clamp01(T / BURST_MS) * 0.6) : 1.2 + pop * 2.6;
          pointRef.current.style.scale = String(k);
          pointRef.current.style.opacity = pointGone ? "0" : String(1 - smooth(clamp01((T - BURST_MS) / 420)));
        }
        // the welcome, while the visitor's name holds
        if (welcomeRef.current && G) {
          const r = clamp01((T - STREAM_MS - 1500) / 500) * (1 - clamp01((T - STREAM_MS - G + 250) / 350));
          welcomeRef.current.style.opacity = String(r);
          welcomeRef.current.style.letterSpacing = `${0.62 - r * 0.12}em`;
        }
        // the role, while the name is whole
        if (roleRef.current) {
          const r = clamp01((t - HOLD_MS + 300) / 550) * (1 - clamp01((t - LAND_MS + 100) / 300));
          roleRef.current.style.opacity = String(r);
          roleRef.current.style.letterSpacing = `${0.62 - r * 0.12}em`;
        }
        // the star taking the light in: it swells as the last of it
        // arrives, flares, and settles to the size of the hero's star
        if (flareRef.current) {
          const fill = smooth(clamp01((t - LAND_MS - 350) / 950));
          const flash = Math.exp(-(((t - LAND_MS - 1300) / 220) ** 2));
          const d = flareSize * (1 + flash * 1.6) * (0.5 + fill * 0.5);
          flareRef.current.style.opacity = String(Math.min(1, fill * 0.85 + flash));
          flareRef.current.style.width = `${d}px`;
          flareRef.current.style.height = `${d}px`;
        }
        // sound, only if the visitor has turned it on
        if (cued < 1 && T >= BURST_MS) {
          cued = 1;
          sound.bang();
        }
        if (cued < 2 && t >= LAND_MS + 200) {
          cued = 2;
          sound.whoosh(0.9);
        }
      };
      raf = requestAnimationFrame(draw);
    };
    void start();

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
      delete document.documentElement.dataset.filming;
    };
  }, [rolling]);

  if (phase === "gone") return null;
  /* Before the effect has decided anything, the server-rendered page shows a
     plain cover, so a first visit never flashes the bare page and navbar before
     the film starts. A returning visitor never sees it: the boot-flag script in
     the root layout marks <html> data-booted before first paint, and CSS hides
     the cover (see globals.css). */
  if (phase === "idle") return <div aria-hidden data-boot-cover className="fixed inset-0 z-[250] bg-[#020309]" />;

  return (
    <div
      ref={filmRef}
      role="presentation"
      className={`fixed inset-0 z-[250] overflow-hidden bg-[#020309] transition-opacity ease-out ${
        phase === "exit" ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
      style={{ transitionDuration: `${FADE_MS}ms` }}
    >
      {/* the name as solid type (placed, revealed and flown by the film).
          Under the film's light, so the motes still settling stream over it;
          uncovered by a dark panel sliding off it, which moves on the
          compositor, where a moving mask would repaint the glowing type
          every frame. Drawn from the start, under the panel, so its first
          paint never lands mid-film. */}
      <div
        ref={nameRef}
        aria-hidden
        className="film-name pointer-events-none absolute left-0 top-0 origin-top-left whitespace-nowrap p-[0.4em] opacity-0"
      >
        <span className="relative inline-block">
          <span ref={nameInk} className="film-name-ink">
            Asad Shah
          </span>
          <span ref={nameSheen} className="film-name-sheen absolute inset-0">
            Asad Shah
          </span>
        </span>
        <span ref={nameCover} aria-hidden className="film-name-cover absolute -inset-y-[70%] left-0 w-[400%]" />
      </div>

      <canvas ref={canvasRef} aria-hidden className="absolute inset-0 size-full" />

      {/* the point of light it all comes out of */}
      <div
        ref={pointRef}
        aria-hidden
        className="intro-point pointer-events-none absolute -left-12 -top-12 size-24 rounded-full"
        style={{
          translate: "50vw 45vh",
          background:
            "radial-gradient(circle, #fff 0 4%, color-mix(in oklab, var(--accent) 55%, white) 9%, color-mix(in oklab, var(--accent) 22%, transparent) 26%, transparent 62%)",
        }}
      />
      {/* where the light lands: the hero's star (the outer box is moved to it,
          the inner one centred on it) */}
      <div ref={flareAt} aria-hidden className="pointer-events-none absolute left-0 top-0">
        <div
          ref={flareRef}
          className="-translate-x-1/2 -translate-y-1/2 rounded-full opacity-0"
          style={{
            background:
              "radial-gradient(circle, #fff 0 18%, color-mix(in oklab, var(--accent) 60%, white) 30%, color-mix(in oklab, var(--accent) 30%, transparent) 48%, transparent 70%)",
          }}
        />
      </div>

      <p
        ref={roleRef}
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-[62%] text-center font-sans text-label uppercase tracking-[0.5em] text-white/75 opacity-0"
      >
        Full-stack developer
      </p>
      {guest && (
        <p
          ref={welcomeRef}
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-[62%] text-center font-sans text-label uppercase tracking-[0.5em] text-amber-100/80 opacity-0"
        >
          This sky was waiting for you
        </p>
      )}

      {/* sound: off until asked for */}
      {phase === "film" && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
          onClick={() => sound.toggle()}
          aria-pressed={soundOn}
          aria-label={soundOn ? "Turn sound off" : "Turn sound on"}
          className="film-hint absolute right-5 top-5 flex items-center gap-2.5 rounded-full border border-white/15 bg-white/[0.04] px-3.5 py-2 font-sans text-micro uppercase tracking-[0.22em] text-white/70 backdrop-blur transition-colors hover:border-white/30 hover:text-white"
        >
          <span aria-hidden className={`ign-eq flex h-3 items-end gap-[2px] ${soundOn ? "" : "ign-eq-off"}`}>
            <i />
            <i />
            <i />
            <i />
          </span>
          {soundOn ? "Sound on" : "Sound off"}
        </button>
      )}

      {/* the film is skippable; without saying so, most people just wait */}
      {phase === "film" && (
        <p
          aria-hidden
          className="film-hint pointer-events-none absolute inset-x-0 bottom-6 text-center font-sans text-micro uppercase tracking-[0.3em] text-white/50"
        >
          <span className="pointer-coarse:hidden">Press any key to skip</span>
          <span className="hidden pointer-coarse:inline">Tap to skip</span>
        </p>
      )}
    </div>
  );
}
