"use client";

import { routeVeil } from "@/lib/route-veil";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowDown, ArrowRight } from "lucide-react";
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
          <p className="eyebrow text-muted tabular-nums">
            <span className="text-[var(--tint)] transition-colors duration-500">
              {String((index ?? (past ? PLANET_COUNT - 1 : 0)) + 1).padStart(2, "0")}
            </span>{" "}
            / {String(PLANET_COUNT).padStart(2, "0")}
          </p>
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
                      <div key={o.label} className="max-w-[8rem]">
                        <dt className="sr-only">{o.label}</dt>
                        <dd className="font-sans text-2xl font-semibold leading-none tracking-tight text-[var(--tint)] sm:text-[1.75rem]">
                          {o.value}
                        </dd>
                        <dd className="mt-1.5 text-xs leading-snug text-muted">{o.label}</dd>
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

function AllWork() {
  const flown = new Set(flightProjects.map((p) => p.slug));
  const ordered = [...projects.filter((p) => !flown.has(p.slug)), ...flightProjects];
  return (
    /* pulled up under the end of the flight: the closing line sits mid-screen,
       and without this the half screen below it scrolls past empty */
    <section id="all-work" className="relative z-10 -mt-[28vh] scroll-mt-24 pb-8 pt-4">
      <div className="mx-auto max-w-shell px-6">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <h2 className="h-section">
            The whole chart. <span className="text-muted">All {projects.length} projects.</span>
          </h2>
          <p className="max-w-sm text-sm text-muted">The {projects.length - PLANET_COUNT} the flight skipped come first. The {PLANET_COUNT} you flew past are marked.</p>
        </div>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ordered.map((q) => {
            const c = TINT[q.slug] ?? "#22d3ee";
            return (
              <li key={q.slug}>
                <Link
                  href={`/work/${q.slug}`}
                  style={{ ["--c" as string]: c }}
                  className="group block overflow-hidden rounded-2xl border border-line bg-surface-1/70 transition-colors hover:border-[var(--c)]/60"
                >
                  <div className="relative aspect-[16/9] overflow-hidden bg-surface-1">
                    <div className="absolute inset-0 transition-transform duration-700 group-hover:scale-[1.04]">
                      <ProjectVisual slug={q.slug} variant="card" sizes="(max-width: 640px) 92vw, (max-width: 1024px) 46vw, 26rem" />
                    </div>
                  </div>
                  <div className="p-4">
                    <p className="flex items-center gap-2 eyebrow text-muted">
                      <span className="size-1.5 rounded-full bg-[var(--c)]" />
                      {[q.company, q.year].filter(Boolean).join(" · ")}
                      {flown.has(q.slug) && <span className="ml-auto text-[var(--c)]">flown</span>}
                    </p>
                    <p className="mt-1.5 font-sans text-lg font-semibold tracking-tight">{q.title}</p>
                    <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-fg/60">{q.tagline}</p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
