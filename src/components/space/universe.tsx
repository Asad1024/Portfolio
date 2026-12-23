"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cruise, stepCruise } from "@/lib/cruise";
import { CruiseControls } from "../cruise-controls";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Stars } from "@react-three/drei";
import * as THREE from "three";
import {
  CAMERA_POSITION,
  FirstFrame,
  SystemScene,
  systemLook,
  useAccent,
  useBodies,
  useLaunch,
  launchPull,
} from "./solar-system";
import { HERO_PULL, SYSTEM_SPAN, heroSpot } from "@/lib/hero-spot";
import { CorridorDust, ProjectPlanets, planetLayout } from "./project-planets";
import { Supernova, NOVA_CENTER } from "./supernova";
import { FlightLog, LOG_CENTER, route, logParam, legLengths, OVERVIEW_AT } from "./flight-log";
import { Warp } from "./warp";
import { TextureUploader } from "./texture-load";
import { BlackHole, HOLE_CENTER } from "./black-hole";
import { sound } from "@/lib/sound";
import { boxOf } from "@/lib/layout";
import { readStore, writeStore } from "@/lib/storage";
import {
  flight,
  measureScene,
  measureTarget,
  planetDistance,
  planetFrame,
  setStop,
  smoothstep,
  FIRST_PLANET,
  FLIGHT_FOV,
  LAST_STOP,
} from "@/lib/flight";

/* ── the universe ───────────────────────────────────────────────────────────
   One WebGL canvas, fixed behind the whole home page, holding one scene: the
   solar system at the origin and the project planets strung out beyond it.
   Nothing on the page has its own 3D any more. Scrolling flies a single
   camera through the scene, so every move between sections is a real camera
   move — a zoom, a dive, a pass — and never a cut or a fade.

   The camera rides two Catmull-Rom splines, one for where it is and one for
   what it looks at, with one control point per stop (see lib/flight). Where
   the looked-at point lands on screen is a third, separate control: a view
   offset that frames the system in the hero's right-hand column, centres it
   as the camera dives, and then holds each planet beside its card. Framing
   by view offset rather than by aiming off to one side keeps the subject
   undistorted wherever it sits on screen. */

/** how far the hero framing is from the star, solved per viewport below */
const HERO_DIR = new THREE.Vector3(...CAMERA_POSITION).normalize();
const FOV = FLIGHT_FOV;
const DIVE_MS = 1500;

/* ── the rig's working parts ─────────────────────────────────────────────────
   Everything the rig computes each frame goes into these, reused rather than
   allocated: a camera rig that makes a few vectors a frame keeps the garbage
   collector busy, and on a weak laptop that shows as a stutter mid-flight. */

type Pose = { eye: THREE.Vector3; look: THREE.Vector3 };
/** where the looked-at point sits on screen (0–1), and the lens */
type Shot = { x: number; y: number; fov: number };
type Pointer = { x: number; y: number; sx: number; sy: number };

const UP = new THREE.Vector3(0, 1, 0);
const FWD = new THREE.Vector3();
const RIGHT = new THREE.Vector3();
const CAM_UP = new THREE.Vector3();
const TAN = new THREE.Vector3();
const SIDE = new THREE.Vector3();
const AT = new THREE.Vector3();

/** a little parallax from the pointer, across the line of sight */
function sway({ eye, look }: Pose, p: Pointer, amount: number) {
  FWD.subVectors(look, eye).normalize();
  RIGHT.crossVectors(FWD, UP).normalize();
  CAM_UP.crossVectors(RIGHT, FWD).normalize();
  eye.addScaledVector(RIGHT, p.sx * amount).addScaledVector(CAM_UP, -p.sy * amount * 0.6);
}

/* ── supernova ── the camera holds off the star, then sits back from the dust
   as it takes each shape, the shape beside its card. Warping in it comes from
   far down the line of sight; warping out it flies on through the dust. */
