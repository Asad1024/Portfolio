"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { onTick } from "@/lib/ticker";

/* ── the pointer ─────────────────────────────────────────────────────────────
   A point of light and a ring in orbit round it, in place of the system
   arrow, on a mouse or trackpad only (a finger has no pointer to draw).

   - The dot is the pointer itself: moved on every pointer event, never eased,
     so where it is is where a click lands.
   - The ring trails it a little, stretched along the way it is going, with
     a small moon circling it, the site's orbits in miniature.
   - Over anything clickable the ring opens round it; over a project or a
     link out of the site it fills and says what a click does ("View",
     "Open"), or whatever an element asks for with data-cursor="…".
   - A press tightens it; a click sends a ripple out.
   - Text fields keep the system's text cursor: a caret is the right tool
     there, and a drawn one would hide where the text goes.

   Reduced motion keeps the dot and an unstretched ring that keeps up, with
   no ripple. Off the page (or with a pen or touch) it hides. */

const CLICKABLE = 'a, button, [role="button"], label, select, summary, [data-cursor]';
const TEXT = 'input:not([type="button"]):not([type="submit"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]), textarea, [contenteditable="true"]';

/** what a click on this does, said in a word, or "" for a plain ring */
function labelFor(el: Element) {
  const asked = (el as HTMLElement).dataset?.cursor;
  if (asked !== undefined) return asked;
  if (el instanceof HTMLAnchorElement) {
    if (el.target === "_blank") return "Open";
    if (/^\/work\/[^/]+/.test(el.getAttribute("href") ?? "")) return "View";
  }
  return "";
}

const fine = () => window.matchMedia("(pointer: fine)");
function subscribe(cb: () => void) {
  const mq = fine();
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

export function Cursor() {
  const enabled = useSyncExternalStore(
    subscribe,
    () => fine().matches,
    () => false,
  );
  const dot = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const shape = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const d = dot.current;
    const r = ring.current;
    const s = shape.current;
    const l = label.current;
    if (!enabled || !d || !r || !s || !l) return;
    const root = document.documentElement;
    root.classList.add("has-cursor");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let x = -100;
    let y = -100;
    let rx = x;
    let ry = y;
    let shown = false;
    let last = 0;

    const show = (on: boolean) => {
      if (on === shown) return;
      shown = on;
      d.dataset.shown = r.dataset.shown = on ? "1" : "0";
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return show(false);
      x = e.clientX;
      y = e.clientY;
      if (!shown) {
        // arriving: start the ring where the pointer is, not where it left
        rx = x;
        ry = y;
      }
      d.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      show(true);
    };

    const onOver = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!t?.closest) return;
      let mode = "";
      let text = "";
      if (t.closest(TEXT)) mode = "text";
      else {
        const hit = t.closest(CLICKABLE);
        if (hit && !(hit as HTMLButtonElement).disabled) {
          text = labelFor(hit);
          mode = text ? "label" : "link";
        }
      }
      d.dataset.mode = r.dataset.mode = mode;
      l.textContent = text;
    };

    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      r.dataset.pressed = "1";
      if (reduced) return;
      const ripple = document.createElement("div");
      ripple.className = "cur-ripple";
      ripple.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
      ripple.addEventListener("animationend", () => ripple.remove(), { once: true });
      document.body.appendChild(ripple);
    };
    const onUp = () => {
      r.dataset.pressed = "0";
    };
    const onLeave = (e: PointerEvent) => {
      if (!e.relatedTarget) show(false);
    };
    const onBlur = () => show(false);

    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerover", onOver, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    document.addEventListener("pointerout", onLeave, { passive: true });
    window.addEventListener("blur", onBlur);

    const stop = onTick((now) => {
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
      last = now;
      if (!shown) return;
      // caught up with the pointer: nothing to move, so nothing is written
      // (an idle page should not restyle two elements sixty times a second)
      if (Math.abs(x - rx) < 0.05 && Math.abs(y - ry) < 0.05) return;
      // eased toward the pointer, the same feel at any frame rate
      const k = 1 - Math.exp(-dt * (reduced ? 60 : 16));
      rx += (x - rx) * k;
      ry += (y - ry) * k;
      r.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
      if (reduced) return;
      // stretched along the way it moves, by how far it trails
      const dx = x - rx;
      const dy = y - ry;
      const lag = Math.min(0.32, Math.hypot(dx, dy) / 140);
      const angle = Math.atan2(dy, dx);
      s.style.transform = `rotate(${angle}rad) scale(${1 + lag}, ${1 - lag * 0.55})`;
    });

    return () => {
      stop();
      root.classList.remove("has-cursor");
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerover", onOver);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      document.removeEventListener("pointerout", onLeave);
      window.removeEventListener("blur", onBlur);
    };
  }, [enabled]);

  if (!enabled) return null;
  return (
    <>
      <div ref={ring} aria-hidden className="cur cur-ring" data-shown="0">
        <div ref={shape} className="cur-shape" />
        <div className="cur-orbit">
          <span />
        </div>
        <span ref={label} className="cur-label" />
      </div>
      <div ref={dot} aria-hidden className="cur cur-dot" data-shown="0" />
    </>
  );
}
