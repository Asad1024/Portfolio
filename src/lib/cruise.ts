/* ── hold to fly ─────────────────────────────────────────────────────────────
   Hold Space (or press and hold on a touch screen) and the camera stops
   following the scroll and flies: it surges forward into whatever is in
   view, light streams past, and the pointer (or the finger, dragged) steers
   it, banking into the turn. Let go and it eases back to exactly where the
   page left it. Read by the camera rig (space/universe) and the light-speed
   streaks (space/warp); driven by components/cruise-controls. */

export const cruise = {
  /** being held right now */
  held: false,
  /** the flight's power, 0–1, eased up and down from `held` */
  power: 0,
  /** how far into the view it has flown, 0–1 of the way to what it's aimed at */
  travel: 0,
  /** where it is being steered, −1–1 each way (eased) */
  sx: 0,
  sy: 0,
  /** where the pointer or finger asks to steer, −1–1 */
  tx: 0,
  ty: 0,
};

/** Moves the flight on by a frame. */
export function stepCruise(dt: number) {
  const c = cruise;
  // quick to answer the press, gentler letting go
  c.power += ((c.held ? 1 : 0) - c.power) * (1 - Math.exp(-dt * (c.held ? 2.2 : 3.2)));
  if (c.power < 0.001 && !c.held) c.power = 0;
  // forward while held, back to where the page is once let go
  c.travel = c.held ? Math.min(0.78, c.travel + dt * 0.22 * c.power) : c.travel * Math.exp(-dt * 3);
  if (c.travel < 1e-4) c.travel = 0;
  const k = 1 - Math.exp(-dt * 3);
  c.sx += ((c.held ? c.tx : 0) - c.sx) * k;
  c.sy += ((c.held ? c.ty : 0) - c.sy) * k;
}
