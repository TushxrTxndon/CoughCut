// Measures CoughCut on real dinner parties with nothing added: talking over each other, cutlery and music, heard by three devices.
// Run: node tests/test_dinners.mjs            It needs ffmpeg, downloads about 130 MB the first time and takes about 2 minutes.
// Then: python tests/test_words.py dinners    counts how many spoken words survive, with speech recognition.
// The dinners are the evaluation half of DiPCo (Amazon, CDLA-Permissive 1.0). Only its other half was used to choose settings.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lineUp } from "../align.js";
import { choose, compare, tone } from "../repair.js";
import { median, RATE, splice } from "../spectrum.js";
import { evened, leaveOutLoud } from "./test_others.mjs";

const SOURCE = "https://huggingface.co/datasets/huckiyang/DiPCo/resolve/main/";
const dinners = { // minutes, and three devices with a microphone of each that this copy of the dataset contains
  S01: [47, ["U01.CH1", "U02.CH1", "U03.CH1"]], S03: [46, ["U01.CH2", "U04.CH1", "U05.CH1"]], S06: [20, ["U01.CH7", "U04.CH1", "U05.CH1"]],
  S07: [26, ["U01.CH1", "U02.CH1", "U03.CH1"]], S08: [15, ["U01.CH1", "U02.CH1", "U03.CH1"]],
};
const starts = [0, 1.37, 0.61], LENGTH = 42, BYTES = 32000; // seconds cut off each recording, seconds used, bytes per second
const folder = join(tmpdir(), "dinner-clips");
mkdirSync(folder, { recursive: true });

async function download(path, name, range) {
  const file = join(folder, name);
  if (!existsSync(file)) {
    const response = await fetch(SOURCE + path, range && { headers: { Range: `bytes=${range}` } });
    if (!response.ok) throw new Error(`Could not download ${path}: ${response.status}`);
    writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  }
  return file;
}

async function load(dinner, device, at, k) {
  const file = await download(`audio/eval/${dinner}_${device}.wav`, `${dinner}.${at}.${device}.pcm`, `${44 + at * BYTES}-${43 + (at + 45) * BYTES}`);
  const sound = execFileSync("ffmpeg", ["-loglevel", "error", "-f", "s16le", "-ar", "16000", "-ac", "1", "-ss", starts[k], "-t", LENGTH, "-i", file,
    "-ar", RATE, "-f", "f32le", "-"], { maxBuffer: 1e9 });
  return { name: device, samples: new Float32Array(new Uint8Array(sound).buffer) };
}

/** What was said: [start, end, text] for every sentence, from a microphone on every guest. */
async function sentences(dinner) {
  const seconds = time => time.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
  const text = readFileSync(await download(`transcriptions/eval/${dinner}.json`, `${dinner}.sentences.txt`), "utf8");
  return JSON.parse(text).map(s => [seconds(s.start_time["close-talk"]), seconds(s.end_time["close-talk"]), s.words.replace(/\[.*?\]/g, " ")]);
}

const errors = [];
let pieces = 0, matched = 0, changes = 0;
for (const [dinner, [minutes, devices]] of Object.entries(dinners)) {
  const said = await sentences(dinner);
  for (const at of [1, 2, 3, 4, 5, 6].map(part => Math.round(minutes * 60 * part / 7))) {
    const clips = await Promise.all(devices.map((device, k) => load(dinner, device, at, k)));
    pieces++;
    let lined;
    try { lined = lineUp(clips); matched++; } catch { console.log(`${dinner} at ${at} s: not matched`); continue; }
    const { tracks, matches, base, start } = lined, take = compare(lined), picks = choose(take), even = evened(take, picks.length);
    matches.forEach((m, p) => { if (p !== base) errors.push(Math.abs(m.offset / RATE + starts[p] - starts[base]) * 1000); });
    changes += picks.filter((pick, f) => f && pick !== picks[f - 1]).length;
    const versions = { coughcut: splice(tracks, picks, tone(take, picks), take), paper: leaveOutLoud(even) };
    versions.average = even[0].map((_, t) => (even[0][t] + even[1][t] + even[2][t]) / 3);
    tracks.forEach((track, p) => { versions[`device${p}`] = track; });
    for (const [name, sound] of Object.entries(versions)) writeFileSync(join(folder, `${dinner}-${at}.${name}.f32`), new Uint8Array(sound.buffer));
    const zero = at + starts[base] + start / RATE, spoken = said.map(([a, b, text]) => [a - zero, b - zero, text]).filter(([a, b]) => a > 1.4 && b < 40.5);
    writeFileSync(join(folder, `${dinner}-${at}.json`), JSON.stringify({ spoken, hits: [0, 1, 2].map(p => [p, 0, LENGTH]) })); // the whole piece counts
  }
}
console.log(`Pieces of dinners matched:              ${matched} of ${pieces}`);
console.log(`Usual distance from the true position:  ${median(errors).toFixed(1)} ms, at most ${Math.max(...errors).toFixed(0)} ms (sound needs 3 ms per metre)`);
console.log(`Changes between devices:                ${(changes / pieces).toFixed(1)} in 40 seconds`);
