import type { CardDesign } from '../../../shared/types.ts';
import { recall } from '../lib/store.ts';

/** Everything is made here from tones and noise, so there are no sound files to load or license. */

let shared: AudioContext | null = null;
const context = (): AudioContext => (shared ??= new AudioContext());

/** Browsers stay silent until someone presses something. Call this from that press. */
export const wakeSound = (): Promise<void> => {
  try {
    return context().resume().catch(() => undefined);
  } catch {
    return Promise.resolve();
  }
};
export const soundAwake = (): boolean => shared?.state === 'running';
export const soundWanted = (): boolean => recall('sound') !== 'off';

type Note = [at: number, midi: number, long?: number];

/** Seconds from the moment the picture pops up, and the note. */
const TUNES: Record<CardDesign, Note[]> = {
  // The first two lines everyone knows.
  birthday: [[0, 67], [0.22, 67], [0.34, 69], [0.7, 67], [1.05, 72], [1.4, 71, 1.4], [2.1, 67], [2.32, 67], [2.44, 69], [2.8, 67], [3.15, 74], [3.5, 72, 2.2], [3.5, 64, 2.2], [3.5, 67, 2.2]],
  // Bells coming down the scale, twice, into a chord.
  wedding: [[0, 84], [0.2, 83], [0.4, 81], [0.6, 79], [0.8, 77], [1, 76], [1.35, 84], [1.55, 83], [1.75, 81], [1.95, 79], [2.3, 72, 2.6], [2.3, 76, 2.6], [2.3, 79, 2.6], [2.3, 84, 2.6]],
  love: [[0, 60, 2], [0.25, 64, 2], [0.5, 67, 2], [0.75, 71, 2], [1.4, 57, 2], [1.65, 64, 2], [1.9, 69, 2], [2.15, 72, 2], [2.8, 60, 2.8], [2.95, 67, 2.8], [3.1, 76, 2.8]],
  // Twelve is struck once the clock's hands meet, 3.8 seconds in.
  newyear: [[0.3, 72], [1.3, 72], [2.3, 72], [3.3, 72], [3.8, 60, 2.8], [3.8, 67, 2.8], [3.8, 72, 2.8], [3.95, 76, 2.4], [4.1, 79, 2.4], [4.25, 84, 2.6]],
  // Hijaz, the scale of a hundred songs people here grew up with.
  eid: [[0, 62], [0.2, 63], [0.4, 66], [0.6, 67], [0.8, 69, 1.4], [1.4, 70], [1.6, 69], [1.8, 67], [2, 66], [2.2, 63], [2.4, 62, 2.6], [2.4, 69, 2.6], [2.4, 74, 2.6]],
};

const tone = (c: BaseAudioContext, out: AudioNode, at: number, midi: number, long: number, loud: number) => {
  if (at < c.currentTime) return;
  const base = 440 * 2 ** ((midi - 69) / 12);
  // A music box: the note, and two fainter ones above it that die away sooner.
  for (const [times, share, life] of [[1, 1, 1], [2, 0.3, 0.6], [4.07, 0.13, 0.25]] as const) {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.frequency.value = base * times;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(loud * share, at + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + long * life);
    osc.connect(gain).connect(out);
    osc.start(at);
    osc.stop(at + long * life + 0.02);
  }
};

const hiss = (c: BaseAudioContext, out: AudioNode, at: number, long: number, loud: number, from: number, to: number, swell = 0.004) => {
  if (at < c.currentTime) return;
  const buffer = c.createBuffer(1, Math.ceil(c.sampleRate * long), c.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  const noise = c.createBufferSource();
  noise.buffer = buffer;
  const band = c.createBiquadFilter();
  band.type = 'bandpass';
  band.Q.value = 1.2;
  band.frequency.setValueAtTime(from, at);
  band.frequency.exponentialRampToValueAtTime(to, at + long);
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(loud, at + swell);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + long);
  noise.connect(band).connect(gain).connect(out);
  noise.start(at);
};

