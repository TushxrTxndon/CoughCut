"""Drives the real page. Needs: pip install playwright. Run: python tests/browser_test.py [chrome | firefox | webkit]
Chrome must be installed. For the others, first run: playwright install firefox webkit"""
import functools, http.server, pathlib, sys, tempfile, threading, wave
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.stdout.reconfigure(encoding="utf-8")  # the example titles have a star, which a Windows console cannot print otherwise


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
    wait_for = lambda test: page.wait_for_function("() => { const p = document.querySelector('#player'), c = document.querySelector('#comparison'); return " + test + "; }", timeout=15000)
    playing = lambda: page.evaluate("[...document.querySelectorAll('.lane > button')].findIndex(b => b.ariaPressed === 'true')")
    now = lambda: page.locator("#player").evaluate("player => player.currentTime")
    COLOURS = {(11, 122, 117): 1, (199, 119, 0): 2, (112, 72, 182): 3, (217, 45, 32): "noise"}

    def phone_at(seconds, lane=1):
        """Which recording the clean take uses at this moment: 1, 2 or 3, from the colour of its waveform. Other lanes show "noise" or not."""
        pixel = "(c, x) => [...c.getContext('2d').getImageData(x * c.width, 42, 1, 1).data.slice(0, 3)]"
        return COLOURS[tuple(page.locator(f".lane:nth-child({lane}) canvas").evaluate(pixel, seconds / 19.3))]

    phones_near = lambda seconds: {phone_at(seconds + k / 20) for k in range(-3, 4)} - {"noise"}  # some moments there can still be red
    playhead = lambda: float(page.evaluate("document.querySelector('#lanes').style.getPropertyValue('--at')").rstrip("%")) / 100 * 19.3

    def noise_left():
        """The share of the clean take that is drawn in red."""
        return page.locator(".lane:nth-child(1) canvas").evaluate("""c => { const { data } = c.getContext("2d").getImageData(0, 42, c.width, 1);
            return data.filter((v, i) => i % 4 === 0 && v === 217 && data[i + 1] === 45).length / c.width; }""")

    def compared(second):
        """The two halves of the comparison, as the lanes that they were taken from at this second."""
        page.locator("#hear").click()
        sound = page.locator("#comparison").get_attribute("src")
        lanes = []
        for number in range(1, 5):
            page.locator(f".lane:nth-child({number}) > button").click()
            lanes.append(page.locator("#player").get_attribute("src"))
        return page.evaluate("""async ([sound, lanes, second]) => {
            const read = async url => new Int16Array((await (await fetch(url)).arrayBuffer()).slice(44));
            const both = await read(sound), half = both.length / 2, all = await Promise.all(lanes.map(read)), from = Math.floor(second * 44100);
            const alike = (a, b) => { let ab = 0, aa = 0, bb = 0; a.forEach((v, i) => { ab += v * b[i]; aa += v * v; bb += b[i] * b[i]; }); return ab / Math.sqrt(aa * bb); };
            return [0, 1].map(k => { // the lane that is most alike, as the place can be one sample off
                const scores = all.map(lane => alike(both.subarray(k * half, (k + 1) * half), lane.subarray(from, from + half)));
                return Math.max(...scores) > 0.99 ? scores.indexOf(Math.max(...scores)) : -1; });
        }""", [sound, lanes, second])

    def change(press):
        """Press something, then wait until the clean take has been rebuilt."""
        before = save.get_attribute("href")
        press()
        page.wait_for_function("old => document.querySelector('#save').href !== old", arg=before, timeout=30000)

    page.wait_for_selector("#desk:not([inert])", timeout=60000)
    check("the example opens by itself, matched and clean", status.inner_text().startswith("3 phones matched. Can you hear it? “Robots will ___ be able") and noise_left() < 0.03)
    check("it starts just before the word that the cough changed", now() == 0)
    check("the take leaves the phone with the cough", phone_at(1) == 1 and phone_at(2.3) == 3 and phone_at(5) == 1)
    page.locator("#hear").click()
    wait_for("!c.paused && c.currentTime > 0.3")
    check("while the noisy phone plays, its name is marked and the word stays hidden", playing() == 1 and "___" in status.inner_text())
    wait_for("!c.paused && c.currentTime > 4.3")
    check("then the clean take is marked", playing() == 0 and "___" in status.inner_text())
    check("the playhead runs over the same seconds again", 0.2 < playhead() < 2)
    wait_for("c.ended")
    page.wait_for_timeout(300)
    check("the word appears when both have been heard", "Robots will never be able" in status.inner_text())
    check("that was four seconds of each", 7.9 < page.locator("#comparison").evaluate("c => c.duration") < 8.1)
    check("before is the phone with the cough, after is the clean take", compared(0) == [1, 0])
    page.locator("#hear").click()
    wait_for("!c.paused")
    page.locator("#player").evaluate("player => player.play()")
    wait_for("c.paused && !p.paused")
    check("the player and the comparison never sound together", True)
    page.locator("#player").evaluate("player => { player.pause(); player.currentTime = player.duration; }")
    page.locator(".lane:nth-child(1) > button").click()
    wait_for("p.duration > 0")
    page.locator("#player").evaluate("player => { player.currentTime = player.duration; }")
    check("near the end it plays the last four seconds", compared(page.evaluate("document.querySelector('#player').duration") - 4)[1] == 0)
    page.locator(".lane:nth-child(1) > button").click()
    wait_for("p.duration > 0")
    page.locator("#player").evaluate("player => { player.pause(); player.currentTime = 0; }")
    page.locator(".lane:nth-child(1) canvas").click(position={"x": 400, "y": 20})
    seconds = now()
    check("pressing a waveform moves the player there", 5 < seconds < 15)
    page.wait_for_timeout(200)
    check("and the playhead too", abs(playhead() - seconds) < 0.1)
    page.locator(".lane:nth-child(3) canvas").click(position={"x": 400, "y": 20})
    check("and plays the recording that it belongs to", playing() == 2 and abs(now() - seconds) < 0.1)
    page.locator(".lane:nth-child(1) > button").click()
    heard = seconds + 0.5  # when each of the sounds has become loud
    ruined = phone_at(heard)
    noises = page.locator("#noise option").all_inner_texts()
    for noise in noises:
        page.select_option("#noise", noise.strip())
        change(page.locator("#ruin").click)
        check(f"after this sound on the clean take, another phone is used: {noise.strip()}", phone_at(heard) not in (ruined, "noise") and noise_left() < 0.04)
        change(page.locator("#undo").click)
        check("and it can be taken out again", phone_at(heard) == ruined)
    check("that was five kinds of sounds", len(noises) == 5)
    page.select_option("#noise", "cough")
    change(page.locator("#ruin").click)
    second = phones_near(heard)
    change(page.locator("#ruin").click)
    check("after two coughs at one place, the third phone is used", len(second) == 1 and {ruined} | second | phones_near(heard) == {1, 2, 3}
          and len(phones_near(heard)) == 1)
    change(page.locator("#ruin").click)
    check("after three, there is a moment where every phone is red",
          any(all(phone_at(seconds + k / 20, lane) == "noise" for lane in (2, 3, 4)) for k in range(4, 14)))
    change(page.locator("#undo").click)
    for lane in (2, 3, 4):
        page.locator(f".lane:nth-child({lane}) > button").click()
        clean = [other for other in (2, 3, 4) if phone_at(heard, other) != "noise"]
        change(page.locator("#ruin").click)
        check(f"a cough beside phone {lane - 1} lands on that phone only, and it stays chosen",
              [other for other in clean if phone_at(heard, other) == "noise"] == [lane] and playing() == lane - 1)
        change(page.locator("#undo").click)
        check("also after taking it out", playing() == lane - 1 and phone_at(heard, lane) != "noise")
    page.locator(".lane:nth-child(3) > button").click()
    check("pressing a name plays that phone", playing() == 2)
    with page.expect_download() as download:
        save.click()
    path = pathlib.Path(folder) / "take.wav"
    download.value.save_as(path)
    check("the saved file has a name", download.value.suggested_filename == "clean-take.wav")
    with wave.open(str(path)) as sound:
        check("the saved file is a 19 second WAV", sound.getframerate() == 44100 and 18.5 < sound.getnframes() / 44100 < 20)
    demo = ROOT / "demo" / "phone-A.m4a"
    for name, files, message in [
        ("one file is not enough", [demo], "Choose 2 to 5"),
        ("a file without sound is refused", [demo, ROOT / "package.json"], "4-300 s of sound in package.json"),
    ]:
        page.set_input_files("#files", files)
        page.wait_for_function("text => document.querySelector('#status').textContent.includes(text)", arg=message, timeout=15000)
        check(name, True)
        check("nothing of the last recordings can be pressed or saved then", page.locator("#desk").get_attribute("inert") is not None)
    for title, phone, word in [("Meeting: a crying baby, a barking dog and an alarm", 1, "cat or dog"), ("Meeting: a sneeze over two words", 2, "human nurse"),
                               ("★ Recorded by us in a real room: three phones, a friend making noises", 2, "important"), ("Dinner party: real noise, nothing added", 2, "firecrackers"),
                               ("Too hard: an alarm that every phone hears", 1, "___")]:
        page.select_option("#example", label=title)
        page.wait_for_selector("#desk:not([inert])", timeout=60000)
        page.locator("#hear").click()
        wait_for("!c.paused && c.currentTime > 0.3 && c.currentTime < 4")
        check(f"example: {title}", playing() == phone and word not in status.inner_text().replace("___", "" if word != "___" else "?"))
    for title in ["Meeting: a cough over one word", "★ Recorded by us in a real room: three phones, a friend making noises", "Meeting: a sneeze over two words"]:
        page.select_option("#example", label=title)  # faster than they can be worked out
    page.wait_for_selector("#desk:not([inert])", timeout=60000)
    page.wait_for_timeout(3000)
    check("after quick changes, the last one chosen is shown", "level of care as a ___" in status.inner_text() and "phone-A" in page.locator(".lane:nth-child(2)").inner_text())
    check("no errors on the page", not problems)
    for late in ("phone-C.m4a", "examples.json"):  # someone opens their own files before this has arrived
        quick = browser.new_page()
        waiting = []
        quick.route(f"**/{late}", lambda route: waiting.append(route))
        with quick.expect_request(f"**/{late}"):
            quick.goto(f"http://127.0.0.1:{server.server_port}/")
        quick.set_input_files("#files", [demo, ROOT / "demo" / "phone-B.m4a"])
        quick.wait_for_timeout(500)
        waiting[0].continue_()
        quick.wait_for_selector("#desk:not([inert])", timeout=30000)
        quick.wait_for_timeout(3000)  # long enough for the example to take over, if it were going to
        check(f"the example never replaces your own files, also when {late} is late", quick.locator("#status").inner_text().startswith("2 phones"))
    blind = browser.new_page()
    blind.on("pageerror", lambda error: problems.append(str(error)))
    missing = []
    blind.on("response", lambda response: response.ok or missing.append(response.url))
    blind.goto(f"http://127.0.0.1:{server.server_port}/tests/test_listening.html")
    blind.get_by_role("textbox").fill("Never!")
    blind.get_by_role("button", name="Next").click()
    for _ in range(12):
        for group in blind.locator("fieldset").all():  # answering first and listening later must work too
            group.get_by_role("radio").first.check()
        assert blind.get_by_role("button", name="Next").is_disabled()
        blind.evaluate("""async () => { for (const sound of document.querySelectorAll("audio")) {
            sound.muted = true; await sound.play(); await new Promise(done => setTimeout(done, 150)); } }""")
        blind.get_by_role("button", name="Next").click()
    answers = blind.locator("#result").input_value().split()
    check("the blind listening test gives one answer for each of its 12 sounds", len(answers) == 13 and answers[0][6:] == "=never"
          and sorted(int(answer.split("=")[0]) for answer in answers[1:]) == list(range(1, 13)) and not missing and not problems)
