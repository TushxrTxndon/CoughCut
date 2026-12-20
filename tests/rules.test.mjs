// What must always hold, whatever is in the recordings.
import test from "node:test";
import assert from "node:assert/strict";
import { lineUp } from "../align.js";
import { choose, compare, saved, tone } from "../repair.js";
import { HOP, MISSING, RATE, splice } from "../spectrum.js";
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

test("finds the three coughs that were left out, and where", () => {
  const list = saved(take, picks), found = [...list.keys()].filter(f => list[f] > 6 && !(list[f - 1] > 6)).map(f => f / per);
  assert.equal(found.length, 3, `${found}`);
  found.forEach((at, k) => assert.ok(Math.abs(at - 2 - 2 * k) < 0.4, `${at}`));
});

test("a phone that stopped recording does not count as a noise", () =>
  assert.equal(Math.max(...saved({ extra: [new Float32Array(50), new Float32Array(50).fill(MISSING)] }, new Uint8Array(50))), 0));

test("one loud word beside a phone does not count as a noise", () => {
  const word = new Float32Array(50).map((_, f) => f > 20 && f < 25 ? 28 : 0); // 0.1 seconds
  assert.ok(Math.max(...saved({ extra: [new Float32Array(50), word] }, new Uint8Array(50))) < 6);
});
