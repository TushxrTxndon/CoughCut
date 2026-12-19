import { MISSING } from "./repair.js";
import { HOP, RATE } from "./spectrum.js";
import { loudest, toWav } from "./wav.js";

const $ = id => document.getElementById(id), player = $("player"), worker = new Worker("worker.js", { type: "module" });
const PIECE = 128; // frames in the longest piece that one press replaces, about 3 seconds
const NOISY = 5; // decibels from normal that are shown as noise
let take, pieces, sounds;

async function decode(file) {
  const sound = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await file.arrayBuffer()).catch(() => {
    throw new Error(`This browser cannot read the sound in ${file.name}.`);
  });
  if (sound.duration < 2 || sound.duration > 300) throw new Error(`${file.name} must last 2 seconds to 5 minutes.`);
  const sides = Array.from({ length: sound.numberOfChannels }, (_, i) => sound.getChannelData(i));
  return { name: file.name, samples: sides[0].map((_, i) => sides.reduce((sum, s) => sum + s[i] / sides.length, 0)) };
}

async function open(files) {
  player.pause();
  $("status").textContent = "Lining up the recordings…";
  if (files.length < 2 || files.length > 5) throw new Error("Choose 2 to 5 recordings of the same moment.");
  worker.postMessage({ clips: await Promise.all(files.map(decode)) });
}

/** Every problem ends up here, also those in the worker, where browsers put "Uncaught Error: " first. */
const report = worker.onerror = ({ message }) => { $("status").textContent = message.replace(/^.*Error: /, ""); };

worker.onmessage = ({ data }) => {
  take = { ...take, ...data };
  if (data.tracks) {
    const starts = [...data.picks.keys()].filter(f => f % PIECE === 0 || data.picks[f] !== data.picks[f - 1]);
    pieces = starts.map((from, i) => ({ from, to: starts[i + 1] ?? data.picks.length }));
  }
  const noisy = take.picks.filter((pick, f) => take.extra[pick][f] > NOISY).length / take.picks.length;
  $("status").textContent = `${take.tracks.length} recordings matched, ${(noisy * 100).toFixed(1)}% still noisy.`;
  sounds?.forEach(URL.revokeObjectURL);
  sounds = [take.result, ...take.tracks].map(samples => URL.createObjectURL(toWav(samples)));
  $("save").href = sounds[0];
  $("desk").hidden = false;
  $("lanes").replaceChildren(lane(0, "Clean take", take.result, f => take.picks[f]), ...take.tracks.map(phoneLane));
  listen(0);
};

const element = (tag, properties) => Object.assign(document.createElement(tag), properties);

function phoneLane(samples, phone) {
  const { name, offset } = take.matches[phone], row = lane(phone + 1, name, samples, () => phone);
  row.style.setProperty("--own", `var(--p${phone})`);
  row.firstChild.append(element("small", { textContent: `starts at ${((-offset - take.start) / RATE).toFixed(2)} s` }));
  row.lastChild.append(...pieces.map(piece => pieceButton(piece, phone)));
  return row;
}

/** One version of the sound: a button to hear it, and its waveform in the colour of the phone it came from. */
function lane(index, name, samples, phoneAt) {
  const row = element("div", { className: "lane" }), wave = element("div", { className: "wave" });
  const canvas = element("canvas", { width: 1000, height: 84 }), pen = canvas.getContext("2d");
  const colours = getComputedStyle(document.body), step = samples.length / canvas.width, top = loudest(samples);
  for (let x = 0; x < canvas.width; x++) {
    const f = Math.floor(x * step / HOP), phone = phoneAt(f);
    const size = 42 * loudest(samples.subarray(x * step, (x + 1) * step)) / top;
    pen.fillStyle = colours.getPropertyValue(`--p${take.extra[phone][f] > NOISY ? "noise" : phone}`);
    pen.fillRect(x, 42 - size, 1, 1 + 2 * size);
  }
  wave.append(canvas);
  wave.onpointerdown = e => { player.currentTime = (e.pageX - wave.offsetLeft) / wave.clientWidth * player.duration; };
  row.append(element("button", { textContent: name, onclick: () => listen(index) }), wave);
  return row;
}

/** An invisible button over part of a waveform. Pressing it uses that recording there, wherever it was recording. */
function pieceButton({ from, to }, phone) {
  const { picks, extra, matches } = take, percent = f => `${f / picks.length * 100}%`;
  const usable = f => f >= from && f < to && extra[phone][f] < MISSING, time = f => (f * HOP / RATE).toFixed(1);
  return element("button", {
    style: `left: ${percent(from)}; width: ${percent(to - from)}`,
    title: `Use ${matches[phone].name} from ${time(from)} to ${time(to)} seconds`,
    ariaPressed: picks[from] === phone, disabled: !picks.some((_, f) => usable(f)),
    onclick: () => worker.postMessage({ picks: picks.map((pick, f) => usable(f) ? phone : pick) }),
  });
}

/** Change which version is playing without losing the place. */
function listen(choice) {
  Object.assign(player, { autoplay: !player.paused, src: sounds[choice], currentTime: player.currentTime });
  [...$("lanes").children].forEach((row, i) => { row.firstChild.ariaPressed = i === choice; });
}

const example = async (path, name) => new File([await (await fetch(`demo/${path}.m4a`)).blob()], name);
const cough = example("cough", "Cough").then(decode); // a real one
$("files").onchange = event => open([...event.target.files]).catch(report);
$("undo").onclick = () => worker.postMessage({});
$("cough").onclick = async () => worker.postMessage({ noise: await cough, at: player.currentTime });
player.ontimeupdate = () => $("desk").style.setProperty("--at", player.currentTime / player.duration || 0);
const examples = await Promise.all([..."ABC"].map(letter => example(`phone-${letter}`, `Example ${letter}`)));
if (!$("files").files.length) open(examples).catch(report); // unless someone was faster
