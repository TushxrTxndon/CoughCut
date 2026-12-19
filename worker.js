// The heavy work runs here, so the page never freezes. An error, such as a refused match, reaches worker.onerror there.
import { lineUp } from "./align.js";
import { choose, compare, tone } from "./repair.js";
import { HOP, RATE, splice } from "./spectrum.js";

let take, picks;

/** Ruin the recording in use from frame f, so that anyone can test the repair. The other phones hear it too, faintly. */
function disturb(noise, f) {
  take.tracks.forEach((track, p) => noise.forEach((v, i) => { track[f * HOP + i] += p === picks[f] ? v : v / 30; }));
  return compare(take);
}

/** A message holds new recordings (clips), a noise to add at some second, a choice made by hand (picks), or nothing. */
onmessage = ({ data }) => {
  if (data.clips) take = compare(lineUp(data.clips));
  if (data.noise) take = disturb(data.noise.samples, Math.floor(data.at * RATE / HOP));
  picks = data.picks ?? choose(take);
  postMessage({ ...(data.picks ? {} : take), picks, result: splice(take.tracks, picks, tone(take, picks)) });
};
