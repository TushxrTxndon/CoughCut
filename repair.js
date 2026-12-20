import { loudness, mean, median, MISSING, quantile, SILENT, smooth, toPower } from "./spectrum.js";

// In decibels: two recordings within AGREE confirm each other, a microphone that is APART below all others for a quarter of a
// second is covered, and a noise that has stopped FADEs this much per frame in a room. Changing phones costs as much as CHANGE
// decibels of noise in one frame, at the usual loudness.
const AGREE = 4, APART = 6, FADE = 1.5, CHANGE = 20;
const NEAR = [-20, -16, -12, -8, -4, 0, 4, 8, 12, 16, 20]; // frames around a moment, half a second each way

/**
 * A covered microphone is much quieter than all the others, while those agree and are no louder than ordinary talking.
 * Of two phones, it must also be quieter than usual, and twice as far below the other one: in a pause, a noise beside
 * that one looks much the same.
 */
function findCovered(total, middle) {
  const near = total.map(row => smooth(row, 5)), column = f => near.map(row => row[f]);
  const loud = quantile(near[0].map((_, f) => Math.min(...column(f))), 0.95);
  return near.map((row, i) => row.map((own, f) => {
    const [next, second] = column(f).filter((_, j) => j !== i).sort((x, y) => x - y);
    const sure = second === undefined ? own < Math.min(middle, next - APART) - APART : second < next + APART;
    return sure && next < loud && own < next - APART;
  }));
}

/**
 * Noise adds sound, so the normal level is the quietest one that another recording confirms. Louder than nearly all the
 * talking (`limit`) does not count: two phones with a cough each would confirm each other.
 */
const normalLevel = (levels, limit) =>
  levels.sort().find((level, k) => levels[k + 1] - level < AGREE && level < limit) ?? levels[0];

/**
 * How noisy is each recording at each moment?
 * extra[recording][frame] is the distance from normal in decibels. gains[recording][band] evens out the tone.
 * calm[frame] is the normal loudness, without the noise.
 */
export function compare(lined) {
  const { tracks, base } = lined, levels = tracks.map(track => loudness(track)), phones = [...tracks.keys()];
  const frames = [...levels[0][0].keys()], total = levels.map(rows => frames.map(f => mean(rows.map(row => row[f]))));
  // The usual loudness, without the silence that phones put in pauses. Sounds quieter than `faint` do not matter.
  const middle = median(total[base].filter(level => level > SILENT + 1)), faint = Math.max(middle - 15, SILENT + 1);
  const stopped = total.map(row => row.map((level, f) => level < SILENT + 1 && total.some(other => other[f] > faint)));
  const gains = levels.map((rows, i) => {
    const usable = frames.filter(f => total[base][f] >= middle && !stopped[i][f] && !stopped[base][f]);
    return rows.map((row, band) => median(usable.map(f => levels[base][band][f] - row[f])));
  });
  const even = total.map((row, i) => row.map(level => level + mean(gains[i]))), covered = findCovered(even, middle);
  // The clearest phone has the quietest pauses: it is close, so it picks up less hiss and echo. The others count as up to
  // 1 decibel noisier. That makes the clearest phone the one to come back to, and any real noise still outweighs it.
  const pauses = even.map((row, i) => quantile(row.filter((_, f) => !stopped[i][f]), 0.2)), best = Math.min(...pauses);
  const extra = stopped.map((row, i) => Float32Array.from(row, stop => stop ? MISSING : Math.min(1, pauses[i] - best)));
  const calm = new Float32Array(frames.length), limits = levels[base].map(row => quantile(row, 0.9) + 6);
  for (const f of frames) {
    const present = phones.filter(i => !stopped[i][f]), open = present.filter(i => !covered[i][f]);
    limits.forEach((limit, band) => {
      const level = i => Math.max(levels[i][band][f] + gains[i][band], faint);
      const normal = normalLevel(Float32Array.from(open, level), limit);
      calm[f] += normal / limits.length;
      for (const i of present) extra[i][f] += Math.min(30, Math.abs(level(i) - normal)) / limits.length;
    });
  }
  return { ...lined, levels, gains, extra, calm };
}

/**
 * The route through time with the least extra noise and the fewest changes, found by dynamic programming. A change costs
 * less when it is quiet, so that recordings are joined in the pauses, as a film editor would.
 */
export function choose({ extra, calm }) {
  const cost = extra.map(() => 0), lowest = () => cost.indexOf(Math.min(...cost)), cameFrom = [], usual = median(calm);
  for (let f = 0; f < calm.length; f++) {
    const best = lowest(), change = cost[best] + CHANGE * Math.max(0.5, 10 ** ((calm[f] - usual) / 40));
    cameFrom.push(cost.map((stay, i) => stay <= change ? i : best));
    extra.forEach((row, i) => { cost[i] = Math.min(cost[i], change) + row[f]; });
  }
  const picks = new Uint8Array(calm.length);
  for (let f = picks.length - 1, i = lowest(); f >= 0; i = cameFrom[f--][i]) picks[f] = i;
  return picks;
}

/**
 * How much to turn down one band of the recording in use. A cough beside one phone is heard faintly by the others too. The
 * ruined recording has a loud copy of it, which shows when and how high it sounds. The smallest gaps nearby show how faint
 * its echo is. Walls keep an echo alive after the noise has stopped, so it fades slowly.
 */
function echoCuts(rows, gains, picks) {
  const echo = rows.map(() => SILENT); // how loud the noise of each other recording is in the one in use
  return Float32Array.from(picks, (pick, f) => {
    rows.forEach((other, i) => {
      const gap = quantile(NEAR.map(n => rows[pick][f + n] - other[f + n] || 0), 0.1);
      echo[i] = Math.max(echo[i] - FADE, gap + gains[pick] - gains[i] < -12 ? other[f] + gap : SILENT);
    });
    return 10 * Math.log10(Math.max(0.05, 1 - toPower(Math.max(...echo) - rows[pick][f])));
  });
}

/**
 * How many decibels to add to the recording in use, per band and frame: this evens out its tone and turns down echoes.
 * Smoothing over the neighbouring bands and frames keeps the talking natural.
 */
export function tone({ levels, gains }, picks) {
  const cuts = gains[0].map((_, band) => echoCuts(levels.map(rows => rows[band]), gains.map(row => row[band]), picks));
  const around = (band, f) => [-1, 0, 1].flatMap(b => [-1, 0, 1].map(n => cuts[band + b]?.[f + n] ?? cuts[band][f]));
  return cuts.map((row, band) => row.map((_, f) => gains[picks[f]][band] + mean(around(band, f))));
}
