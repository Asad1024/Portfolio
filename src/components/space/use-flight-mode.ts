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

let webgl: boolean | null = null;
function hasWebGL() {
  if (webgl === null) {
    try {
      const c = document.createElement("canvas");
      const gl = c.getContext("webgl2") || c.getContext("webgl");
      webgl = !!gl;
      // a probe, not a renderer: hand the context straight back (browsers
      // cap how many may be alive at once)
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      webgl = false;
    }
  }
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
