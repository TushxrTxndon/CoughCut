import { RATE } from "./spectrum.js";

export const loudest = samples => samples.reduce((top, v) => Math.max(top, Math.abs(v)), 1e-6);

/** A 16-bit mono WAV file, turned down if it would clip. */
export function toWav(samples) {
  const size = samples.length * 2, view = new DataView(new ArrayBuffer(44 + size)), top = Math.max(1, loudest(samples));
  const text = (at, word) => [...word].forEach((letter, i) => view.setUint8(at + i, letter.charCodeAt(0)));
  text(0, "RIFF"); text(8, "WAVEfmt "); text(36, "data");
  for (const [at, n] of [[4, 36 + size], [16, 16], [24, RATE], [28, RATE * 2], [40, size]]) view.setUint32(at, n, true);
  for (const [at, n] of [[20, 1], [22, 1], [32, 2], [34, 16]]) view.setUint16(at, n, true);
  samples.forEach((v, i) => view.setInt16(44 + i * 2, v / top * 32767, true));
  return new Blob([view], { type: "audio/wav" });
}
