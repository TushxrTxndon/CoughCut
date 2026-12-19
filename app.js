import { MISSING } from "./repair.js";
import { HOP, RATE } from "./spectrum.js";
import { loudest, toWav } from "./wav.js";

const $ = id => document.getElementById(id), player = $("player"), worker = new Worker("worker.js", { type: "module" });
const PIECE = 128; // frames in the longest piece that one press replaces, about 3 seconds
const NOISY = 5; // decibels from normal that are shown as noise
let take, automatic, pieces, sounds;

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
  try {
    if (files.length < 2 || files.length > 5) throw new Error("Choose 2 to 5 recordings of the same moment.");
    worker.postMessage({ clips: await Promise.all(files.map(decode)) });
  } catch (error) {
    $("status").textContent = error.message;
  }
}

worker.onmessage = ({ data }) => {
  if (data.error) return $("status").textContent = data.error;
  take = { ...take, ...data };
  if (data.tracks) {
    automatic = data.picks;
    const starts = [...automatic.keys()].filter(f => f % PIECE === 0 || automatic[f] !== automatic[f - 1]);
    pieces = starts.map((from, i) => ({ from, to: starts[i + 1] ?? automatic.length }));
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

const element = (tag, textContent = "", className = "") =>
  Object.assign(document.createElement(tag), { textContent, className });

function phoneLane(samples, phone) {
  const { name, offset, drift } = take.matches[phone], row = lane(phone + 1, name, samples, () => phone);
  const start = ((-offset - take.start) / RATE).toFixed(2), clock = (drift * 1e6).toFixed(0);
  row.style.setProperty("--own", `var(--p${phone})`);
  row.firstChild.append(element("small", `starts at ${start} s, clock ${clock} ppm`));
  row.lastChild.append(...pieces.map(piece => pieceButton(piece, phone)));
  return row;
}

/** One version of the sound: a button to hear it, and its waveform in the colour of the phone it came from. */
function lane(index, name, samples, phoneAt) {
  const row = element("div", "", "lane"), wave = element("div", "", "wave"), canvas = element("canvas"), width = 1000;
  Object.assign(canvas, { width, height: 84 });
  const pen = canvas.getContext("2d"), colours = getComputedStyle(document.body), step = samples.length / width;
  const peaks = Array.from({ length: width }, (_, x) => loudest(samples.subarray(x * step, (x + 1) * step)));
  const top = Math.max(...peaks);
  peaks.forEach((peak, x) => {
    const size = 42 * peak / top, f = Math.floor(x * step / HOP), phone = phoneAt(f);
    pen.fillStyle = colours.getPropertyValue(`--p${take.extra[phone][f] > NOISY ? "noise" : phone}`);
    pen.fillRect(x, 42 - size, 1, 1 + 2 * size);
  });
  wave.append(canvas);
  row.append(Object.assign(element("button", name), { onclick: () => listen(index) }), wave);
  return row;
}

/** An invisible button over part of a waveform. Pressing it uses that recording there, wherever it was recording. */
function pieceButton({ from, to }, phone) {
  const button = element("button"), percent = f => `${f / take.picks.length * 100}%`;
  const time = f => (f * HOP / RATE).toFixed(1), usable = f => f >= from && f < to && take.extra[phone][f] < MISSING;
  Object.assign(button.style, { left: percent(from), width: percent(to - from) });
  button.title = `Use ${take.matches[phone].name} from ${time(from)} to ${time(to)} seconds`;
  button.ariaPressed = take.picks[from] === phone;
  button.disabled = !take.picks.some((_, f) => usable(f));
  button.onclick = () => worker.postMessage({ picks: take.picks.map((pick, f) => usable(f) ? phone : pick) });
  return button;
}

/** Change which version is playing without losing the place. */
function listen(choice) {
  const at = player.currentTime, playing = !player.paused;
  player.src = sounds[choice];
  player.currentTime = at;
  if (playing) player.play();
  [...$("lanes").children].forEach((row, i) => { row.firstChild.ariaPressed = i === choice; });
}

const example = async letter => new File([await (await fetch(`demo/phone-${letter}.m4a`)).blob()], `Example ${letter}`);
$("files").onchange = event => open([...event.target.files]);
$("undo").onclick = () => worker.postMessage({ picks: automatic });
player.ontimeupdate = () => $("desk").style.setProperty("--at", player.currentTime / player.duration || 0);
const examples = await Promise.all(["A", "B", "C"].map(example));
if (!$("files").files.length) open(examples); // unless someone was faster
