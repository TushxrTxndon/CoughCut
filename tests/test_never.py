"""Does the cough in the example really change the meaning? Three speech recognisers listen to phone A and to the clean take, each with
12 settings, and this counts which word they hear after "robots will". What was said is "never".
Needs: ffmpeg, Node.js and pip install faster-whisper numpy. Run: python tests/test_never.py      It takes about 3 minutes."""
import collections, itertools, pathlib, subprocess
import numpy as np
from faster_whisper import WhisperModel

ROOT = pathlib.Path(__file__).parent.parent
REPAIR = """
import { execFileSync } from "node:child_process";
import { writeSync } from "node:fs";
import { lineUp } from "./align.js";
import { choose, compare, tone } from "./repair.js";
import { splice } from "./spectrum.js";
const read = file => new Float32Array(new Uint8Array(execFileSync("ffmpeg",
  ["-v", "error", "-i", file, "-ac", "1", "-ar", "44100", "-f", "f32le", "-"], { maxBuffer: 1e9 })).buffer);
const take = compare(lineUp(["A", "B", "C"].map(name => ({ name, samples: read(`demo/phone-${name}.m4a`) })))), picks = choose(take);
const bytes = new Uint8Array(splice(take.tracks, picks, tone(take, picks), take).buffer);
for (let at = 0; at < bytes.length;) at += writeSync(1, bytes, at);
"""


def sound(*source, data=None):
    out = subprocess.run(["ffmpeg", "-v", "error", *source, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], input=data, capture_output=True, check=True)
    return np.frombuffer(out.stdout, np.float32)


repaired = subprocess.run(["node", "--input-type=module", "-e", REPAIR], cwd=ROOT, capture_output=True, check=True).stdout
sounds = {"phone A": sound("-i", str(ROOT / "demo/phone-A.m4a")), "clean take": sound("-f", "f32le", "-ar", "44100", "-ac", "1", "-i", "-", data=repaired)}
heard = {name: collections.Counter() for name in sounds}
for model in ("tiny.en", "base.en", "small.en"):
    recogniser = WhisperModel(model, device="cpu", compute_type="int8")
    for name, samples in sounds.items():
        for seconds, volume, beam in itertools.product((6, 12, 19.3), (0.3, 1), (1, 5)):
            parts, _ = recogniser.transcribe(samples[:int(seconds * 16000)] * volume, beam_size=beam, language="en", temperature=0)
            after = " ".join(part.text for part in parts).lower().split("robots will ")[-1].split()
            heard[name][after[0].strip(".,") if after else "nothing"] += 1
for name, words in heard.items():
    print(f"{name:12}" + ", ".join(f'"{word}" {count} times' for word, count in words.most_common()))
