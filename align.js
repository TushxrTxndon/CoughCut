import { fft, loudness, HOP, RATE } from "./spectrum.js";

const SURE = 1.55; // a true match beats the next best one by this much (measured on 78 pairs of phone recordings)
const REACH = 2200; // samples to search around the rough match, about 50 ms
const SPAN = 2 ** 17; // samples compared at once when refining, about 3 seconds
const LONG = 20 * RATE; // clocks drift apart too slowly to measure in less than this

export const median = list => Float64Array.from(list).sort()[list.length >> 1];

/** How well b matches a at every shift, added up over channels. `timing` ignores loudness and compares phase alone. */
function correlate(a, b, timing) {
  const n = 2 ** Math.ceil(Math.log2(a[0].length + b[0].length)), re = new Float64Array(n), im = new Float64Array(n);
  const spectrum = row => fft(Float64Array.from({ length: n }, (_, i) => row[i] ?? 0), new Float64Array(n));
  a.forEach((row, channel) => {
    const [ar, ai] = spectrum(row), [br, bi] = spectrum(b[channel]);
    for (let i = 0; i < n; i++) {
      const r = br[i] * ar[i] + bi[i] * ai[i], m = bi[i] * ar[i] - br[i] * ai[i], hz = Math.min(i, n - i) * RATE / n;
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
  return loudness(samples).map(row => row.map((level, i) => {
    const near = row.subarray(Math.max(0, i - 20), i + 21);
    return Math.sign(level - near.reduce((sum, v) => sum + v, 0) / near.length);
  }));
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
  const from = Math.max(0, -rough), room = Math.min(a.length, b.length - rough) - from, span = Math.min(SPAN, room);
  const fade = samples => samples.map((v, i) => v * Math.sin(Math.PI * i / samples.length) ** 2);
  const count = Math.min(6, Math.ceil((room - span) / RATE) + 1), points = [];
  for (let i = 0; i < count; i++) {
    const at = from + Math.round((room - span) * i / Math.max(1, count - 1));
    const match = correlate([fade(a.subarray(at, at + span))], [fade(b.subarray(at + rough, at + rough + span))], true);
    let best = 0;
    for (let shift = -REACH; shift <= REACH; shift++) if (match(shift) > match(best)) best = shift;
    points.push([at + span / 2, rough + best]);
  }
  const later = p => points.filter(q => q[0] > p[0] + 4 * RATE);
  const slopes = points.flatMap(p => later(p).map(q => (q[1] - p[1]) / (q[0] - p[0])));
  const drift = room > LONG ? median(slopes) : 0;
  return { offset: median(points.map(([x, y]) => y - drift * x)), drift };
}

/** Put recordings [{ name, samples }] on one shared clock. The one that matches the others best keeps the time. */
export function lineUp(clips) {
  const prints = clips.map(clip => fingerprint(clip.samples));
  const rough = prints.map(a => prints.map(b => a === b ? { shift: 0, sure: Infinity } : roughMatch(a, b)));
  const trust = rough.map(row => row.reduce((sum, match) => sum + Math.min(match.sure, 3), 0));
  const base = trust.indexOf(Math.max(...trust)), stray = clips.filter((_, i) => rough[base][i].sure < SURE);
  if (stray.length) throw new Error(`Could not match ${stray.map(clip => clip.name).join(" and ")} to the others.`);
  const matches = clips.map((clip, i) => i === base ? { offset: 0, drift: 0 }
    : fineMatch(clips[base].samples, clip.samples, rough[base][i].shift * HOP));
  const start = Math.min(...matches.map(m => -m.offset));
  const end = Math.max(...clips.map((clip, i) => clip.samples.length - matches[i].offset));
  const tracks = clips.map(({ samples }, i) => Float32Array.from({ length: Math.ceil(end - start) }, (_, t) => {
    const at = (t + start) * (1 + matches[i].drift) + matches[i].offset, before = Math.floor(at), part = at - before;
    return (samples[before] ?? 0) * (1 - part) + (samples[before + 1] ?? 0) * part;
  }));
  return { base, tracks, matches };
}