/** the widest and tallest of the four shapes, in pixels, at the settled
    distance on a screen 800 tall (the shapes scale with the screen's height) */
const NOVA_SHAPE = { w: 470, h: 310, at: 800 };
/** where a shape can sit beside its card: the space right of the card, under
    the section's header and over its large figures (see capabilities.tsx,
    whose layout these numbers follow) */
function novaRoom(w: number, h: number) {
  const shell = Math.min(w, 1248);
  const left = (w - shell) / 2 + 24;
  const card = Math.min((shell - 48) * 0.46, 576);
  const x0 = left + card + 40;
  const x1 = left + shell - 48;
  const figures = Math.min(88, Math.max(48, w * 0.06)) + 24;
  const y0 = 96 + 40;
  const y1 = h - h * 0.08 - figures - 20;
  return { x: (x0 + x1) / 2 / w, y: (y0 + y1) / 2 / h, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
}
function placeNova(pose: Pose, shot: Shot, behind: boolean, w: number, h: number, now: number) {
  const { nova, warp } = flight;
  const settle = smoothstep(0.75, 1.1, nova);
  // (beside it whenever the section is pinned: the page's own test, which
  // counts the scrollbar in the width where this canvas does not)
  const beside = behind ? 0 : settle;
  // beside its card, the shape stands back as far as it must to fit the room
  // it has, so it never runs under the card or the figures
  const room = novaRoom(w, h);
  const big = h / NOVA_SHAPE.at;
  const fit = Math.max(1, (NOVA_SHAPE.w * big) / (room.w * 0.94), (NOVA_SHAPE.h * big) / (room.h * 0.94));
  const dist = (31 + settle * 9) * (1 + (fit - 1) * beside) + (nova > 0.5 ? -warp * 48 : warp * 150);
  pose.eye.set(Math.sin(now * 0.07) * 3, 2.5 + Math.cos(now * 0.05) * 1.2, dist).add(NOVA_CENTER);
  pose.look.copy(NOVA_CENTER);
  // the blast shakes the lens for a beat
  const shake = smoothstep(0.24, 0.3, nova) * (1 - smoothstep(0.3, 0.7, nova));
  pose.eye.x += (Math.random() - 0.5) * shake * 0.8;
  pose.eye.y += (Math.random() - 0.5) * shake * 0.8;
  shot.x = THREE.MathUtils.lerp(0.5, room.x, beside);
  shot.y = THREE.MathUtils.lerp(0.5, room.y, beside);
  shot.fov = FOV + warp * 30;
}

/* ── flight log ── it opens high over Pakistan, the whole country in view,
   then comes down to the first city; at each city the camera sits low behind
   and above the pin, looking a little ahead, so the route unrolls in front
   of it. */
const OV_LOOK = new THREE.Vector3();
const OV_EYE = new THREE.Vector3();
function placeLog(pose: Pose, shot: Shot, w: number) {
  const tt = logParam(flight.log);
  const warp = flight.warp;
  route.getPoint(tt, AT).add(LOG_CENTER);
  // the route follows the ground; the camera only wants its heading
  route.getTangent(tt, TAN).setY(0).normalize();
  SIDE.crossVectors(TAN, UP).normalize();
  // between cities the camera climbs and pulls back, more for a longer leg,
  // the way a globe flies you from one place to another
  const x = Math.min(legLengths.length, Math.max(0, flight.log));
  const leg = Math.min(legLengths.length - 1, Math.floor(x));
  const climb = Math.sin(Math.PI * (x - leg)) * legLengths[leg] * 0.3;
  // high enough to read the land like a globe, low enough to feel the ground
  pose.eye.copy(AT).addScaledVector(TAN, -19 - warp * 160 - climb * 0.5).addScaledVector(SIDE, 5);
  pose.eye.y += 14 + warp * 40 + climb;
  pose.look.copy(AT).addScaledVector(TAN, 3);
  // the overview: the whole country from high above, eased into the descent
  const ov = smoothstep(0, 1, Math.min(1, Math.max(0, -flight.log)));
  if (ov > 0) {
    OV_LOOK.copy(OVERVIEW_AT).add(LOG_CENTER);
    // a phone is narrow and tall: from much higher and nearly overhead, so
    // the whole strip from Dubai to Lahore fits across it
    if (w >= 768) OV_EYE.copy(OV_LOOK).add(new THREE.Vector3(0, 410 + warp * 60, 140));
    else OV_EYE.copy(OV_LOOK).add(new THREE.Vector3(0, 1000 + warp * 60, 70));
    pose.eye.lerp(OV_EYE, ov);
    pose.look.lerp(OV_LOOK, ov);
  }
  shot.x = w >= 768 ? 0.64 : 0.5;
  // on a phone the overview sits a little lower, clear of the header
  shot.y = w >= 768 ? 0.56 : 0.3 + 0.07 * ov;
  shot.fov = FOV + warp * 30;
}

/* ── signal ── About: the camera holds on a quiet patch of sky centred on the
   slot the portrait's call window sits in, so the stars behind the glass
   scroll with it like a view through a window. */
const PORTRAIT_CENTER = new THREE.Vector3(0, 0, -2600);
const PORTRAIT_HEIGHT = 10;
function placeSignal(pose: Pose, shot: Shot, w: number, h: number) {
  const slot = boxOf("portrait-slot");
  const sh = slot && slot.height > 40 ? slot.height : h * 0.6;
  const halfTan = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  const d = (PORTRAIT_HEIGHT * 1.06 * h) / (2 * halfTan * sh);
  pose.eye.copy(PORTRAIT_CENTER);
  pose.eye.z += d + flight.warp * 140;
  pose.look.copy(PORTRAIT_CENTER);
  shot.x = slot ? (slot.left + slot.width / 2) / w : 0.3;
  shot.y = slot ? (slot.top + slot.height / 2) / h : 0.5;
  shot.fov = FOV + flight.warp * 30;
}

/* ── event horizon ── holding off the hole, then falling straight in: the lens
   widens as it goes, and inside there is only black. */
function placeHole(pose: Pose, shot: Shot, w: number) {
  const fall = smoothstep(0.4, 1, flight.hole);
  const dist = (w >= 768 ? 28 : 40) * (1 - fall) + 1.6 * fall + flight.warp * 150;
  pose.eye.copy(HOLE_CENTER);
  pose.eye.y += 1.4 * (1 - fall);
  pose.eye.z += dist;
  pose.look.copy(HOLE_CENTER);
  shot.x = 0.5;
  shot.y = THREE.MathUtils.lerp(w >= 768 ? 0.49 : 0.42, 0.5, fall);
  shot.fov = FOV + fall * 40 + flight.warp * 30;
  return fall;
}

/* Laid flat (reduced motion), the system is a picture, not a film: the loop
   draws on demand only. This asks for frames for its first few seconds, while
   textures arrive and the scene settles, then lets it rest; a resize still
   redraws it. */
function Settle() {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const id = window.setInterval(() => invalidate(), 120);
    const stop = window.setTimeout(() => window.clearInterval(id), 4000);
    return () => {
      window.clearInterval(id);
      window.clearTimeout(stop);
    };
  }, [invalidate]);
  return null;
}

