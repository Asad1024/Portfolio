import { readStore, writeStore } from "@/lib/storage";

/* ── the soundtrack ──────────────────────────────────────────────────────────
   Optional, and off unless the visitor launches with sound. Everything is
   synthesised in the browser, so there is nothing to download. It is meant
   to sound like a slow ambient record, not a machine:

     pad      a soft chord of sines and triangles in D, each voice breathing
              on its own slow swell, moving through four chords; voices
              change one at a time, so the chord drifts rather than jumps
     stars    now and then a single high note from the same scale, far off
              in the reverb, like a star catching the light
     air      a hush of filtered noise that rises with the warp
     chime    a soft bell when the camera reaches a new place. Every place
              has its own note (the same note every visit), so the path a
              visitor scrolls is played as a melody of its own
     places   the pad moves to each part of the journey's own chord: the
              system, the supernova, the flight log, the portrait and the
              black hole each sound different, so the scroll plays the
              harmony too
     swell    the dive into a planet: air rising into a bright chord
     bang     the opening: a deep, round boom that blooms into the first chord

   Everything goes through one long reverb (an impulse made here, from
   smoothed decaying noise) and a gentle compressor, so nothing pokes out.

   Browsers only allow sound after a gesture, so `enable` must be called from
   a click; a later visit in the same session that had sound on resumes it on
   the first press. */

type Listener = (on: boolean) => void;
type Voice = { a: OscillatorNode; b: OscillatorNode; gain: GainNode; level: number };

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
/** everything that wants the room: dry plus the reverb */
let room: GainNode | null = null;
let padFilter: BiquadFilterNode | null = null;
let air: { gain: GainNode; filter: BiquadFilterNode } | null = null;
let voices: Voice[] = [];
let timers: ReturnType<typeof setTimeout>[] = [];
let chord = 0;
let on = false;
let lastWarp = -1;
const listeners = new Set<Listener>();

const KEY = "sound";
const VOLUME = 0.55;

/* D major, voiced low and open */
const CHORDS = [
  [73.42, 110.0, 185.0, 277.18, 329.63], // Dmaj9
  [61.74, 92.5, 146.83, 220.0, 329.63], // Bm11
  [98.0, 146.83, 185.0, 246.94, 277.18], // Gmaj7♯11
  [82.41, 110.0, 164.81, 246.94, 277.18], // A/E add9
];
/** D major pentatonic, two octaves up: the stars and chimes */
const SCALE = [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66, 1318.51, 1479.98];
/** the chimes, stop by stop, as steps of the scale */
const MELODY = [0, 2, 4, 3, 5, 4, 2, 1, 3, 2];
let melody = 0;

function noiseBuffer(c: AudioContext, seconds = 2) {
  const b = c.createBuffer(1, c.sampleRate * seconds, c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

/** a long, dark hall: decaying noise, smoothed so the tail is warm rather than hissy */
function impulse(c: AudioContext, seconds = 4.6) {
  const len = Math.round(c.sampleRate * seconds);
  const b = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    let y = 0;
    for (let i = 0; i < len; i++) {
      y += 0.28 * (Math.random() * 2 - 1 - y);
      d[i] = y * Math.pow(1 - i / len, 2.6) * (i < 80 ? i / 80 : 1);
    }
  }
  return b;
}

function build() {
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return false;
  const c = new AC();
  ctx = c;

  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -18;
  comp.knee.value = 24;
  comp.ratio.value = 3;
  comp.attack.value = 0.02;
  comp.release.value = 0.4;
  master = c.createGain();
  master.gain.value = 0;
  master.connect(comp).connect(c.destination);

  const verb = c.createConvolver();
  verb.buffer = impulse(c);
  const wet = c.createGain();
  wet.gain.value = 0.9;
  verb.connect(wet).connect(master);
  const dry = c.createGain();
  dry.gain.value = 0.55;
  dry.connect(master);
  room = c.createGain();
  room.connect(dry);
  room.connect(verb);

  // the pad
  padFilter = c.createBiquadFilter();
  padFilter.type = "lowpass";
  padFilter.frequency.value = 900;
  padFilter.Q.value = 0.5;
  padFilter.connect(room);
  voices = CHORDS[0].map((f, i) => {
    const gain = c.createGain();
    const level = i === 0 ? 0.07 : 0.045;
    gain.gain.value = level;
    // each voice swells on its own slow breath, out of step with the others
    const lfo = c.createOscillator();
    const depth = c.createGain();
    lfo.frequency.value = 0.045 + i * 0.023;
    depth.gain.value = level * 0.45;
    lfo.connect(depth).connect(gain.gain);
    lfo.start();
    const a = c.createOscillator();
    const b = c.createOscillator();
    a.type = "sine";
    b.type = i === 0 ? "sine" : "triangle";
    a.frequency.value = f;
    b.frequency.value = f;
    a.detune.value = -4;
    b.detune.value = 4;
    const bGain = c.createGain();
    bGain.gain.value = 0.5;
    a.connect(gain);
    b.connect(bGain).connect(gain);
    gain.connect(padFilter!);
    a.start();
    b.start();
    return { a, b, gain, level };
  });

  // air, for the warp
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c);
  src.loop = true;
  const af = c.createBiquadFilter();
  af.type = "lowpass";
  af.frequency.value = 400;
  af.Q.value = 0.3;
  const ag = c.createGain();
  ag.gain.value = 0;
  src.connect(af).connect(ag).connect(room);
  src.start();
  air = { gain: ag, filter: af };
  return true;
}

