// Measures CoughCut on 43 real meetings, each recorded by three separate devices on the table.
// Run: node tests/test_meetings.mjs     It needs ffmpeg, downloads about 200 MB the first time and takes about 5 minutes.
// Then: python tests/test_words.py      counts how many spoken words survive, with speech recognition.
// The meetings are from NOTSOFAR-1 (Microsoft, CC BY 4.0), the noises from ESC-50 (CC BY-NC). Neither is in this repository.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lineUp, median } from "../align.js";
import { choose, compare, tone } from "../repair.js";
import { cut, fft, HOP, RATE, splice } from "../spectrum.js";

const SOURCE = "https://huggingface.co/datasets/microsoft/NOTSOFAR/resolve/main/benchmark-datasets/eval_set/240825.1_eval_full_with_GT/MTG/";
const NOISES = "https://raw.githubusercontent.com/karolpiczak/ESC-50/master/";
const devices = ["sc_plaza_0", "sc_rockfall_0", "sc_meetup_0"], starts = [0, 1.37, 0.61]; // seconds cut off each recording
const meetings = `32000 32005 32008 32021 32024 32027 32040 32045 32048 32051 32054 32061 32064 32067 32070 32073 32080 32084 32087 32090 32093 32100
  32103 32106 32109 32178 32181 32184 32188 32191 32252 32256 32261 32265 32311 32314 32317 32321 32325 32333 32336 32339 32344`.split(/\s+/).map(id => `MTG_${id}`); // every third one of the evaluation set
const folder = join(tmpdir(), "meeting-clips");
mkdirSync(folder, { recursive: true });

async function download(url, name, range) {
  const file = join(folder, name);
  if (!existsSync(file)) {
    const response = await fetch(url, range && { headers: { Range: `bytes=${range}` } });
    if (!response.ok) throw new Error(`Could not download ${url}: ${response.status}`);
    writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  }
  return file;
}
const read = (...input) => new Float32Array(new Uint8Array(execFileSync("ffmpeg",
  ["-loglevel", "error", ...input, "-ac", "1", "-ar", RATE, "-f", "f32le", "-"], { maxBuffer: 1e9 })).buffer);

/** 40 seconds of one device, from two minutes into the meeting. Every device starts at a different, known moment. */
async function load(meeting, device) {
  const bytes = 32000, range = `${44 + 120 * bytes}-${43 + 165 * bytes}`; // 16 kHz, 16 bit
  const file = await download(`${SOURCE}${meeting}/${devices[device]}/ch0.wav`, `${meeting}.${devices[device]}.pcm`, range);
  return { name: devices[device], samples: read("-f", "s16le", "-ar", "16000", "-ac", "1", "-ss", starts[device], "-t", "40", "-i", file) };
}

const loudness = samples => Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length), LENGTH = Math.round(1.1 * RATE);
/** The loudest 1.1 seconds of six coughs, sneezes, knocks, claps, alarms and bursts of typing each, at equal loudness. */
async function loadNoises() {
  const rows = readFileSync(await download(`${NOISES}meta/esc50.csv`, "esc50.csv"), "utf8").split("\n").map(row => row.split(","));
  const kinds = ["coughing", "sneezing", "door_wood_knock", "clapping", "clock_alarm", "keyboard_typing"];
  const names = kinds.flatMap(kind => rows.filter(row => row[3] === kind).slice(0, 6).map(row => row[0]));
  return Promise.all(names.map(async name => {
    const sound = read("-i", await download(`${NOISES}audio/${name}`, name));
    const parts = Array.from({ length: 38 }, (_, i) => sound.slice(i * 4410, i * 4410 + LENGTH));
    const best = parts.reduce((a, b) => loudness(b) > loudness(a) ? b : a), level = loudness(best);
    return best.map((v, i) => v / level * Math.min(1, i / 900, (LENGTH - i) / 900));
  }));
}

/** Every 2.4 s a real noise lands beside one device, 11 dB louder than the talking. The others hear it 15 dB quieter. */
function disturb(tracks, noises, from, meeting) {
  const talking = tracks.map(track => {
    const halves = Array.from({ length: 70 }, (_, i) => loudness(track.subarray(from + i * RATE / 2, from + (i + 1) * RATE / 2)));
    return Float64Array.from(halves).sort()[49];
  });
  const noisy = tracks.map(track => track.slice()), hits = [], to = Math.min(...tracks.map(track => track.length)) - 2 * RATE;
  for (let at = from + RATE, k = 0; at < to - LENGTH; at += Math.round(2.4 * RATE), k++) {
    const noise = noises[(meeting * 5 + k * 7) % noises.length];
    noisy.forEach((track, p) => noise.forEach((v, i) => { track[at + i] += v * talking[p] * 3.5 * (p === k % 3 ? 1 : 0.18); }));
    hits.push([k % 3, at / RATE, (at + LENGTH) / RATE]);
  }
  return { noisy, hits, to };
}

