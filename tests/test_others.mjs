// Two other ways to mix recordings that are already lined up, to compare CoughCut with.
import { cut, fft, HOP, splice } from "../spectrum.js";

/** Every recording in full, with its tone evened out in the same way as in CoughCut. */
export const evened = ({ tracks, gains }, frames) => tracks.map((_, p) =>
  splice(tracks, new Uint8Array(frames).fill(p), gains[p].map(gain => new Float32Array(frames).fill(gain))));

/**
 * The idea of Aziz, Adi and Peleg (2024), rebuilt for comparison, not their own program: in each moment and at each pitch,
 * leave out every recording that is louder than the middle one, and average the rest.
 */
export function leaveOutLoud(sounds) {
  const size = 2048, out = new Float32Array(sounds[0].length);
  const fade = Float64Array.from({ length: size }, (_, i) => Math.sin(Math.PI * (i + 0.5) / size) / size);
  for (let at = 0; at < out.length; at += HOP) {
    const parts = sounds.map(sound => fft(cut(sound, at, size, size))), re = new Float64Array(size), im = new Float64Array(size);
    for (let i = 0; i < size; i++) {
      const loud = parts.map(([r, m]) => Math.hypot(r[i], m[i])), middle = [...loud].sort((a, b) => a - b)[sounds.length >> 1];
      const used = parts.filter((_, p) => loud[p] <= middle);
      for (const [r, m] of used) { re[i] += r[i] / used.length; im[i] += m[i] / used.length; }
    }
    fft(re, im, true)[0].forEach((v, i) => { out[at + i] += v * fade[i]; });
  }
  return out;
}
