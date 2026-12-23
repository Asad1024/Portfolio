"use client";

import { readStore, writeStore } from "./storage";

/* ── the visitor's name, written in the sky ──────────────────────────────────
   A visitor can give the site their name, and the opening film writes it in
   light before it writes mine (components/preloader). It comes one of two
   ways: a link made for them (…/?for=Sarah, so a recruiter's link greets them
   by name), or the visitor writing it in themselves from the hero.

   The name is kept in this browser only (localStorage) and never sent
   anywhere. The ?for= is taken out of the address once read, so a link
   copied from the bar is a clean one. */

const KEY = "guest-name";
const EVENT = "guest-change";
export const GUEST_MAX = 24;

/** Letters (any script), spaces and a little punctuation, tidied and cut to
 *  length; anything else is dropped. Empty when there is nothing left. */
export function cleanName(raw: string) {
  return raw
    .replace(/<[^>]*>/g, " ")
    .replace(/[^\p{L}\p{M}\p{N} .'&-]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, GUEST_MAX)
    .trim();
}

export function getGuest(): string {
  return cleanName(readStore("local", KEY) ?? "");
}

export function setGuest(name: string | null) {
  const n = name ? cleanName(name) : "";
  writeStore("local", KEY, n || null);
  window.dispatchEvent(new CustomEvent(EVENT));
}

/** Reads a ?for= name from the address, keeps it, and tidies the address.
 *  True when the link carried a name. */
export function takeGuestFromUrl(): boolean {
  try {
    const url = new URL(window.location.href);
    const raw = url.searchParams.get("for");
    if (raw === null) return false;
    url.searchParams.delete("for");
    history.replaceState(history.state, "", url.pathname + url.search + url.hash);
    const n = cleanName(raw);
    if (n) setGuest(n);
    return !!n;
  } catch {
    return false;
  }
}

export function subscribeGuest(l: () => void) {
  window.addEventListener(EVENT, l);
  window.addEventListener("storage", l);
  return () => {
    window.removeEventListener(EVENT, l);
    window.removeEventListener("storage", l);
  };
}

/** Plays the opening film again from the top, now with the name in it. */
export function replayFilm() {
  writeStore("session", "booted", null);
  // a full load on purpose: the film only ever plays as the page opens
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign("/");
}
