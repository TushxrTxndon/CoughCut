// Sums up the blind listening test (test_listening.html).
// Run: node tests/test_listening.mjs answers.txt     One listener per line. Without a file it checks itself.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const VERSIONS = { p: "The phone beside the noise", m: "Leaving out the loud ones", c: "CoughCut", "=": "No difference" };
const mean = list => list.reduce((sum, v) => sum + v, 0) / list.length;

/** Each listener's share of choices for one version, and where the average lies if other listeners like them had been asked. */
function share(listeners, question, version) {
  const each = listeners.map(answers => mean(answers.map(answer => answer[question] === version ? 1 : 0)));
  let seed = 1;
  const random = () => (seed = seed * 48271 % 2147483647) / 2147483647;
  const again = Array.from({ length: 5000 }, () => mean(each.map(() => each[random() * each.length | 0]))).sort((a, b) => a - b);
  return [mean(each), again[125], again[4874]].map(v => Math.round(100 * v));
}

export function sum(text) {
  const lines = text.split(/\r?\n/).filter(line => /\bword-[pc]=/.test(line));
  const listeners = lines.map(line => [...line.matchAll(/(?:^|\s)\d+=([pmc=])([pmc=])(?=\s|$)/g)].map(match => match.slice(1)));
  listeners.forEach((answers, i) => assert.equal(answers.length, 12, `listener ${i + 1} did not answer all 12`));
  const words = { p: [], c: [] };
  for (const line of lines) { const [, version, word] = line.match(/\bword-([pc])=(\S+)/); words[version].push(word); }
  return { listeners: lines.length, words, shares: [0, 1].map(question => Object.keys(VERSIONS).map(version => share(listeners, question, version))) };
}

if (process.argv[2]) {
  const { listeners, words, shares } = sum(readFileSync(process.argv[2], "utf8"));
  console.log(`${listeners} listeners. The share of choices, and its 95% range over listeners:`);
  ["Follow the talking best", "Most pleasant"].forEach((question, q) => {
    console.log(`\n${question}`);
    Object.values(VERSIONS).forEach((name, v) => console.log(`  ${name.padEnd(28)}${shares[q][v][0]}% (${shares[q][v][1]} to ${shares[q][v][2]})`));
  });
  console.log(`\nThe missing word, which was "never"`);
  for (const version of "pc") console.log(`  ${VERSIONS[version].padEnd(28)}${words[version].filter(word => word === "never").length} of ${words[version].length}: ${words[version].join(", ")}`);
} else {
  const line = (word, answer) => `${word} ${Array.from({ length: 12 }, (_, i) => `${i + 1}=${answer}`).join(" ")}`;
  const result = sum(`${line("word-p=now", "cp")}\n${line("word-c=never", "c=")}\r\n\n`);
  assert.deepEqual(result.words, { p: ["now"], c: ["never"] });
  assert.deepEqual(result.shares[0], [[0, 0, 0], [0, 0, 0], [100, 100, 100], [0, 0, 0]]);
  assert.equal(result.shares[1][0][0], 50);
  assert.throws(() => sum("word-p=now 1=cc"), /did not answer all 12/);
  console.log("ok: the sums are right");
}
