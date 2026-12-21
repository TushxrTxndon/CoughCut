import test from "node:test";
import assert from "node:assert/strict";
import { lineUp } from "../align.js";
import { choose, compare, tone } from "../repair.js";
import { HOP, RATE, splice } from "../spectrum.js";
import { dice, disturb, places, record, room, tune } from "./test_room.mjs";

const song = tune(9), analyse = clips => compare(lineUp(clips));
/** Break phone 1 between 4 and 7 seconds. Returns the share of that time still taken from it. */
function shareOfBrokenPhone(fault) {
  const clips = room(song, (sound, p) => {
    let dull = 0;
    return p ? sound : sound.map((v, i) => {
      dull += 0.07 * (v - dull);
      return i > 4 * RATE && i < 7 * RATE ? fault(v, dull) : v;
    });
  });
  const during = choose(analyse(clips)).subarray(4.2 * RATE / HOP, 6.8 * RATE / HOP);
  return during.filter(pick => pick === 0).length / during.length;
}

test("avoids a phone that is covered up", () => assert.ok(shareOfBrokenPhone((v, dull) => dull) < 0.05));
test("avoids a phone that clips", () => assert.ok(shareOfBrokenPhone(v => Math.max(-0.12, Math.min(0.12, v * 2))) < 0.05));
test("avoids a phone that stops recording", () => assert.equal(shareOfBrokenPhone(() => 0), 0));

test("stays on a phone that mutes itself in the pauses", () => {
  const talk = song.map((v, i) => i % (2 * RATE) < 1.4 * RATE ? v : 0); // 0.6 seconds of silence, every two seconds
  const muted = (p, i) => Math.abs((i / RATE + (places[p].start ?? 0)) % 2 - 1.6 - 0.2 * p) < 0.1; // first one phone, then the other
  const clips = room(talk, undefined, [0, 1]).map(({ name, samples }, p) => ({ name, samples: samples.map((v, i) => muted(p, i) ? 0 : v) }));
  const picks = choose(analyse(clips)), changes = picks.filter((pick, f) => f && pick !== picks[f - 1]).length;
  assert.ok(changes <= 2, `${changes} changes, where none is needed`);
});

test("recordings that are 30 decibels quieter give the same choice", () => {
  const clips = room(song, (sound, p) => disturb(sound, "cough", 2 + 2 * p, 0.8, 0.9)), picks = choose(analyse(clips));
  const quiet = choose(analyse(clips.map(({ name, samples }) => ({ name, samples: samples.map(v => v * 0.03) }))));
  const same = quiet.filter((pick, f) => pick === picks[f]).length / picks.length;
  assert.ok(same > 0.97, `only ${same} the same`);
});

test("phones that are silent most of the time, as noise suppression makes them, still give a sound", () => {
  const tracks = [0.5, 1, 0.8].map(volume => song.map((v, i) => i % (2 * RATE) < 0.7 * RATE ? v * volume : 0));
  const take = compare({ tracks, base: 0 }), picks = choose(take), result = splice(tracks, picks, tone(take, picks), take);
  assert.ok(result.every(Number.isFinite) && result.some(v => Math.abs(v) > 0.01));
});

test("the order of the files never changes the choice: all six orders", () => {
  const clips = room(song.slice(0, 6 * RATE), (sound, p) => disturb(sound, "cough", 1.8 + 1.2 * p, 0.6, 0.9));
  const names = order => [...choose(analyse(order.map(i => clips[i])))].map(pick => order[pick]);
  const first = names([0, 1, 2]);
  for (const order of [[0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
    const other = names(order), same = first.filter((pick, f) => pick === other[f]).length / first.length;
    assert.ok(same > 0.97, `order ${order}: only ${same} the same`);
  }
});

test("identical recordings come back unchanged", () => {
  const samples = record(song, places[0]), take = analyse([{ name: "a", samples }, { name: "b", samples }]);
  const picks = choose(take), result = splice(take.tracks, picks, tone(take, picks), take);
  for (let i = 2048; i < samples.length - 2048; i++) assert.ok(Math.abs(result[i] - samples[i]) < 1e-5, `sample ${i}`); // rounding gives about 1e-6
});

test("a pitch that is faint on one phone comes back from the others, but not from a noisy one", () => {
  const note = strength => new Float32Array(20 * HOP).map((_, i) => strength * Math.sin(i * 0.142)), bands = Array(24).fill(0);
  const join = noise => splice([note(0.1), note(0.3)], new Uint8Array(19), bands.map(() => new Float32Array(19)),
    { gains: [bands, bands], extra: [new Float32Array(19), new Float32Array(19).fill(noise)] });
  const loudness = sound => Math.max(...sound.subarray(5 * HOP, 12 * HOP)), average = Math.sqrt((0.1 ** 2 + 0.3 ** 2) / 2);
  assert.ok(Math.abs(loudness(join(0)) - average) < 0.01, `${loudness(join(0))}, not ${average}`);
  assert.ok(Math.abs(loudness(join(20)) - 0.1) < 0.005, `a noise leaks in: ${loudness(join(20))}`);
});

test("no other route is cheaper: checked against all 6561 routes, 50 times", () => {
  const rnd = dice(3), frames = 8;
  for (let round = 0; round < 50; round++) {
    const extra = [0, 1, 2].map(() => Float32Array.from({ length: frames }, () => 15 + 15 * rnd()));
    const calm = Float32Array.from({ length: frames }, () => 20 * rnd()), usual = [...calm].sort((a, b) => a - b)[frames / 2];
    const change = calm.map(level => 20 * Math.max(0.5, 10 ** ((level - usual) / 40)));
    const price = route => route.reduce((sum, p, f) => sum + extra[p][f] + (f && p !== route[f - 1] ? change[f] : 0), 0);
    let cheapest = Infinity;
    for (let n = 0; n < 3 ** frames; n++) cheapest = Math.min(cheapest, price(Array.from({ length: frames }, (_, f) => Math.floor(n / 3 ** f) % 3)));
    assert.ok(Math.abs(price([...choose({ extra, calm })]) - cheapest) < 1e-3);
  }
});