function Rig({ still }: { still: boolean }) {
  const { camera, size } = useThree();
  const cam = camera as THREE.PerspectiveCamera;

  /* The splines are rebuilt when the viewport changes: the hero framing's
     distance depends on how big the hero's column is. */
  const [hero, setHero] = useState(() => heroSpot(size.width, size.height));
  useEffect(() => {
    const measure = () => setHero(heroSpot(window.innerWidth, window.innerHeight));
    measure();
    // fonts and the hero's entrance can move the slot after mount
    const t = setTimeout(measure, 600);
    window.addEventListener("resize", measure);
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", measure);
    };
  }, [size.width, size.height]);

  const paths = useMemo(() => {
    // distance at which the system's span fills the slot
    const halfH = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const dist = (SYSTEM_SPAN * size.height) / (2 * halfH * Math.max(160, hero.size));
    const first = planetLayout[0];
    const last = planetLayout[planetLayout.length - 1];
    const k = planetDistance(size.width, size.height);
    const eyeOf = (p: (typeof planetLayout)[number]) =>
      p.eye.clone().sub(p.center).normalize().multiplyScalar(p.radius * k).add(p.center);
    const lastEye = eyeOf(last);
    const eyes = [
      HERO_DIR.clone().multiplyScalar(dist),
      // skimming low over the star, its light filling the bottom of the
      // screen, looking down the corridor of worlds
      new THREE.Vector3(0, 2.7, 6.2),
      ...planetLayout.map(eyeOf),
      lastEye.clone().add(new THREE.Vector3(0, 9, 24)),
    ];
    const looks = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(first.center.x * 0.25, -1.2, -20),
      ...planetLayout.map((p) => p.center),
      last.center.clone(),
    ];
    return {
      // the point just inside each planet's atmosphere, for the dive
      inside: planetLayout.map((p) => eyeOf(p).sub(p.center).normalize().multiplyScalar(p.radius * 1.02).add(p.center)),
      eye: new THREE.CatmullRomCurve3(eyes, false, "centripetal"),
      look: new THREE.CatmullRomCurve3(looks, false, "centripetal"),
    };
  }, [hero.size, size.width, size.height]);

  const pointer = useRef<Pointer>({ x: 0, y: 0, sx: 0, sy: 0 });
  // scratch for the held flight, never reallocated
  const fly = useMemo(() => ({ dir: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3() }), []);
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      pointer.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.current.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  // the pose and shot, written every frame, never reallocated
  const parts = useRef<{
    pose: Pose;
    shot: Shot;
    dive: { active: boolean; eye: THREE.Vector3; look: THREE.Vector3; x: number; y: number };
  } | null>(null);

  useFrame((state, delta) => {
    parts.current ??= {
      pose: { eye: new THREE.Vector3(), look: new THREE.Vector3() },
      shot: { x: 0.5, y: 0.5, fov: FOV },
      dive: { active: false, eye: new THREE.Vector3(), look: new THREE.Vector3(), x: 0.5, y: 0.5 },
    };
    const { pose, shot, dive } = parts.current;
    const w = size.width;
    const h = size.height;
    const dt = Math.min(delta, 0.05);
    const p = pointer.current;
    p.sx += (p.x - p.sx) * (1 - Math.exp(-dt * 2.5));
    p.sy += (p.y - p.sy) * (1 - Math.exp(-dt * 2.5));

    const scene = still ? null : measureScene(h);

    /* ── the other places: their own cameras, reached by warp ── */
    if (scene && scene.chapter !== "system" && !flight.dive) {
      flight.chapter = scene.chapter;
      sound.place(scene.chapter);
      flight.exit = scene.exit;
      const ease = 1 - Math.exp(-dt * 5.5);
      // (soft: a fast scroll into a new place must not snap the streaks on)
      flight.warp += (scene.warp - flight.warp) * (1 - Math.exp(-dt * 4));
      if (scene.chapter === "supernova") {
        flight.nova += (scene.nova - flight.nova) * ease;
        placeNova(pose, shot, scene.novaBehind, w, h, state.clock.elapsedTime);
        sway(pose, p, 0.8);
      } else if (scene.chapter === "log") {
        flight.log += (scene.log - flight.log) * ease;
        placeLog(pose, shot, w);
        sway(pose, p, 0.6);
      } else if (scene.chapter === "signal") {
        flight.sig += (scene.sig - flight.sig) * ease;
        placeSignal(pose, shot, w, h);
      } else {
        // the fall is never rushed: however fast the page is flung, the
        // camera falls at most this fast, so the whole fall is always seen
        const step = (scene.hole - flight.hole) * (1 - Math.exp(-dt * 3.2));
        const most = dt * 0.42;
        flight.hole += Math.max(-most, Math.min(most, step));
        if (placeHole(pose, shot, w) < 0.5) sway(pose, p, 0.7);
      }
      aim();
      return;
    }

    /* ── the system and the Descent ── */
    flight.chapter = "system";
    sound.place("system");
    flight.warp += (0 - flight.warp) * (1 - Math.exp(-dt * 9));
    if (!flight.dive) {
      flight.target = scene ? scene.target : 0;
      flight.exit = scene ? scene.exit : Math.min(1, window.scrollY / (h * 0.9));
      // the camera chases the scroll: quick, but never a jump
      const prev = flight.u;
      flight.u += (flight.target - flight.u) * (1 - Math.exp(-dt * 5.5));
      if (Math.abs(flight.target - flight.u) < 1e-4) flight.u = flight.target;
      flight.velocity = (flight.u - prev) / Math.max(dt, 1e-3);
      dive.active = false;
    }
    const u = flight.u;
    setStop(Math.round(u));

    const t = Math.min(1, u / LAST_STOP);
    paths.eye.getPoint(t, pose.eye);
    paths.look.getPoint(t, pose.look);

    /* The opening shot. The intro film leaves its sun where the hero's star
       is, as big as the star looks from HERO_PULL of the way out (see
       lib/hero-spot); the camera starts there, close in and swung round, and
       pulls back with a slow turn as the planets fly out of the star. */
    const pull = still ? 0 : launchPull() * (1 - smoothstep(0, 1, u));
    if (pull > 0) {
      AT.subVectors(pose.eye, pose.look)
        .multiplyScalar(1 - (1 - HERO_PULL) * pull)
        .applyAxisAngle(UP, -0.55 * pull);
      // lower, too: the system seen nearer edge-on, rising to the hero's view
      SIDE.crossVectors(AT, UP).normalize();
      AT.applyAxisAngle(SIDE, -0.22 * pull);
      pose.eye.addVectors(pose.look, AT);
    }

    // where the looked-at point sits on screen
    const pf = planetFrame(w);
    if (u < 1) {
      const k = smoothstep(0, 1, u);
      shot.x = THREE.MathUtils.lerp(hero.x, 0.5, k);
      shot.y = THREE.MathUtils.lerp(hero.y, 0.5, k);
    } else if (u <= LAST_STOP - 1) {
      const k = smoothstep(1, FIRST_PLANET, u);
      shot.x = THREE.MathUtils.lerp(0.5, pf.x, k);
      shot.y = THREE.MathUtils.lerp(0.5, pf.y, k);
    } else {
      // pulling back from the last world: it drops below the closing line
      const k = smoothstep(LAST_STOP - 1, LAST_STOP, u);
      shot.x = THREE.MathUtils.lerp(pf.x, 0.5, k);
      shot.y = THREE.MathUtils.lerp(pf.y, 0.86, k);
    }
    shot.fov = FOV + flight.warp * 30;

    /* The dive: from wherever the camera is, straight down into the planet,
       framing it dead centre, accelerating all the way in. */
    const d = flight.dive;
    if (d) {
      const spot = planetLayout[d.index];
      if (!dive.active) {
        dive.active = true;
        dive.eye.copy(pose.eye);
        dive.look.copy(pose.look);
        dive.x = shot.x;
        dive.y = shot.y;
      }
      const k = Math.min(1, (performance.now() - d.at) / DIVE_MS);
      pose.eye.lerpVectors(dive.eye, paths.inside[d.index], k * k * (1.6 - 0.6 * k));
      pose.look.lerpVectors(dive.look, spot.center, Math.min(1, k * 2.2));
      shot.x = THREE.MathUtils.lerp(dive.x, 0.5, Math.min(1, k * 1.6));
      shot.y = THREE.MathUtils.lerp(dive.y, 0.5, Math.min(1, k * 1.6));
    } else if (!still) {
      sway(pose, p, u < 1 ? 0.9 : 0.45);
    }

    aim();
    // the system's marks fade as it falls behind
    systemLook.k = 1 - smoothstep(0.85, 1.7, u);

    /** put the camera where the pose and shot say */
    function aim() {
      stepCruise(dt);
      sound.warp(Math.max(flight.warp, cruise.power * 0.6));
      // held to fly (lib/cruise): on into the view and steered, banking into
      // the turn; nothing at all once it has eased home
      const c = cruise.power;
      if (c > 0 || cruise.travel > 0) {
        fly.dir.subVectors(pose.look, pose.eye);
        const reach = fly.dir.length();
        fly.dir.normalize();
        fly.right.crossVectors(fly.dir, cam.up).normalize();
        fly.up.crossVectors(fly.right, fly.dir);
        pose.eye.addScaledVector(fly.dir, reach * cruise.travel);
        const left = reach * (1 - cruise.travel);
        pose.look
          .copy(pose.eye)
          .addScaledVector(fly.dir, left)
          .addScaledVector(fly.right, left * cruise.sx * 0.55)
          .addScaledVector(fly.up, -left * cruise.sy * 0.4);
      }
      cam.position.copy(pose.eye);
      cam.lookAt(pose.look);
      if (c > 0) cam.rotateZ(-cruise.sx * 0.32 * c);
      const fov = shot.fov + c * 16;
      if (Math.abs(cam.fov - fov) > 0.01) cam.fov = fov;
      cam.setViewOffset(w, h, (0.5 - shot.x) * w, (0.5 - shot.y) * h, w, h);
      cam.updateProjectionMatrix();
      flight.distance = pose.eye.length();
    }
  });

  return null;
}

