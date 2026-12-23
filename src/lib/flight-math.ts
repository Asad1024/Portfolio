/* ── the flight's maths ─────────────────────────────────────────────────────
   Everything that turns "where the sections are" into "where the camera is",
   as pure functions with no imports, so it can be unit tested without a page
   (see tests/flight.test.mjs). lib/flight binds these to the live page.

   Lengths are in screens. A pinned section's height is set from SCREENS, and
   the length of one screen is read back from the section's own height, so the
   CSS and the maths can never disagree, whatever unit the CSS uses. */

export const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));

/** stops before the first planet: 0 the system in the hero, 1 over the sun */
export const FIRST_PLANET = 2;

export type Chapter = "system" | "supernova" | "log" | "signal" | "horizon";

/** where a section is on screen right now */
export type SectionBox = { top: number; bottom: number; height: number; pinned?: boolean };

export type SceneBoxes = {
  work: SectionBox | null;
  capabilities: SectionBox | null;
  experience: SectionBox | null;
  about: SectionBox | null;
  contact: SectionBox | null;
  /** whether About has a slot for the portrait (it doesn't in still mode) */
  portrait: boolean;
};

export type SceneState = {
  chapter: Chapter;
  /** the system's flight target, in stops */
  target: number;
  /** 0 while flying, 1 once the system has faded behind the next section */
  exit: number;
  /** supernova progress in screens; the shape derives from it (novaMorph) */
  nova: number;
  /** flight log progress, 0 → stations - 1 */
  log: number;
  /** the portrait forming, 0 (scattered stars) → 1 (a face) */
  sig: number;
  /** the fall into the black hole, 0 (holding off) → 1 (through) */
  hole: number;
  /** light-speed streaks, 0–1 */
  warp: number;
  /** how visible the whole scene is, 0–1 */
  opacity: number;
  /** true when the supernova sits behind cards instead of beside one */
  novaBehind: boolean;
};

export type Counts = { planets: number; stations: number };

/** screens of scroll for each station of the flight log: the legs between
 *  cities are long hauls, and at one screen each the map rushed past */
export const STATION_SCREENS = 2;

/** How long each pinned section is, in screens. */
export function screensFor({ planets, stations }: Counts) {
  return {
    /** one screen per planet, plus the pull-back after the last */
    work: planets + 0.9,
    capabilities: 5.4,
    /** a screen over the whole region first, then STATION_SCREENS per
     *  station (the last one's own time is part of the 1.7) */
    experience: 1 + (stations - 1) * STATION_SCREENS + 1.7,
    contact: 2.3,
  };
}

/* Through the hero the camera moves continuously (0 → 2) while the hero text
   scrolls away. Through the Descent each screen of scroll is one planet, and
   the move between two planets is packed into the middle of that screen, so
   the camera holds still on each one long enough to read its card. */
export function targetFrom(work: SectionBox | null, scrollY: number, vh: number, counts: Counts) {
  if (!work) return { target: 0, exit: 0 };
  // the hero is everything above the Descent
  const heroSpan = Math.max(1, work.top + scrollY);
  if (work.top > 0) {
    const h = Math.min(1, scrollY / heroSpan);
    return { target: h * FIRST_PLANET, exit: 0 };
  }
  const screens = screensFor(counts).work;
  const unit = work.height / screens;
  const travelled = -work.top / unit;
  const span = counts.planets - 1;
  if (travelled <= span) {
    const seg = Math.floor(travelled);
    const eased = seg + smoothstep(0.3, 0.85, travelled - seg);
    return { target: FIRST_PLANET + Math.min(span, eased), exit: 0 };
  }
  // past the last planet: pull back out while the section's tail scrolls by
  const tail = Math.max(0.1, screens - 1 - span);
  const out = Math.min(1, (travelled - span) / tail);
  const exit = clamp((vh * 1.1 - work.bottom) / (vh * 0.6));
  return { target: FIRST_PLANET + span + out, exit };
}

/** Which place the camera is in and how far through it. Checked from the
 *  bottom of the page up, because neighbouring sections overlap while one
 *  scrolls into the next and the later one should win. */
