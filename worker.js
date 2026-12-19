// The heavy work runs here, so the page never freezes.
import { lineUp } from "./align.js";
import { choose, compare } from "./repair.js";
import { splice } from "./spectrum.js";

let take;

onmessage = ({ data }) => {
  try {
    if (data.clips) take = compare(lineUp(data.clips));
    const picks = data.picks ?? choose(take.extra);
    postMessage({ ...(data.clips && take), picks, result: splice(take.tracks, picks, take.gains) });
  } catch (error) {
    postMessage({ error: error.message });
  }
};
