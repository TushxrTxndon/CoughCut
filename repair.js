import { loudness, mean, MISSING, SILENT } from "./spectrum.js";
import { median, quantile } from "./align.js";

const AGREE = 4; // decibels within which two recordings confirm each other
const APART = 6; // decibels below all other phones, for a quarter of a second, that show a covered microphone
const CHANGE = 20; // cost of changing to another recording at the usual loudness
const NEAR = [-20, -16, -12, -8, -4, 0, 4, 8, 12, 16, 20]; // frames around a moment, half a second each way
const FADE = 1.5; // decibels that a noise fades per frame in a room, after it stops

/**
 * Noise adds sound. So once every recording has the same tone, the quietest level that another recording confirms is the normal
 * one, and anything above it is noise. Louder than nearly all the talking that does not count: two phones with a cough each
 * would confirm each other.
 * A covered microphone is quiet too, so it does not count either. It is much quieter than all the others, while those agree
 * and are no louder than ordinary talking. Of two phones, it must also be as quiet as in a pause.
 * extra[recording][frame] is the distance from normal in decibels. gains[recording][band] evens out the tone.
 * calm[frame] is the normal loudness, without the noise. Sounds 15 decibels below the middle are too quiet to matter.
 * The clearest phone has the quietest pauses: it is close, so it picks up less hiss and echo. The others count as up to 1
 * decibel noisier. That makes the clearest phone the one to come back to, and any real noise still outweighs it.
 */
export function compare({ tracks, base, ...lined }) {
  const levels = tracks.map(track => loudness(track)), strong = levels[base].map(row => quantile(row, 0.9) + 6);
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
  const near = total.map((row, i) => frames.map(f => mean(gains[i]) + mean(row.slice(Math.max(0, f - 5), f + 6))));
  const loud = quantile(frames.map(f => Math.min(...near.map(row => row[f]))), 0.95);
  const covered = (i, f) => {
    const own = near[i][f], [a, b] = near.filter((_, j) => j !== i).map(row => row[f]).sort((x, y) => x - y);
    return a < loud && own < a - APART && (near.length > 2 ? b < a + APART : own < middle - 2 * APART);
  };
  for (const f of frames) {
    const present = tracks.map((_, i) => i).filter(i => !extra[i][f]), open = present.map(i => !covered(i, f));
    for (let band = 0; band < bands; band++) {
      const even = Float32Array.from(present, i => Math.max(levels[i][band][f] + gains[i][band], middle - 15));
      const sorted = even.filter((_, k) => open[k]).sort();
      const normal = sorted.find((level, k) => sorted[k + 1] - level < AGREE && level < strong[band]) ?? sorted[0];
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
 * How much the choice saved in each frame: how many decibels noisier the worst phone is than the one in use. Averaged over
 * half a second, so that one loud word beside a phone does not count. A phone that stopped recording has no noise.
 */
export function saved({ extra }, picks) {
  const more = extra.map(row => row.map((level, f) => level < MISSING ? level - extra[picks[f]][f] : 0));
  return Float32Array.from(picks, (_, f) => Math.max(...more.map(r => mean(r.subarray(Math.max(0, f - 10), f + 11)))));
}

/**
 * How many decibels to add to the recording in use, per band and frame. This evens out its tone, and it turns down echoes:
 * a cough beside one phone is heard faintly by the others too. The ruined recording has a loud copy of it, which shows when
 * and how high it sounds. The smallest gaps nearby show how faint its echo is. Walls keep an echo alive after the noise has
 * stopped, so it fades slowly. Smoothing over the neighbouring bands and frames keeps the talking natural.
 */
export function tone({ levels, gains }, picks) {
  const cuts = gains[0].map((_, band) => {
    const echo = levels.map(() => SILENT); // how loud the noise of each other recording is in the one in use
    return Float32Array.from(picks, (pick, f) => {
      const own = levels[pick][band], left = levels.map(({ [band]: other }, i) => {
        const gap = quantile(NEAR.map(n => own[f + n] - other[f + n] || 0), 0.1);
        echo[i] = Math.max(echo[i] - FADE, gap + gains[pick][band] - gains[i][band] < -12 ? other[f] + gap : SILENT);
        return 1 - 10 ** ((echo[i] - own[f]) / 10);
      });
      return 10 * Math.log10(Math.max(0.05, Math.min(...left)));
    });
  });
  const around = (band, f) => [-1, 0, 1].flatMap(b => [-1, 0, 1].map(n => cuts[band + b]?.[f + n] ?? cuts[band][f]));
  return cuts.map((row, band) => row.map((_, f) => gains[picks[f]][band] + mean(around(band, f))));
}
