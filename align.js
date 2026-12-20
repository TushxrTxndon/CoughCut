import { cut, fft, loudness, mean, HOP, RATE } from "./spectrum.js";

const SURE = 1.55; // a true match beats the next best one by this much (measured on 78 pairs, real and simulated)
const THIN = 4, LOW = RATE / THIN; // refining uses only sounds below 4 kHz, so a quarter of the samples is enough
// Thinned samples to search around the rough match, about 50 ms. Samples by which the pieces of a match may disagree: 12 ms.
const REACH = 550, SPREAD = 0.012 * RATE;

export const quantile = (list, share) => Float64Array.from(list).sort()[list.length * share | 0];
export const median = list => quantile(list, 0.5);

/** How well b matches a at every shift, added up over channels. `timing` ignores loudness and compares phase alone. */
function correlate(a, b, timing) {
  const n = 2 ** Math.ceil(Math.log2(a[0].length + b[0].length)), re = new Float64Array(n), im = new Float64Array(n);
  const spectrum = row => fft(new Float64Array(n).map((_, i) => row[i] ?? 0));
  a.forEach((row, channel) => {
    const [ar, ai] = spectrum(row), [br, bi] = spectrum(b[channel]);
    for (let i = 0; i < n; i++) {
      const r = br[i] * ar[i] + bi[i] * ai[i], m = bi[i] * ar[i] - br[i] * ai[i], hz = Math.min(i, n - i) * LOW / n;
      const weight = !timing ? 1 : hz > 100 && hz < 4000 ? 1 / (Math.hypot(r, m) + 1e-9) : 0;
      re[i] += r * weight; im[i] += m * weight;
    }
  });
  const [match] = fft(re, im, true);
  return shift => match[(shift + n) % n];
}

/**
 * Is each band louder (1) or quieter (-1) than its surroundings? That pattern is alike on every phone in the room.
 * The amount is left out on purpose: one loud bang, or a silent start, would drown out everything else.
 */
export function fingerprint(samples) {
  const usual = (row, i) => mean(row.subarray(Math.max(0, i - 20), i + 21));
  return loudness(samples, HOP / 2).map(row => row.map((level, i) => Math.sign(level - usual(row, i))));
}

/** Match two fingerprints: the best shift in frames, and how clearly it beats any other. */
function roughMatch(a, b) {
  const match = correlate(a, b), lengthA = a[0].length, lengthB = b[0].length, scores = [];
  for (let shift = 130 - lengthA; shift <= lengthB - 130; shift++) { // at least 1.5 seconds must overlap
    const overlap = Math.min(lengthA, lengthB - shift) - Math.max(0, -shift);
    scores.push({ shift, score: match(shift) * Math.sqrt(Math.min(lengthA, lengthB) / overlap) });
  }
  const best = scores.reduce((x, y) => y.score > x.score ? y : x, { shift: 0, score: 0 });
  const next = scores.reduce((top, s) => Math.abs(s.shift - best.shift) > 20 ? Math.max(top, s.score) : top, 1e-9);
  return { shift: best.shift, sure: best.score / next };
}

/** Refine a rough match to a fraction of a millisecond, and measure how fast the two clocks drift apart. */
function fineMatch(a, b, rough) {
  const from = Math.max(0, -rough), room = Math.min(a.length, b.length - rough) - from;
  // Many short pieces, 0.4 to 3 seconds each: a loud noise ruins only a few of them, and the median ignores those.
  const span = 2 ** Math.min(17, Math.max(14, Math.log2(room / 6) | 0)), count = Math.max(13, 6 + room / RATE / 10 | 0);
  const points = Array.from({ length: count }, (_, i) => {
    const at = from + Math.round((room - span) * i / (count - 1));
    const match = correlate([cut(a, at, span, span / THIN)], [cut(b, at + rough, span, span / THIN)], true);
    const all = Array.from({ length: 2 * REACH }, (_, n) => match(n - REACH)), best = all.indexOf(Math.max(...all));
    return [at + span / 2, rough + (best - REACH) * THIN];
  });
  const slopes = points.flatMap((p, i) => points.slice(i + 2).map(q => (q[1] - p[1]) / (q[0] - p[0])));
  const drift = room > 120 * RATE ? median(slopes) : 0; // in less time, echoes shift a match more than the clocks do
  const offset = median(points.map(([x, y]) => y - drift * x));
  return { offset, drift, spread: median(points.map(([x, y]) => Math.abs(y - drift * x - offset))) };
}

/** Put recordings [{ name, samples }] on one shared clock. The one that matches the others best keeps the time. */
export function lineUp(clips) {
  const prints = clips.map(clip => fingerprint(clip.samples));
  const rough = prints.map(a => prints.map(b => a === b ? { shift: 0, sure: Infinity } : roughMatch(a, b)));
  const trust = rough.map(row => row.reduce((sum, match) => sum + Math.min(match.sure, 3), 0));
  const base = trust.indexOf(Math.max(...trust));
  const matches = clips.map(({ name, samples }, i) => i === base ? { name, offset: 0, drift: 0 }
    : { name, ...fineMatch(clips[base].samples, samples, rough[base][i].shift * HOP / 2) });
  const stray = matches.filter(({ spread }, i) => rough[base][i].sure < SURE || spread > SPREAD);
  if (stray.length) throw new Error(`Could not match ${stray.map(clip => clip.name).join(" and ")} to the others.`);
  const start = Math.min(...matches.map(m => -m.offset));
  const end = Math.max(...clips.map((clip, i) => clip.samples.length - matches[i].offset));
  const tracks = clips.map(({ samples }, i) => new Float32Array(Math.ceil(end - start)).map((_, t) => {
    const at = (t + start) * (1 + matches[i].drift) + matches[i].offset, before = Math.floor(at), part = at - before;
    return (samples[before] ?? 0) * (1 - part) + (samples[before + 1] ?? 0) * part;
  }));
  return { base, tracks, start, matches };
}
