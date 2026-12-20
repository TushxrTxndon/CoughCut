import { HOP, MISSING, NOISY, RATE } from "./spectrum.js";
import { loudest, toWav } from "./wav.js";

const $ = id => document.getElementById(id), player = $("player"), worker = new Worker("worker.js", { type: "module" });
// Frames per second, seconds in each half of a comparison, and decibels that count as a noise left out.
const PER = RATE / HOP, HALF = 4, AVOIDED = 6, colours = getComputedStyle(document.body);
const LABELS = ["▶ Hear before and after", "Before…", "After…", "▶ Hear again", "▶ Hear the biggest repair"];
let take, sounds, opened, playing, step, back; // step: the label in use, back: where a comparison started

async function decode(file) {
  const sound = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await file.arrayBuffer()).catch(() => ({}));
  if (!(sound.duration >= 2 && sound.duration <= 300)) throw new Error(`No 2 to 300 seconds of sound in ${file.name}.`);
  const sides = Array.from({ length: sound.numberOfChannels }, (_, i) => sound.getChannelData(i));
  return { name: file.name, samples: sides[0].map((_, i) => sides.reduce((sum, s) => sum + s[i] / sides.length, 0)) };
}

async function open(files, at) {
  opened = files;
  player.pause();
  $("status").textContent = "Lining up the recordings…";
  if (files.length < 2 || files.length > 5) throw new Error("Choose 2 to 5 recordings of the same moment.");
  const clips = await Promise.all(files.map(decode));
  if (opened === files) worker.postMessage({ clips, at }); // unless other files were opened in the meantime
}

/** Every problem ends up here, also those in the worker, where browsers put "Uncaught Error: " first. */
const report = worker.onerror = ({ message }) => { $("status").textContent = message.replace(/^.*Error: /, ""); };

worker.onmessage = ({ data }) => {
  const { tracks, matches, start, extra, picks, saved, result } = take = data, peak = saved.indexOf(Math.max(...saved));
  const noises = saved.filter((v, f) => v > AVOIDED && !(saved[f - 1] > AVOIDED)).length;
  const left = (picks.filter((pick, f) => extra[pick][f] > NOISY).length / PER).toFixed(1);
  $("status").textContent = `${tracks.length} phones matched. Noises left out: ${noises}. Still noisy: ${left} s.`;
  sounds?.forEach(URL.revokeObjectURL);
  sounds = [result, ...tracks].map(samples => URL.createObjectURL(toWav(samples)));
  $("save").href = sounds[0];
  $("desk").hidden = false;
  const phones = matches.map(({ name, offset }, i) =>
    lane(i + 1, `${name}, starts at ${((-offset - start) / RATE).toFixed(2)} s`, tracks[i], () => i));
  $("lanes").replaceChildren(lane(0, "Clean take", result, f => picks[f]), ...phones);
  listen(0, data.at ?? Math.max(0, peak / PER - 1.5), data.at === undefined && noises ? 4 : 0);
};

const element = (tag, properties) => Object.assign(document.createElement(tag), properties);

/** One version of the sound: a button to hear it, and its waveform in the colour of the phone it came from. */
function lane(index, name, samples, phoneAt) {
  const row = element("div", { className: "lane", style: `--own: var(--p${index - 1}, var(--ink))` });
  const canvas = element("canvas", { width: 1000, height: 84 }), pen = canvas.getContext("2d"), top = loudest(samples);
  for (let x = 0, step = samples.length / canvas.width; x < canvas.width; x++) {
    const f = Math.floor(x * step / HOP), phone = phoneAt(f);
    const size = 42 * loudest(samples.subarray(x * step, (x + 1) * step)) / top;
    pen.fillStyle = colours.getPropertyValue(`--p${take.extra[phone][f] > NOISY ? "noise" : phone}`);
    pen.fillRect(x, 42 - size, 1, 1 + 2 * size);
  }
  canvas.onpointerdown = e => listen(playing, e.offsetX / canvas.clientWidth * samples.length / RATE);
  row.append(element("button", { textContent: name, onclick: () => listen(index) }), canvas);
  return row;
}

/** Change which version is playing without losing the place. With label 1 and 2, the halves of a comparison are playing. */
function listen(choice, at = player.currentTime, label = 0) {
  [playing, step, back] = [choice, label, label === 1 || label === 2 ? at : NaN];
  $("hear").textContent = LABELS[label];
  Object.assign(player, { autoplay: label ? label < 3 : !player.paused, src: sounds[choice], currentTime: at });
  [...$("lanes").children].forEach((row, i) => { row.firstChild.ariaPressed = i === choice; });
}

const example = async (path, name) => new File([await (await fetch(`demo/${path}.m4a`)).blob()], name);
const cough = example("cough", "Cough").then(decode); // a real one
$("files").onchange = event => open([...event.target.files]).catch(report);
$("hear").onclick = () => { // plays the phone with the loudest noise in the next few seconds, then the clean take
  const at = Math.max(0, Math.min(player.currentTime, take.result.length / RATE - HALF - 0.5));
  const peaks = take.extra.map(r => Math.max(...r.subarray(at * PER, (at + HALF) * PER).filter(v => v < MISSING)));
  listen(peaks.indexOf(Math.max(...peaks)) + 1, at, 1);
  player.play().catch(() => {}); // a press on something else can interrupt it
};
$("cough").onclick = async () => worker.postMessage({ noise: await cough, at: player.currentTime });
player.ontimeupdate = () => {
  $("desk").style.setProperty("--at", player.currentTime / player.duration || 0);
  // Half a comparison is over. Recordings can be shorter than that, so this also happens just before the end.
  if (player.currentTime > Math.min(back + HALF, player.duration - 0.3)) listen(0, back, step + 1);
};
const examples = await Promise.all([..."ABC"].map(letter => example(`phone-${letter}`, `Example ${letter}`)));
if (!opened) open(examples, 1).catch(report); // at the word that the cough changed, unless someone was faster
