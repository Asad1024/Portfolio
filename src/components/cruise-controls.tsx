"use client";

import { useEffect, useRef, useState } from "react";
import { cruise } from "@/lib/cruise";
import { readStore, writeStore } from "@/lib/storage";

/* ── hold to fly: the controls ───────────────────────────────────────────────
   Space held (a tap still pages down, as it always has), or a press held
   still on a touch screen, flies the camera (lib/cruise). The mouse steers;
   on a phone, dragging the held finger does. While flying the page doesn't
   scroll. A hint says so once per visit, and a quiet label shows while
   flying. Off for reduced motion. */

const HOLD_MS = 220;
const TOUCH_HOLD_MS = 420;

const busy = (t: EventTarget | null) =>
  t instanceof Element && !!t.closest("input, textarea, select, button, a, [contenteditable=true], [role=dialog], [data-lenis-prevent]");

export function CruiseControls() {
  const [flying, setFlying] = useState(false);
  const [hint, setHint] = useState<"" | "key" | "touch">("");
  const touch = useRef(false);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timer = 0;
    let pressed = false;
    const start = () => {
      cruise.held = true;
      setFlying(true);
      writeStore("session", "cruised", "1");
      setHint("");
    };
    const stop = () => {
      window.clearTimeout(timer);
      if (cruise.held) {
        cruise.held = false;
        setFlying(false);
      }
    };

    /* the keyboard: Space held flies, Space tapped pages down as before */
    const onDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.ctrlKey || e.metaKey || e.altKey || busy(e.target)) return;
      e.preventDefault();
      if (e.repeat || pressed) return;
      pressed = true;
      timer = window.setTimeout(start, HOLD_MS);
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code !== "Space" || !pressed) return;
      pressed = false;
      const was = cruise.held;
      stop();
      if (!was) window.scrollBy({ top: (e.shiftKey ? -1 : 1) * window.innerHeight * 0.85, behavior: "smooth" });
    };
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      cruise.tx = (e.clientX / window.innerWidth) * 2 - 1;
      cruise.ty = (e.clientY / window.innerHeight) * 2 - 1;
    };

    /* touch: a press held still flies; dragging the finger then steers */
    let x0 = 0;
    let y0 = 0;
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || busy(e.target)) return;
      x0 = e.touches[0].clientX;
      y0 = e.touches[0].clientY;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        touch.current = true;
        cruise.tx = 0;
        cruise.ty = 0;
        start();
      }, TOUCH_HOLD_MS);
    };
    const onTouchMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t) return;
      if (!cruise.held) {
        // moved first: it's a scroll, not a hold
        if (Math.hypot(t.clientX - x0, t.clientY - y0) > 10) window.clearTimeout(timer);
        return;
      }
      e.preventDefault();
      const s = Math.min(window.innerWidth, window.innerHeight) * 0.35;
      cruise.tx = Math.max(-1, Math.min(1, (t.clientX - x0) / s));
      cruise.ty = Math.max(-1, Math.min(1, (t.clientY - y0) / s));
    };
    const onTouchEnd = () => {
      touch.current = false;
      stop();
    };
    const noMenu = (e: Event) => cruise.held && e.preventDefault();
    const onBlur = () => {
      pressed = false;
      stop();
    };

    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("touchend", onTouchEnd);
    window.addEventListener("touchcancel", onTouchEnd);
    window.addEventListener("contextmenu", noMenu);
    window.addEventListener("blur", onBlur);

    // the hint, once a visit, after the sky's welcome has had its moment
    let shown = 0;
    const onBoot = () => {
      if (readStore("session", "cruised") === "1") return;
      shown = window.setTimeout(() => {
        setHint(window.matchMedia("(pointer: coarse)").matches ? "touch" : "key");
        shown = window.setTimeout(() => setHint(""), 6500);
      }, 12000);
    };
    if (document.documentElement.hasAttribute("data-booted") || readStore("session", "booted") === "1") onBoot();
    else window.addEventListener("boot-complete", onBoot, { once: true });

    return () => {
      stop();
      window.clearTimeout(shown);
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
      window.removeEventListener("contextmenu", noMenu);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("boot-complete", onBoot);
    };
  }, []);

  const label = flying ? "Flying · let go to come back" : hint === "key" ? "Hold Space to fly" : hint === "touch" ? "Press and hold to fly" : "";
  return (
    <p
      aria-live="polite"
      className={`pointer-events-none fixed inset-x-0 bottom-24 z-[60] text-center font-sans text-micro uppercase tracking-[0.3em] text-white/70 transition-opacity duration-700 [text-shadow:0_2px_12px_rgba(0,0,0,0.9)] ${
        label ? "opacity-100" : "opacity-0"
      }`}
    >
      {label}
    </p>
  );
}
