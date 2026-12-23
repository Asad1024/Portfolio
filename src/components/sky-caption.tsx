"use client";

import { useSyncExternalStore } from "react";
import { visitorPlace } from "@/lib/sky";

/* One quiet line under the hero: the stars behind the page are the real ones
   over the visitor's own city, right now (lib/sky, space/starfield). Drawn in
   the browser only: the server can't know the visitor's clock. */

const noop = () => () => {};

export function SkyCaption({ className = "" }: { className?: string }) {
  const city = useSyncExternalStore(noop, () => visitorPlace().city, () => "");
  if (!city) return null;
  return (
    <p className={`eyebrow text-muted/80 ${className}`}>
      <span aria-hidden className="mr-2 text-accent">✦</span>
      The real sky above {city}, right now
    </p>
  );
}
