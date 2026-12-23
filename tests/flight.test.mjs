/* Unit tests for the flight's maths (src/lib/flight-math.ts): where the
   camera should be for a given scroll position. These are pure functions of
   section boxes, so they run without a browser:

     npm test
*/
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FIRST_PLANET,
  NOVA,
  novaMorph,
  sceneFrom,
  screensFor,
  smoothstep,
  targetFrom,
} from "../src/lib/flight-math.ts";

const COUNTS = { planets: 8, stations: 3 };
const S = screensFor(COUNTS);
const VH = 900;
/** a section `screens` long whose top is `top` px from the top of the screen */
const box = (top, screens, pinned = true) => ({ top, bottom: top + screens * VH, height: screens * VH, pinned });
const none = { work: null, capabilities: null, experience: null, about: null, contact: null, portrait: true };
const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test("smoothstep clamps and eases", () => {
  assert.equal(smoothstep(0, 1, -1), 0);
  assert.equal(smoothstep(0, 1, 2), 1);
  close(smoothstep(0, 1, 0.5), 0.5);
  assert.ok(smoothstep(0, 1, 0.1) < 0.1, "slow out of the start");
});

test("section lengths follow the counts", () => {
  assert.equal(S.work, 8.9);
  // an overview screen, two screens per leg, and the last station's 1.7
  assert.equal(S.experience, 6.7);
  assert.equal(screensFor({ planets: 3, stations: 5 }).experience, 10.7);
});

test("no Descent on the page means the system, held", () => {
  assert.deepEqual(targetFrom(null, 400, VH, COUNTS), { target: 0, exit: 0 });
});

test("the hero carries the camera from the system to the first planet", () => {
  // the Descent starts 800px down the page
  const at = (scrollY) => targetFrom(box(800 - scrollY, S.work), scrollY, VH, COUNTS).target;
  assert.equal(at(0), 0);
  close(at(400), 1); // half way: skimming over the sun
  assert.equal(at(800), FIRST_PLANET); // Descent pinned: on the first planet
});

test("each screen of the Descent is one planet, held still at each", () => {
  const at = (screens) => targetFrom(box(-screens * VH, S.work), 800 + screens * VH, VH, COUNTS).target;
  close(at(0), FIRST_PLANET);
  close(at(3), FIRST_PLANET + 3);
  // early in a screen the camera has not left yet; late in it, it has arrived
  close(at(3.2), FIRST_PLANET + 3);
  close(at(3.9), FIRST_PLANET + 4);
  // never past the last planet while flying
  assert.ok(at(6.99) <= FIRST_PLANET + 7);
});

test("past the last planet it pulls back, then fades as the section leaves", () => {
  const end = targetFrom(box(-S.work * VH + VH * 0.2, S.work), 0, VH, COUNTS);
  assert.ok(end.target > FIRST_PLANET + 7, "pulled back beyond the last planet");
  assert.equal(end.exit, 1, "faded once the section is almost gone");
  const mid = targetFrom(box(-7.2 * VH, S.work), 0, VH, COUNTS);
  assert.equal(mid.exit, 0, "still visible while the section fills the screen");
});

test("with nothing else on screen, the scene is the system", () => {
  const s = sceneFrom({ ...none, work: box(400, S.work) }, 0, VH, COUNTS);
  assert.equal(s.chapter, "system");
  assert.equal(s.opacity, 1);
});

test("the supernova runs by screens while pinned", () => {
  const s = sceneFrom({ ...none, capabilities: box(-2 * VH, S.capabilities) }, 0, VH, COUNTS);
  assert.equal(s.chapter, "supernova");
  close(s.nova, 2);
  assert.equal(s.warp, 0, "no warp in the middle of the section");
  assert.equal(s.novaBehind, false);
});

test("the supernova warps in as its section rises", () => {
  const s = sceneFrom({ ...none, capabilities: box(VH * 0.5, S.capabilities) }, 0, VH, COUNTS);
  assert.equal(s.chapter, "supernova");
  assert.ok(s.warp > 0.2, "light speed on the way in");
});

test("unpinned capabilities put the dust behind the cards", () => {
  const s = sceneFrom({ ...none, capabilities: box(0, 4, false) }, 0, VH, COUNTS);
  assert.equal(s.novaBehind, true);
  assert.ok(s.opacity <= 0.6, "dimmed behind text");
});

test("the flight log opens on the overview, then moves station to station", () => {
  const at = (screens) => sceneFrom({ ...none, experience: box(-screens * VH, S.experience) }, 0, VH, COUNTS);
  assert.equal(at(0).chapter, "log");
  close(at(0).log, -1);
  close(at(1).log, 0);
  close(at(3).log, 1);
  close(at(2).log, 0.5); // half way along the first leg, moving with the scroll
  close(at(5.5).log, 2, 1e-9);
});

test("About takes the portrait only when there is a slot for it", () => {
  const about = box(VH * 0.1, 1.5, false);
  assert.equal(sceneFrom({ ...none, about }, 0, VH, COUNTS).chapter, "signal");
  assert.equal(sceneFrom({ ...none, about, portrait: false }, 0, VH, COUNTS).chapter, "system");
});

test("the fall into the black hole runs 0 → 1 across its section", () => {
  const at = (screens) => sceneFrom({ ...none, contact: box(-screens * VH, S.contact) }, 0, VH, COUNTS);
  assert.equal(at(0).chapter, "horizon");
  close(at(0).hole, 0);
  close(at(S.contact - 1).hole, 1);
});

test("the later section wins where two overlap", () => {
  // Experience's tail still on screen while Contact has risen into view
  const s = sceneFrom(
    { ...none, experience: box(-3 * VH, S.experience), contact: box(VH * 0.3, S.contact) },
    0,
    VH,
    COUNTS,
  );
  assert.equal(s.chapter, "horizon");
});

test("away from the system, exit mirrors opacity", () => {
  const s = sceneFrom({ ...none, experience: box(-3.3 * VH, S.experience) }, 0, VH, COUNTS);
  close(s.exit, 1 - s.opacity);
});

test("the dust holds the burst, then takes each shape in turn", () => {
  assert.equal(novaMorph(0), 0);
  assert.equal(novaMorph(NOVA.explode[1] - 0.01), 0);
  close(novaMorph(NOVA.shape0), 1);
  close(novaMorph(NOVA.shape0 + 1), 2);
  close(novaMorph(NOVA.shape0 + 1.2), 2); // held early in the screen
  close(novaMorph(NOVA.shape0 + 1.9), 3); // arrived late in it
  assert.equal(novaMorph(99), NOVA.shapes);
});
