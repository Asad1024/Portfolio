"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { projects } from "@/lib/data";
import { TINT } from "@/lib/flight";
import { LENSES, getTune, setTune, subscribeTune, tuneTo, wordsFromAd, type Tune } from "@/lib/tune";
import { useScrollLock } from "@/lib/use-scroll-lock";

/* ── tune the flight ─────────────────────────────────────────────────────────
   "Hiring for a role?": pick one, or paste the job ad, see which of the work
   fits and why, then fly it with only those worlds lit (lib/tune). */

export const useTune = () => useSyncExternalStore(subscribeTune, getTune, () => null);

const pct = (v: number) => `${Math.round(v * 100)}%`;

export function TuneButton({ className = "" }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const tune = useTune();
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`group inline-flex items-center gap-2 font-sans text-sm text-muted transition-colors hover:text-fg ${className}`}
      >
        <span aria-hidden className="relative flex size-2">
          <span className="absolute inset-0 animate-ping rounded-full bg-accent/60 motion-reduce:animate-none" />
          <span className="relative size-2 rounded-full bg-accent" />
        </span>
        {tune ? (
          <>
            Flight tuned to <span className="text-accent">{tune.label}</span>
            <span className="text-muted/70 underline underline-offset-4 group-hover:text-fg">change</span>
          </>
        ) : (
          <>
            Hiring? <span className="text-fg underline decoration-accent/40 underline-offset-4">Tune the flight to your role</span>
          </>
        )}
      </button>
      {open && <TuneDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function TuneDialog({ onClose }: { onClose: () => void }) {
  useScrollLock(true);
  const [draft, setDraft] = useState<Tune | null>(getTune());
  const [ad, setAd] = useState("");
  const [note, setNote] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const readAd = () => {
    const words = wordsFromAd(ad);
    const t = tuneTo("your role", words);
    if (!t) return setNote("I couldn't find any stack or skills in that text. Try pasting the requirements part.");
    setNote(`Read ${words.length} skills from the ad: ${words.slice(0, 10).join(", ")}${words.length > 10 ? "…" : ""}`);
    setDraft(t);
  };

  const ranked = draft ? [...projects].sort((a, b) => (draft.fit[b.slug] ?? 0) - (draft.fit[a.slug] ?? 0)) : [];

  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-end justify-center bg-black/70 p-3 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tune-title"
        tabIndex={-1}
        data-lenis-prevent
        onClick={(e) => e.stopPropagation()}
        className="max-h-[88svh] w-full max-w-xl overflow-y-auto rounded-2xl border border-line bg-bg/95 p-5 text-fg shadow-2xl outline-none sm:p-7"
      >
        <p className="eyebrow text-accent">Tuned flight</p>
        <h2 id="tune-title" className="mt-2 text-2xl font-semibold tracking-tight">
          What are you hiring for?
        </h2>
        <p className="mt-1 text-sm text-muted">The work that fits lights up on the flight. The rest goes dim. Nothing you type leaves this page.</p>

        <div className="mt-5 flex flex-wrap gap-2">
          {LENSES.map((l) => (
            <button
              key={l.id}
              type="button"
              aria-pressed={draft?.label === l.label}
              onClick={() => {
                setNote("");
                setDraft(tuneTo(l.label, l.words));
              }}
              className={`rounded-full border px-3.5 py-1.5 text-sm transition-colors ${
                draft?.label === l.label ? "border-accent bg-accent/15 text-fg" : "border-line text-muted hover:border-fg/30 hover:text-fg"
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>

        <label htmlFor="tune-ad" className="mt-5 block text-sm text-muted">
          Or paste the job description
        </label>
        <textarea
          id="tune-ad"
          value={ad}
          onChange={(e) => setAd(e.target.value)}
          rows={3}
          placeholder="We're looking for a full-stack engineer with Next.js, Postgres and LLM experience…"
          className="mt-1.5 w-full resize-y rounded-xl border border-line bg-white/[0.03] p-3 text-sm outline-none placeholder:text-muted/60 focus:border-accent/60"
        />
        <div className="mt-2 flex items-center justify-between gap-3">
          <p className="min-w-0 text-xs text-muted" aria-live="polite">
            {note}
          </p>
          <button type="button" disabled={!ad.trim()} onClick={readAd} className="btn btn-ghost btn-sm shrink-0 disabled:opacity-40">
            Read the ad
          </button>
        </div>

        {draft && (
          <ol className="mt-5 space-y-2">
            {ranked.map((p) => {
              const f = draft.fit[p.slug] ?? 0;
              const why = draft.why[p.slug] ?? [];
              return (
                <li key={p.slug} className={`rounded-xl border border-line p-3 transition-opacity ${f < 0.3 ? "opacity-45" : ""}`}>
                  <div className="flex items-center gap-3">
                    <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: TINT[p.slug] ?? "#22d3ee" }} />
                    <span className="min-w-0 flex-1 truncate font-medium">{p.title}</span>
                    <span className="tabular-nums text-sm text-accent">{pct(f)}</span>
                  </div>
                  <div className="ml-5.5 mt-2 h-1 overflow-hidden rounded-full bg-white/5">
                    <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: pct(f) }} />
                  </div>
                  {why.length > 0 && <p className="ml-5.5 mt-1.5 truncate text-xs text-muted">matches {why.slice(0, 6).join(" · ")}</p>}
                </li>
              );
            })}
          </ol>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
          {getTune() && (
            <button
              type="button"
              onClick={() => {
                setTune(null);
                onClose();
              }}
              className="mr-auto text-sm text-muted underline underline-offset-4 hover:text-fg"
            >
              Untune
            </button>
          )}
          <button type="button" onClick={onClose} className="btn btn-ghost btn-md">
            Cancel
          </button>
          <button
            type="button"
            disabled={!draft}
            onClick={() => {
              setTune(draft);
              onClose();
              // and off on the flight
              setTimeout(() => window.dispatchEvent(new CustomEvent("scroll-to", { detail: "#work" })), 60);
            }}
            className="btn btn-solid btn-md disabled:opacity-40"
          >
            Fly the tuned flight
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** On the flight: how the world in view fits the tuned role. */
export function TuneBadge({ slug }: { slug: string }) {
  const tune = useTune();
  if (!tune) return null;
  const f = tune.fit[slug] ?? 0;
  return (
    <p className="eyebrow tabular-nums text-muted">
      <span className={f >= 0.5 ? "text-accent" : ""}>{pct(f)}</span> fit · {tune.label}
    </p>
  );
}
