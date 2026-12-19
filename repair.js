import { loudness, SILENT } from "./spectrum.js";
import { median } from "./align.js";

const MISSING = 60; // cost of a moment that a recording did not capture at all
const CHANGE = 25; // cost of changing to another recording, so that it only happens for a good reason

/**
 * Noise only ever adds sound. So once every recording has the same tone, whatever one of them has on top of the
 * quietest one is noise. extra[recording][frame] is that amount in decibels; gains[recording][band] evens out the tone.
 */
export function compare({ tracks, base, ...lined }) {
  const levels = tracks.map(loudness), frames = [...levels[0][0].keys()];
  const total = levels.map(rows => frames.map(f => rows.reduce((sum, row) => sum + row[f], 0) / rows.length));
  const missing = total.map(row => row.map(level => level < SILENT + 1));
  const middle = median(total[base]);
  const gains = levels.map((rows, i) => {
    const loud = frames.filter(f => total[base][f] >= middle && !missing[i][f] && !missing[base][f]);
    return rows.map((row, band) => median(loud.map(f => levels[base][band][f] - row[f])));
  });
  const extra = levels.map(() => new Float32Array(frames.length));
  for (const f of frames) {
    const present = tracks.map((_, i) => i).filter(i => !missing[i][f]);
    for (let band = 0; band < gains[0].length; band++) {
      const even = present.map(i => levels[i][band][f] + gains[i][band]), quietest = Math.min(...even);
      present.forEach((i, k) => { extra[i][f] += Math.min(30, even[k] - quietest) / gains[0].length; });
    }
    extra.forEach((row, i) => { if (missing[i][f]) row[f] = MISSING; });
  }
  return { tracks, base, ...lined, gains, extra };
}

/** The route through time with the least extra noise and the fewest changes, found by dynamic programming. */
export function choose(extra) {
  const cost = extra.map(() => 0), cameFrom = [];
  for (let f = 0; f < extra[0].length; f++) {
    const best = cost.indexOf(Math.min(...cost)), change = cost[best] + CHANGE;
    cameFrom.push(cost.map((c, i) => c <= change ? i : best));
    extra.forEach((row, i) => { cost[i] = Math.min(cost[i], change) + row[f]; });
  }
  const picks = new Uint8Array(cameFrom.length);
  for (let f = picks.length - 1, i = cost.indexOf(Math.min(...cost)); f >= 0; f--) { picks[f] = i; i = cameFrom[f][i]; }
  return picks;
}
