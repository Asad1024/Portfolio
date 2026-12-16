"use client";

import { useEffect } from "react";
import Lenis from "lenis";
import { NOVA, PLANET_COUNT, SCREENS, STATIONS } from "@/lib/flight";
import { boxOf, type SectionId } from "@/lib/layout";

/* ── scrolling ──────────────────────────────────────────────────────────────
   Smooth, and a little slower than the wheel. Through the flight's pinned
   sections (the planets, the capabilities' shapes, the stations) it goes
   stop by stop: one push of the wheel, one swipe of a trackpad or a finger,
   one press of a key carries the page to the next stop, in one even glide,
   and no harder push can carry it past one. A fast flick from outside a
   section is caught at its first stop. Everywhere else the page scrolls
   freely. With less motion asked for, none of this: the browser's own.

   A gentle magnet remains for what stepping doesn't see (the scrollbar
   dragged into the middle of a move): when the scroll comes to rest close by
   a stop, the page eases onto it.

   Links to a section on this page are handled here alone (not also by the
   router), landing on the section's first stop where it has stops, so a
   jump is one glide. Following a link to another page drops any glide
   still running, so the new page opens at its top. */

/** where each stop rests, section by section, top to bottom, as scroll
    positions (see flight-math: each move is packed into the middle of a
    screen, and these are the still parts) */
let groupsCache: { at: number; groups: number[][] } | null = null;
function stopGroups() {
  // worked out at most every quarter second: scroll events ask often. The
  // sections' places come from the page's shared measurements (lib/layout),
  // so asking costs no layout of its own
  const now = performance.now();
  if (groupsCache && now - groupsCache.at < 250) return groupsCache.groups;
  const out: number[][] = [];
  const add = (id: SectionId, screens: number, at: number[]) => {
    const b = boxOf(id);
    if (!b) return;
    // a section is only pinned (and stepped through) while the flight is on
    if (b.height < window.innerHeight * 1.5) return;
    if (id === "capabilities" && !b.pinned && !document.getElementById(id)?.querySelector("[data-pinned]")) return;
    const unit = b.height / screens;
    const top = b.top + window.scrollY;
    out.push(at.map((s) => Math.round(top + s * unit)));
  };
  add("work", SCREENS.work, Array.from({ length: PLANET_COUNT }, (_, i) => i + 0.05));
  add("capabilities", SCREENS.capabilities, Array.from({ length: NOVA.shapes }, (_, k) => NOVA.shape0 + k + 0.05));
  add("experience", SCREENS.experience, Array.from({ length: STATIONS }, (_, s) => s + 0.1));
  groupsCache = { at: now, groups: out };
  return out;
}
const restPoints = () => stopGroups().flat();

/** Where a move in direction `dir`, going `reach` pixels further, should
 *  stop instead of running on: inside a section, the next stop along (none
 *  past its last, which lets the page leave); from outside, the near end of
 *  a section the move would carry into. `at` is where the scroll is headed
 *  and `pos` where it is: a stop counts as passed only once both are past
 *  it (a free scroll's target can land on a stop well before the page
 *  does). Null: let it run. */
function stopFor(at: number, pos: number, dir: 1 | -1, reach: number): number | null {
  const from = dir > 0 ? Math.min(at, pos) : Math.max(at, pos);
  const end = dir > 0 ? Math.max(at, pos) + reach : Math.min(at, pos) - reach;
  for (const g of stopGroups()) {
    const first = g[0];
    const last = g[g.length - 1];
    if (from >= first - 2 && from <= last + 2) {
      const next = dir > 0 ? g.find((p) => p > from + 2) : [...g].reverse().find((p) => p < from - 2);
      return next ?? null;
    }
    const edge = dir > 0 ? first : last;
    if (dir > 0 ? from < edge && end >= edge - 2 : from > edge && end <= edge + 2) return edge;
  }
  return null;
}

/** the visitor is typing, or inside a panel with its own scrolling */
const ownScroll = (t: EventTarget | null) =>
  t instanceof Element && !!t.closest("input, textarea, select, [contenteditable=true], [data-lenis-prevent], [role=dialog], [aria-modal=true]");

/** a step's glide: slow to start, slow to settle, one stop's length */
const STEP_S = 1.05;
const stepEase = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const WHEEL = 0.75;

