/* ── shared shader code ─────────────────────────────────────────────────────
   The value noise every procedural surface on the site is built from: the
   sun's churning photosphere, the project planets and the black hole's disk. One definition, spliced into each shader, so a
   change to the noise changes it everywhere.

   Each shader keeps its own fbm (they differ in octaves and lacunarity on
   purpose), built on these. */

/** hash3 / vnoise3: value noise over 3D space, 0–1 */
export const NOISE_3D = /* glsl */ `
  // sine-free (after Dave Hoskins): a sin() hash loses its precision once
  // the lattice coordinates grow, as they do in the finer octaves, and the
  // noise then breaks into visible square blocks on many GPUs
  float hash3(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float vnoise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y),
      f.z);
  }
`;

/** hash2 / vnoise2: value noise over a plane, 0–1 */
export const NOISE_2D = /* glsl */ `
  float hash2(vec2 p) { vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float vnoise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
  }
`;
