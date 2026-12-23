"use client";

import { routeVeil } from "@/lib/route-veil";
import { LiveBadge } from "./live-pulse";
import { TuneBadge } from "./tune-flight";

import { useCallback, useEffect, useRef, useState } from "react";
import { onTick } from "@/lib/ticker";
import { boxOf } from "@/lib/layout";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import { ArrowDown, ArrowRight, LayoutGrid, List } from "lucide-react";
import { projects } from "@/lib/data";
import {
  flight,
  flightProjects,
  onStop,
  planetFrame,
  planetRadiusPx,
  FIRST_PLANET,
  PLANET_COUNT,
  SCREENS,
  TINT,
} from "@/lib/flight";
import { TechIcon } from "./tech-icon";
import { ProjectVisual } from "./work-preview";
import { Work } from "./work";
import { useFlightMode } from "./space/use-flight-mode";
import { sound } from "@/lib/sound";

/* ── Descent: the work, flown through ───────────────────────────────────────
   The section is as tall as the flight and its stage is pinned for all of it.
   Behind the stage the universe flies the camera from planet to planet, one
   screen of scroll each (see lib/flight); the stage holds the card for the
   planet in view beside it, and a landing target over the planet itself.

   Landing dives the camera into the planet's atmosphere and opens its case
   study at the bottom of the dive, with the route veil taking over from there.

   For a visitor who asked for reduced motion, or a browser without WebGL,
   the section is the flat showcase it always was (see Work). */

const DIVE_MS = 1500;

const CARD = {
  enter: { opacity: 0, y: 28, filter: "blur(6px)" },
  shown: { opacity: 1, y: 0, filter: "blur(0px)" },
  leave: (dive: boolean) =>
    dive ? { opacity: 0, transition: { duration: 0.1 } } : { opacity: 0, y: -18, filter: "blur(6px)" },
};
const ease = [0.2, 0.7, 0.2, 1] as const;

function useActive() {
  const [stop, setStop] = useState(flight.stop);
  useEffect(() => onStop(setStop), []);
  const i = stop - FIRST_PLANET;
  return { index: i >= 0 && i < PLANET_COUNT ? i : null, past: i >= PLANET_COUNT, stop };
}

