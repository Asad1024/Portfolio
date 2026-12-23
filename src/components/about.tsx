import Link from "next/link";
import { projects } from "@/lib/data";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";
import { ArrowUpRight, Briefcase, Building2, Layers, Lock, MapPin, Package, ShieldCheck, type LucideIcon } from "lucide-react";
import { CountUp } from "./count-up";
import { Tilt } from "./tilt";
import { Portrait } from "./portrait-frame";

/* How I work, as claims each backed by a project you can open, rather than
   slogans anyone could put on a page; shown as three small cards. */
const principles: { title: string; body: string; proof: string; icon: LucideIcon }[] = [
  {
    icon: Layers,
    title: "Slow work goes on a queue",
    body: "Sends, renders, enrichment, and AI replies run as jobs, so a slow provider never stalls the person clicking.",
    proof: "outbound-copilot",
  },
  {
    icon: ShieldCheck,
    title: "AI drafts, rules decide",
    body: "Every AI feature ships with a gate: approval rules, a grounding badge, or a fail-closed check.",
    proof: "voice-agents",
  },
  {
    icon: Lock,
    title: "Sensitive data stays local",
    body: "When the input is source code or a live call, nothing leaves the machine. No upload, no server.",
    proof: "codevault",
  },
];

export function About() {
  // numbers count up as they arrive
  const facts: { label: string; icon: LucideIcon; value: React.ReactNode }[] = [
    { label: "Based in", icon: MapPin, value: "Lahore, Pakistan" },
    { label: "Experience", icon: Briefcase, value: <><CountUp to={3} />+ years</> },
    { label: "Shipped", icon: Package, value: <><CountUp to={projects.length} /> products</> },
    { label: "Currently", icon: Building2, value: "Spark AI, remote" },
  ];

  return (
    <section id="about" className="mx-auto max-w-shell scroll-mt-24 px-6 pt-16 sm:pt-24">
      <SectionHeading index="04" label="About" title="Beyond" accent="the code." />

      <div className="grid gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
        {/* portrait + facts; on a wide screen the column takes the height of
            the text beside it, the facts sit at the bottom and the photo fills
            what is left, so both columns end on the same line */}
        <Reveal className="h-full">
          <div className="flex h-full flex-col">
            <Tilt max={7} className="lg:min-h-0 lg:flex-1">
              <div className="ab-frame relative h-full rounded-3xl">
                <Portrait />
              </div>
            </Tilt>
            <dl className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line">
              {facts.map(({ label, icon: Icon, value }) => (
                // the term and its value sit straight in the group (a list
                // allows nothing between them), the icon placed beside both
                <div key={label} className="group/fact relative min-w-0 bg-bg/90 p-4 pl-[3.75rem] sm:p-5 sm:pl-[4.25rem]">
                  <dt className="eyebrow text-muted">
                    <span className="absolute left-4 top-4 mt-0.5 flex size-8 items-center justify-center rounded-lg border border-accent/20 bg-accent/[0.08] transition-colors group-hover/fact:border-accent/50 sm:left-5 sm:top-5">
                      <Icon aria-hidden className="size-4 text-accent" />
                    </span>
                    {label}
                  </dt>
                  <dd className="mt-1 text-body text-fg">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </Reveal>

        <div>
          <Reveal delay={0.08}>
            <p className="font-sans text-2xl font-medium leading-snug tracking-[-0.02em] text-fg sm:text-[2rem]">
              I take products from a blank repo to{" "}
              <span className="text-accent">real users</span>: the
              schema, the API, the billing, the AI pipeline, and the interface people actually
              touch.
            </p>
            <div className="mt-6 space-y-4 text-lead leading-relaxed text-muted">
              <p>
                Lately that means AI SaaS: voice agents, an outbound sales copilot, booking and CRM
                platforms. Five are live at <span className="text-fg">Spark AI</span>, where I work
                remotely with a team in Dubai.
              </p>
              <p>
                I like the whole stack, because the interesting bugs live{" "}
                <span className="text-fg">between the layers</span>.
              </p>
            </div>
          </Reveal>

          <Reveal delay={0.14}>
            <p className="mt-12 eyebrow text-muted">
              How I work
            </p>
            <ul className="mt-4 grid gap-3 sm:grid-cols-3">
              {principles.map((p, i) => {
                const project = projects.find((x) => x.slug === p.proof);
                const Icon = p.icon;
                return (
                  <li key={p.title} className="ab-card group relative flex flex-col overflow-hidden rounded-2xl border border-line-soft p-5">
                    <span aria-hidden className="ab-card-glow pointer-events-none absolute inset-0" />
                    <div className="relative flex items-center justify-between">
                      <span className="flex size-10 items-center justify-center rounded-xl border border-accent/25 bg-accent/10 transition-transform duration-500">
                        <Icon aria-hidden className="size-[18px] text-accent" />
                      </span>
                      <span className="font-sans text-label text-muted">{String(i + 1).padStart(2, "0")}</span>
                    </div>
                    <h3 className="relative mt-4 text-base font-semibold leading-snug tracking-tight text-fg">{p.title}</h3>
                    <p className="relative mt-1.5 text-sm leading-relaxed text-muted">{p.body}</p>
                    {project && (
                      <Link
                        href={`/work/${project.slug}`}
                        className="relative mt-auto inline-flex items-center gap-1 pt-4 font-sans text-label text-fg/70 transition-colors hover:text-accent"
                      >
                        see {project.title}
                        <ArrowUpRight aria-hidden className="size-3.5 transition-transform" />
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
