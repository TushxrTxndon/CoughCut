export const RATE = 44100, HOP = 512; // samples per second, samples from one frame to the next
const SIZE = 2048, WINDOW = Float64Array.from({ length: SIZE }, (_, i) => Math.sin(Math.PI * (i + 0.5) / SIZE));
// 24 bands from 130 Hz to 8 kHz, each about a fifth wider than the last, as the ear hears pitch
const EDGES = Array.from({ length: 25 }, (_, i) => Math.max(6 + i, Math.round(6 * 62 ** (i / 24))));
export const SILENT = -60; // decibels: nothing was recorded here

const tables = {}; // cosines and sines for each size of transform, worked out once

/** Fourier transform of a complex signal whose length is a power of two (Stockham's method). Returns new arrays. */
export function fft(re, im, inverse = false) {
  const n = re.length, wave = f => Float64Array.from({ length: n / 2 }, (_, k) => f(2 * Math.PI * k / n));
  const [cos, sin] = tables[n] ??= [wave(Math.cos), wave(Math.sin)];
  let from = [Float64Array.from(re), Float64Array.from(im)], to = [new Float64Array(n), new Float64Array(n)];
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

const spectrumAt = (samples, frame) =>
  fft(WINDOW.map((w, i) => w * (samples[frame * HOP + i] || 0)), new Float64Array(SIZE));

/** Loudness in decibels, as one row per band and one column per frame. */
export function loudness(samples) {
  const rows = EDGES.slice(1).map(() => new Float32Array(Math.ceil(samples.length / HOP)));
  for (let frame = 0; frame < rows[0].length; frame++) {
    const [re, im] = spectrumAt(samples, frame);
    rows.forEach((row, band) => {
      let power = 0;
      for (let i = EDGES[band]; i < EDGES[band + 1]; i++) power += re[i] ** 2 + im[i] ** 2;
      row[frame] = 10 * Math.log10(power / (EDGES[band + 1] - EDGES[band]) + 10 ** (SILENT / 10));
    });
  }
  return rows;
}

/** Join pieces of several recordings. picks[frame] says which one to use, gains[recording][band] evens out its tone. */
export function splice(tracks, picks, gains) {
  const out = new Float32Array(tracks[0].length);
  const bandOf = Array.from({ length: SIZE }, (_, i) => EDGES.findLastIndex(edge => edge <= Math.min(i, SIZE - i)));
  const curves = gains.map(gain => bandOf.map(band => 10 ** (gain[Math.min(Math.max(band, 0), 23)] / 20)));
  picks.forEach((pick, frame) => {
    const toned = spectrumAt(tracks[pick], frame).map(part => part.map((v, i) => v * curves[pick][i]));
    fft(...toned, true)[0].forEach((v, i) => { out[frame * HOP + i] += v * WINDOW[i] / SIZE / 2; });
  });
  return out;
}
