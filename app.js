import { highest, HOP, mean, MISSING, NOISY, RATE, smooth } from "./spectrum.js";
import { loudest, toWav } from "./wav.js";

// HALF: the seconds in each half of a comparison
const $ = id => document.getElementById(id), player = $("player"), comparison = $("comparison"), HALF = 4;
const colours = getComputedStyle(document.body), examples = await (await fetch("demo/examples.json")).json();
// take: the last answer of the worker, sounds: one for each lane, as a file, heard: the lane in the player, 0 is the clean take
let worker, take, sounds, opened, heard;

/** Every problem ends up here, also those in the worker, where browsers put "Uncaught Error: " first. */
const report = ({ message }) => { $("status").textContent = message.replace(/^.*Error: /, ""); };

async function decode(file, min) {
  const sound = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await file.arrayBuffer()).catch(() => ({}));
  if (!(sound.duration >= min && sound.duration <= 300)) throw new Error(`No ${min}-300 s of sound in ${file.name}`);
  const sides = Array.from({ length: sound.numberOfChannels }, (_, i) => sound.getChannelData(i));
  return { name: file.name, samples: sides[0].map((_, i) => mean(sides.map(side => side[i]))) };
}

/** Files can still be on their way. An example has a sentence and the word to listen for, and all of them can start at a second. */
async function open(files, { at, heard, sentence = "", word } = {}) {
  opened = { files, sentence, word };
  $("status").textContent = "Lining up the recordings… this takes a few seconds.";
  $("desk").inert = true; // nothing of the last recordings can be pressed or saved any more
  [player, comparison].forEach(sound => sound.pause());
  worker?.terminate(); // so a late answer about other files never shows up
  const own = worker = Object.assign(new Worker("worker.js", { type: "module" }), { onmessage: show, onerror: report });
  if (files.length < 2 || files.length > 5) throw new Error("Choose 2 to 5 recordings of the same moment.");
  // Does nothing if other files were opened in the meantime.
  own.postMessage({ clips: await Promise.all(files.map(async file => decode(await file, 4))), at, heard });
}

/** Show a new clean take. */
function show({ data }) {
  const { tracks, matches, start, picks, result, at = 0, heard: index = 0 } = take = data;
  sounds?.forEach(URL.revokeObjectURL);
  sounds = [result, ...tracks].map(samples => URL.createObjectURL(toWav(samples)));
  Object.assign($("save"), { href: sounds[0], download: "clean-take.wav" });
  $("desk").inert = false;
  const names = matches.map(({ name, offset }) => `${name}, starts at ${((-offset - start) / RATE).toFixed(2)} s`);
  const phones = tracks.map((track, i) => lane(i + 1, names[i], track, () => i));
  $("lanes").replaceChildren(lane(0, "Clean take", result, f => picks[f]), ...phones);
  listen(index, at);
}

const element = (tag, properties) => Object.assign(document.createElement(tag), properties);

/** One version of the sound: a button to hear it, and its waveform in the colour of the phone it came from. */
function lane(index, name, samples, phoneAt) {
  const row = element("div", { className: "lane", style: `--own: var(--p${index - 1}, #1d2430)` });
  const canvas = element("canvas", { width: 1000, height: 84 }), pen = canvas.getContext("2d");
  const step = samples.length / canvas.width, top = loudest(samples);
  for (let x = 0; x < canvas.width; x++) {
    const f = Math.floor(x * step / HOP), phone = phoneAt(f);
    const size = 42 * loudest(samples.subarray(x * step, (x + 1) * step)) / top;
    pen.fillStyle = colours.getPropertyValue(`--p${take.extra[phone][f] > NOISY ? "noise" : phone}`);
    pen.fillRect(x, 42 - size, 1, 1 + 2 * size);
  }
  canvas.onpointerdown = event => listen(index, event.offsetX / canvas.clientWidth * samples.length / RATE);
  row.append(element("button", { textContent: name, onclick: () => listen(index) }), canvas);
  return row;
}

/** Change which sound is in the player, without losing the place. */
function listen(index, at = player.currentTime) {
  Object.assign(player, { autoplay: !player.paused, src: sounds[heard = index], currentTime: at });
  mark(index);
}

/** Mark the lane that sounds. The hidden word of an example shows up after its repaired sound. */
function mark(index, word = "___") {
  [...$("lanes").children].forEach((row, i) => { row.firstElementChild.ariaPressed = i === index; });
  $("status").textContent = `${take.tracks.length} phones matched. ${opened.sentence.replace("___", word)}`;
}

/** Play the noisiest phone for the next few seconds, and then the same seconds of the clean take. */
$("hear").onclick = () => {
  const at = player.currentTime = Math.max(0, Math.min(player.currentTime, take.result.length / RATE - HALF));
  const part = (row, rate = RATE) => row.subarray(at * rate, (at + HALF) * rate);
  // The loudest half second decides, so a long cough counts for more than a click. A phone that stopped has no noise.
  const noise = row => Math.max(...smooth(part(row, RATE / HOP).map(level => level < MISSING ? level : 0), 10));
  const noisiest = highest(take.extra.map(noise));
  player.pause();
  comparison.ontimeupdate = () => mark(comparison.currentTime < HALF ? noisiest + 1 : 0);
  // It plays by itself.
  sounds.push(comparison.src = URL.createObjectURL(toWav([...part(take.tracks[noisiest]), ...part(take.result)])));
};
comparison.onended = () => { listen(0); mark(0, opened.word); };
player.onplay = player.onloadstart = () => comparison.pause(); // so only one of them sounds

/** The playhead is a line through all waveforms. A comparison plays the same seconds twice, from where the player stands. */
const place = () => player.currentTime + (comparison.paused ? 0 : comparison.currentTime % HALF);
setInterval(() => $("lanes").style.setProperty("--at", `${100 * place() / (player.duration || 1)}%`), 30);

const load = async name => new File([await (await fetch(`demo/${name}.m4a`)).blob()], name);
const openExample = example => open(example.files.map(load), example).catch(report);
$("example").append(...examples.map(({ title }) => new Option(title)));
$("example").onchange = () => { $("files").value = ""; openExample(examples[$("example").selectedIndex]); };
$("files").onchange = () => open([...$("files").files]).catch(report);
const ruin = async at => worker.postMessage({ at, heard, noise: await decode(await load($("noise").value), 1) });
$("ruin").onclick = () => ruin(player.currentTime).catch(report);
$("undo").onclick = () => open(opened.files, { ...opened, at: player.currentTime, heard }).catch(report);
// Your own files go first, also those that were chosen while the examples were still on their way.
if ($("files").files.length) $("files").onchange(); else openExample(examples[0]);
