import type { Metadata, ResolvingMetadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { TechIcon } from "@/components/tech-icon";
import { projects, type Project } from "@/lib/data";
import { Reveal } from "@/components/reveal";
import { StatValue } from "@/components/stat-value";
import { ArchDiagram } from "@/components/arch-diagram";
import { ProjectVisual } from "@/components/work-preview";
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, Monitor } from "lucide-react";
import { tintOf } from "@/lib/tints";
import { Tilt } from "@/components/tilt";
import { AskButton } from "@/components/assistant/ask-button";

export function generateStaticParams() {
  return projects.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata(
  { params }: { params: Promise<{ slug: string }> },
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const { slug } = await params;
  const project = projects.find((p) => p.slug === slug);
  if (!project) return {};
  /* Each case study is its own page to a search engine and a link preview:
     its own canonical (inheriting the layout's "/" told crawlers every case
     study was the home page) and its own title, which still leads with the
     project and ends with whose it is. Metadata merges shallowly, so the
     layout's share image is carried over by hand. */
  const title = `${project.title} — Asad Shah`;
  const url = `/work/${project.slug}`;
  const inherited = await parent;
  return {
    title,
    description: project.tagline,
    alternates: { canonical: url },
    openGraph: {
      title,
      description: project.tagline,
      url,
      siteName: "Asad Shah",
      type: "article",
      images: inherited.openGraph?.images,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: project.tagline,
      images: inherited.twitter?.images,
    },
  };
}

/* ── Case study ─────────────────────────────────────────────────────────────
   The page you land on at the bottom of a dive into a project's planet, so it
   is lit by that planet: one tint (the planet's own colour) runs through the
   whole page. Ordered for someone skimming: what it is and what came of it
   first, then the product, the three-line story, and for anyone still here,
   how it works, the build decisions and everything that went into it, with a
   guide down the side to jump between them. */

export default async function CaseStudy({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const project = projects.find((p) => p.slug === slug);
  if (!project) notFound();

  const idx = projects.findIndex((p) => p.slug === slug);
  const next = projects[(idx + 1) % projects.length];
  const tint = tintOf(project.slug);

  const sections = [
    { id: "story", title: "The story" },
    { id: "how", title: "How it works" },
    { id: "decisions", title: "Build decisions" },
    { id: "features", title: "What's inside" },
    { id: "stack", title: "Stack" },
  ];

  return (
    <article
      className="relative mx-auto max-w-shell px-6 pb-28 pt-28 sm:pt-32"
      style={{ ["--tint" as string]: tint }}
    >
      {/* the planet's light, still on the page we landed in */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 -top-20 -z-10 h-[46rem] bg-[radial-gradient(60%_55%_at_75%_20%,color-mix(in_oklab,var(--tint)_16%,transparent),transparent_70%)]"
      />

      {/* header */}
      <Reveal eager>
        <nav aria-label="Case study" className="flex items-center justify-between gap-4 font-sans text-xs text-muted">
          <Link href="/#work" className="btn btn-ghost btn-sm group hover:border-[var(--tint)] hover:text-fg">
            <ArrowLeft aria-hidden className="size-3.5 transition-transform group-hover:-translate-x-0.5" /> All work
          </Link>
          <Link
            href={`/work/${next.slug}`}
            className="btn btn-ghost btn-sm group hidden hover:border-[var(--tint)] hover:text-fg sm:inline-flex"
          >
            Next: {next.title}
            <ArrowRight aria-hidden className="size-3.5 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </nav>

        <div className="mt-12 grid items-center gap-12 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div>
            <p className="inline-flex items-center gap-2.5 rounded-full border border-[color-mix(in_oklab,var(--tint)_35%,transparent)] bg-[color-mix(in_oklab,var(--tint)_9%,transparent)] px-3.5 py-1.5 eyebrow text-fg/85">
              <span aria-hidden className="size-1.5 rounded-full bg-[var(--tint)] shadow-[0_0_10px_var(--tint)]" />
              {["Case study", project.company, project.year].filter(Boolean).join("  ·  ")}
            </p>
            <h1 className="mt-6 font-sans text-5xl font-bold leading-[0.95] tracking-[-0.045em] sm:text-7xl lg:text-8xl">
              {project.title}
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-relaxed text-fg/70 sm:text-xl">{project.tagline}</p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Cta project={project} />
              {/* the assistant, already briefed on this project */}
              <AskButton prompt={`Explain ${project.title} in 30 seconds`} label="Ask about this project" />
            </div>
          </div>

          {/* the planet itself, and the facts that sit beside a body in a survey */}
          <div className="flex flex-col items-center gap-8">
            <Planet />
            <dl className="grid w-full grid-cols-3 divide-x divide-line rounded-2xl border border-line bg-bg/70 backdrop-blur">
              {(
                [
                  ["Role", project.role],
                  ["Year", project.year],
                  ["Platform", project.platform.split("—")[0].trim()],
                ] as const
              ).map(([k, v]) => (
                <div key={k} className="min-w-0 px-4 py-3.5">
                  <dt className="eyebrow text-muted">{k}</dt>
                  <dd className="mt-1 truncate text-note text-fg/90" title={v}>
                    {v}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </Reveal>

      {/* what came of it, read before anything else */}
      <Reveal eager delay={0.05}>
        <dl
          className={`mt-14 grid gap-px overflow-hidden rounded-2xl border border-line bg-line ${
            project.outcome.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3"
          }`}
        >
          {project.outcome.map((o) => (
            <div key={o.label} className="relative bg-bg/90 p-7 sm:p-8">
              <dd className="font-sans text-5xl font-bold tracking-tight text-[var(--tint)] sm:text-6xl">
                <StatValue value={o.value} />
              </dd>
              <dt className="mt-3 max-w-[18rem] text-sm leading-relaxed text-fg/65">{o.label}</dt>
            </div>
          ))}
        </dl>
      </Reveal>

      {/* the product */}
      <Reveal eager delay={0.1}>
        <div className="relative mt-14">
          <div
            aria-hidden
            className="pointer-events-none absolute -inset-x-6 -inset-y-10 rounded-[3rem] bg-[radial-gradient(ellipse_at_center,color-mix(in_oklab,var(--tint)_18%,transparent),transparent_70%)] blur-2xl"
          />
          <Tilt rounded="rounded-2xl" max={2.5}>
            <Media project={project} />
          </Tilt>
        </div>
      </Reveal>

      {/* the body, with a guide down the side on wide screens */}
      <div className="mt-24 grid gap-12 lg:grid-cols-[200px_minmax(0,1fr)]">
        <aside className="hidden lg:block">
          <nav aria-label="On this page" className="sticky top-28">
            <p className="eyebrow text-muted">On this page</p>
            <ol className="mt-4 space-y-1 border-l border-line">
              {sections.map((sec, i) => (
                <li key={sec.id}>
                  <a
                    href={`#${sec.id}`}
                    className="-ml-px flex items-center gap-3 border-l border-transparent py-1.5 pl-4 text-note text-fg/60 transition-colors hover:border-[var(--tint)] hover:text-fg"
                  >
                    <span className="font-mono text-micro text-[var(--tint)]">{String(i + 1).padStart(2, "0")}</span>
                    {sec.title}
                  </a>
                </li>
              ))}
            </ol>
            <div className="mt-8 rounded-xl border border-line bg-bg/70 p-4">
              <p className="eyebrow text-muted">Built on</p>
              <ul className="mt-3 flex flex-col gap-2">
                {project.keyStack.slice(0, 5).map((t) => (
                  <li key={t} className="flex items-center gap-2 text-note text-fg/85">
                    <TechIcon name={t} size={14} />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          </nav>
        </aside>

        <div className="min-w-0">
          {/* the whole case study in three steps */}
          <Section id="story" n="01" title="The story">
            <ol className="grid gap-4 md:grid-cols-3">
              {(
                [
                  ["The challenge", project.summary.challenge],
                  ["What I built", project.summary.approach],
                  ["The result", project.summary.result],
                ] as const
              ).map(([k, v], i) => (
                <li
                  key={k}
                  className={`relative flex flex-col rounded-2xl border p-6 sm:p-7 ${
                    i === 2
                      ? "border-[color-mix(in_oklab,var(--tint)_45%,transparent)] bg-[color-mix(in_oklab,var(--tint)_8%,var(--bg))] shadow-[0_20px_60px_-30px_var(--tint)]"
                      : "border-line bg-bg/80"
                  }`}
                >
                  <span className="eyebrow text-[var(--tint)]">
                    {String(i + 1).padStart(2, "0")} · {k}
                  </span>
                  <p className={`mt-4 text-base leading-relaxed ${i === 2 ? "font-medium text-fg" : "text-fg/80"}`}>{v}</p>
                </li>
              ))}
            </ol>
            <div className="mt-10 grid gap-10 md:grid-cols-2">
              <div>
                <p className="eyebrow text-muted">Overview</p>
                <p className="mt-3 leading-relaxed text-fg/80">{project.overview}</p>
              </div>
              <div>
                <p className="eyebrow text-muted">The problem</p>
                <p className="mt-3 leading-relaxed text-fg/80">{project.problem}</p>
              </div>
            </div>
          </Section>

          <Section id="how" n="02" title="How it works">
            <ArchDiagram cols={project.arch.cols} caption={project.arch.caption} />
          </Section>

          {/* decisions, told as the story of the build */}
          <Section id="decisions" n="03" title="Build decisions">
            <ol className="relative space-y-4 border-l border-line pl-8">
              {project.decisions.map((d, i) => (
                <li key={d.title} className="relative rounded-2xl border border-line bg-bg/80 p-6 transition-colors hover:border-[color-mix(in_oklab,var(--tint)_45%,transparent)] sm:p-7">
                  <span
                    aria-hidden
                    className="absolute -left-[2.6rem] top-7 flex size-5 items-center justify-center rounded-full border border-[var(--tint)] bg-bg font-mono text-micro text-[var(--tint)]"
                  >
                    {i + 1}
                  </span>
                  <h3 className="font-sans text-xl font-bold tracking-tight">{d.title}</h3>
                  <p className="mt-3 text-body leading-relaxed text-fg/65">{d.body}</p>
                </li>
              ))}
            </ol>
          </Section>

          <Section id="features" n="04" title="What's inside">
            <ul className="grid gap-3 md:grid-cols-2">
              {project.built.map((b, i) => (
                <li key={i} className="flex gap-3 rounded-xl border border-line bg-bg/70 p-4 text-sm leading-relaxed text-fg/75">
                  <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-[var(--tint)]" />
                  {b}
                </li>
              ))}
            </ul>
          </Section>

          <Section id="stack" n="05" title="Stack">
            <ul className="flex flex-wrap gap-2.5">
              {project.stack.map((s) => (
                <li
                  key={s}
                  className="flex items-center gap-2.5 rounded-full border border-line bg-[rgba(11,13,20,0.85)] px-4 py-2 font-sans text-xs text-fg/90 transition-colors hover:border-[var(--tint)]"
                >
                  <TechIcon name={s} size={15} />
                  {s}
                </li>
              ))}
            </ul>
          </Section>
        </div>
      </div>

      {/* next project, lit by its own planet */}
      <Reveal>
        <Link
          href={`/work/${next.slug}`}
          style={{ ["--next" as string]: tintOf(next.slug) }}
          className="group relative mt-28 grid items-center gap-8 overflow-hidden rounded-3xl border border-line bg-bg/80 p-7 transition-colors hover:border-[var(--next)] sm:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] sm:p-10"
        >
          <div
            aria-hidden
            className="pointer-events-none absolute -right-20 -top-24 size-96 rounded-full bg-[radial-gradient(circle,color-mix(in_oklab,var(--next)_22%,transparent),transparent_65%)]"
          />
          <div className="relative">
            <p className="flex items-center gap-2 eyebrow text-muted">
              <span aria-hidden className="size-1.5 rounded-full bg-[var(--next)]" />
              Next destination
            </p>
            <p className="mt-3 font-sans text-4xl font-bold tracking-tight transition-colors group-hover:text-[var(--next)] sm:text-6xl">
              {next.title}
            </p>
            <p className="mt-4 max-w-md text-body leading-relaxed text-fg/65">{next.tagline}</p>
            <span className="btn btn-solid btn-sm mt-6">
              Fly there <ArrowRight aria-hidden className="size-3.5 transition-transform group-hover:translate-x-0.5" />
            </span>
          </div>
          <div className="relative aspect-[16/10] overflow-hidden rounded-xl border border-line bg-void">
            <ProjectVisual slug={next.slug} sizes="(max-width: 640px) 100vw, 384px" />
          </div>
        </Link>
      </Reveal>
    </article>
  );
}

/** the project's planet: lit from the upper left, a thin atmosphere on the
 *  lit limb, and a moon on a tilted orbit */
function Planet() {
  return (
    <div aria-hidden className="relative size-56 sm:size-64">
      <div className="absolute inset-[-30%] rounded-full bg-[radial-gradient(circle,color-mix(in_oklab,var(--tint)_22%,transparent),transparent_62%)]" />
      <div
        className="absolute inset-0 rounded-full"
        style={{
          background:
            "radial-gradient(circle at 34% 30%, color-mix(in oklab, var(--tint) 45%, white) 0%, var(--tint) 22%, color-mix(in oklab, var(--tint) 45%, #04050a) 55%, #04050a 82%)",
          boxShadow:
            "inset -18px -22px 50px rgba(0,0,0,0.75), -6px -6px 30px -8px color-mix(in oklab, var(--tint) 60%, transparent)",
        }}
      />
      {/* faint bands, so it reads as a world and not a ball */}
      <div
        className="absolute inset-0 rounded-full opacity-[0.12] mix-blend-overlay blur-[1.5px]"
        style={{
          background:
            "repeating-linear-gradient(-18deg, transparent 0 14px, rgba(255,255,255,0.35) 14px 17px, transparent 17px 31px, rgba(0,0,0,0.4) 31px 36px)",
        }}
      />
      <div className="absolute inset-[-18%] rounded-full border border-dashed border-[color-mix(in_oklab,var(--tint)_28%,transparent)]" />
      <span className="marker-orbit absolute inset-[-18%] block" style={{ animationDuration: "16s" }}>
        <span className="absolute left-1/2 top-0 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle_at_35%_30%,#e5e7eb,#4b5563_70%)] shadow-[0_0_12px_rgba(255,255,255,0.25)]" />
      </span>
    </div>
  );
}

function Section({ id, n, title, children }: { id: string; n: string; title: string; children: React.ReactNode }) {
  return (
    <Reveal>
      <section id={id} className="mb-24 scroll-mt-28">
        <div className="mb-8 flex items-center gap-4">
          <span className="font-mono text-xs text-[var(--tint)]">{n}</span>
          <h2 className="font-sans text-2xl font-bold tracking-tight sm:text-3xl">{title}</h2>
          <span aria-hidden className="h-px flex-1 bg-line" />
        </div>
        {children}
      </section>
    </Reveal>
  );
}

function Cta({ project }: { project: Project }) {
  if (project.link) {
    return (
      <a
        href={project.link}
        target="_blank"
        rel="noreferrer"
        className="btn btn-solid btn-md group"
      >
        <span className="relative flex size-2">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-[var(--tint)] opacity-60" />
          <span className="relative inline-flex size-2 rounded-full bg-[var(--tint)]" />
        </span>
        Visit live site
        <ArrowUpRight aria-hidden className="size-3.5 transition-transform" />
      </a>
    );
  }
  if (project.platform.includes("Desktop")) {
    return (
      <span className="btn btn-ghost btn-md">
        <Monitor aria-hidden className="size-3.5" />
        Desktop app, shipped as an installer
      </span>
    );
  }
  return null;
}

/** The product in a window frame: the real screenshot where there is one,
 *  the hand-built mockup otherwise, so no case study opens on words alone. */
function Media({ project }: { project: Project }) {
  const address = project.link
    ? project.link.replace("https://", "").replace(/\/$/, "")
    : project.title.toLowerCase().replace(/\s+/g, "-");

  const frame = (
    <>
      <div className="flex items-center gap-1.5 border-b border-line bg-surface-2 px-4 py-3">
        <span className="size-2.5 rounded-full bg-[#ff5f57]" />
        <span className="size-2.5 rounded-full bg-[#febc2e]" />
        <span className="size-2.5 rounded-full bg-[#28c840]" />
        <span className="mx-auto truncate rounded-md border border-line bg-bg/70 px-4 py-1 font-mono text-label text-muted sm:min-w-72 sm:text-center">
          {address}
        </span>
        {project.link ? (
          <span className="hidden font-sans text-xs text-muted transition-colors group-hover:text-accent sm:block">
            open <ArrowUpRight aria-hidden className="inline size-3.5" />
          </span>
        ) : (
          <span className="hidden w-12 sm:block" />
        )}
      </div>
      {project.image ? (
        <div className="overflow-hidden">
          <Image
            src={project.image}
            alt={`${project.title}: product screenshot`}
            placeholder="blur"
            loading="eager"
            fetchPriority="high"
            // the frame caps at the shell width; without this it serves the
            // full ~1900px asset to every viewport wide enough to ask
            sizes="(max-width: 1280px) 100vw, 1232px"
            className="w-full transition-transform duration-700 ease-out"
          />
        </div>
      ) : (
        <div className="tele-grid relative aspect-[4/3] overflow-hidden bg-void sm:aspect-[16/8]">
          <ProjectVisual slug={project.slug} variant="hero" />
        </div>
      )}
    </>
  );

  const shell =
    "group relative block overflow-hidden rounded-2xl border border-line bg-void shadow-[0_40px_120px_-40px_color-mix(in_oklab,var(--tint)_45%,transparent)] transition-colors hover:border-[color-mix(in_oklab,var(--tint)_50%,transparent)]";
  return project.link ? (
    <a href={project.link} target="_blank" rel="noreferrer" className={shell}>
      {frame}
    </a>
  ) : (
    <div className={shell}>{frame}</div>
  );
}
