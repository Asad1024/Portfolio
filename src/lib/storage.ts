/* ── storage, safely ─────────────────────────────────────────────────────────
   localStorage and sessionStorage can throw just by being touched (Safari in
   some private modes, any browser with site data blocked, a sandboxed
   frame). Every read and write on the site goes through here, so a blocked
   store means "nothing remembered", never a crashed page. */

type Area = "local" | "session";

function area(kind: Area): Storage | null {
  try {
    return kind === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

export function readStore(kind: Area, key: string): string | null {
  try {
    return area(kind)?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** writes the value, or removes the key when it is null */
export function writeStore(kind: Area, key: string, value: string | null) {
  try {
    const a = area(kind);
    if (!a) return;
    if (value === null) a.removeItem(key);
    else a.setItem(key, value);
  } catch {
    // full or blocked: the site works the same, it just won't remember
  }
}
