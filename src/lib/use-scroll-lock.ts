"use client";

import { useEffect } from "react";

/* One page, one scrollbar, and four things that want to freeze it: the
   preloader, the mobile menu, the palette and the terminal.

   Each of them used to write document.body.style.overflow directly and clear
   it on cleanup, which is fine until two overlap — and two do. The palette
   does not close the terminal, so `terminal` can open the palette and sit
   underneath it; closing the palette then cleared the lock and let the page
   scroll behind a terminal that was still open.

   Counting owners fixes it: the first one in takes the lock, the last one out
   lets go. The count is module-level because
   the thing being locked is module-level too — there is only one body.

   Lenis drives the page programmatically, so the lock also announces itself,
   and SmoothScroll stops and starts Lenis. */

/* The lock never touches overflow. Hiding the page's overflow takes its
   scrollbar away (in Chrome even with scrollbar-gutter: stable), so every
   lock and unlock changed the page's width by a scrollbar: the whole page
   was laid out again and every canvas on it resized, on the very frame the
   intro handed over to the launch, which was the jerk there. Instead the
   ways a page is scrolled are held: the wheel and a finger are cancelled
   outside panels with their own scrolling, the scrolling keys likewise,
   and anything else (a dragged scrollbar) is put back where it was. */

let owners = 0;
let heldAt = 0;

/** inside something that scrolls on its own: a panel, a field */
const own = (t: EventTarget | null) =>
  t instanceof Element && !!t.closest("input, textarea, select, [contenteditable=true], [data-lenis-prevent], [role=dialog], [aria-modal=true]");
const KEYS = new Set([" ", "ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"]);

const block = (e: Event) => {
  if (!own(e.target) && e.cancelable) e.preventDefault();
};
const blockKey = (e: KeyboardEvent) => {
  if (KEYS.has(e.key) && !own(e.target) && !(e.key === " " && e.target instanceof Element && e.target.closest("button, a, summary, [role=button]")))
    e.preventDefault();
};
const hold = () => {
  if (Math.abs(window.scrollY - heldAt) > 0.5) window.scrollTo(window.scrollX, heldAt);
};

function take() {
  heldAt = window.scrollY;
  window.addEventListener("wheel", block, { passive: false });
  window.addEventListener("touchmove", block, { passive: false });
  window.addEventListener("keydown", blockKey);
  window.addEventListener("scroll", hold, { passive: true });
  window.dispatchEvent(new CustomEvent("scroll-lock", { detail: true }));
}
function give() {
  window.removeEventListener("wheel", block);
  window.removeEventListener("touchmove", block);
  window.removeEventListener("keydown", blockKey);
  window.removeEventListener("scroll", hold);
  window.dispatchEvent(new CustomEvent("scroll-lock", { detail: false }));
}

export function useScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    if (owners === 0) take();
    owners += 1;
    return () => {
      owners -= 1;
      if (owners === 0) give();
    };
  }, [active]);
}
