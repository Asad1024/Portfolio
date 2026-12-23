"use client";

/* ── the live pulse, in the browser ──────────────────────────────────────────
   Fetched once a visit from api/pulse, a little after the page is up (never
   in the way of the first paint). `beat` tells a world how alive its product
   is: 1 pushed to in the last day or answering now, fading out over a week,
   0 with nothing known. */

export type PulseData = {
  at: string;
  today: number | null;
  week: number[];
  projects: Record<string, { pushedAt?: string; up?: boolean; ms?: number }>;
};

let data: PulseData | null = null;
let started = false;
const listeners = new Set<() => void>();

export function loadPulse() {
  if (started) return;
  started = true;
  fetch("/api/pulse")
    .then((r) => (r.ok ? r.json() : null))
    .then((d: PulseData | null) => {
      if (!d) return;
      data = d;
      listeners.forEach((l) => l());
    })
    .catch(() => {});
}

export const getPulse = () => data;
export function subscribePulse(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

const DAY = 864e5;

/** how alive a project is right now, 0–1 */
export function beat(slug: string): number {
  const p = data?.projects[slug];
  if (!p) return 0;
  let b = p.up ? 0.75 : 0;
  if (p.pushedAt) {
    const age = (Date.now() - Date.parse(p.pushedAt)) / DAY;
    b = Math.max(b, age <= 1 ? 1 : Math.max(0, 1 - (age - 1) / 6));
  }
  return b;
}

/** "pushed 3h ago", "pushed 2d ago" */
export function ago(iso?: string) {
  if (!iso) return "";
  const h = (Date.now() - Date.parse(iso)) / 36e5;
  if (h < 1) return "just now";
  if (h < 24) return `${Math.round(h)}h ago`;
  return `${Math.round(h / 24)}d ago`;
}
