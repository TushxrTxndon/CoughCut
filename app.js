import { HOP, MISSING, NOISY, RATE } from "./spectrum.js";
import { loudest, toWav } from "./wav.js";

const $ = id => document.getElementById(id), player = $("player"), worker = new Worker("worker.js", { type: "module" });
const SECONDS = 4; // how long each half of a comparison lasts
let take, sounds, back; // during a comparison, back is the moment where it started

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
  take = data;
  const noisy = 100 * take.picks.filter((pick, f) => take.extra[pick][f] > NOISY).length / take.picks.length;
  $("status").textContent = `${take.tracks.length} phones matched. Noise stands out ${noisy.toFixed(1)}% of the time.`;
  sounds?.forEach(URL.revokeObjectURL);
  sounds = [take.result, ...take.tracks].map(samples => URL.createObjectURL(toWav(samples)));
  $("save").href = sounds[0];
  $("desk").hidden = false;
  const phones = take.matches.map(({ name, offset }, i) =>
    lane(i + 1, `${name}, starts at ${((-offset - take.start) / RATE).toFixed(2)} s`, take.tracks[i], () => i));
  $("lanes").replaceChildren(lane(0, "Clean take", take.result, f => take.picks[f]), ...phones);
  listen(0);
};

const element = (tag, properties) => Object.assign(document.createElement(tag), properties);

/** One version of the sound: a button to hear it, and its waveform in the colour of the phone it came from. */
function lane(index, name, samples, phoneAt) {
  const row = element("div", { className: "lane" }), wave = element("div", { className: "wave" });
  const canvas = element("canvas", { width: 1000, height: 84, style: "height: 84px" }), pen = canvas.getContext("2d");
  const colours = getComputedStyle(document.body), step = samples.length / canvas.width, top = loudest(samples);
  for (let x = 0; x < canvas.width; x++) {
    const f = Math.floor(x * step / HOP), phone = phoneAt(f);
    const size = 42 * loudest(samples.subarray(x * step, (x + 1) * step)) / top;
    pen.fillStyle = colours.getPropertyValue(`--p${take.extra[phone][f] > NOISY ? "noise" : phone}`);
    pen.fillRect(x, 42 - size, 1, 1 + 2 * size);
  }
  wave.append(canvas);
  wave.onpointerdown = e => { player.currentTime = (e.pageX - wave.offsetLeft) / wave.clientWidth * player.duration; };
  row.style.setProperty("--own", `var(--p${index - 1}, var(--ink))`);
  row.append(element("button", { textContent: name, onclick: () => listen(index) }), wave);
  return row;
}

/** Change which version is playing without losing the place. */
function listen(choice, at = player.currentTime, again) {
  back = again;
  Object.assign(player, { autoplay: !player.paused, src: sounds[choice], currentTime: at });
  [...$("lanes").children].forEach((row, i) => { row.firstChild.ariaPressed = i === choice; });
}

const example = async (path, name) => new File([await (await fetch(`demo/${path}.m4a`)).blob()], name);
const cough = example("cough", "Cough").then(decode); // a real one
$("files").onchange = event => open([...event.target.files]).catch(report);
$("hear").onclick = () => { // plays the phone with the loudest noise in the next few seconds, then the clean take
  const at = player.currentTime, part = row => row.subarray(at * RATE / HOP, (at + SECONDS) * RATE / HOP);
  const peaks = take.extra.map(row => Math.max(...part(row).filter(level => level < MISSING)));
  listen(peaks.indexOf(Math.max(...peaks)) + 1, at, at);
  player.play();
};
$("cough").onclick = async () => worker.postMessage({ noise: await cough, at: player.currentTime });
player.ontimeupdate = () => {
  $("desk").style.setProperty("--at", player.currentTime / player.duration || 0);
  if (player.currentTime > back + SECONDS) listen(0, back);
};
const examples = await Promise.all([..."ABC"].map(letter => example(`phone-${letter}`, `Example ${letter}`)));
if (!$("files").files.length) open(examples).catch(report); // unless someone was faster
