"""Measures how long the page needs in Chrome, from choosing the files until the clean take can be played and saved.
Run: python tests/test_speed.py     Needs: pip install playwright numpy psutil, and Chrome. It takes about 13 minutes."""
import functools, platform, statistics, tempfile, threading, time, wave
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import numpy as np
import psutil
from playwright.sync_api import sync_playwright

RATE, ROOT = 44100, Path(__file__).parent.parent


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args): pass


def recordings(phones, seconds, folder):
    """Random notes that never repeat, heard by phones that start up to half a second apart, each with its own hiss and a burst of noise."""
    dice = np.random.default_rng(seconds)
    sound, files = np.zeros((seconds + 2) * RATE), []
    for at in range(0, len(sound) - RATE // 2, RATE // 8):
        length = dice.integers(RATE // 8, RATE // 2)
        t = np.arange(length) / RATE
        pitch, fade = 2 ** dice.uniform(7, 10), np.sin(np.pi * np.arange(length) / length) * dice.uniform(0.02, 0.2)
        sound[at:at + length] += fade * sum(np.sin(2 * np.pi * pitch * k * t) / k for k in (1, 2, 3))
    for phone in range(phones):
        start = int(phone * 0.11 * RATE)
        heard = sound[start:start + seconds * RATE] * (1 - 0.1 * phone) + dice.normal(0, 0.002, seconds * RATE)
        hit = int((1 + phone) * RATE)
        heard[hit:hit + RATE // 2] += dice.normal(0, 0.3, RATE // 2)
        files.append(f"{folder}/phone-{phone + 1}.wav")
        with wave.open(files[-1], "wb") as out:
            out.setparams((1, 2, RATE, 0, "NONE", ""))
            out.writeframes((np.clip(heard / 2, -1, 1) * 32767).astype("<i2").tobytes())
    return files


def wait(page):
    """Wait until the desk can be used. Returns the most memory that the process of the page needed, in megabytes."""
    most = 0
    while not page.evaluate("document.querySelector('#desk').inert === false"):
        for process in psutil.Process().children(recursive=True):
            try:
                if "--type=renderer" in process.cmdline():
                    most = max(most, process.memory_info().rss / 1e6)
            except psutil.Error:
                pass  # it has just ended
        time.sleep(0.02)
    return most


server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=server.serve_forever, daemon=True).start()
with sync_playwright() as tools, tempfile.TemporaryDirectory() as folder:
    browser = tools.chromium.launch(channel="chrome")
    power = psutil.sensors_battery()
    print(f"Chrome {browser.version}, {platform.system()} {platform.release()}, {psutil.cpu_count(False)} cores"
          f"{'' if power is None else ', plugged in' if power.power_plugged else ', on battery'}")

    def measure(files, runs=5):
        times, sizes = [], []
        for _ in range(runs):
            page = browser.new_page()  # a new page each time, so nothing is left in memory from the last run
            begin = time.perf_counter()
            page.goto(f"http://127.0.0.1:{server.server_port}/")
            size = wait(page)
            if files:
                begin = time.perf_counter()
                page.set_input_files("#files", files)
                size = wait(page)
            sizes.append(size)
            times.append(time.perf_counter() - begin)
            assert "matched" in page.inner_text("#status"), page.inner_text("#status")
            page.close()
        return f"{statistics.median(times):7.1f} s ({min(times):.1f} to {max(times):.1f}), {max(sizes):5.0f} MB"

    print(f"From opening the page until the example is ready: {measure(None)}\n")
    for seconds in (10, 30, 60, 300):
        for phones in (2, 3, 5):
            print(f"{phones} phones, {seconds:3} s each: {measure(recordings(phones, seconds, folder), 3 if seconds == 300 else 5)}", flush=True)
    browser.close()
