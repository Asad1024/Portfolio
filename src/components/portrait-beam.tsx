"use client";

import { useEffect, useRef } from "react";
import { useReducedMotion } from "framer-motion";

/* ── the portrait, as a projector beam, drawn on a canvas ──────────────────
   A small projector throws the picture up into a cone of light, held inside
   it, with fine scan lines. It plays its "call connecting" moment as the
   frame comes into view, and again when it comes back after a while away (a
   quick look up and back shows the picture as it was, rather than making the
   visitor sit through the whole build a second time).
   Everything is drawn in a fixed 440×500 space and fitted into the frame. */

const W = 440;
const H = 500;
const CONNECT_S = 1.6;
/** how long out of view before the build plays again */
const REPLAY_AFTER_MS = 8000;

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const ss = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
type Ctx = CanvasRenderingContext2D;
function off(w = W, h = H): [HTMLCanvasElement, Ctx] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

/** what the beam is drawn from, made once from the cut-out photo */
type Kit = {
  tinted: HTMLCanvasElement;
  /** the silhouette, blurred once into a rim of light (a canvas blur every
      frame was the costliest thing on the page while this played) */
  glow: HTMLCanvasElement;
  beamMask: HTMLCanvasElement;
  bufA: [HTMLCanvasElement, Ctx];
};

function makeKit(img: HTMLImageElement): Kit {
  const S = 512;
  // the photo with a cool cast
  let [c, x] = off(S, S);
  x.drawImage(img, 0, 0, S, S);
  x.globalCompositeOperation = "source-atop";
  x.fillStyle = "rgba(70, 200, 255, 0.2)";
  x.fillRect(0, 0, S, S);
  const tinted = c;
  // the silhouette in cyan, for a rim of light
  [c, x] = off(S, S);
  x.drawImage(img, 0, 0, S, S);
  x.globalCompositeOperation = "source-in";
  x.fillStyle = "rgb(90, 220, 255)";
  x.fillRect(0, 0, S, S);
  const silhouette = c;
  // blurred once, with room round it for the blur to spread into
  const pad = 24;
  [c, x] = off(S + pad * 2, S + pad * 2);
  x.filter = "blur(8px)";
  x.drawImage(silhouette, pad, pad);
  const glow = c;
  // the inside of A's beam, softened, to hold the picture in
  [c, x] = off();
  x.filter = "blur(10px)";
  x.fillStyle = "#fff";
  beamPath(x, 14);
  x.fill();
  const beamMask = c;
  return { tinted, glow, beamMask, bufA: off() };
}

