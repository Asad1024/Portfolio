/* ── where the sections are ─────────────────────────────────────────────────
   The flight is steered by where each section sits relative to the screen.
   Asking the browser for that every frame (getBoundingClientRect on half a
   dozen elements) forces layout sixty times a second; instead each section's
   place in the document is measured once and kept, and only the scroll
   position is read per frame.

   The cache is thrown away whenever the page could have moved: on resize,
   when the document's size changes (fonts, images, a section switching
   layout), and once a second regardless, which catches what neither of those
   sees (an entrance animation settling, a transform on an ancestor). */

export type Box = {
  top: number;
  bottom: number;
  height: number;
  left: number;
  width: number;
  /** the section is laid out pinned for its chapter (data-pinned="1") */
  pinned: boolean;
};

type Stored = { top: number; left: number; width: number; height: number; pinned: boolean } | null;

const IDS = ["work", "all-work", "capabilities", "experience", "about", "contact", "other-side", "portrait-slot"] as const;
export type SectionId = (typeof IDS)[number];

const stored = new Map<SectionId, Stored>();
let dirty = true;
let watching = false;

function watch() {
  if (watching || typeof window === "undefined") return;
  watching = true;
  const invalidate = () => {
    dirty = true;
  };
  window.addEventListener("resize", invalidate);
  // the body, not <html>: <html> is held at the viewport's height (h-full),
  // while the body grows with the content
  new ResizeObserver(invalidate).observe(document.body);
  setInterval(invalidate, 1000);
}

function measure() {
  watch();
  for (const id of IDS) {
    const el = document.getElementById(id);
    if (!el) {
      stored.set(id, null);
      continue;
    }
    const r = el.getBoundingClientRect();
    stored.set(id, {
      top: r.top + window.scrollY,
      left: r.left + window.scrollX,
      width: r.width,
      height: r.height,
      pinned: el.dataset.pinned === "1",
    });
  }
  dirty = false;
}

/** A section's box relative to the screen right now, or null if it isn't on the page. */
export function boxOf(id: SectionId): Box | null {
  if (typeof window === "undefined") return null;
  if (dirty) measure();
  const s = stored.get(id);
  if (!s) return null;
  const top = s.top - window.scrollY;
  return { top, bottom: top + s.height, height: s.height, left: s.left - window.scrollX, width: s.width, pinned: s.pinned };
}

/** Forget every measurement, so the next read measures again. */
export function invalidateLayout() {
  dirty = true;
}
