"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { BrandMark } from "./brand-mark";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { Magnetic } from "./magnetic";
import { TalkMenu } from "./talk-menu";
import { SoundToggle } from "./sound-toggle";
import { useScrollLock } from "@/lib/use-scroll-lock";
import { onTick } from "@/lib/ticker";

const links = [
  { href: "/#work", label: "Work" },
  { href: "/#capabilities", label: "Capabilities" },
  { href: "/#experience", label: "Experience" },
  { href: "/#about", label: "About" },
  { href: "/#contact", label: "Contact" },
];

// nothing to subscribe to: `mounted` below only tells server from client
const noSubscribe = () => () => {};

/* The thin bar along the top that fills as the page is read. Each frame it
   reads only the scroll position: the page's length is measured once and
   again only when the page changes size (asking for it every frame made the
   browser redo the page's layout mid-frame). It eases after the scroll, and
   sleeps once it has caught up. */
function ScrollProgress() {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = document.documentElement;
    let span = 1;
    const measure = () => {
      span = Math.max(1, root.scrollHeight - window.innerHeight);
    };
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(document.body);
    window.addEventListener("resize", measure);
    let shown = -1;
    let at = Math.min(1, window.scrollY / span);
    const off = onTick(() => {
      const to = Math.min(1, Math.max(0, window.scrollY / span));
      at += (to - at) * 0.18;
      if (Math.abs(to - at) < 0.0005) at = to;
      // written only when it moves by a visible amount
      if (Math.abs(at - shown) < 0.0002) return;
      shown = at;
      if (bar.current) bar.current.style.transform = `scaleX(${at})`;
    });
    return () => {
      off();
      seen.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);
  return <div ref={bar} className="absolute inset-x-0 top-0 h-px origin-left bg-accent" style={{ transform: "scaleX(0)" }} />;
}

