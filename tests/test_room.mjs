// A small simulated room: the same tune heard by several phones, each with its own place, tone, clock and noises.
import { RATE } from "../spectrum.js";

export function dice(seed) { return () => (seed = (seed * 16807) % 2147483647) / 1073741824 - 1; }

/** A plucked-string melody (Karplus-Strong), so that the tests need no recordings. It does not repeat in 3 minutes. */
export function tune(seconds) {
  const out = new Float32Array(seconds * RATE), rnd = dice(11), notes = [0, 4, 7, 12, 11, 7, 4, 2, 5, 9, 12, 14, 12, 9, 7, 5, 4, 7, 11, 16, 14, 11, 7, 2];
  for (let i = 0, t = 0; t < seconds - 0.3; t += i % 4 === 3 ? 0.42 : 0.28, i++) {
    for (const [semi, level] of [[notes[(i * 5 + (i >> 3) + 7 * Math.floor(i / 192)) % notes.length], 0.5], ...(i % 4 ? [] : [[notes[(i * 3) % 8] - 12, 0.4]])]) {
      const period = Math.round(RATE / (261.63 * 2 ** (semi / 12))), string = Float64Array.from({ length: period }, rnd);
      for (let k = 0, s = Math.round(t * RATE); k < 1.4 * RATE && s + k < out.length; k++) {
        const at = k % period;
        string[at] = 0.498 * (string[at] + string[(at + 1) % period]);
        out[s + k] += string[at] * level;
      }
    }
  }
  return out;
}

/** Echoes off the walls: a few hundred random reflections that die away. */
export function echo(samples, seed, strength = 0.3) {
  const rnd = dice(seed), out = samples.slice();
  for (let k = 0; k < 60; k++) {
    const delay = Math.round((0.004 + 0.25 * Math.abs(rnd())) * RATE), gain = strength * rnd() * Math.exp(-delay / RATE / 0.08);
    for (let i = delay; i < out.length; i++) out[i] += gain * samples[i - delay];
  }
  return out;
}

/** Make the phone's own version: duller or thinner tone, its own volume, start time and clock speed. */
export function record(samples, { dull = 0, volume = 1, start = 0, ppm = 0, hiss = 0.001, seed = 3 }) {
  const rnd = dice(seed), n = Math.floor((samples.length - start * RATE) / (1 + ppm * 1e-6)) - 1;
  let last = 0;
  return Float32Array.from({ length: n }, (_, i) => {
    const at = start * RATE + i * (1 + ppm * 1e-6), k = Math.floor(at);
    last = dull * last + (1 - dull) * (samples[k] * (1 - at + k) + samples[k + 1] * (at - k));
    return last * volume + rnd() * hiss;
  });
}

export const noises = {
  cough: t => Math.exp(-t * 7) + 0.6 * Math.exp(-(((t - 0.3) / 0.06) ** 2)),
  rustle: t => Math.max(0, Math.sin(t * 23) * Math.sin(t * 9 + 1)),
  steady: () => 1,
  ring: t => (t * 8 % 1 < 0.6 ? Math.sin(t * 5529) + Math.sin(t * 8294) : 0) * 0.7,
};

/** Add one noise to a recording's copy of the room, at `at` seconds. */
export function disturb(samples, kind, at, length, level, seed = 5) {
  const rnd = dice(seed), start = Math.round(at * RATE);
  for (let i = 0; i < length * RATE && start + i < samples.length; i++) {
    samples[start + i] += level * noises[kind](i / RATE) * (kind === "ring" ? 1 : rnd());
  }
  return samples;
}

// Three phones in that room: how each one differs from the others.
export const places = [
  { volume: 0.5, seed: 21 },
  { volume: 0.3, dull: 0.4, start: 1.37, ppm: 40, seed: 22 },
  { volume: 0.4, dull: 0.2, start: 0.61, ppm: -30, seed: 23 },
];

/** Record the song on some of those phones. change(sound, phone) is what happens next to each one. */
export const room = (song, change = sound => sound, phones = [0, 1, 2]) => phones.map(p =>
  ({ name: `phone ${p + 1}`, samples: record(change(echo(song, 40 + p), p), places[p]) }));
