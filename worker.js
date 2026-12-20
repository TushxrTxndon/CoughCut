// The heavy work runs here, so the page never freezes. An error, such as a refused match, reaches worker.onerror there.
import { lineUp } from "./align.js";
import { choose, compare, tone } from "./repair.js";
import { HOP, RATE, splice } from "./spectrum.js";

let lined, picks;

/** Ruin the recording in use from frame f, so that anyone can test the repair. The other phones hear it too, faintly. */
const disturb = (noise, f) => lined.tracks.forEach((track, p) =>
  noise.forEach((v, i) => { track[f * HOP + i] += p === picks[f] ? v : v / 30; }));

/** A message holds new recordings (clips), or a noise to add at some second. The answer is all that the page needs. */
onmessage = ({ data: { clips, noise, at } }) => {
  if (clips) lined = lineUp(clips);
  if (noise) disturb(noise.samples, Math.floor(at * RATE / HOP));
  const take = compare(lined);
  picks = choose(take);
  postMessage({ ...take, picks, at, result: splice(take.tracks, picks, tone(take, picks), take) });
};
