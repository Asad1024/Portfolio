"use client";

import { onTick } from "@/lib/ticker";
import { useEffect, useRef } from "react";
import { projects } from "@/lib/data";

/* ── ask the system ─────────────────────────────────────────────────────────
   What the assistant draws on, shown while it answers. Everything it knows is
   a globe of points, with one bright node per project; a question lights up
   in the middle, beams sweep the globe while the reply is coming, and when
   it lands they lock onto the projects the answer was grounded in, which
   glow and name themselves. Retrieval, made visible.

   Plain 2D canvas with its own little projection: the assistant must not
   pull three.js into every page just to draw this. */

const DOTS = 560;
const NODE_COLORS = ["#22d3ee", "#818cf8", "#f59e0b", "#34d399", "#fb7185", "#a3e635"];

type Props = {
  busy: boolean;
  /** the projects the latest reply cites, by slug */
  cited: string[];
};

export function SystemGlobe({ busy, cited }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const state = useRef({ busy, cited });
  useEffect(() => {
    state.current = { busy, cited };
  }, [busy, cited]);

  useEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    // points spread evenly over a sphere (a Fibonacci lattice)
    const pts: [number, number, number][] = [];
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < DOTS; i++) {
      const y = 1 - (i / (DOTS - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      pts.push([Math.cos(i * golden) * r, y, Math.sin(i * golden) * r]);
    }
    // one node per project, on its own spot of the globe
    const nodes = projects.map((p, i) => ({
      slug: p.slug,
      title: p.title,
      color: NODE_COLORS[i % NODE_COLORS.length],
      at: pts[Math.floor(((i + 0.5) / projects.length) * DOTS)],
    }));
    let lock = 0;
    const draw = (now: number) => {
      const w = c.clientWidth;
      const h = c.clientHeight;
      if (c.width !== Math.round(w * dpr)) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const { busy: thinking, cited: hits } = state.current;
      const t = reduced ? 0 : now / 1000;
      const spin = t * (thinking ? 0.9 : 0.25);
      const R = Math.min(h * 0.42, w * 0.2);
      const cx = w - R - 16;
      const cy = h / 2;
      lock += ((hits.length && !thinking ? 1 : 0) - lock) * 0.08;

      const project = ([x, y, z]: [number, number, number]) => {
        const cs = Math.cos(spin);
        const sn = Math.sin(spin);
        const rx = x * cs + z * sn;
        const rz = -x * sn + z * cs;
        // a slight tilt, so the poles show
        const ty = y * 0.94 - rz * 0.34;
        const tz = y * 0.34 + rz * 0.94;
        return { x: cx + rx * R, y: cy + ty * R, z: tz };
      };

      for (const p of pts) {
        const q = project(p);
        const a = 0.12 + (q.z + 1) * 0.22;
        ctx.fillStyle = `rgba(160, 230, 255, ${a})`;
        ctx.fillRect(q.x, q.y, 1.2, 1.2);
      }

      // the question, in the middle
      const pulse = thinking ? 0.5 + 0.5 * Math.sin(t * 6) : 1;
      ctx.beginPath();
      ctx.arc(cx, cy, 2.5 + pulse * 1.5, 0, Math.PI * 2);
      ctx.fillStyle = "#e8fbff";
      ctx.shadowColor = "#22d3ee";
      ctx.shadowBlur = 12;
      ctx.fill();
      ctx.shadowBlur = 0;

      nodes.forEach((n, i) => {
        const q = project(n.at);
        const hit = hits.includes(n.slug);
        // while thinking, beams sweep from node to node
        const sweep = thinking ? Math.max(0, Math.sin(t * 3 - i * 0.9)) : 0;
        const beam = Math.max(sweep * 0.5, hit ? lock : 0);
        if (beam > 0.02) {
          ctx.strokeStyle = n.color;
          ctx.globalAlpha = beam * (q.z > -0.2 ? 0.9 : 0.35);
          ctx.lineWidth = hit ? 1.4 : 0.8;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(q.x, q.y);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        const size = hit ? 2.6 + lock * 1.5 : 1.8;
        ctx.beginPath();
        ctx.arc(q.x, q.y, size, 0, Math.PI * 2);
        ctx.fillStyle = n.color;
        ctx.globalAlpha = 0.45 + (q.z + 1) * 0.27 + (hit ? lock * 0.4 : 0);
        ctx.fill();
        ctx.globalAlpha = 1;
      });

      // the cited projects, named on the left
      if (lock > 0.05) {
        ctx.font = "600 11px var(--font-geist), ui-sans-serif, system-ui, sans-serif";
        ctx.textBaseline = "middle";
        hits.slice(0, 3).forEach((slug, k) => {
          const n = nodes.find((x) => x.slug === slug);
          if (!n) return;
          ctx.globalAlpha = lock;
          ctx.fillStyle = n.color;
          ctx.fillRect(16, 30 + k * 18, 6, 6);
          ctx.fillStyle = "rgba(232, 236, 245, 0.9)";
          ctx.fillText(n.title, 28, 33 + k * 18);
          ctx.globalAlpha = 1;
        });
      }
    };
    return onTick(draw);
  }, []);

  const caption = busy
    ? `Searching ${projects.length} worlds…`
    : cited.length
      ? "Grounded in"
      : "From Asad's profile";

  return (
    <div className="relative h-[92px] shrink-0 overflow-hidden border-b border-line-soft bg-[radial-gradient(60%_120%_at_85%_50%,rgba(34,211,238,0.08),transparent_70%)]">
      <canvas ref={canvas} aria-hidden className="absolute inset-0 size-full" />
      <p
        aria-live="polite"
        className={`absolute left-4 eyebrow text-muted ${
          cited.length && !busy ? "top-2" : "top-1/2 -translate-y-1/2"
        }`}
      >
        {caption}
      </p>
    </div>
  );
}
