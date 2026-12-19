import { loudness, mean, SILENT } from "./spectrum.js";
import { median, quantile } from "./align.js";

export const MISSING = 60; // cost of a moment that a recording did not capture, while another one did
const AGREE = 4; // decibels within which two recordings confirm each other
const CHANGE = 20; // cost of changing to another recording at the usual loudness
const NEAR = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5]; // frames around a moment, a quarter of a second

/**
 * Noise adds sound. So once every recording has the same tone, the quietest level is the normal one, and anything above it
 * is noise. But a covered microphone is quiet too, so the normal level is the quietest one that another recording confirms.
 * Louder than nearly all the talking that does not count: two phones with a cough each would confirm each other.
 * extra[recording][frame] is the distance from normal in decibels. gains[recording][band] evens out the tone.
 * calm[frame] is the normal loudness, without the noise. Sounds 15 decibels below the middle are too quiet to matter.
 * The clearest phone has the quietest pauses: it is close, so it picks up less hiss and echo. The others count as up to 1
 * decibel noisier. That makes the clearest phone the one to come back to, and any real noise still outweighs it.
 */
export function compare({ tracks, base, ...lined }) {
  const levels = tracks.map(track => loudness(track)), strong = levels[base].map(row => quantile(row, 0.9));
  const frames = [...levels[0][0].keys()], total = levels.map(rows => frames.map(f => mean(rows.map(row => row[f]))));
  const calm = new Float32Array(frames.length), middle = median(total[base]);
  const heard = frames.map(f => Math.max(...total.map(row => row[f])) > middle - 15); // by at least one phone
  const extra = total.map(row => Float32Array.from(row, (level, f) => heard[f] && level < SILENT + 1 ? MISSING : 0));
  const gains = levels.map((rows, i) => {
    const loud = frames.filter(f => total[base][f] >= middle && !extra[i][f] && !extra[base][f]);
    return rows.map((row, band) => median(loud.map(f => levels[base][band][f] - row[f])));
  });
  const quiet = total.map((row, i) => mean(gains[i]) + quantile(row.filter((_, f) => !extra[i][f]), 0.2));
  const dull = quiet.map(level => Math.min(1, level - Math.min(...quiet))), bands = gains[0].length;
  for (const f of frames) {
    const present = tracks.map((_, i) => i).filter(i => !extra[i][f]);
    for (let band = 0; band < bands; band++) {
      const even = Float32Array.from(present, i => Math.max(levels[i][band][f] + gains[i][band], middle - 15));
      const sorted = even.toSorted(), sure = (level, k) => sorted[k + 1] - level < AGREE && level < strong[band] + 6;
      const normal = sorted.find(sure) ?? sorted[0];
      calm[f] += normal / bands;
      present.forEach((i, k) => { extra[i][f] += (Math.min(30, Math.abs(even[k] - normal)) + dull[i]) / bands; });
    }
  }
  return { tracks, base, ...lined, levels, gains, extra, calm };
}

/**
 * The route through time with the least extra noise and the fewest changes, found by dynamic programming. A change costs
 * less when it is quiet, so that recordings are joined in the pauses, as a film editor would.
 */
export function choose({ extra, calm }) {
  const cost = extra.map(() => 0), cameFrom = [], usual = median(calm);
  for (let f = 0; f < extra[0].length; f++) {
    const best = cost.indexOf(Math.min(...cost));
    const change = cost[best] + CHANGE * Math.max(0.5, 10 ** ((calm[f] - usual) / 40));
    cameFrom.push(cost.map((c, i) => c <= change ? i : best));
    extra.forEach((row, i) => { cost[i] = Math.min(cost[i], change) + row[f]; });
  }
  const picks = new Uint8Array(cameFrom.length);
  for (let f = picks.length - 1, i = cost.indexOf(Math.min(...cost)); f >= 0; f--) { picks[f] = i; i = cameFrom[f][i]; }
  return picks;
}

/**
 * How many decibels to add to the recording in use, per band and frame. This evens out its tone, and it turns down echoes:
 * a cough beside one phone is heard faintly by the others too. The ruined recording has a loud copy of it, which shows when
 * and how high it sounds. The smallest gap nearby shows how faint its echo is. An echo is never turned down by more than 8
 * decibels, because that would damage the talking.
 */
export function tone({ levels, gains }, picks) {
  return gains[0].map((_, band) => Float32Array.from(picks, (pick, f) => {
    const own = levels[pick][band], echoes = levels.map(({ [band]: other }, i) => {
      const gap = Math.min(...NEAR.map(n => own[f + n] - other[f + n] || 0));
      return gap + gains[pick][band] - gains[i][band] < -10 ? 10 ** ((other[f] - own[f] + gap) / 10) : 0;
    });
    return gains[pick][band] + 10 * Math.log10(Math.max(0.16, 1 - Math.max(...echoes)));
  }));
}
