"use client";

import { useSyncExternalStore } from "react";
import { sound } from "@/lib/sound";

/** The soundtrack's switch, in the header: four small bars that dance while
 *  the music plays and lie flat when it is off. */
export function SoundToggle() {
  const on = useSyncExternalStore(
    (fn) => sound.subscribe(fn),
    () => sound.on,
    () => false,
  );
  return (
    <button
      type="button"
      onClick={() => sound.toggle()}
      aria-pressed={on}
      aria-label={on ? "Turn sound off" : "Turn sound on"}
      title={on ? "Sound on" : "Sound off"}
      data-on={on ? "" : undefined}
      className="sound-toggle flex size-9 items-center justify-center rounded-full border border-line text-fg/70 transition-colors duration-300 hover:border-accent/60 hover:text-fg data-[on]:border-accent/40 data-[on]:text-accent"
    >
      <span aria-hidden className="flex h-3.5 items-end gap-[2.5px]">
        <i />
        <i />
        <i />
        <i />
      </span>
    </button>
  );
}
