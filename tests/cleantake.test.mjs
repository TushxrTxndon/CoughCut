import test from "node:test";
import assert from "node:assert/strict";
import { fft, HOP, RATE, splice } from "../spectrum.js";
import { lineUp } from "../align.js";
import { choose, compare } from "../repair.js";
import { toWav } from "../wav.js";
import { disturb, echo, record, tune } from "./test_room.mjs";

const song = tune(24), seconds = s => Math.round(s * RATE / HOP);
const places = [{ volume: 0.5, seed: 21 }, { volume: 0.3, dull: 0.4, start: 1.37, ppm: 40, seed: 22 }, { volume: 0.4, dull: 0.2, start: 0.61, ppm: -30, seed: 23 }];
const troubles = [["cough", 4, 0.8], ["ring", 9, 2], ["rustle", 15, 1.5], ["cough", 19, 0.8]];

/** Phones in one room. Trouble number k happens next to phone k. `leak` is how much of it reaches the others. */
const room = (phones = 3, leak = 0) => places.slice(0, phones).map((place, p) => {
  const heard = echo(song, 40 + p);
  troubles.forEach(([kind, at, length], k) => disturb(heard, kind, at, length, 0.9 * (k % phones === p ? 1 : leak), k + 5));
  return { name: `phone ${p + 1}`, samples: record(heard, place) };
});
const repair = clips => {
  const take = compare(lineUp(clips)), picks = choose(take.extra);
  return { ...take, picks, result: splice(take.tracks, picks, take.gains) };
};
const three = repair(room());
// everything below is on the shared clock, which starts with the recording that started first (phone 1)

test("the transform matches the textbook sum and undoes itself", () => {
  const n = 64, x = Float64Array.from({ length: n }, (_, i) => Math.sin(i * i)), [re, im] = fft(x, new Float64Array(n));
  for (let k = 0; k < n; k++) {
    const sum = wave => x.reduce((total, v, i) => total + v * wave(2 * Math.PI * i * k / n), 0);
    assert.ok(Math.abs(re[k] - sum(Math.cos)) < 1e-9 && Math.abs(im[k] + sum(Math.sin)) < 1e-9);
  }
  fft(re, im, true)[0].forEach((v, i) => assert.ok(Math.abs(v / n - x[i]) < 1e-12));
});

test("finds each phone's start time and clock speed to 2 ms", () => {
  const { base, matches } = three, at = 12 * RATE;
  const truth = ({ start = 0, ppm = 0 }) => (at - start * RATE) / (1 + ppm * 1e-6);
  places.forEach((place, p) => {
    const error = truth(places[base]) * (1 + matches[p].drift) + matches[p].offset - truth(place);
    assert.ok(Math.abs(error) < 0.002 * RATE, `phone ${p + 1} is off by ${error / RATE * 1000} ms`);
  });
});

for (const [name, phones, leak] of [["three phones", 3, 0], ["two phones", 2, 0], ["noise that reaches every phone, 14 dB quieter", 3, 0.2]]) {
  test(`${name}: never uses a phone while it is being disturbed`, () => {
    const { picks } = phones === 3 && !leak ? three : repair(room(phones, leak));
    troubles.forEach(([kind, at, length], k) => assert.notEqual(picks[seconds(at + length / 4)], k % phones, `${kind} at ${at} s`));
  });
}

test("the order of the files does not change the choice", () => {
  const [a, b, c] = room(), { picks } = repair([c, a, b]), names = [2, 0, 1];
  const same = picks.filter((pick, f) => names[pick] === three.picks[f]).length / picks.length;
  assert.ok(same > 0.97, `only ${same} the same`);
});

test("uses the other phone when one stops recording", () => {
  const [a, b] = room(2).map(clip => ({ ...clip, samples: clip.samples.slice() }));
  a.samples.fill(0, 12 * RATE, 14 * RATE);
  assert.equal(repair([a, b]).picks[seconds(13)], 1);
});

test("identical recordings come back unchanged", () => {
  const samples = record(song, places[0]), { result } = repair([{ name: "a", samples }, { name: "b", samples }]);
  for (let i = RATE; i < samples.length - RATE; i += 97) assert.ok(Math.abs(result[i] - samples[i]) < 1e-3);
});

test("refuses recordings of something else, and silence", () => {
  const other = { name: "holiday.m4a", samples: record(tune(24).reverse(), places[1]) };
  assert.throws(() => lineUp([room()[0], other]), /Could not match .*to the others/);
  assert.throws(() => lineUp([room()[0], { name: "pocket.m4a", samples: new Float32Array(20 * RATE) }]), /Could not match/);
});

test("the WAV file has a correct header and never clips", async () => {
  const blob = toWav(Float32Array.of(0, 2, -2, 1)), view = new DataView(await blob.arrayBuffer());
  assert.equal(new TextDecoder().decode(new Uint8Array(view.buffer, 0, 4)), "RIFF");
  assert.deepEqual([view.getUint32(4, true), view.getUint32(24, true), view.getUint32(40, true)], [44, RATE, 8]);
  assert.deepEqual([44, 46, 48, 50].map(at => view.getInt16(at, true)), [0, 32767, -32767, 16383]);
});
