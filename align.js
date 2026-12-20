import { cut, fft, highest, HOP, loudness, median, RATE, smooth } from "./spectrum.js";

const SURE = 1.55; // a true match beats the next best one by this much (measured on 78 pairs, real and simulated)
const THIN = 4; // refining uses only sounds below 4 kHz, so a quarter of the samples is enough
const REACH = 550; // thinned samples to search around the rough match, about 50 ms each way
const SPREAD = 0.012 * RATE; // samples by which the pieces of a match may disagree: 12 ms

/** Every pitch from 100 Hz to 4 kHz counts the same, however loud it is. That gives the sharpest match in time. */
const evenly = (r, m, hz) => hz > 100 && hz < 4000 ? 1 / (Math.hypot(r, m) + 1e-9) : 0;

/** How well b matches a at every shift, added up over channels. */
function correlate(a, b, weigh = () => 1) {
  const n = 2 ** Math.ceil(Math.log2(a[0].length + b[0].length)), re = new Float64Array(n), im = new Float64Array(n);
  const spectrum = row => fft(new Float64Array(n).map((_, i) => row[i] ?? 0));
  a.forEach((row, channel) => {
    const [ar, ai] = spectrum(row), [br, bi] = spectrum(b[channel]);
    for (let i = 0; i < n; i++) {
      const r = br[i] * ar[i] + bi[i] * ai[i], m = bi[i] * ar[i] - br[i] * ai[i];
      const weight = weigh(r, m, Math.min(i, n - i) * RATE / THIN / n);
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
export const fingerprint = samples =>
  loudness(samples, HOP / 2).map(row => smooth(row, 20).map((usual, i) => Math.sign(row[i] - usual)));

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
  const count = Math.max(13, 6 + room / RATE / 10 | 0), span = 2 ** Math.min(17, Math.max(14, Math.log2(room / 6) | 0));
  const pieces = Array.from({ length: count }, (_, i) => {
    const at = from + Math.round((room - span) * i / (count - 1));
    const match = correlate([cut(a, at, span, span / THIN)], [cut(b, at + rough, span, span / THIN)], evenly);
    const best = highest(Array.from({ length: 2 * REACH }, (_, k) => match(k - REACH))) - REACH;
    return { middle: at + span / 2, offset: rough + best * THIN };
  });
  const slopes = pieces.flatMap((p, i) => pieces.slice(i + 2).map(q => (q.offset - p.offset) / (q.middle - p.middle)));
  const drift = room > 120 * RATE ? median(slopes) : 0; // in less time, echoes shift a match more than the clocks do
  const offsets = pieces.map(p => p.offset - drift * p.middle), offset = median(offsets);
  return { offset, drift, spread: median(offsets.map(v => Math.abs(v - offset))) };
}

/** Read a recording by the shared clock. Its own clock started `offset` samples earlier and runs faster by `drift`. */
const retime = (samples, { offset, drift }, start, length) => new Float32Array(length).map((_, t) => {
  const at = (t + start) * (1 + drift) + offset, before = Math.floor(at), part = at - before;
  return (samples[before] ?? 0) * (1 - part) + (samples[before + 1] ?? 0) * part;
});

/** Put recordings [{ name, samples }] on one shared clock. The one that matches the others best keeps the time. */
export function lineUp(clips) {
  const prints = clips.map(clip => fingerprint(clip.samples));
  const rough = prints.map(a => prints.map(b => a === b ? { shift: 0, sure: Infinity } : roughMatch(a, b)));
  const base = highest(rough.map(row => row.reduce((sum, match) => sum + Math.min(match.sure, 3), 0)));
  const matches = clips.map(({ name, samples }, i) => i === base ? { name, offset: 0, drift: 0 }
    : { name, ...fineMatch(clips[base].samples, samples, rough[base][i].shift * HOP / 2) });
  const stray = matches.filter(({ spread }, i) => rough[base][i].sure < SURE || spread > SPREAD);
  if (stray.length) throw new Error(`Could not match ${stray.map(clip => clip.name).join(" and ")} to the others.`);
  const start = Math.min(...matches.map(m => -m.offset));
  const end = Math.max(...clips.map((clip, i) => clip.samples.length - matches[i].offset));
  const tracks = clips.map(({ samples }, i) => retime(samples, matches[i], start, Math.ceil(end - start)));
  return { base, tracks, start, matches };
}