/* ── the projector beam ─────────────────────────────────────────────────── */
const A = { lensY: 446, topY: 58, r0: 20, r1: 186 };
const beamHW = (y: number) => A.r0 + (A.r1 - A.r0) * Math.pow(clamp((A.lensY - y) / (A.lensY - A.topY)), 0.85);
function beamPath(x: Ctx, inset = 0) {
  x.beginPath();
  for (let y = A.lensY; y >= A.topY; y -= 4) x.lineTo(220 - beamHW(y) + inset, y);
  for (let y = A.topY; y <= A.lensY; y += 4) x.lineTo(220 + beamHW(y) - inset, y);
  x.closePath();
}
/** how the figure turns toward the cursor: -1..1 across and down */
type Lean = { x: number; y: number };
function drawA(ctx: Ctx, k: Kit, t: number, p: number, lean: Lean) {
  const power = ss(0, 0.15, p);
  const beam = ss(0.12, 0.38, p);
  const rv = ss(0.32, 0.95, p);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const g = ctx.createLinearGradient(0, A.lensY, 0, A.topY);
  g.addColorStop(0, `rgba(90,220,255,${0.26 * beam})`);
  g.addColorStop(0.55, `rgba(90,220,255,${0.08 * beam})`);
  g.addColorStop(1, "rgba(90,220,255,0)");
  ctx.fillStyle = g;
  beamPath(ctx);
  ctx.fill();
  ctx.lineWidth = 1;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    for (let y = A.lensY; y >= A.topY; y -= 4) ctx.lineTo(220 + s * beamHW(y), y);
    const eg = ctx.createLinearGradient(0, A.lensY, 0, A.topY);
    eg.addColorStop(0, `rgba(140,235,255,${0.5 * beam})`);
    eg.addColorStop(1, "rgba(140,235,255,0)");
    ctx.strokeStyle = eg;
    ctx.stroke();
  }
  ctx.restore();

  const [buf, x] = k.bufA;
  x.globalCompositeOperation = "source-over";
  x.clearRect(0, 0, W, H);
  const S = 330;
  const px = 220 - S / 2;
  const py = 66 + Math.sin(t * 0.8) * 2;
  // the figure turns a few degrees toward the cursor: it slides a little
  // that way, narrows as a turned face would, and shears a touch, while the
  // projector and the beam hold still. That difference reads as depth.
  x.save();
  x.translate(220 + lean.x * 13, py + S / 2 + lean.y * 5);
  x.transform(1 - Math.abs(lean.x) * 0.06, lean.x * 0.035, lean.y * -0.02, 1 - Math.abs(lean.y) * 0.03, 0, 0);
  x.translate(-220, -(py + S / 2));
  // the glow canvas is 512 + 48 square, drawn at the photo's scale
  const gs = (S + 6) / 512;
  x.globalAlpha = 0.5;
  x.drawImage(k.glow, px - 3 - 24 * gs, py - 3 - 24 * gs, (512 + 48) * gs, (512 + 48) * gs);
  x.globalAlpha = 0.94;
  x.drawImage(k.tinted, px, py, S, S);
  x.globalAlpha = 1;
  x.restore();
  x.globalCompositeOperation = "destination-out";
  x.fillStyle = "rgba(0,0,0,0.26)";
  for (let y = 0; y < H; y += 3) x.fillRect(0, y, W, 1);
  x.globalCompositeOperation = "destination-in";
  x.drawImage(k.beamMask, 0, 0);
  const fg = x.createLinearGradient(0, py + S * 0.72, 0, py + S);
  fg.addColorStop(0, "#000");
  fg.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = fg;
  x.fillRect(0, 0, W, H);
  const edge = py + S - rv * (S + 10);
  x.globalCompositeOperation = "destination-out";
  x.fillStyle = "#000";
  x.fillRect(0, 0, W, edge);
  ctx.save();
  ctx.globalAlpha = beam * (0.96 + 0.04 * Math.sin(t * 23));
  ctx.drawImage(buf, 0, 0);
  ctx.restore();
  if (rv > 0 && rv < 1) scanEdge(ctx, 220, beamHW(edge) - 10, edge);
  drawPuck(ctx, 220, A.lensY + 8, 46, 11, power, t);
}
function scanEdge(ctx: Ctx, cx: number, hw: number, y: number) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const lg = ctx.createLinearGradient(cx - hw, 0, cx + hw, 0);
  lg.addColorStop(0, "rgba(160,240,255,0)");
  lg.addColorStop(0.5, "rgba(200,250,255,0.95)");
  lg.addColorStop(1, "rgba(160,240,255,0)");
  ctx.fillStyle = lg;
  ctx.fillRect(cx - hw, y - 1, hw * 2, 2);
  ctx.restore();
}
function drawPuck(ctx: Ctx, cx: number, cy: number, rx: number, ry: number, on: number, t: number) {
  ctx.save();
  const bh = 10;
  const bg = ctx.createLinearGradient(cx - rx, 0, cx + rx, 0);
  bg.addColorStop(0, "#0b111b");
  bg.addColorStop(0.5, "#1a2433");
  bg.addColorStop(1, "#0b111b");
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.ellipse(cx, cy + bh, rx * 1.06, ry * 1.06, 0, 0, Math.PI);
  ctx.lineTo(cx - rx, cy);
  ctx.ellipse(cx, cy, rx, ry, 0, Math.PI, 0, true);
  ctx.closePath();
  ctx.fill();
  for (let i = -3; i <= 3; i++) {
    const a = Math.PI / 2 + i * 0.32;
    ctx.fillStyle = `rgba(120,230,255,${0.25 + 0.65 * on})`;
    ctx.fillRect(cx + Math.cos(a) * rx * 1.03 - 1, cy + bh * 0.55 + Math.sin(a) * ry - 0.5, 2, 1.4);
  }
  const fg = ctx.createRadialGradient(cx, cy, 0, cx, cy, rx);
  fg.addColorStop(0, `rgba(230,252,255,${0.2 + 0.8 * on})`);
  fg.addColorStop(0.18, `rgba(80,210,255,${0.15 + 0.6 * on})`);
  fg.addColorStop(0.45, "#0c1520");
  fg.addColorStop(1, "#111a26");
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = `rgba(120,230,255,${0.2 + 0.6 * on})`;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx * 0.97, ry * 0.97, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([5, 4]);
  ctx.lineDashOffset = -t * 12;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx * 0.72, ry * 0.72, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalCompositeOperation = "lighter";
  const gg = ctx.createRadialGradient(cx, cy, 0, cx, cy, rx * 1.4);
  gg.addColorStop(0, `rgba(90,220,255,${0.35 * on})`);
  gg.addColorStop(1, "rgba(90,220,255,0)");
  ctx.fillStyle = gg;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx * 1.4, ry * 2.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** the beam, drawn into its frame and played as the frame comes into view */
export function PortraitBeam({ src }: { src: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const calm = useReducedMotion() ?? false;

  useEffect(() => {
    const el = wrap.current;
    const cv = canvas.current;
    if (!el || !cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    let kit: Kit | null = null;
    let raf = 0;
    let seen = false;
    let since = 0;
    /** when it last left the view; -Infinity until it has been seen */
    let left = -Infinity;
    let shown = false;
    /** the turn toward the cursor, eased, and where it is heading */
    const lean: Lean = { x: 0, y: 0 };
    const aim: Lean = { x: 0, y: 0 };
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || calm) return;
      const r = el.getBoundingClientRect();
      // reaching a little beyond the frame, so it turns as the cursor comes near
      aim.x = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (r.width * 0.9)));
      aim.y = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / (r.height * 0.9)));
    };
    const onOut = () => {
      aim.x = 0;
      aim.y = 0;
    };
    window.addEventListener("pointermove", onPointer, { passive: true });
    document.documentElement.addEventListener("pointerleave", onOut);
    let alive = true;
    const t0 = performance.now();

    const img = new Image();
    img.decoding = "async";
    img.src = src;
    void img.decode().then(() => {
      if (!alive) return;
      kit = makeKit(img);
      draw();
    }, () => {});

    const fit = () => {
      const r = el.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.max(1, Math.round(r.width * dpr));
      cv.height = Math.max(1, Math.round(r.height * dpr));
      const s = Math.min(r.width / W, r.height / H);
      ctx.setTransform(s * dpr, 0, 0, s * dpr, ((r.width - W * s) / 2) * dpr, ((r.height - H * s) / 2) * dpr);
    };

    const draw = () => {
      raf = 0;
      if (!kit) return;
      const now = performance.now();
      const t = calm ? 0 : (now - t0) / 1000;
      const p = calm ? 1 : seen ? clamp((now - since) / 1000 / CONNECT_S) : 0;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.restore();
      lean.x += (aim.x - lean.x) * 0.08;
      lean.y += (aim.y - lean.y) * 0.08;
      drawA(ctx, kit, t, p, lean);
      if (seen && !calm) raf = requestAnimationFrame(draw);
    };

    const io = new IntersectionObserver(
      ([e]) => {
        const now = e.intersectionRatio >= 0.3;
        const at = performance.now();
        if (now && !seen) {
          // back within a few seconds: the picture is already there
          since = shown && at - left < REPLAY_AFTER_MS ? at - CONNECT_S * 1000 : at;
          shown = true;
        }
        if (!now && seen) left = at;
        seen = now;
        if (!raf) draw();
      },
      { threshold: [0, 0.3] },
    );
    io.observe(el);
    const ro = new ResizeObserver(() => {
      fit();
      if (!raf) draw();
    });
    ro.observe(el);
    fit();

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onPointer);
      document.documentElement.removeEventListener("pointerleave", onOut);
      io.disconnect();
      ro.disconnect();
    };
  }, [src, calm]);

  return (
    <div ref={wrap} className="absolute inset-0">
      <canvas ref={canvas} aria-hidden className="absolute inset-0 size-full" />
    </div>
  );
}
