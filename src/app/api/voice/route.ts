/* ── the guide's voice ──────────────────────────────────────────────────────
   POST { text } and get the guide's reply back as speech (MP3), spoken by a
   neural voice, for the assistant's voice mode. One sentence or two at a
   time: the client sends each sentence as soon as the reply has it, so the
   guide starts talking while it is still writing.

   The OpenAI key lives only on the server (OPENAI_KEY, or OPENAI_API_KEY).
   Without one, or if OpenAI refuses, this answers with a JSON `fallback` and
   the browser speaks with its own voice instead. The same guard rails as the
   guide: short text only, and a per-visitor limit (in memory, so per server
   instance). */

const MODEL = process.env.OPENAI_TTS_MODEL || "gpt-4o-mini-tts";
const VOICE = process.env.OPENAI_TTS_VOICE || "verse";
const MAX_CHARS = 600;
const WINDOW_MS = 10 * 60_000;
const MAX_PER_WINDOW = 120;
const TIMEOUT_MS = 15_000;

const hits = new Map<string, number[]>();

function limited(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_PER_WINDOW) return Math.ceil((recent[0] + WINDOW_MS - now) / 1000);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) [...hits.keys()].slice(0, 1000).forEach((k) => hits.delete(k));
  return 0;
}

function clientIp(request: Request) {
  const real = request.headers.get("x-real-ip")?.trim();
  if (real) return real;
  const hops = request.headers.get("x-forwarded-for")?.split(",").map((h) => h.trim()).filter(Boolean);
  return hops?.at(-1) || "local";
}

const fallback = (reason: string, status: number) =>
  Response.json({ fallback: true, reason }, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const key = process.env.OPENAI_KEY || process.env.OPENAI_API_KEY;
  if (!key) return fallback("no-key", 503);
  if (limited(clientIp(request))) return fallback("rate-limit", 429);

  let text = "";
  try {
    const body = (await request.json()) as { text?: unknown };
    text = typeof body.text === "string" ? body.text.trim().slice(0, MAX_CHARS) : "";
  } catch {
    return Response.json({ error: "bad-json" }, { status: 400 });
  }
  if (!text) return Response.json({ error: "empty" }, { status: 400 });

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  // a visitor who interrupts the guide cancels the speech still being made
  request.signal.addEventListener("abort", () => ctrl.abort());
  const upstream = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      voice: VOICE,
      input: text,
      response_format: "mp3",
      instructions:
        "You are a friendly, confident guide on a developer's portfolio. Speak naturally and warmly, at a relaxed conversational pace, like a person talking, not reading.",
    }),
    signal: ctrl.signal,
  }).catch(() => null);
  clearTimeout(timer);
  if (!upstream?.ok || !upstream.body) return fallback(`upstream-${upstream?.status ?? "down"}`, 503);

  return new Response(upstream.body, {
    headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" },
  });
}
