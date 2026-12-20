// What must always hold, whatever is in the recordings.
import test from "node:test";
import assert from "node:assert/strict";
import { lineUp } from "../align.js";
import { choose, compare, tone } from "../repair.js";
import { highest, HOP, RATE, smooth, splice } from "../spectrum.js";
import { disturb, room, tune } from "./test_room.mjs";

const song = tune(9), clips = room(song, (sound, p) => disturb(sound, "cough", 2 + 2 * p, 0.8, 0.9));
const take = compare(lineUp(clips)), picks = choose(take), per = RATE / HOP;

test("a louder or quieter recording is used at the same moments", () => {
  const scaled = clips.map(({ name, samples }, p) => ({ name, samples: samples.map(v => v * [0.4, 1.6, 0.8][p]) }));
  const same = choose(compare(lineUp(scaled))).filter((pick, f) => pick === picks[f]).length / picks.length;
  assert.ok(same > 0.99, `only ${same} the same`);
});

test("a recording is never used before it starts or after it ends", () => {
  const { tracks, matches, start } = lineUp([clips[0], { name: "short", samples: clips[1].samples.slice(2 * RATE, 6 * RATE) }]);
  const cut = compare({ tracks, base: 0 }), from = -matches[1].offset - start + matches[0].offset;
  choose(cut).forEach((pick, f) => assert.ok(pick === 0 || (f * HOP > from - HOP && f * HOP < from + 4 * RATE), `used at ${f / per} s`));
});

test("the clean take is never silent while a phone has sound", () => {
  const result = splice(take.tracks, picks, tone(take, picks), take), loud = (sound, f) => Math.hypot(...sound.subarray(f * HOP, (f + 4) * HOP));
  for (let f = 2; f < picks.length - 6; f++) assert.ok(loud(result, f) > 0.1 * loud(take.tracks[picks[f]], f), `silent at ${f / per} s`);
});

test("each cough makes its own phone the noisiest at that moment", () => {
  for (let k = 0; k < 3; k++) assert.equal(highest(take.extra.map(row => smooth(row, 10)[(2.4 + 2 * k) * per | 0])), k);
});
