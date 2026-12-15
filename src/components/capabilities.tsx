"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowUpRight } from "lucide-react";
import { pillars, projects, type Pillar } from "@/lib/data";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";
import { SkillDemo } from "./skill-demos";
import { TechIcon } from "./tech-icon";
import { flight, novaMorph, NOVA, SCREENS } from "@/lib/flight";
import { useFlightMode, useMounted } from "./space/use-flight-mode";
import { useFlightValue, useMedia } from "./space/use-flight-value";

/* ── Capabilities ───────────────────────────────────────────────────────────
   Four equal cards, one per kind of work, each built the same way: its
   tools as two even rows of named tiles, a light that glides from tile to
   tile, and under them a small live demo of the tool in the light at work
   (see skill-demos), beside its name, a ring counting down its turn, and a
   plain line on what that tool does in this kind of work. So the animation
   is the explanation: you watch the skills one by one and learn what each is
   for. Clicking a tile jumps to it; the turn pauses while the pointer rests
   on the box. */

const COLOR = ["#22d3ee", "#818cf8", "#f59e0b", "#34d399"];
/** one short line under each card's title */
const LINE = [
  "LLMs doing real work, behind real guardrails.",
  "Whole products, from the database to the screen.",
  "Getting paid, getting deployed, and staying up.",
  "Apps beyond the browser, on the same API as the web.",
];
/** how long each tool stays in the light, in seconds */
const STEP = 4.2;

/** what each tool does, in this kind of work */
const ROLE: Record<string, string> = {
  OpenAI: "The models that write, reason and reply inside the products.",
  Gemini: "A second model, used for AI matchmaking and scoring.",
  ElevenLabs: "Natural, human-sounding voices for the phone agents.",
  Twilio: "Phone numbers and live calls the voice agents answer.",
  HeyGen: "Talking-avatar videos generated from a script.",
  LiveKit: "Real-time audio rooms for live AI conversations.",
  "RAG · embeddings": "Answers grounded in your own documents, not guesses.",
  MCP: "Servers that let AI agents operate the product themselves.",
  "Next.js": "The web apps and dashboards people use every day.",
  React: "Fast, interactive interfaces.",
  TypeScript: "One typed language from the database to the screen.",
  NestJS: "Structured APIs with roles, permissions and tenants.",
  "Node.js": "The server runtime underneath it all.",
  FastAPI: "Python services and APIs.",
  PostgreSQL: "Relational data, kept separate for every tenant.",
  Redis: "Queues, caching and realtime updates.",
  Stripe: "Subscriptions, payouts, deposits and credits.",
  JazzCash: "Mobile-wallet payments for customers in Pakistan.",
  PayFast: "Card and bank payments in Pakistan.",
  Docker: "The whole stack in containers, on one server.",
  Vercel: "Frontends deployed on every push.",
  Sentry: "Errors caught and traced in production.",
  Playwright: "End-to-end tests that click through a real browser.",
  Cloudinary: "Image and video uploads, storage and resizing.",
  Electron: "Desktop apps for Windows.",
  "React Native": "iOS and Android apps from one codebase.",
  Expo: "Mobile builds and over-the-air updates.",
  Flutter: "Cross-platform apps with a native feel.",
  SQLite: "Local data that never leaves the device.",
};

