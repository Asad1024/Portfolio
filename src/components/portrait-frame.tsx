"use client";

import { profile } from "@/lib/data";
import { useFlightMode } from "./space/use-flight-mode";
import { PortraitBeam } from "./portrait-beam";

/** the photograph with the wall behind it cut away, so the person stands in
 *  the beam on their own (made from profile.photo) */
const CUT_OUT = "/profile-cut.webp";

/** The photo when there is one, projected up into a beam of light as an
 *  incoming transmission; until then a monogram that looks intended, not like
 *  a missing image. */
export function Portrait() {
  const fly = useFlightMode() === "fly";
  const initials = profile.name
    .split(" ")
    .map((w) => w[0])
    .join("");

  return (
    <div
      className={`group relative aspect-[4/5] overflow-hidden rounded-3xl border border-line lg:aspect-auto lg:h-full lg:min-h-[24rem] ${
        fly && profile.photo ? "bg-transparent" : "bg-void"
      }`}
    >
      {profile.photo ? (
        /* In flight the slot is where the camera centres its signal shot, so
           the stars behind the beam line up with it as the page scrolls. */
        <div id={fly ? "portrait-slot" : undefined} className="tele-grid absolute inset-0">
          <div role="img" aria-label={`${profile.name}, full-stack developer`} className="absolute inset-0">
            <PortraitBeam src={CUT_OUT} />
            <div className="pointer-events-none absolute left-0 top-0 p-5 pt-12">
              <p className="flex items-center gap-2 font-mono text-micro uppercase tracking-[0.2em] text-accent/85">
                <span className="relative inline-flex size-1.5 rounded-full bg-accent" />
                Incoming transmission
              </p>
              <p className="mt-1.5 text-base font-semibold tracking-tight text-fg">{profile.name}</p>
              <p className="text-xs text-muted">Full-stack developer · available</p>
            </div>
          </div>
        </div>
      ) : (
        <div aria-label={profile.name} role="img" className="tele-grid absolute inset-0">
          <div className="absolute inset-0 bg-[radial-gradient(60%_50%_at_50%_45%,color-mix(in_oklab,var(--accent)_22%,transparent),transparent_70%)]" />
          {[78, 58, 38].map((size, i) => (
            <span
              key={size}
              aria-hidden
              className="absolute left-1/2 top-[45%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-accent/20"
              style={{
                width: `${size}%`,
                aspectRatio: "1",
                opacity: 1 - i * 0.15,
              }}
            />
          ))}
          <span
            aria-hidden
            className="marker-orbit absolute left-1/2 top-[45%] block size-[78%] -translate-x-1/2 -translate-y-1/2"
            style={{ aspectRatio: "1", height: "auto" }}
          >
            <span className="absolute left-1/2 top-0 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent shadow-[0_0_16px_4px_var(--ring)]" />
          </span>
          <span className="absolute left-1/2 top-[45%] -translate-x-1/2 -translate-y-1/2 font-sans text-[clamp(5rem,12vw,8.5rem)] font-semibold leading-none tracking-[-0.05em] text-fg">
            {initials}
          </span>
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 bg-gradient-to-t from-bg/95 via-bg/70 to-transparent p-5 pt-14">
            <div>
              <p className="text-lg font-semibold tracking-tight text-fg">{profile.name}</p>
              <p className="text-sm text-muted">Full-stack developer</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
