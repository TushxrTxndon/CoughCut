// The heavy work runs here, so the page never freezes. An error, such as a refused match, reaches worker.onerror there.
import { lineUp } from "./align.js";
import { choose, compare, tone } from "./repair.js";
import { HOP, RATE, splice } from "./spectrum.js";

let lined, picks;

/**
 * Ruin one recording from some second on, so that anyone can test the repair. The other phones hear it too, faintly.
 * Every phone gets its noise 0.15 s after the one before it, because two people never cough at exactly the same time:
 * the very same sound on two phones at once would count as one that the whole room heard.
 */
const disturb = (noise, at, phone) => lined.tracks.forEach((track, p) =>
  noise.forEach((v, i) => { track[Math.floor((at + 0.15 * phone) * RATE) + i] += p === phone ? v : v / 30; }));

/**
 * A message holds new recordings (clips), or a noise to add at some second to the phone that is heard: 1 is the first phone,
 * 0 is the clean take, so whichever phone it uses 0.3 s later, when the noise is loud. The answer is all that the page needs.
 */
onmessage = ({ data: { clips, noise, at, heard } }) => {
  if (clips) lined = lineUp(clips);
  if (noise) disturb(noise.samples, at, heard ? heard - 1 : picks[Math.floor((at + 0.3) * RATE / HOP)]);
  const take = compare(lined);
  picks = choose(take);
  postMessage({ ...take, picks, at, heard, result: splice(take.tracks, picks, tone(take, picks), take) });
};
