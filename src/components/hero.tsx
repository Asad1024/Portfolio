"use client";

import Link from "next/link";
import { SkyCaption } from "./sky-caption";
import { TodayChip } from "./live-pulse";
import { TuneButton } from "./tune-flight";
import { VisitorSky } from "./visitor-sky";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { Magnetic } from "./magnetic";
import Image from "next/image";
import { profile, projects } from "@/lib/data";
import { routeVeil } from "@/lib/route-veil";
import { ArrowRight } from "lucide-react";
import { useFlightMode, useMounted } from "./space/use-flight-mode";
import { signal } from "@/lib/signals";
import { SceneBoundary } from "./space/scene-boundary";
import { readStore, writeStore } from "@/lib/storage";

/* The home page's one 3D scene (see space/universe). The hero owns it because
   the hero knows when the page is ready, but it is drawn into a fixed layer
   behind every section rather than into the hero, so the camera can carry
   the system down the page. Client-only and lazily chunked: three and drei
   must never land in the first-paint bundle. */
const Universe = dynamic(() => import("./space/universe"), { ssr: false });

/* Entrance is CSS-transition driven rather than animated in JS: a throttled
   tab starves requestAnimationFrame, which would leave the hero stranded at
   opacity 0 — the worst possible failure for the first thing anyone sees. */
// hero-in: shown as it is when the page never runs (globals.css)
const BASE = "hero-in transition-[opacity,transform] duration-700 ease-out";

/* Whether the first-visit loader has finished is not really component state —
   it is a fact about the session that the preloader writes down and then
   announces. Reading it through a store keeps one source of truth (the flag,
   not a copy of it), lets the server and the first paint agree on "not yet"
   without a hydration mismatch, and means a visitor who has already booted
   this session does not spend a render pretending otherwise. The preloader
   sets the key before it dispatches, so the snapshot taken on the event is
   always the settled one. */
function subscribeToBoot(onChange: () => void) {
  window.addEventListener("boot-complete", onChange);
  return () => window.removeEventListener("boot-complete", onChange);
}

const hasBooted = () => readStore("session", "booted") === "1";
/* Whether this visit came in through the intro film. Latched: it stays true
   after the film ends, which is when it matters. The film's name of light
   lands on the hero's, glyph for glyph (see preloader), so the hero's name is
   already there, readable and still, when the film lifts. */
let filmSeen = false;
const cameThroughFilm = () => (filmSeen ||= !hasBooted());

/* After the film the hero arrives in steps rather than all on one frame: the
   name lights up and the text slides in first, the star ignites and
   flings the planets out a beat later, and the page's sky fades in last
   (see space/starfield). Firing all of it together is what made the
   hand-over stutter. */
const LAUNCH_AFTER_MS = 350;

/* The name arrives clean: it rises into focus as the page paints (a CSS
   animation, so it runs before any script and the name is never held back), and when the hero takes over from the intro
   film or the curtain, one sweep of light passes across it. Its letters never
   change and it never changes size, so nothing laid out around it moves, and
   pointing at it does nothing. With less motion asked for, it is simply
   there. */
function HeroName({ lit, late }: { lit: boolean; late: boolean }) {
  return (
    <span className="hero-name relative inline-block">
      <span className="hero-name-ink">Asad Shah</span>
      {/* through the film, its own name is still gliding onto this one when
          the page is told: the light waits until it has landed */}
      <span aria-hidden className={`hero-name-sheen ${lit ? "is-lit" : ""}`} style={late ? { animationDelay: "1.05s" } : undefined}>
        Asad Shah
      </span>
    </span>
  );
}

