"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { flight } from "@/lib/flight";
import { cruise } from "@/lib/cruise";
import { mulberry32 } from "./solar-system";

/* ── light speed ────────────────────────────────────────────────────────────
   The jump between places. Streaks of light ride with the camera, pointing
   down its line of sight, stretching and brightening with `flight.warp`;
   the rig widens the lens at the same time. Nothing draws at all while the
   camera is cruising. */

const COUNT = 520;

export function Warp() {
  const group = useRef<THREE.Group>(null);
  const lines = useRef<THREE.LineSegments>(null);
  // where each streak is: moved every frame, so held in a ref, not a memo
  const seeds = useRef(
    (() => {
      const r = mulberry32(99);
      return Array.from({ length: COUNT }, () => {
        const a = r() * Math.PI * 2;
        const rad = 2.5 + Math.pow(r(), 0.7) * 26;
        return { x: Math.cos(a) * rad, y: Math.sin(a) * rad, z: -r() * 160, speed: 0.6 + r() * 0.8 };
      });
    })(),
  );
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(COUNT * 6), 3));
    const col = new Float32Array(COUNT * 6);
    const cyan = new THREE.Color("#7fe9ff");
    const violet = new THREE.Color("#b7a3ff");
    const white = new THREE.Color("#ffffff");
    for (let i = 0; i < COUNT; i++) {
      const hue = (i * 0.618) % 1;
      const c = hue < 0.5 ? cyan : hue < 0.8 ? white : violet;
      // the head bright, the tail fading to nothing
      c.toArray(col, i * 6);
      new THREE.Color(0, 0, 0).toArray(col, i * 6 + 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return g;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame(({ camera }, delta) => {
    // the jumps between places, and the held flight (lib/cruise)
    const w = Math.max(flight.warp, cruise.power * 0.75);
    const g = group.current;
    if (!g) return;
    g.visible = w > 0.01;
    if (!g.visible) return;
    g.position.copy(camera.position);
    g.quaternion.copy(camera.quaternion);
    const geo = lines.current?.geometry;
    if (!geo) return;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const len = 2 + w * w * 38;
    const dt = Math.min(delta, 0.05);
    for (let i = 0; i < COUNT; i++) {
      const s = seeds.current[i];
      // stream toward the camera, wrapping round to the far end
      s.z += dt * (40 + w * 260) * s.speed;
      if (s.z > -1) s.z -= 160;
      pos.setXYZ(i * 2, s.x, s.y, s.z);
      pos.setXYZ(i * 2 + 1, s.x, s.y, s.z - len * s.speed);
    }
    pos.needsUpdate = true;
    const mat = lines.current?.material as THREE.LineBasicMaterial | undefined;
    if (mat) mat.opacity = Math.min(1, w * 1.4);
  });

  return (
    <group ref={group} visible={false}>
      <lineSegments ref={lines} geometry={geometry} frustumCulled={false} raycast={() => null}>
        <lineBasicMaterial vertexColors transparent opacity={0} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </lineSegments>
    </group>
  );
}
