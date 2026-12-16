"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { onTick } from "@/lib/ticker";
import { boxOf, type SectionId } from "@/lib/layout";
import { readStore } from "@/lib/storage";
import { useMounted } from "./space/use-flight-mode";

/* ── the altitude ruler ─────────────────────────────────────────────────────
   A column of fine ticks down the left edge of the screen: the page as an
   instrument. The tick level with where you are stands out longest, its
   neighbours falling away in a wave, and the wave rises taller and spreads
   wider the faster you scroll, then settles. Each section has a mark on it,
   numbered, and the marks open into labels you can click when the cursor
   comes near the edge. Left alone it dims to a whisper.

   Written to the DOM from the page's one frame loop (see lib/ticker): it
   changes every frame, and React has nothing to add to that. Wide screens
   only: on a phone the edge is the page. */

const N = 64;
/** the room above (the header) and below (the HUD's readout) the column */
const TOP = 104;
const BOTTOM = 150;
/** a tick at rest, and at the crest of the wave, in pixels */
const REST = 4;
const CREST = 15;

const MARKS: { id: SectionId; n: string; name: string }[] = [
  { id: "work", n: "01", name: "Work" },
  { id: "capabilities", n: "02", name: "Capabilities" },
  { id: "experience", n: "03", name: "Experience" },
  { id: "about", n: "04", name: "About" },
  { id: "contact", n: "05", name: "Contact" },
];

const bell = (x: number, w: number) => Math.exp(-(x * x) / (w * w));

