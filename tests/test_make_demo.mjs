// Writes the example recordings in demo/. Needs ffmpeg. Run: node tests/test_make_demo.mjs
import { execFileSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { toWav } from "../wav.js";
import { disturb, echo, record, tune } from "./test_room.mjs";

const song = tune(22), phones = [
  [{ volume: 0.5, seed: 21 }, ["cough", 3, 0.8], ["ring", 12, 2]],
  [{ volume: 0.3, dull: 0.4, start: 0.4, ppm: 40, seed: 22 }, ["rustle", 6, 1.6], ["cough", 16.5, 0.8]],
  [{ volume: 0.4, dull: 0.2, start: 0.9, ppm: -30, seed: 23 }, ["ring", 9, 1.6], ["rustle", 18.5, 1.5]],
];
for (const [p, [place, ...troubles]] of phones.entries()) {
  const heard = echo(song, 40 + p);
  troubles.forEach(([kind, at, length], k) => disturb(heard, kind, at, length, 0.9, k + 5));
  writeFileSync("demo/t.wav", await toWav(record(heard, place)).bytes());
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", "demo/t.wav", "-b:a", "96k", `demo/phone-${"ABC"[p]}.m4a`]);
  rmSync("demo/t.wav");
}