export function Hero() {
  // The name only lights up once BOTH curtains are gone: the
  // first-visit preloader and the route-transition veil.
  const bootDone = useSyncExternalStore(subscribeToBoot, hasBooted, () => false);
  // Coming through the intro film, the film's light lands on the name in
  // this exact spot, so here it is already readable and in place, and a
  // a sweep of light passes over it as it takes over (false on the server)
  const viaFilm = useSyncExternalStore(subscribeToBoot, cameThroughFilm, () => false);
  // the same when arriving from another page: the route veil is over the
  // hero as it mounts, and the name lights up as the veil lifts. On a plain
  // load nothing covers it, so it stays readable and the light passes over it.
  const [underVeil] = useState(() => routeVeil.navigated);
  const [revealed, setRevealed] = useState(false);
  const mode = useFlightMode();
  // the scene's layer lives in the layout; it exists once the page has mounted
  const layer = useMounted() ? document.getElementById("universe-root") : null;

  /* Holding the star for three seconds makes it flare: one of the hidden
     signals. A ring fills under the pointer while it is held. */
  const [holding, setHolding] = useState(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const release = () => {
    clearTimeout(holdTimer.current);
    setHolding(false);
  };
  const press = () => {
    setHolding(true);
    holdTimer.current = setTimeout(() => {
      window.dispatchEvent(new CustomEvent("sun-flare"));
      signal("sun");
      setHolding(false);
    }, 3000);
  };
  const [launched, setLaunched] = useState(false);
  /* The intro film wakes the scene while its name holds still on the dark,
     before the hand-over: the first frames of a scene that has been held
     are the slow ones (its textures go up to the graphics card), and there
     they are never seen, where at the hand-over they stuttered the launch. */
  const [woken, setWoken] = useState(false);
  useEffect(() => {
    const wake = () => setWoken(true);
    window.addEventListener("scene-wake", wake, { once: true });
    return () => window.removeEventListener("scene-wake", wake);
  }, []);
  /* Whether the 3D scene has drawn a frame. Until it has, its column stays
     clear, so the system fades in whole instead of the canvas appearing
     blank and then popping full. Arriving from another page, the route veil
     waits for it as well (routeVeil.pending), so the curtain never opens on
     a scene still starting up. */
  const [sceneDrawn, setSceneDrawn] = useState(false);
  const sceneWait = useRef<() => void>(() => {});
  const sectionRef = useRef<HTMLElement>(null);
  const ready = bootDone && revealed;

  useEffect(() => {
    if (!underVeil) return;
    let done = () => {};
    routeVeil.pending.push(
      new Promise<void>((resolve) => {
        done = resolve;
      }),
    );
    sceneWait.current = done;
    /* Each wait is settled by its own effect. Sharing one resolver let a
       second run (React re-runs effects in development) replace the first,
       which then never settled and held the veil to its full backstop. */
    return () => done();
  }, [underVeil]);
  // without WebGL no frame is ever drawn: show the flat fallback after a while
  useEffect(() => {
    const id = setTimeout(() => setSceneDrawn(true), 2500);
    return () => clearTimeout(id);
  }, []);
  const onSceneReady = useCallback(() => {
    setSceneDrawn(true);
    sceneWait.current();
    // the intro film holds its first beat until the scene has been built
    // (its shaders compiled), so that work never stalls the film mid-flight
    window.dispatchEvent(new CustomEvent("scene-ready"));
  }, []);

  useEffect(() => {
    if (!ready) return;
    const id = setTimeout(() => setLaunched(true), LAUNCH_AFTER_MS);
    return () => clearTimeout(id);
  }, [ready]);

  useEffect(() => {
    const onRevealed = () => setRevealed(true);
    window.addEventListener("route-revealed", onRevealed);

    /* Never let a missed event leave the hero invisible. It writes the flag
       and announces it rather than flipping a local copy, so the failsafe and
       the loader leave the session in exactly the same state. */
    const failsafe = setTimeout(() => {
      writeStore("session", "booted", "1");
      window.dispatchEvent(new CustomEvent("boot-complete"));
      setRevealed(true);
      // longer than the whole intro film: firing inside it launched the planets
      // behind the film, where nobody could see them
    }, 15000);

    return () => {
      window.removeEventListener("route-revealed", onRevealed);
      clearTimeout(failsafe);
    };
  }, []);

  const rise = ready ? "translate-y-0 opacity-100" : "translate-y-10 opacity-0";
  const fade = ready ? "opacity-100" : "opacity-0";
  /* The name moves in but never fades up from nothing. It is the largest
     thing on the first screen, and browsers only count a page as painted once
     that is visible — held at opacity 0 behind the intro it read as a
     five-second paint on a phone. The intro curtain and the decrypt already
     hide it and bring it on; the slide is all the entrance it needs. */
  const lift = ready || viaFilm ? "translate-y-0" : "translate-y-10";
  const at = (ms: number) => ({ transitionDelay: `${ms}ms` });

  return (
    <section
      ref={sectionRef}
      className="relative flex min-h-[92svh] flex-col overflow-hidden md:min-h-[84vh] md:flex-row md:items-center"
    >
      {/* The system owns the right half on desktop and its own block under
          the buttons on a phone — never the same pixels as the type. On a
          phone it used to be laid over the bottom 44% of the hero, which
          started above the buttons: the outer orbit ran behind "Get in touch"
          and the whole system was squeezed into a strip. It now sits in the
          flow after the text, in a near-square box the camera is framed for.

          Inset from the right edge rather than flush to it. Flush put a hard
          viewport edge on one side of the system and a gap to the type on the
          other, which read as lopsided margins.

          Capped at 907px. As a bare percentage the system kept growing with
          the window, so the layout inside it was only ever right at one width
          — every crowding decision has to be made against a fixed box, and
          this is that box.

          No edge mask and no post-processing pass, so the canvas is genuinely
          transparent and the page's own starfield and nebula read straight
          through it. */}
      {/* The system's slot: the right half on desktop, its own block under
          the buttons on a phone. Nothing is drawn in it; the universe behind
          the page measures it and frames the system into it, then holds the
          system on screen as the hero text scrolls away and flies the camera
          down into it. The ignition plays here, where the system appears. */}
      <div
        id="system-slot"
        aria-hidden
        onPointerDown={press}
        onPointerUp={release}
        onPointerLeave={release}
        onPointerCancel={release}
        className="relative order-last mb-6 h-[min(100vw,26rem)] w-full shrink-0 md:absolute md:inset-y-0 md:right-[2.5%] md:order-none md:mb-0 md:h-full md:w-[52%] md:max-w-[907px]"
      >
        {holding && (
          <span className="hold-ring pointer-events-none absolute left-1/2 top-1/2 size-40 -translate-x-1/2 -translate-y-1/2 rounded-full" />
        )}
      </div>
      {layer &&
        createPortal(
          <SceneBoundary>
            <Universe
              held={!bootDone && !woken}
              launched={launched}
              // under the film the scene is already up (drawn once, then
              // still): the film's sun comes to rest on its star, and when
              // the film lifts the star is there rather than fading in late
              shown={(ready || viaFilm) && sceneDrawn}
              still={mode === "still"}
              onReady={onSceneReady}
            />
          </SceneBoundary>,
          layer,
        )}

      {/* the visitor's own stars, from earlier visits (see visitor-sky) */}
      <VisitorSky shown={ready} />

      <div className="relative z-10 mx-auto w-full max-w-shell px-6 pb-2 pt-20 md:pb-16 md:pt-32">
        <div className="md:max-w-[50%]">
          <p
            className={`${BASE} ${fade} inline-flex items-center gap-2.5 rounded-full border border-line bg-bg/70 py-1 pl-1 pr-4 font-sans text-xs tracking-wide text-muted`}
            style={at(0)}
          >
            {profile.photo && (
              <Image
                src={profile.photo}
                alt=""
                width={32}
                height={32}
                loading="eager"
                className="size-8 rounded-full border border-accent/40 object-cover object-top"
              />
            )}
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-accent opacity-60" />
              <span className="relative inline-flex size-2 rounded-full bg-accent" />
            </span>
            <span className="whitespace-nowrap">Available for work</span>
            <span aria-hidden className="hidden h-3 w-px bg-line sm:block" />
            <span className="hidden whitespace-nowrap sm:inline">Lahore, remote-first</span>
            {/* live from GitHub: what shipped today */}
            <TodayChip />
          </p>

          <h1 className="mt-7 select-none md:mt-10 font-sans font-semibold leading-[0.95] tracking-[-0.05em]">
            {/* The name is drawn twice (the ink, and a sweep of light over it)
                so the drawn copies are hidden from screen readers, which get
                the plain words once. */}
            <span className="sr-only">Asad Shah, full-stack developer shipping AI products end to end.</span>
            <span
              id="hero-name"
              aria-hidden
              className={`${BASE} ${lift} block text-[clamp(3.5rem,8.1vw,6.9rem)] text-glow`}
              style={at(150)}
            >
              <HeroName lit={ready} late={viaFilm} />
            </span>
            <span
              aria-hidden
              className={`${BASE} ${rise} mt-6 block text-[clamp(1.55rem,3.2vw,2.55rem)] md:mt-10 font-medium leading-[1.15] tracking-[-0.03em] text-fg/85`}
              style={at(320)}
            >
              Full-stack developer shipping{" "}
              <span className="whitespace-nowrap text-accent">
                AI products
              </span>{" "}
              end to end.
            </span>
          </h1>

          <div
            className={`${BASE} ${rise} mt-9 flex flex-wrap items-center gap-3 md:mt-14`}
            style={at(640)}
          >
            <Magnetic>
              <Link
                href="/#work"
                className="btn btn-solid btn-md group sm:btn-lg"
              >
                View selected work
                <ArrowRight aria-hidden className="size-4 transition-transform duration-300" />
              </Link>
            </Magnetic>
            <Magnetic>
              <Link
                href="/#contact"
                className="btn btn-ghost btn-md sm:btn-lg"
              >
                Get in touch
              </Link>
            </Magnetic>
          </div>
          {/* for a visitor hiring: light only the work that fits their role */}
          <div className={`${BASE} ${fade} mt-5 flex flex-col gap-2`} style={at(700)}>
            <TuneButton />
            {/* the stars behind the page are the visitor's own */}
            <SkyCaption />
          </div>

          <dl
            className={`${BASE} ${fade} mt-16 hidden flex-wrap gap-x-10 gap-y-4 sm:flex`}
            style={at(800)}
          >
            {[
              [String(projects.length), "products shipped"],
              ["5", "live AI platforms"],
              ["3+", "years in production"],
            ].map(([v, k]) => (
              <div key={k} className="flex flex-col-reverse">
                <dt className="mt-0.5 font-sans text-note text-muted">{k}</dt>
                <dd className="font-sans text-[1.75rem] font-semibold tracking-tight text-fg">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

    </section>
  );
}
