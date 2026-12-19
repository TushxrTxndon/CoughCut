// The heavy work runs here, so the page never freezes. An error, such as a refused match, reaches worker.onerror there.
import { lineUp } from "./align.js";
import { choose, compare } from "./repair.js";
import { HOP, RATE, splice } from "./spectrum.js";

let take, picks;

/** Ruin the recording in use at this sample, so that anyone can test the repair. The other phones hear it too, faintly. */
function cough(at) {
  const noise = Float32Array.from({ length: RATE / 2 }, (_, i) => (Math.random() - 0.5) * Math.exp(-(i % 9000) / 3000));
  const phone = picks[Math.floor(at / HOP)];
  take.tracks.forEach((track, p) => noise.forEach((v, i) => { track[at + i] += v * (p === phone ? 1 : 0.1); }));
  return compare(take);
}

/** A message holds new recordings (clips), a moment to ruin (cough), a choice made by hand (picks), or nothing. */
onmessage = ({ data }) => {
  if (data.clips) take = compare(lineUp(data.clips));
  if (data.cough !== undefined) take = cough(data.cough);
  picks = data.picks ?? choose(take);
  postMessage({ ...(data.picks ? {} : take), picks, result: splice(take.tracks, picks, take.gains) });
};