const thud = (c: BaseAudioContext, out: AudioNode, at: number, loud: number) => {
  if (at < c.currentTime) return;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.frequency.setValueAtTime(150, at);
  osc.frequency.exponentialRampToValueAtTime(48, at + 0.16);
  gain.gain.setValueAtTime(loud, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.28);
  osc.connect(gain).connect(out);
  osc.start(at);
  osc.stop(at + 0.3);
};

/** Lays out the whole card on the context's clock. `start` is when the card began to drop in. What is already past stays silent. */
export const scoreCard = (c: BaseAudioContext, out: AudioNode, design: CardDesign, start: number, opens: number): void => {
  hiss(c, out, start + 0.35, 0.6, 0.35, 300, 1800, 0.4);
  thud(c, out, start + 0.95, 0.7);
  // A cassette case gives with two clicks, then swings.
  hiss(c, out, start + opens, 0.035, 1, 2600, 1800);
  hiss(c, out, start + opens + 0.07, 0.05, 1, 3800, 2200);
  hiss(c, out, start + opens + 0.15, 0.9, 0.14, 500, 1500, 0.4);
  const pop = start + opens + 1.1;
  for (const [at, midi, long = 0.9] of TUNES[design]) tone(c, out, pop + at, midi, long, 0.24);
  if (design === 'newyear') {
    for (const at of [3.8, 4.4, 5.1]) {
      thud(c, out, pop + at, 0.5);
      hiss(c, out, pop + at, 0.9, 0.22, 2400, 500);
    }
  }
};

/** Runs a sound now, if this browser allows it and nobody turned it off. */
const now = (score: (c: AudioContext, out: AudioNode, at: number) => void): void => {
  if (!soundWanted() || !soundAwake()) return;
  const c = context();
  const limit = c.createDynamicsCompressor();
  limit.connect(c.destination);
  score(c, limit, c.currentTime + 0.02);
  setTimeout(() => limit.disconnect(), 8000);
};

/** One second of the countdown. The last three sound higher. */
export const playBeat = (left: number): void =>
  now((c, out, at) => {
    thud(c, out, at, 0.8);
    tone(c, out, at, left <= 3 ? 84 : 72, 0.5, 0.22);
  });

/** Zero: a chord that climbs, and fireworks. */
export const playCheer = (): void =>
  now((c, out, at) => {
    [60, 64, 67, 72, 76, 79, 84, 88].forEach((midi, i) => tone(c, out, at + i * 0.07, midi, 3, 0.2));
    [0, 0.7, 1.5, 2.1, 3, 3.9].forEach((later) => {
      thud(c, out, at + later, 0.7);
      hiss(c, out, at + later, 1, 0.24, 2400, 400);
    });
  });

/** The DJ has something to say. */
export const playSay = (): void =>
  now((c, out, at) => {
    hiss(c, out, at, 0.5, 0.3, 300, 2400, 0.35);
    [67, 72, 79].forEach((midi, i) => tone(c, out, at + 0.45 + i * 0.12, midi, 1.6, 0.24));
  });

/** Plays a card's sound, if this browser allows it and nobody turned it off. Returns the way to stop it. */
export const playCard = (design: CardDesign, opens: number): (() => void) => {
  if (!soundWanted()) return () => undefined;
  const asked = performance.now();
  let stopped = false;
  let out: GainNode | null = null;
  void wakeSound().then(() => {
    const late = (performance.now() - asked) / 1000;
    // Some devices take a moment to start, and then the sound joins the card where it is.
    // A blocked browser answers only at the next press, long after the card has moved on.
    if (stopped || late > opens || !soundAwake()) return;
    const c = context();
    out = c.createGain();
    out.gain.value = 0.8;
    const limit = c.createDynamicsCompressor();
    out.connect(limit).connect(c.destination);
    scoreCard(c, out, design, c.currentTime - late, opens);
  });
  return () => {
    stopped = true;
    if (!out) return;
    const [node, c] = [out, context()];
    node.gain.setTargetAtTime(0, c.currentTime, 0.06);
    setTimeout(() => node.disconnect(), 500);
  };
};
