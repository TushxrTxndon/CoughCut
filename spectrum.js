export const RATE = 44100, HOP = 1024; // samples per second, samples from one frame to the next
const SIZE = 2048, HALF = 1024, WINDOW = new Float64Array(SIZE).map((_, i) => Math.sin(Math.PI * (i + 0.5) / SIZE));
// 24 bands from 130 Hz to 8 kHz, each about a fifth wider than the last, as the ear hears pitch
const EDGES = Array.from({ length: 25 }, (_, i) => Math.max(6 + i, Math.round(6 * 62 ** (i / 24))));
const BAND = Array.from({ length: SIZE }, (_, i) => EDGES.slice(1, 24).filter(e => e <= Math.min(i, SIZE - i)).length);
// In decibels: nothing was recorded (loudness() adds 1e-6, so it goes no lower), a level above normal that counts as a noise,
// and the cost of a moment that one recording did not capture while another one did.
export const SILENT = -60, NOISY = 5, MISSING = 60;
export const mean = list => list.reduce((sum, v) => sum + v, 0) / list.length;

const tables = {}; // cosines and sines for each size of transform, worked out once

/** Fourier transform of a complex signal whose length is a power of two (Stockham's method). Returns new arrays. */
export function fft(re, im = new Float64Array(re.length), inverse = false) {
  const n = re.length, wave = f => Float64Array.from({ length: n / 2 }, (_, k) => f(2 * Math.PI * k / n));
  const [cos, sin] = tables[n] ??= [wave(Math.cos), wave(Math.sin)];
  let from = [new Float64Array(re), new Float64Array(im)], to = [new Float64Array(n), new Float64Array(n)];
  for (let step = 1; step < n; step *= 2) {
    const [xr, xi] = from, [yr, yi] = to;
    for (let i = 0; i < n / 2; i++) {
      const turn = i & -step, c = cos[turn], s = inverse ? sin[turn] : -sin[turn], j = i + n / 2, a = i + turn;
      const r = xr[i] - xr[j], m = xi[i] - xi[j];
      yr[a] = xr[i] + xr[j]; yi[a] = xi[i] + xi[j];
      yr[a + step] = r * c - m * s; yi[a + step] = r * s + m * c;
    }
    [from, to] = [to, from];
  }
  return from;
}

/**
 * A stretch of sound, faded in and out. Neighbouring samples are added together until `size` are left: that loses only
 * the highest pitches and makes everything after it faster.
 */
export function cut(samples, at, length, size) {
  const part = new Float64Array(size), thin = size / length, fade = SIZE / length;
  for (let i = 0; i < length; i++) part[i * thin | 0] += WINDOW[i * fade | 0] * (samples[at + i] || 0);
  return part;
}

/** Loudness in decibels, as one row per band and one column per frame. */
export function loudness(samples, hop = HOP) {
  const rows = EDGES.slice(1).map(() => new Float32Array(Math.ceil(samples.length / hop)));
  for (let frame = 0; frame < rows[0].length; frame++) {
    const [re, im] = fft(cut(samples, frame * hop, SIZE, HALF)), power = re.map((v, i) => v * v + im[i] * im[i]);
    rows.forEach((row, b) => { row[frame] = 10 * Math.log10(mean(power.subarray(EDGES[b], EDGES[b + 1])) + 1e-6); });
  }
  return rows;
}

/**
 * Join pieces of several recordings. picks[frame] says which one, tones[band][frame] adds decibels. Every place in a room
 * swallows some pitches. So when `take` is given, each pitch gets the average loudness of all phones without a noise at
 * that moment. The waves themselves still come from the one that was picked: added together, they would blur.
 */
export function splice(tracks, picks, tones, { gains, extra } = {}) {
  const out = new Float32Array(tracks[0].length);
  picks.forEach((pick, f) => {
    const good = [pick, ...[...tracks.keys()].filter(i => i !== pick && extra?.[i][f] < NOISY)];
    const spectra = good.map(i => fft(cut(tracks[i], f * HOP, SIZE, SIZE)));
    const level = good.map(i => tones.map((row, b) => 10 ** ((row[f] + (gains?.[i][b] - gains?.[pick][b] || 0)) / 10)));
    const power = spectra.map(([re, im], n) => re.map((v, k) => (v * v + im[k] * im[k]) * level[n][BAND[k]]));
    const scale = power[0].map((p, k) => Math.sqrt(mean(power.map(row => row[k])) * level[0][BAND[k]] / (p + 1e-12)));
    const blend = fft(...spectra[0].map(part => part.map((v, k) => v * scale[k])), true)[0];
    blend.forEach((v, i) => { out[f * HOP + i] += v * WINDOW[i] / SIZE; });
  });
  return out;
}