/** The far stars ride with the camera, so they sit at infinity wherever it goes. */
function FarStars() {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ camera }) => {
    ref.current?.position.copy(camera.position);
  });
  return (
    <group ref={ref}>
      <Stars radius={120} depth={60} count={2200} factor={3.8} saturation={0} fade speed={0.5} />
    </group>
  );
}

/* Every shader the scene will ever use is compiled up front, hidden parts
   included (the supernova, the black hole, the stations): a shader is
   otherwise compiled the first time something drawn with it is drawn, and
   on Windows that compile is slow, so each part held the scroll the moment
   it was first reached. The compile is asked for without drawing and waited
   on off the main thread (KHR_parallel_shader_compile, through
   compileAsync): drawing everything once instead, as this used to, made the
   browser wait for every program at once, a single frame of five seconds
   during which the page took no input. In production the renderer also
   stops reading back each program's log (set where the canvas is created).
   onDone says when every program is ready: the scene only reports itself
   ready after that, so the intro film (which waits for it) never plays over
   a GPU still compiling. On a first visit, before the browser has any of
   them cached, those compiles had landed on the launch and stalled it. */
function WarmUp({ onDone }: { onDone?: () => void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    let live = true;
    // compile walks only what is visible: show everything for the moment
    // the compile is asked for (synchronously, before the promise), then
    // put it all back before anything is drawn
    const kept: [THREE.Object3D, boolean][] = [];
    scene.traverse((o) => {
      kept.push([o, o.visible]);
      o.visible = true;
    });
    let ready: Promise<unknown>;
    try {
      ready = gl.compileAsync(scene, camera);
    } finally {
      for (const [o, visible] of kept) o.visible = visible;
    }
    const done = () => {
      if (!live) return;
      invalidate();
      onDone?.();
    };
    ready.then(done, done);
    return () => {
      live = false;
    };
  }, [gl, scene, camera, invalidate, onDone]);
  return null;
}

