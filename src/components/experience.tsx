"use client";

import { onTick } from "@/lib/ticker";
import Image from "next/image";
import Link from "next/link";
import { experience, projects, type Experience as Role } from "@/lib/data";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";
import { TechIcon } from "./tech-icon";
import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { flight, SCREENS, STATION_COORDS, STATIONS } from "@/lib/flight";
import { useFlightMode } from "./space/use-flight-mode";
import { useFlightValue } from "./space/use-flight-value";

/* ── Experience ─────────────────────────────────────────────────────────────
   One card per role, newest first, in a single column that scrolls like the
   rest of the page; each card rises in as it arrives.

   Every card has the same parts in the same places, in its company's colour:
   who and when, a one-line summary and the stack on the left; three lines on
   what I did (their numbers lit) and what was built there on the right, each
   on one line, with the year the role began standing large in the corner. */

export function Experience() {
  const mode = useFlightMode();
  return mode === "fly" ? <FlightLogSection /> : <ExperienceList />;
}

/* ── Experience, flown ──────────────────────────────────────────────────────
   The section is pinned for the flight log (see space/flight-log): a flight
   over the real ground, Dubai to Islamabad to Lahore, newest role first, and
   each role's card rises as the flight reaches its city.
   The instruments in the corner read where and when: the city's real
   coordinates, and the year the role began. */

const stationsInOrder = experience;
const readStation = () => (flight.chapter === "log" ? Math.round(flight.log) : -1);
/** the opening shot: the middle of Pakistan, which the coordinates read from */
const OVERVIEW = { lat: 29.3, lon: 64.7, place: "UAE · Pakistan" };

function Instruments() {
  const lat = useRef<HTMLSpanElement>(null);
  const lon = useRef<HTMLSpanElement>(null);
  const year = useRef<HTMLSpanElement>(null);
  const place = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const years = stationsInOrder.map((e) => Number(e.period.match(/\d{4}/)?.[0] ?? 0));
    let shown = NaN;
    const tick = () => {
      const x = Math.min(STATIONS - 1, Math.max(-1, flight.log));
      // only while the flight is over the ground, and only when it has moved
      if (flight.chapter !== "log" || x === shown) return;
      shown = x;
      // from the overview down to the first city, then city to city
      const i = Math.min(STATIONS - 2, Math.floor(x));
      const f = x - i;
      const a = i < 0 ? OVERVIEW : STATION_COORDS[i];
      const b = STATION_COORDS[i + 1];
      if (lat.current) lat.current.textContent = (a.lat + (b.lat - a.lat) * f).toFixed(4);
      if (lon.current) lon.current.textContent = (a.lon + (b.lon - a.lon) * f).toFixed(4);
      const yi = Math.max(0, i);
      if (year.current) year.current.textContent = String(Math.round(i < 0 ? years[0] : years[yi] + (years[yi + 1] - years[yi]) * f));
      if (place.current) place.current.textContent = x < -0.5 ? OVERVIEW.place : STATION_COORDS[Math.round(Math.max(0, x))].place;
    };
    return onTick(tick);
  }, []);
  return (
    <div className="whitespace-nowrap text-right font-mono text-micro uppercase tracking-[0.08em] text-fg/60 tabular-nums sm:text-label sm:tracking-[0.16em]">
      <p>
        <span ref={lat} className="text-fg/90">31.5204</span>° N · <span ref={lon} className="text-fg/90">74.3587</span>° E
      </p>
      <p className="mt-1">
        <span ref={place}>Lahore</span> · year <span ref={year} className="text-fg/90">2023</span>
      </p>
    </div>
  );
}

