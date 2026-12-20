import { RATE } from "./spectrum.js";

export const loudest = samples => samples.reduce((top, v) => Math.max(top, Math.abs(v)), 1e-6);

/** A 16-bit mono WAV file, turned down if it would clip. The long numbers are the words RIFF, WAVE, "fmt " and data. */
export function toWav(samples) {
  const top = Math.max(1, loudest(samples)), size = samples.length * 2, sound = [16, 0x10001, RATE, RATE * 2, 0x100002];
  const header = Int32Array.of(0x46464952, 36 + size, 0x45564157, 0x20746d66, ...sound, 0x61746164, size);
  return new Blob([header, new Int16Array(samples.map(v => v / top * 32767))], { type: "audio/wav" });
}
