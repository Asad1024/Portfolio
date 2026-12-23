"use client";

import { useEffect, useRef, useState } from "react";
import { onTick } from "@/lib/ticker";
import { flight } from "@/lib/flight";
import { capabilities, experience, projects } from "@/lib/data";

/* ── the black hole eats the page ────────────────────────────────────────────
   As the camera falls into the hole at Contact, the journey that came before
   is pulled in after it: the name, the section titles, the projects, the
   cities of the flight log come in from the edges of the frame, wind round
   the hole on a tightening spiral, are stretched thin along their path
   (spaghettified, the way anything falling into one would be), redden, and
   are gone at the centre. Then the light closes over and the page comes out
   on the other side (contact-flight).

   The fragments are the site's own words (lib/data). Each is a span
   moved by a transform from the frame loop, so the fall costs the compositor
   and never relays or repaints the page. Skipped for reduced motion. */

type Bit = { text: string; big: boolean; at: number; a0: number; spin: number; r0: number };

/** a small, steady random, so the same page always falls the same way */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** what there is to swallow: the journey's own words, in the order it came:
 *  the name, the work, the stack, the places of the flight log */
function gather(max: number): Bit[] {
  const seen = new Set<string>();
  const words: { text: string; big: boolean }[] = [];
  const add = (text: string, big: boolean) => {
    text = text.replace(/\s+/g, " ").trim();
    if (!text || text.length > 30 || seen.has(text)) return;
    seen.add(text);
    words.push({ text, big });
  };
  add("Asad Shah", true);
  const big = projects.map((p) => p.title);
  const small = [
    ...capabilities.flatMap((c) => [c.label, ...c.techs.slice(0, 2)]),
    ...experience.flatMap((e) => [e.company, e.location.split("·").pop() ?? ""]),
  ];
  // the work and the stack woven together, so big and small alternate
  for (let i = 0; i < Math.max(big.length, small.length); i++) {
    if (big[i]) add(big[i], true);
    if (small[i * 2]) add(small[i * 2], false);
    if (small[i * 2 + 1]) add(small[i * 2 + 1], false);
  }
  const r = rng(7);
  const list = words.slice(0, max);
  return list.map((w, i) => ({
    ...w,
    // earlier parts of the journey go in first; a little jitter so they
    // don't arrive in a queue
    at: 0.03 + (i / Math.max(1, list.length - 1)) * 0.52 + (r() - 0.5) * 0.06,
    a0: r() * Math.PI * 2,
    spin: 2.2 + r() * 1.6,
    r0: 0.95 + r() * 0.35,
  }));
}

/** how long, in the fall's own 0–1, each fragment takes to go in */
const FALL = 0.32;

export function Swallowed() {
  const [bits, setBits] = useState<Bit[]>([]);
  const refs = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = requestAnimationFrame(() => setBits(gather(window.innerWidth < 768 ? 14 : 26)));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    if (!bits.length) return;
    let shown = NaN;
    let hidden = false;
    const tick = () => {
      const k = flight.chapter === "horizon" ? flight.hole : 0;
      if (k === shown) return;
      shown = k;
      const off = k <= 0.02 || k >= 0.92;
      if (off && hidden) return;
      hidden = off;
      const w = window.innerWidth;
      // round the hole, like the disk: in from the sides, kept off the
      // headline above and the links below
      const reach = Math.min(w * 0.52, 760);
      for (let i = 0; i < bits.length; i++) {
        const el = refs.current[i];
        if (!el) continue;
        const b = bits[i];
        const p = Math.min(1, Math.max(0, (k - b.at) / FALL));
        if (off || p <= 0 || p >= 1) {
          el.style.opacity = "0";
          continue;
        }
        // a tightening spiral: slow far out, whipping round near the centre
        const r = reach * b.r0 * Math.pow(1 - p, 1.35);
        const a = b.a0 + b.spin * Math.pow(p, 1.6);
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r * 0.3;
        // readable as it comes in; stretched along its path and squeezed
        // across it only in the last of the fall
        const along = 1 + 1.4 * p * p * p;
        const across = Math.max(0.15, 1 - 0.9 * p * p);
        const shrink = 1 - 0.6 * p;
        const tangent = Math.atan2(Math.cos(a) * 0.3, -Math.sin(a));
        el.style.opacity = String(Math.min(1, p / 0.1) * (1 - Math.max(0, (p - 0.75) / 0.25)) * 0.9);
        el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%) rotate(${tangent.toFixed(3)}rad) scale(${(along * shrink).toFixed(3)}, ${(across * shrink).toFixed(3)})`;
        // redshifted as it nears the horizon
        el.style.filter = p > 0.45 ? "hue-rotate(150deg) saturate(2)" : "";
      }
    };
    return onTick(tick);
  }, [bits]);

  if (!bits.length) return null;
  return (
    <div aria-hidden className="swallowed pointer-events-none absolute left-1/2 top-[49%] size-0">
      {bits.map((b, i) => (
        <span
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          className={`absolute left-0 top-0 whitespace-nowrap font-sans font-semibold tracking-tight opacity-0 will-change-transform ${
            b.big ? "text-2xl text-white sm:text-4xl" : "text-sm text-accent sm:text-lg"
          }`}
          style={{ textShadow: "0 0 18px color-mix(in oklab, var(--accent) 70%, transparent)" }}
        >
          {b.text}
        </span>
      ))}
    </div>
  );
}
