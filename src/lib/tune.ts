"use client";

import { projects, type Project } from "./data";
import { readStore, writeStore } from "./storage";

/* ── tuned flight ────────────────────────────────────────────────────────────
   A visitor hiring for a role tunes the flight to it: pick a role, or paste a
   job description, and every project is scored by how much of what that role
   asks for it was really built with. The flight then lights the worlds that
   fit and lets the rest fall dim (space/project-planets), and the chart of all
   the work does the same (work).

   All of it runs here, in the browser, from the site's own data: no AI call,
   nothing sent anywhere, and every score can be explained by the words it
   matched. Kept for the session. */

export type Lens = { id: string; label: string; words: string[] };

export const LENSES: Lens[] = [
  { id: "ai", label: "AI engineer", words: ["ai", "openai", "llm", "rag", "embeddings", "voice", "elevenlabs", "agent", "whisper", "gpt", "prompt", "vision", "transcript", "transcribe"] },
  { id: "fullstack", label: "Full-stack", words: ["next.js", "react", "node", "nestjs", "postgres", "prisma", "api", "typescript", "stripe", "auth", "web"] },
  { id: "frontend", label: "Frontend", words: ["react", "next.js", "tailwind", "typescript", "ui", "radix", "framer", "three", "animation", "web"] },
  { id: "backend", label: "Backend", words: ["node", "nestjs", "fastapi", "python", "postgres", "mysql", "redis", "queue", "bullmq", "webhook", "api", "prisma", "docker"] },
  { id: "desktop", label: "Desktop apps", words: ["electron", "desktop", "windows", "native", "playwright", "chromium", "local"] },
  { id: "saas", label: "SaaS & payments", words: ["saas", "multi-tenant", "stripe", "billing", "rbac", "subscription", "payments", "cloud", "tenant"] },
];

/** the words in a project that a role could ask for */
function textOf(p: Project) {
  return [p.title, p.tagline, p.platform, ...p.tags, ...p.keyStack, ...p.stack, p.overview].join(" ").toLowerCase();
}
const TEXT = new Map(projects.map((p) => [p.slug, textOf(p)]));

/** every technology named anywhere in the work, for reading a job ad */
const VOCAB = (() => {
  const set = new Set<string>();
  for (const p of projects)
    for (const s of [...p.keyStack, ...p.stack]) {
      const name = s.replace(/\(.*?\)/g, "").replace(/\s+\d[\w.]*$/, "").trim().toLowerCase();
      if (name.length >= 2 && name.length <= 24) set.add(name);
    }
  for (const l of LENSES) l.words.forEach((w) => set.add(w));
  return [...set];
})();

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** the word in the text, at the start of a word (so "transcript" finds
 *  "transcripts"); whole: and at the end of one too (so "web" doesn't find
 *  "webhooks" in a job ad) */
const has = (text: string, w: string, whole = false) =>
  new RegExp(`(^|[^a-z0-9])${esc(w)}${whole ? "s?(?![a-z0-9])" : ""}`, "i").test(text);

/** The words of a job ad the work can answer to. */
export function wordsFromAd(ad: string): string[] {
  const t = ` ${ad.toLowerCase()} `;
  return VOCAB.filter((w) => w.length > 2 || w === "ai").filter((w) => has(t, w, true));
}

export type Tune = {
  label: string;
  words: string[];
  /** 0–1 per project slug: how well it fits */
  fit: Record<string, number>;
  /** the role's words each project matched, for saying why */
  why: Record<string, string[]>;
};

export function tuneTo(label: string, words: string[]): Tune | null {
  const uniq = [...new Set(words.map((w) => w.toLowerCase()))];
  if (!uniq.length) return null;
  const raw: Record<string, number> = {};
  const why: Record<string, string[]> = {};
  for (const p of projects) {
    const text = TEXT.get(p.slug) ?? "";
    why[p.slug] = uniq.filter((w) => has(text, w));
    raw[p.slug] = why[p.slug].length / uniq.length;
  }
  // the best fit reads as a full match; the rest relative to it
  const best = Math.max(...Object.values(raw), 0.0001);
  const fit: Record<string, number> = {};
  for (const k in raw) fit[k] = Math.min(1, raw[k] / best) ** 1.3;
  return { label, words: uniq, fit, why };
}

/* ── the tune in force ──────────────────────────────────────────────────── */

const KEY = "tune";
let current: Tune | null = null;
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded) return;
  loaded = true;
  try {
    const t = JSON.parse(readStore("session", KEY) ?? "null");
    if (t && typeof t.label === "string" && Array.isArray(t.words)) current = tuneTo(t.label, t.words);
  } catch {}
}

export function getTune() {
  load();
  return current;
}

export function setTune(t: Tune | null) {
  current = t;
  writeStore("session", KEY, t ? JSON.stringify({ label: t.label, words: t.words }) : null);
  listeners.forEach((l) => l());
}

export function subscribeTune(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** how lit a project's world should be: full untuned, dim if it doesn't fit */
export function tuneLight(slug: string) {
  const t = getTune();
  return t ? 0.18 + 0.82 * (t.fit[slug] ?? 0) : 1;
}
