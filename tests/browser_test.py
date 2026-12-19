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
    pieces = lambda lane: page.locator(f".lane:nth-child({lane}) .wave button")
    used = lambda: [pieces(lane).evaluate_all("all => all.map(b => b.ariaPressed)") for lane in (2, 3, 4)]

    noise_left = lambda: float(status.inner_text().split(", ")[1].split("%")[0])

    def piece_at(lane, seconds):
        """The number of the piece of a recording that covers this moment."""
        spans = pieces(lane).evaluate_all("all => all.map(b => b.title.match(/from ([\\d.]+) to ([\\d.]+)/).slice(1).map(Number))")
        return next(i for i, (start, end) in enumerate(spans) if start <= seconds < end)

    def phone_at(seconds):
        return next(lane for lane in (2, 3, 4) if used()[lane - 2][piece_at(lane, seconds)] == "true")

    def change(press):
        """Press something, then wait until the clean take has been rebuilt."""
        before = save.get_attribute("href")
        press()
        page.wait_for_function("old => document.querySelector('#save').href !== old", arg=before, timeout=30000)

    page.wait_for_selector("#desk:not([hidden])", timeout=60000)
    check("the example opens by itself, matched and clean", status.inner_text().startswith("3 recordings matched, ") and noise_left() < 3)
    automatic = used()
    change(lambda: pieces(4).first.click(delay=200))  # recording C starts after 0.9 seconds, in the middle of this piece
    pixel = "(c, x) => [...c.getContext('2d').getImageData(x * c.width, 42, 1, 1).data.slice(0, 3)]"
    colours = [page.locator(".lane:nth-child(1) canvas").evaluate(pixel, seconds / 19.3) for seconds in (0.5, 1.15)]
    check("a phone is only used from where it was recording, also when chosen by hand", colours == [[11, 122, 117], [112, 72, 182]])
    change(page.locator("#undo").click)
    change(lambda: pieces(2).nth(piece_at(2, 3)).click(delay=200))  # a finger stays down for a moment, while the line moves under it
    check("pressing a piece uses it", used() != automatic)
    change(lambda: pieces(4).nth(piece_at(4, 8.2)).click(delay=200))  # an alarm rings beside recording C from 7.5 to 9 seconds
    check("choosing a ringing phone by hand is reported as noisy", noise_left() > 3)
    change(page.locator("#undo").click)
    check("the automatic choice comes back", used() == automatic)
    page.locator(".lane:nth-child(1) .wave").click(position={"x": 400, "y": 20})
    seconds = page.locator("#player").evaluate("player => player.currentTime")
    check("pressing a waveform moves the player there", 5 < seconds < 15)
    ruined = phone_at(seconds + 0.1)
    change(page.locator("#cough").click)
    check("after a cough beside the phone in use, another phone is used", phone_at(seconds + 0.1) != ruined and noise_left() < 4)
    page.locator(".lane:nth-child(3) > button").click()
    check("pressing a name plays that phone", page.locator(".lane:nth-child(3) > button").get_attribute("aria-pressed") == "true")
    with page.expect_download() as download:
        save.click()
    path = pathlib.Path(folder) / "take.wav"
    download.value.save_as(path)
    with wave.open(str(path)) as sound:
        check("the saved file is a 19 second WAV", sound.getframerate() == 44100 and 18.5 < sound.getnframes() / 44100 < 20)
    demo = ROOT / "demo" / "phone-A.m4a"
    for name, files, message in [
        ("one file is not enough", [demo], "Choose 2 to 5"),
        ("a file without sound is refused", [demo, ROOT / "package.json"], "cannot read the sound in package.json"),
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
    check("the example never replaces your own files", quick.locator("#status").inner_text().startswith("2 recordings"))
