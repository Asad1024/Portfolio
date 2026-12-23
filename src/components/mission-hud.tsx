"use client";

import { onTick } from "@/lib/ticker";
import { boxOf } from "@/lib/layout";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { sound } from "@/lib/sound";
import { flight, flightProjects, novaMorph, stopName, FIRST_PLANET, TINT } from "@/lib/flight";
import { experience, pillars } from "@/lib/data";

const PILLAR_NAMES = pillars.map((p) => `${p.title} ${p.accent}`);
const STATION_NAMES = experience.map((e) => e.company);
import { useFlightMode, useMounted } from "./space/use-flight-mode";
import { readStore } from "@/lib/storage";

/* ── mission HUD ────────────────────────────────────────────────────────────
   Thin instrument readouts at the edges of the screen while the home page
   flies: what the camera is approaching, how far it is from the star and how
   fast it is going, plus a rail of every stop that doubles as navigation, and
   a way to skip the ride altogether.

   Written straight to the DOM from its own animation frame: the numbers
   change every frame, and React has nothing to add to that. */

const STOPS = [
  { id: "top", name: "The system", tint: "#22d3ee" },
  ...flightProjects.map((p) => ({ id: `stop-${p.slug}`, name: p.title, tint: TINT[p.slug] ?? "#22d3ee" })),
];

function go(id: string) {
  if (id === "top") window.scrollTo({ top: 0, behavior: "smooth" });
  else window.dispatchEvent(new CustomEvent("scroll-to", { detail: `#${id}` }));
}

