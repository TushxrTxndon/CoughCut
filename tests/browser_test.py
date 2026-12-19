"""Drives the real page in Chrome. Needs: pip install playwright, and Chrome. Run: python tests/browser_test.py"""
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
    chrome = tools.chromium.launch(channel="chrome")
    page = chrome.new_page()
    problems = []
    page.on("pageerror", lambda error: problems.append(str(error)))
    page.goto(f"http://127.0.0.1:{server.server_port}/")
    status, save = page.locator("#status"), page.locator("#save")
    pieces = lambda lane: page.locator(f".lane:nth-child({lane}) .wave button")
    used = lambda: [pieces(lane).evaluate_all("all => all.map(b => b.ariaPressed)") for lane in (2, 3, 4)]

    def change(press):
        """Press something, then wait until the clean take has been rebuilt."""
        before = save.get_attribute("href")
        press()
        page.wait_for_function("old => document.querySelector('#save').href !== old", arg=before, timeout=30000)

    page.wait_for_selector("#desk:not([hidden])", timeout=60000)
    check("the example opens by itself, matched and clean", status.inner_text().startswith("3 recordings matched, 0."))
    automatic = used()
    check("a phone that had not started yet cannot be chosen", pieces(4).first.is_disabled())
    free = page.locator(".lane:nth-child(2) .wave button[aria-pressed=false]:enabled").first
    change(free.click)
    check("pressing a piece uses it", used() != automatic)
    spans = pieces(2).evaluate_all("all => all.map(b => b.title.match(/from ([\\d.]+) to ([\\d.]+)/).slice(1).map(Number))")
    ringing = next(i for i, (start, end) in enumerate(spans) if start <= 13 < end)  # phone A rings from 12 to 14 seconds
    change(pieces(2).nth(ringing).click)
    check("choosing a ringing phone by hand is reported as noisy", float(status.inner_text().split(", ")[1].split("%")[0]) > 3)
    change(page.locator("#undo").click)
    check("undo brings the automatic choice back", used() == automatic)
    page.locator(".lane:nth-child(3) > button").click()
    check("pressing a name plays that phone", page.locator(".lane:nth-child(3) > button").get_attribute("aria-pressed") == "true")
    with page.expect_download() as download:
        save.click()
    path = pathlib.Path(folder) / "take.wav"
    download.value.save_as(path)
    with wave.open(str(path)) as sound:
        check("the saved file is a 22 second WAV", sound.getframerate() == 44100 and 21 < sound.getnframes() / 44100 < 23)
    demo = ROOT / "demo" / "phone-A.m4a"
    for name, files, message in [
        ("one file is not enough", [demo], "Choose 2 to 5"),
        ("a file without sound is refused", [demo, ROOT / "package.json"], "cannot read the sound in package.json"),
    ]:
        page.set_input_files("#files", files)
        page.wait_for_function("text => document.querySelector('#status').textContent.includes(text)", arg=message, timeout=15000)
        check(name, True)
    check("no errors on the page", not problems)
    quick = chrome.new_page()  # someone opens their own files before the example has arrived
    waiting = []
    quick.route("**/phone-C.m4a", lambda route: waiting.append(route))
    quick.goto(f"http://127.0.0.1:{server.server_port}/")
    quick.set_input_files("#files", [demo, ROOT / "demo" / "phone-B.m4a"])
    quick.wait_for_selector("#desk:not([hidden])", timeout=15000)
    waiting[0].continue_()
    quick.wait_for_timeout(3000)  # long enough for the example to take over, if it were going to
    check("the example never replaces your own files", quick.locator("#status").inner_text().startswith("2 recordings"))
    if len(sys.argv) > 1:  # python tests/browser_test.py picture.png
        page.set_viewport_size({"width": 1180, "height": 760})
        page.screenshot(path=sys.argv[1])
