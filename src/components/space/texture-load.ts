"use client";

import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";

/* ── pictures for the scene, without a stall ────────────────────────────────
   A picture loaded the usual way is decoded and sent to the graphics card on
   the main thread the first time it is drawn: for a planet's screen that was
   the middle of the flight, and each one held the scroll for a tenth of a
   second. Here the picture is decoded off the main thread (createImageBitmap)
   as soon as it arrives, and sent up by TextureUploader, one a frame, while
   the visitor is still on the hero, so by the time it is drawn it is waiting
   on the card. Where createImageBitmap is missing or refuses, the usual
   loader steps in. */

const waiting: THREE.Texture[] = [];

/** A texture that fills in once its picture has loaded; `onLoad` runs then
 *  (before it is sent up, so it can still set the colour space and such).
 *  `data`: the picture holds numbers rather than colours, and is read as
 *  stored, with no colour correction on the way in. */
export function loadTexture(url: string, onLoad?: (t: THREE.Texture) => void, { data = false } = {}): THREE.Texture {
  const t = new THREE.Texture();
  // one thrown away before its turn is never sent up
  t.addEventListener("dispose", () => {
    const i = waiting.indexOf(t);
    if (i >= 0) waiting.splice(i, 1);
  });
  const arrive = (image: TexImageSource, flipped: boolean) => {
    t.image = image;
    // a bitmap is turned the right way up as it is decoded: WebGL will not
    // flip one as it uploads it
    t.flipY = !flipped;
    t.needsUpdate = true;
    waiting.push(t);
    onLoad?.(t);
  };
  const fallback = () => new THREE.TextureLoader().load(url, (loaded) => arrive(loaded.image as HTMLImageElement, false));
  if (typeof createImageBitmap !== "function") {
    fallback();
    return t;
  }
  fetch(url, { credentials: "same-origin" })
    .then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.blob();
    })
    .then((blob) =>
      createImageBitmap(blob, {
        imageOrientation: "flipY",
        premultiplyAlpha: "none",
        ...(data ? { colorSpaceConversion: "none" as const } : {}),
      }),
    )
    .then((bitmap) => arrive(bitmap, true))
    .catch(fallback);
  return t;
}

/* None is sent up while the intro film hands over to the page, nor while
   the planets are flung into orbit after it: a big picture takes a few
   frames' worth of time to send, and dropped there, it showed. */
let holdUntil = 0;
if (typeof window !== "undefined") {
  window.addEventListener("boot-complete", () => (holdUntil = performance.now() + 2500), { once: true });
}

/** Sends the pictures that have arrived up to the graphics card, one a frame. */
export function TextureUploader() {
  const gl = useThree((s) => s.gl);
  useFrame(() => {
    if (!waiting.length || performance.now() < holdUntil || document.documentElement.hasAttribute("data-filming")) return;
    const t = waiting.shift();
    if (t && t.image) gl.initTexture(t);
  });
  return null;
}
