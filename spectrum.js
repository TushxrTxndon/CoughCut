export const RATE = 44100, HOP = 1024; // samples per second, samples from one frame to the next
const SIZE = 2048, HALF = 1024, WINDOW = new Float64Array(SIZE).map((_, i) => Math.sin(Math.PI * (i + 0.5) / SIZE));
// 24 bands from 130 Hz to 8 kHz, each about a fifth wider than the last, as the ear hears pitch
const EDGES = Array.from({ length: 25 }, (_, i) => Math.max(6 + i, Math.round(6 * 62 ** (i / 24))));
export const SILENT = -60; // decibels: nothing was recorded here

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

/**
 * Loudness in decibels, as one row per band and one column per frame. Sound has no imaginary part, so two frames can
 * share one transform, in half the time. They are told apart afterwards by how they mirror: one evenly, one oddly.
 */
export function loudness(samples, hop = HOP) {
  const rows = EDGES.slice(1).map(() => new Float32Array(Math.ceil(samples.length / hop)));
  for (let frame = 0; frame < rows[0].length; frame += 2) {
    const [re, im] = fft(...[frame, frame + 1].map(f => cut(samples, f * hop, SIZE, HALF)));
    rows.forEach((row, band) => [1, -1].forEach((way, k) => {
      let from = EDGES[band], to = EDGES[band + 1], sum = 0;
      for (let i = from, j = HALF - i; i < to; i++, j--) sum += (re[i] + way * re[j]) ** 2 + (im[i] - way * im[j]) ** 2;
      row[frame + k] = 10 * Math.log10(sum / 4 / (to - from) + 10 ** (SILENT / 10));
    }));
  }
  return rows;
}

/** Join pieces of several recordings. picks[frame] says which one to use, gains[recording][band] evens out its tone. */
export function splice(tracks, picks, gains) {
  const out = new Float32Array(tracks[0].length);
  const bandOf = Array.from({ length: SIZE }, (_, i) => EDGES.findLastIndex(edge => edge <= Math.min(i, SIZE - i)));
  const curves = gains.map(gain => bandOf.map(band => 10 ** (gain[Math.min(Math.max(band, 0), 23)] / 20)));
  picks.forEach((pick, frame) => {
    const toned = fft(cut(tracks[pick], frame * HOP, SIZE, SIZE)).map(part => part.map((v, i) => v * curves[pick][i]));
    fft(...toned, true)[0].forEach((v, i) => { out[frame * HOP + i] += v * WINDOW[i] / SIZE; });
  });
  return out;
}