function SkillBox({ techs, id }: { techs: string[]; id: number }) {
  const reduced = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [held, setHeld] = useState(false);
  const [inView, setInView] = useState(false);
  const running = !reduced && inView && !held;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const tech = techs[active];
  // always two even rows of tiles, whatever the count
  const cols = Math.ceil(techs.length / 2);

  return (
    <div
      ref={box}
      // reading a demo pauses the turn; only a click changes the skill
      onPointerEnter={(e) => e.pointerType === "mouse" && setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      data-idle={inView ? undefined : ""}
      className="cap-box relative overflow-hidden rounded-2xl border border-line-soft p-3"
    >
      <ul className="cap-tiles grid gap-2" style={{ ["--cols" as string]: cols }}>
        {techs.map((t, i) => {
          const on = i === active;
          return (
            <motion.li
              key={t}
              initial={reduced ? false : { opacity: 0, y: 10, scale: 0.9 }}
              whileInView={{ opacity: 1, y: 0, scale: 1 }}
              viewport={{ once: true, amount: 0.5 }}
              transition={{ duration: 0.4, delay: 0.1 + i * 0.05, ease: [0.2, 0.7, 0.2, 1] }}
            >
              <button
                type="button"
                onClick={() => setActive(i)}
                aria-pressed={on}
                className="cap-tile relative flex h-full min-h-[4.5rem] w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-line-soft bg-white/[0.02] px-1.5 py-2.5 text-center"
              >
                {/* the light, gliding from tile to tile */}
                {on && (
                  <motion.span
                    layoutId={`cap-light-${id}`}
                    aria-hidden
                    className="cap-light absolute inset-0 rounded-xl"
                    transition={{ type: "spring", stiffness: 260, damping: 28 }}
                  />
                )}
                <span className={`relative transition-transform duration-500 ${on ? "scale-110" : ""}`}>
                  <TechIcon name={t} size={22} />
                </span>
                <span className={`relative max-w-full text-xs leading-tight [overflow-wrap:anywhere] transition-colors duration-300 ${on ? "text-fg" : "text-fg/70"}`}>{t}</span>
              </button>
            </motion.li>
          );
        })}
      </ul>

      <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_11.5rem]">
        {/* the tool in the light, at work */}
        <div className="cap-demo relative h-[11rem] overflow-hidden rounded-xl border border-line-soft">
          <div className="flex items-center gap-1.5 border-b border-line-soft px-3 py-1.5">
            <span className="size-1.5 rounded-full bg-white/15" />
            <span className="size-1.5 rounded-full bg-white/15" />
            <span className="size-1.5 rounded-full bg-white/15" />
            <span className="ml-1.5 font-sans text-micro text-muted">{tech.toLowerCase()} · live</span>
          </div>
          <div key={tech} className="dm dm-scene absolute inset-x-0 bottom-0 top-7 overflow-hidden px-3.5 py-3">
            <SkillDemo tech={tech} />
          </div>
        </div>

        {/* what it is, what it does, and the time left in the light */}
        <div className="cap-spot relative flex items-center gap-3 overflow-hidden rounded-xl border border-line-soft p-3 sm:flex-col sm:items-start sm:gap-2.5">
          <div className="relative size-12 shrink-0">
            <svg aria-hidden viewBox="0 0 64 64" className="absolute inset-0 size-full -rotate-90">
              <circle cx="32" cy="32" r="29" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="2.5" />
              <circle
                key={active}
                cx="32"
                cy="32"
                r="29"
                fill="none"
                stroke="var(--c)"
                strokeWidth="2.5"
                strokeLinecap="round"
                pathLength={100}
                onAnimationEnd={() => setActive((x) => (x + 1) % techs.length)}
                className="cap-ring-run"
                style={{ animationDuration: `${STEP}s`, animationPlayState: running ? "running" : "paused" }}
              />
            </svg>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={tech}
                initial={{ opacity: 0, scale: 0.5, rotate: -40 }}
                animate={{ opacity: 1, scale: 1, rotate: 0 }}
                exit={{ opacity: 0, scale: 0.6, rotate: 40 }}
                transition={{ type: "spring", stiffness: 260, damping: 20 }}
                className="absolute inset-0 flex items-center justify-center"
              >
                <TechIcon name={tech} size={22} />
              </motion.span>
            </AnimatePresence>
          </div>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={tech}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.3 }}
              className="min-w-0"
            >
              <p className="text-sm font-semibold text-fg">{tech}</p>
              <p className="mt-1 text-xs leading-snug text-fg/65">{ROLE[tech] ?? ""}</p>
            </motion.div>
          </AnimatePresence>
          <p className="ml-auto shrink-0 self-start whitespace-nowrap font-sans text-micro tabular-nums text-muted sm:ml-0 sm:mt-auto">
            <span className="text-[var(--c)]">{String(active + 1).padStart(2, "0")}</span> / {String(techs.length).padStart(2, "0")}
          </p>
        </div>
      </div>
    </div>
  );
}

