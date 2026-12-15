/* ── one clock for the page ─────────────────────────────────────────────────
   Everything on the page that updates every frame from the flight (the HUD's
   readouts, the flight log's instruments, the black hole's fading words, the
   cards that follow the flight, the assistant's globe) shares this single
   requestAnimationFrame loop instead of each running its own. The loop only
   runs while something is listening. (The 3D scene keeps its own loop, which
   three's renderer owns.) */

type Tick = (now: number) => void;

const subscribers = new Set<Tick>();
let raf = 0;

function loop(now: number) {
  raf = requestAnimationFrame(loop);
  subscribers.forEach((fn) => fn(now));
}

export function onTick(fn: Tick) {
  subscribers.add(fn);
  if (!raf) raf = requestAnimationFrame(loop);
  return () => {
    subscribers.delete(fn);
    if (!subscribers.size && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };
}
