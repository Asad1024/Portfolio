"use client";

import { readStore, writeStore } from "./storage";

/* ── the sky remembers you ───────────────────────────────────────────────────
   Every visit leaves a star. What a visit was is kept in this browser only
   (localStorage; nothing is sent anywhere): when it began, how far down the
   page it went, and the furthest part of the journey it reached. The hero
   draws the visits as stars joined in the order they came, so a returning
   visitor finds their own constellation in the sky (components/visitor-sky).

   A visit is one browser session: reloading or following links inside the
   site keeps adding to the same star, never a new one. */

export type Visit = {
  /** when the visit began, ms since 1970: also the seed of where its star sits */
  t: number;
  /** how far down the home page it went, 0–1 */
  d: number;
  /** the furthest section reached */
  s: SectionKey;
};

/** the journey's sections, in order */
export const SECTIONS = ["hero", "work", "capabilities", "experience", "about", "contact", "other-side"] as const;
export type SectionKey = (typeof SECTIONS)[number];

export const SECTION_NAMES: Record<SectionKey, string> = {
  hero: "the start",
  work: "the work",
  capabilities: "the capabilities",
  experience: "the flight log",
  about: "About",
  contact: "the event horizon",
  "other-side": "the other side",
};

const KEY = "sky-visits";
const NOW_KEY = "sky-visit";
/** a sky has room for this many; the oldest fade from it after that */
const MAX = 40;

function load(): Visit[] {
  try {
    const raw = JSON.parse(readStore("local", KEY) ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((v) => v && typeof v.t === "number" && typeof v.d === "number" && SECTIONS.includes(v.s))
      .slice(-MAX);
  } catch {
    return [];
  }
}

let visits: Visit[] | null = null;
let current: Visit | null = null;
const listeners = new Set<() => void>();
let snapshot: { past: Visit[]; now: Visit | null } = { past: [], now: null };

function publish() {
  snapshot = { past: (visits ?? []).filter((v) => v !== current), now: current };
  listeners.forEach((l) => l());
}

function save() {
  if (!visits) return;
  writeStore("local", KEY, JSON.stringify(visits.slice(-MAX)));
}

/** Starts (or, inside the same session, picks up) this visit. */
function begin() {
  if (visits) return;
  visits = load();
  const t = Number(readStore("session", NOW_KEY));
  current = (t && visits.find((v) => v.t === t)) || null;
  if (!current) {
    current = { t: Date.now(), d: 0, s: "hero" };
    visits.push(current);
    writeStore("session", NOW_KEY, String(current.t));
    save();
  }
  publish();
}

/** The visit has reached this far: kept if it is further than before. */
export function reach(depth: number, section: SectionKey) {
  begin();
  if (!current) return;
  const d = Math.max(current.d, Math.min(1, Math.max(0, depth)));
  const s = SECTIONS.indexOf(section) > SECTIONS.indexOf(current.s) ? section : current.s;
  if (d - current.d < 0.01 && s === current.s) return;
  current.d = d;
  current.s = s;
  save();
  publish();
}

export function subscribe(l: () => void) {
  begin();
  listeners.add(l);
  return () => listeners.delete(l);
}

export const getVisits = () => snapshot;
const none = { past: [] as Visit[], now: null };
export const getServerVisits = () => none;
