// Runs the simulated scenes of test_reliability.mjs with 11 other seeds: 1,056 scenes that no setting was chosen on.
// Run: node tests/test_many.mjs     It needs only Node.js and takes about 3 minutes.
import { execFile } from "node:child_process";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("test_reliability.mjs", import.meta.url));
const batches = Array.from({ length: 11 }, (_, i) => [`--seed=${i + 1}`, ...(i % 2 ? ["--challenge"] : [])]); // every second one is harder
const run = args => new Promise((done, failed) => execFile(process.execPath, [script, "--json", ...args], { maxBuffer: 1e9 },
  (error, text) => text ? done(JSON.parse(text)) : failed(error))); // a batch below its limits still counts here
const scenes = [], wrong = [], waiting = [...batches];
await Promise.all(Array.from({ length: Math.max(2, availableParallelism() >> 2) }, async () => {
  for (let args; (args = waiting.shift());) {
    const result = await run(args);
    scenes.push(...result.scenes.map(scene => ({ ...scene, replay: `node tests/test_reliability.mjs ${args.join(" ")} --case=${scene.index}` })));
    wrong.push(...result.negatives.map(negative => !negative.refused));
  }
}));

const at = (list, share) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, list.length * share | 0)];
const groups = Map.groupBy(scenes, scene => `${scene.phones} phones, ${scene.mode}`);
console.log(`${"".padEnd(24)}scenes  aligned  better than the best phone   gain in dB: middle   worst 5%   worst`);
for (const [name, list] of [...groups].sort(([a], [b]) => a < b ? -1 : 1).concat([["all", scenes]])) {
  const scored = list.filter(scene => scene.status === "scored"), gains = scored.map(scene => scene.gainDb);
  const numbers = [at(gains, 0.5), at(gains, 0.05), Math.min(...gains)].map(v => v.toFixed(1).padStart(10)).join(" ");
  console.log(`${name.padEnd(24)}${String(list.length).padStart(6)}${String(list.filter(s => s.within2ms).length).padStart(9)}${String(scored.filter(s => s.better).length).padStart(16)}${" ".repeat(20)}${numbers}`);
}
const clean = scenes.filter(scene => scene.status === "scored").map(scene => scene.undamagedOutputDb);
console.log(`\nParts of the scenes without a noise: what differs from the true sound is ${at(clean, 0.5).toFixed(0)} dB quieter than it (worst ${Math.min(...clean).toFixed(0)} dB)`);
console.log(`Unrelated or silent recordings refused: ${wrong.filter(v => !v).length} of ${wrong.length}`);
console.log("\nThe five worst scenes:");
for (const scene of scenes.filter(s => s.status === "scored").sort((a, b) => a.gainDb - b.gainDb).slice(0, 5))
  console.log(`  ${scene.gainDb.toFixed(1)} dB   ${scene.phones} phones, ${scene.mode}   ${scene.replay}`);
