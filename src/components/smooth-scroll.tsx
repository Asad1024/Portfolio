"use client";

import { useEffect } from "react";
import Lenis from "lenis";
import { NOVA, PLANET_COUNT, SCREENS, STATIONS } from "@/lib/flight";
import { boxOf, type SectionId } from "@/lib/layout";

/* ── scrolling ──────────────────────────────────────────────────────────────
   Smooth and continuous, everywhere. The page goes exactly as far as the
   wheel, the trackpad or the finger takes it, eased a little so it glides
   rather than jumps, and every part of the flight (the planets, the
   capabilities' shapes, the stations) moves with it, frame by frame.
   Nothing steps, snaps or carries on by itself: an earlier stop-by-stop
   flight turned a flick of a trackpad into a jump past two or three
   planets, and its magnet could hold a reader at a section's end.
   With less motion asked for, the browser's own scrolling.

   Links to a section on this page are handled here alone (not also by the
   router), landing on the section's first still point where it has them,
   so a jump is one glide. Following a link to another page drops any glide
   still running, so the new page opens at its top. Touch is the browser's
   own: a finger's scroll and its fling are already continuous. */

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
    // a section is only pinned while the flight is on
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

/** the visitor is typing, or inside a panel with its own scrolling */
const ownScroll = (t: EventTarget | null) =>
  t instanceof Element && !!t.closest("input, textarea, select, [contenteditable=true], [data-lenis-prevent], [role=dialog], [aria-modal=true]");

export function SmoothScroll() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let locked = false;

    let lenisRef: Lenis | null = null;
    const lenis = new Lenis({
      /* A soft follow: each frame closes 9% of the gap, so the page eases
         after the wheel rather than jumping by whole notches. */
      lerp: 0.09,
      wheelMultiplier: 1,
      stopInertiaOnNavigate: true,
      // panels with their own scrolling keep it
      prevent: (node) => ownScroll(node),
      /* The black hole's gravity. Across Contact the page is heavier: each
         wheel turn moves it less, and it never runs more than a tenth of a
         screen ahead of where it is, so even a hard fling falls through the
         whole fall, at the speed the camera can show it, rather than
         skipping it. Anywhere else, the wheel is untouched. */
      virtualScroll: (data) => {
        const hole = document.getElementById("contact");
        if (!hole || !lenisRef || data.deltaY <= 0) return true;
        const vh = window.innerHeight;
        const top = hole.offsetTop;
        const end = top + hole.offsetHeight - vh;
        const at = lenisRef.animatedScroll;
        const to = lenisRef.targetScroll;
        // past the fall, or not heading into it: the wheel as it is
        if (at >= end || to + data.deltaY <= top) return true;
        if (at >= top) data.deltaY *= 0.55;
        // a fling from above stops being taken at the hole's edge, and in it
        // the page is never let run more than a tenth of a screen ahead (with
        // the follow, about half a screen a second: the fall takes 2–3 s)
        data.deltaY = Math.min(data.deltaY, Math.max(at, top) + vh * 0.1 - to);
        return data.deltaY > 0;
      },
    });
    lenisRef = lenis;

    let raf = 0;
    const loop = (time: number) => {
      lenis.raf(time);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    /* a glide to an element: to its first still point if it is a pinned
       section (so it lands on something whole, not mid-move), else to its
       top less its own scroll-margin, which Lenis reads */
    const glideTo = (target: HTMLElement, duration?: number) => {
      const top = target.getBoundingClientRect().top + window.scrollY;
      const stop = restPoints().find((p) => p >= top - 2 && p < top + window.innerHeight);
      lenis.scrollTo(stop ?? target, { duration });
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
        lenis.scrollTo(0, { duration: 1.8 });
        return;
      }
      const target = document.querySelector(detail);
      if (target instanceof HTMLElement) glideTo(target, 1);
    };
    window.addEventListener("scroll-to", onScrollTo);

    return () => {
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
