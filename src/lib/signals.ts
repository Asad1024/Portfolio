import { readStore, writeStore } from "@/lib/storage";

/* ── hidden signals ─────────────────────────────────────────────────────────
   Seven secrets hidden around the site. Finding one says so in a toast and
   moves the counter; finding all seven unlocks Mission Control. Kept in
   localStorage, so a visitor who comes back keeps what they found. */

export type SignalId = "horizon" | "comet" | "sun" | "warp" | "konami" | "shell" | "ask";

export const SIGNALS: { id: SignalId; name: string; how: string }[] = [
  { id: "sun", name: "Held the sun", how: "Press and hold the star in the hero for three seconds." },
  { id: "comet", name: "Caught a comet", how: "One crosses the sky now and then. Click it." },
  { id: "warp", name: "Jumped to light speed", how: "Type warp, anywhere." },
  { id: "shell", name: "Opened the shell", how: "Press ` and run any command." },
  { id: "konami", name: "Entered the old code", how: "↑ ↑ ↓ ↓ ← → ← → B A" },
  { id: "ask", name: "Asked the system", how: "Ask the assistant anything." },
  { id: "horizon", name: "Crossed the event horizon", how: "Fall all the way to the end." },
];

export const FOUND_EVENT = "signal-found";
export type FoundDetail = { id: SignalId; count: number };

const KEY = "signals";

export function found(): Set<SignalId> {
  try {
    const raw = readStore("local", KEY);
    return new Set(raw ? (JSON.parse(raw) as SignalId[]) : []);
  } catch {
    return new Set();
  }
}

/** Mark a signal found. Only the first time announces it. */
export function signal(id: SignalId) {
  if (typeof window === "undefined") return;
  const have = found();
  if (have.has(id)) return;
  have.add(id);
  try {
    writeStore("local", KEY, JSON.stringify([...have]));
  } catch {}
  window.dispatchEvent(new CustomEvent<FoundDetail>(FOUND_EVENT, { detail: { id, count: have.size } }));
}
