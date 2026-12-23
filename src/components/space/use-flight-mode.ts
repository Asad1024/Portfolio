"use client";

import { useSyncExternalStore } from "react";

/* Whether the home page flies. Two things ground it: a visitor who has asked
   for reduced motion, and a browser with no WebGL to fly with. Both get the
   same page, laid flat: the system stays in the hero and the work is the
   showcase stage rather than a flight. A third grounds it later: the 3D
   scene crashing, or the GPU dropping its context (see groundFlight).

   "fly" on the server and on hydration, because that is what nearly every
   visitor gets, and the Descent's height is part of the first paint. */

type Mode = "fly" | "still";

/* Whether the browser has WebGL at all, read from its API rather than by
   opening a context to try: a context is the costliest thing a page can ask
   the graphics card for (the first one wakes the GPU process, and on a
   laptop with two graphics chips this probe asked for the other chip than
   the scene's, so it could switch GPUs twice), and that probe alone held
   the page for up to 0.8s on load. A browser that has the API but still
   can't make a context fails in the scene itself, which grounds the flight
   (SceneBoundary), so the page ends up the same. */
let webgl: boolean | null = null;
function hasWebGL() {
  if (webgl === null) webgl = typeof window.WebGL2RenderingContext !== "undefined" || typeof window.WebGLRenderingContext !== "undefined";
  return webgl;
}

const query = "(prefers-reduced-motion: reduce)";

const GROUNDED = "flight-grounded";

/** Lay the page flat for the rest of the visit: the scene failed, so the
 *  page carries on as it would without WebGL rather than as a blank sky. */
export function groundFlight() {
  if (webgl === false) return;
  webgl = false;
  window.dispatchEvent(new Event(GROUNDED));
}

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(query);
  mq.addEventListener("change", onChange);
  window.addEventListener(GROUNDED, onChange);
  return () => {
    mq.removeEventListener("change", onChange);
    window.removeEventListener(GROUNDED, onChange);
  };
}

const snapshot = (): Mode => (window.matchMedia(query).matches || !hasWebGL() ? "still" : "fly");

export function useFlightMode(): Mode {
  return useSyncExternalStore(subscribe, snapshot, () => "fly");
}

const noop = () => () => {};

/** True once the page is running in the browser (false on the server and
 *  during hydration), for things that portal into the document. */
export function useMounted() {
  return useSyncExternalStore(noop, () => true, () => false);
}
