"""Counts the spoken words that survive, with speech recognition, and predicts how people would rate the sound.
Run tests/test_meetings.mjs first, or tests/test_dinners.mjs. Needs: pip install faster-whisper numpy scipy
Run: python tests/test_words.py            about 12 minutes
     python tests/test_words.py dinners    about 4 minutes"""
import json, os, pathlib, re, sys, tempfile, urllib.request
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from scipy.signal import resample_poly

DINNERS = "dinners" in sys.argv
FOLDER = pathlib.Path(tempfile.gettempdir()) / ("dinner-clips" if DINNERS else "meeting-clips")
SOURCE = ("https://huggingface.co/datasets/microsoft/NOTSOFAR/resolve/main/benchmark-datasets/eval_set/"
          "240825.1_eval_full_with_GT/MTG/")
MODEL = "https://github.com/microsoft/DNS-Challenge/raw/master/DNSMOS/DNSMOS/sig_bak_ovr.onnx"  # DNSMOS P.835, by Microsoft
SCORES = [[-0.13166888, 1.60915514, -0.39604546], [-0.06766283, 1.11546468, 0.04602535]]  # its curves: background, overall
VERSIONS = ["device0", "device1", "device2", "average", "paper", "coughcut"] + ([] if DINNERS else ["before0", "before1", "before2", "clean"])
FILLERS = {"uh", "um", "mm", "hmm", "mhm", "uhm", "ah", "hm", "eh"}
model = rater = None


def words_in(text):
    return [w for w in re.sub(r"[^a-z0-9' ]", " ", text.lower().replace("-", " ")).split() if w not in FILLERS]


def start_model():
    global model, rater
    import onnxruntime
    from faster_whisper import WhisperModel
    options = onnxruntime.SessionOptions()
    options.intra_op_num_threads = 2
    rater = onnxruntime.InferenceSession(str(FOLDER / "dnsmos.onnx"), options, providers=["CPUExecutionProvider"])
    model = WhisperModel("base.en", device="cpu", compute_type="int8", cpu_threads=2)


def rate(sound):
    """Microsoft's DNSMOS guesses how listeners would score the background and the whole, from 1 to 5. It hears 9 seconds at a time."""
    size = 144160
    parts = [sound[i:i + size] for i in range(0, len(sound) - size + 1, 8 * 16000)]
    raw = [rater.run(None, {rater.get_inputs()[0].name: part[None]})[0][0] for part in parts]
    return np.mean([[np.polyval(curve, value) for curve, value in zip(SCORES, scores[1:])] for scores in raw], 0)


def recognise(job):
    meeting, version = job
    sound = resample_poly(np.fromfile(FOLDER / f"{meeting}.{version}.f32", np.float32), 160, 441).astype(np.float32)
    sound *= 0.9 / np.abs(sound).max()
    parts, _ = model.transcribe(sound, beam_size=1, language="en", condition_on_previous_text=False)
    return job, (words_in(" ".join(part.text for part in parts)), rate(sound))


def compare(spoken, heard):
    """The mistakes as (wrong word, missing word, extra word), and for each spoken word whether it was heard."""
    table = np.zeros((len(spoken) + 1, len(heard) + 1), int)
    table[:, 0], table[0] = range(len(spoken) + 1), range(len(heard) + 1)
    for i, word in enumerate(spoken, 1):
        for j, other in enumerate(heard, 1):
            table[i, j] = min(table[i - 1, j] + 1, table[i, j - 1] + 1, table[i - 1, j - 1] + (word != other))
    i, j, right, missing = len(spoken), len(heard), [False] * len(spoken), 0
    while i and j:
        if table[i, j] == table[i - 1, j - 1] + (spoken[i - 1] != heard[j - 1]):
            i, j = i - 1, j - 1
            right[i] = spoken[i] == heard[j]
        elif table[i, j] == table[i - 1, j] + 1:
            i, missing = i - 1, missing + 1
        else:
            j -= 1
    missing += i  # what is left at the start of the sentence
    extra = missing + len(heard) - len(spoken)
    return np.array([table[-1, -1] - missing - extra, missing, extra]), right


