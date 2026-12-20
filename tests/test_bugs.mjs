// Breaks CoughCut on purpose, one rule at a time, and checks that a test notices. A test that never fails proves nothing.
// Run: node tests/test_bugs.mjs     It copies the project to a temporary folder first, so your files stay as they are.
import { spawn } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const bugs = [ // [what is broken, file, right, wrong]
  ["Nothing at all (the control)", "align.js", "SURE = 1.55", "SURE = 1.55"],
  ["Accepts recordings of something else", "align.js", "SURE = 1.55", "SURE = 0.5"],
  ["Accepts a match whose pieces disagree", "align.js", " || spread > SPREAD", ""],
  ["Looks at long pieces only, where one noise can decide", "align.js", "Math.log2(room / 6) | 0", "17"],
  ["Skips the fine matching", "align.js", "rough + best * THIN", "rough"],
  ["Ignores that clocks drift", "align.js", "room > 120 * RATE", "room > 1e9 * RATE"],
  ["Trusts the quietest phone, even one that is covered", "repair.js", " && own < next - APART", " && false"],
  ["Lets two coughs confirm each other", "repair.js", " && level < limit", ""],
  ["Takes a muted pause for a phone that stopped", "repair.js", " && total.some(other => other[f] > faint)", ""],
  ["Counts the silence in pauses as the usual loudness", "repair.js", "total[base].filter(level => level > SILENT + 1)), faint = Math.max(middle - 15, SILENT + 1)", "total[base]), faint = middle - 15"],
  ["Hears nothing in quiet recordings", "spectrum.js", "SILENT = -80", "SILENT = -50"],
  ["Does not notice a phone that stopped", "repair.js", "stop ? MISSING", "stop ? 0"],
  ["Takes a good phone for covered when both others are noisy", "repair.js", "second < next + APART", "true"],
  ["Takes a quiet moment for a covered phone when there are two", "repair.js", "own < Math.min(middle, next - APART) - APART", "true"],
  ["Forgets that a room keeps an echo alive", "repair.js", "echo[i] - FADE", "SILENT"],
  ["Does not even out the tone", "repair.js", "median(usable.map(f => levels[base][band][f] - row[f]))", "0"],
  ["Changes phones for free", "repair.js", "CHANGE = 20", "CHANGE = 0"],
  ["Changes phones in the middle of a word", "repair.js", "Math.max(0.5, 10 ** ((calm[f] - usual) / 40))", "1"],
  ["Chooses each moment on its own, not the whole route", "repair.js", "i = cameFrom[f--][i]", "f--, i = lowest()"],
  ["Leaves the echo of a noise in", "repair.js", "gains[i] < -12", "gains[i] < -1e9"],
  ["Turns the talking down together with the echo", "repair.js", "toPower(Math.max(...echo) - rows[pick][f])", "1"],
  ["Blends in a phone that has a noise", "spectrum.js", "extra?.[i][f] < NOISY", "extra"],
  ["Never blends the phones", "spectrum.js", "extra?.[i][f] < NOISY", "false"],
  ["Joins pieces without overlapping them", "spectrum.js", "v * WINDOW[i] / SIZE", "v / SIZE"],
];

const root = join(dirname(fileURLToPath(import.meta.url)), ".."), temporary = mkdtempSync(join(tmpdir(), "coughcut-bugs-"));
const isCode = path => !/[\\/](\.git|docs|demo)$/.test(path);

/** The names of the tests that fail with this bug. */
function failing([, file, right, wrong], number) {
  const folder = join(temporary, String(number));
  cpSync(root, folder, { recursive: true, filter: isCode });
  const code = readFileSync(join(folder, file), "utf8");
  if (code.split(right).length !== 2) throw new Error(`"${right}" should be in ${file} exactly once`);
  writeFileSync(join(folder, file), code.replace(right, () => wrong));
  return new Promise(resolve => {
    const run = spawn(process.execPath, ["--test", "--test-reporter=tap"], { cwd: folder });
    let text = "";
    run.stdout.on("data", part => { text += part; });
    run.on("close", () => resolve([...text.matchAll(/^ *not ok \d+ - (.*)$/gm)].map(m => m[1]).filter(name => !name.includes(".test."))));
  });
}

const results = [], waiting = [...bugs.entries()];
const worker = async () => { for (let job; (job = waiting.shift());) results[job[0]] = await failing(job[1], job[0]); };
await Promise.all(Array.from({ length: Math.max(2, availableParallelism() >> 2) }, worker));
rmSync(temporary, { recursive: true });
bugs.forEach(([name], i) => console.log(`${name.padEnd(54)}${results[i].length ? `caught by "${results[i][0]}"` : "nothing fails"}`));
const missed = bugs.slice(1).filter((_, i) => !results[i + 1].length).length;
console.log(`\n${bugs.length - 1 - missed} of ${bugs.length - 1} bugs caught`);
process.exitCode = missed || results[0].length ? 1 : 0;
