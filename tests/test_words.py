"""Counts the spoken words that survive, with speech recognition. Run tests/test_meetings.mjs first.
Needs: pip install faster-whisper numpy scipy. Run: python tests/test_words.py      It takes about 8 minutes."""
import json, os, pathlib, re, tempfile, urllib.request
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from scipy.signal import resample_poly

FOLDER = pathlib.Path(os.environ.get("CLIPS", pathlib.Path(tempfile.gettempdir()) / "meeting-clips"))
SOURCE = ("https://huggingface.co/datasets/microsoft/NOTSOFAR/resolve/main/benchmark-datasets/eval_set/"
          "240825.1_eval_full_with_GT/MTG/")
VERSIONS = ["before0", "before1", "before2", "device0", "device1", "device2", "average", "coughcut"]
FILLERS = {"uh", "um", "mm", "hmm", "mhm", "uhm", "ah", "hm", "eh"}
model = None


def words_in(text):
    return [w for w in re.sub(r"[^a-z0-9' ]", " ", text.lower().replace("-", " ")).split() if w not in FILLERS]


def start_model():
    global model
    from faster_whisper import WhisperModel
    model = WhisperModel("base.en", device="cpu", compute_type="int8", cpu_threads=2)


def recognise(job):
    meeting, version = job
    sound = resample_poly(np.fromfile(FOLDER / f"{meeting}.{version}.f32", np.float32), 160, 441).astype(np.float32)
    parts, _ = model.transcribe(sound / np.abs(sound).max() * 0.9, beam_size=1, language="en", condition_on_previous_text=False)
    return job, words_in(" ".join(part.text for part in parts))


def compare(spoken, heard):
    """The number of mistakes (edit distance), and for each spoken word whether it was heard."""
    table = np.zeros((len(spoken) + 1, len(heard) + 1), int)
    table[:, 0], table[0] = range(len(spoken) + 1), range(len(heard) + 1)
    for i, word in enumerate(spoken, 1):
        for j, other in enumerate(heard, 1):
            table[i, j] = min(table[i - 1, j] + 1, table[i, j - 1] + 1, table[i - 1, j - 1] + (word != other))
    i, j, right = len(spoken), len(heard), [False] * len(spoken)
    while i and j:
        if table[i, j] == table[i - 1, j - 1] + (spoken[i - 1] != heard[j - 1]):
            i, j = i - 1, j - 1
            right[i] = spoken[i] == heard[j]
        elif table[i, j] == table[i - 1, j] + 1:
            i -= 1
        else:
            j -= 1
    return table[-1, -1], right


def spoken_words(meeting, info):
    """What was really said, written down by people from a microphone on every speaker: (start, end, word)."""
    file = FOLDER / f"{meeting}.transcript.json"
    if not file.exists():
        urllib.request.urlretrieve(f"{SOURCE}{meeting}/gt_transcription.json", file)
    timed = [(a - info["zero"], b - info["zero"], word) for part in json.loads(file.read_text("utf-8"))
             for text, a, b in part["word_timing"] for word in words_in(text)]
    return sorted(w for w in timed if w[0] > info["from"] and w[1] < info["to"])


if __name__ == "__main__":
    meetings = sorted(file.stem for file in FOLDER.glob("MTG_*.json") if "transcript" not in file.name)
    with ProcessPoolExecutor(max(1, os.cpu_count() // 3), initializer=start_model) as pool:
        heard = dict(pool.map(recognise, [(m, v) for m in meetings for v in VERSIONS]))
    mistakes, kept, total = dict.fromkeys(VERSIONS, 0), {}, 0
    for meeting in meetings:
        info = json.loads((FOLDER / f"{meeting}.json").read_text())
        timed = spoken_words(meeting, info)
        total += len(timed)
        for version in VERSIONS:
            count, right = compare([w[2] for w in timed], heard[meeting, version])
            mistakes[version] += count
            for device, start, end in info["hits"]:
                if version[-1].isdigit() and int(version[-1]) != device:
                    continue  # for single devices, only look at the one beside the noise
                during = [ok for (a, b, _), ok in zip(timed, right) if a < end and b > start]
                kept.setdefault(version.rstrip("012"), []).extend(during)
    print(f"{len(meetings)} meetings, {total} spoken words. Words heard correctly while a noise sounds beside one device:")
    names = dict(device="that device alone", average="average of all three", coughcut="CoughCut", before="that device, without the noise")
    for version, name in names.items():
        print(f"  {name:32}{np.mean(kept[version]):6.1%}   of {len(kept[version])}")
    print("Word error rate over the whole time:")
    print(f"  {'best single device':32}{min(mistakes[f'device{i}'] for i in range(3)) / total:6.1%}")
    for version in ("average", "coughcut"):
        print(f"  {names[version]:32}{mistakes[version] / total:6.1%}")
    print(f"  {'best single device, no noise':32}{min(mistakes[f'before{i}'] for i in range(3)) / total:6.1%}")