def spoken_words(meeting, info):
    """What was really said, written down by people from a microphone on every speaker: (start, end, word)."""
    if "spoken" in info:
        return [(a, b, word) for a, b, text in sorted(info["spoken"]) for word in words_in(text)]
    file = FOLDER / f"{meeting}.transcript.json"
    if not file.exists():
        urllib.request.urlretrieve(f"{SOURCE}{meeting}/gt_transcription.json", file)
    timed = [(a - info["zero"], b - info["zero"], word) for part in json.loads(file.read_text("utf-8"))
             for text, a, b in part["word_timing"] for word in words_in(text)]
    return sorted(w for w in timed if w[0] > info["from"] and w[1] < info["to"])


def average_gain(gains):
    """The average over meetings, and the range that holds 95% of the averages when meetings are drawn again at random."""
    dice = np.random.default_rng(1)
    again = [np.mean(dice.choice(gains, len(gains))) for _ in range(10000)]
    return f"{np.mean(gains):+.1%} (95% range {np.quantile(again, 0.025):+.1%} to {np.quantile(again, 0.975):+.1%})"


if __name__ == "__main__":
    meetings = sorted(file.stem for file in FOLDER.glob("S*-*.json" if DINNERS else "MTG_*.json") if "transcript" not in file.name)
    if not (FOLDER / "dnsmos.onnx").exists():
        urllib.request.urlretrieve(MODEL, FOLDER / "dnsmos.onnx")
    with ProcessPoolExecutor(max(1, os.cpu_count() // 3), initializer=start_model) as pool:
        heard = dict(pool.map(recognise, [(m, v) for m in meetings for v in VERSIONS]))
    kinds = ["device", "average", "paper", "coughcut"] + ([] if DINNERS else ["before", "clean"])
    kept, wrong, total = {}, dict.fromkeys(VERSIONS, 0), 0  # kept[kind] has one list per meeting: was each word heard?
    for meeting in meetings:
        info = json.loads((FOLDER / f"{meeting}.json").read_text())
        timed = spoken_words(meeting, info)
        total += len(timed)
        for kind in kinds:
            kept.setdefault(kind, []).append([])
        for version in VERSIONS:
            count, right = compare([w[2] for w in timed], heard[meeting, version][0])
            wrong[version] = wrong[version] + count
            for device, start, end in info["hits"]:
                if version[-1].isdigit() and int(version[-1]) != device:
                    continue  # for single devices, only look at the one beside the noise
                kept[version.rstrip("012")][-1] += [ok for (a, b, _), ok in zip(timed, right) if a < end and b > start]
    names = dict(device="one device (average of three)" if DINNERS else "the device beside the noise", average="average of all three", paper="leaving out the loud ones",
                 coughcut="CoughCut", before="that device, without the noise", clean="CoughCut, without the noise")
    print(f"{len(meetings)} {'pieces of dinners' if DINNERS else 'meetings'}, {total} spoken words" + ("" if DINNERS else f", {sum(map(len, kept['coughcut']))} of them during a noise") + "\n")
    print(f"{'':32}{'words heard' if DINNERS else 'words heard during a noise':26}   words wrong overall   background, 1 to 5   whole sound, 1 to 5")
    for kind in kinds:
        versions = [v for v in VERSIONS if v.rstrip("012") == kind]
        score = np.mean([heard[m, v][1] for m in meetings for v in versions], 0)
        best = min(wrong[v].sum() for v in versions) / total
        print(f"{names[kind]:32}{np.mean(sum(kept[kind], [])):26.1%}{best:22.1%}{score[0]:21.2f}{score[1]:22.2f}")
    print("\nThe three devices count together, except in 'words wrong overall', which takes the best of them.")
    print("\nOf 100 spoken words:              replaced   missing   added   (the three devices: their average)")
    for kind in kinds:
        share = 100 * np.mean([wrong[v] for v in VERSIONS if v.rstrip("012") == kind], 0) / total
        print(f"{names[kind]:32}{share[0]:10.1f}{share[1]:10.1f}{share[2]:8.1f}")
    for mine, other in [("coughcut", "device"), ("coughcut", "average"), ("coughcut", "paper")] + ([] if DINNERS else [("clean", "before")]):
        gains = [np.mean(ours) - np.mean(theirs) for ours, theirs in zip(kept[mine], kept[other]) if ours]
        better, worse = sum(g > 0 for g in gains), sum(g < 0 for g in gains)
        print(f"{names[mine]}, against {names[other]}: {average_gain(gains)}, better in {better} and worse in {worse}")