export function Nav() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [docked, setDocked] = useState(false);
  const mounted = useSyncExternalStore(noSubscribe, () => true, () => false);

  /* Which section you're actually in. The nav had no idea before — every link
     looked identical the whole way down the page, so it told you where you
     could go but never where you were.

     Read from the page on scroll rather than by an IntersectionObserver: a
     section can be swapped for a new element after the nav mounts (the
     flight's pinned sections are rebuilt when the mode settles), and an
     observer left watching the old one never lights its link again. Looking
     each id up as the page moves always finds the live one. The band runs
     from under the fixed header to 45% of the way down the screen. */
  useEffect(() => {
    const ids = links.map((l) => l.href.split("#")[1]);
    /* sections that belong to a link without being its target: the chart of
       every project is still Work, and the far side of the event horizon (the
       footer included) is still Contact */
    const PART_OF: Record<string, string> = { "all-work": "work", "other-side": "contact" };
    const watched = [...ids, ...Object.keys(PART_OF)];
    let raf = 0;
    const read = () => {
      raf = 0;
      const top = 72;
      const bottom = window.innerHeight * 0.45;
      let found: string | null = null;
      // the later section wins a hand-over: it is the one being scrolled into
      for (const id of watched) {
        const r = document.getElementById(id)?.getBoundingClientRect();
        if (r && r.bottom > top && r.top < bottom) found = PART_OF[id] ?? id;
      }
      setActive(found);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(read);
    };
    read();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  /* The header has no panel at the top of the page and grows one as you
     leave it. A permanently filled bar sits over the hero as a black stripe
     across the sky; with nothing behind it, there is nothing for it to
     separate from and nothing worth blurring. */
  useEffect(() => {
    const onScroll = () => setDocked(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useScrollLock(menuOpen);

  // The open menu is a modal: Escape closes it, focus moves into it, and Tab
  // cycles between its links and the close button (which stays in the
  // header, outside the menu's own element). Closing hands focus back to the
  // button that opened it.
  const burger = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const opener = burger.current;
    const focusables = () => [
      ...(opener ? [opener] : []),
      ...(sheet.current?.querySelectorAll<HTMLElement>("a[href], button") ?? []),
    ];
    // after the sheet has mounted
    const t = window.setTimeout(() => focusables()[1]?.focus({ preventScroll: true }), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        return;
      }
      if (e.key !== "Tab") return;
      const all = focusables();
      if (!all.length) return;
      const i = all.indexOf(document.activeElement as HTMLElement);
      const next = e.shiftKey ? (i <= 0 ? all.length - 1 : i - 1) : i === all.length - 1 || i < 0 ? 0 : i + 1;
      e.preventDefault();
      all[next].focus();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
      // only if focus was still in the menu (a link that navigated moves it on)
      const at = document.activeElement;
      if (at === document.body || at?.closest("#mobile-menu")) opener?.focus({ preventScroll: true });
    };
  }, [menuOpen]);

  return (
    <header className="fixed inset-x-0 top-0 z-50">
      {/* The glass, on a layer of its own that only ever fades. Docking used
          to transition the header's backdrop-filter itself, so for half a
          second every frame re-blurred the page at a new radius — the hitch
          at the start of every jump down from the hero. Opacity is the
          compositor's job; the blur stays one fixed, moderate radius. */}
      <div
        aria-hidden
        className={`pointer-events-none absolute inset-0 bg-bg/70 backdrop-blur-md transition-opacity duration-500 ${
          docked || menuOpen ? "opacity-100" : "opacity-0"
        }`}
      />
      <div
        aria-hidden
        className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ${
          docked || menuOpen ? "opacity-100" : "opacity-0"
        }`}
        style={{
          background:
            "linear-gradient(to bottom, color-mix(in oklab, var(--accent) 6%, transparent), transparent 78%)",
        }}
      />

      {/* A hairline that fades out at both ends instead of running wall to
          wall. A full-width rule draws a hard line across the page; one that
          dissolves at the edges reads as the near edge of a surface. */}
      <div
        aria-hidden
        className={`pointer-events-none absolute inset-x-0 bottom-0 h-px transition-opacity duration-500 ${
          docked || menuOpen ? "opacity-100" : "opacity-0"
        }`}
        style={{
          background:
            "linear-gradient(to right, transparent, color-mix(in oklab, var(--accent) 38%, transparent) 18%, color-mix(in oklab, var(--fg) 16%, transparent) 50%, color-mix(in oklab, var(--accent) 38%, transparent) 82%, transparent)",
        }}
      />
      {/* scroll progress */}
      <ScrollProgress />
      <nav className="relative mx-auto flex h-16 max-w-shell items-center justify-between px-6">
        <Magnetic>
          <Link href="/" className="group flex items-center gap-2" onClick={() => setMenuOpen(false)}>
            <BrandMark bare className="h-[18px] w-auto shrink-0" />
            <span className="whitespace-nowrap text-body font-semibold tracking-tight text-fg max-[359px]:sr-only">Asad Shah</span>
          </Link>
        </Magnetic>

        <div className="hidden items-center gap-1 md:flex">
          {links.map((l) => {
            const on = active === l.href.split("#")[1];
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={on ? "true" : undefined}
                className="group relative inline-flex items-center rounded-full px-3 py-1.5 text-note transition-colors"
              >
                <span
                  className={`transition-colors duration-300 ${
                    on ? "text-fg" : "text-muted group-hover:text-fg"
                  }`}
                >
                  {l.label}
                </span>
                {/* underline: held for the section you're in, wiped in on hover
                    for the ones you aren't */}
                <span
                  aria-hidden
                  className={`absolute inset-x-3 -bottom-px h-px origin-left bg-accent transition-transform duration-300 ${
                    on ? "scale-x-100" : "scale-x-0 group-hover:scale-x-100"
                  }`}
                />
              </Link>
            );
          })}
        </div>

        <div className="flex items-center gap-3">
          {/* No search chip here any more: the assistant answers anything a
              search could, and has its own button on every page. The command
              palette is still a keystroke away (Ctrl K / ⌘K, see
              command-palette) for anyone who wants to jump straight to a page.
              The header's one action is getting in touch. */}
          <SoundToggle />
          <TalkMenu />

          {/* hamburger — mobile only */}
          <button
            ref={burger}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            onClick={() => setMenuOpen((o) => !o)}
            className="flex size-9 flex-col items-center justify-center gap-[5px] rounded-full border border-line md:hidden"
          >
            <motion.span
              animate={menuOpen ? { rotate: 45, y: 3.5 } : { rotate: 0, y: 0 }}
              className="block h-px w-4 bg-fg"
            />
            <motion.span
              animate={menuOpen ? { rotate: -45, y: -3.5 } : { rotate: 0, y: 0 }}
              className="block h-px w-4 bg-fg"
            />
          </button>
        </div>
      </nav>

      {/* Mobile menu, portalled to <body>: when the header itself carried the
          backdrop-filter it became the containing block for any fixed child,
          which clipped the overlay to the 64px bar. Kept out of the header so
          nothing styled on it can do that again. */}
      {mounted &&
        createPortal(
      <AnimatePresence>
        {menuOpen && (
          <motion.div
            ref={sheet}
            id="mobile-menu"
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="fixed inset-0 top-16 z-[45] bg-bg md:hidden"
          >
            <div className="flex h-full flex-col justify-between px-6 py-10">
              <div className="flex flex-col gap-2">
                {links.map((l, i) => (
                  <motion.div
                    key={l.href}
                    initial={{ opacity: 0, x: -24 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ delay: 0.06 * i, duration: 0.35, ease: [0.21, 0.6, 0.35, 1] }}
                  >
                    <Link
                      href={l.href}
                      onClick={() => setMenuOpen(false)}
                      className="group flex items-baseline gap-4 border-b border-line py-5"
                    >
                      <span className="font-sans text-4xl font-semibold tracking-[-0.03em] transition-colors group-hover:text-accent">
                        {l.label}
                      </span>
                    </Link>
                  </motion.div>
                ))}
              </div>
              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ delay: 0.3 }}
                className="font-sans text-xs text-muted"
              >
                Asad Shah · Full-stack developer
              </motion.p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>,
          document.body,
        )}
    </header>
  );
}