export function AltitudeRuler() {
  const layer = useMounted() ? document.body : null;
  const root = useRef<HTMLDivElement>(null);
  const ticks = useRef<HTMLSpanElement[]>([]);
  const marks = useRef<HTMLButtonElement[]>([]);
  const alt = useRef<HTMLSpanElement>(null);
  const readout = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let booted = false;
    let span = 1;
    let lastY = window.scrollY;
    let lastT = performance.now();
    let speed = 0;
    let movedAt = -1e9;
    let near = 0;
    let live = 0;
    let pointer = { x: -1, y: -1 };
    const fractions = MARKS.map(() => 0);

    const measure = () => {
      span = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      MARKS.forEach((m, i) => {
        const b = boxOf(m.id);
        // (boxOf is relative to the screen; the ruler wants the document)
        fractions[i] = b ? Math.min(1, Math.max(0, (b.top + window.scrollY) / span)) : 0;
      });
    };
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      pointer = { x: e.clientX, y: e.clientY };
    };
    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("resize", measure);
    // measured when the page changes size, not on a clock: asking for the
    // page's height makes the browser lay it out there and then
    const grown = new ResizeObserver(measure);
    grown.observe(document.body);
    // shown on wide screens only (see the class below): nothing to draw else
    const wide = window.matchMedia("(min-width: 1024px)");
    // what the ticks last showed, so a frame where none of it moved skips them
    const shown = { p: -1, lift: -1, near: -1, cursor: -1, h: -1 };

    const stop = onTick((now) => {
      const el = root.current;
      if (!el) return;
      if (!wide.matches) return;
      if (frame++ % 30 === 0) {
        // the sections can shift without the page changing size (a pinned
        // chapter settling): their marks are placed again now and then
        if (frame % 120 === 1) measure();
        try {
          booted = readStore("session", "booted") === "1";
        } catch {
          booted = true;
        }
      }
      const h = window.innerHeight - TOP - BOTTOM;
      if (!booted || h < 200) {
        el.style.opacity = "0";
        return;
      }

      // how fast, eased: a flick lifts the wave, and it sinks back after
      const y = window.scrollY;
      const dt = Math.max(1, now - lastT);
      const v = Math.abs(y - lastY) / dt;
      lastY = y;
      lastT = now;
      if (v > 0.02) movedAt = now;
      speed += (Math.min(v, 6) - speed) * (v > speed ? 0.25 : 0.05);

      // the cursor near the edge wakes it and opens the labels
      const want = pointer.x >= 0 && pointer.x < 110 && pointer.y > TOP - 30 && pointer.y < TOP + h + 30 ? 1 : 0;
      near += (want - near) * 0.15;

      const p = Math.min(1, Math.max(0, y / span));
      const lift = calm ? 0 : Math.min(1, speed / 3);
      const width = 0.045 + lift * 0.06;
      const crest = CREST + lift * 10;
      const cursorAt = (pointer.y - TOP) / h;
      const still =
        Math.abs(p - shown.p) < 0.0002 &&
        Math.abs(lift - shown.lift) < 0.002 &&
        Math.abs(near - shown.near) < 0.002 &&
        (near < 0.002 || Math.abs(cursorAt - shown.cursor) < 0.001) &&
        h === shown.h;
      if (!still) {
        shown.p = p;
        shown.lift = lift;
        shown.near = near;
        shown.cursor = cursorAt;
        shown.h = h;
      }
      for (let i = 0; i < N && !still; i++) {
        const t = ticks.current[i];
        if (!t) continue;
        const at = i / (N - 1);
        let len = REST + (crest - REST) * bell(at - p, width);
        // the cursor draws the ticks under it out a little
        len = Math.max(len, REST + 7 * near * bell(at - cursorAt, 0.05));
        t.style.transform = `scaleX(${(len / (CREST + 10)).toFixed(3)})`;
        t.style.opacity = (0.28 + 0.62 * bell(at - p, width * 1.4) + 0.25 * near).toFixed(3);
      }
      // the marks: each section where it falls; the one you are in lit
      let inside = -1;
      fractions.forEach((f, i) => {
        if (p >= f - 0.002) inside = i;
      });
      MARKS.forEach((_, i) => {
        const m = marks.current[i];
        if (!m || still) return;
        m.style.top = `${TOP + fractions[i] * h}px`;
        m.toggleAttribute("data-on", i === inside);
      });
      if (!still) {
        if (readout.current) readout.current.style.top = `${TOP + p * h}px`;
        if (alt.current) alt.current.textContent = String(Math.round((1 - p) * 100)).padStart(3, "0");
        el.style.setProperty("--open", near.toFixed(3));
      }
      // the altitude shows while you move, and while the cursor is near
      live += ((now - movedAt < 900 ? 1 : 0) - live) * 0.1;
      const liveText = Math.max(live, near).toFixed(3);
      if (el.style.getPropertyValue("--live") !== liveText) el.style.setProperty("--live", liveText);
      const events = near > 0.5 ? "auto" : "none";
      if (el.style.pointerEvents !== events) el.style.pointerEvents = events;

      // still for a while: down to a whisper, unless the cursor is near
      const idle = now - movedAt > 1400;
      const target = Math.max(idle ? 0.4 : 1, near);
      const cur = parseFloat(el.style.opacity || "0");
      const next = (cur + (target - cur) * 0.08).toFixed(3);
      if (el.style.opacity !== next) el.style.opacity = next;
    });

    return () => {
      stop();
      grown.disconnect();
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("resize", measure);
    };
  }, []);

  if (!layer) return null;
  return createPortal(
    <div
      ref={root}
      // the header's own navigation is the accessible way round the page;
      // this is an instrument, and its marks a shortcut for the mouse
      aria-hidden
      className="alt-ruler pointer-events-none fixed inset-y-0 left-0 z-40 hidden w-28 opacity-0 lg:block"
      style={{ ["--open" as string]: 0, ["--live" as string]: 0 }}
    >
      <div aria-hidden className="absolute left-2" style={{ top: TOP, bottom: BOTTOM }}>
        {Array.from({ length: N }, (_, i) => (
          <span
            key={i}
            ref={(el) => {
              if (el) ticks.current[i] = el;
            }}
            className="absolute left-0 block h-px w-[25px] origin-left bg-fg"
            style={{ top: `${(i / (N - 1)) * 100}%`, transform: `scaleX(${REST / 25})`, opacity: 0.3 }}
          />
        ))}
      </div>
      {/* where you are: a bright tick and the altitude, falling as you go down */}
      <div ref={readout} aria-hidden className="absolute left-2 -translate-y-1/2" style={{ top: TOP }}>
        <span className="alt-now block h-px w-[30px] bg-accent" />
        <span className="alt-label absolute left-9 top-1/2 -translate-y-1/2 whitespace-nowrap font-mono text-micro tracking-[0.16em] text-accent/90">
          ALT <span ref={alt}>100</span>
        </span>
      </div>
      <nav>
        {MARKS.map((m, i) => (
          <button
            key={m.id}
            ref={(el) => {
              if (el) marks.current[i] = el;
            }}
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent("scroll-to", { detail: `#${m.id}` }))}
            className="alt-mark absolute left-0 flex -translate-y-1/2 items-center gap-2 py-1 pl-2 pr-2"
            aria-label={`Go to ${m.name}`}
            tabIndex={-1}
          >
            <span className="alt-tick block h-px w-[10px] bg-fg/70" />
            <span className="alt-name whitespace-nowrap font-mono text-micro uppercase tracking-[0.16em]">
              {m.n} <span className="alt-word">{m.name}</span>
            </span>
          </button>
        ))}
      </nav>
    </div>,
    layer,
  );
}