/** a sine note with a few partials, sent through the room (past the pad's
    filter, so the chimes stay bright) */
function note(freq: number, at: number, level: number, decay: number, partials: [number, number][] = [[1, 1]]) {
  if (!ctx || !room) return;
  const env = ctx.createGain();
  env.gain.setValueAtTime(0, at);
  env.gain.linearRampToValueAtTime(level, at + 0.012);
  env.gain.exponentialRampToValueAtTime(0.0001, at + decay);
  for (const [mult, amp] of partials) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.value = freq * mult;
    g.gain.value = amp;
    o.connect(g).connect(env);
    o.start(at);
    o.stop(at + decay + 0.05);
  }
  env.connect(room);
}

/** filtered noise, swept, through the room */
function hush(at: number, seconds: number, from: number, to: number, peak: number, peakAt: number) {
  if (!ctx || !room) return;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx, seconds + 0.2);
  const f = ctx.createBiquadFilter();
  f.type = "lowpass";
  f.Q.value = 0.3;
  f.frequency.setValueAtTime(from, at);
  f.frequency.exponentialRampToValueAtTime(to, at + seconds);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + peakAt);
  g.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  src.connect(f).connect(g).connect(room);
  src.start(at);
  src.stop(at + seconds + 0.2);
}

/** the pad moves to a chord, one voice at a time; `quick` for a move the
 *  visitor made (scrolling somewhere new), slow for the idle drift */
function toChord(next: number, quick = false) {
  if (!ctx || !on) return;
  chord = next % CHORDS.length;
  const now = ctx.currentTime;
  const gap = quick ? 0.18 : 0.9;
  const fade = quick ? 0.25 : 0.5;
  const swap = quick ? 0.6 : 2;
  voices.forEach((v, i) => {
    const f = CHORDS[chord][i];
    if (Math.abs(v.a.frequency.value - f) < 0.5) return;
    const t = now + i * gap + Math.random() * gap * 0.4;
    v.gain.gain.setTargetAtTime(0, t, fade);
    v.a.frequency.setValueAtTime(f, t + swap);
    v.b.frequency.setValueAtTime(f, t + swap);
    v.gain.gain.setTargetAtTime(v.level, t + swap + 0.05, quick ? 0.6 : 1.1);
  });
}

/** left alone in one place, the pad drifts on through the chords */
let idleSince = 0;
function drift() {
  if (!ctx || !on) return;
  if (Date.now() - idleSince > 14000) toChord(chord + 1);
  timers.push(setTimeout(drift, 15000 + Math.random() * 5000));
}

/** each part of the journey's chord */
const PLACE_CHORD: Record<string, number> = { system: 0, supernova: 1, log: 2, signal: 3, horizon: 1 };
let place = "";

/** a steady note for a name: the same place always rings the same note */
function noteFor(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
  return SCALE[Math.abs(h) % SCALE.length];
}

/** a star, now and then */
function twinkle() {
  if (!ctx || !on) return;
  note(SCALE[(Math.random() * SCALE.length) | 0], ctx.currentTime + 0.05, 0.016 + Math.random() * 0.012, 3.2, [
    [1, 1],
    [2, 0.18],
  ]);
  timers.push(setTimeout(twinkle, 5000 + Math.random() * 7000));
}

function announce() {
  listeners.forEach((fn) => fn(on));
}

