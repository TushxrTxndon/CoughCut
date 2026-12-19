import test from "node:test";
import assert from "node:assert/strict";
import { lineUp } from "../align.js";
import { choose, compare } from "../repair.js";
import { HOP } from "../spectrum.js";
import { disturb, room, tune } from "./test_room.mjs";

// The shared clock starts with phone 1, which starts with the song. So frame f is at f * HOP samples of the song.
const song = tune(11), power = (sound, f) => sound.subarray(f * HOP, f * HOP + 2048).reduce((sum, v) => sum + v * v, 0);
/** troubles = [kind, start, length, phone]. Returns the share of disturbed frames that were taken from a disturbed phone. */
function shareOfBadFrames(troubles, { leak = 0, phones = [0, 1, 2] } = {}) {
  const add = (sound, p) => {
    troubles.forEach(([kind, at, length, phone], k) => disturb(sound, kind, at, length, 0.9 * (phone === p ? 1 : leak), k + 5));
    return sound;
  };
  const picks = choose(compare(lineUp(room(song, add, phones))).extra), noise = phones.map(p => add(new Float32Array(song.length), p));
  let disturbed = 0, bad = 0;
  picks.forEach((pick, f) => {
    const loud = noise.map(sound => power(sound, f) > 0.1 * power(song, f)); // less than 10 dB below the music
    if (loud.some(Boolean)) disturbed++;
    if (loud[pick] && power(noise[pick], f) > 2 * Math.min(...noise.map(sound => power(sound, f)))) bad++;
  });
  assert.ok(disturbed > 100, "the test itself must disturb something");
  return bad / disturbed;
}
const apart = [["cough", 2, 0.8, 0], ["ring", 4, 1.5, 1], ["rustle", 6.5, 1.5, 2], ["cough", 9, 0.8, 0]];

test("three phones: uses almost no disturbed sound", () => assert.ok(shareOfBadFrames(apart) < 0.03));

test("two phones are enough", () => {
  const troubles = apart.map(([kind, at, length], k) => [kind, at, length, k % 2]);
  assert.ok(shareOfBadFrames(troubles, { phones: [0, 1] }) < 0.03);
});

test("noise that reaches every phone, 14 dB quieter: still uses the quieter ones", () =>
  assert.ok(shareOfBadFrames(apart, { leak: 0.2 }) < 0.05));

test("two phones disturbed at once: uses the third", () =>
  assert.ok(shareOfBadFrames([["ring", 6, 2, 0], ["rustle", 6, 2, 1]]) < 0.03));