export function SmoothScroll() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    /* ── stepping (see the top) ── */
    let stepping = false;
    let stepGoal = 0;
    // a moment's rest on each stop before the next step may start, so a
    // wheel spun hard still shows every stop, not a blur through them
    const REST_MS = 280;
    let restUntil = 0;
    const busy = () => stepping || performance.now() < restUntil;
    let stepTimer: ReturnType<typeof setTimeout> | undefined;
    // the wheel's last push, to tell one gesture from the next: a mouse
    // wheel's notches each count once the last step has landed; a trackpad's
    // swipe (and the coasting tail after it) counts once, until it goes
    // quiet, turns, or is pushed again harder than it is coasting
    let wheelLast = { at: -Infinity, dir: 0, size: 0 };
    let gestureStepped = false;
    const stepTo = (y: number) => {
      stepping = true;
      stepGoal = y;
      clearTimeout(idle);
      clearTimeout(stepTimer);
      const done = () => {
        clearTimeout(stepTimer);
        if (stepping) restUntil = performance.now() + REST_MS;
        stepping = false;
        updatePan();
      };
      lenis.scrollTo(y, { duration: STEP_S, easing: stepEase, force: true, onComplete: done });
      stepTimer = setTimeout(done, STEP_S * 1000 + 300);
    };
    const onWheel = (deltaY: number, event: Event) => {
      if (locked || ownScroll(event.target)) return true;
      const dir = deltaY > 0 ? 1 : deltaY < 0 ? -1 : 0;
      if (!dir) return true;
      const now = performance.now();
      const size = Math.abs(deltaY);
      const w = event as WheelEvent;
      // notched: lines or pages, or whole steps of 50 pixels and more
      const notched = w.deltaMode !== 0 || (size >= 50 && Number.isInteger(w.deltaY));
      const fresh =
        now - wheelLast.at > 220 || dir !== wheelLast.dir || size > wheelLast.size * 1.8 + 4 || (notched && !busy());
      wheelLast = { at: now, dir, size };
      if (fresh) gestureStepped = false;
      const held = busy() || gestureStepped;
      const stop = stepping
        ? stopFor(stepGoal, stepGoal, dir as 1 | -1, size * WHEEL)
        : stopFor(lenis.targetScroll, window.scrollY, dir as 1 | -1, size * WHEEL);
      // free: no stop in the way; but not while a step is gliding, nor in
      // the rest of the gesture that made it
      if (stop === null) return !held;
      if (held) return false;
      gestureStepped = true;
      stepTo(stop);
      return false;
    };

    let touch = { y: 0, last: 0, inside: false, stepped: false, active: false };
    const insideAny = (y: number) => stopGroups().some((g) => y >= g[0] - 2 && y <= g[g.length - 1] + 2);

    const lenis = new Lenis({
      /* A soft follow (each frame closes 8% of the gap) and a wheel that
         moves a little less than the browser's own: the page glides rather
         than jumps. */
      lerp: 0.08,
      wheelMultiplier: WHEEL,
      touchMultiplier: 1,
      stopInertiaOnNavigate: true,
      /* The wheel through the flight goes stop by stop. Lenis leaves an
         event it is told to skip to the browser, which would scroll it
         itself, so a skipped wheel event is cancelled here. Touch is the
         browser's own and is stepped below; a touch inside a section or
         during a step is kept from Lenis, which would stop the step's
         glide on it. */
      virtualScroll: ({ deltaY, event }) => {
        if (!event.type.includes("wheel")) return !(busy() || touch.inside || (!locked && insideAny(window.scrollY)));
        const take = onWheel(deltaY, event);
        if (!take && event.cancelable) event.preventDefault();
        return take;
      },
    });

    /* Keys: the arrows, Page Up and Down and the space bar step through the
       flight the same way (and leave a section at its ends as usual). */
    const onKey = (e: KeyboardEvent) => {
      if (locked || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || ownScroll(e.target)) return;
      const space = e.key === " ";
      // the space bar on a button or a link presses it
      if (space && e.target instanceof Element && e.target.closest("button, a, summary, [role=button]")) return;
      const dir = e.key === "ArrowDown" || e.key === "PageDown" || (space && !e.shiftKey) ? 1 : e.key === "ArrowUp" || e.key === "PageUp" || (space && e.shiftKey) ? -1 : 0;
      if (!dir) return;
      const reach = e.key.startsWith("Arrow") ? 60 : window.innerHeight * 0.9;
      const stop = stepping ? stopFor(stepGoal, stepGoal, dir, reach) : stopFor(lenis.targetScroll, window.scrollY, dir, reach);
      if (stop === null) {
        if (busy()) e.preventDefault();
        return;
      }
      e.preventDefault();
      if (!busy()) stepTo(stop);
    };
    window.addEventListener("keydown", onKey);

    /* Touch (a phone): inside a section the finger doesn't drag the page; a
       swipe steps it, and a swipe past either end glides it out of the
       section. Outside, the browser scrolls as usual, and a fling that would
       carry into a section is caught at its first stop. */
    let touchAt = -Infinity;
    const onTouchStart = (e: TouchEvent) => {
      const inside = !locked && !ownScroll(e.target) && e.touches.length === 1 && insideAny(window.scrollY);
      const y = e.touches[0]?.clientY ?? 0;
      touch = { y, last: y, inside, stepped: false, active: true };
      touchAt = performance.now();
    };
    const onTouchMove = (e: TouchEvent) => {
      const fy = e.touches[0]?.clientY ?? touch.last;
      const move = touch.last - fy;
      touch.last = fy;
      if (!touch.inside) {
        // a drag outside that this move would carry into a section: the
        // section takes it from here, from its near end
        if (locked || !touch.active || !move || e.touches.length !== 1 || !e.cancelable) return;
        const dir = move > 0 ? 1 : -1;
        const y = window.scrollY;
        const edge = stopFor(y, y, dir, Math.abs(move) * 1.5 + 12);
        if (edge === null || insideAny(y)) return;
        touch.inside = true;
        touch.stepped = true;
        e.preventDefault();
        stepTo(edge);
        return;
      }
      e.preventDefault();
      if (touch.stepped || busy()) return;
      const dy = touch.y - (e.touches[0]?.clientY ?? touch.y);
      if (Math.abs(dy) < 28) return;
      const dir = dy > 0 ? 1 : -1;
      touch.stepped = true;
      const stop = stopFor(window.scrollY, window.scrollY, dir, Math.abs(dy));
      // past an end: glide out of the section, a screen's worth
      stepTo(stop ?? window.scrollY + dir * window.innerHeight * 0.85);
    };
    const onTouchEnd = () => {
      touch.active = false;
      touchAt = performance.now();
    };
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    // a fling outside, carrying into a section: caught at the section's end
    let lastY = window.scrollY;
    /* Inside a section, and during a step, the browser never pans the
       page by touch (it may still zoom), so a finger only ever steps it: a
       move can't be held back once the browser has begun panning. Outside,
       the browser's own. (Not the rest after a step: a step that left a
       section must hand the finger straight back.) */
    const root = document.documentElement;
    let panOff = false;
    const updatePan = () => {
      const off = !locked && (stepping || insideAny(window.scrollY));
      if (off === panOff) return;
      panOff = off;
      root.style.touchAction = off ? "pinch-zoom" : "";
    };
    const onNativeScroll = () => {
      const y = window.scrollY;
      const was = lastY;
      lastY = y;
      updatePan();
      if (stepping || snapping || touch.inside || locked || Math.abs(y - was) < 1) return;
      // only the browser's own fling after a touch (the wheel is stepped
      // above; glides to a link are taken as asked)
      if (performance.now() - touchAt > 2500) return;
      for (const g of stopGroups()) {
        const edge = y > was ? g[0] : g[g.length - 1];
        if ((was < edge - 2 && y > edge + 2) || (was > edge + 2 && y < edge - 2)) {
          // stop the fling where it is (iOS keeps one going under a
          // scripted scroll), then settle back onto the edge
          root.style.overflow = "hidden";
          requestAnimationFrame(() => {
            root.style.overflow = "";
            stepTo(edge);
          });
          return;
        }
      }
    };
    window.addEventListener("scroll", onNativeScroll, { passive: true });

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
      if (locked || snapping || stepping || performance.now() - wheelAt > 1500) return;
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
      if (snapping || stepping) return;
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
      updatePan();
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
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("scroll", onNativeScroll);
      clearTimeout(stepTimer);
      root.style.touchAction = "";
      cancelAnimationFrame(raf);
      lenis.destroy();
    };
  }, []);

  return null;
}