function useViewport() {
  const [vp, setVp] = useState({ w: 1440, h: 900 });
  useEffect(() => {
    const on = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    on();
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return vp;
}

export function Descent() {
  const mode = useFlightMode();
  if (mode === "still") return <Work />;
  return (
    <>
      <Flight />
      <AllWork />
    </>
  );
}

function Flight() {
  const router = useRouter();
  const { index, past } = useActive();
  const { w, h } = useViewport();
  const [diving, setDiving] = useState<{ slug: string; tint: string } | null>(null);

  // leaving the page mid-dive must not leave the next visit's camera diving
  useEffect(
    () => () => {
      flight.dive = null;
    },
    [],
  );

  const dive = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>, i: number) => {
      // a new tab, or a dive already under way: let the browser have it
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      if (flight.dive) return;
      const p = flightProjects[i];
      const href = `/work/${p.slug}`;
      router.prefetch(href);
      flight.dive = { slug: p.slug, index: i, at: performance.now(), href };
      sound.whoosh(DIVE_MS / 1000);
      setDiving({ slug: p.slug, tint: TINT[p.slug] ?? "#22d3ee" });
      routeVeil.dive = TINT[p.slug] ?? "#22d3ee";
      setTimeout(() => router.push(href), DIVE_MS - 60);
    },
    [router],
  );

  const p = index !== null ? flightProjects[index] : null;
  const tint = p ? (TINT[p.slug] ?? "#22d3ee") : "#22d3ee";
  const frame = planetFrame(w);
  const r = planetRadiusPx(w, h);
  const desktop = w >= 768;

  useEffect(() => {
    if (p) router.prefetch(`/work/${p.slug}`);
  }, [p, router]);

  // the last planet's card stays up while its world does, so as the chart of
  // every project rises over the end of the flight the card's top (and its
  // button) would sit above the chart's heading: it fades as the chart comes
  const cardLayer = useRef<HTMLDivElement>(null);
  useEffect(
    () =>
      onTick(() => {
        const el = cardLayer.current;
        if (!el) return;
        const vh = window.innerHeight;
        const top = boxOf("all-work")?.top ?? Infinity;
        const o = Math.min(1, Math.max(0, (top - vh * 0.45) / (vh * 0.3)));
        const v = o.toFixed(2);
        if (el.style.opacity !== v) {
          el.style.opacity = v;
          el.style.visibility = o < 0.01 ? "hidden" : "";
        }
      }),
    [],
  );

  return (
    <section
      id="work"
      aria-label="Selected work"
      className="relative scroll-mt-0"
      style={{ height: `${SCREENS.work * 100}svh`, ["--tint" as string]: tint }}
    >
      {/* one anchor per planet, for the HUD's stop rail and deep links */}
      {flightProjects.map((q, i) => (
        <span key={q.slug} id={`stop-${q.slug}`} aria-hidden className="absolute left-0" style={{ top: `${i * 100}svh` }} />
      ))}

      <div className="sticky top-0 h-svh overflow-hidden">
        {/* section label, top left, out of the way of the flight */}
        <div
          className={`pointer-events-none absolute inset-x-0 top-20 mx-auto flex max-w-shell items-baseline justify-between px-6 transition-opacity duration-500 sm:top-24 ${
            index !== null || past ? "opacity-100" : "opacity-0"
          }`}
        >
          <p className="flex items-center gap-3 eyebrow text-muted">
            <span className="text-accent">01</span>
            <span aria-hidden className="h-px w-8 bg-accent/50" />
            Selected work
          </p>
          <div className="flex items-baseline gap-6">
            {p && <LiveBadge slug={p.slug} />}
            {p && <TuneBadge slug={p.slug} />}
            <WorldReadout />
            <p className="eyebrow text-muted tabular-nums">
              <span className="text-[var(--tint)] transition-colors duration-500">
                {String((index ?? (past ? PLANET_COUNT - 1 : 0)) + 1).padStart(2, "0")}
              </span>{" "}
              / {String(PLANET_COUNT).padStart(2, "0")}
            </p>
          </div>
        </div>

        {/* the landing target, laid over the planet in view */}
        {p && !diving && (
          <Link
            href={`/work/${p.slug}`}
            data-dive
            tabIndex={-1}
            aria-hidden
            onClick={(e) => dive(e, index!)}
            className="land group absolute rounded-full"
            style={{
              left: frame.x * w - r,
              top: frame.y * h - r,
              width: r * 2,
              height: r * 2,
            }}
          >
            <span className="land-ring absolute -inset-4 rounded-full border border-dashed border-[var(--tint)]/0 transition-all duration-500 group-hover:-inset-2 group-hover:border-[var(--tint)]/70" />
            <span className="absolute left-1/2 top-full mt-3 -translate-x-1/2 whitespace-nowrap rounded-full border border-line bg-black/60 px-3 py-1.5 eyebrow text-fg/90 opacity-0 backdrop-blur transition-opacity duration-300 group-hover:opacity-100">
              Land on {p.title}
            </span>
          </Link>
        )}
        {/* the card for the planet in view (on a phone, lifted clear of the
            assistant's orb in the corner below it) */}
        <div
          ref={cardLayer}
          className={`pointer-events-none absolute inset-0 mx-auto flex max-w-shell px-6 ${
            desktop ? "items-center" : "items-end pb-[4.75rem]"
          }`}
        >
          {/* custom: on a dive the card gets out of the way at once, rather than
              fading over the planet the camera is falling into */}
          <AnimatePresence mode="wait" custom={!!diving}>
            {p && !diving && (
              <motion.article
                key={p.slug}
                custom={!!diving}
                variants={CARD}
                initial="enter"
                animate="shown"
                exit="leave"
                transition={{ duration: 0.45, ease }}
                className="pointer-events-auto w-full max-w-[33rem] rounded-3xl border border-line bg-surface-1/72 p-5 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.9)] backdrop-blur-md sm:p-7 md:w-[42%] md:bg-surface-1/68"
              >
                <p className="flex items-center gap-2 eyebrow text-muted">
                  <span className="size-1.5 rounded-full bg-[var(--tint)] shadow-[0_0_10px_var(--tint)]" />
                  {[p.company, p.year].filter(Boolean).join(" · ")}
                </p>
                <h3 className="mt-3 font-sans text-[clamp(1.9rem,3.6vw,3.3rem)] font-semibold leading-[1.02] tracking-[-0.04em]">
                  {p.title}
                </h3>
                <p className="mt-3 text-body leading-relaxed text-fg/70 sm:text-base">{p.tagline}</p>
                {desktop && (
                  <p className="mt-4 border-l-2 border-[var(--tint)]/60 pl-3 text-sm leading-relaxed text-fg/60">
                    {p.summary.result}
                  </p>
                )}
                {desktop && (
                  <ul className="mt-5 flex flex-wrap gap-1.5">
                    {p.keyStack.slice(0, 5).map((s) => (
                      <li key={s} className="flex items-center gap-1.5 rounded-full border border-line bg-black/30 px-2.5 py-1 text-xs text-fg/80">
                        <TechIcon name={s} size={12} />
                        {s}
                      </li>
                    ))}
                  </ul>
                )}
                <div className="mt-5 flex items-end justify-between gap-5 sm:mt-6">
                  <dl className="flex gap-5 sm:gap-7">
                    {p.outcome.slice(0, desktop ? 3 : 2).map((o) => (
                      <div key={o.label} className="flex max-w-[8rem] flex-col-reverse">
                        <dt className="mt-1.5 text-xs leading-snug text-muted">{o.label}</dt>
                        <dd className="font-sans text-2xl font-semibold leading-none tracking-tight text-[var(--tint)] sm:text-[1.75rem]">
                          {o.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
                <Link
                  href={`/work/${p.slug}`}
                  data-dive
                  onClick={(e) => dive(e, index!)}
                  className="btn btn-solid btn-md group mt-6"
                >
                  Land on {p.title}
                  <ArrowRight aria-hidden className="size-4 transition-transform duration-300 group-hover:translate-x-0.5" />
                </Link>
              </motion.article>
            )}

            {past && !diving && (
              <motion.div
                key="end"
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.5, ease }}
                className="pointer-events-auto mx-auto self-center text-center"
              >
                <p className="eyebrow text-muted">End of the flight</p>
                <p className="mt-3 font-sans text-[clamp(1.8rem,4vw,3rem)] font-semibold tracking-[-0.035em]">
                  {PLANET_COUNT} worlds visited. {projects.length - PLANET_COUNT} more on the chart.
                </p>
                <a
                  href="#all-work"
                  className="btn btn-ghost btn-md mt-6 backdrop-blur"
                >
                  Every project
                  <ArrowDown aria-hidden className="size-4" />
                </a>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* the bottom of the dive: the planet's own light floods the screen just
          before the case study opens. Portalled to the body, because a fixed
          layer inside the page's transformed template would be pinned to it. */}
      {diving &&
        createPortal(
          <div
            aria-hidden
            className="dive-flash pointer-events-none fixed inset-0 z-[110]"
            style={{ ["--tint" as string]: diving.tint, ["--dive" as string]: `${DIVE_MS}ms` }}
          />,
          document.body,
        )}
    </section>
  );
}

/* ── the chart: every project, after the flight ─────────────────────────── */

/* ── the approach readout ────────────────────────────────────────────────
   Beside the stop counter: where the camera is between the worlds, to two
   places, the world it is heading for, how fast, and a thin bar filling as it
   closes in. When it settles, the bar flashes, the readout says so, and a
   small tick sounds: you feel the scroll land. One line, on the counter's own
   row, so it stays clear of the planet's screen below; wide screens only.

   Written to the DOM from the page's one frame loop: it changes every frame. */
function WorldReadout() {
  const root = useRef<HTMLDivElement>(null);
  const cur = useRef<HTMLSpanElement>(null);
  const tgt = useRef<HTMLSpanElement>(null);
  const spd = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const word = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let locked = true;
    let from = Math.round(flight.target);
    let lastTarget = from;
    let flashAt = -1e9;
    return onTick((now) => {
      const el = root.current;
      if (!el) return;
      const first = FIRST_PLANET;
      const last = FIRST_PLANET + PLANET_COUNT - 1;
      // among the worlds only: the flight's other places have their own words
      const among = flight.u > first - 0.6 && flight.u < last + 0.4 && !flight.dive;
      el.style.opacity = among ? "1" : "0";
      if (!among) return;

      const u = flight.u;
      // the world the scroll is asking for (the target itself glides with the
      // scroll; the magnet brings it to rest on a whole stop)
      const target = Math.min(last, Math.max(first, Math.round(flight.target)));
      if (target !== lastTarget) {
        // a new heading: the bar measures from where the camera is now
        from = Math.min(last, Math.max(first - 1, u));
        lastTarget = target;
      }
      const gap = Math.abs(target - u);
      // drifting further off (a scroll that turns back to the same world):
      // the bar measures the way back from the farthest point
      if (gap > Math.abs(target - from)) from = u;
      const leg = Math.max(0.001, Math.abs(target - from));
      const progress = Math.min(1, Math.max(0, 1 - gap / leg));
      const speed = Math.abs(flight.velocity);

      if (locked && gap > 0.12) locked = false;
      if (!locked && gap < 0.015 && speed < 0.04) {
        locked = true;
        flashAt = now;
        sound.lock();
      }
      const n = (x: number) => (x - first + 1).toFixed(2).padStart(5, "0");
      if (cur.current) cur.current.textContent = n(locked ? target : Math.max(first - 1, u));
      if (tgt.current) tgt.current.textContent = String(target - first + 1).padStart(2, "0");
      if (spd.current) spd.current.textContent = speed.toFixed(2);
      if (bar.current) bar.current.style.transform = `scaleX(${locked ? 1 : progress.toFixed(3)})`;
      if (word.current) {
        const w = locked ? "Locked" : "Transit";
        if (word.current.textContent !== w) word.current.textContent = w;
      }
      el.toggleAttribute("data-locked", locked);
      el.style.setProperty("--flash", Math.max(0, 1 - (now - flashAt) / 700).toFixed(3));
    });
  }, []);
  return (
    <div
      ref={root}
      aria-hidden
      className="world-readout relative hidden items-center gap-4 pb-1.5 font-mono text-micro uppercase tracking-[0.14em] text-fg/45 tabular-nums transition-opacity duration-500 md:flex"
    >
      <span>
        cur <span ref={cur} className="text-fg/80">01.00</span>
      </span>
      <span>
        tgt <span ref={tgt} className="text-[var(--tint)]">01</span>
      </span>
      <span>
        spd <span ref={spd} className="text-fg/80">0.00</span>
      </span>
      <span className="flex w-[4.75rem] items-center gap-1.5">
        <span className="world-dot size-1 rounded-full bg-[var(--tint)]" />
        <span ref={word} className="world-word">Locked</span>
      </span>
      <span className="absolute inset-x-0 bottom-0 block h-px bg-fg/15">
        <span ref={bar} className="world-bar absolute inset-0 origin-left bg-[var(--tint)]" />
      </span>
    </div>
  );
}

/** the chart's two views: cards with their pictures, or a compact list */
type ChartView = "grid" | "list";
/** how the cards glide to their new places: slow out, slow in */
const GLIDE = [0.76, 0, 0.24, 1] as const;

function AllWork() {
  const flown = new Set(flightProjects.map((p) => p.slug));
  const ordered = [...projects.filter((p) => !flown.has(p.slug)), ...flightProjects];
  const [view, setView] = useState<ChartView>("grid");
  const list = view === "list";
  // the cards leave in a wave: from the last when they shrink into the list,
  // from the first when they open back out into cards
  const delay = (i: number) => (list ? ordered.length - 1 - i : i) * 0.025;
  return (
    /* pulled up under the end of the flight: the closing line sits mid-screen,
       and without this the half screen below it scrolls past empty */
    <section id="all-work" className="relative z-10 -mt-[28vh] scroll-mt-24 pb-8 pt-4">
      <div className="mx-auto max-w-shell px-6">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <h2 className="h-section">
            The whole chart. <span className="text-muted">All {projects.length} projects.</span>
          </h2>
          <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
            <p className="max-w-sm text-sm text-muted">The {projects.length - PLANET_COUNT} the flight skipped come first. The {PLANET_COUNT} you flew past are marked.</p>
            {/* two views of the same chart */}
            <div role="group" aria-label="Show the projects as" className="flex shrink-0 rounded-full border border-line bg-surface-1/70 p-1">
              {(
                [
                  ["grid", "Cards", LayoutGrid],
                  ["list", "List", List],
                ] as const
              ).map(([v, label, Icon]) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={view === v}
                  onClick={() => setView(v)}
                  className={`relative flex items-center gap-1.5 rounded-full px-3 py-1.5 font-sans text-note transition-colors ${view === v ? "text-bg" : "text-muted hover:text-fg"}`}
                >
                  {view === v && (
                    <motion.span layoutId="chart-view" className="absolute inset-0 rounded-full bg-fg" transition={{ duration: 0.35, ease: GLIDE }} />
                  )}
                  <Icon aria-hidden className="relative size-3.5" />
                  <span className="relative">{label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
        <LayoutGroup>
          <ul className={list ? "grid gap-2" : "grid gap-4 sm:grid-cols-2 lg:grid-cols-3"}>
            {ordered.map((q, i) => {
              const c = TINT[q.slug] ?? "#22d3ee";
              const glide = { duration: 0.65, ease: GLIDE, delay: delay(i) };
              return (
                <motion.li key={q.slug} layout transition={glide}>
                  <Link
                    href={`/work/${q.slug}`}
                    style={{ ["--c" as string]: c }}
                    className={`group overflow-hidden rounded-2xl border border-line bg-surface-1/70 transition-colors hover:border-[var(--c)]/60 ${
                      list ? "flex items-center gap-4 px-3 py-3 pr-5 sm:py-3.5" : "block"
                    }`}
                  >
                    {/* the picture in the cards; in the list a small world in the
                        project's colour, as the flight drew it (a picture that
                        small is only a smudge, and squeezing it is what made
                        the glide stretch) */}
                    {list ? (
                      <motion.span
                        key="world"
                        initial={{ opacity: 0, scale: 0.6 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ duration: 0.5, ease: GLIDE, delay: 0.25 + delay(i) }}
                        aria-hidden
                        className="chart-world ml-1.5 block size-9 shrink-0 rounded-full sm:size-10"
                      />
                    ) : (
                      <motion.div
                        key="picture"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ duration: 0.45, delay: 0.3 + delay(i) }}
                        className="relative aspect-[16/9] w-full overflow-hidden bg-surface-1"
                      >
                        <div className="absolute inset-0 transition-transform duration-700 group-hover:scale-[1.04]">
                          <ProjectVisual slug={q.slug} variant="card" sizes="(max-width: 640px) 92vw, (max-width: 1024px) 46vw, 26rem" />
                        </div>
                      </motion.div>
                    )}
                    <motion.div layout="position" transition={glide} className={list ? "min-w-0 flex-1" : "p-4"}>
                      <p className="flex items-center gap-2 eyebrow text-muted">
                        <span className="size-1.5 rounded-full bg-[var(--c)]" />
                        {[q.company, q.year].filter(Boolean).join(" · ")}
                        {flown.has(q.slug) && <span className="ml-auto text-[var(--c)]">flown</span>}
                      </p>
                      <p className={`font-sans font-semibold tracking-tight ${list ? "mt-1 text-base" : "mt-1.5 text-lg"}`}>{q.title}</p>
                      <p className={`mt-1 text-sm leading-relaxed text-fg/60 ${list ? "line-clamp-1" : "line-clamp-2"}`}>{q.tagline}</p>
                    </motion.div>
                    {list && <ArrowRight aria-hidden className="hidden size-4 shrink-0 text-muted transition-transform duration-300 group-hover:translate-x-1 sm:block" />}
                  </Link>
                </motion.li>
              );
            })}
          </ul>
        </LayoutGroup>
      </div>
    </section>
  );
}