function Proof({ slugs }: { slugs: string[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5">
      <span className="eyebrow text-muted">Shipped in</span>
      {slugs.map((slug) => {
        const project = projects.find((x) => x.slug === slug);
        if (!project) return null;
        return (
          <Link
            key={slug}
            href={`/work/${slug}`}
            className="group/proof inline-flex items-center gap-1 text-note text-fg/85 transition-colors hover:text-[var(--c)]"
          >
            {project.title}
            <ArrowUpRight
              aria-hidden
              className="size-3.5 text-muted transition-transform duration-300"
            />
          </Link>
        );
      })}
    </div>
  );
}

function PillarCard({ pillar: p, i }: { pillar: Pillar; i: number }) {
  return (
    <article
      className="cap-card relative flex h-full flex-col overflow-hidden rounded-3xl border border-line p-5 sm:p-6"
      style={{ ["--c" as string]: COLOR[i] }}
    >
      <span aria-hidden className="cap-card-glow pointer-events-none absolute inset-0" />
      <header className="relative">
        <p className="font-sans text-label text-[var(--c)]">
          {String(i + 1).padStart(2, "0")} <span className="text-muted">· {p.techs.length} skills</span>
        </p>
        <h3 className="mt-1.5 font-sans text-2xl font-semibold tracking-[-0.03em] sm:text-[1.75rem]">
          {p.title} <span className="text-[var(--c)]">{p.accent}</span>
        </h3>
        <p className="mt-1.5 text-body text-fg/65">{LINE[i]}</p>
      </header>

      <div className="relative mt-5">
        <SkillBox techs={p.techs} id={i} />
      </div>

      <div className="relative mt-auto pt-5">
        <Proof slugs={p.proof} />
      </div>
    </article>
  );
}

/* ── Capabilities, flown ─────────────────────────────────────────────────────
   On a screen big enough to hold a card beside the scene, the section is
   pinned for the supernova (see space/supernova): the star collapses and
   detonates, and as its dust takes the shape of each kind of work, that
   work's card stands beside it, its live demos running. Elsewhere the cards
   keep their grid and the shapes move behind them. */

/** the pillar whose shape the dust holds, or -1 before the blast settles */
const readPillar = () => {
  if (flight.chapter !== "supernova") return -1;
  const m = novaMorph(flight.nova);
  return m < 0.6 ? -1 : Math.min(pillars.length - 1, Math.round(m) - 1);
};
/** the opening beat: 0 before the blast, 1 during it, 2 once it has passed */
const readBeat = () => {
  if (flight.chapter !== "supernova") return 0;
  if (flight.nova < NOVA.explode[0]) return 0;
  return flight.nova < NOVA.shape0 - 0.15 ? 1 : 2;
};

function PinnedCapabilities() {
  const pillar = useFlightValue(readPillar, -1);
  const beat = useFlightValue(readBeat, 0);
  const p = pillar >= 0 ? pillars[pillar] : null;
  return (
    <section id="capabilities" data-pinned="1" className="relative" style={{ height: `${SCREENS.capabilities * 100}svh` }}>
      <div className="sticky top-0 h-svh overflow-hidden">
        <div className="pointer-events-none absolute inset-x-0 top-24 mx-auto flex max-w-shell items-baseline justify-between px-6">
          <p className="flex items-center gap-3 eyebrow text-muted">
            <span className="text-accent">02</span>
            <span aria-hidden className="h-px w-8 bg-accent/50" />
            What I build with
          </p>
          {pillar >= 0 && (
            <p className="eyebrow text-muted tabular-nums">
              <span style={{ color: COLOR[pillar] }}>{String(pillar + 1).padStart(2, "0")}</span> / {String(pillars.length).padStart(2, "0")}
            </p>
          )}
        </div>

        {/* the opening: one star, then everything */}
        <AnimatePresence>
          {beat < 2 && (
            <motion.div
              key={beat}
              initial={{ opacity: 0, y: 16, filter: "blur(8px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0, y: -12, filter: "blur(8px)" }}
              transition={{ duration: 0.5 }}
              className="pointer-events-none absolute inset-x-0 bottom-[16vh] px-6 text-center"
            >
              <p className="font-sans text-[clamp(1.8rem,4vw,3.2rem)] font-semibold tracking-[-0.035em] [text-shadow:0_2px_30px_rgba(0,0,0,0.9)]">
                {beat === 0 ? "Every skill starts as one star." : "Then it goes supernova."}
              </p>
              <p className="mt-3 eyebrow text-muted">
                {beat === 0 ? "keep scrolling" : "four kinds of work, from one blast"}
              </p>
            </motion.div>
          )}
        </AnimatePresence>

        {/* the kind of work the dust has become, beside it */}
        <div className="pointer-events-none absolute inset-0 mx-auto flex max-w-shell items-center px-6 pt-16">
          <AnimatePresence mode="wait">
            {p && (
              /* a crisp swap: the old card is gone in a blink and the new one
                 slides in sharp. No blur filter: blurring a card whose panels
                 blur what is behind them smears the whole thing into a grey
                 slab for most of a second, and costs a full-card repaint. */
              <motion.div
                key={p.title}
                initial={{ opacity: 0, x: -24 }}
                animate={{ opacity: 1, x: 0, transition: { duration: 0.38, ease: [0.2, 0.7, 0.2, 1] } }}
                exit={{ opacity: 0, transition: { duration: 0.12, ease: "easeIn" } }}
                className="pointer-events-auto w-[46%] max-w-[36rem] [&_.cap-card]:bg-surface-1/80 [&_.cap-card]:backdrop-blur-md"
              >
                <PillarCard pillar={p} i={pillar} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* its count, set large under the shape */}
        <AnimatePresence mode="wait">
          {p && (
            <motion.div
              key={`n-${p.title}`}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.38 } }}
              exit={{ opacity: 0, transition: { duration: 0.12 } }}
              className="pointer-events-none absolute inset-x-0 bottom-[8vh] mx-auto flex max-w-shell items-end justify-end gap-8 px-6 text-right sm:pr-24"
            >
              <div>
                <p className="font-sans text-[clamp(3rem,6vw,5.5rem)] font-semibold leading-none tracking-[-0.05em]" style={{ color: COLOR[pillar] }}>
                  {String(p.techs.length).padStart(2, "0")}
                </p>
                <p className="mt-1 eyebrow text-muted">tools in this orbit</p>
              </div>
              <div>
                <p className="font-sans text-[clamp(3rem,6vw,5.5rem)] font-semibold leading-none tracking-[-0.05em] text-fg/90">
                  {String(p.proof.length).padStart(2, "0")}
                </p>
                <p className="mt-1 eyebrow text-muted">products shipped with it</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}

export function Capabilities() {
  const mode = useFlightMode();
  const roomy = useMedia("(min-width: 1024px) and (min-height: 700px)");
  const mounted = useMounted();
  if (mode === "fly" && roomy) return <PinnedCapabilities />;
  // The server can't know the screen, so it sends the grid; a large screen
  // swaps it for the pinned flight as soon as the page runs. Until then the
  // grid is held invisible there (globals.css, [data-provisional]), so the
  // wrong layout never shows for a frame.
  return <GridCapabilities provisional={!mounted} />;
}

function GridCapabilities({ provisional = false }: { provisional?: boolean }) {
  return (
    <section id="capabilities" data-provisional={provisional ? "" : undefined} className="scroll-mt-24 pt-16 sm:pt-24">
      <div className="mx-auto max-w-shell px-6">
        <SectionHeading index="02" label="Capabilities" title="What I" accent="build with." />

        <div className="grid gap-5 lg:grid-cols-2">
          {/* the second card of a row follows the first rather than arriving
              on the same frame: each brings thirty tiles and a demo with it */}
          {pillars.map((p, i) => (
            <Reveal key={p.title} delay={(i % 2) * 0.18} className="h-full">
              <PillarCard pillar={p} i={i} />
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
