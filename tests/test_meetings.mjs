// Measures CoughCut on 43 real meetings, each recorded by three separate devices on the table.
// Run: node tests/test_meetings.mjs     It needs ffmpeg, downloads about 200 MB the first time and takes about 4 minutes.
//      node tests/test_meetings.mjs other    uses six other kinds of noise, such as a crying baby and a barking dog.
// Then: python tests/test_words.py      counts how many spoken words survive, with speech recognition.
// The meetings are from NOTSOFAR-1 (Microsoft, CC BY 4.0), the noises from ESC-50 (CC BY-NC). Neither is in this repository.
import { execFile, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { lineUp } from "../align.js";
import { choose, compare, tone } from "../repair.js";
import { fft, HOP, loudness as levels, mean, median, RATE, splice } from "../spectrum.js";
import { evened, leaveOutLoud } from "./test_others.mjs";
import { dice } from "./test_room.mjs";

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
const other = process.argv.includes("other"), kinds = other ? ["crying_baby", "dog", "laughing", "glass_breaking", "car_horn", "siren"]
  : ["coughing", "sneezing", "door_wood_knock", "clapping", "clock_alarm", "keyboard_typing"];
/** The loudest 1.1 seconds of six noises of each kind, at equal loudness. */
async function loadNoises() {
  const rows = readFileSync(await download(`${NOISES}meta/esc50.csv`, "esc50.csv"), "utf8").split("\n").map(row => row.split(","));
  const names = kinds.flatMap(kind => rows.filter(row => row[3] === kind).slice(0, 6).map(row => row[0]));
  return Promise.all(names.map(async name => {
    const sound = read("-i", await download(`${NOISES}audio/${name}`, name));
    const parts = Array.from({ length: 38 }, (_, i) => sound.slice(i * 4410, i * 4410 + LENGTH));
    const best = parts.reduce((a, b) => loudness(b) > loudness(a) ? b : a), level = loudness(best);
    return best.map((v, i) => v / level * Math.min(1, i / 900, (LENGTH - i) / 900));
  }));
}

/** The noise as a phone hears it in a room: directly, and then as an echo that takes half a second to fade by 60 dB. */
function inRoom(noise, far, random) {
  const size = 2 ** 17, hall = new Float64Array(size), late = far ? Math.round((1 + 4 * (random() + 1)) * RATE / 1000) : 10; // 1 to 9 ms
  const tail = Float64Array.from({ length: 0.4 * RATE }, (_, i) => (random() + random() + random()) * 10 ** (-6 * i / RATE));
  const strength = (far ? 1 : 0.18) / Math.sqrt(tail.reduce((sum, v) => sum + v * v, 0)); // far away, as strong as the direct sound
  tail.forEach((v, i) => { hall[late + 130 + i] = v * strength; });
  hall[late] = 1;
  const [ar, ai] = fft(hall), [br, bi] = fft(Float64Array.from({ length: size }, (_, i) => noise[i] ?? 0));
  const heard = fft(ar.map((v, i) => v * br[i] - ai[i] * bi[i]), ar.map((v, i) => v * bi[i] + ai[i] * br[i]), true)[0].subarray(0, LENGTH + 0.4 * RATE);
  const level = loudness(heard.subarray(0, LENGTH));
  return heard.map(v => v / level);
}

const FROM = Math.max(...starts), TO = 38; // seconds that every device recorded, counted from two minutes into the meeting
/** Every 2.4 s a real noise lands beside one device, 11 dB louder than the talking. The others hear it 15 dB quieter, through the room. */
function makeNoise(clips, noises, meeting) {
  const random = dice(meeting + 1), hits = [], added = clips.map(clip => new Float32Array(clip.samples.length));
  const talking = clips.map(({ samples }, p) => Array.from({ length: 70 }, (_, i) => (FROM - starts[p] + i / 2) * RATE)
    .map(at => loudness(samples.subarray(at, at + RATE / 2))).sort((a, b) => a - b)[49]);
  for (let at = FROM + 1, k = 0; at < TO - 1.1; at += 2.4, k++) {
    const pick = (meeting * 5 + k * 7) % noises.length, noise = noises[pick];
    added.forEach((track, p) => inRoom(noise, p !== k % 3, random).forEach((v, i) => {
      track[Math.round((at - starts[p]) * RATE) + i] += v * talking[p] * 3.5 * (p === k % 3 ? 1 : 0.18);
    }));
    hits.push([k % 3, at, at + 1.1, kinds[pick / 6 | 0]]);
  }
  return { added, hits };
}

/** Cover one device after the other for 1.5 s, 20 dB quieter. Returns the share of that time still taken from it. */
function covered(tracks, base) {
  const hidden = tracks.map(track => track.slice()), shares = [];
  for (let at = 4, k = 0; at < 34; at += 5, k++) hidden[k % tracks.length].subarray(at * RATE, (at + 1.5) * RATE).forEach((v, i, part) => { part[i] = v / 10; });
  const picks = choose(compare({ tracks: hidden, base }));
  for (let at = 4, k = 0; at < 34; at += 5, k++) shares.push(...Array.from(picks.subarray(at * RATE / HOP, (at + 1.5) * RATE / HOP), pick => pick === k % tracks.length));
  return mean(shares);
}

const power = (sound, a, b) => levels(sound.subarray(a * RATE, b * RATE)).reduce((sum, row) => sum + mean(row.map(level => 10 ** (level / 10))), 0);
const PARTS = 4, part = process.argv.slice(2).find(word => word !== "other"); // four processes share the meetings. Each one prints its numbers for the first one to add up
const noises = await loadNoises();
let errors = [], kept = [], byKind = [], above = { before: [], after: [], final: [] }, hidden = { 2: [], 3: [] }, matched = 0, refused = 0, pairs = 0;
if (part === undefined) {
  const results = await Promise.all(Array.from({ length: PARTS }, (_, k) => new Promise((done, failed) =>
    execFile(process.execPath, [fileURLToPath(import.meta.url), k, ...(other ? ["other"] : [])], { maxBuffer: 1e9 }, (error, text) => error ? failed(error) : done(JSON.parse(text))))));
  const all = key => results.flatMap(key), sum = key => results.reduce((total, r) => total + r[key], 0);
  [matched, refused, pairs] = ["matched", "refused", "pairs"].map(sum);
  [errors, kept, byKind] = [all(r => r.errors), all(r => r.kept), all(r => r.byKind)];
  above = { before: all(r => r.above.before), after: all(r => r.above.after), final: all(r => r.above.final) };
  hidden = { 2: all(r => r.hidden[2]), 3: all(r => r.hidden[3]) };
  for (const meeting of all(r => r.missed)) console.log(`${meeting}: not matched`);
}
const missed = [];
for (const [i, meeting] of meetings.entries()) {
  if (part === undefined || i % PARTS !== Number(part)) continue;
  const clips = await Promise.all(devices.map((_, device) => load(meeting, device)));
  const others = [[clips[0], await load(meetings[(i + 1) % meetings.length], 1)], [clips[2], await load(meetings[(i + 1) % meetings.length], 1)],
    [clips[0], await load(meetings[(i + 7) % meetings.length], 0)]];
  for (const pair of others) { pairs++; try { lineUp(pair); } catch { refused++; } }
  const { added, hits } = makeNoise(clips, noises, i);
  let lined;
  try { lined = lineUp(clips.map(({ name, samples }, p) => ({ name, samples: samples.map((v, t) => v + added[p][t]) }))); matched++; } catch { missed.push(meeting); continue; }
  const { tracks, matches, base, start } = lined, zero = starts[base] + start / RATE, take = compare(lined), picks = choose(take), tones = tone(take, picks);
  matches.forEach((m, p) => { if (p !== base) errors.push(Math.abs(m.offset / RATE + starts[p] - starts[base]) * 1000); });
  const place = sounds => sounds.map((sound, p) => tracks[p].map((_, t) => sound[t + start + matches[p].offset] ?? 0)); // whole samples, as no clock drifts in 40 s
  const talk = place(clips.map(clip => clip.samples)), noise = place(added), talkLeft = splice(talk, picks, tones), noiseLeft = splice(noise, picks, tones);
  const final = splice(tracks, picks, tones, take), quiet = splice(talk, picks, tones, take), change = final.map((v, t) => v - quiet[t]); // what the noise changed
  for (const [p, a, b, kind] of hits.map(([p, a, b, kind]) => [p, a - zero, b - zero, kind])) {
    kept.push(mean(Array.from(picks.subarray(a * RATE / HOP, b * RATE / HOP), pick => pick === p)));
    above.before.push(10 * Math.log10(power(talk[p], a, b) / power(noise[p], a, b)));
    above.after.push(10 * Math.log10(power(talkLeft, a, b) / power(noiseLeft, a, b)));
    above.final.push(10 * Math.log10(power(quiet, a, b) / power(change, a, b)));
    byKind.push([kind, kept.at(-1), above.before.at(-1), above.final.at(-1)]);
  }
  hidden[3].push(covered(talk, base));
  hidden[2].push(covered(talk.slice(0, 2), 0));
  if (other) continue; // the files are for test_words.py, which counts the words with the first six kinds
  const even = evened(take, picks.length), average = even[0].map((_, t) => (even[0][t] + even[1][t] + even[2][t]) / 3);
  const calm = compare({ ...lined, tracks: talk }), calmPicks = choose(calm); // does it harm recordings that nothing disturbed?
  const versions = { coughcut: final, average, paper: leaveOutLoud(even), clean: splice(talk, calmPicks, tone(calm, calmPicks), calm) };
  tracks.forEach((track, p) => { versions[`before${p}`] = talk[p]; versions[`device${p}`] = track; });
  for (const [name, sound] of Object.entries(versions)) writeFileSync(join(folder, `${meeting}.${name}.f32`), new Uint8Array(sound.buffer));
  writeFileSync(join(folder, `${meeting}.json`), JSON.stringify({ zero: 120 + zero, from: FROM - zero, to: TO - zero, hits: hits.map(([p, a, b]) => [p, a - zero, b - zero]) }));
}
if (part !== undefined) {
  writeFileSync(1, JSON.stringify({ byKind, errors, kept, above, hidden, matched, refused, pairs, missed })); // console.log could be cut off by the exit
  process.exit();
}
const percent = list => `${(100 * mean(list)).toFixed(1)}%`;
console.log(`Meetings matched, with the noise in them:   ${matched} of ${meetings.length}`);
console.log(`Usual distance from the true position:      ${median(errors).toFixed(1)} ms, at most ${Math.max(...errors).toFixed(0)} ms`);
console.log(`Pairs from different meetings refused:      ${refused} of ${pairs}`);
console.log(`Time spent on the device beside a noise:    ${percent(kept)} of ${kept.length} noises`);
console.log(`Talking over noise, on that device:         ${mean(above.before).toFixed(1)} dB`);
console.log(`Talking over noise, before blending:        ${mean(above.after).toFixed(1)} dB`);
console.log(`Talking over noise, in the saved sound:     ${mean(above.final).toFixed(1)} dB`);
console.log(`Time spent on a covered device, of three:   ${percent(hidden[3])}`);
console.log(`Time spent on a covered device, of two:     ${percent(hidden[2])}`);
console.log("\nKind of noise      how many   time beside it   talking over it: there   in the saved sound");
for (const kind of kinds) {
  const list = byKind.filter(row => row[0] === kind), [, beside, before, after] = [0, 1, 2, 3].map(i => mean(list.map(row => row[i])));
  console.log(`${kind.padEnd(19)}${String(list.length).padStart(8)}${`${(100 * beside).toFixed(1)}%`.padStart(17)}${`${before.toFixed(1)} dB`.padStart(25)}${`${after.toFixed(1)} dB`.padStart(21)}`);
}
