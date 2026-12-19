// Measures the repair on real recordings of three concerts, each made by several people in the audience.
// Run: node tests/test_benchmark.mjs      It needs ffmpeg and downloads about 15 MB the first time.
// The clips belong to the authors of "Audio Enhancement from Multiple Crowdsourced Recordings", who publish them with
// the paper. They are not part of this repository.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lineUp } from "../align.js";
import { choose, compare, tone } from "../repair.js";
import { RATE, splice } from "../spectrum.js";
import { dice } from "./test_room.mjs";

const SOURCE = "https://raw.githubusercontent.com/shiranaziz/crowdsourced_audio_enhancement/HEAD/data/";
const concerts = { // two other clips in each folder are copies of one of these, so they are left out
  example1: ["5MlPzqWPSg", "KptvIBhsVzw", "TarlWTr9aBg"],
  example3: ["7E2eJyhZ9kU", "GdUXNEJW9uQ", "gz0MaJ6vWhw"],
  example5: ["05kuHURmmxA", "IE6AsDfx6Os", "PBK0KhePfLQ"],
};
const folder = join(tmpdir(), "concert-clips");
mkdirSync(folder, { recursive: true });

async function load(concert, name) {
  const file = join(folder, `${name}.mp4`);
  if (!existsSync(file)) {
    const response = await fetch(`${SOURCE}${concert}/${name}.mp4`);
    if (!response.ok) throw new Error(`Could not download ${name}: ${response.status}`);
    writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  }
  const raw = execFileSync("ffmpeg", ["-loglevel", "error", "-i", file, "-ac", "1", "-ar", RATE, "-f", "f32le", "-"], { maxBuffer: 1e9 });
  return { name, samples: new Float32Array(new Uint8Array(raw).buffer) };
}

/** Every 0.95 s, 0.6 s of noise twice as strong as the music hits one phone in turn. The others get `leak` of it. */
function noiseFor(tracks, leak) {
  const rnd = dice(7), noise = tracks.map(track => new Float32Array(track.length)), hits = [], length = Math.round(0.6 * RATE);
  for (let k = 0, at = 0.5; at < tracks[0].length / RATE - 1; k++, at += 0.95) {
    const from = Math.round(at * RATE), burst = Float64Array.from({ length }, (_, i) => rnd() * Math.exp(-(i % (k % 2 ? 4000 : length)) / 6000));
    const strength = Math.sqrt(burst.reduce((sum, v) => sum + v * v, 0));
    tracks.forEach((track, p) => {
      const music = Math.sqrt(track.subarray(from, from + length).reduce((sum, v) => sum + v * v, 0));
      burst.forEach((v, i) => { noise[p][from + i] = v * 2 * music / strength * (p === k % tracks.length ? 1 : leak); });
    });
    hits.push([from, from + length]);
  }
  return { noise, hits };
}
/** Music over noise in decibels, while something is being disturbed. */
const ratio = (music, noise, hits) => {
  const power = sound => hits.reduce((sum, [a, b]) => sound.subarray(a, b).reduce((s, v) => s + v * v, sum), 0);
  return 10 * Math.log10(power(music) / power(noise));
};

console.log("Music over noise in dB. Higher is cleaner.\n");
console.log("concert   phones  noise elsewhere  best phone  average of all  this program  gain over best phone");
for (const [concert, names] of Object.entries(concerts)) {
  const clips = await Promise.all(names.map(name => load(concert, name)));
  for (const count of [3, 2]) {
    const lined = lineUp(clips.slice(0, count));
    for (const decibels of count === 3 ? [-60, -14, -6] : [-60]) {
      const { noise, hits } = noiseFor(lined.tracks, 10 ** (decibels / 20));
      const take = compare({ ...lined, tracks: lined.tracks.map((track, p) => track.map((v, i) => v + noise[p][i])) });
      const picks = choose(take), tones = tone(take, picks), join = sounds => splice(sounds, picks, tones);
      const average = sounds => sounds[0].map((_, i) => sounds.reduce((sum, s, p) => sum + s[i] * 10 ** (take.gains[p][12] / 20), 0));
      const best = Math.max(...lined.tracks.map((track, p) => ratio(track, noise[p], hits)));
      const ours = ratio(join(lined.tracks), join(noise), hits), mean = ratio(average(lined.tracks), average(noise), hits);
      const cells = [best, mean, ours, ours - best].map(v => v.toFixed(1).padStart(12));
      console.log(concert.padEnd(10), count, (decibels === -60 ? "none" : `${decibels} dB`).padStart(15), ...cells);
    }
  }
}
