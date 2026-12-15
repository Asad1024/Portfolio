import { contact } from "@/lib/data";
import { Reveal } from "./reveal";
import { Magnetic } from "./magnetic";
import { SiteFooter } from "./site-footer";
import { GithubGraph } from "./github-graph";
import { ArrowUpRight, Download } from "lucide-react";

/** Every way to reach me, as one row of buttons. `light` sets them for the
 *  white page past the event horizon. */
export function ContactLinks({ className = "" }: { className?: string }) {
  return (
    <div className={`flex flex-wrap items-center gap-3 ${className}`}>
      <Magnetic>
        <a
          href={`mailto:${contact.email}`}
          className="btn btn-solid btn-lg"
        >
          {contact.email}
          <ArrowUpRight aria-hidden className="size-4" />
        </a>
      </Magnetic>
      <Magnetic>
        <a
          href={contact.phoneHref}
          className="btn btn-ghost btn-lg"
        >
          {contact.phone}
        </a>
      </Magnetic>
      <Magnetic>
        <a
          href="/Asad-Shah-Resume.pdf"
          target="_blank"
          rel="noreferrer"
          className="btn btn-ghost btn-lg"
        >
          <Download aria-hidden className="size-4" />
          Résumé
        </a>
      </Magnetic>
      <Magnetic>
        <a
          href={contact.github}
          target="_blank"
          rel="noreferrer"
          className="btn btn-ghost btn-lg"
        >
          GitHub
        </a>
      </Magnetic>
      <Magnetic>
        <a
          href={contact.linkedin}
          target="_blank"
          rel="noreferrer"
          className="btn btn-ghost btn-lg"
        >
          LinkedIn
        </a>
      </Magnetic>
    </div>
  );
}

export function Contact() {
  return (
    <section id="contact" className="relative scroll-mt-24 overflow-hidden">
      {/* Planet limb closing the page: one very large ellipse whose top arc is
          all that clears the container, lit along the edge. The page has been
          in open space the whole way down, so arriving somewhere gives the
          scroll an ending. */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-80 overflow-hidden">
        <div
          className="absolute left-1/2 top-28 h-[110rem] w-[220%] -translate-x-1/2 rounded-[50%] border-t"
          style={{
            borderColor: "color-mix(in oklab, var(--accent) 45%, transparent)",
            background:
              "radial-gradient(ellipse at 50% 0%, color-mix(in oklab, var(--accent) 13%, transparent), transparent 42%)",
            boxShadow: "0 -18px 70px -20px var(--ring)",
          }}
        />
      </div>

      <div className="relative mx-auto max-w-shell px-6 pb-44 pt-12 sm:pb-52 sm:pt-14">
        <Reveal>
          <p className="flex items-center gap-3 eyebrow">
            <span className="text-accent">05</span>
            <span aria-hidden className="h-px w-8 bg-accent/50" />
            <span className="text-muted">Contact</span>
          </p>
          <h2 className="h-display mt-6 max-w-5xl">
            Let&apos;s build something <br className="hidden sm:block" />
            <span className="text-accent text-glow">worth shipping.</span>
          </h2>
          <p className="mt-6 max-w-xl text-lead leading-relaxed text-muted">
            Open to full-time roles and freelance builds. Tell me what you&apos;re making and where
            it needs to go.
          </p>
        </Reveal>

        <Reveal delay={0.15}>
          <ContactLinks className="mt-9" />
        </Reveal>

        {/* live proof: the actual contribution graph */}
        <Reveal delay={0.2}>
          <GithubGraph />
        </Reveal>

        <SiteFooter />
      </div>
    </section>
  );
}
