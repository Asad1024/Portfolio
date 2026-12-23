"use client";

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { readStore, writeStore } from "@/lib/storage";
import { GUEST_MAX, cleanName, getGuest, replayFilm, setGuest, subscribeGuest } from "@/lib/guest";
import { getServerVisits, getVisits, reach, SECTION_NAMES, SECTIONS, subscribe, type SectionKey, type Visit } from "@/lib/visits";

/* ── your constellation ──────────────────────────────────────────────────────
   Each of the visitor's past visits is a star in the open sky of the hero,
   joined to the next in the order they came, so whoever returns finds a
   figure of their own up there, drawn in as the page opens. A visit that went
   deeper shines brighter, and takes the colour of the furthest part of the
   journey it reached. This visit's star is there too, faint and still
   forming, growing as the visitor goes on. Hover a star for what it was.

   It all lives in this browser (lib/visits): nothing about a visit leaves it.
   A few SVG circles and lines, animated in CSS: nothing to draw per frame. */

const COLOR: Record<SectionKey, string> = {
  hero: "#94a3b8",
  work: "#67e8f9",
  capabilities: "#a78bfa",
  experience: "#fbbf24",
  about: "#e2e8f0",
  contact: "#ffffff",
  "other-side": "#ffffff",
};

/** a small, steady random from a seed: the same visit always sits in the same place */
function rng(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Where each star sits, in a 100 × 30 field: seeded by when its visit was,
 *  and kept clear of the stars placed before it. */
function place(visits: Visit[]) {
  const out: { x: number; y: number }[] = [];
  for (const v of visits) {
    const r = rng(Math.floor(v.t / 7) ^ 0x5bd1e995);
    let best = { x: 50, y: 20 };
    let bestGap = -1;
    for (let i = 0; i < 16; i++) {
      const c = { x: 6 + r() * 88, y: 4 + r() * 22 };
      const gap = out.reduce((m, p) => Math.min(m, Math.hypot(p.x - c.x, (p.y - c.y) * 1.4)), Infinity);
      if (gap > 14) {
        best = c;
        break;
      }
      if (gap > bestGap) {
        bestGap = gap;
        best = c;
      }
    }
    out.push(best);
  }
  return out;
}

const day = (t: number) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/** Follows how far this visit goes, for its star. */
function useTrackVisit() {
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const measure = () => {
      raf = 0;
      const now = performance.now();
      if (now - last < 400) return;
      last = now;
      const vh = window.innerHeight;
      const total = document.documentElement.scrollHeight - vh;
      let furthest: SectionKey = "hero";
      for (const id of SECTIONS) {
        if (id === "hero") continue;
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top < vh * 0.5) furthest = id;
      }
      reach(total > 0 ? window.scrollY / total : 0, furthest);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);
}

const useGuest = () => useSyncExternalStore(subscribeGuest, getGuest, () => "");

/** "Write your name in this sky": the name goes into the opening film, which
 *  plays again with it (lib/guest). Kept in this browser only. */
function NameYourSky({ guest }: { guest: string }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(guest);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setValue(guest);
          setOpen(true);
        }}
        className="visitor-name-btn pointer-events-auto font-sans text-xs text-accent underline decoration-accent/40 underline-offset-4 transition-colors hover:text-fg"
      >
        {guest ? `Not ${guest}? Change the name` : "Write your name in the sky →"}
      </button>
    );
  }
  const name = cleanName(value);
  return (
    <form
      className="pointer-events-auto flex w-full items-center gap-1.5 rounded-full border border-accent/30 bg-bg/85 p-1 pl-3 backdrop-blur"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name) return;
        setGuest(name);
        replayFilm();
      }}
      onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
    >
      <label htmlFor={id} className="sr-only">
        Your name
      </label>
      <input
        ref={input}
        id={id}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        maxLength={GUEST_MAX}
        autoComplete="given-name"
        placeholder="Your name"
        className="min-w-0 flex-1 bg-transparent font-sans text-sm text-fg outline-none placeholder:text-muted/70"
      />
      <button
        type="submit"
        disabled={!name}
        className="shrink-0 rounded-full bg-fg px-3 py-1 font-sans text-xs font-medium text-bg transition-opacity disabled:opacity-40"
      >
        Write it
      </button>
      {guest && (
        <button
          type="button"
          onClick={() => {
            setGuest(null);
            setOpen(false);
          }}
          className="shrink-0 px-1.5 font-sans text-xs text-muted hover:text-fg"
          aria-label="Forget my name"
        >
          ✕
        </button>
      )}
    </form>
  );
}