/* ── resolution ─────────────────────────────────────────────────────────────
   How sharp the scene is drawn follows the machine, judged where the scene
   is heaviest: the work flight, its planets filling the screen. Judged on
   the hero instead (which is light, and runs at full speed on nearly
   anything), the scene used to sharpen itself there and then fly the
   planets at 40 frames a second. Every couple of seconds of the flight, a
   step down if the frames came slower than 60 a second, a step up if they
   came easily with room to spare; never above the screen's own sharpness,
   and never back up after a step down, so it can't see-saw. The choice is
   kept for the next visit. */
const DPR_KEY = "scene-dpr";
const JUDGE_S = 1.6;
function Resolution({ levels, at, onChange }: { levels: number[]; at: number; onChange: (i: number) => void }) {
  const run = useRef({ time: 0, frames: 0 });
  const fell = useRef(false);
  const level = useRef(at);
  useEffect(() => {
    level.current = at;
  }, [at]);
  useFrame((_, delta) => {
    const r = run.current;
    const work = boxOf("work");
    const h = window.innerHeight;
    // only while the planets have the screen, and only on running frames
    if (!work || work.top > 0 || work.bottom < h || delta > 0.25) {
      r.time = r.frames = 0;
      return;
    }
    r.time += delta;
    r.frames++;
    if (r.time < JUDGE_S) return;
    const each = r.time / r.frames;
    r.time = r.frames = 0;
    const i = level.current;
    let next = i;
    if (each > 1 / 54 && i > 0) {
      next = i - 1;
      fell.current = true;
    } else if (each < 1 / 59 && i < levels.length - 1 && !fell.current) next = i + 1;
    if (next === i) return;
    level.current = next;
    writeStore("local", DPR_KEY, String(levels[next]));
    onChange(next);
  });
  return null;
}