export function sceneFrom(b: SceneBoxes, scrollY: number, vh: number, counts: Counts): SceneState {
  const S = screensFor(counts);
  const sys = targetFrom(b.work, scrollY, vh, counts);
  const base: SceneState = {
    chapter: "system",
    target: sys.target,
    exit: sys.exit,
    nova: 0,
    log: 0,
    sig: 0,
    hole: 0,
    warp: 0,
    opacity: 1 - sys.exit,
    novaBehind: false,
  };
  const elsewhere = (s: Omit<SceneState, "exit" | "target" | "nova" | "log" | "sig" | "hole" | "novaBehind"> & Partial<SceneState>) => ({
    ...base,
    ...s,
    exit: 1 - s.opacity,
  });

  /* the end: a black hole, then through it to a white page */
  const contact = b.contact;
  if (contact?.pinned && contact.top < vh * 0.7 && contact.bottom > 0) {
    const unit = contact.height / S.contact;
    const pre = clamp((vh * 0.7 - contact.top) / (vh * 0.7));
    return elsewhere({
      chapter: "horizon",
      hole: clamp(-contact.top / Math.max(1, contact.height - unit)),
      warp: (1 - pre) ** 1.5 * 0.7,
      opacity: clamp(contact.bottom / (vh * 0.5)),
    });
  }

  /* about: every star in the sky falls into a portrait */
  const about = b.about;
  if (about && b.portrait && about.top < vh * 0.75 && about.bottom > vh * 0.1) {
    return elsewhere({
      chapter: "signal",
      // whole by the time the section's top is a third of the way up, so the
      // face is finished while it is still in view (a phone shows the
      // portrait at the very top of the section)
      sig: clamp((vh * 0.8 - about.top) / (vh * 0.45)),
      warp: (1 - clamp((vh * 0.75 - about.top) / (vh * 0.25))) ** 2 * 0.7,
      opacity: clamp((about.bottom - vh * 0.1) / (vh * 0.35)),
    });
  }

  /* the flight log takes over once its section is well into view */
  const exp = b.experience;
  if (exp && exp.top < vh * 0.6 && exp.bottom > 0) {
    const unit = exp.height / S.experience;
    const pre = clamp((vh * 0.6 - exp.top) / (vh * 0.6));
    // the first screen is the overview (log -1), descending to the first
    // station (log 0); after that, STATION_SCREENS per station, with each
    // leg spread over most of them, so the map moves with the scroll
    // rather than rushing from one city to the next
    const screens = Math.max(0, -exp.top) / unit - 1;
    const t = screens < 0 ? screens : screens / STATION_SCREENS;
    const span = counts.stations - 1;
    const seg = Math.min(span, Math.floor(t));
    return elsewhere({
      chapter: "log",
      log: t < 0 ? -1 + smoothstep(0.3, 0.95, t + 1) : t >= span ? span : seg + smoothstep(0.12, 0.88, t - seg),
      warp: (1 - pre) ** 1.5,
      opacity: clamp((exp.bottom - vh * 0.25) / (vh * 0.55)),
    });
  }

  /* the supernova: beside its card when pinned, behind the cards when not */
  const caps = b.capabilities;
  if (caps && caps.top < vh && caps.bottom > 0) {
    const pre = clamp((vh - caps.top) / vh);
    if (!caps.pinned) {
      const f = clamp((vh * 0.9 - caps.top) / (caps.height + vh * 0.2));
      return elsewhere({
        chapter: "supernova",
        nova: f * 5,
        warp: (1 - clamp(pre * 1.6)) ** 1.5,
        opacity: clamp(pre * 1.4) * 0.6 * clamp((caps.bottom - vh * 0.1) / (vh * 0.5)),
        novaBehind: true,
      });
    }
    const unit = caps.height / S.capabilities;
    const out = clamp((vh - caps.bottom) / (vh * 0.4));
    return elsewhere({
      chapter: "supernova",
      nova: Math.max(0, -caps.top) / unit,
      warp: Math.max((1 - pre) ** 1.5, out ** 1.2),
      opacity: clamp(pre * 1.6),
    });
  }

  // between the Descent and Capabilities (the full chart of work) the scene
  // rests out of sight
  return base;
}

/** Supernova timeline, in screens of pinned scroll. */
export const NOVA = {
  collapse: [0, 0.3] as const,
  explode: [0.25, 0.75] as const,
  /** shape k (1–4) holds around screen shape0 + k - 1 */
  shape0: 1.1,
  shapes: 4,
};

/** 0 = the burst sphere, 1–4 the four shapes, with the move between two
 *  packed into the middle of each screen */
export function novaMorph(nova: number) {
  if (nova < NOVA.explode[1]) return 0;
  const x = nova - NOVA.explode[1];
  const lead = NOVA.shape0 - NOVA.explode[1];
  if (x < lead) return smoothstep(0, lead, x);
  const y = x - lead;
  const seg = Math.floor(y);
  return Math.min(NOVA.shapes, 1 + seg + smoothstep(0.3, 0.8, y - seg));
}
