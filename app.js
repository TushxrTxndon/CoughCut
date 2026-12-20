import { highest, HOP, mean, MISSING, NOISY, RATE, smooth } from "./spectrum.js";
import { loudest, toWav } from "./wav.js";

const FRAMES = RATE / HOP, HALF = 4; // frames per second, seconds in each half of a comparison
const $ = id => document.getElementById(id), player = $("player"), comparison = $("comparison");
const worker = new Worker("worker.js", { type: "module" }), colours = getComputedStyle(document.body);
let take, sounds, opened, playing; // the worker's last answer, its sounds as files, the files in use, the lane in use

/** Every problem ends up here, also those in the worker, where browsers put "Uncaught Error: " first. */
const report = worker.onerror = ({ message }) => { $("status").textContent = message.replace(/^.*Error: /, ""); };

async function decode(file, min) {
  const sound = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await file.arrayBuffer()).catch(() => ({}));
  if (!(sound.duration >= min && sound.duration <= 300)) throw new Error(`No ${min}-300 s of sound in ${file.name}`);
  const sides = Array.from({ length: sound.numberOfChannels }, (_, i) => sound.getChannelData(i));
  return { name: file.name, samples: sides[0].map((_, i) => mean(sides.map(side => side[i]))) };
}

async function open(files, at) {
  opened = files;
  $("status").textContent = "Lining up the recordings…";
  if (files.length < 2 || files.length > 5) throw new Error("Choose 2 to 5 recordings of the same moment.");
  const clips = await Promise.all(files.map(file => decode(file, 4)));
  if (opened === files) worker.postMessage({ clips, at }); // unless other files were opened in the meantime
}

/** Show a new clean take. */
worker.onmessage = ({ data }) => {
  const { tracks, matches, start, picks, result, at } = take = data;
  $("status").textContent = `${tracks.length} phones matched.`;
  sounds?.forEach(URL.revokeObjectURL);
  sounds = [result, ...tracks].map(samples => URL.createObjectURL(toWav(samples)));
  $("save").href = sounds[0];
  $("desk").hidden = false;
  const names = matches.map(({ name, offset }) => `${name}, starts at ${((-offset - start) / RATE).toFixed(2)} s`);
  const phones = tracks.map((track, i) => lane(i + 1, names[i], track, () => i));
  $("lanes").replaceChildren(lane(0, "Clean take", result, f => picks[f]), ...phones);
  listen(0, at);
};

const element = (tag, properties) => Object.assign(document.createElement(tag), properties);

/** One version of the sound: a button to hear it, and its waveform in the colour of the phone it came from. */
function lane(index, name, samples, phoneAt) {
  const row = element("div", { className: "lane", style: `--own: var(--p${index - 1}, var(--ink))` });
  const canvas = element("canvas", { width: 1000, height: 84 }), pen = canvas.getContext("2d");
  const step = samples.length / canvas.width, top = loudest(samples);
  for (let x = 0; x < canvas.width; x++) {
    const f = Math.floor(x * step / HOP), phone = phoneAt(f);
    const size = 42 * loudest(samples.subarray(x * step, (x + 1) * step)) / top;
    pen.fillStyle = colours.getPropertyValue(`--p${take.extra[phone][f] > NOISY ? "noise" : phone}`);
    pen.fillRect(x, 42 - size, 1, 1 + 2 * size);
  }
  canvas.onpointerdown = event => listen(playing, event.offsetX / canvas.clientWidth * samples.length / RATE);
  row.append(element("button", { textContent: name, onclick: () => listen(index) }), canvas);
  return row;
}

/** Change which sound is in the player, without losing the place. */
function listen(index, at = player.currentTime) {
  playing = index;
  Object.assign(player, { autoplay: !player.paused, src: sounds[index], currentTime: at });
  [...$("lanes").children].forEach((row, i) => { row.firstElementChild.ariaPressed = i === index; });
}

/** Play the noisiest phone for the next few seconds, and then the same seconds of the clean take. */
$("hear").onclick = () => {
  const at = Math.max(0, Math.min(player.currentTime, take.result.length / RATE - HALF));
  const part = (row, rate) => row.subarray(at * rate, (at + HALF) * rate);
  // The loudest half second decides, so a long cough counts for more than a click. A phone that stopped has no noise.
  const noise = row => Math.max(...smooth(part(row, FRAMES).map(level => level < MISSING ? level : 0), 10));
  const before = part(take.tracks[highest(take.extra.map(noise))], RATE), after = part(take.result, RATE);
  player.pause();
  comparison.src = URL.createObjectURL(toWav(Float32Array.from([...before, ...after]))); // it plays by itself
};
comparison.ontimeupdate = () => { $("hear").textContent = comparison.currentTime < HALF ? "Before…" : "After…"; };
comparison.onpause = () => { $("hear").textContent = "▶ Hear before and after"; };
player.onplay = () => comparison.pause();

const example = async (path, name) => new File([await (await fetch(`demo/${path}.m4a`)).blob()], name);
const cough = example("cough", "Cough").then(file => decode(file, 1)); // a real one
$("files").onchange = event => open([...event.target.files]).catch(report);
$("cough").onclick = async () => worker.postMessage({ noise: await cough, at: player.currentTime });
$("undo").onclick = () => open(opened, player.currentTime).catch(report);
const examples = await Promise.all([..."ABC"].map(letter => example(`phone-${letter}`, `Example ${letter}`)));
if (!opened) open(examples, 0).catch(report); // at the word that the cough changed, unless someone was faster
