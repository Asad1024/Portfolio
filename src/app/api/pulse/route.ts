import { contact, projects } from "@/lib/data";
import { getYearContributions } from "@/lib/github";

/* ── the live pulse ──────────────────────────────────────────────────────────
   What's happening in the real work, right now, for the flight to show
   (lib/pulse):

     today     contributions on GitHub today, and over the last week, from
               the same calendar as the graph at the end of the page
     projects  for each project with a `live` entry in lib/data: when its
               repository was last pushed to, and whether its URL answers
               (and how fast)

   Read on the server (the token never reaches the browser) and cached for
   ten minutes, so a busy day of visitors costs GitHub a handful of calls. */

export const revalidate = 600;

type Live = { pushedAt?: string; up?: boolean; ms?: number };

async function repoPushedAt(repo: string): Promise<string | undefined> {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return undefined;
  const token = process.env.GITHUB_TOKEN;
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}`, {
      headers: { Accept: "application/vnd.github+json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      next: { revalidate: 600 },
    });
    if (!res.ok) return undefined;
    const json = await res.json();
    return typeof json?.pushed_at === "string" ? json.pushed_at : undefined;
  } catch {
    return undefined;
  }
}

async function ping(url: string): Promise<{ up: boolean; ms: number } | undefined> {
  if (!/^https:\/\//.test(url)) return undefined;
  const t0 = Date.now();
  try {
    const res = await fetch(url, { method: "HEAD", redirect: "follow", signal: AbortSignal.timeout(5000), next: { revalidate: 600 } });
    return { up: res.status < 500, ms: Date.now() - t0 };
  } catch {
    return { up: false, ms: Date.now() - t0 };
  }
}

export async function GET() {
  const login = contact.github.split("/").pop() ?? "";
  const now = new Date();
  const year = await getYearContributions(login, now.getUTCFullYear());
  const days = (year?.days ?? []).filter((d) => d.date <= now.toISOString().slice(0, 10));
  const week = days.slice(-7).map((d) => d.count);

  const live: Record<string, Live> = {};
  await Promise.all(
    projects
      .filter((p) => p.live)
      .map(async (p) => {
        const [pushedAt, up] = await Promise.all([
          p.live?.repo ? repoPushedAt(p.live.repo) : undefined,
          p.live?.url ? ping(p.live.url) : undefined,
        ]);
        live[p.slug] = { pushedAt, up: up?.up, ms: up?.ms };
      }),
  );

  return Response.json(
    { at: now.toISOString(), today: week.at(-1) ?? null, week, projects: live },
    { headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=3600" } },
  );
}
