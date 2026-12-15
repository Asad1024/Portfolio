"use client";

import { useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, RotateCw } from "lucide-react";

/* Something on a page broke. It stays inside the same sky as the 404, with
   the two ways forward a visitor wants: try again, or go home. */
export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <section className="relative mx-auto flex min-h-[100svh] max-w-shell flex-col items-center justify-center px-6 py-32 text-center">
      <div aria-hidden className="relative flex size-48 items-center justify-center">
        <span className="absolute inset-0 rounded-full border border-accent/20" />
        <span className="absolute inset-6 rounded-full border border-dashed border-accent/15" />
        <span className="size-3 rounded-full bg-accent shadow-[0_0_18px_5px_var(--ring)]" />
      </div>
      <h1 className="mt-10 font-sans text-[clamp(2.2rem,5vw,3.5rem)] font-semibold tracking-[-0.04em]">
        Signal <span className="text-accent">lost.</span>
      </h1>
      <p className="mt-4 max-w-md text-lead leading-relaxed text-muted">
        Something on this page failed to load. Trying again usually brings it back.
      </p>
      <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
        <button type="button" onClick={() => retry()} className="btn btn-solid btn-lg">
          <RotateCw aria-hidden className="size-4" />
          Try again
        </button>
        <Link href="/" className="btn btn-ghost btn-lg">
          <ArrowLeft aria-hidden className="size-4" />
          Back to home
        </Link>
      </div>
    </section>
  );
}
