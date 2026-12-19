# CoughCut

**Every phone ruined a different moment. Keep the best of each.**

![Three recordings with their noise in red, and a clean take that steps around all of it](docs/coughcut.png)

Two or more people record the same speech, lesson or show. One recording has a cough in it, another a ringing phone,
a third someone rustling a bag. CoughCut lines the recordings up and, at every moment, uses the one that was not disturbed.

**[Try it in your browser](https://tushxrtxndon.github.io/coughcut/)**. It opens with an example.
Your recordings stay on your computer.

Code Olympics Winter 2026, **Sprint** lane: 300 of 300 lines, no libraries.

## What you can do

- Open 2 to 5 sound or video files, from 2 seconds to 5 minutes long. They can start at different times.
- See where each recording was disturbed (red) and which one is used at each moment (its colour in the clean take).
- See how much of the clean take is still noisy, because no phone got that moment right. Those places stay red.
- Press a name to switch between the clean take and any single recording without losing your place.
- Press any piece of a recording to use that one there instead. Pieces where a phone recorded nothing cannot be chosen.
- Save the result as a WAV file. To save a lined-up single recording, press its name, then use the menu of the player.

Two recordings are enough. Recordings of something else are refused instead of being mixed in.

### Put the clean sound on your video

Each recording shows when it starts in the clean take. If yours says "starts at 0.40 s", this replaces the sound and leaves the
picture untouched (it needs [ffmpeg](https://ffmpeg.org)):

```
ffmpeg -i video.mp4 -ss 0.40 -i clean-take.wav -map 0:v -map 1:a -c:v copy -shortest fixed.mp4
```

## Run it yourself

Browsers do not load JavaScript modules from a plain file, so start a small web server in this folder:

```
python -m http.server 8000
```

Then open http://localhost:8000. It has been tested in Chrome only.

| Check | Command | Needs |
|---|---|---|
| Tests | `npm test` | Node.js (tested with 24) |
| The page itself | `python tests/browser_test.py` | Chrome, `pip install playwright` |
| Real concert recordings | `node tests/test_benchmark.mjs` | ffmpeg, internet |

## How it works

**1. Line up** ([align.js](align.js)). Each recording becomes 24 frequency bands, each marked only as louder or quieter than its
surroundings. That pattern looks alike on every phone in the room. Matching the patterns gives a rough position, and comparing
phase in six places refines it and shows how fast the two clocks drift apart. No phone is special: the one that matches the
others best keeps the time. A match must be 1.55 times as strong as the second best position, or it is refused.

**2. Compare** ([repair.js](repair.js)). Noise adds sound. Once the recordings have the same tone, the quietest level is the normal
one, and anything above it is noise. A covered microphone is quiet too, so with three or more recordings the normal level is
the quietest one that another recording confirms to within 4 dB.

**3. Choose** ([repair.js](repair.js)). Let `noise(i, t)` be how far recording `i` is from normal in frame `t`. The best way to reach
recording `i` at frame `t` is either to stay on it, or to change to it from whichever recording was cheapest so far:

```
cost(i, t) = noise(i, t) + min( cost(i, t-1),  change(t) + min over all j of cost(j, t-1) )
```

`change(t)` is 12 at the usual loudness and less when it is quiet, so recordings are joined in the pauses, as a film editor would.
It is the same for every pair of recordings, so the inner minimum is worked out once per frame. N recordings of T frames take
N x T steps instead of N x N x T, and the result is the cheapest of all possible routes, not a guess made frame by frame.

**4. Join** ([spectrum.js](spectrum.js)). The chosen pieces are evened out in tone and overlapped, so one fades into the next.

The heavy work runs in a worker, so the page stays responsive. The 22-second example opens in about
1.5 seconds on a laptop, or 4.5 when it runs on battery.

## How well it works

`node tests/test_benchmark.mjs` takes real recordings of three concerts, made by different people in the audience, and adds
noise to one phone at a time. The table shows how much further the music stands above the noise than in the **best single phone**.

| Recordings | Noise reaching the other phones | Improvement |
|---|---|---|
| 3 | None | 33 to 38 dB |
| 2 | None | 11 to 26 dB |
| 3 | 14 dB quieter | 3 to 9 dB |
| 3 | 6 dB quieter | 1 to 3 dB |

Simply averaging the recordings was worse than the best single phone in 9 of these 12 measurements.

## Limits

- **Noise that every phone hears almost equally stays in.** The last row of the table shows this.
- If two of three phones hear the same noise equally loudly, the majority wins and the noise stays.
- With only two recordings, a phone that is covered up cannot be told apart from a clean one, so check those places by ear.
- If a phone turns its own volume down by about 6 dB, it may still be used for part of that time, so the sound can dip.
- The noise in the benchmark was added digitally, and the figures do not measure how natural the joins sound. No listening
  test has been done yet.
- The limit for refusing unrelated recordings was set on the same concert clips that it was tested on.
- The example is a computer-made tune in a simulated room, not a real recording.

## What already exists

- [Audio Enhancement from Multiple Crowdsourced Recordings](https://arxiv.org/abs/2408.17434) (Aziz, Adi and Peleg, 2024) set out this
  problem. Their method drops outliers and averages the rest. This program picks one recording at a time instead.
- [pavangupta352/cleantake](https://github.com/pavangupta352/cleantake) is a desktop app for the same problem, found after this one was
  built under the same name. It suggests repairs to one main recording from its backups, for a person to accept, and has many more editing features.
  Here there is no main recording: the whole take is put together automatically from equal ones, in the browser. Marking what
  no recording could repair was inspired by it.
- [Auphonic](https://auphonic.com) finds coughs in a single recording and cuts them out. CoughCut needs a second recording, and
  keeps the words that were spoken during the cough.

## Credits

- The concert clips used for measuring belong to the authors of the paper above and are downloaded from their page.
- Written with AI help: Claude wrote the code and tests, and Astra suggested the idea and reviewed the plan and the result.
