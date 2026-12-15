"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Keyboard, Mic, MicOff, PhoneOff } from "lucide-react";
import { onTick } from "@/lib/ticker";
import { plainText } from "@/lib/assistant/protocol";
import type { ChatMessage } from "./use-chat";
import { NAME } from "./events";

/* ── voice mode ─────────────────────────────────────────────────────────────
   A spoken conversation with the guide, hands free, the way a voice assistant
   works: it listens, you speak, it thinks, it answers out loud, and it
   listens again. Under the hood it is the same conversation as the chat (the
   same thread, the same answers and cards, still there when you go back to
   typing); only the way in and out changes.

   - Listening: the browser's own speech recognition, words shown as they are
     heard; a pause ends the question.
   - Speaking: a neural voice from /api/voice, one sentence at a time as the
     reply streams in (the next sentence is already being voiced while the
     current one plays), so the guide starts talking within a moment. With no
     voice on the server it falls back to the browser's best voice.
   - The orb in the middle is the conversation's state: it breathes while it
     waits, follows your voice while listening, swirls while thinking and
     moves with its own voice while speaking. Tap it to interrupt.

   Where the browser can't listen (Firefox, some in-app browsers) it says so
   and offers the keyboard. */

type Phase = "starting" | "listening" | "thinking" | "speaking" | "paused" | "denied" | "unsupported";

type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onstart: (() => void) | null;
};
function recognizer(): Recognition | null {
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return Ctor ? new Ctor() : null;
}

