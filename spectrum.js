export const RATE = 44100, HOP = 1024; // samples per second, samples from one frame to the next
const SIZE = 2048, HALF = 1024, WINDOW = new Float64Array(SIZE).map((_, i) => Math.sin(Math.PI * (i + 0.5) / SIZE));
// 24 bands from 130 Hz to 8 kHz, each about a fifth wider than the last, as the ear hears pitch
const EDGES = Array.from({ length: 25 }, (_, i) => Math.max(6 + i, Math.round(6 * 62 ** (i / 24))));
const BAND = Array.from({ length: SIZE }, (_, i) => EDGES.slice(1, 24).filter(e => e <= Math.min(i, SIZE - i)).length);
export const SILENT = -60; // decibels: nothing was recorded here. loudness() adds 1e-6, so it goes no lower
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

/** Join pieces of several recordings. picks[frame] says which one, tones[band][frame] adds decibels. */
export function splice(tracks, picks, tones) {
  const out = new Float32Array(tracks[0].length);
  picks.forEach((pick, frame) => {
    const curve = tones.map(row => 10 ** (row[frame] / 20));
    const toned = fft(cut(tracks[pick], frame * HOP, SIZE, SIZE)).map(part => part.map((v, i) => v * curve[BAND[i]]));
    fft(...toned, true)[0].forEach((v, i) => { out[frame * HOP + i] += v * WINDOW[i] / SIZE; });
  });
  return out;
}
