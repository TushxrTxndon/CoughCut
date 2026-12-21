// npm run judge: the fast checks side by side, one pass/fail table, and evidence/judge.json with what was run and measured.
// Then the README must state every number measured here, so a README that drifts from the measurements fails.
// Node 22+ with no installs; the line count also needs Python 3 and the internet (it uses the organisers' own counter).
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import { join } from "node:path";

const SEED = 20261220, began = Date.now(), n = x => x.toLocaleString("en-US");
const run = (cmd, args) => new Promise(done => {
  const p = spawn(cmd, args), t = Date.now(); let stdout = "", stderr = "";
  p.stdout.on("data", d => stdout += d); p.stderr.on("data", d => stderr += d);
  p.on("error", e => done({ code: -1, stdout, stderr: String(e), seconds: 0 }));
  p.on("close", code => done({ code, stdout, stderr, seconds: (Date.now() - t) / 1000 }));
});
const git = args => { try { return execFileSync("git", args, { encoding: "utf8" }).trim(); } catch { return null; } };

async function lines() {
  const counter = join(os.tmpdir(), "coughcut_sprint_count.py");
  try { writeFileSync(counter, await (await fetch("https://codeolympics.com/winter-2026/sprint_count.py")).text()); }
  catch { return { skipped: "offline: the organisers' counter could not be downloaded" }; }
  for (const python of ["python3", "python"]) {
    const r = await run(python, [counter, "."]);
    if (r.code === -1 || !/TOTAL/.test(r.stdout)) continue;  // not installed, or the Windows Store stand-in
    const files = Object.fromEntries([...r.stdout.matchAll(/^\s*(\d+)\s+(\S+\.(?:js|css|html))\s*$/gm)].map(m => [m[2], +m[1]]));
    return { code: r.code, seconds: r.seconds, files, total: +(r.stdout.match(/(\d+)\s+TOTAL/) || [])[1] };
  }
  return { skipped: "no Python 3 found" };
}

console.log("Running the unit tests, 23 bugs put in on purpose, 10,000 random routes with 1,200 transforms, and the line count…");
const [unit, bugs, reliability, count] = await Promise.all([
  run(process.execPath, ["--test"]), run(process.execPath, ["tests/test_bugs.mjs"]),
  run(process.execPath, ["tests/test_reliability.mjs", "--json", `--seed=${SEED}`]), lines(),
]);
const passed = +(unit.stdout.match(/ℹ pass (\d+)/) || [])[1], tests = +(unit.stdout.match(/ℹ tests (\d+)/) || [])[1];
const [, caught, planted] = (bugs.stdout.match(/(\d+) of (\d+) bugs caught/) || []).map(Number);
let rel = null; try { rel = JSON.parse(reliability.stdout); } catch { /* reported as a failure below */ }

const steps = [
  { name: "unit tests", ok: unit.code === 0 && passed === tests, result: `${passed} of ${tests} pass`, seconds: unit.seconds },
  { name: "bugs put in on purpose", ok: bugs.code === 0 && caught === planted, result: `${caught} of ${planted} caught`, seconds: bugs.seconds },
  { name: "random routes and transforms", ok: reliability.code === 0 && !!rel && rel.failures.length === 0,
    result: rel ? `${n(rel.paths.passed)} of ${n(rel.paths.cases)} routes, ${n(rel.transforms.passed)} of ${n(rel.transforms.cases)} transforms` : "no JSON", seconds: reliability.seconds },
  count.skipped ? { name: "300-line limit", ok: true, skipped: true, result: `skipped: ${count.skipped}`, seconds: 0 }
    : { name: "300-line limit", ok: count.code === 0 && count.total <= 300, result: `${count.total} of 300 lines`, seconds: count.seconds },
];

// Every number measured above, as the README states it.
const readme = readFileSync("README.md", "utf8"), claims = [];
const claim = (what, text) => claims.push({ what, text, found: readme.includes(text) });
if (caught) claim("bugs caught", `${caught} of ${planted} bugs`);
if (rel) {
  claim("random routes", `${n(rel.paths.cases)} random cases, compared with all ${n(rel.paths.comparisonsInPassingCases)} possible routes`);
  claim("transforms", `${n(rel.transforms.cases)} transforms agree`);
}
if (!count.skipped) {
  claim("total lines", `${count.total} lines`);
  for (const f of ["align.js", "repair.js", "spectrum.js", "worker.js", "app.js", "wav.js"]) claim(`lines in ${f}`, `| [${f}](${f}) | ${count.files[f]} |`);
  claim("lines in index.html and style.css", `| [index.html](index.html), [style.css](style.css) | ${count.files["index.html"] + count.files["style.css"]} |`);
}
steps.push({ name: "README states these numbers", ok: claims.length > 0 && claims.every(c => c.found), result: `${claims.filter(c => c.found).length} of ${claims.length} found`, seconds: 0 });

const failures = [...steps.filter(s => !s.ok).map(s => `${s.name}: ${s.result}`), ...claims.filter(c => !c.found).map(c => `README does not say: ${c.text}`),
  ...(rel ? rel.failures.map(f => `reliability: ${JSON.stringify(f)}`) : [])];
const evidence = {
  revision: git(["rev-parse", "HEAD"]), changedFiles: (git(["status", "--porcelain"]) || "").split("\n").filter(Boolean),
  environment: { node: process.version, os: `${os.platform()} ${os.release()} ${os.arch()}`, cpu: os.cpus()[0]?.model, cores: os.availableParallelism() },
  parameters: { seed: SEED }, finished: new Date().toISOString(), seconds: (Date.now() - began) / 1000,
  steps, claims, measured: { unitTests: { passed, tests }, bugs: { caught, planted }, routes: rel?.paths, transforms: rel?.transforms, lines: count }, failures,
};
mkdirSync("evidence", { recursive: true }); writeFileSync("evidence/judge.json", JSON.stringify(evidence, null, 1) + "\n");

for (const s of steps) console.log(`${s.skipped ? "SKIP" : s.ok ? "PASS" : "FAIL"}  ${s.name.padEnd(30)} ${s.result.padEnd(52)} ${s.seconds.toFixed(0).padStart(4)} s`);
for (const f of failures) console.log("  " + f);
const ok = steps.every(s => s.ok);
console.log(`\n${ok ? "PASS" : "FAIL"} in ${evidence.seconds.toFixed(0)} s. What was run and measured: evidence/judge.json`);
process.exit(ok ? 0 : 1);