export function MissionHud() {
  const mode = useFlightMode();
  const layer = useMounted() ? document.body : null;

  const root = useRef<HTMLDivElement>(null);
  const state = useRef<HTMLSpanElement>(null);
  const name = useRef<HTMLSpanElement>(null);
  const dist = useRef<HTMLSpanElement>(null);
  const vel = useRef<HTMLSpanElement>(null);
  const rail = useRef<HTMLOListElement>(null);

  useEffect(() => {
    if (mode !== "fly") return;
    let frame = 0;
    let booted = false;
    let last = { name: "", state: "", stop: -1 };
    const tick = () => {
      if (frame++ % 20 === 0) {
        try {
          booted = readStore("session", "booted") === "1";
        } catch {
          booted = true;
        }
      }
      const el = root.current;
      if (!el) return;
      // in About the page flows normally and the readout would sit over the
      // text; the portrait says where you are without it
      // on the hero it would crowd the headline and the stats: it fades in
      // once the visitor is past the opening screen and the flight begins
      const pastHero = Math.min(1, Math.max(0, (window.scrollY - window.innerHeight * 0.45) / (window.innerHeight * 0.3)));
      // once a capability's card is up it says what the readout would, and
      // sits where the readout does: the readout steps aside
      const carded = flight.chapter === "supernova" && novaMorph(flight.nova) >= 0.6;
      // and once the chart of every project rises up under the end of the
      // flight, the readout would sit on its first cards
      // from the shared layout cache: a getBoundingClientRect here would
      // force a layout every frame
      const chart = boxOf("all-work")?.top ?? Infinity;
      const charted = chart < window.innerHeight * 0.92 && chart > -window.innerHeight * 3;
      // and past the event horizon, the far side's headline rises into the
      // corner the readout holds
      const across = (boxOf("other-side")?.top ?? Infinity) < window.innerHeight * 0.92;
      const shown =
        booted && !flight.dive && flight.chapter !== "signal" && !carded && !charted && !across
          ? (1 - flight.exit) * pastHero
          : 0;
      el.style.opacity = String(shown);
      el.style.visibility = shown < 0.01 ? "hidden" : "visible";
      if (shown < 0.01) return;

      const u = flight.u;
      const stop = Math.round(u);
      const settled = Math.abs(u - stop) < 0.04 && Math.abs(flight.velocity) < 0.05;
      let label = stop >= FIRST_PLANET && settled ? "In orbit" : u < 0.04 ? "Holding" : "Approaching";
      let n = stopName(stop);
      if (flight.warp > 0.35) {
        label = "Light speed";
        n = "In transit";
      } else if (flight.chapter === "supernova") {
        const m = novaMorph(flight.nova);
        label = flight.nova < 0.25 ? "Unstable star" : m < 0.6 ? "Supernova" : "Forming";
        n = m < 0.6 ? "Supernova" : PILLAR_NAMES[Math.min(3, Math.round(m) - 1)];
      } else if (flight.chapter === "signal") {
        label = flight.sig < 0.95 ? "Acquiring signal" : "Signal acquired";
        n = "Asad Shah";
      } else if (flight.chapter === "horizon") {
        label = flight.hole < 0.4 ? "Holding off" : "Crossing";
        n = "Event horizon";
      } else if (flight.chapter === "log") {
        label = "Flight log";
        n = flight.log < -0.5 ? "UAE · Pakistan" : STATION_NAMES[Math.min(STATION_NAMES.length - 1, Math.max(0, Math.round(flight.log)))];
      }
      if (n !== last.name && name.current) {
        name.current.textContent = n;
        // a soft bell each time the camera reaches somewhere new
        if (last.name && label !== "Light speed") sound.ping(n);
      }
      if (label !== last.state && state.current) state.current.textContent = label;
      if (dist.current) dist.current.textContent = (flight.distance / 5).toFixed(2);
      if (vel.current)
        vel.current.textContent = Math.round(
          flight.warp > 0.02 ? flight.warp * 299792 : Math.abs(flight.velocity) * 41000,
        ).toLocaleString("en-US");

      // the rail: which stop is lit
      const railIndex = stop < FIRST_PLANET ? 0 : stop - FIRST_PLANET + 1;
      if (railIndex !== last.stop && rail.current) {
        [...rail.current.children].forEach((li, i) => li.toggleAttribute("data-on", i === railIndex));
        const tint = STOPS[Math.min(railIndex, STOPS.length - 1)]?.tint ?? "#22d3ee";
        el.style.setProperty("--hud", tint);
      }
      last = { name: n, state: label, stop: railIndex };
    };
    return onTick(tick);
  }, [mode]);

  if (mode !== "fly" || !layer) return null;

  return createPortal(
    <div
      ref={root}
      className="hud pointer-events-none fixed inset-0 z-40 opacity-0 transition-opacity duration-500"
      style={{ ["--hud" as string]: "#22d3ee" }}
    >
      {/* readout, bottom left */}
      <div className="absolute bottom-5 left-5 hidden font-mono text-label uppercase tracking-[0.16em] text-fg/70 sm:block md:bottom-7 md:left-7">
        <div>
        <p className="flex items-center gap-2">
          <span className="relative flex size-1.5">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-[var(--hud)] opacity-60" />
            <span className="relative inline-flex size-1.5 rounded-full bg-[var(--hud)]" />
          </span>
          <span ref={state}>Holding</span>
        </p>
        <p className="mt-1 font-sans text-base font-semibold normal-case tracking-tight text-fg">
          <span ref={name}>The system</span>
        </p>
        <p className="mt-1.5 flex gap-4 tabular-nums text-fg/55">
          <span>
            dist <span ref={dist} className="text-fg/85">0.00</span> au
          </span>
          <span>
            vel <span ref={vel} className="text-fg/85">0</span> km/s
          </span>
        </p>
        </div>
      </div>

      {/* the stop rail, right edge */}
      <nav aria-label="Flight stops" className="absolute right-4 top-1/2 hidden -translate-y-1/2 lg:block">
        <ol ref={rail} className="flex flex-col items-end gap-2.5">
          {STOPS.map((s) => (
            <li key={s.id} className="hud-stop group" style={{ ["--c" as string]: s.tint }}>
              <button
                type="button"
                onClick={() => go(s.id)}
                className="pointer-events-auto flex items-center gap-2.5 py-0.5"
                aria-label={`Fly to ${s.name}`}
              >
                <span className="hud-label font-mono text-micro uppercase tracking-[0.16em] text-fg/0 transition-colors duration-300 group-hover:text-fg/80">
                  {s.name}
                </span>
                <span className="hud-dot block h-px w-3 bg-fg/30 transition-all duration-500" />
              </button>
            </li>
          ))}
        </ol>
      </nav>
    </div>,
    layer,
  );
}
