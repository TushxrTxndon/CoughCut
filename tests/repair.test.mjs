import test from "node:test";
import assert from "node:assert/strict";
import { lineUp } from "../align.js";
import { choose, compare, tone } from "../repair.js";
import { HOP, RATE } from "../spectrum.js";
import { disturb, places, room, tune } from "./test_room.mjs";

// The shared clock starts with phone 1, which starts with the song. So frame f is at f * HOP samples of the song.
const song = tune(11), power = (sound, f) => sound.subarray(f * HOP, f * HOP + 2048).reduce((sum, v) => sum + v * v, 0);
/** troubles = [kind, start, length, phone]. Returns the share of disturbed frames that were taken from a disturbed phone. */
function shareOfBadFrames(troubles, { leak = 0, phones = [0, 1, 2] } = {}) {
  const add = (sound, p) => {
    troubles.forEach(([kind, at, length, phone], k) => disturb(sound, kind, at, length, 0.9 * (phone === p ? 1 : leak), k + 5));
    return sound;
  };
  const picks = choose(compare(lineUp(room(song, add, phones)))), noise = phones.map(p => add(new Float32Array(song.length), p));
  let disturbed = 0, bad = 0;
  picks.forEach((pick, f) => {
    const loud = noise.map(sound => power(sound, f) > 0.1 * power(song, f)); // less than 10 dB below the music
    if (loud.some(Boolean)) disturbed++;
    if (loud[pick] && power(noise[pick], f) > 2 * Math.min(...noise.map(sound => power(sound, f)))) bad++;
  });
  assert.ok(disturbed * HOP > RATE, "the test itself must disturb something");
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

test("a loud cough beside two phones at once: they do not confirm each other, so it uses the third", () => {
  const lined = lineUp(room(song.map(v => v * 0.1)));
  for (const p of [0, 1]) disturb(lined.tracks[p], "cough", 5, 0.8, 2 * places[p].volume); // equally strong, for their tone
  assert.ok(choose(compare(lined)).subarray(5 * RATE / HOP, 5.4 * RATE / HOP).every(pick => pick === 2));
});

/** Phone 2 hears some pitches louder and others quieter than the rest, and that keeps changing, as in a real room with people moving. */
function covered(phones) {
  const talk = song.map((v, i) => i % (1.2 * RATE) < 0.9 * RATE ? v : v / 30), { tracks, ...lined } = lineUp(room(talk, undefined, phones));
  const wobble = new Float32Array(tracks[1].length).map((_, i) => 0.7 * Math.sin(i / RATE * 4)), at = [4 * RATE, 7 * RATE];
  const moving = tracks[1].map((v, i) => v + wobble[i] * (tracks[1][i - 40] ?? 0));
  const hidden = tracks[0].map((v, i) => i > at[0] && i < at[1] ? v / 10 : v);
  const picks = choose(compare({ ...lined, tracks: [hidden, moving, ...tracks.slice(2)] })).subarray(at[0] / HOP, at[1] / HOP);
  return picks.filter(pick => pick === 0).length / picks.length;
}
test("a covered phone, while the others do not agree exactly", () => assert.ok(covered([0, 1, 2]) < 0.1, `used ${covered([0, 1, 2])}`));
test("a covered phone, with only one other", () => assert.ok(covered([0, 1]) < 0.4, `used ${covered([0, 1])}`));

test("a good phone is not taken for a covered one when two others rustle in a pause", () => {
  const talk = song.map((v, i) => i > 5 * RATE && i < 7 * RATE ? v / 100 : v), levels = [0.3, 0.08];
  const picks = choose(compare(lineUp(room(talk, (sound, p) => p < 2 ? disturb(sound, "steady", 5.2, 1.6, levels[p], p + 5) : sound))));
  const during = picks.subarray(5.4 * RATE / HOP, 6.6 * RATE / HOP);
  assert.ok(during.every(pick => pick === 2), `used ${new Set(during)}`);
});

test("changes from one phone to another in the pauses", () => {
  const speech = song.map((v, i) => i % (1.2 * RATE) < 0.9 * RATE ? v : v / 100); // 0.3 s of near silence in every 1.2 s
  const add = (sound, p) => disturb(sound, "rustle", [1.5, 4, 7][p], 1.8, 0.9);
  const take = compare(lineUp(room(speech, add))), normal = take.calm.toSorted()[take.calm.length >> 1];
  const loudnessAtChanges = picks => {
    const changes = [...picks.keys()].filter(f => f && picks[f] !== picks[f - 1]);
    assert.ok(changes.length > 1);
    return changes.reduce((sum, f) => sum + take.calm[f] - normal, 0) / changes.length;
  };
  const anywhere = loudnessAtChanges(choose({ ...take, calm: take.calm.map(() => 0) })), ours = loudnessAtChanges(choose(take));
  assert.ok(ours < -6 && ours < anywhere - 3, `${ours} dB from normal, against ${anywhere} without the rule`);
});

test("the faint echo of a noise is turned down, but talking over it stays", () => {
  // One band. A noise beside phone 2 in frames 100 to 149 reaches phone 1 at -5 dB, 15 dB quieter, and fades by 1.5 dB per frame.
  // Phone 1 hears talking at 5 dB over it in frames 120 to 129.
  const fading = f => f < 100 ? -60 : f < 150 ? -5 : -5 - 1.5 * (f - 149);
  const own = Float32Array.from({ length: 300 }, (_, f) => Math.max(fading(f), f >= 120 && f < 130 ? 5 : -30));
  const ruined = own.map((level, f) => f >= 100 && f < 150 ? 10 : -30);
  const added = tone({ levels: [[own], [ruined]], gains: [[0], [0]] }, new Uint8Array(300))[0];
  assert.ok([105, 115, 140].every(f => added[f] < -12.9), "the echo alone is turned down by 13 dB");
  assert.ok(added[158] < -12, "also while it fades in the room");
  assert.ok(added[125] > -0.6, `talking loses only ${added[125]} dB`);
  assert.ok(Math.abs(added[50]) < 0.01 && Math.abs(added[250]) < 0.01, "nothing else changes");
});
