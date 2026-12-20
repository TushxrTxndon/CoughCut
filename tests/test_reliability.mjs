// CoughCut reliability checks. Put in tests/ alongside test_meetings.mjs.
// Node 22+ with no installs. Run from the repository root.
// node tests/test_reliability.mjs                    # full run
// node tests/test_reliability.mjs --quick            # smoke test
// node tests/test_reliability.mjs --json > run.json  # per-scene data, failures and seeds
// node tests/test_reliability.mjs --seed=703         # fresh deterministic batch
// node tests/test_reliability.mjs --challenge --seed=91307  # different starts, reflections, duration
// node tests/test_reliability.mjs --case=3           # replay one index across all suites
// The --case index is zero-based. Include the same --seed and --challenge setting for replay.
// Algorithmic mismatches and invalid output fail the process. So does a full batch
// that falls below the quality limits near the end of this file.
// This file contains only tests and supplies no functionality to the app.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { lineUp } from '../align.js';
import { choose, compare, tone } from '../repair.js';
import { fft, splice, RATE, HOP } from '../spectrum.js';
import { toWav } from '../wav.js';

const args = process.argv.slice(2);
for (const arg of args) assert.match(arg, /^--(quick|json|challenge|(?:seed|case)=\d+)$/);
const option = (name, fallback) => Number(args.find(a => a.startsWith('--' + name + '='))?.split('=')[1] ?? fallback);
const seed = option('seed', 20261220), only = option('case', -1), quick = args.includes('--quick');
assert(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff);
assert(Number.isInteger(only) && only >= -1 && only < 10000);
const challenge = args.includes('--challenge');
const indices = n => only < 0 ? Array.from({length: n}, (_, i) => i) : [only];
const seq = (n, fn) => Array.from({length: n}, (_, i) => fn(i));
function random(stream, i) {
  let s = (seed ^ Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(stream, 0x85ebca6b)) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let z = Math.imul(s ^ (s >>> 15), s | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
}
function git(...args) {
  try { return execFileSync('git', args, {encoding: 'utf8', stdio: ['ignore','pipe','ignore']}).trim(); }
  catch { return null; }
}
const run = {
  revision: git('rev-parse', 'HEAD'),
  changesToAudioModules: git('status','--porcelain','--','align.js','repair.js','spectrum.js','wav.js'),
  node: process.version, seed, quick, challenge, only, failures: [], scenes: [], negatives: []
};
const fail = (suite, index, detail) => run.failures.push({suite, index, detail: String(detail)});
const round = x => Math.round(x * 1000) / 1000;
const median = values => {
  if (!values.length) return null;
  const v = [...values].sort((a,b) => a-b), k = Math.floor(v.length / 2);
  return round(v.length % 2 ? v[k] : (v[k - 1] + v[k]) / 2);
};

// Independent oracle. Enumerate every complete path, without dynamic programming.
// Contract of 6196b80: upper median, transition priced at the arriving frame,
// 20 at normal loudness, floor 10. If that contract changes, review THIS spec.
function routeCase(index) {
  const rng = random(1, index), m = 2 + index % 4, n = [12,8,6,5][m - 2];
  const style = Math.floor(index / 4) % 5;
  const f32 = fn => Float32Array.from(seq(n, fn));
  const calm = f32(() => style === 0 ? -12 : Math.floor(rng() * 61) - 45);
  const extra = seq(m, p => f32(f => {
    if (style === 1) return Math.floor(rng() * 4) * 10; // frequent ties
    if (style === 2) return p === f % m ? 0 : 60;      // missing streams
    if (style === 3) return rng() < 0.25 ? 60 : rng() * 3;
    return rng() * 30;
  }));
  const center = [...calm].sort((a,b) => a-b)[Math.floor(n/2)];
  const price = Array.from(calm, v => Math.max(10, 20 * 10 ** ((v - center) / 40)));
  const path = new Uint8Array(n);
  function score(route) {
    let total = 0;
    for (let f = 0; f < n; f++) {
      total += extra[route[f]][f];
      if (f && route[f] !== route[f-1]) total += price[f];
    }
    return total;
  }
  let best = Infinity;
  const size = m ** n;
  for (let code = 0; code < size; code++) {
    let digits = code;
    for (let f = 0; f < n; f++) {
      path[f] = digits % m;
      digits = Math.floor(digits / m);
    }
    best = Math.min(best, score(path));
  }
  const answer = choose({extra: extra.map(row => row.slice()), calm: calm.slice()});
  assert.equal(answer.length, n);
  assert(Array.from(answer).every(p => Number.isInteger(p) && p >= 0 && p < m));
  const cost = score(answer);
  assert(Math.abs(cost - best) < 1e-8, 'minimum ' + best + ', chosen ' + cost);
  return size;
}

// Direct complex DFT, without calling the app's inverse FFT to check its own work.
// Check every bin of short signals and selected bins of production-size ones.
function transformCase(index) {
  const rng = random(2, index), n = [8,16,32,64,1024,2048][index % 6];
  const inverse = Math.floor(index / 6) % 2 === 1;
  const re = Float64Array.from({length:n}, () => 2*rng()-1);
  const im = Float64Array.from({length:n}, () => 2*rng()-1);
  const [ar, ai] = fft(re.slice(), im.slice(), inverse);
  assert.equal(ar.length,n); assert.equal(ai.length,n);
  const bins = n <= 64 ? seq(n,i=>i) : new Set([0,1,n/2,n-1,...seq(5,()=>Math.floor(rng()*n))]);
  let checked = 0;
  for (const k of bins) {
    let x = 0, y = 0;
    for (let t = 0; t < n; t++) {
      const a = (inverse ? 2 : -2) * Math.PI * ((k*t) % n) / n;
      x += re[t] * Math.cos(a) - im[t] * Math.sin(a);
      y += im[t] * Math.cos(a) + re[t] * Math.sin(a);
    }
    assert(Math.hypot(ar[k]-x, ai[k]-y) < 1e-8, 'wrong bin ' + k + ' of ' + n);
    checked++;
  }
  return checked;
}

function exactSuite(name, count, test) {
  const list = indices(count);
  let passed = 0, comparisons = 0;
  for (const i of list) {
    try { comparisons += test(i); passed++; }
    catch (e) { fail(name, i, e.message); }
  }
  return {cases:list.length, passed, comparisonsInPassingCases:comparisons};
}
run.paths = exactSuite('route', quick ? 200 : 10000, routeCase);
run.transforms = exactSuite('fft', quick ? 24 : 1200, transformCase);

// Dry, randomly pitched synthetic notes, four seconds per source. All phones
// receive the same target, with different gains, low hiss and different starts.
// No speech or clock drift. Challenge mode adds two target reflections per phone,
// arbitrary sample offsets and different burst lengths. Same clean scoring target.
function music(rng) {
  const x = new Float32Array(4*RATE);
  for (let a = 0; a < x.length;) {
    const n = Math.floor(RATE * (0.07 + 0.19*rng()));
    const rate = 2*Math.PI*(130 + 720*rng()) / RATE, level = 0.035 + 0.13*rng();
    const phase = rng()*6, grit = 0.03 + 0.23*rng();
    for (let j = 0; j < n && a+j < x.length; j++) {
      const v = rate*j + phase;
      const note = Math.sin(v) + 0.4*Math.sin(2*v) + 0.2*Math.cos(5*v);
      x[a+j] = level*Math.sin(Math.PI*j/n)*(note + grit*(2*rng()-1));
    }
    a += n;
  }
  return x;
}
function scene(index, phones, mode, target) {
  const rng = random(3, index);
  const starts = seq(phones, p => p ? (challenge ? Math.floor(14000*rng()) : 4*Math.floor(3500*rng())) : 0);
  const signals = seq(phones, () => {
    const volume = 0.55 + 0.42*rng();
    if (!challenge) return target.map(v => volume * (v + 0.0006*(rng()-0.5)));
    const d1 = 90 + Math.floor(250*rng()), d2 = 380 + Math.floor(450*rng());
    return target.map((v,t) => volume * (v + 0.13*(target[t-d1] || 0) -
      0.08*(target[t-d2] || 0) + 0.0015*(rng()-0.5)));
  });
  // Rotate a 320 ms disturbance across ALL microphones before alignment.
  // Use paired seeds across leakage conditions. Delays and a single reflection
  // are deliberately simple so the clean waveform stays exactly known.
  const length = Math.floor((challenge ? 0.18 + 0.27*rng() : 0.32)*RATE);
  const windows = seq(phones, p => {
    const a = Math.floor((0.72 + p*0.94 + 0.22*rng())*RATE);
    const burst = Float32Array.from({length}, (_,j) => 0.36*Math.sin(Math.PI*j/length)*(2*rng()-1));
    signals.forEach((track, i) => {
      const delay = 47 + Math.floor(230*rng());
      for (let j=0; j<length; j++) {
        if (mode === 'covered') {
          if (i === p) track[a+j] *= 0.1;
        } else if (i === p) track[a+j] += burst[j];
        else if (mode !== 'local') {
          const amplitude = 10 ** (Number(mode)/20);
          track[a+j+delay] += amplitude * burst[j];
          track[a+j+delay+407] += 0.35 * amplitude * burst[j];
        }
      }
    });
    return [a, a+length+700];
  });
  const clips = signals.map((x,p) => ({name:'mic'+p, samples:x.slice(starts[p])}));
  return {signals, starts, windows, clips};
}

// SI-SDR using the known dry waveform projected onto the candidate. Compare
// over the same samples for the output and each single phone. No time fitting.
// One best SINGLE phone across the union of all bursts, chosen in hindsight.
function fidelity(candidate, target, windows) {
  let xx = 0, xy = 0, yy = 0;
  for (const [a,b] of windows) for (let t=a; t<b; t++) {
    const x = target[t], y = candidate[t];
    xx += x*x; xy += x*y; yy += y*y;
  }
  const projection = xy*xy/xx;
  assert(xx > 0 && Number.isFinite(yy) && yy > 0, 'no usable signal in scoring windows');
  return 10*Math.log10(Math.max(1e-16,projection)/Math.max(1e-16,yy-projection));
}
async function exportAudio(out) {
  assert(out.every(Number.isFinite), 'non-finite sample before export');
  const file = Buffer.from(await toWav(out).arrayBuffer());
  assert.equal(file.toString('ascii',0,4), 'RIFF');
  assert.equal(file.readUInt32LE(4), file.length-8);
  assert.equal(file.toString('ascii',8,16), 'WAVEfmt ');
  assert.equal(file.readUInt16LE(20), 1);
  assert.equal(file.readUInt16LE(22), 1);
  assert.equal(file.readUInt32LE(24), RATE);
  assert.equal(file.readUInt16LE(34), 16);
  assert.equal(file.toString('ascii',36,40), 'data');
  assert.equal(file.readUInt32LE(40), out.length*2);
  assert.equal(file.length, 44 + out.length*2);
  return Float32Array.from({length:out.length}, (_,i) => file.readInt16LE(44+2*i)/32768);
}
async function evaluate(index, phones, mode, target) {
  const {signals,starts,windows,clips} = scene(index,phones,mode,target);
  const record = {index,phones,mode};
  let lined;
  try { lined = lineUp(clips); }
  catch(e) {
    if (!/Could not match/.test(e.message)) throw e;
    return {...record, status:'refused'};
  }
  const offsets = lined.matches.map((m,p) => Math.abs(m.offset - (starts[lined.base]-starts[p])));
  record.maxOffsetErrorSamples = Math.max(...offsets);
  assert(Number.isFinite(record.maxOffsetErrorSamples));
  const take = compare(lined), picks = choose(take);
  assert.equal(picks.length, Math.ceil(lined.tracks[0].length/HOP));
  assert(picks.every(i => i < phones));
  const result = splice(take.tracks, picks, tone(take,picks), take);
  assert.equal(result.length,lined.tracks[0].length);
  const output = await exportAudio(result);
  // All renders are scored, including poor alignment. Assess timing separately.
  record.within2ms = record.maxOffsetErrorSamples <= RATE * 0.002;
  const best = Math.max(...signals.map(signal=>fidelity(signal,target,windows)));
  const score = fidelity(output,target,windows);
  const outside = [[Math.floor(RATE*0.4),Math.floor(RATE*0.66)],[Math.floor(RATE*3.42),Math.floor(RATE*3.94)]];
  const quiet = fidelity(output,target,outside);
  return {...record,status:'scored',bestDb:round(best),outputDb:round(score),gainDb:round(score-best),
    undamagedOutputDb:round(quiet),better:score>best};
}
function negative(index, kind) {
  const a = music(random(4,index));
  const b = kind === 'silence' ? new Float32Array(a.length) : music(random(5,index));
  try { lineUp([{name:'A',samples:a},{name:'B',samples:b}]); return false; }
  catch(e) { if (/Could not match/.test(e.message)) return true; throw e; }
}

const modes = ['local','-15','-6','covered'];
for (const index of indices(quick ? 1 : 12)) {
  const target = music(random(6,index));
  for (const phones of [2,3]) for (const mode of modes) {
    try { run.scenes.push(await evaluate(index,phones,mode,target)); }
    catch(e) {
      run.scenes.push({index,phones,mode,status:'error'});
      fail('audio '+phones+' '+mode,index,e.message);
    }
  }
  for (const kind of ['unrelated','silence']) {
    try { run.negatives.push({index,kind,refused:negative(index,kind)}); }
    catch(e) { fail('negative '+kind,index,e.message); }
  }
}
run.summary = [];
for (const phones of [2,3]) for (const mode of modes) {
  const rows = run.scenes.filter(r=>r.phones===phones && r.mode===mode);
  const scored = rows.filter(r=>r.status==='scored');
  run.summary.push({phones,mode,attempted:rows.length,scored:scored.length,
    aligned:scored.filter(r=>r.within2ms).length,
    wins:scored.filter(r=>r.better).length,medianGainDb:median(scored.map(r=>r.gainDb)),
    worstGainDb:scored.length ? Math.min(...scored.map(r=>r.gainDb)) : null,
    medianUndamagedOutputDb:median(scored.map(r=>r.undamagedOutputDb))});
}
run.unexpectedAccepts = run.negatives.filter(r=>!r.refused);
if (args.includes('--json')) console.log(JSON.stringify(run,null,2));
else {
  console.log('Revision',run.revision,'Node',run.node,'Seed',seed,'Challenge',challenge);
  if (run.changesToAudioModules) console.log('Local changes',run.changesToAudioModules);
  console.log('Minimum-cost routes',run.paths);
  console.log('DFT agreement',run.transforms);
  console.log('Synthetic scenes. Wins compare exported WAV with best single input over damaged intervals.');
  console.log('Aligned = every offset within 2 ms. All rendered outputs count toward gains.');
  console.log('Gains are SI-SDR differences in dB. Mode is local, leakage in dB, or a covered mic.');
  console.table(run.summary);
  console.log('Unexpected matches',run.unexpectedAccepts.length,'of',run.negatives.length,run.unexpectedAccepts.slice(0,4));
  console.log('Structural failures',run.failures.length,run.failures.slice(0,4));
  console.log('Use --json for every case. Use --case=N with the original --seed to replay a source.');
}
// Quality limits for a full batch, a little below what both batches reach: 96 aligned, 88 and 91 better, 23 and 24 refused.
const total = key => run.summary.reduce((sum, row) => sum + row[key], 0), refused = run.negatives.length - run.unexpectedAccepts.length;
if (!quick && only < 0) for (const [name, value, least] of [['aligned', total('aligned'), 94], ['better than the best phone', total('wins'), 85], ['refused', refused, 23]]) {
  if (!args.includes('--json')) console.log(value >= least ? 'ok  ' : 'FAIL', name, value, 'at least', least);
  if (value < least) fail('quality', 0, name + ' ' + value + ' is below ' + least);
}
if (run.failures.length) process.exitCode = 1;