function FlightLogSection() {
  const station = useFlightValue(readStation, -1);
  const e = station >= 0 ? stationsInOrder[station] : null;
  return (
    <section id="experience" aria-label="Experience" className="relative" style={{ height: `${SCREENS.experience * 100}svh` }}>
      <div className="sticky top-0 h-svh overflow-hidden">
        <div className="pointer-events-none absolute inset-x-0 top-20 mx-auto flex max-w-shell items-start justify-between px-6 sm:top-24">
          <p className="flex items-center gap-3 whitespace-nowrap eyebrow text-muted">
            <span className="text-accent">03</span>
            <span aria-hidden className="hidden h-px w-8 bg-accent/50 sm:block" />
            Flight log
          </p>
          <Instruments />
        </div>

        <div className="pointer-events-none absolute inset-0 mx-auto flex max-w-shell items-end px-6 pb-6 md:items-center md:pb-0">
          <AnimatePresence mode="wait">
            {!e && station === -1 && (
              <motion.div
                key="overview"
                initial={{ opacity: 0, y: 30, filter: "blur(6px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, y: -16, filter: "blur(6px)" }}
                transition={{ duration: 0.45, ease: [0.2, 0.7, 0.2, 1] }}
                className="pointer-events-auto w-full md:w-[40%] md:max-w-[28rem]"
              >
                <Overview />
              </motion.div>
            )}
            {e && (
              <motion.div
                key={e.company}
                initial={{ opacity: 0, y: 30, filter: "blur(6px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, y: -16, filter: "blur(6px)" }}
                transition={{ duration: 0.45, ease: [0.2, 0.7, 0.2, 1] }}
                className="pointer-events-auto w-full md:w-[46%] md:max-w-[34rem]"
              >
                <StationCard role={e} index={station} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* the imagery's licence asks for this, and it is good to say where the ground comes from */}
        <p className="pointer-events-none absolute bottom-2 left-1/2 hidden -translate-x-1/2 whitespace-nowrap font-sans text-micro tracking-wide text-fg/60 md:block">
          Imagery: Sentinel-2 cloudless 2016 by{" "}
          <a href="https://s2maps.eu" target="_blank" rel="noreferrer" className="pointer-events-auto underline-offset-2 hover:text-fg/70 hover:underline">
            EOX
          </a>{" "}
          (modified Copernicus Sentinel data) · Elevation: AWS Terrain Tiles
        </p>
      </div>
    </section>
  );
}

/** The opening card, over the whole map: where the flight goes. */
function Overview() {
  const route = STATION_COORDS.map((c) => c.place);
  const countries = new Set(stationsInOrder.map((r) => (/dubai|uae|emirates/i.test(r.location) ? "UAE" : "Pakistan"))).size;
  return (
    <article className="relative overflow-hidden rounded-3xl border border-line bg-surface-1/78 p-5 backdrop-blur-md sm:p-7">
      <p className="eyebrow text-muted">The route</p>
      <h3 className="mt-2 font-sans text-2xl font-semibold tracking-[-0.04em] sm:text-3xl">
        {STATIONS} roles, {countries} {countries === 1 ? "country" : "countries"}
      </h3>
      <ol className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-fg/85">
        {route.map((place, i) => (
          <li key={place} className="flex items-center gap-2">
            <span className="flex items-center gap-1.5">
              <span className="size-1.5 rounded-full" style={{ background: stationsInOrder[i]?.accent ?? "var(--accent)" }} />
              {place}
            </span>
            {i < route.length - 1 && <span aria-hidden className="text-muted">→</span>}
          </li>
        ))}
      </ol>
      <p className="mt-4 text-sm leading-relaxed text-muted">Scroll to fly the route, one city and one role at a time, newest first.</p>
    </article>
  );
}

/** One role, compact enough to stand beside the flight. */
function StationCard({ role: e, index }: { role: Role; index: number }) {
  const current = e.period.includes("present");
  const initials = e.company.replace(/[^A-Z]/g, "").slice(0, 2) || e.company[0];
  return (
    <article
      style={{ ["--co" as string]: e.accent }}
      className="xp-card relative overflow-hidden rounded-3xl border border-line bg-surface-1/78 p-5 backdrop-blur-md sm:p-7"
    >
      <span aria-hidden className="xp-glow pointer-events-none absolute inset-0" />
      <div className="relative">
        <p className="eyebrow text-muted">
          Station {index + 1} of {STATIONS}
        </p>
        <div className="mt-3 flex items-center gap-3.5">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl border border-line-strong bg-black/50 shadow-[0_0_18px_-8px_var(--co)]">
            {e.logo ? (
              <Image src={e.logo} alt="" width={30} height={30} unoptimized className="size-7 object-contain" />
            ) : (
              <span className="text-xl font-semibold tracking-tight">{initials}</span>
            )}
          </span>
          <div className="min-w-0">
            <h3 className="font-sans text-2xl font-semibold tracking-[-0.04em] sm:text-3xl">{e.company}</h3>
            <p className="mt-0.5 truncate text-sm text-fg/75">
              {e.role} <span className="text-muted">· {e.location}</span>
            </p>
          </div>
        </div>
        <span className="mt-4 flex w-fit items-center gap-2 rounded-full border border-line-strong bg-black/50 px-3 py-1 font-sans text-xs text-fg/85">
          <span className={`inline-flex size-1.5 rounded-full ${current ? "bg-[var(--co)]" : "bg-muted"}`} />
          {e.period}
        </span>
        <p className="mt-4 hidden text-body leading-relaxed text-fg/80 sm:block">{e.summary}</p>
        <ul className="mt-4 space-y-2.5">
          {e.bullets.map((b, j) => (
            <li key={j} className="flex gap-3 text-sm leading-relaxed text-fg/75 sm:text-sm">
              <span aria-hidden className="mt-2.5 h-px w-3.5 shrink-0 bg-[var(--co)]" />
              <span>
                <Figures text={b} />
              </span>
            </li>
          ))}
        </ul>
        <ul className="mt-5 hidden flex-wrap gap-1 sm:flex">
          {e.stack.map((t) => (
            <li key={t} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-black/30 px-2 py-1 text-label text-fg/80">
              <TechIcon name={t} size={11} />
              {t}
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}

function ExperienceList() {
  return (
    <section id="experience" className="mx-auto max-w-shell scroll-mt-24 px-6 pt-16 sm:pt-24">
      <SectionHeading index="03" label="Experience" title="Where I've" accent="shipped." />

      <div className="space-y-5">
        {experience.map((e) => (
          <Reveal key={e.company} delay={0.05}>
            <Card role={e} />
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/** Set a line's numbers in the company's colour, so each one reads at a glance. */
function Figures({ text }: { text: string }) {
  return (
    <>
      {text.split(/(~?\d+(?:\.\d+)?%?)/).map((part, k) =>
        k % 2 ? (
          <span key={k} className="font-semibold text-[color-mix(in_oklab,var(--co)_55%,white)]">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}

function Card({ role: e }: { role: Role }) {
  const current = e.period.includes("present");
  const year = e.period.match(/\d{4}/)?.[0] ?? "";
  const built = e.projects.map((slug) => projects.find((p) => p.slug === slug)).filter((p) => p !== undefined);
  const initials = e.company.replace(/[^A-Z]/g, "").slice(0, 2) || e.company[0];
  // everything built here, linked where there is a case study
  const names = [
    ...built.map((p) => ({ title: p.title, href: `/work/${p.slug}` })),
    ...(e.internal ?? []).map((t) => ({ title: t, href: "" })),
  ];

  return (
    <article
      style={{ ["--co" as string]: e.accent }}
      className="xp-card relative overflow-hidden rounded-3xl border border-line p-6 sm:p-9"
    >
      {/* the company's light, and the year behind everything */}
      <span aria-hidden className="xp-glow pointer-events-none absolute inset-0" />
      <span
        aria-hidden
        className="xp-year pointer-events-none absolute -bottom-5 right-2 select-none font-sans text-[clamp(4.5rem,9vw,8rem)] font-bold leading-none tracking-[-0.06em]"
      >
        {year}
      </span>

      <div className="relative grid gap-8 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] xl:gap-12">
        {/* who, when, and with what */}
        <div className="flex min-w-0 flex-col">
          <div className="flex items-center gap-4">
            <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl border border-line-strong bg-black/50 shadow-[0_0_18px_-8px_var(--co)]">
              {e.logo ? (
                <Image src={e.logo} alt="" width={36} height={36} unoptimized className="size-9 object-contain" />
              ) : (
                <span className="text-2xl font-semibold tracking-tight">{initials}</span>
              )}
            </span>
            <div className="min-w-0">
              <h3 className="font-sans text-3xl font-semibold tracking-[-0.04em] sm:text-4xl">{e.company}</h3>
              <p className="mt-0.5 text-sm text-fg/75">
                {e.role} <span className="text-muted">· {e.location}</span>
              </p>
            </div>
          </div>

          <span className="mt-5 flex w-fit items-center gap-2 rounded-full border border-line-strong bg-black/50 px-3 py-1 font-sans text-xs text-fg/85">
            <span className="relative flex size-1.5">
              {current && <span className="absolute inline-flex size-full animate-ping rounded-full bg-[var(--co)] opacity-70" />}
              <span className={`relative inline-flex size-1.5 rounded-full ${current ? "bg-[var(--co)]" : "bg-muted"}`} />
            </span>
            {e.period}
          </span>

          <p className="mt-5 max-w-md text-base leading-relaxed text-fg/80">{e.summary}</p>

          <div className="mt-auto pt-6">
            <p className="eyebrow text-muted">Stack</p>
            {/* one row on any screen wide enough for it */}
            <ul className="mt-2.5 flex flex-wrap gap-1 sm:flex-nowrap">
              {e.stack.map((t) => (
                <li
                  key={t}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-black/30 px-2 py-1 text-xs text-fg/80"
                >
                  <TechIcon name={t} size={12} />
                  {t}
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* what I did, and what came of it */}
        <div className="flex min-w-0 flex-col">
          <ul className="space-y-4">
            {e.bullets.map((b, j) => (
              <li key={j} className="flex gap-3 text-body leading-relaxed text-fg/75">
                <span aria-hidden className="mt-2.5 h-px w-4 shrink-0 bg-[var(--co)]" />
                <span>
                  <Figures text={b} />
                </span>
              </li>
            ))}
            {/* what was built here, as a fourth line: the first two by name */}
            <li className="flex gap-3 text-body leading-relaxed text-fg/75">
              <span aria-hidden className="w-4 shrink-0" />
              <span className="min-w-0 truncate">
                <span className="mr-2.5 eyebrow text-muted">Built here</span>
                {names.slice(0, 2).map((x, k) => (
                  <span key={x.title}>
                    {k > 0 && <span className="mx-1.5 text-muted/90">·</span>}
                    {x.href ? (
                      <Link href={x.href} className="text-fg/80 transition-colors duration-300 hover:text-[var(--co)]">
                        {x.title}
                      </Link>
                    ) : (
                      <span className="text-fg/80">{x.title}</span>
                    )}
                  </span>
                ))}
                {names.length > 2 && (
                  <span className="ml-2 rounded-full border border-line bg-white/[0.04] px-2 py-0.5 font-sans text-label text-muted">
                    +{names.length - 2}
                  </span>
                )}
              </span>
            </li>
          </ul>
        </div>
      </div>
    </article>
  );
}