/** Every recording in full, with its tone evened out in the same way as in CoughCut. */
const evened = ({ tracks, gains }, frames) => tracks.map((_, p) =>
  splice(tracks, new Uint8Array(frames).fill(p), gains[p].map(gain => new Float32Array(frames).fill(gain))));

/**
 * The idea of Aziz, Adi and Peleg (2024), rebuilt for comparison, not their own program: in each moment and at each pitch,
 * leave out every recording that is louder than the middle one, and average the rest.
 */
function leaveOutLoud(sounds) {
  const size = 2048, out = new Float32Array(sounds[0].length);
  const fade = Float64Array.from({ length: size }, (_, i) => Math.sin(Math.PI * (i + 0.5) / size) / size);
  for (let at = 0; at < out.length; at += HOP) {
    const parts = sounds.map(sound => fft(cut(sound, at, size, size))), re = new Float64Array(size), im = new Float64Array(size);
    for (let i = 0; i < size; i++) {
      const loud = parts.map(([r, m]) => Math.hypot(r[i], m[i])), middle = [...loud].sort((a, b) => a - b)[sounds.length >> 1];
      const used = parts.filter((_, p) => loud[p] <= middle);
      for (const [r, m] of used) { re[i] += r[i] / used.length; im[i] += m[i] / used.length; }
    }
    fft(re, im, true)[0].forEach((v, i) => { out[at + i] += v * fade[i]; });
  }
  return out;
}

const noises = await loadNoises(), errors = [], kept = [];
let matched = 0, refused = 0, pairs = 0;
for (const [i, meeting] of meetings.entries()) {
  const clips = await Promise.all(devices.map((_, device) => load(meeting, device)));
  const others = [[clips[0], await load(meetings[(i + 1) % meetings.length], 1)], [clips[2], await load(meetings[(i + 1) % meetings.length], 1)],
    [clips[0], await load(meetings[(i + 7) % meetings.length], 0)]];
  for (const pair of others) { pairs++; try { lineUp(pair); } catch { refused++; } }
  let lined;
  try { lined = lineUp(clips); matched++; } catch { console.log(`${meeting}: not matched`); continue; }
  const { tracks, matches, base, start } = lined;
  matches.forEach((m, p) => { if (p !== base) errors.push(Math.abs(m.offset / RATE + starts[p] - starts[base]) * 1000); });
  const from = Math.ceil(Math.max(...matches.map(m => -m.offset)) - start);
  const { noisy, hits, to } = disturb(tracks, noises, from, i), take = compare({ ...lined, tracks: noisy }), picks = choose(take);
  hits.forEach(([p, a, b]) => {
    const during = picks.subarray(a * RATE / 1024, b * RATE / 1024);
    kept.push(during.filter(pick => pick === p).length / during.length);
  });
  const even = evened(take, picks.length), average = even[0].map((_, t) => (even[0][t] + even[1][t] + even[2][t]) / 3);
  const versions = { coughcut: splice(noisy, picks, tone(take, picks)), average, paper: leaveOutLoud(even) };
  tracks.forEach((track, p) => { versions[`before${p}`] = track; versions[`device${p}`] = noisy[p]; });
  for (const [name, sound] of Object.entries(versions)) writeFileSync(join(folder, `${meeting}.${name}.f32`), new Uint8Array(sound.buffer));
  writeFileSync(join(folder, `${meeting}.json`), JSON.stringify({ zero: 120 + starts[base] + start / RATE, from: from / RATE, to: to / RATE, hits }));
}
console.log(`Meetings matched:                       ${matched} of ${meetings.length}`);
console.log(`Usual distance from the true position:  ${median(errors).toFixed(1)} ms, at most ${Math.max(...errors).toFixed(0)} ms`);
console.log(`Pairs from different meetings refused:  ${refused} of ${pairs}`);
console.log(`Noise beside a device kept in the take: ${(100 * kept.reduce((a, b) => a + b, 0) / kept.length).toFixed(1)}% of ${kept.length} noises`);
