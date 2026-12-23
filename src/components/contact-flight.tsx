"use client";

import { onTick } from "@/lib/ticker";
import { YourStar } from "./visitor-sky";
import { Swallowed } from "./swallowed";
import { useEffect, useRef } from "react";
import { flight, SCREENS } from "@/lib/flight";
import { ContactLinks } from "./contact";
import { SiteFooter } from "./site-footer";
import { useFlightMode } from "./space/use-flight-mode";
import { signal } from "@/lib/signals";

/* ── Contact, flown ─────────────────────────────────────────────────────────
   The end of the flight. The section is pinned in front of a black hole (see
   space/black-hole): the invitation stands over it and every way to reach me
   sits on its edge. Scrolling on, the words fall away and the camera falls
   in; at the bottom of the fall the light closes over and the page carries
   on, quietly, on the other side: the same links, the contribution graph and
   the footer, still in the night.

   Words are faded straight from the frame loop (they follow the fall, which
   moves every frame) rather than through React. */

/* The plain Contact and the contribution graph are server components (the
   graph fetches from GitHub), so the page renders them and hands them in. */
export function ContactSection({ still, graph }: { still: React.ReactNode; graph: React.ReactNode }) {
  const mode = useFlightMode();
  if (mode === "still") return <>{still}</>;
  return (
    <>
      <Horizon />
      <OtherSide graph={graph} />
    </>
  );
}

function Horizon() {
  const words = useRef<HTMLDivElement>(null);
  const white = useRef<HTMLDivElement>(null);
  const links = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let shown = NaN;
    const tick = () => {
      const k = flight.chapter === "horizon" ? flight.hole : 0;
      if (k === shown) return; // nothing has moved: nothing to restyle
      shown = k;
      if (words.current) {
        const fade = Math.max(0, 1 - Math.max(0, k - 0.3) / 0.25);
        words.current.style.opacity = String(fade);
        words.current.style.transform = `scale(${1 + Math.max(0, k - 0.3) * 0.6})`;
        words.current.style.pointerEvents = fade < 0.5 ? "none" : "";
      }
      /* The ways to reach me don't go with the headline: they are what the
         visitor came here for, so they stay sharp and pressable through the
         fall and only give way at the very end, as the far side comes up. */
      if (links.current) {
        const keep = Math.max(0, 1 - Math.max(0, k - 0.85) / 0.12);
        links.current.style.opacity = String(keep);
        links.current.style.pointerEvents = keep < 0.5 ? "none" : "";
      }
      if (white.current) white.current.style.opacity = String(Math.max(0, (k - 0.86) / 0.14));
    };
    return onTick(tick);
  }, []);

  return (
    <section id="contact" data-pinned="1" aria-label="Contact" className="relative" style={{ height: `${SCREENS.contact * 100}svh` }}>
      <div className="sticky top-0 h-svh overflow-hidden">
        {/* the journey so far, pulled into the hole after the camera */}
        <Swallowed />
        <div ref={words} className="absolute inset-0 origin-[50%_40%]">
          <div className="absolute inset-x-0 top-[12vh] mx-auto max-w-shell px-6 text-center sm:top-[13vh]">
            <p className="flex items-center justify-center gap-3 eyebrow">
              <span className="text-accent">05</span>
              <span aria-hidden className="h-px w-8 bg-accent/50" />
              <span className="text-muted">Event horizon</span>
            </p>
            <h2 className="h-display mx-auto mt-5 max-w-4xl [text-shadow:0_4px_40px_rgba(0,0,0,0.9)]">
              Let&apos;s build something <span className="text-accent text-glow">worth shipping.</span>
            </h2>
          </div>
        </div>
        {/* every way to reach me, on the edge of the hole */}
        <div ref={links} className="absolute inset-x-0 bottom-[10vh] mx-auto flex max-w-shell flex-col items-center px-6 text-center">
          <p className="hidden max-w-xl text-base leading-relaxed text-fg/75 [text-shadow:0_2px_20px_rgba(0,0,0,0.95)] sm:block">
            Open to full-time roles and freelance builds. Tell me what you&apos;re making and where it needs to go.
          </p>
          <ContactLinks className="mt-6 justify-center gap-2 sm:gap-3 [&_.btn]:btn-sm sm:[&_.btn]:btn-lg" />
          <p className="mt-6 eyebrow text-muted">keep scrolling to cross</p>
        </div>
        {/* the far side of the fall: the night again, a last glow of the disc fading out */}
        <div
          ref={white}
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-0"
          style={{ background: "radial-gradient(60% 50% at 50% 45%, color-mix(in oklab, var(--accent) 14%, var(--bg)), var(--bg) 70%)" }}
        />
      </div>
    </section>
  );
}

function OtherSide({ graph }: { graph: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  // getting here at all is one of the hidden signals
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && signal("horizon"), { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <section ref={ref} id="other-side" className="relative z-[1] bg-bg text-fg">
      {/* a soft glow where the fall came out. It rises from nothing at the
          section's top edge: starting at full strength there, it met the end
          of the fall's own glow in a hard line across the screen */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[40rem] bg-[radial-gradient(55%_60%_at_50%_22%,color-mix(in_oklab,var(--accent)_10%,transparent),transparent_70%)] [mask-image:linear-gradient(to_bottom,transparent,black_35%)]"
      />
      <div className="relative mx-auto max-w-shell px-6 pb-6 pt-24 sm:pt-28">
        <p className="eyebrow text-accent/80">You crossed the event horizon</p>
        <h2 className="h-section mt-5 max-w-3xl text-fg">
          On this side it&apos;s quiet. <span className="text-fg/55">Just you, me, and the thing you want to build.</span>
        </h2>
        {/* what this visit leaves behind: a star in the hero's sky */}
        <YourStar />
        {/* the ways to reach me were on the horizon a moment ago, and the
            footer below lists them all: not a third time here */}
        {graph}
        <SiteFooter />
      </div>
    </section>
  );
}
