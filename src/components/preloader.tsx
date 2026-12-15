"use client";

import { useEffect, useRef, useState } from "react";
import { useScrollLock } from "@/lib/use-scroll-lock";
import { sound } from "@/lib/sound";
import { grainTile, paintGalaxy, paintNebula, paintPlanet, paintRing, paintRock } from "./space/film-textures";
import { readStore, writeStore } from "@/lib/storage";

/* ── first visit: the Big Bang ─────────────────────────────────────────────
   A short film, started by the visitor, on one canvas, full frame.

     before     black, a single point of light breathing in the dark, the
                name at the top, and two doors beneath it: begin with sound,
                or in silence (the silent one opens itself when its ring
                closes). The choice is the trigger.
     the charge a second of tension: light falls in toward the point from
                every side, faster as it nears, the point flickers and
                brightens, the frame starts to tremble, and in the last
                instant it pulls itself in to a pinpoint
     the bang   one blinding white instant; a fireball that cools from white
                through yellow and orange to red; thousands of embers thrown
                out in three dimensions, slowed by drag and cooling as they
                go; one soft ripple of light; a cloud of hot gas left behind
     voyage     the stars come out as points, and the camera cruises past
                the worlds one at a time, each growing out of the distance
                and passing close: a red desert world, an asteroid belt, a
                ringed giant, an ice world with its moon
     arrival    the jump: the stars stretch into lines for the first time, a
                warm sun dead ahead swells, the name lands, and its light
                hands over to the hero, whose star ignites (see solar-system)

   The worlds are painted procedurally (space/film-textures) while the point
   breathes, so nothing hitches once it starts. Everything holds an x, y, z,
   is projected through x/z and rolled for the bank. Title cards write
   themselves in letter by letter, driven from the frame loop.

   Once per browser session. After the click, any key, wheel or tap skips to
   the site, and the end is on a timer, so a throttled tab still gets there.
   Browsers only allow sound after a gesture, which is why the choice comes
   first: the click that starts the film is the one that unlocks the audio. */

/* Every time below is real ms from the click. */
/** the point gathers itself; the bang lands here */
const CHARGE_MS = 1000;
/** stars come out as the fireball fades */
const VOYAGE_MS = 1700;
/** the last acceleration toward the destination */
const JUMP_MS = 6000;
/** the destination's light fills the frame */
const ARRIVE_MS = 7000;
const FILM_MS = 7350;
const FADE_MS = 600;
/** left alone at the doors, the silent one opens itself */
const DOORS_AUTO_MS = 6000;

/* Title cards: up long enough to read whatever the pictures are doing. */
const CARDS = [
  { text: "Then, everything.", from: 1350, to: 2550 },
  { text: "Across a hundred billion stars,", from: 2850, to: 4250 },
  { text: "to one small corner of space.", from: 4450, to: 5750 },
];
/** the end card */
const CREDIT: [number, number] = [5800, 6950];

const DEPTH = 2600;
const FOV = 380;
/** brightness of each ember, making up for there being fewer of them */
const SPARK_GAIN = 1.25;

type RGB = [number, number, number];
type Star = { x: number; y: number; z: number; ci: number };
type Ember = { dx: number; dy: number; dz: number; s: number; size: number; life: number };
type Inflow = { a: number; r0: number; delay: number };
type Rock = { x: number; y: number; z: number; r: number; spin: number; rot: number; sprite: number };
type World = { key: "desert" | "giant" | "ice"; x: number; y: number; z: number; r: number; glow: RGB };

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (t: number) => t * t * (3 - 2 * t);
const rgba = (c: RGB, a: number) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

/** Ship speed, in depth units per ms: still through the bang, a steady
 *  cruise past the worlds, then the jump. */
function speedAt(t: number) {
  if (t < 1500) return 0;
  if (t < 2300) return smooth((t - 1500) / 800) * 0.55;
  if (t < JUMP_MS) return 0.55;
  if (t < ARRIVE_MS) return 0.55 + ((t - JUMP_MS) / (ARRIVE_MS - JUMP_MS)) ** 2 * 6;
  return 6.55 * Math.max(0, 1 - (t - ARRIVE_MS) / 500) + 0.3;
}
/** distance flown by time t, integrated once, so where everything is depends
 *  only on the clock and never on how many frames a slow machine drew */
const TRAVEL = (() => {
  const out = [0];
  let d = 0;
  for (let t = 10; t <= FILM_MS + FADE_MS + 20; t += 10) {
    d += speedAt(t - 5) * 10;
    out.push(d);
  }
  return out;
})();
function travelAt(t: number) {
  const i = Math.max(0, t) / 10;
  const a = Math.min(TRAVEL.length - 1, Math.floor(i));
  const b = Math.min(TRAVEL.length - 1, a + 1);
  return TRAVEL[a] + (TRAVEL[b] - TRAVEL[a]) * (i - a);
}

type Phase = "idle" | "doors" | "film" | "exit" | "gone";