export default function Universe({
  held = false,
  launched = true,
  shown = true,
  still = false,
  onReady,
}: {
  /** drawn once and then still, while the intro film covers it */
  held?: boolean;
  launched?: boolean;
  /** faded out until the hero says the page is ready */
  shown?: boolean;
  /** reduced motion: the system stays in the hero and nothing flies */
  still?: boolean;
  onReady?: () => void;
}) {
  useLaunch(launched);
  /* Ready once a frame has been drawn and every shader is compiled (see
     WarmUp), or after a backstop, so a slow GPU never holds the page. */
  const gate = useRef({ frame: false, compiled: false, told: false });
  const readyRef = useRef(onReady);
  useEffect(() => {
    readyRef.current = onReady;
  }, [onReady]);
  const tell = useCallback(() => {
    const g = gate.current;
    if (g.told || !g.frame || !g.compiled) return;
    g.told = true;
    readyRef.current?.();
  }, []);
  const onFrame = useCallback(() => {
    gate.current.frame = true;
    tell();
  }, [tell]);
  const onCompiled = useCallback(() => {
    gate.current.compiled = true;
    tell();
  }, [tell]);
  useEffect(() => {
    const id = setTimeout(onCompiled, 6000);
    return () => clearTimeout(id);
  }, [onCompiled]);
  const accent = useAccent();
  const bodies = useBodies();

  /* Asleep once the scene has faded out behind the sections below the
     Descent: the render loop stops entirely rather than drawing a scene no one
     can see. Woken by the scroll that brings it back. */
  const [asleep, setAsleep] = useState(false);
  const fade = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const check = () => {
      raf = 0;
      const h = window.innerHeight;
      const shown = still ? 1 - Math.min(1, window.scrollY / (h * 0.9)) : measureScene(h).opacity;
      if (fade.current) fade.current.style.opacity = String(shown);
      setAsleep(shown <= 0.001);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(check);
    };
    check();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [still]);

  // a fresh page starts the flight from wherever it is scrolled to
  useEffect(() => {
    // a handle for inspecting the flight from the console while developing
    if (process.env.NODE_ENV !== "production") (window as unknown as { __flight: typeof flight }).__flight = flight;
    flight.dive = null;
    const m = measureTarget(window.innerHeight);
    flight.u = flight.target = still ? 0 : m.target;
  }, [still]);

  const phone = typeof window !== "undefined" && window.innerWidth < 768;
  /* Resolution follows the machine (see Resolution): a full-screen scene at
     1.5x on an integrated laptop GPU is the difference between a flight and
     a slideshow, and a sharp still frame is worth less than a smooth one.
     Never sharper than the screen itself: on a screen of one device pixel
     per CSS pixel, 1.5 drew more than twice the pixels anyone could see.
     A phone never goes below its CSS pixels, though: its screen packs about
     three device pixels into each, so a scene drawn at 0.75 was stretched
     four times over and fine relief came out in squares. */
  const screen = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  const levels = useMemo(
    () => [...new Set((phone ? [1, 1.5, 2] : [1, 1.25, 1.5]).map((k) => Math.min(screen, k)))],
    [phone, screen],
  );
  const [level, setLevel] = useState(() => {
    const kept = Number(readStore("local", DPR_KEY));
    const start = levels.indexOf(kept);
    if (start >= 0) return start;
    // a first visit starts one step down from the sharpest
    return Math.max(0, Math.min(levels.length - 1, 1));
  });
  const dpr = levels[Math.min(level, levels.length - 1)];

  return (
    <div
      aria-hidden
      className={`pointer-events-none fixed inset-0 transition-opacity duration-1000 ${shown ? "opacity-100" : "opacity-0"}`}
    >
      <div ref={fade} className="absolute inset-0">
        <Canvas
          camera={{ position: CAMERA_POSITION, fov: FOV, near: 0.1, far: 1200 }}
          frameloop={held || asleep || still ? "demand" : "always"}
          dpr={dpr}
          gl={{ antialias: true, powerPreference: "high-performance", alpha: true }}
          fallback={null}
          // A GPU reset (a phone backgrounding the tab, a busy GPU, a driver
          // crash) loses the context. three restores it by itself when the
          // browser hands it back, which is the usual case; only a context
          // that stays lost grounds the page (the scene's boundary steps aside).
          onCreated={({ gl }) => {
            // reading every program's log back is itself a wait on the GPU
            // (see WarmUp); keep it for development, where errors are useful
            if (process.env.NODE_ENV === "production") gl.debug.checkShaderErrors = false;
            const canvas = gl.domElement;
            let wait = 0;
            // Unmounting the scene (leaving the page) loses the context on
            // purpose: that is no failure, and must not ground the next home
            // page the visitor comes back to. Only a canvas still on the page
            // when the wait runs out counts.
            canvas.addEventListener("webglcontextlost", () => {
              window.clearTimeout(wait);
              wait = window.setTimeout(() => {
                if (canvas.isConnected) window.dispatchEvent(new Event("scene-lost"));
              }, 5000);
            });
            canvas.addEventListener("webglcontextrestored", () => window.clearTimeout(wait));
          }}
        >
          <Resolution levels={levels} at={level} onChange={setLevel} />
          <TextureUploader />
          <FirstFrame onReady={onFrame} />
          <Rig still={still} />
          {still && <Settle />}
          <SystemScene bodies={bodies} accent={accent} />
          {!still && <ProjectPlanets />}
          {!still && <CorridorDust color={accent} />}
          {!still && <Supernova behind={() => (document.getElementById("capabilities")?.dataset.pinned ?? "0") !== "1"} />}
          {!still && <FlightLog />}
          {!still && <BlackHole />}
          {!still && <Warp />}
          <FarStars />
          <WarmUp onDone={onCompiled} />
        </Canvas>
        {!still && <CruiseControls />}
      </div>
    </div>
  );
}
