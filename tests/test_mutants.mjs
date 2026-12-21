// Mutation testing: makes every small change a typo could make in the engine, one at a time, and counts how many the tests notice.
// test_bugs.mjs plants 23 bugs by hand; this one writes them by rule, so nobody chooses which ones are easy to catch.
// Run: node tests/test_mutants.mjs           all mutants, about 20 minutes on 16 cores. It works on copies; your files stay as they are.
//      node tests/test_mutants.mjs --count   only counts them      node tests/test_mutants.mjs --list   also lists every survivor
import { spawn } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// The page files (app.js, worker.js, index.html) are checked by browser_test.py, which is too slow to run hundreds of times.
const FILES = ["align.js", "repair.js", "spectrum.js", "wav.js"];
// The quickest first: the first file that fails ends the run.
const TESTS = ["sound", "rules", "align", "repair", "faults"].map(name => `tests/${name}.test.mjs`);
const TIMEOUT = 120000; // a change that makes a loop endless counts as caught, as a user would notice that too

/** Rules: [name, pattern, replacement]. A pattern sees only code: comments and strings are blanked first. */
const RULES = [
  ["< to <=", /(?<![<=])<(?![<=])/g, "<="], ["<= to <", /<=/g, "<"],
  ["> to >=", /(?<![=>])>(?![>=])/g, ">="], [">= to >", /(?<![=>])>=/g, ">"],
  ["=== to !==", /===/g, "!=="], ["!== to ===", /!==/g, "==="],
  ["&& to ||", /&&/g, "||"], ["|| to &&", /\|\|/g, "&&"], ["?? to ||", /\?\?(?!=)/g, "||"],
  ["+ to -", /(?<=[\w)\]] *)\+(?![+=])/g, "-"], ["- to +", /(?<=[\w)\]] *)-(?![-=>])/g, "+"],
  ["* to /", /(?<![*/])\*(?![*=/])/g, "/"], ["/ to *", /(?<=[\w)\]] *)\/(?![/*=])/g, "*"], ["** to *", /\*\*/g, "*"],
  ["+= to -=", /\+=/g, "-="], ["-= to +=", /-=/g, "+="], ["*= to /=", /\*=/g, "/="],
  ["max to min", /Math\.max/g, "Math.min"], ["min to max", /Math\.min/g, "Math.max"],
  ["floor to ceil", /Math\.floor/g, "Math.ceil"], ["ceil to floor", /Math\.ceil/g, "Math.floor"], ["round to floor", /Math\.round/g, "Math.floor"],
  ["true to false", /\btrue\b/g, "false"], ["false to true", /\bfalse\b/g, "true"], ["drop !", /!(?!=)/g, ""],
  ["number + 1", /(?<![\w.])\d+(?:\.\d+)?(?:e-?\d+)?(?![\w.])/g, n => String(Number(n) + 1)],
];

/** The code with comments and the insides of strings blanked, so that no rule changes them. Lengths stay the same. */
function blank(code) {
  let out = "", i = 0;
  while (i < code.length) {
    const two = code.slice(i, i + 2), c = code[i];
    const end = two === "//" ? code.indexOf("\n", i) : two === "/*" ? code.indexOf("*/", i) + 2
      : "'\"`".includes(c) ? (() => { let j = i + 1; while (code[j] !== c) j += code[j] === "\\" ? 2 : 1; return j + 1; })() : -2;
    if (end === -2) { out += c; i++; continue; }
    const stop = end === -1 ? code.length : end;
    out += code.slice(i, stop).replace(/[^\n]/g, " ");
    i = stop;
  }
  return out;
}

/** Every mutant: one change at one place. */
const mutants = FILES.flatMap(file => {
  const code = readFileSync(join(root, file), "utf8"), masked = blank(code);
  return RULES.flatMap(([rule, pattern, replacement]) => [...masked.matchAll(pattern)].map(({ 0: found, index }) => ({
    file, rule, index, line: code.slice(0, index).split("\n").length,
    code: code.slice(0, index) + (typeof replacement === "function" ? replacement(found) : replacement) + code.slice(index + found.length),
  })));
});
const byFile = file => mutants.filter(m => m.file === file).length;
console.log(`${mutants.length} mutants: ${FILES.map(file => `${file} ${byFile(file)}`).join(", ")}`);
if (process.argv.includes("--count")) process.exit(0);

const run = (args, cwd) => new Promise(resolve => {
  const child = spawn(process.execPath, args, { cwd, stdio: "ignore" });
  const timer = setTimeout(() => { child.kill(); resolve("timeout"); }, TIMEOUT);
  child.on("close", code => { clearTimeout(timer); resolve(code); });
});

/** "invalid" if the changed file does not even load, "caught by …" if a test file fails, "survived" if all pass. */
async function judge(mutant, folder) {
  const path = join(folder, mutant.file), original = readFileSync(path, "utf8");
  writeFileSync(path, mutant.code);
  try {
    if (await run(["--check", mutant.file], folder) !== 0) return "invalid";
    for (const test of TESTS) { const code = await run(["--test", test], folder); if (code !== 0) return `caught by ${test}${code === "timeout" ? " (timed out)" : ""}`; }
    return "survived";
  } finally { writeFileSync(path, original); }
}

const temporary = mkdtempSync(join(tmpdir(), "coughcut-mutants-")), waiting = [...mutants.keys()], results = [];
const isCode = path => !/[\\/](\.git|docs|demo)$/.test(path);
let done = 0;
const worker = async number => {
  const folder = join(temporary, String(number));
  cpSync(root, folder, { recursive: true, filter: isCode });
  for (let k; (k = waiting.shift()) !== undefined;) {
    results[k] = await judge(mutants[k], folder);
    if (++done % 50 === 0) console.log(`${done} of ${mutants.length} judged`);
  }
};
// The control: without a change, every test must pass, or no mutant could survive.
cpSync(root, join(temporary, "control"), { recursive: true, filter: isCode });
for (const test of TESTS) if (await run(["--test", test], join(temporary, "control")) !== 0) throw new Error(`${test} fails without any change`);
await Promise.all(Array.from({ length: Math.max(2, availableParallelism() - 4) }, (_, i) => worker(i)));
rmSync(temporary, { recursive: true });

const valid = mutants.map((m, k) => ({ ...m, result: results[k] })).filter(m => m.result !== "invalid");
const survivors = valid.filter(m => m.result === "survived"), share = n => `${(100 * n / valid.length).toFixed(1)}%`;
for (const file of FILES) {
  const mine = valid.filter(m => m.file === file), lost = mine.filter(m => m.result === "survived").length;
  console.log(`${file.padEnd(12)} ${mine.length - lost} of ${mine.length} caught`);
}
console.log(`\n${valid.length - survivors.length} of ${valid.length} mutants caught (${share(valid.length - survivors.length)}), ` +
  `${mutants.length - valid.length} more did not load and are not counted`);
if (process.argv.includes("--list"))
  survivors.forEach(m => console.log(`survived  ${m.file}:${m.line}  ${m.rule.padEnd(14)} ${m.code.split("\n")[m.line - 1].trim().slice(0, 110)}`));
