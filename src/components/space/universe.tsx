"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { PerformanceMonitor, Stars } from "@react-three/drei";
import * as THREE from "three";
import {
  CAMERA_POSITION,
  FirstFrame,
  SystemScene,
  systemLook,
  useAccent,
  useBodies,
  useLaunch,
} from "./solar-system";
import { CorridorDust, ProjectPlanets, planetLayout } from "./project-planets";
import { Supernova, NOVA_CENTER } from "./supernova";
import { FlightLog, LOG_CENTER, route, logParam, legLengths, OVERVIEW_AT } from "./flight-log";
import { Warp } from "./warp";
import { BlackHole, HOLE_CENTER } from "./black-hole";
import { sound } from "@/lib/sound";
import { boxOf } from "@/lib/layout";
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
/** widest thing in the system, ring plus an icon, in scene units */
const SYSTEM_SPAN = 16.4;
const FOV = FLIGHT_FOV;
const DIVE_MS = 1500;

type Frame = { x: number; y: number };
/** where on screen (0–1) the hero's system sits: the centre of its slot as
 *  laid out at the top of the page, so the system holds still on screen as the
 *  hero text scrolls away from it */
function heroFrame(w: number, h: number): Frame & { size: number } {
  const slot = document.getElementById("system-slot");
  if (!slot) return { x: 0.72, y: 0.5, size: Math.min(w * 0.5, h * 0.8) };
  const r = slot.getBoundingClientRect();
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
function placeNova(pose: Pose, shot: Shot, behind: boolean, w: number, now: number) {
  const { nova, warp } = flight;
  const settle = smoothstep(0.75, 1.1, nova);
  const dist = 31 + settle * 9 + (nova > 0.5 ? -warp * 48 : warp * 150);
  pose.eye.set(Math.sin(now * 0.07) * 3, 2.5 + Math.cos(now * 0.05) * 1.2, dist).add(NOVA_CENTER);
  pose.look.copy(NOVA_CENTER);
  // the blast shakes the lens for a beat
  const shake = smoothstep(0.24, 0.3, nova) * (1 - smoothstep(0.3, 0.7, nova));
  pose.eye.x += (Math.random() - 0.5) * shake * 0.8;
  pose.eye.y += (Math.random() - 0.5) * shake * 0.8;
  const k = !behind && w >= 1024 ? settle : 0;
  shot.x = THREE.MathUtils.lerp(0.5, 0.67, k);
  shot.y = 0.5;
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
  const [hero, setHero] = useState(() => heroFrame(size.width, size.height));
  useEffect(() => {
    const measure = () => setHero(heroFrame(window.innerWidth, window.innerHeight));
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
      flight.exit = scene.exit;
      const ease = 1 - Math.exp(-dt * 5.5);
      flight.warp += (scene.warp - flight.warp) * (1 - Math.exp(-dt * 9));
      if (scene.chapter === "supernova") {
        flight.nova += (scene.nova - flight.nova) * ease;
        placeNova(pose, shot, scene.novaBehind, w, state.clock.elapsedTime);
        sway(pose, p, 0.8);
      } else if (scene.chapter === "log") {
        flight.log += (scene.log - flight.log) * ease;
        placeLog(pose, shot, w);
        sway(pose, p, 0.6);
      } else if (scene.chapter === "signal") {
        flight.sig += (scene.sig - flight.sig) * ease;
        placeSignal(pose, shot, w, h);
      } else {
        flight.hole += (scene.hole - flight.hole) * ease;
        if (placeHole(pose, shot, w) < 0.5) sway(pose, p, 0.7);
      }
      aim();
      return;
    }

    /* ── the system and the Descent ── */
    flight.chapter = "system";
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
      sound.warp(flight.warp);
      cam.position.copy(pose.eye);
      cam.lookAt(pose.look);
      if (Math.abs(cam.fov - shot.fov) > 0.01) cam.fov = shot.fov;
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
  /* Resolution follows the machine. It starts modest, steps up while frames
     come easily and back down when they don't: a full-screen scene at 1.5x on
     an integrated laptop GPU is the difference between a flight and a
     slideshow, and a sharp still frame is worth less than a smooth one. */
  const [dpr, setDpr] = useState(phone ? 1 : 1.25);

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
            const canvas = gl.domElement;
            let wait = 0;
            canvas.addEventListener("webglcontextlost", () => {
              window.clearTimeout(wait);
              wait = window.setTimeout(() => window.dispatchEvent(new Event("scene-lost")), 5000);
            });
            canvas.addEventListener("webglcontextrestored", () => window.clearTimeout(wait));
          }}
        >
          <PerformanceMonitor
            onIncline={() => setDpr(phone ? 1.25 : 1.5)}
            onDecline={() => setDpr(phone ? 0.75 : 1)}
            flipflops={3}
            onFallback={() => setDpr(phone ? 0.75 : 1)}
          />
          <FirstFrame onReady={onReady} />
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
        </Canvas>
      </div>
    </div>
  );
}
