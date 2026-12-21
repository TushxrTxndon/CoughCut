"""Uses the page for a long time, the way a person might, and measures what builds up. Needs: pip install playwright, and Chrome.
Run: python tests/test_endurance.py [rounds]      default 10 rounds, about 5 minutes
Each round: another example, a comparison cut off half way, a jump and play, a noise added and taken out, a saved WAV,
and every third round your own files. After each round it measures the JavaScript memory after garbage collection,
the sound URLs still alive and their bytes, and errors on the page. It checks that undo gives back exactly the same take,
that every saved file is a whole WAV, and that playing moves on. Writes evidence/endurance.json."""
import functools, hashlib, http.server, json, pathlib, platform, subprocess, sys, tempfile, threading, wave
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.stdout.reconfigure(encoding="utf-8")  # the example titles have a star
ROUNDS = int(sys.argv[1]) if len(sys.argv) > 1 else 10
COUNT_URLS = """(() => { const live = new Map(), make = URL.createObjectURL, free = URL.revokeObjectURL;
  URL.createObjectURL = o => { const u = make(o); live.set(u, o.size || 0); return u; };
  URL.revokeObjectURL = u => { live.delete(u); free(u); };
  window.__live = live; })()"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=server.serve_forever, daemon=True).start()
failures, rounds = [], []


def check(name, passed, round_no):
    if not passed:
        failures.append(f"round {round_no}: {name}")
        print("FAIL", f"round {round_no}:", name)


with sync_playwright() as tools, tempfile.TemporaryDirectory() as folder:
    browser = tools.chromium.launch(channel="chrome", args=["--js-flags=--expose-gc", "--enable-precise-memory-info"])
    page = browser.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script(COUNT_URLS)
    page.goto(f"http://127.0.0.1:{server.server_port}/")
    page.wait_for_selector("#desk:not([inert])", timeout=60000)
    save = page.locator("#save")
    examples = page.evaluate("fetch('demo/examples.json').then(r => r.json())")
    take = lambda: hashlib.sha1(page.locator(".lane:nth-child(1) canvas").evaluate("c => c.toDataURL()").encode()).hexdigest()

    def change(press):
        """Press something, then wait until the clean take has been rebuilt."""
        before = save.get_attribute("href")
        press()
        page.wait_for_function("old => document.querySelector('#save').href !== old && !document.querySelector('#desk').inert", arg=before, timeout=60000)

    def measure():
        return page.evaluate("""() => { gc(); return { heap: performance.memory.usedJSHeapSize,
            urls: window.__live.size, bytes: [...window.__live.values()].reduce((a, b) => a + b, 0),
            phones: document.querySelectorAll('.lane').length - 1 }; }""")

    for r in range(1, ROUNDS + 1):
        example = examples[r % len(examples)]
        change(lambda: page.select_option("#example", index=r % len(examples)))
        check(f"{example['title']}: one lane per phone", measure()["phones"] == len(example["files"]), r)
        page.locator("#hear").click()  # a comparison, cut off half way
        page.wait_for_function("() => { const c = document.querySelector('#comparison'); return !c.paused && c.currentTime > 0.3; }", timeout=15000)
        page.locator("#player").evaluate("p => { document.querySelector('#comparison').pause(); p.currentTime = 1; return p.play(); }")
        page.wait_for_timeout(700)
        check("playing moves on after a jump", page.locator("#player").evaluate("p => { p.pause(); return p.currentTime; }") > 1.3, r)
        before = take()
        page.select_option("#noise", ["cough", "sneeze", "baby", "dog", "alarm"][r % 5])
        page.locator("#player").evaluate("p => { p.currentTime = Math.min(3, p.duration / 2); }")
        change(page.locator("#ruin").click)
        check("adding a noise changes the take", take() != before, r)
        change(page.locator("#undo").click)
        check("undo gives back exactly the same take", take() == before, r)
        with page.expect_download() as download:
            save.click()
        path = pathlib.Path(folder) / f"take-{r}.wav"
        download.value.save_as(path)
        seconds = page.locator("#player").evaluate("p => p.duration")
        with wave.open(str(path)) as sound:
            check("the saved file is a whole WAV of the take", sound.getframerate() == 44100 and abs(sound.getnframes() / 44100 - seconds) < 0.05, r)
        if r % 3 == 0:  # your own files
            change(lambda: page.set_input_files("#files", [ROOT / "demo" / f"room-{k}.m4a" for k in "ABC"]))
            check("your own files: three phones, matched", measure()["phones"] == 3 and "matched" in page.locator("#status").inner_text(), r)
        m = measure()
        check("sound URLs are freed: at most one per lane and one comparison", m["urls"] <= m["phones"] + 2, r)
        rounds.append({"round": r, "example": example["title"], "ownFiles": r % 3 == 0, **m})
        print(f"round {r:2}: {m['heap'] / 1e6:6.1f} MB JavaScript, {m['urls']} sound URLs alive ({m['bytes'] / 1e6:.1f} MB), {len(errors)} errors")
    version = browser.version
    browser.close()

first, last = rounds[: len(rounds) // 3], rounds[-(len(rounds) // 3):]
heap_first, heap_last = sum(x["heap"] for x in first) / len(first), sum(x["heap"] for x in last) / len(last)
if heap_last > heap_first * 1.5 + 5e6:
    failures.append(f"memory grows: {heap_first / 1e6:.1f} MB in the first rounds, {heap_last / 1e6:.1f} MB in the last")
failures += [f"error on the page: {e}" for e in errors]
try:
    revision = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True).stdout.strip()
except OSError:
    revision = None
(ROOT / "evidence").mkdir(exist_ok=True)
(ROOT / "evidence" / "endurance.json").write_text(json.dumps({
    "revision": revision, "environment": {"browser": f"Chrome {version}", "os": platform.platform(), "python": platform.python_version()},
    "parameters": {"rounds": ROUNDS}, "memoryFirstRounds": round(heap_first), "memoryLastRounds": round(heap_last),
    "rounds": rounds, "failures": failures}, indent=1) + "\n")
print(f"\n{'PASS' if not failures else 'FAIL'}: {ROUNDS} rounds, JavaScript memory {heap_first / 1e6:.1f} MB at first and {heap_last / 1e6:.1f} MB at the end. evidence/endurance.json")
sys.exit(1 if failures else 0)
