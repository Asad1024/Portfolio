"use client";

import { onTick } from "@/lib/ticker";
import { useSyncExternalStore } from "react";

/** A value derived from the flight, re-rendering only when it changes. The
 *  flight moves every frame; a card that depends on which shape or station is
 *  in view should only hear about it when that answer flips. `read` must be
 *  stable (a module-level function). */
export function useFlightValue<T>(read: () => T, initial: T): T {
  // checked once a frame on the shared ticker; React re-renders only when the
  // answer changes (useSyncExternalStore compares snapshots itself)
  return useSyncExternalStore(onTick, read, () => initial);
}

const noop = () => () => {};

/** Whether a media query matches; false on the server and during hydration. */
export function useMedia(query: string) {
  return useSyncExternalStore(
    (on) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", on);
      return () => mq.removeEventListener("change", on);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

export { noop };
