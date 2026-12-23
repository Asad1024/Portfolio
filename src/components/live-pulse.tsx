"use client";

import { useEffect, useSyncExternalStore } from "react";
import { ago, getPulse, loadPulse, subscribePulse } from "@/lib/pulse";

/* ── the live pulse, shown (lib/pulse) ─────────────────────────────────────── */

const usePulse = () => useSyncExternalStore(subscribePulse, getPulse, () => null);

/** In the hero's pill: how much I've shipped today, from GitHub. Starts the
 *  pulse loading, after the page is up. */
export function TodayChip() {
  useEffect(() => {
    const go = () => setTimeout(loadPulse, 1200);
    if (document.documentElement.hasAttribute("data-booted")) go();
    else window.addEventListener("boot-complete", go, { once: true });
    // a visit that skips the hero still gets the pulse
    const late = setTimeout(loadPulse, 8000);
    return () => {
      clearTimeout(late);
      window.removeEventListener("boot-complete", go);
    };
  }, []);
  const pulse = usePulse();
  const n = pulse?.today ?? 0;
  const week = pulse?.week.reduce((a, b) => a + b, 0) ?? 0;
  if (!pulse || (!n && !week)) return null;
  return (
    <>
      <span aria-hidden className="hidden h-3 w-px bg-line md:block" />
      <span className="hidden whitespace-nowrap md:inline" title="Contributions on GitHub, live">
        {n > 0 ? (
          <>
            <span className="text-accent">{n}</span> {n === 1 ? "commit" : "commits"} today
          </>
        ) : (
          <>
            <span className="text-accent">{week}</span> commits this week
          </>
        )}
      </span>
    </>
  );
}

/** On the flight: is the product in view alive right now? */
export function LiveBadge({ slug }: { slug: string }) {
  const pulse = usePulse();
  const p = pulse?.projects[slug];
  if (!p || (!p.pushedAt && p.up === undefined)) return null;
  const parts = [p.up !== undefined ? (p.up ? `up · ${p.ms} ms` : "down") : "", p.pushedAt ? `pushed ${ago(p.pushedAt)}` : ""].filter(Boolean);
  return (
    <p className="eyebrow flex items-center gap-2 text-muted">
      <span aria-hidden className="relative flex size-1.5">
        <span className={`absolute inset-0 animate-ping rounded-full ${p.up === false ? "bg-red-400/60" : "bg-emerald-400/60"} motion-reduce:animate-none`} />
        <span className={`relative size-1.5 rounded-full ${p.up === false ? "bg-red-400" : "bg-emerald-400"}`} />
      </span>
      Live · {parts.join(" · ")}
    </p>
  );
}
