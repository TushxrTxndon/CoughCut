import test from "node:test";
import assert from "node:assert/strict";
import { fft, RATE } from "../spectrum.js";
import { toWav } from "../wav.js";

test("the transform matches the textbook sum and undoes itself", () => {
  const n = 64, x = Float64Array.from({ length: n }, (_, i) => Math.sin(i * i)), [re, im] = fft(x, new Float64Array(n));
  for (let k = 0; k < n; k++) {
    const sum = wave => x.reduce((total, v, i) => total + v * wave(2 * Math.PI * i * k / n), 0);
    assert.ok(Math.abs(re[k] - sum(Math.cos)) < 1e-9 && Math.abs(im[k] + sum(Math.sin)) < 1e-9);
  }
  fft(re, im, true)[0].forEach((v, i) => assert.ok(Math.abs(v / n - x[i]) < 1e-12));
});

test("the WAV file has a correct header and never clips", async () => {
  const view = new DataView(await toWav(Float32Array.of(0, 2, -2, 1)).arrayBuffer());
  const word = at => new TextDecoder().decode(new Uint8Array(view.buffer, at, 4));
  assert.deepEqual([word(0), word(8), word(12), word(36)], ["RIFF", "WAVE", "fmt ", "data"]);
  // size, format size, PCM, mono, samples per second, bytes per second, bytes per sample, bits per sample, data size
  assert.deepEqual([view.getUint32(4, true), view.getUint32(16, true), view.getUint16(20, true), view.getUint16(22, true), view.getUint32(24, true),
    view.getUint32(28, true), view.getUint16(32, true), view.getUint16(34, true), view.getUint32(40, true)], [44, 16, 1, 1, RATE, 2 * RATE, 2, 16, 8]);
  assert.deepEqual([44, 46, 48, 50].map(at => view.getInt16(at, true)), [0, 32767, -32767, 16383]);
  const quiet = new DataView(await toWav(Float32Array.of(0.5, -0.25)).arrayBuffer()); // not turned up: only a sound that would clip is changed
  assert.deepEqual([44, 46].map(at => quiet.getInt16(at, true)), [16383, -8191]);
});
