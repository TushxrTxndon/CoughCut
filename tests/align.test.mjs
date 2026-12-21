import test from "node:test";
import assert from "node:assert/strict";
import { lineUp } from "../align.js";
import { RATE } from "../spectrum.js";
import { dice, disturb, places, record, room, tune } from "./test_room.mjs";

const song = tune(24), cough = (sound, p) => disturb(sound, "cough", 4 + 5 * p, 0.8, 0.9);

function checkPositions(sound, phones) {
  const { base, matches } = lineUp(room(sound, cough, phones)), length = sound.length / RATE;
  for (const seconds of [2, length / 2, length - 2]) {
    const truth = ({ start = 0, ppm = 0 }) => (seconds - start) * RATE / (1 + ppm * 1e-6);
    phones.forEach((phone, p) => {
      const error = truth(places[phones[base]]) * (1 + matches[p].drift) + matches[p].offset - truth(places[phone]);
      assert.ok(Math.abs(error) < 0.002 * RATE, `phone ${phone + 1} is ${error / RATE * 1000} ms off at ${seconds} s`);
    });
  }
  return matches;
}

test("finds start times to 2 ms, at the start, middle and end", () => { checkPositions(song, [0, 1, 2]); });

test("a copy that starts later lines up to 4 samples, and each recording is its own samples, moved", () => {
  const samples = record(song, places[0]).subarray(0, 8 * RATE), late = samples.subarray(12345);
  const { matches, start, tracks } = lineUp([{ name: "early", samples }, { name: "late", samples: late }]);
  const own = [samples, late];
  assert.ok(Math.abs(matches[1].offset - matches[0].offset + 12345) <= 4, `off by ${matches[1].offset - matches[0].offset + 12345} samples`);
  assert.equal(tracks[0].length, tracks[1].length);
  tracks.forEach((track, p) => {
    const at = t => t + start + matches[p].offset; // no drift in 8 seconds
    for (let t = 0; t < track.length; t += 97) assert.equal(track[t], own[p][at(t)] ?? 0, `phone ${p + 1}, sample ${t}`);
    assert.ok(at(0) <= 0 && at(track.length) >= own[p].length, `phone ${p + 1} is cut short`);
  });
});

test("in a long recording, follows clocks that run at different speeds", () => {
  const drift = Math.max(...checkPositions(tune(135), [1, 2]).map(match => Math.abs(match.drift))); // the clocks differ by 70 ppm
  assert.ok(Math.abs(drift - 70e-6) < 5e-6, `measured ${drift * 1e6} ppm`);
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

test("in four seconds, a loud noise that reaches every phone does not shift the match", () => {
  const add = (sound, p) => {
    [0, 1, 2].forEach(k => disturb(sound, "steady", 0.9 + k + 0.0007 * ((p * 5 + k * 3) % 7), 0.35, p === k ? 1.2 : 0.6, k + 9)); // a little later on some
    return sound;
  };
  const { base, matches } = lineUp(room(song.slice(0, 4 * RATE), add, [0, 2])), starts = [0, places[2].start];
  matches.forEach((m, p) => assert.ok(Math.abs(m.offset / RATE - starts[base] + starts[p]) < 0.001, `phone ${p + 1} is off`));
});

test("refuses claps with a similar rhythm, because the pieces of the match disagree", () => {
  const claps = seed => {
    const rnd = dice(seed), samples = new Float32Array(3 * RATE);
    for (let t = 0.1; t < 2.8; t += 0.15 + 0.25 * Math.abs(rnd())) disturb(samples, "cough", t, 0.2, 0.3 + 0.3 * Math.abs(rnd()), seed + Math.floor(t * 100));
    return { name: `claps ${seed}`, samples };
  };
  assert.throws(() => lineUp([claps(14), claps(514)]), /Could not match/);
});