export function Preloader() {
  const [phase, setPhase] = useState<Phase>("idle");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cardRef = useRef<HTMLParagraphElement>(null);
  const creditRef = useRef<HTMLDivElement>(null);
  /** when the visitor chose (performance.now()); null while at the doors */
  const launchedAt = useRef<number | null>(null);
  const begin = useRef<(withSound: boolean) => void>(() => {});
  const finish = useRef<() => void>(() => {});

  useScrollLock(phase === "doors" || phase === "film");

  /* Both branches set state on mount, and that is the only shape this can
     take: the server has no session and always renders the cover, so the
     phase cannot be seeded from sessionStorage without a hydration mismatch. */
  /* eslint-disable react-hooks/set-state-in-effect -- explained above */
  useEffect(() => {
    if (readStore("session", "booted") === "1") {
      setPhase("gone");
      window.dispatchEvent(new CustomEvent("boot-complete"));
      sound.resumeIfWanted();
      return;
    }
    setPhase("doors");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timers: ReturnType<typeof setTimeout>[] = [];
    let ended = false;

    finish.current = () => {
      if (ended) return;
      ended = true;
      timers.forEach(clearTimeout);
      writeStore("session", "booted", "1");
      setPhase("exit");
      // the hero launches its planets on boot-complete; announced part way
      // through the fade so the launch is seen rather than played behind the film
      timers.push(setTimeout(() => window.dispatchEvent(new CustomEvent("boot-complete")), FADE_MS * 0.45));
      timers.push(setTimeout(() => setPhase("gone"), FADE_MS + 80));
    };

    begin.current = (withSound: boolean) => {
      if (launchedAt.current !== null || ended) return;
      timers.forEach(clearTimeout);
      timers.length = 0;
      if (withSound) {
        sound.enable();
        // a low swell under the charge, cut off by the boom
        sound.charge(CHARGE_MS / 1000);
      }
      if (reduced) {
        finish.current();
        return;
      }
      launchedAt.current = performance.now();
      setPhase("film");
      // the boom lands with the white-out, the rush of air with the jump
      if (withSound) {
        timers.push(setTimeout(() => sound.bang(), CHARGE_MS - 20));
        timers.push(setTimeout(() => sound.whoosh((ARRIVE_MS - JUMP_MS) / 1000 + 0.5), JUMP_MS));
      }
      timers.push(setTimeout(() => finish.current(), FILM_MS));
    };

    timers.push(setTimeout(() => begin.current(false), DOORS_AUTO_MS));
    return () => timers.forEach(clearTimeout);
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  // at the doors, the keyboard picks one
  useEffect(() => {
    if (phase !== "doors") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter") begin.current(true);
      else if (e.key === "Escape" || e.key === " ") begin.current(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase]);

  // once it is rolling, anything that says "I'm here for the site" ends it early
  useEffect(() => {
    if (phase !== "film") return;
    const skip = () => finish.current();
    const SKIP = ["keydown", "wheel", "touchstart", "pointerdown"] as const;
    SKIP.forEach((type) => window.addEventListener(type, skip, { passive: true }));
    return () => SKIP.forEach((type) => window.removeEventListener(type, skip));
  }, [phase]);

  const rolling = phase === "doors" || phase === "film" || phase === "exit";

  useEffect(() => {
    if (!rolling) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    let raf = 0;
    let cancelled = false;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // a phone gets the same film with fewer particles and smaller textures
    const small = w < 700;
    const scale = small ? 0.55 : 1;
    const cx = w / 2;
    const cy = h / 2;
    const spread = Math.max(w, h) * 1.5;
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);

    const WHITE: RGB = [240, 246, 255];
    const ICE: RGB = [165, 243, 252];
    /* stars come in the colours of their temperatures, from blue-white to
       orange, not in the site's accent colours */
    const STAR_COLORS: RGB[] = [WHITE, [196, 214, 255], [255, 238, 214], [255, 206, 158]];

    /* Thousands of stars and sparks, each building its own colour string
       and setting its own style, were the heaviest thing in the film, and
       they peaked at the bang. They are sorted instead into buckets by
       colour, alpha and width, in steps too fine to see, so each style is
       built and set once per bucket rather than once per line. */
    const A_STEPS = 12;
    const W_STEP = 0.4;
    const lines = new Map<number, number[]>();
    const dots = new Map<number, number[]>();
    const bucketKey = (ci: number, alpha: number, width: number) => {
      const ai = Math.round(clamp01(alpha) * A_STEPS);
      if (ai === 0) return -1;
      const wi = Math.max(1, Math.min(15, Math.round(width / W_STEP)));
      return ((ci * (A_STEPS + 1) + ai) << 4) | wi;
    };
    const decode = (key: number) => {
      const rest = key >> 4;
      const ai = rest % (A_STEPS + 1);
      return { ci: (rest - ai) / (A_STEPS + 1), alpha: ai / A_STEPS, width: (key & 15) * W_STEP };
    };
    const addTo = (m: Map<number, number[]>, key: number) => {
      let a = m.get(key);
      if (!a) m.set(key, (a = []));
      return a;
    };
    /* Each line is still its own small stroke. Merging a bucket into one
       path was tried and measured: the graphics chip then rasterises one
       screen-sized shape full of crossings per bucket, which halved the frame
       rate at the bang. */
    const flushLines = (colors: RGB[]) => {
      for (const [key, xy] of lines) {
        const { ci, alpha, width } = decode(key);
        ctx.strokeStyle = rgba(colors[ci], alpha);
        ctx.lineWidth = width;
        for (let i = 0; i < xy.length; i += 4) {
          ctx.beginPath();
          ctx.moveTo(xy[i], xy[i + 1]);
          ctx.lineTo(xy[i + 2], xy[i + 3]);
          ctx.stroke();
        }
      }
      lines.clear();
    };
    const flushDots = (colors: RGB[]) => {
      for (const [key, xy] of dots) {
        const { ci, alpha, width: size } = decode(key);
        ctx.fillStyle = rgba(colors[ci], alpha);
        for (let i = 0; i < xy.length; i += 2) ctx.fillRect(xy[i] - size / 2, xy[i + 1] - size / 2, size, size);
      }
      dots.clear();
    };

    // ── textures, painted while the opening plays ──
    const tex: {
      remnant?: HTMLCanvasElement;
      desert?: HTMLCanvasElement;
      giant?: HTMLCanvasElement;
      ice?: HTMLCanvasElement;
      ring?: HTMLCanvasElement;
      galaxy?: HTMLCanvasElement;
      rocks: HTMLCanvasElement[];
      nebula: HTMLCanvasElement[];
    } = { rocks: [], nebula: [] };
    const grain = ctx.createPattern(grainTile(), "repeat");
    const P = small ? 220 : 320;
    // in the order the voyage first needs them (nebulae in the colours real
    // ones glow in: hydrogen red, oxygen teal, starlight reflected blue), so anything still unpainted
    // after the bang is the thing furthest down the road
    const jobs: { gen: Generator<void, HTMLCanvasElement>; done: (c: HTMLCanvasElement) => void }[] = [
      // the cloud the bang leaves, hot gas glowing orange and red
      { gen: paintNebula(small ? 200 : 260, [255, 150, 70], [190, 50, 36], 5), done: (c) => (tex.remnant = c) },
      { gen: paintNebula(small ? 200 : 280, [222, 72, 84], [64, 176, 196], 3), done: (c) => tex.nebula.push(c) },
      { gen: paintGalaxy(small ? 200 : 280), done: (c) => (tex.galaxy = c) },
      { gen: paintNebula(small ? 200 : 280, [86, 124, 210], [198, 92, 124], 7), done: (c) => tex.nebula.push(c) },
      { gen: paintPlanet("desert", P), done: (c) => (tex.desert = c) },
      { gen: paintNebula(small ? 200 : 280, [228, 122, 92], [86, 168, 190], 11), done: (c) => tex.nebula.push(c) },
      ...[1, 2, 3, 4, 5, 6, 7].map((s) => ({ gen: paintRock(small ? 72 : 96, s), done: (c: HTMLCanvasElement) => tex.rocks.push(c) })),
      { gen: paintPlanet("giant", small ? 260 : 380), done: (c) => (tex.giant = c) },
      { gen: paintRing(small ? 300 : 440), done: (c) => (tex.ring = c) },
      { gen: paintPlanet("ice", small ? 180 : 260), done: (c) => (tex.ice = c) },
    ];
    const pump = (budget: number) => {
      const until = performance.now() + budget;
      while (jobs.length && performance.now() < until) {
        const step = jobs[0].gen.next();
        if (step.done) {
          jobs[0].done(step.value);
          jobs.shift();
        }
      }
    };

    // the field the camera flies through: points of light, most white, the
    // rest the colours of their temperatures
    const stars: Star[] = Array.from({ length: Math.round(1500 * scale) }, () => ({
      x: rnd(-spread, spread),
      y: rnd(-spread, spread),
      z: rnd(1, DEPTH),
      ci: Math.random() < 0.6 ? 0 : 1 + ((Math.random() * 3) | 0),
    }));

    // before the bang: light falling inward to the point from every side
    const inflow: Inflow[] = Array.from({ length: Math.round(260 * scale) }, () => ({
      a: rnd(0, Math.PI * 2),
      r0: Math.max(w, h) * rnd(0.35, 0.85),
      delay: rnd(0, CHARGE_MS * 0.55),
    }));

    // the bang: embers on a sphere, each its own speed, size and lifetime
    const embers: Ember[] = Array.from({ length: Math.round(1500 * scale) }, () => {
      const u = rnd(-1, 1);
      const th = rnd(0, Math.PI * 2);
      const r = Math.sqrt(1 - u * u);
      return {
        dx: r * Math.cos(th),
        dy: u,
        dz: r * Math.sin(th),
        s: Math.pow(Math.random(), 0.6),
        // most fine, a few big glowing chunks
        size: 0.6 + Math.pow(Math.random(), 3) * 2.8,
        life: rnd(700, 2100),
      };
    });
    /* matter cools the way hot things do: white, yellow, orange, red, gone */
    const COOL: RGB[] = [
      [255, 252, 244],
      [255, 238, 200],
      [255, 214, 140],
      [255, 180, 92],
      [255, 140, 60],
      [232, 96, 42],
      [186, 58, 30],
      [120, 34, 22],
    ];

    /* The worlds are placed by when they pass: each is put where, at the
       moment it slips out of frame, it is close (zEnd) and at a chosen place
       on screen at a chosen size. Until then it grows out of the distance,
       one at a time, each with its own moment. */
    const place = (tPass: number, zEnd: number, sx: number, sy: number, screenR: number) => ({
      x: (sx * w * zEnd) / FOV,
      y: (sy * h * zEnd) / FOV,
      z: travelAt(tPass) + zEnd,
      r: (screenR * zEnd) / FOV,
    });
    const worlds: World[] = [
      { key: "desert", glow: [255, 170, 120], ...place(3400, 150, 0.62, -0.12, h * 0.36) },
      { key: "giant", glow: [240, 214, 170], ...place(5100, 170, -0.6, 0.2, h * 0.3) },
      { key: "ice", glow: ICE, ...place(5950, 220, 0.5, -0.34, h * 0.13) },
    ];
    // an asteroid belt between the first two worlds: a scatter of small rocks
    // and a handful of big ones passing close enough to flinch at
    const rocks: Rock[] = [
      ...Array.from({ length: Math.round(34 * scale) }, (_, i) => {
        const a = rnd(0, Math.PI * 2);
        const rad = rnd(0.2, 0.95);
        const zEnd = rnd(90, 420);
        const r = 6 + Math.random() ** 2 * 26;
        return { ...place(rnd(3300, 4800), zEnd, Math.cos(a) * rad * 0.8, Math.sin(a) * rad * 0.6, 1), r, spin: rnd(-0.0012, 0.0012), rot: rnd(0, Math.PI * 2), sprite: i % 7 };
      }),
      ...[
        [3600, -0.55, 0.3, 46],
        [3900, 0.6, 0.38, 38],
        [4200, -0.5, -0.4, 52],
        [4450, 0.55, -0.3, 34],
        [4700, 0.2, 0.55, 42],
      ].map(([tp, sx, sy, r], i) => ({ ...place(tp, 80, sx, sy, 1), r, spin: 0.0006 * (i % 2 ? 1 : -1), rot: i, sprite: i })),
    ];
    // the destination: a sun, dead ahead, reached at ARRIVE
    const destination = { x: 0, y: 0, z: travelAt(ARRIVE_MS) + 30 };

    let last = performance.now();
    let prevTravel = 0;
    /** the film's clock, for the few things drawn outside draw() */
    let nowT = 0;

    /** camera: its drift, the bank, the shake */
    let roll = 0;
    let shakeX = 0;
    let shakeY = 0;
    let camX = 0;
    let camY = 0;
    const project = (x: number, y: number, z: number) => {
      const k = FOV / z;
      const sx = (x - camX) * k;
      const sy = (y - camY) * k;
      const c = Math.cos(roll);
      const s = Math.sin(roll);
      return { x: cx + sx * c - sy * s + shakeX, y: cy + sx * s + sy * c + shakeY, k };
    };

    const drawWorld = (wd: World, x: number, y: number, r: number, alpha: number) => {
      const t = tex[wd.key];
      if (!t || r < 0.8 || alpha <= 0) return;
      ctx.globalAlpha = alpha;
      // a thin haze of atmosphere on the lit limb only (light from the upper left)
      if (wd.key !== "ice") {
        const lx = x - r * 0.1;
        const ly = y - r * 0.08;
        const a = ctx.createRadialGradient(lx, ly, r * 0.97, lx, ly, r * 1.09);
        a.addColorStop(0, rgba(wd.glow, 0.22));
        a.addColorStop(1, rgba(wd.glow, 0));
        ctx.fillStyle = a;
        ctx.beginPath();
        ctx.arc(lx, ly, r * 1.09, 0, Math.PI * 2);
        ctx.fill();
      }
      const ring = wd.key === "giant" ? tex.ring : undefined;
      const tilt = -0.32 + roll;
      const drawRingHalf = (back: boolean) => {
        if (!ring) return;
        const R = r * 2.3;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(tilt);
        ctx.scale(1, 0.26);
        ctx.beginPath();
        if (back) ctx.rect(-R, -R, R * 2, R);
        else ctx.rect(-R, 0, R * 2, R);
        ctx.clip();
        ctx.drawImage(ring, -R, -R, R * 2, R * 2);
        ctx.restore();
      };
      drawRingHalf(true);
      ctx.drawImage(t, x - r, y - r, r * 2, r * 2);
      drawRingHalf(false);
      if (wd.key === "ice") {
        // its moon, small and grey, lit from the same side
        const m = 0.6 + nowT * 0.0004;
        const mr = r * 0.22;
        const mx = x + Math.cos(m) * r * 1.9;
        const my = y + Math.sin(m) * r * 0.5;
        const mg = ctx.createRadialGradient(mx - mr * 0.45, my - mr * 0.4, mr * 0.05, mx, my, mr);
        mg.addColorStop(0, "rgba(214,218,226,1)");
        mg.addColorStop(0.55, "rgba(96,102,116,1)");
        mg.addColorStop(1, "rgba(6,8,12,1)");
        ctx.fillStyle = mg;
        ctx.beginPath();
        ctx.arc(mx, my, mr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    let cardIndex = -1;
    const setCard = (t: number) => {
      const el = cardRef.current;
      if (!el) return;
      const i = CARDS.findIndex((c) => t >= c.from && t <= c.to);
      if (i !== cardIndex) {
        cardIndex = i;
        el.replaceChildren();
        if (i >= 0) {
          // one span per letter, each rising out of a blur a beat after the last
          [...CARDS[i].text].forEach((ch, k) => {
            const span = document.createElement("span");
            span.className = "film-letter";
            span.style.setProperty("--i", String(k));
            span.textContent = ch === " " ? " " : ch;
            el.appendChild(span);
          });
        }
      }
      if (i < 0) return;
      const out = clamp01((CARDS[i].to - t) / 320);
      el.style.opacity = String(out);
      el.style.letterSpacing = `${(1 - out) * 0.12}em`;
    };

    const draw = (now: number) => {
      if (cancelled) return;
      // t is real ms since the click; at the doors the clock waits at zero,
      // with only the point breathing
      const at = launchedAt.current;
      const t = at === null ? 0 : Math.max(0, now - at);
      nowT = t;
      const dt = Math.min(48, Math.max(0, now - last));
      last = now;
      // book the next frame first: a drawing error then costs one frame, not the film
      if (t < FILM_MS + FADE_MS) raf = requestAnimationFrame(draw);
      else return;
      /* The dark opening draws almost nothing, so that is where the worlds are
         painted, with most of each frame to spare. Anything a slow machine has
         not finished by the bang gets a thin slice per frame after it. */
      pump(t < CHARGE_MS ? 12 : 3);
      const travelled = travelAt(t);
      const moved = Math.max(0, travelled - prevTravel);
      prevTravel = travelled;
      const age = t - CHARGE_MS;

      // ── cards, credits ──
      setCard(t);
      if (creditRef.current) {
        const c = clamp01((t - CREDIT[0]) / 500) * (1 - clamp01((t - CREDIT[1] + 350) / 350));
        creditRef.current.style.opacity = String(c);
        creditRef.current.style.transform = `scale(${0.96 + c * 0.04})`;
        creditRef.current.style.letterSpacing = `${0.6 - c * 0.6}em`;
      }

      // ── camera: a slow bank and drift through the voyage, easing back to
      // dead ahead for the jump; a shake that sways rather than buzzes ──
      const cruise = clamp01((t - VOYAGE_MS) / 1200) * (1 - clamp01((t - JUMP_MS + 600) / 900));
      roll = Math.sin(Math.max(0, t - VOYAGE_MS) * 0.0005) * 0.07 * cruise;
      camX = Math.sin(Math.max(0, t - VOYAGE_MS) * 0.0004) * 0.06 * spread * cruise;
      camY = Math.sin(Math.max(0, t - VOYAGE_MS) * 0.0003 + 1.2) * 0.025 * spread * cruise;
      const charge = clamp01(t / CHARGE_MS);
      const shake = age > 0 ? 20 * Math.exp(-age / 260) : charge * charge * 3;
      const jumpShake = t > JUMP_MS ? clamp01((t - JUMP_MS) / 1000) * 2.5 : 0;
      shakeX = (shake + jumpShake) * 0.5 * (Math.sin(now * 0.083 + 1.3) * 0.65 + Math.sin(now * 0.131) * 0.35);
      shakeY = (shake + jumpShake) * 0.5 * (Math.sin(now * 0.071) * 0.6 + Math.sin(now * 0.157 + 2.1) * 0.4);

      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "#020309";
      ctx.fillRect(0, 0, w, h);

      // ── the point in the dark, and the charge ──
      if (age < 160) {
        const breathe = 0.6 + Math.sin(now * 0.0026) * 0.4;
        // the last moment before: it pulls itself in to a pinpoint, brighter
        const implode = clamp01((t - (CHARGE_MS - 150)) / 150);
        const flicker = at === null ? 1 : 0.85 + Math.sin(now * 0.09) * 0.1 + Math.sin(now * 0.23) * 0.05;
        const rr = (2 + breathe * 2.2 + charge * charge * 16) * (1 - implode * 0.8);
        const px = cx + shakeX;
        const py = cy + shakeY;
        const g = ctx.createRadialGradient(px, py, 0, px, py, rr * 7);
        g.addColorStop(0, rgba(WHITE, Math.min(1, 0.9 * flicker + implode * 0.1)));
        g.addColorStop(0.18, rgba([200, 226, 255], (0.3 + charge * 0.5) * flicker));
        g.addColorStop(1, rgba([120, 170, 255], 0));
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, rr * 7, 0, Math.PI * 2);
        ctx.fill();
        // light falling in to it, faster the closer it gets
        if (at !== null && age < 0) {
          ctx.lineCap = "round";
          for (const f of inflow) {
            const p = clamp01((t - f.delay) / (CHARGE_MS - 60 - f.delay));
            if (p <= 0 || p >= 1) continue;
            const d = f.r0 * (1 - p * p);
            // a streak that lengthens as it speeds up, but never reaches back
            // past where it came from, and that is swallowed as it arrives
            const len = Math.min(d * 0.35, 2 + p * f.r0 * 0.07);
            const swallow = clamp01((d - 6) / 60);
            const ca = Math.cos(f.a);
            const sa = Math.sin(f.a);
            const key = bucketKey(0, (0.12 + p * 0.7) * clamp01(p * 6) * swallow, 0.6 + p * 1.1);
            if (key >= 0) addTo(lines, key).push(px + ca * (d + len), py + sa * (d + len), px + ca * d, py + sa * d);
          }
          flushLines([[214, 230, 255]]);
        }
        ctx.globalCompositeOperation = "source-over";
      }

      // ── the voyage: the sky behind, the stars, the worlds ──
      const born = clamp01((t - VOYAGE_MS + 400) / 1000);
      if (born > 0) {
        // nebulae far behind everything: barely moving, never the whole frame
        ctx.globalCompositeOperation = "screen";
        const neb = [
          { i: 1, x: 0.2, y: 0.3, r: 0.55, a: 0.32 },
          { i: 2, x: 0.84, y: 0.74, r: 0.5, a: 0.26 },
        ];
        for (const n of neb) {
          const img = tex.nebula[n.i];
          if (!img) continue;
          const grow = 1 + travelled * 0.00004;
          const rr = Math.max(w, h) * n.r * grow;
          const nx = cx + (n.x * w - cx) * grow + shakeX;
          const ny = cy + (n.y * h - cy) * grow + shakeY;
          ctx.globalAlpha = n.a * born * (1 - clamp01((t - JUMP_MS) / 700));
          ctx.drawImage(img, nx - rr, ny - rr, rr * 2, rr * 2);
        }
        // a spiral galaxy, very far: it stays small and in its corner
        if (tex.galaxy) {
          const gs = Math.min(w, h) * 0.17;
          ctx.save();
          ctx.translate(w * 0.17 + shakeX, h * 0.2 + shakeY);
          ctx.rotate(roll - 0.35);
          ctx.scale(1, 0.42);
          ctx.rotate(t * 0.00006);
          ctx.globalAlpha = 0.5 * born * (1 - clamp01((t - JUMP_MS) / 500));
          ctx.drawImage(tex.galaxy, -gs / 2, -gs / 2, gs, gs);
          ctx.restore();
        }
        ctx.globalAlpha = 1;

        // stars: points that drift outward as they near; only in the jump do
        // they stretch into lines
        ctx.globalCompositeOperation = "lighter";
        ctx.lineCap = "round";
        for (const st of stars) {
          let z = st.z - travelled;
          if (z < 1) {
            // passed: send it back to the far end
            const laps = Math.ceil((1 - z) / DEPTH);
            st.z += laps * DEPTH;
            st.x = rnd(-spread, spread);
            st.y = rnd(-spread, spread);
            z = st.z - travelled;
            continue;
          }
          const p = project(st.x, st.y, z);
          if (p.x < -60 || p.x > w + 60 || p.y < -60 || p.y > h + 60) continue;
          const fade = Math.min(1, (DEPTH - z) / (DEPTH * 0.4)) * born;
          const size = Math.min(2.6, 0.5 + p.k * 1.1);
          const q = project(st.x, st.y, z + moved);
          const len = Math.hypot(p.x - q.x, p.y - q.y);
          if (len < 2) {
            const key = bucketKey(st.ci, fade * 0.9, size);
            if (key >= 0) addTo(dots, key).push(p.x, p.y);
          } else {
            const key = bucketKey(st.ci, fade * 0.8, size * 0.8);
            if (key >= 0) addTo(lines, key).push(q.x, q.y, p.x, p.y);
          }
        }
        flushDots(STAR_COLORS);
        flushLines(STAR_COLORS);
        ctx.globalCompositeOperation = "source-over";

        // worlds and rocks, far to near
        type Body = { z: number; draw: () => void };
        const bodies: Body[] = [];
        for (const wd of worlds) {
          const z = wd.z - travelled;
          // each comes out of the dark only once it is near enough to be its
          // own moment, not a cluster of discs waiting in the distance
          if (z < 25 || z > 1450) continue;
          bodies.push({
            z,
            draw: () => {
              const p = project(wd.x, wd.y, z);
              drawWorld(wd, p.x, p.y, wd.r * p.k, clamp01((1450 - z) / 450) * Math.min(1, z / 60) * born);
            },
          });
        }
        for (const rk of rocks) {
          const z = rk.z - travelled;
          if (z < 8 || z > 1800) continue;
          bodies.push({
            z,
            draw: () => {
              const sprite = tex.rocks[rk.sprite % Math.max(1, tex.rocks.length)];
              if (!sprite) return;
              rk.rot += rk.spin * dt;
              const p = project(rk.x, rk.y, z);
              const rr = rk.r * p.k;
              if (rr < 0.7 || p.x < -rr * 2 || p.x > w + rr * 2 || p.y < -rr * 2 || p.y > h + rr * 2) return;
              ctx.globalAlpha = clamp01((1800 - z) / 600) * Math.min(1, z / 30);
              ctx.save();
              ctx.translate(p.x, p.y);
              ctx.rotate(rk.rot);
              ctx.drawImage(sprite, -rr, -rr, rr * 2, rr * 2);
              ctx.restore();
              ctx.globalAlpha = 1;
            },
          });
        }
        bodies.sort((a, b) => b.z - a.z).forEach((b) => b.draw());
      }

      // ── the destination: a sun, dead ahead ──
      {
        const z = Math.max(20, destination.z - travelled);
        const p = project(destination.x, destination.y, z);
        const power = clamp01((t - 4300) / 900);
        if (power > 0) {
          // it swells steadily through the jump rather than all at the end
          const near = clamp01((t - JUMP_MS + 300) / (ARRIVE_MS - JUMP_MS + 300));
          // the disc itself never grows past a fifth of the screen: closer
          // than that it would fill the frame with flat white
          const sR = Math.min(40 * p.k * (1 + near * near * 3.5), Math.min(w, h) * 0.2);
          // its glare stays a glow round the sun, never a sheet over the frame
          const bloom = Math.min(Math.max(w, h) * 0.8, 10 + sR * 7);
          ctx.globalCompositeOperation = "lighter";
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, bloom);
          g.addColorStop(0, rgba([255, 255, 255], power));
          g.addColorStop(clamp01(sR / bloom), rgba([255, 246, 228], 0.95 * power));
          g.addColorStop(clamp01((sR / bloom) * 2.2 + 0.05), rgba([255, 214, 160], 0.24 * power));
          g.addColorStop(1, rgba([255, 180, 120], 0));
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(p.x, p.y, bloom, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalCompositeOperation = "source-over";
        }
      }

      // ── the bang ──
      if (age > 0 && age < 3000) {
        // what it leaves: a cloud of hot gas, swelling and going dark
        const gas = tex.remnant;
        if (gas && age > 60) {
          const g = clamp01((age - 60) / 350) * (1 - clamp01((age - 700) / 1700));
          if (g > 0) {
            const rr = Math.max(w, h) * (0.16 + age / 2400);
            ctx.save();
            ctx.globalCompositeOperation = "screen";
            ctx.translate(cx + shakeX, cy + shakeY);
            ctx.rotate(age * 0.0001);
            ctx.globalAlpha = g * 0.9;
            ctx.drawImage(gas, -rr, -rr, rr * 2, rr * 2);
            ctx.rotate(2.1);
            ctx.scale(-1, 1);
            ctx.globalAlpha = g * 0.5;
            ctx.drawImage(gas, -rr * 0.75, -rr * 0.75, rr * 1.5, rr * 1.5);
            ctx.restore();
          }
        }
        // the fireball: a white-hot core that swells and cools, and goes out
        if (age < 1700) {
          const cool = clamp01(age / 1300);
          const core = COOL[Math.min(COOL.length - 1, Math.floor(cool * (COOL.length - 1)))];
          const fr = Math.min(w, h) * (0.06 + 0.4 * (1 - Math.exp(-age / 320)));
          const fa = (1 - clamp01(age / 1700)) ** 1.5;
          ctx.globalCompositeOperation = "lighter";
          const fg = ctx.createRadialGradient(cx + shakeX, cy + shakeY, 0, cx + shakeX, cy + shakeY, fr);
          fg.addColorStop(0, rgba(core, 0.95 * fa));
          fg.addColorStop(0.3, rgba(core, 0.5 * fa));
          fg.addColorStop(1, rgba(core, 0));
          ctx.fillStyle = fg;
          ctx.fillRect(cx + shakeX - fr, cy + shakeY - fr, fr * 2, fr * 2);
        }
        // one soft ripple of light running out, gone in half a second
        if (age < 600) {
          const rr = age * 2.4;
          const band = 90 + age * 0.2;
          const a = 0.09 * (1 - age / 600) ** 2;
          const inner = Math.max(0, rr - band);
          const g = ctx.createRadialGradient(cx + shakeX, cy + shakeY, inner, cx + shakeX, cy + shakeY, rr + band);
          g.addColorStop(0, "rgba(255,240,220,0)");
          g.addColorStop(clamp01((rr - inner) / (rr + band - inner)), `rgba(255,240,220,${a})`);
          g.addColorStop(1, "rgba(255,240,220,0)");
          ctx.globalCompositeOperation = "lighter";
          ctx.fillStyle = g;
          ctx.fillRect(cx + shakeX - rr - band, cy + shakeY - rr - band, (rr + band) * 2, (rr + band) * 2);
        }
        // the embers: thrown out hard, slowed by drag, cooling as they go;
        // each drawn as its own short trail, which shortens as it slows
        if (age < 2200) {
          const reach = Math.max(w, h) * 1.1;
          const at = (a: number, s: number) => reach * s * (1 - Math.exp(-Math.max(0, a) / 340));
          ctx.globalCompositeOperation = "lighter";
          ctx.lineCap = "round";
          for (const e of embers) {
            const heat = age / e.life;
            if (heat >= 1) continue;
            const r = at(age, e.s);
            // a trail of the last 9ms: a scratch while it is fast, a glowing
            // point once drag has slowed it
            const r0 = at(age - 9, e.s);
            const z1 = Math.max(60, 700 + e.dz * r * 0.9);
            const z0 = Math.max(60, 700 + e.dz * r0 * 0.9);
            const k1 = 700 / z1;
            const k0 = 700 / z0;
            const x1 = cx + e.dx * r * k1 + shakeX;
            const y1 = cy + e.dy * r * k1 * 0.85 + shakeY;
            const x0 = cx + e.dx * r0 * k0 + shakeX;
            const y0 = cy + e.dy * r0 * k0 * 0.85 + shakeY;
            const ci = Math.min(COOL.length - 1, Math.floor(heat * COOL.length));
            const alpha = SPARK_GAIN * (1 - heat) ** 1.2 * (0.45 + (1 - e.s) * 0.55);
            const key = bucketKey(ci, alpha, e.size * Math.min(2.2, 0.6 + k1 * 0.8));
            if (key >= 0) addTo(lines, key).push(x0, y0, x1, y1);
          }
          flushLines(COOL);
        }
        ctx.globalCompositeOperation = "source-over";
      }

      // a vignette, for the lens
      const vg = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.35, cx, cy, Math.max(w, h) * 0.75);
      vg.addColorStop(0, "rgba(0,0,0,0)");
      vg.addColorStop(1, "rgba(0,0,0,0.5)");
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, w, h);

      // film grain, shifted every frame so it crawls like stock
      if (grain) {
        ctx.save();
        ctx.globalCompositeOperation = "overlay";
        ctx.globalAlpha = 0.06;
        ctx.translate(Math.random() * 192, Math.random() * 192);
        ctx.fillStyle = grain;
        ctx.fillRect(-192, -192, w + 192, h + 192);
        ctx.restore();
      }

      // the white-out, last, so nothing dims it: one blinding instant across
      // the whole frame, then glare that draws back into the centre (a
      // uniform fade reads as grey fog, not as light)
      if (age > 0 && age < 420) {
        const all = (1 - clamp01(age / 110)) ** 2;
        if (all > 0) {
          ctx.fillStyle = `rgba(255,255,255,${all})`;
          ctx.fillRect(0, 0, w, h);
        }
        const glare = (1 - age / 420) ** 2;
        const gr = Math.max(w, h) * (0.75 - age / 900);
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, gr);
        g.addColorStop(0, `rgba(255,255,255,${glare})`);
        g.addColorStop(0.12, `rgba(255,250,240,${glare * 0.6})`);
        g.addColorStop(0.45, `rgba(255,240,220,${glare * 0.1})`);
        g.addColorStop(1, "rgba(255,240,220,0)");
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        ctx.globalCompositeOperation = "source-over";
      }

      /* the hand-over: the sun's light holds the centre while the edges sink
         to the page's own dark, so the film fades into the hero's night
         rather than through a sheet of cream */
      const out = clamp01((t - FILM_MS + 500) / 500);
      if (out > 0) {
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.75);
        g.addColorStop(0, `rgba(255,248,236,${out * 0.8})`);
        g.addColorStop(0.22, `rgba(255,220,180,${out * 0.4})`);
        g.addColorStop(0.6, `rgba(20,16,24,${out * 0.55})`);
        g.addColorStop(1, `rgba(2,3,9,${out * 0.9})`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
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
      role={phase === "doors" ? "dialog" : "presentation"}
      aria-label={phase === "doors" ? "Begin" : undefined}
      className={`fixed inset-0 z-[250] overflow-hidden bg-[#020309] transition-opacity ease-out ${
        phase === "exit" ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
      style={{ transitionDuration: `${FADE_MS}ms` }}
    >
      <canvas ref={canvasRef} aria-hidden className="absolute inset-0 size-full" />

      {/* whose universe this is, quietly, at the top of the dark */}
      {phase === "doors" && (
        <div className="ign-doors pointer-events-none absolute inset-x-0 top-[12vh] flex flex-col items-center text-center">
          <p className="font-sans text-note font-medium uppercase tracking-[0.42em] text-white/80">Asad Shah</p>
          <p className="mt-2 font-mono text-label uppercase tracking-[0.3em] text-white/65">A portfolio, from the very beginning</p>
        </div>
      )}

      {/* the doors, beneath the point of light */}
      {phase === "doors" && (
        <div className="ign-doors absolute inset-x-0 top-[calc(50%+11vh)] flex flex-col items-center px-6 text-center">
          <div className="flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              autoFocus
              onClick={() => begin.current(true)}
              className="btn btn-solid btn-lg group gap-3"
            >
              <span aria-hidden className="ign-eq flex h-3.5 items-end gap-[2px]">
                <i />
                <i />
                <i />
                <i />
              </span>
              Begin with sound
            </button>
            <button
              type="button"
              onClick={() => begin.current(false)}
              className="btn btn-ghost btn-lg relative overflow-hidden"
            >
              {/* it opens itself when the ring closes (and the faint fill behind
                  it reaches the end): a countdown you can actually see */}
              <span aria-hidden className="ign-auto absolute inset-0 origin-left bg-white/[0.12]" style={{ animationDuration: `${DOORS_AUTO_MS}ms` }} />
              <svg aria-hidden viewBox="0 0 20 20" className="relative mr-3 size-[18px] -rotate-90">
                <circle cx="10" cy="10" r="8" fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="2" />
                <circle
                  cx="10"
                  cy="10"
                  r="8"
                  fill="none"
                  stroke="#67e8f9"
                  strokeWidth="2"
                  strokeLinecap="round"
                  pathLength={100}
                  className="ign-ring"
                  style={{ animationDuration: `${DOORS_AUTO_MS}ms` }}
                />
              </svg>
              <span className="relative">Begin in silence</span>
            </button>
          </div>
          <p className="mt-6 font-mono text-label uppercase tracking-[0.3em] text-white/55">
            <span className="pointer-coarse:hidden">Enter for sound · Esc for silence</span>
            <span className="hidden pointer-coarse:inline">Sound can be changed any time</span>
          </p>
        </div>
      )}

      {/* title cards, written in letter by letter */}
      <p
        ref={cardRef}
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-[17vh] px-6 text-center font-sans text-[clamp(1.5rem,3.3vw,2.6rem)] font-light tracking-[-0.02em] text-white/95 drop-shadow-[0_2px_24px_rgba(0,0,0,0.95)]"
      />

      {/* the end card, in the lower third like a film's, clear of the star */}
      <div
        ref={creditRef}
        aria-hidden
        className="pointer-events-none absolute inset-0 flex flex-col items-center justify-end pb-[24vh] text-center opacity-0"
      >
        <p className="font-sans text-[clamp(2.6rem,7vw,5.5rem)] font-semibold tracking-[-0.04em] text-white drop-shadow-[0_2px_30px_rgba(0,0,0,0.85)]">
          Asad Shah
        </p>
        <p className="mt-3 font-sans text-label uppercase tracking-[0.5em] text-white/80">Full-stack developer</p>
      </div>

      {/* the film is skippable; without saying so, most people just wait */}
      {phase === "film" && (
        <p
          aria-hidden
          className="film-hint pointer-events-none absolute inset-x-0 bottom-6 text-center font-sans text-micro uppercase tracking-[0.3em] text-white/60"
        >
          <span className="pointer-coarse:hidden">Press any key to skip</span>
          <span className="hidden pointer-coarse:inline">Tap to skip</span>
        </p>
      )}
    </div>
  );
}
