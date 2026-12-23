"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { contact, projects } from "@/lib/data";
import { flight } from "@/lib/flight";
import { FOUND_EVENT, SIGNALS, found, signal, type FoundDetail } from "@/lib/signals";
import { useFlightMode, useMounted } from "./space/use-flight-mode";
import { readStore, writeStore } from "@/lib/storage";

/* ── the hidden signals, and what they unlock ───────────────────────────────
   Listens for the secrets that can be found anywhere (typing "warp", the old
   code, running a shell command), throws a comet across the home page now
   and then for anyone quick enough to catch it, announces each find in a
   toast, and once all seven are found opens Mission Control: the whole site
   as a retro operating system. */

const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];

function subscribeFound(fn: () => void) {
  window.addEventListener(FOUND_EVENT, fn);
  return () => window.removeEventListener(FOUND_EVENT, fn);
}
let cache = { key: "", size: 0 };
function foundCount() {
  const set = found();
  const key = [...set].sort().join();
  if (key !== cache.key) cache = { key, size: set.size };
  return cache.size;
}

export function useSignalCount() {
  return useSyncExternalStore(subscribeFound, foundCount, () => 0);
}

export function Signals() {
  const mounted = useMounted();
  const pathname = usePathname();
  const mode = useFlightMode();
  const [toast, setToast] = useState<{ id: number; title: string; count: number } | null>(null);
  const [mission, setMission] = useState(false);

  // the keyboard secrets
  useEffect(() => {
    let typed = "";
    let k = 0;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
      k = e.key === KONAMI[k] || e.key.toLowerCase() === KONAMI[k] ? k + 1 : e.key === KONAMI[0] ? 1 : 0;
      if (k === KONAMI.length) {
        k = 0;
        signal("konami");
      }
      if (typing || e.key.length !== 1) return;
      typed = (typed + e.key.toLowerCase()).slice(-4);
      if (typed === "warp") {
        signal("warp");
        // a burst of light speed, wherever the camera is
        flight.warp = 1;
      }
    };
    const onShell = () => signal("shell");
    window.addEventListener("keydown", onKey);
    window.addEventListener("shell-command", onShell);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("shell-command", onShell);
    };
  }, []);

  // each find gets a toast; the seventh opens the way to Mission Control
  useEffect(() => {
    let seq = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onFound = (e: Event) => {
      const { id, count } = (e as CustomEvent<FoundDetail>).detail;
      const s = SIGNALS.find((x) => x.id === id);
      setToast({ id: ++seq, title: s?.name ?? "Signal found", count });
      clearTimeout(timer);
      timer = setTimeout(() => setToast(null), count === SIGNALS.length ? 9000 : 3800);
    };
    const onOpen = () => setMission(true);
    window.addEventListener(FOUND_EVENT, onFound);
    window.addEventListener("open-mission", onOpen);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(FOUND_EVENT, onFound);
      window.removeEventListener("open-mission", onOpen);
    };
  }, []);

  if (!mounted) return null;
  return createPortal(
    <>
      {pathname === "/" && mode === "fly" && <Comet />}
      {toast && (
        <div
          key={toast.id}
          role="status"
          // under the header on a wide screen; at the foot of a small one,
          // where a section's heading never sits (top-20 there landed on them)
          className="sig-toast fixed bottom-5 left-1/2 z-[130] max-w-[calc(100vw-7rem)] lg:bottom-auto lg:top-20 lg:max-w-none flex items-center gap-4 rounded-full border border-line bg-surface-1/90 py-2.5 pl-3 pr-5 shadow-[0_20px_60px_-20px_rgba(0,0,0,0.9)] backdrop-blur-md"
        >
          <span className="flex size-9 items-center justify-center rounded-full border border-accent/40 bg-accent/10 font-mono text-label text-accent tabular-nums">
            {toast.count}/{SIGNALS.length}
          </span>
          <span>
            <span className="block font-mono text-micro uppercase tracking-[0.2em] text-accent">Signal found</span>
            <span className="block text-sm font-medium text-fg">{toast.title}</span>
          </span>
          {toast.count === SIGNALS.length && (
            <button
              type="button"
              onClick={() => {
                setToast(null);
                setMission(true);
              }}
              className="btn btn-accent btn-sm ml-2"
            >
              Open Mission Control
            </button>
          )}
        </div>
      )}
      {mission && <MissionControl onClose={() => setMission(false)} />}
    </>,
    document.body,
  );
}

/* ── the comet ───────────────────────────────────────────────────────────── */

function Comet() {
  const [pass, setPass] = useState<{ run: number; x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [caught, setCaught] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    let run = 0;
    const next = (ms: number) => {
      t = setTimeout(() => {
        // not over the flight log's map, where it would cross the ground;
        // look again shortly
        if (flight.chapter === "log") return next(6000);
        // from somewhere along the top or a side, down across the screen
        const w = window.innerWidth;
        const h = window.innerHeight;
        const fromLeft = Math.random() < 0.5;
        setCaught(false);
        run += 1;
        setPass({
          run,
          x0: fromLeft ? -80 : w + 80,
          y0: h * (0.1 + Math.random() * 0.3),
          x1: fromLeft ? w + 80 : -80,
          y1: h * (0.45 + Math.random() * 0.4),
        });
        next(38000 + Math.random() * 30000);
      }, ms);
    };
    next(16000);
    return () => clearTimeout(t);
  }, []);
  if (!pass) return null;
  const { run, x0, y0, x1, y1 } = pass;
  const angle = (Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI;
  return (
    <button
      key={run}
      type="button"
      // a moving target for the mouse, not a control: out of the tab order
      // and the accessibility tree, and gone the moment its pass is over, so
      // nothing invisible is left sitting on the page to swallow clicks
      tabIndex={-1}
      aria-hidden
      onClick={() => {
        setCaught(true);
        signal("comet");
      }}
      onAnimationEnd={(e) => {
        if (e.animationName === "comet-fly" || e.animationName === "comet-pop") setPass(null);
      }}
      className={`comet fixed left-0 top-0 z-[60] size-12 ${caught ? "comet-caught" : ""}`}
      style={
        {
          "--x0": `${x0}px`,
          "--y0": `${y0}px`,
          "--x1": `${x1}px`,
          "--y1": `${y1}px`,
          "--a": `${angle}deg`,
        } as React.CSSProperties
      }
    >
      <span className="comet-tail" />
      <span className="comet-head" />
    </button>
  );
}

