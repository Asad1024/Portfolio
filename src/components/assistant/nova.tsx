"use client";

import { useEffect, useRef } from "react";
import type { MotionValue } from "framer-motion";
import { onTick } from "@/lib/ticker";

export type Mood = "idle" | "thinking" | "speaking";

/* ── Nova ────────────────────────────────────────────────────────────────────
   The assistant, as a small living star: a glowing core inside a shell of
   particles that turns slowly in 3D, with two streams of brighter particles
   orbiting it on tilted paths, like electrons.

     idle      a slow turn and a calm breath
     thinking  the shell draws in and spins, the streams race
     speaking  the shell swells and settles to the rhythm of a voice

   It leans toward the pointer (px/py, -1…1), so it seems to notice you, but
   it never leaves its place. Drawn on one small canvas from the site's shared
   frame loop, only while it is on screen; a single still frame for reduced
   motion. The small copy drops the streams. */

type Dot = { x: number; y: number; z: number; hue: number; rgb: string };

const GOLDEN = Math.PI * (3 - Math.sqrt(5));

function shell(n: number): Dot[] {
  return Array.from({ length: n }, (_, i) => {
    const y = 1 - ((i + 0.5) / n) * 2;
    const r = Math.sqrt(1 - y * y);
    const a = i * GOLDEN;
    const hue = (y + 1) / 2;
    // cyan at the top of the shell to violet at the bottom, worked out once:
    // a colour written as text each frame is parsed again each frame
    const red = Math.round(34 + (139 - 34) * (1 - hue));
    const green = Math.round(211 + (92 - 211) * (1 - hue));
    const blue = Math.round(238 + (246 - 238) * (1 - hue));
    return { x: Math.cos(a) * r, y, z: Math.sin(a) * r, hue, rgb: `rgb(${red},${green},${blue})` };
  });
}

export function Nova({
  mood,
  small = false,
  px,
  py,
}: {
  mood: Mood;
  small?: boolean;
  px?: MotionValue<number>;
  py?: MotionValue<number>;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const moodRef = useRef(mood);
  useEffect(() => {
    moodRef.current = mood;
  }, [mood]);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dots = shell(small ? 80 : 220);
    const streams = small ? 0 : 2;
    const PER = 26;

    let size = 0;
    const fit = () => {
      const r = el.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      size = Math.max(1, Math.round(Math.min(r.width, r.height) * dpr));
      el.width = size;
      el.height = size;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);

    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(el);

    // eased state, so a change of mood flows rather than snaps
    const s = { spin: 0.35, pull: 1, energy: 0, tx: 0, ty: 0, angle: 0, orbit: 0 };
    let last = performance.now();

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const m = moodRef.current;
      const k = 1 - Math.exp(-dt * 4);
      s.spin += ((m === "thinking" ? 2.4 : m === "speaking" ? 0.9 : 0.35) - s.spin) * k;
      s.pull += ((m === "thinking" ? 0.78 : 1) - s.pull) * k;
      s.energy += ((m === "idle" ? 0 : 1) - s.energy) * k;
      s.tx += ((px?.get() ?? 0) - s.tx) * k;
      s.ty += ((py?.get() ?? 0) - s.ty) * k;
      s.angle += s.spin * dt;
      s.orbit += (1.1 + s.spin * 1.6) * dt;
      const t = now / 1000;

      const W = size;
      const c = W / 2;
      ctx.clearRect(0, 0, W, W);

      // the voice: a quick, uneven swell while speaking, a slow breath otherwise
      const voice = m === "speaking" ? 0.06 * (Math.sin(t * 9) * 0.6 + Math.sin(t * 13.7) * 0.4) : 0;
      const breath = 1 + Math.sin(t * 1.6) * 0.025 + voice * s.energy;
      const R = W * 0.29 * s.pull * breath;

      // the core, glowing through
      const core = ctx.createRadialGradient(c + s.tx * W * 0.04, c + s.ty * W * 0.04, 0, c, c, W * 0.5);
      core.addColorStop(0, `rgba(235, 253, 255, ${0.95})`);
      core.addColorStop(0.12, `rgba(125, 233, 255, ${0.75 + s.energy * 0.2})`);
      core.addColorStop(0.32, `rgba(34, 211, 238, ${0.22 + s.energy * 0.12})`);
      core.addColorStop(0.62, "rgba(99, 102, 241, 0.06)");
      core.addColorStop(1, "rgba(99, 102, 241, 0)");
      ctx.fillStyle = core;
      ctx.fillRect(0, 0, W, W);

      // rotation: turning about a tilted axis, leaning toward the pointer
      const ay = s.angle + s.tx * 0.6;
      const ax = 0.42 + s.ty * 0.5;
      const cy = Math.cos(ay);
      const sy = Math.sin(ay);
      const cx = Math.cos(ax);
      const sx = Math.sin(ax);
      const project = (x: number, y: number, z: number, r: number) => {
        const x1 = x * cy + z * sy;
        const z1 = -x * sy + z * cy;
        const y1 = y * cx - z1 * sx;
        const z2 = y * sx + z1 * cx;
        const p = 3.4 / (3.4 - z2);
        return { x: c + x1 * r * p, y: c + y1 * r * p, z: z2, p };
      };

      ctx.globalCompositeOperation = "lighter";
      const dotR = W * (small ? 0.02 : 0.0125);
      for (const d of dots) {
        const q = project(d.x, d.y, d.z, R);
        const front = (q.z + 1) / 2;
        ctx.globalAlpha = 0.18 + front * 0.82;
        ctx.fillStyle = d.rgb;
        ctx.beginPath();
        ctx.arc(q.x, q.y, dotR * (0.55 + front * 0.75) * q.p, 0, Math.PI * 2);
        ctx.fill();
      }

      // the streams: bright particles racing round tilted orbits, each with a tail
      for (let st = 0; st < streams; st++) {
        const tilt = st === 0 ? 1.1 : -0.7;
        const ct = Math.cos(tilt);
        const sn = Math.sin(tilt);
        const rr = 1.3 + st * 0.1;
        for (let i = 0; i < PER; i++) {
          const a = s.orbit * (st === 0 ? 1 : -1.25) - i * 0.07 + st * 2;
          const ox = Math.cos(a) * rr;
          const oz = Math.sin(a) * rr;
          const q = project(ox, oz * sn, oz * ct, R);
          const fade = 1 - i / PER;
          const front = (q.z + 1.3) / 2.6;
          ctx.globalAlpha = fade * (0.25 + front * 0.75);
          ctx.fillStyle = "rgb(214, 250, 255)";
          ctx.beginPath();
          ctx.arc(q.x, q.y, W * 0.014 * fade * q.p + 0.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    };

    draw(performance.now());
    if (reduced) return () => (ro.disconnect(), io.disconnect());
    // the small orb at rest turns slowly enough that every other frame is
    // as smooth to the eye, at half the work; any other mood, every frame
    let frame = 0;
    const off = onTick(() => {
      if (!visible || size <= 1) return;
      if (small && moodRef.current === "idle" && frame++ % 2) return;
      draw(performance.now());
    });
    return () => {
      off();
      ro.disconnect();
      io.disconnect();
    };
  }, [small, px, py]);

  return <canvas ref={canvas} className="nova block size-full" data-mood={mood} aria-hidden />;
}
