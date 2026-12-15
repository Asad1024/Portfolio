import { projects, showcase } from "@/lib/data";
import { boxOf } from "@/lib/layout";
import {
  FIRST_PLANET,
  novaMorph,
  NOVA,
  sceneFrom,
  screensFor,
  smoothstep,
  targetFrom,
  type Chapter,
  type SceneState,
} from "@/lib/flight-math";
import { TINT } from "@/lib/tints";

export { FIRST_PLANET, novaMorph, NOVA, smoothstep, TINT };
export type { Chapter, SceneState };

/* ── the flight ─────────────────────────────────────────────────────────────
   The home page is one continuous camera move through one 3D scene (see
   components/space/universe). This module is the shared state between that
   scene and the page around it: where along the flight the visitor is, which
   body they are nearest, and a dive in progress.

   Module state rather than React state: the scene reads it every frame and the
   HUD writes it to the DOM directly, so routing it through React would
   re-render the page sixty times a second to move a number. Components that
   do need to re-render (the Descent card) subscribe to `onStop` and only hear
   about it when the nearest body actually changes.

   The flight is measured in stops, `u`:
     0          the system, framed in the hero
     1          skimming over the sun
     2 … N+1    the N project planets, in showcase order
     N+2        pulled back out, the scene fading behind the next section */

/** The planets flown past, in order. Only the showcase gets a planet; the rest
 *  of the work is listed after the flight. */
export const flightProjects = showcase.flatMap((slug) => projects.filter((p) => p.slug === slug));

export const PLANET_COUNT = flightProjects.length;
export const LAST_STOP = FIRST_PLANET + PLANET_COUNT;
export const STATIONS = 3;
const COUNTS = { planets: PLANET_COUNT, stations: STATIONS };
/** how long each pinned section is, in screens (see lib/flight-math) */
export const SCREENS = screensFor(COUNTS);

export type Dive = { slug: string; index: number; at: number; href: string };

type Listener = (stop: number) => void;

export const flight = {
  /** where the camera is along the flight, eased and damped, in stops */
  u: 0,
  /** the stop the scroll position asks for (the camera chases this) */
  target: 0,
  /** stops per second, signed, for the HUD's velocity readout */
  velocity: 0,
  /** distance from the star, in scene units */
  distance: 0,
  /** 0 while flying, rising to 1 as the scene fades behind the next section */
  exit: 0,
  /** set while the camera dives into a planet on its way to a case study */
  dive: null as Dive | null,
  /** which place the camera is in (see measureScene) */
  chapter: "system" as Chapter,
  /** supernova progress, in screens, damped */
  nova: 0,
  /** flight log progress, in stations, damped */
  log: 0,
  /** light-speed streaks, 0–1 */
  warp: 0,
  /** the portrait forming, 0–1 */
  sig: 0,
  /** the fall into the black hole, 0–1 */
  hole: 0,
  /** the nearest stop, rounded; listeners hear only when it changes */
  stop: 0,
  listeners: new Set<Listener>(),
};

export function onStop(fn: Listener) {
  flight.listeners.add(fn);
  return () => {
    flight.listeners.delete(fn);
  };
}

export function setStop(stop: number) {
  if (stop === flight.stop) return;
  flight.stop = stop;
  flight.listeners.forEach((fn) => fn(stop));
}

/** The body a stop belongs to, for the HUD. */
export function stopName(stop: number) {
  if (stop <= 0) return "The system";
  if (stop === 1) return "The sun";
  const p = flightProjects[stop - FIRST_PLANET];
  return p ? p.title : "Deep space";
}


/** The flight target from the page as it is now (see lib/layout). */
export function measureTarget(vh: number) {
  return targetFrom(boxOf("work"), window.scrollY, vh, COUNTS);
}

/* ── how big a planet is on screen ──────────────────────────────────────────
   One rule shared by the camera rig (which sets its distance from it) and the
   Descent (which puts the landing target over it): a planet's radius on
   screen is a fixed share of the viewport, capped by the width on a phone. */
export const FLIGHT_FOV = 34;

export function planetRadiusPx(w: number, h: number) {
  return w >= 768 ? Math.min(h * 0.22, w * 0.165) : Math.min(h * 0.17, w * 0.25);
}

/** camera distance from a planet, in planet radii, that gives that size */
export function planetDistance(w: number, h: number) {
  const tan = Math.tan(((FLIGHT_FOV / 2) * Math.PI) / 180);
  return (h * 0.5) / (tan * planetRadiusPx(w, h));
}

/** where on screen (0–1) a planet sits beside its card */
export const planetFrame = (w: number) => (w >= 768 ? { x: 0.68, y: 0.5 } : { x: 0.5, y: 0.3 });

/** The scene from the page as it is now (see lib/layout and lib/flight-math). */
export function measureScene(vh: number): SceneState {
  return sceneFrom(
    {
      work: boxOf("work"),
      capabilities: boxOf("capabilities"),
      experience: boxOf("experience"),
      about: boxOf("about"),
      contact: boxOf("contact"),
      portrait: !!boxOf("portrait-slot"),
    },
    window.scrollY,
    vh,
    COUNTS,
  );
}

/** where each role was, oldest first, for the flight log's instruments */
export const STATION_COORDS = [
  { lat: 25.2048, lon: 55.2708, place: "Dubai" },
  { lat: 33.6844, lon: 73.0479, place: "Islamabad" },
  { lat: 31.5204, lon: 74.3587, place: "Lahore" },
];
