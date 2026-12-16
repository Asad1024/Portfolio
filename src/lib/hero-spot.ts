/* ── where the hero's star is ───────────────────────────────────────────────
   The intro film ends with its light falling into a star, and the hero
   opens on a star: they are meant to be one. The film's light lands exactly
   where the hero's star will be drawn, and flares to the size it will be
   drawn; the scene's camera starts there, close in, and pulls back as the
   planets fly out. Both read the spot from here, so they cannot drift
   apart. */

/** widest thing in the system, ring plus an icon, in scene units */
export const SYSTEM_SPAN = 16.4;
/** the star's radius, in scene units (see Sun in space/solar-system) */
export const STAR_RADIUS = 1.5;
/** how close the scene's camera starts, as a share of its hero distance */
export const HERO_PULL = 0.6;
/** how long it takes to pull back out to the hero framing */
export const PULL_MS = 2800;

export type HeroSpot = {
  /** the centre of the system's slot, as a share of the screen (0–1) */
  x: number;
  y: number;
  /** the size, in px, the whole system is framed to fill */
  size: number;
};

/** Measures the page as it is laid out once nothing holds its scrollbar
 *  away. The intro film hides the scrollbar and its gutter while it plays;
 *  their return narrows the page as the film lifts, which moves the hero's
 *  name and, on a phone, wraps its buttons and drops the star's slot. For
 *  one synchronous measurement, with nothing painted in between, they are
 *  let back, so what the film lines up with is where things will be. */
export function measureSettled<T>(measure: () => T): T {
  const body = document.body.style;
  const html = document.documentElement.style;
  const held = [body.overflow, html.scrollbarGutter];
  if (!held[0] && !held[1]) return measure();
  body.overflow = "";
  html.scrollbarGutter = "";
  try {
    return measure();
  } finally {
    [body.overflow, html.scrollbarGutter] = held;
  }
}

/** Where on screen the hero's system sits: the centre of its slot as laid
 *  out at the top of the page, so the system holds still on screen as the
 *  hero text scrolls away from it. */
export function heroSpot(w: number, h: number): HeroSpot {
  const slot = typeof document === "undefined" ? null : document.getElementById("system-slot");
  if (!slot) return { x: 0.72, y: 0.5, size: Math.min(w * 0.5, h * 0.8) };
  const r = measureSettled(() => slot.getBoundingClientRect());
  const top = r.top + window.scrollY;
  return {
    x: (r.left + r.width / 2) / w,
    y: (top + r.height / 2) / h,
    /* on a phone the slot is the full width of the screen, and the planets'
       badges on the outer orbit hang past the system's span: held in a
       little so none is cut by the screen's edge */
    size: Math.min(r.width, r.height) * (w < 768 ? 0.8 : 0.98),
  };
}

/** The star's radius on screen, in px, with the camera `pull` of its hero
 *  distance away (1 is the hero framing). */
export function heroStarRadius(spot: HeroSpot, pull = 1) {
  return (STAR_RADIUS * Math.max(160, spot.size)) / SYSTEM_SPAN / pull;
}
