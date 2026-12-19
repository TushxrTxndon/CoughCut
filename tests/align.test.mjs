import test from "node:test";
import assert from "node:assert/strict";
import { lineUp } from "../align.js";
import { RATE } from "../spectrum.js";
import { disturb, places, record, room, tune } from "./test_room.mjs";

const song = tune(24), cough = (sound, p) => disturb(sound, "cough", 4 + 5 * p, 0.8, 0.9);

test("finds start times and clock speeds to 2 ms, at the start, middle and end", () => {
  const { base, matches } = lineUp(room(song, cough));
  for (const seconds of [2, 12, 22]) {
    const truth = ({ start = 0, ppm = 0 }) => (seconds - start) * RATE / (1 + ppm * 1e-6);
    places.forEach((place, p) => {
      const error = truth(places[base]) * (1 + matches[p].drift) + matches[p].offset - truth(place);
      assert.ok(Math.abs(error) < 0.002 * RATE, `phone ${p + 1} is ${error / RATE * 1000} ms off at ${seconds} s`);
    });
  }
});

test("refuses a recording of something else", () => {
  const other = { name: "holiday.m4a", samples: record(tune(9).reverse(), places[1]) };
  assert.throws(() => lineUp([...room(song.slice(0, 9 * RATE), cough, [0]), other]), /Could not match .* to the others/);
});

test("refuses a silent recording", () => {
  const silent = { name: "pocket.m4a", samples: new Float32Array(9 * RATE) };
  assert.throws(() => lineUp([...room(song.slice(0, 9 * RATE), cough, [0]), silent]), /Could not match/);
});

test("refuses a loop that fits in many places", () => {
  const bar = tune(2), loop = Float32Array.from({ length: 9 * RATE }, (_, i) => bar[i % bar.length]);
  assert.throws(() => lineUp(room(loop, undefined, [0, 1])), /Could not match/);
});
