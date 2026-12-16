"use client";

import Link from "next/link";
import { ArrowUp, ArrowUpRight } from "lucide-react";
import { contact, projects } from "@/lib/data";
import { LocalTime } from "./local-time";

/** The close of the home page: where everything is, every way to reach me,
 *  and the time where I am. Dark like the rest of the night. */
export function SiteFooter() {
  const year = new Date().getFullYear();
  const cols: { title: string; links: { label: string; href: string; out?: boolean }[] }[] = [
    {
      title: "Explore",
      links: [
        { label: "Work", href: "/#work" },
        { label: "Capabilities", href: "/#capabilities" },
        { label: "Experience", href: "/#experience" },
        { label: "About", href: "/#about" },
      ],
    },
    {
      title: "Selected work",
      links: projects.slice(0, 5).map((p) => ({ label: p.title, href: `/work/${p.slug}` })),
    },
    {
      title: "Get in touch",
      links: [
        { label: contact.email, href: `mailto:${contact.email}` },
        { label: contact.phone, href: contact.phoneHref },
        { label: "WhatsApp", href: `https://wa.me/${contact.whatsapp}`, out: true },
        { label: "Résumé (PDF)", href: "/Asad-Shah-Resume.pdf", out: true },
      ],
    },
    {
      title: "Elsewhere",
      links: [
        { label: "GitHub", href: contact.github, out: true },
        { label: "LinkedIn", href: contact.linkedin, out: true },
      ],
    },
  ];

  return (
    <footer className="relative mt-20 border-t border-line pt-14">
      <div className="flex flex-col gap-8 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-sans text-[clamp(1.9rem,4vw,3rem)] font-semibold leading-none tracking-[-0.04em] text-fg">
            Asad Shah<span className="text-accent">.</span>
          </p>
          <p className="mt-3 max-w-sm text-body leading-relaxed text-fg/70">
            Full-stack developer building AI products, from the first schema to the screen people use.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-2 rounded-full border border-accent/30 bg-accent/10 px-3.5 py-1.5 text-xs text-accent">
            <span className="relative flex size-1.5">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-accent opacity-60" />
              <span className="relative inline-flex size-1.5 rounded-full bg-accent" />
            </span>
            Available for work
          </span>
          <button
            type="button"
            onClick={() =>
              window.matchMedia("(prefers-reduced-motion: reduce)").matches
                ? window.scrollTo({ top: 0 })
                : window.dispatchEvent(new CustomEvent("scroll-to", { detail: "top" }))
            }
            className="flex items-center gap-1.5 rounded-full border border-line px-3.5 py-1.5 text-xs text-fg/80 transition-colors hover:border-accent hover:text-accent"
          >
            <ArrowUp aria-hidden className="size-3.5" />
            Back to top
          </button>
        </div>
      </div>

      <nav aria-label="Footer" className="mt-12 grid grid-cols-2 gap-x-6 gap-y-10 md:grid-cols-4">
        {cols.map((c) => (
          <div key={c.title}>
            <p className="eyebrow text-muted">{c.title}</p>
            <ul className="mt-4 space-y-2.5">
              {c.links.map((l) => (
                <li key={l.label}>
                  {l.out ? (
                    <a
                      href={l.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group inline-flex items-center gap-1 break-words text-sm text-fg/80 transition-colors hover:text-accent"
                    >
                      <Breakable text={l.label} />
                      <ArrowUpRight aria-hidden className="size-3 opacity-50 transition-opacity group-hover:opacity-100" />
                    </a>
                  ) : (
                    <Link href={l.href} className="break-words text-sm text-fg/80 transition-colors hover:text-accent">
                      <Breakable text={l.label} />
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      {/* aligned to the same right edge as everything above; the room the
          assistant's orb needs is left below the last line instead */}
      <div className="mt-14 flex flex-col items-start justify-between gap-3 border-t border-line pb-28 pt-7 font-sans text-note text-fg/60 sm:flex-row sm:items-center">
        <p>
          © {year} Asad Shah · {contact.location}
        </p>
        <LocalTime />
      </div>
    </footer>
  );
}

/** An address breaks after its @, if it must, not wherever the column ends
 *  (break-all split the email as "…@gmail.c" / "om" on a phone). */
function Breakable({ text }: { text: string }) {
  const at = text.indexOf("@");
  if (at <= 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at + 1)}
      <wbr />
      {text.slice(at + 1)}
    </>
  );
}
