"use client";

import { useEffect } from "react";
import Lenis from "lenis";
import { NOVA, PLANET_COUNT, SCREENS, STATIONS } from "@/lib/flight";

/* ── scrolling ──────────────────────────────────────────────────────────────
   Smooth, a little slower than the wheel, and with a gentle magnet: when the
   visitor stops scrolling inside one of the flight's pinned sections, the
   page eases onto the nearest stop (a planet, a capability's shape, a
   station), so each one lands squarely in view instead of being left half
   way through its move. It only pulls from close by, only after the wheel or
   a trackpad (never a key, a drag or a jump to a section), and never while
   the visitor is still scrolling, so it never fights them.

   Links to a section on this page are handled here alone (not also by the
   router), landing on the section's first stop where it has stops, so a
   jump is one glide. Following a link to another page drops any glide
   still running, so the new page opens at its top. */

/** where each stop rests, as screens into its section (see flight-math: each
    move is packed into the middle of a screen, and these are the still parts) */
function restPoints() {
  const out: number[] = [];
  const add = (id: string, screens: number, at: number[]) => {
    const el = document.getElementById(id);
    if (!el) return;
    const r = el.getBoundingClientRect();
    // a section is only pinned (and worth snapping in) while the flight is on
    if (r.height < window.innerHeight * 1.5) return;
    if (id === "capabilities" && !el.querySelector("[data-pinned]") && el.dataset.pinned !== "1") return;
    const unit = r.height / screens;
    const top = r.top + window.scrollY;
    for (const s of at) out.push(top + s * unit);
  };
  add("work", SCREENS.work, Array.from({ length: PLANET_COUNT }, (_, i) => i + 0.05));
  add("capabilities", SCREENS.capabilities, Array.from({ length: NOVA.shapes }, (_, k) => NOVA.shape0 + k + 0.05));
  add("experience", SCREENS.experience, Array.from({ length: STATIONS }, (_, s) => s + 0.1));
  return out;
}

export function SmoothScroll() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const lenis = new Lenis({
      /* A soft follow (each frame closes 8% of the gap) and a wheel that
         moves a little less than the browser's own: the page glides rather
         than jumps, and a planet or a station can't fly by in one flick. */
      lerp: 0.08,
      wheelMultiplier: 0.75,
      touchMultiplier: 1,
      stopInertiaOnNavigate: true,
    });

    let raf = 0;
    const loop = (time: number) => {
      lenis.raf(time);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    // the magnet: once the scroll has been still for a moment, settle on a stop
    let idle: ReturnType<typeof setTimeout> | undefined;
    let snapping = false;
    let locked = false;
    // when the wheel (or a trackpad) last moved the page: the only input the
    // magnet answers; keys, touch and jumps are taken exactly as given
    let wheelAt = -Infinity;
    lenis.on("virtual-scroll", ({ event }: { event: Event }) => {
      wheelAt = event.type.includes("wheel") ? performance.now() : -Infinity;
    });
    const settle = () => {
      if (locked || snapping || performance.now() - wheelAt > 1500) return;
      const y = window.scrollY;
      const vh = window.innerHeight;
      let best = Infinity;
      for (const p of restPoints()) if (Math.abs(p - y) < Math.abs(best - y)) best = p;
      // only from close by: a stop more than ~40% of a screen away is not where they meant to be
      if (!Number.isFinite(best) || Math.abs(best - y) < 2 || Math.abs(best - y) > vh * 0.25) return;
      snapping = true;
      lenis.scrollTo(best, {
        duration: 0.9,
        easing: (t) => 1 - Math.pow(1 - t, 3),
        onComplete: () => (snapping = false),
      });
      setTimeout(() => (snapping = false), 1100);
    };
    const onScroll = () => {
      if (snapping) return;
      clearTimeout(idle);
      idle = setTimeout(settle, 220);
    };
    lenis.on("scroll", onScroll);
    // a key, a click or a touch means the visitor is steering: let them
    const cancel = () => {
      clearTimeout(idle);
      wheelAt = -Infinity;
    };
    window.addEventListener("pointerdown", cancel, { passive: true });
    window.addEventListener("keydown", cancel);
    window.addEventListener("touchstart", cancel, { passive: true });

    /* a glide to an element: to its first stop if it is a pinned section
       (so the magnet has nothing left to do), else to its top less its own
       scroll-margin, which Lenis reads; no offset added on top of that */
    const glideTo = (target: HTMLElement, duration?: number) => {
      clearTimeout(idle);
      wheelAt = -Infinity;
      const top = target.getBoundingClientRect().top + window.scrollY;
      const stop = restPoints().find((p) => p >= top - 2 && p < top + window.innerHeight);
      snapping = true;
      const done = () => (snapping = false);
      lenis.scrollTo(stop ?? target, { duration, onComplete: done });
      setTimeout(done, (duration ?? 1.6) * 1000 + 300);
    };

    // links to a section of this page: one glide, handled here only
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]");
      if (!(a instanceof HTMLAnchorElement) || a.target === "_blank") return;
      const url = new URL(a.href);
      if (url.origin !== location.origin || url.pathname !== location.pathname || !url.hash) return;
      const target = document.getElementById(decodeURIComponent(url.hash.slice(1)));
      if (!target) return;
      e.preventDefault();
      history.pushState(history.state, "", url.hash);
      glideTo(target);
    };
    document.addEventListener("click", onClick, true);

    // arriving on another page (a link, or back and forward): nothing of
    // the old page's glide carries over
    // (stop then start is Lenis's public way to drop a running glide; a
    // locked page stays stopped)
    const onArrive = () => {
      if (locked) return;
      lenis.stop();
      lenis.start();
    };
    window.addEventListener("route-arrived", onArrive);
    window.addEventListener("popstate", onArrive);

    // panels, the mobile menu and the intro freeze the page (see use-scroll-lock)
    const onLock = (e: Event) => {
      locked = (e as CustomEvent<boolean>).detail;
      if (locked) lenis.stop();
      else lenis.start();
    };
    window.addEventListener("scroll-lock", onLock);
    // anything on the page can ask for a glide to an element (the guide's
    // tour does); quick, so a tour step lands before the visitor wonders
    const onScrollTo = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      // the footer's "back to top": through Lenis, so the browser's own smooth
      // scroll doesn't fight it, and quick, since it crosses the whole flight
      if (detail === "top") {
        clearTimeout(idle);
        wheelAt = -Infinity;
        snapping = true;
        lenis.scrollTo(0, { duration: 1.8, onComplete: () => (snapping = false) });
        setTimeout(() => (snapping = false), 2100);
        return;
      }
      const target = document.querySelector(detail);
      if (target instanceof HTMLElement) glideTo(target, 1);
    };
    window.addEventListener("scroll-to", onScrollTo);

    return () => {
      clearTimeout(idle);
      window.removeEventListener("pointerdown", cancel);
      window.removeEventListener("keydown", cancel);
      window.removeEventListener("touchstart", cancel);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("route-arrived", onArrive);
      window.removeEventListener("popstate", onArrive);
      window.removeEventListener("scroll-lock", onLock);
      window.removeEventListener("scroll-to", onScrollTo);
      cancelAnimationFrame(raf);
      lenis.destroy();
    };
  }, []);

  return null;
}