/** what is worth saying aloud: the prose, without markdown or links */
const speakable = (raw: string) =>
  plainText(raw)
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_`#>|]/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** split into sentences; the last piece is held back while the reply is still arriving */
function sentences(text: string, done: boolean) {
  const parts = text.match(/[^.!?…]+[.!?…]+["')\]]*\s*|[^.!?…]+$/g) ?? [];
  const out = parts.map((s) => s.trim()).filter(Boolean);
  if (!done && out.length && !/[.!?…]["')\]]*$/.test(out[out.length - 1])) out.pop();
  return out;
}

const LABEL: Record<Phase, string> = {
  starting: "Connecting…",
  listening: "Listening",
  thinking: "Thinking",
  speaking: "Speaking",
  paused: "Tap the orb to talk",
  denied: "Microphone blocked",
  unsupported: "Voice isn't available in this browser",
};

export function VoiceMode({
  messages,
  busy,
  onSend,
  onStop,
  onClose,
}: {
  messages: ChatMessage[];
  busy: boolean;
  onSend: (q: string) => void;
  onStop: () => void;
  onClose: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("starting");
  const [heard, setHeard] = useState("");
  const [muted, setMuted] = useState(false);
  const [neural, setNeural] = useState<boolean | null>(null);
  const phaseRef = useRef<Phase>("starting");
  const mutedRef = useRef(false);
  const level = useRef(0);
  // the loops call themselves through these (a callback can't name itself
  // before it is declared), and read `busy` as it is now, not as it was
  const relisten = useRef<() => void>(() => {});
  const next = useRef<() => void>(() => {});
  const busyRef = useRef(busy);
  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  /* ── the engine: one of each, made once ── */
  const eng = useRef<{
    rec: Recognition | null;
    ctx: AudioContext | null;
    micAn: AnalyserNode | null;
    outAn: AnalyserNode | null;
    audio: HTMLAudioElement | null;
    stream: MediaStream | null;
    queue: { text: string; clip: Promise<Blob | null> | null }[];
    playing: boolean;
    server: boolean | null;
    fetches: AbortController[];
    spokenFor: string | null;
    spokenCount: number;
    misses: number;
    alive: boolean;
  }>({ rec: null, ctx: null, micAn: null, outAn: null, audio: null, stream: null, queue: [], playing: false, server: null, fetches: [], spokenFor: null, spokenCount: 0, misses: 0, alive: true });

  const go = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  }, []);

  /* ── listening ── */
  const listen = useCallback(() => {
    const e = eng.current;
    if (!e.alive || mutedRef.current) {
      go("paused");
      return;
    }
    e.rec?.abort();
    const r = recognizer();
    if (!r) {
      go("unsupported");
      return;
    }
    r.lang = navigator.language || "en-US";
    r.interimResults = true;
    r.continuous = false;
    let final = "";
    r.onstart = () => {
      setHeard("");
      go("listening");
    };
    r.onresult = (ev) => {
      let interim = "";
      final = "";
      for (let i = 0; i < ev.results.length; i++) {
        const res = ev.results[i];
        if (res.isFinal) final += res[0].transcript;
        else interim += res[0].transcript;
      }
      setHeard((final + interim).trim());
    };
    r.onerror = (ev) => {
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") go("denied");
    };
    r.onend = () => {
      if (e.rec !== r) return;
      e.rec = null;
      const q = final.trim();
      if (q) {
        e.misses = 0;
        go("thinking");
        onSend(q);
      } else if (phaseRef.current === "listening" && e.alive) {
        // nothing said: listen again a few times, then wait for a tap
        if (++e.misses < 3) relisten.current();
        else go("paused");
      }
    };
    e.rec = r;
    try {
      r.start();
    } catch {
      go("paused");
    }
  }, [go, onSend]);
  useEffect(() => {
    relisten.current = listen;
  }, [listen]);

  /* ── speaking ── */
  const voiceClip = useCallback((text: string) => {
    const e = eng.current;
    if (e.server === false) return null;
    const ctrl = new AbortController();
    e.fetches.push(ctrl);
    return fetch("/api/voice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      signal: ctrl.signal,
    })
      .then(async (res) => {
        const type = res.headers.get("Content-Type") ?? "";
        if (!res.ok || !type.startsWith("audio/")) {
          e.server = false;
          setNeural(false);
          return null;
        }
        e.server = true;
        setNeural(true);
        return res.blob();
      })
      .catch(() => null);
  }, []);

  const playNext = useCallback(async () => {
    const e = eng.current;
    if (e.playing || !e.alive) return;
    const item = e.queue.shift();
    if (!item) {
      // the reply is over and said: listen for the next question
      if (!busyRef.current && (phaseRef.current === "speaking" || phaseRef.current === "thinking")) listen();
      return;
    }
    e.playing = true;
    go("speaking");
    const blob = item.clip ? await item.clip : null;
    if (!e.alive) return;
    const done = () => {
      e.playing = false;
      next.current();
    };
    if (blob && e.audio) {
      const url = URL.createObjectURL(blob);
      e.audio.src = url;
      e.audio.onended = () => {
        URL.revokeObjectURL(url);
        done();
      };
      e.audio.onerror = () => {
        URL.revokeObjectURL(url);
        done();
      };
      void e.ctx?.resume();
      e.audio.play().catch(done);
    } else if ("speechSynthesis" in window) {
      const u = new SpeechSynthesisUtterance(item.text);
      u.rate = 1.03;
      const voices = window.speechSynthesis.getVoices();
      u.voice =
        voices.find((v) => /^en/i.test(v.lang) && /natural|neural|online/i.test(v.name)) ??
        voices.find((v) => /^en[-_](GB|US)/i.test(v.lang) && /google|samantha|daniel|aria|jenny/i.test(v.name)) ??
        null;
      // no audio to measure: words pulse the orb as they are spoken
      u.onboundary = () => (level.current = 0.8);
      u.onend = done;
      u.onerror = done;
      window.speechSynthesis.speak(u);
    } else done();
  }, [go, listen]);
  useEffect(() => {
    next.current = () => void playNext();
  }, [playNext]);

  const enqueue = useCallback(
    (text: string) => {
      const e = eng.current;
      e.queue.push({ text, clip: voiceClip(text) });
      void playNext();
    },
    [playNext, voiceClip],
  );

  const hush = useCallback(() => {
    const e = eng.current;
    e.queue = [];
    e.fetches.forEach((c) => c.abort());
    e.fetches = [];
    e.playing = false;
    if (e.audio) {
      e.audio.onended = null;
      e.audio.pause();
    }
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  /* ── follow the reply as it streams, and say each sentence once it is whole ── */
  const reply = [...messages].reverse().find((m) => m.role === "assistant");
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  const replyIsCurrent = !!reply && !!lastUser && messages.indexOf(reply) > messages.indexOf(lastUser);
  useEffect(() => {
    const e = eng.current;
    if (!reply || !replyIsCurrent || phaseRef.current === "paused" && !busy) return;
    if (e.spokenFor !== reply.id) {
      e.spokenFor = reply.id;
      e.spokenCount = 0;
    }
    const done = reply.status !== "streaming";
    const all = sentences(speakable(reply.content), done);
    const fresh = all.slice(e.spokenCount);
    e.spokenCount = all.length;
    fresh.forEach(enqueue);
    // all said before the reply closed: nothing more is coming, so listen
    if (done && !fresh.length && !e.playing && !e.queue.length && (phaseRef.current === "thinking" || phaseRef.current === "speaking")) listen();
  }, [reply, replyIsCurrent, busy, enqueue, listen]);

  /* ── start: the microphone (for the orb), the player, then listen ── */
  useEffect(() => {
    const e = eng.current;
    e.alive = true;
    if (!recognizer()) {
      queueMicrotask(() => go("unsupported"));
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    const ctx = AC ? new AC() : null;
    e.ctx = ctx;
    const audio = new Audio();
    audio.crossOrigin = "anonymous";
    e.audio = audio;
    if (ctx) {
      const out = ctx.createAnalyser();
      out.fftSize = 256;
      ctx.createMediaElementSource(audio).connect(out);
      out.connect(ctx.destination);
      e.outAn = out;
    }
    navigator.mediaDevices
      ?.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      .then((stream) => {
        if (!e.alive) return stream.getTracks().forEach((t) => t.stop());
        e.stream = stream;
        if (ctx) {
          const an = ctx.createAnalyser();
          an.fftSize = 256;
          ctx.createMediaStreamSource(stream).connect(an);
          e.micAn = an;
        }
        listen();
      })
      .catch(() => {
        // no level meter without it, but recognition may still be allowed
        if (e.alive) listen();
      });
    return () => {
      e.alive = false;
      e.rec?.abort();
      e.rec = null;
      e.queue = [];
      e.fetches.forEach((c) => c.abort());
      if (e.audio) {
        e.audio.onended = null;
        e.audio.pause();
      }
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
      e.stream?.getTracks().forEach((t) => t.stop());
      void e.ctx?.close();
    };
  }, [go, listen]);

  /* ── the meter: how loud the side that is talking is, smoothed ── */
  useEffect(() => {
    const buf = new Uint8Array(128);
    return onTick(() => {
      const e = eng.current;
      const an = phaseRef.current === "listening" ? e.micAn : phaseRef.current === "speaking" ? e.outAn : null;
      let v = 0;
      if (an) {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) {
          const x = (buf[i] - 128) / 128;
          sum += x * x;
        }
        v = Math.min(1, Math.sqrt(sum / buf.length) * 4.5);
      }
      level.current += ((an ? v : level.current * 0.9) - level.current) * 0.25;
    });
  }, []);

  /* ── controls ── */
  const tapOrb = () => {
    const p = phaseRef.current;
    if (p === "speaking" || p === "thinking") {
      hush();
      onStop();
      listen();
    } else if (p === "listening") {
      eng.current.rec?.stop();
    } else if (p === "paused" || p === "denied") {
      mutedRef.current = false;
      setMuted(false);
      eng.current.misses = 0;
      listen();
    }
  };
  const toggleMute = () => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    if (next) {
      eng.current.rec?.abort();
      eng.current.rec = null;
      if (phaseRef.current === "listening") go("paused");
    } else if (phaseRef.current === "paused") listen();
  };
  const end = () => {
    hush();
    onClose();
  };

  // Esc ends the call; Space talks or interrupts
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.stopPropagation();
        end();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  const said = reply && replyIsCurrent ? speakable(reply.content) : "";
  const showing = phase === "listening" ? heard : said || heard;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="absolute inset-0 z-40 flex flex-col items-center bg-[radial-gradient(120%_80%_at_50%_38%,#0b1428_0%,#060912_60%,#04060c_100%)] px-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-6"
      role="region"
      aria-label={`Voice conversation with ${NAME}`}
    >
      <p className="flex items-center gap-2 rounded-full border border-line bg-white/[0.04] px-3 py-1 font-mono text-label uppercase tracking-[0.18em] text-fg/80" aria-live="polite">
        <span className={`size-1.5 rounded-full ${phase === "listening" ? "bg-emerald-400" : phase === "speaking" ? "bg-accent" : phase === "thinking" ? "bg-violet-400" : "bg-white/40"}`} />
        {muted && phase === "paused" ? "Microphone off" : LABEL[phase]}
      </p>

      <button
        type="button"
        onClick={tapOrb}
        aria-label={phase === "speaking" ? "Interrupt" : phase === "listening" ? "Done talking" : "Talk"}
        className="relative mt-6 aspect-square w-[min(15rem,62vw)] shrink-0 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
      >
        <Orb phase={phase} level={level} />
      </button>

      <div className="mt-6 flex min-h-0 w-full flex-1 flex-col items-center overflow-hidden">
        {lastUser && phase !== "listening" && (
          <p className="line-clamp-2 max-w-[26rem] text-center text-note text-muted">“{lastUser.content}”</p>
        )}
        <p
          className={`mt-2 max-w-[26rem] overflow-y-auto text-center leading-relaxed ${
            phase === "listening" ? "text-xl font-medium text-fg" : "text-body text-fg/90"
          }`}
          data-lenis-prevent
        >
          {showing ||
            (phase === "listening"
              ? "Go ahead, I'm listening."
              : phase === "unsupported"
                ? "Try Chrome, Edge or Safari, or type instead."
                : phase === "denied"
                  ? "Allow the microphone for this site, then tap the orb."
                  : phase === "starting"
                    ? ""
                    : "Ask about Asad's projects, stack, experience or availability.")}
        </p>
      </div>

      <div className="mt-4 flex items-center gap-4">
        <button
          type="button"
          onClick={toggleMute}
          aria-pressed={muted}
          aria-label={muted ? "Turn the microphone on" : "Turn the microphone off"}
          className={`grid size-12 place-items-center rounded-full border transition-colors ${
            muted ? "border-rose-400/40 bg-rose-500/15 text-rose-200" : "border-line bg-white/[0.06] text-fg/85 hover:bg-white/[0.1]"
          }`}
        >
          {muted ? <MicOff className="size-5" /> : <Mic className="size-5" />}
        </button>
        <button type="button" onClick={end} aria-label="End voice conversation" className="grid size-14 place-items-center rounded-full bg-rose-500 text-white shadow-[0_8px_30px_-8px_rgba(244,63,94,0.8)] transition-transform hover:scale-105">
          <PhoneOff className="size-6" />
        </button>
        <button type="button" onClick={end} aria-label="Type instead" className="grid size-12 place-items-center rounded-full border border-line bg-white/[0.06] text-fg/85 transition-colors hover:bg-white/[0.1]">
          <Keyboard className="size-5" />
        </button>
      </div>
      <p className="mt-3 text-label text-muted/90">
        {neural === false ? "Browser voice" : neural ? "Neural voice" : " "} · Tap the orb to interrupt · Esc to end
      </p>
    </motion.div>
  );
}

/* ── the orb ── a sphere of light: a glowing core, a ring of bars around it
   that follow the level of whoever is talking, and ripples on each peak.
   Its colour is the state: green while listening, violet while thinking,
   cyan while speaking. */
const TONE: Record<Phase, [number, number, number]> = {
  starting: [120, 160, 200],
  listening: [52, 211, 153],
  thinking: [167, 139, 250],
  speaking: [34, 211, 238],
  paused: [120, 150, 190],
  denied: [244, 114, 182],
  unsupported: [120, 150, 190],
};

function Orb({ phase, level }: { phase: Phase; level: React.RefObject<number> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const phaseRef = useRef(phase);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    const cv = canvas.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let size = 0;
    const fit = () => {
      const r = cv.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      size = Math.round(r.width * dpr);
      cv.width = size;
      cv.height = size;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(cv);
    const col = [...TONE[phaseRef.current]];
    const bars = new Float32Array(72);
    const ripples: { r: number; a: number }[] = [];
    let last = 0;
    let lastPeak = 0;

    const draw = (now: number) => {
      const t = now / 1000;
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
      last = now;
      const p = phaseRef.current;
      const target = TONE[p];
      for (let i = 0; i < 3; i++) col[i] += (target[i] - col[i]) * Math.min(1, dt * 4);
      const L = reduced ? 0 : level.current ?? 0;
      const c = size / 2;
      const R = size * 0.25;
      const rgb = `${col[0] | 0},${col[1] | 0},${col[2] | 0}`;
      ctx.clearRect(0, 0, size, size);

      // glow
      const breathe = reduced ? 0 : Math.sin(t * 1.6) * 0.03;
      const g = ctx.createRadialGradient(c, c, R * 0.2, c, c, R * (2 + L * 0.6));
      g.addColorStop(0, `rgba(${rgb},${0.38 + L * 0.3})`);
      g.addColorStop(0.45, `rgba(${rgb},0.1)`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);

      // ripples on peaks
      if (!reduced && L > 0.45 && now - lastPeak > 240) {
        ripples.push({ r: R * 1.05, a: 0.5 });
        lastPeak = now;
      }
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        rp.r += size * 0.22 * dt;
        rp.a -= dt * 0.7;
        if (rp.a <= 0) ripples.splice(i, 1);
        else {
          ctx.strokeStyle = `rgba(${rgb},${rp.a})`;
          ctx.lineWidth = size * 0.004;
          ctx.beginPath();
          ctx.arc(c, c, rp.r, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // bars round the core, following the voice (or a slow swirl while thinking)
      ctx.lineCap = "round";
      ctx.lineWidth = size * 0.009;
      for (let i = 0; i < bars.length; i++) {
        const a = (i / bars.length) * Math.PI * 2 - Math.PI / 2;
        let want = 0.04;
        if (p === "thinking") want = 0.06 + 0.1 * Math.max(0, Math.sin(a * 3 - t * 5));
        else if (p === "listening" || p === "speaking")
          want = 0.04 + L * (0.18 + 0.22 * Math.abs(Math.sin(a * 5 + t * 3) * Math.cos(a * 2 - t * 1.7)));
        bars[i] += (want - bars[i]) * Math.min(1, dt * 12);
        const r0 = R * 1.12;
        const r1 = r0 + size * bars[i] * 0.5;
        ctx.strokeStyle = `rgba(${rgb},${0.35 + bars[i] * 2})`;
        ctx.beginPath();
        ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
        ctx.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
        ctx.stroke();
      }

      // the core: a lit sphere, swelling a little with the voice
      const rr = R * (1 + breathe + L * 0.12);
      const s = ctx.createRadialGradient(c - rr * 0.35, c - rr * 0.4, rr * 0.05, c, c, rr);
      s.addColorStop(0, "rgba(255,255,255,0.95)");
      s.addColorStop(0.25, `rgba(${rgb},0.95)`);
      s.addColorStop(0.75, `rgba(${(col[0] * 0.35) | 0},${(col[1] * 0.35) | 0},${(col[2] * 0.45) | 0},1)`);
      s.addColorStop(1, `rgba(${(col[0] * 0.15) | 0},${(col[1] * 0.15) | 0},${(col[2] * 0.25) | 0},1)`);
      ctx.fillStyle = s;
      ctx.beginPath();
      ctx.arc(c, c, rr, 0, Math.PI * 2);
      ctx.fill();
      // a slow swirl of light across it
      if (!reduced) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(c, c, rr, 0, Math.PI * 2);
        ctx.clip();
        ctx.globalCompositeOperation = "lighter";
        for (let k = 0; k < 2; k++) {
          const ang = t * (p === "thinking" ? 2.2 : 0.6) + k * Math.PI;
          const sx = c + Math.cos(ang) * rr * 0.45;
          const sy = c + Math.sin(ang) * rr * 0.3;
          const sw = ctx.createRadialGradient(sx, sy, 0, sx, sy, rr * 0.7);
          sw.addColorStop(0, `rgba(${rgb},0.35)`);
          sw.addColorStop(1, `rgba(${rgb},0)`);
          ctx.fillStyle = sw;
          ctx.fillRect(c - rr, c - rr, rr * 2, rr * 2);
        }
        ctx.restore();
      }
      // rim
      ctx.strokeStyle = `rgba(${rgb},0.6)`;
      ctx.lineWidth = size * 0.004;
      ctx.beginPath();
      ctx.arc(c, c, rr, 0, Math.PI * 2);
      ctx.stroke();
    };
    const stop = onTick(draw);
    return () => {
      stop();
      ro.disconnect();
    };
  }, [level]);

  return <canvas ref={canvas} aria-hidden className="absolute inset-0 size-full" />;
}