/* ── Mission Control ─────────────────────────────────────────────────────── */

function MissionControl({ onClose }: { onClose: () => void }) {
  const count = useSignalCount();
  const dialog = useRef<HTMLDivElement>(null);
  const quit = useRef<HTMLButtonElement>(null);
  /* A real dialog: focus moves in, Tab stays inside, and when it closes
     focus goes back to whatever opened it. */
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    quit.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || !dialog.current) return;
      const items = [...dialog.current.querySelectorAll<HTMLElement>("a[href], button:not([disabled])")];
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, []);
  const have = found();
  const [clock, setClock] = useState("");
  const [since] = useState(() => {
    try {
      const s = Number(readStore("session", "first-seen") || Date.now());
      writeStore("session", "first-seen", String(s));
      return s;
    } catch {
      return Date.now();
    }
  });
  const [mins, setMins] = useState(0);
  useEffect(() => {
    const tick = () => {
      setClock(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
      setMins(Math.max(1, Math.round((Date.now() - since) / 60000)));
    };
    tick();
    const id = setInterval(tick, 10000);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      clearInterval(id);
      window.removeEventListener("keydown", onKey);
    };
  }, [since, onClose]);

  return (
    <div ref={dialog} role="dialog" aria-modal="true" aria-label="Mission Control" data-lenis-prevent className="mc fixed inset-0 z-[160] overflow-auto overscroll-contain">
      {/* the menu bar */}
      <div className="mc-bar sticky top-0 z-10 flex items-center gap-5 px-4 py-1.5 text-xs">
        <span className="font-bold">◆ Asad OS</span>
        <span>File</span>
        <span>Flight</span>
        <span>Signals {count}/{SIGNALS.length}</span>
        <span className="ml-auto tabular-nums">{clock}</span>
        <button ref={quit} type="button" onClick={onClose} aria-label="Close Mission Control" className="mc-btn flex items-center gap-1 px-2 py-0.5">
          <X aria-hidden className="size-3" /> Quit
        </button>
      </div>

      <div className="mx-auto grid max-w-6xl gap-6 p-5 sm:p-8 lg:grid-cols-[1.1fr_1fr]">
        <Window title="Telemetry">
          <dl className="grid grid-cols-2 gap-3 text-note">
            {[
              ["Pilot", "You"],
              ["Mission time", `${mins} min`],
              ["Signals", `${count} of ${SIGNALS.length}`],
              ["Worlds charted", String(projects.length)],
              ["Status", count === SIGNALS.length ? "All signals found" : "Searching"],
              ["Clearance", count === SIGNALS.length ? "Commander" : "Cadet"],
            ].map(([k, v]) => (
              <div key={k} className="mc-field px-3 py-2">
                <dt className="text-micro uppercase tracking-[0.15em] opacity-60">{k}</dt>
                <dd className="mt-0.5 font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <ul className="mt-4 space-y-1.5 text-note">
            {SIGNALS.map((s) => (
              <li key={s.id} className="flex items-start gap-2">
                <span aria-hidden className="mt-0.5 w-4 shrink-0">{have.has(s.id) ? "■" : "□"}</span>
                <span>
                  <span className="font-semibold">{have.has(s.id) ? s.name : "Unknown signal"}</span>
                  <span className="opacity-60"> · {have.has(s.id) ? s.how : "Still out there."}</span>
                </span>
              </li>
            ))}
          </ul>
        </Window>

        <div className="grid gap-6">
          <Window title="Files · /work">
            <ul className="grid grid-cols-1 gap-1 text-note sm:grid-cols-2">
              {projects.map((p) => (
                <li key={p.slug}>
                  <Link href={`/work/${p.slug}`} onClick={onClose} className="mc-file flex items-center gap-2 px-2 py-1">
                    <span aria-hidden>▤</span>
                    <span className="truncate">{p.slug}.case</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Window>
          <Window title="Transmit">
            <p className="text-note">A message from here goes straight to me.</p>
            <div className="mt-3 flex flex-wrap gap-2 text-note">
              <a href={`mailto:${contact.email}`} className="mc-btn px-3 py-1.5 font-semibold">
                {contact.email}
              </a>
              <a href="/Asad-Shah-Resume.pdf" target="_blank" rel="noreferrer" className="mc-btn px-3 py-1.5">
                Résumé.pdf
              </a>
              <a href={contact.linkedin} target="_blank" rel="noreferrer" className="mc-btn px-3 py-1.5">
                LinkedIn
              </a>
              <a href={contact.github} target="_blank" rel="noreferrer" className="mc-btn px-3 py-1.5">
                GitHub
              </a>
            </div>
          </Window>
        </div>
      </div>
    </div>
  );
}

function Window({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mc-win">
      <header className="mc-title flex items-center gap-2 px-2 py-1">
        <span aria-hidden className="mc-close" />
        <span className="mc-stripes flex-1" />
        <h2 className="px-2 text-xs font-bold">{title}</h2>
        <span className="mc-stripes flex-1" />
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}
