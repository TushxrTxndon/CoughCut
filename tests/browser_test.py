"""Drives the real page. Needs: pip install playwright. Run: python tests/browser_test.py [chrome | firefox | webkit]
Chrome must be installed. For the others, first run: playwright install firefox webkit"""
import functools, http.server, pathlib, sys, tempfile, threading, wave
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def check(name, passed):
    print("ok  " if passed else "FAIL", name)
    if not passed:
        raise SystemExit(1)


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=server.serve_forever, daemon=True).start()
with sync_playwright() as tools, tempfile.TemporaryDirectory() as folder:
    name = sys.argv[1] if len(sys.argv) > 1 else "chrome"
    browser = tools.chromium.launch(channel="chrome") if name == "chrome" else getattr(tools, name).launch()
    page = browser.new_page()
    problems = []
    page.on("pageerror", lambda error: problems.append(str(error)))
    page.goto(f"http://127.0.0.1:{server.server_port}/")
    status, save = page.locator("#status"), page.locator("#save")
    noise_left = lambda: float(status.inner_text().split("Still noisy: ")[1].split(" ")[0])
    label = lambda: page.locator("#hear").inner_text()
    wait_for = lambda test: page.wait_for_function("() => { const p = document.querySelector('#player'), label = document.querySelector('#hear').textContent; return " + test + "; }", timeout=15000)
    playing = lambda: page.evaluate("[...document.querySelectorAll('.lane > button')].findIndex(b => b.ariaPressed === 'true')")
    now = lambda: page.locator("#player").evaluate("player => player.currentTime")
    COLOURS = {(11, 122, 117): 1, (199, 119, 0): 2, (112, 72, 182): 3, (217, 45, 32): "noise"}

    def phone_at(seconds):
        """Which recording the clean take uses at this moment: 1, 2 or 3, from the colour of its waveform."""
        pixel = "(c, x) => [...c.getContext('2d').getImageData(x * c.width, 42, 1, 1).data.slice(0, 3)]"
        return COLOURS[tuple(page.locator(".lane:nth-child(1) canvas").evaluate(pixel, seconds / 19.3))]

    def change(press):
        """Press something, then wait until the clean take has been rebuilt."""
        before = save.get_attribute("href")
        press()
        page.wait_for_function("old => document.querySelector('#save').href !== old", arg=before, timeout=30000)

    page.wait_for_selector("#desk:not([hidden])", timeout=60000)
    check("the example opens by itself, matched and clean", status.inner_text().startswith("3 phones matched. Noises left out: 6. ") and noise_left() < 0.6)
    check("it starts just before the word that the cough changed", now() == 1 and label() == "▶ Hear before and after")
    check("the take leaves the phone with the cough", phone_at(1) == 1 and phone_at(2.3) == 3 and phone_at(5) == 1)
    page.locator("#hear").click()
    check("hearing the difference starts with the phone that has the cough", playing() == 1)
    wait_for("label === 'After…' && !p.paused && p.currentTime > 1 && p.currentTime < 4")
    check("and then plays the same seconds of the clean take", playing() == 0)
    wait_for("label === '▶ Hear again' && p.paused")
    check("then it stops, ready to play them again", abs(now() - 1) < 0.1)
    wait_for("p.duration > 0")
    page.locator("#player").evaluate("player => { player.currentTime = player.duration - 0.5; player.play(); }")
    wait_for("p.ended")
    page.locator("#hear").click()
    wait_for("label === 'After…' && !p.paused && p.currentTime > 15")
    check("it also works when the recording has ended", playing() == 0)
    page.locator("#hear").click()
    wait_for("label === 'Before…' && !p.paused && p.duration > 0")
    page.locator("#player").evaluate("player => { player.pause(); player.currentTime = player.duration; }")  # as when a slow browser is late
    wait_for("label === 'After…' && !p.paused")
    check("the clean take follows, even if the browser notices the end too late", playing() == 0)
    page.locator("#player").evaluate("player => { player.pause(); player.currentTime = 0; }")
    page.wait_for_timeout(500)  # the line that shows the place is now on the left, and must not be in the way
    page.locator(".lane:nth-child(1) canvas").click(position={"x": 400, "y": 20})
    seconds = now()
    check("pressing a waveform moves the player there", 5 < seconds < 15)
    ruined = phone_at(seconds + 0.1)
    change(page.locator("#cough").click)
    check("after a cough beside the phone in use, another phone is used", phone_at(seconds + 0.1) not in (ruined, "noise") and noise_left() < 0.8)
    page.locator(".lane:nth-child(3) > button").click()
    check("pressing a name plays that phone", playing() == 2)
    with page.expect_download() as download:
        save.click()
    path = pathlib.Path(folder) / "take.wav"
    download.value.save_as(path)
    with wave.open(str(path)) as sound:
        check("the saved file is a 19 second WAV", sound.getframerate() == 44100 and 18.5 < sound.getnframes() / 44100 < 20)
    demo = ROOT / "demo" / "phone-A.m4a"
    for name, files, message in [
        ("one file is not enough", [demo], "Choose 2 to 5"),
        ("a file without sound is refused", [demo, ROOT / "package.json"], "seconds of sound in package.json"),
    ]:
        page.set_input_files("#files", files)
        page.wait_for_function("text => document.querySelector('#status').textContent.includes(text)", arg=message, timeout=15000)
        check(name, True)
    check("no errors on the page", not problems)
    quick = browser.new_page()  # someone opens their own files before the example has arrived
    waiting = []
    quick.route("**/phone-C.m4a", lambda route: waiting.append(route))
    quick.goto(f"http://127.0.0.1:{server.server_port}/")
    quick.set_input_files("#files", [demo, ROOT / "demo" / "phone-B.m4a"])
    quick.wait_for_selector("#desk:not([hidden])", timeout=15000)
    waiting[0].continue_()
    quick.wait_for_timeout(3000)  # long enough for the example to take over, if it were going to
    check("the example never replaces your own files", quick.locator("#status").inner_text().startswith("2 phones"))
    check("your own recordings start at the biggest repair", quick.locator("#hear").inner_text() == "▶ Hear the biggest repair")
