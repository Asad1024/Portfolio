"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, Mail } from "lucide-react";
import { contact } from "@/lib/data";
import { Magnetic } from "./magnetic";

/* The email address as a button that copies it: most people reaching out
   from a portfolio want the address in their own mail, not a mail app
   opening. Pointing at it rolls the address up to say what a click does;
   clicking rolls it on to say it's done. It goes back once the pointer or
   focus leaves (a timer would take the confirmation away mid-glance), or
   after a few seconds on a touch screen, which has no "leave". Beside it, a
   small button opens the mail app for those who do want that. */

type State = "idle" | "copied" | "failed";

export function CopyEmail() {
  const [state, setState] = useState<State>("idle");
  const touchReset = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(touchReset.current), []);

  const copy = async (e: React.MouseEvent<HTMLButtonElement>) => {
    const touch = (e.nativeEvent as PointerEvent).pointerType === "touch";
    try {
      await navigator.clipboard.writeText(contact.email);
      setState("copied");
    } catch {
      // no clipboard (an insecure page, a refusal): say so rather than pretend
      setState("failed");
    }
    clearTimeout(touchReset.current);
    if (touch) touchReset.current = setTimeout(() => setState("idle"), 3000);
  };
  const reset = () => setState("idle");

  const done = state === "failed" ? "Couldn't copy it" : "Copied to clipboard";
  return (
    <>
      <Magnetic>
        <button
          type="button"
          onClick={copy}
          onMouseLeave={reset}
          onBlur={reset}
          data-state={state}
          className="copy-mail btn btn-solid btn-lg"
          aria-label={state === "copied" ? `${contact.email}, copied to clipboard` : `Copy the email address ${contact.email}`}
        >
          <span aria-hidden className="copy-mail-window">
            <span className="copy-mail-roll">
              <span>{contact.email}</span>
              <span>Click to copy</span>
              <span>{done}</span>
            </span>
          </span>
          {state === "copied" ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}
          <span role="status" className="sr-only">
            {state === "copied" ? "Email copied to clipboard" : state === "failed" ? "Couldn't copy the email" : ""}
          </span>
        </button>
      </Magnetic>
      <Magnetic>
        <a href={`mailto:${contact.email}`} className="btn btn-ghost btn-lg !px-3.5" aria-label="Write in your mail app">
          <Mail aria-hidden className="size-4" />
        </a>
      </Magnetic>
    </>
  );
}
