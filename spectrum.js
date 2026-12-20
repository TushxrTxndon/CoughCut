export const RATE = 44100, HOP = 1024; // samples per second, samples from one frame to the next
const SIZE = 2 * HOP; // samples in a frame, so each one overlaps the next by half
const WINDOW = new Float64Array(SIZE).map((_, i) => Math.sin(Math.PI * (i + 0.5) / SIZE));
// 24 bands from 130 Hz to 8 kHz, each about a fifth wider than the last, as the ear hears pitch
const EDGES = Array.from({ length: 25 }, (_, i) => Math.max(6 + i, Math.round(6 * 62 ** (i / 24))));
const BAND = Array.from({ length: SIZE }, (_, i) => EDGES.slice(1, 24).filter(e => e <= Math.min(i, SIZE - i)).length);

// In decibels: nothing was recorded (loudness() adds 1e-6, so it goes no lower), a level above normal that counts as a noise,
// and the cost of a moment that one recording did not capture while another one did.
export const SILENT = -60, NOISY = 5, MISSING = 60;

export const mean = list => list.reduce((sum, v) => sum + v, 0) / list.length;
export const quantile = (list, share) => Float64Array.from(list).sort()[list.length * share | 0];
export const median = list => quantile(list, 0.5);

/** The place of the highest number. */
export const highest = list => list.indexOf(Math.max(...list));

/** Each number becomes the mean of itself and its neighbours, up to `reach` places away. */
export const smooth = (row, reach) => row.map((_, i) => mean(row.slice(Math.max(0, i - reach), i + reach + 1)));

export const toPower = decibels => 10 ** (decibels / 10);
export const toDecibels = power => 10 * Math.log10(power);

const tables = {}; // cosines and sines for each size of transform, worked out once

/** Fourier transform of a complex signal whose length is a power of two (Stockham's method). Returns new arrays. */
export function fft(re, im = new Float64Array(re.length), inverse = false) {
  const n = re.length, half = n >> 1, sign = inverse ? 1 : -1;
  const wave = f => Float64Array.from({ length: half }, (_, k) => f(2 * Math.PI * k / n));
  const [cos, sin] = tables[n] ??= [wave(Math.cos), wave(Math.sin)];
  let from = [new Float64Array(re), new Float64Array(im)], to = [new Float64Array(n), new Float64Array(n)];
  for (let step = 1; step < n; step *= 2) {
    const [xr, xi] = from, [yr, yi] = to;
    for (let i = 0; i < half; i++) {
      const j = i + half, turn = i & -step, sum = i + turn, difference = sum + step;
      const c = cos[turn], s = sign * sin[turn], r = xr[i] - xr[j], m = xi[i] - xi[j];
      yr[sum] = xr[i] + xr[j]; yi[sum] = xi[i] + xi[j];
      yr[difference] = r * c - m * s; yi[difference] = r * s + m * c;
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
    const [re, im] = fft(cut(samples, frame * hop, SIZE, SIZE / 2)), power = re.map((v, i) => v * v + im[i] * im[i]);
    rows.forEach((row, b) => { row[frame] = toDecibels(mean(power.subarray(EDGES[b], EDGES[b + 1])) + 1e-6); });
  }
  return rows;
}

/** The power of every pitch, multiplied by the factor of its band. */
const powers = ([re, im], factors) => re.map((v, k) => (v * v + im[k] * im[k]) * factors[BAND[k]]);

/**
 * Join pieces of several recordings. picks[frame] says which one, tones[band][frame] adds decibels. Every place in a room
 * swallows some pitches. So when `take` is given, each pitch gets the average loudness of all phones without a noise at
 * that moment. The waves themselves still come from the one that was picked: added together, they would blur.
 */
export function splice(tracks, picks, tones, { gains, extra } = {}) {
  const out = new Float32Array(tracks[0].length);
  picks.forEach((pick, f) => {
    const spectrum = i => fft(cut(tracks[i], f * HOP, SIZE, SIZE)), factors = tones.map(row => toPower(row[f]));
    const [re, im] = spectrum(pick), own = powers([re, im], factors);
    const others = [...tracks.keys()].filter(i => i !== pick && extra?.[i][f] < NOISY)
      .map(i => powers(spectrum(i), factors.map((v, band) => v * toPower(gains[i][band] - gains[pick][band]))));
    const wanted = own.map((p, k) => mean([p, ...others.map(row => row[k])]));
    const scale = own.map((p, k) => Math.sqrt(wanted[k] * factors[BAND[k]] / (p + 1e-12)));
    const [sound] = fft(re.map((v, k) => v * scale[k]), im.map((v, k) => v * scale[k]), true);
    sound.forEach((v, i) => { out[f * HOP + i] += v * WINDOW[i] / SIZE; });
  });
  return out;
}
