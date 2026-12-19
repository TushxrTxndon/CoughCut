import { loudness, SILENT } from "./spectrum.js";
import { median } from "./align.js";

export const MISSING = 60; // cost of a moment that a recording did not capture at all
const AGREE = 4; // decibels within which two recordings confirm each other
const CHANGE = 12; // cost of changing to another recording at the usual loudness

/**
 * Noise adds sound. So once every recording has the same tone, the quietest level is the normal one, and anything above it
 * is noise. But a covered microphone is quiet too, so the normal level is the quietest one that another recording confirms.
 * extra[recording][frame] is the distance from normal in decibels. gains[recording][band] evens out the tone.
 * calm[frame] is the normal loudness, without the noise.
 */
export function compare({ tracks, base, ...lined }) {
  const levels = tracks.map(track => loudness(track)), frames = [...levels[0][0].keys()];
  const total = levels.map(rows => frames.map(f => rows.reduce((sum, row) => sum + row[f], 0) / rows.length));
  const missing = total.map(row => row.map(level => level < SILENT + 1)), middle = median(total[base]);
  const gains = levels.map((rows, i) => {
    const loud = frames.filter(f => total[base][f] >= middle && !missing[i][f] && !missing[base][f]);
    return rows.map((row, band) => median(loud.map(f => levels[base][band][f] - row[f])));
  });
  const calm = new Float32Array(frames.length);
  const extra = missing.map(row => Float32Array.from(row, gone => gone ? MISSING : 0));
  for (const f of frames) {
    const present = tracks.map((_, i) => i).filter(i => !missing[i][f]);
    for (let band = 0; band < gains[0].length; band++) {
      const even = present.map(i => levels[i][band][f] + gains[i][band]), sorted = even.toSorted((a, b) => a - b);
      const normal = sorted.find((level, k) => sorted[k + 1] - level < AGREE) ?? sorted[0] ?? SILENT;
      calm[f] += normal / gains[0].length;
      present.forEach((i, k) => { extra[i][f] += Math.min(30, Math.abs(even[k] - normal)) / gains[0].length; });
    }
  }
  return { tracks, base, ...lined, gains, extra, calm };
}

/**
 * The route through time with the least extra noise and the fewest changes, found by dynamic programming. A change costs
 * less when it is quiet, so that recordings are joined in the pauses, as a film editor would.
 */
export function choose({ extra, calm }) {
  const cost = extra.map(() => 0), cameFrom = [], usual = median(calm);
  for (let f = 0; f < extra[0].length; f++) {
    const best = cost.indexOf(Math.min(...cost));
    const change = cost[best] + CHANGE * Math.max(0.1, 10 ** ((calm[f] - usual) / 40));
    cameFrom.push(cost.map((c, i) => c <= change ? i : best));
    extra.forEach((row, i) => { cost[i] = Math.min(cost[i], change) + row[f]; });
  }
  const picks = new Uint8Array(cameFrom.length);
  for (let f = picks.length - 1, i = cost.indexOf(Math.min(...cost)); f >= 0; f--) { picks[f] = i; i = cameFrom[f][i]; }
  return picks;
}
