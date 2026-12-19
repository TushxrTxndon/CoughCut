"""Drives the real page in Chrome. Needs: pip install playwright, and Chrome. Run: python tests/browser_test.py"""
import functools, http.server, pathlib, tempfile, threading, wave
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
    page = tools.chromium.launch(channel="chrome").new_page()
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

    page.click("#demo")
    page.wait_for_selector("#desk:not([hidden])", timeout=60000)
    check("the example is matched", status.inner_text() == "3 recordings matched.")
    automatic = used()
    check("a phone that had not started yet cannot be chosen", pieces(4).first.is_disabled())
    free = page.locator(".lane:nth-child(2) .wave button[aria-pressed=false]:enabled").first
    change(free.click)
    check("pressing a piece uses it", used() != automatic)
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