export function VisitorSky({ shown }: { shown: boolean }) {
  useTrackVisit();
  const guest = useGuest();
  const { past, now } = useSyncExternalStore(subscribe, getVisits, getServerVisits);
  const all = useMemo(() => (now ? [...past, now] : past), [past, now]);
  const spots = useMemo(() => place(all), [all]);
  // the figure draws itself in once, a beat after the hero has come up
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    if (!shown) return;
    const id = setTimeout(() => setDrawn(true), 600);
    return () => clearTimeout(id);
  }, [shown]);

  if (!all.length) return null;
  const returning = past.length > 0;
  const label = returning
    ? `Your constellation: ${past.length} earlier ${past.length === 1 ? "visit" : "visits"} and this one`
    : "This visit's star, still forming";

  return (
    <div
      className={`visitor-sky pointer-events-none absolute z-[11] transition-opacity duration-1000 ${shown ? "opacity-100" : "opacity-0"}`}
      data-drawn={drawn ? "1" : "0"}
    >
      <svg viewBox="0 0 100 30" className="block w-full overflow-visible" role="img" aria-label={label}>
        {/* the figure, earlier visits joined in order, then on to this one */}
        {spots.slice(1).map((p, i) => {
          const a = spots[i];
          const toNow = i + 1 === all.length - 1 && !!now;
          return (
            <line
              key={i}
              x1={a.x}
              y1={a.y}
              x2={p.x}
              y2={p.y}
              className={`visitor-line${toNow ? " is-now" : ""}`}
              // drawn in from one star to the next: the dash is the line's
              // whole length (pathLength 1), slid into place
              pathLength={1}
              style={{ transitionDelay: `${300 + i * 260}ms` }}
            />
          );
        })}
        {all.map((v, i) => {
          const p = spots[i];
          const isNow = v === now;
          const depth = Math.max(0.08, v.d);
          const r = 0.35 + depth * 0.75;
          const c = COLOR[v.s];
          const what = isNow
            ? `This visit: still forming. So far you've reached ${SECTION_NAMES[v.s]}.`
            : `${day(v.t)}: you reached ${SECTION_NAMES[v.s]}.`;
          return (
            <g key={v.t} className={`visitor-star${isNow ? " is-now" : ""}`} style={{ transitionDelay: `${i * 260}ms`, ["--c" as string]: c }}>
              <title>{what}</title>
              {/* a halo, the star, and a wider ring to catch the pointer */}
              <circle cx={p.x} cy={p.y} r={r * 3.2} className="visitor-halo" />
              <circle cx={p.x} cy={p.y} r={r} className="visitor-core" style={{ animationDelay: `${(i * 0.7) % 3}s` }} />
              <circle cx={p.x} cy={p.y} r={3} className="visitor-hit" />
            </g>
          );
        })}
      </svg>
      {/* what the sky knows about them is said once, in a card after the
          intro (SkyWelcome), not written into the hero */}
      <SkyWelcome shown={shown && drawn} past={past.length} guest={guest} />
    </div>
  );
}

/** Once a visit, a moment after the intro has landed: a small card that
 *  says what the sky remembers (a returning visitor's stars, or that this
 *  visit's star is forming) and offers to write their name in it. It goes
 *  on its own after a while, stays while it's being used, and can be shut. */
function SkyWelcome({ shown, past, guest }: { shown: boolean; past: number; guest: string }) {
  const [open, setOpen] = useState(false);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!shown || readStore("session", "sky-welcomed") === "1") return;
    const show = setTimeout(() => {
      writeStore("session", "sky-welcomed", "1");
      setOpen(true);
    }, 1400);
    return () => clearTimeout(show);
  }, [shown]);
  useEffect(() => {
    if (!open || held) return;
    const hide = setTimeout(() => setOpen(false), 9000);
    return () => clearTimeout(hide);
  }, [open, held]);
  if (typeof document === "undefined") return null;
  const title = past ? `Welcome back${guest ? `, ${guest}` : ""}` : guest ? `Hi ${guest}` : "Your star is in this sky";
  const body = past
    ? `You've left ${past} ${past === 1 ? "star" : "stars"} in this sky. They're up there, joined into your constellation.`
    : "Every visit leaves a star. Come back and you'll find yours where you left it.";
  return createPortal(
    <div
      role="status"
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      className={`sky-welcome fixed bottom-6 left-1/2 z-[70] w-[min(22rem,calc(100vw-2rem))] -translate-x-1/2 rounded-2xl border border-white/10 bg-bg/80 p-4 pr-10 text-left shadow-2xl backdrop-blur-md transition-[opacity,translate] duration-700 ${
        open ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0"
      }`}
    >
      <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="absolute right-3 top-3 text-muted hover:text-fg">
        ✕
      </button>
      <p className="flex items-center gap-2 font-sans text-sm font-medium text-fg">
        <span aria-hidden className="text-accent">✦</span>
        {title}
      </p>
      <p className="mt-1 font-sans text-xs leading-relaxed text-muted">{body}</p>
      <div className="mt-3">
        <NameYourSky key={guest} guest={guest} />
      </div>
    </div>,
    document.body,
  );
}

/** At the end of the journey: what the visit has left behind. */
export function YourStar() {
  const { past, now } = useSyncExternalStore(subscribe, getVisits, getServerVisits);
  const guest = useGuest();
  if (!now) return null;
  const n = past.length + 1;
  const who = guest ? `${guest}, your` : "Your";
  return (
    <p className="mt-6 flex items-center gap-3 font-sans text-sm text-muted">
      <span aria-hidden className="relative inline-flex size-2.5">
        <span className="absolute inset-0 animate-ping rounded-full bg-white/60 motion-reduce:animate-none" />
        <span className="relative inline-flex size-2.5 rounded-full bg-white shadow-[0_0_10px_rgba(255,255,255,0.9)]" />
      </span>
      {n === 1
        ? `${who} star is in my sky now. Come back and you'll find it where you left it.`
        : `That's star number ${n} in your constellation${guest ? `, ${guest}` : ""}. The sky remembers you.`}
    </p>
  );
}