export const sound = {
  get on() {
    return on;
  },
  subscribe(fn: Listener) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
  /** call from a click */
  enable() {
    if (!ctx && !build()) return;
    void ctx!.resume();
    master!.gain.cancelScheduledValues(ctx!.currentTime);
    master!.gain.setTargetAtTime(VOLUME, ctx!.currentTime, 1.4);
    if (!on) {
      timers.push(setTimeout(drift, 12000));
      timers.push(setTimeout(twinkle, 4000));
    }
    on = true;
    try {
      writeStore("session", KEY, "1");
    } catch {}
    announce();
  },
  disable() {
    timers.forEach(clearTimeout);
    timers = [];
    if (ctx && master) {
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
      // once faded, stop the audio engine outright rather than leave the
      // pad and air running in silence
      const c = ctx;
      setTimeout(() => {
        if (!on) void c.suspend();
      }, 1600);
    }
    on = false;
    try {
      writeStore("session", KEY, "0");
    } catch {}
    announce();
  },
  toggle() {
    if (on) this.disable();
    else this.enable();
  },
  /** sound was on earlier this session: resume on the first press */
  resumeIfWanted() {
    let wanted = false;
    try {
      wanted = readStore("session", KEY) === "1";
    } catch {}
    if (!wanted) return;
    const go = () => {
      window.removeEventListener("pointerdown", go, true);
      window.removeEventListener("keydown", go, true);
      sound.enable();
    };
    window.addEventListener("pointerdown", go, true);
    window.addEventListener("keydown", go, true);
  },
  /** light speed is heard: called every frame, cheap when nothing changes */
  warp(w: number) {
    if (!on || !ctx || !air || !padFilter) return;
    if (Math.abs(w - lastWarp) < 0.01) return;
    lastWarp = w;
    const t = ctx.currentTime;
    air.gain.gain.setTargetAtTime(w * 0.16, t, 0.15);
    air.filter.frequency.setTargetAtTime(400 + w * 1300, t, 0.2);
    // the pad opens up a little with speed
    padFilter.frequency.setTargetAtTime(900 + w * 900, t, 0.3);
  },
  /** the journey has moved into another part: the pad follows it */
  place(name: string) {
    if (name === place) return;
    place = name;
    idleSince = Date.now();
    if (!on || !ctx || PLACE_CHORD[name] === undefined) return;
    toChord(PLACE_CHORD[name], true);
  },
  /** a chime for a new stop: that place's own note, with a soft fifth under
   *  it, so a visitor's path through the site plays as its own melody */
  ping(name?: string) {
    if (!on || !ctx) return;
    idleSince = Date.now();
    if (name) {
      const f = noteFor(name);
      const t = ctx.currentTime + 0.01;
      note(f, t, 0.05, 2.8, [
        [1, 1],
        [2, 0.18],
        [3, 0.04],
      ]);
      note(f / 1.5, t + 0.09, 0.022, 2.2);
      return;
    }
    const f = SCALE[MELODY[melody++ % MELODY.length]];
    note(f, ctx.currentTime + 0.01, 0.055, 2.6, [
      [1, 1],
      [2, 0.2],
      [3, 0.05],
    ]);
  },
  /** a small bright tick: the camera has settled into orbit */
  lock() {
    if (!on || !ctx) return;
    const t = ctx.currentTime + 0.01;
    note(2349.32, t, 0.018, 0.22, [
      [1, 1],
      [2.76, 0.25],
    ]);
    note(3135.96, t + 0.045, 0.01, 0.3);
  },
  /** the dive into a planet: air rising into a bright, open chord */
  whoosh(seconds = 1.1) {
    if (!on || !ctx) return;
    const t = ctx.currentTime;
    hush(t, seconds + 0.4, 160, 1600, 0.16, seconds * 0.8);
    for (const [fr, lv] of [
      [293.66, 0.04],
      [440, 0.034],
      [659.25, 0.024],
    ] as const) {
      note(fr, t + seconds * 0.85, lv, 3.4, [
        [1, 1],
        [2, 0.12],
      ]);
    }
  },
  /** the opening: a deep round boom that blooms into the first chord */
  bang() {
    if (!on || !ctx || !room) return;
    const t = ctx.currentTime + 0.02;
    // the body: a sine falling more than an octave
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(92, t);
    o.frequency.exponentialRampToValueAtTime(30, t + 2.4);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(0.5, t + 0.04);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 3);
    o.connect(og).connect(room);
    o.start(t);
    o.stop(t + 3.1);
    // the air of it, dark and closing
    hush(t, 3, 1400, 90, 0.26, 0.03);
    // and out of it, the first chord, high and far away
    [587.33, 880, 1108.73, 1318.51].forEach((fr, i) => {
      note(fr, t + 0.6 + i * 0.14, 0.02, 4.5, [
        [1, 1],
        [2, 0.1],
      ]);
    });
  },
};
