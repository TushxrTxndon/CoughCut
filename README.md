# CoughCut

**Every phone ruined a different moment. Keep the best of each.**

![Three recordings with their noise in red, and a clean take that steps around all of it](docs/coughcut.png)

Two or more people record the same speech, lesson or show. One recording has a cough in it, another a ringing phone,
a third someone rustling a bag. CoughCut lines the recordings up and, at every moment, uses the one that was not disturbed.

**On 43 real meetings, about half of the words lost to a noise came back.** Where a noise hit one device, speech recognition got
30% of the words from that device and 42% from CoughCut. Without any noise it would have got 52.5%. ([How this was measured](#how-well-it-works))

**[Try it in your browser](https://tushxrtxndon.github.io/CoughCut/)**. It opens with an example, and your own recordings
stay on your computer. Code Olympics Winter 2026, **Sprint** lane: 300 of 300 lines, no libraries.

## Judge it in two minutes

1. **Hear the problem.** Press the waveform of the clean take at 5 seconds, above the first red part of `Example A`. Then press the
   name `Example A` and play: a cough lands on "If a parent is a vegetarian", and speech recognition hears "If there is a vegetarian".
   In `Example B`, an alarm rings over the rest of that sentence.
2. **Hear the repair.** Press `Clean take` and play the same place. The cough and the alarm are gone and the sentence is whole.
3. **Ruin it yourself.** Go to any moment and press **Cough on the phone in use**. A cough lands on that phone, and the others
   hear it faintly. In about a second the take moves to another phone there. Cough again in the same place and the third one takes over.
   Then find the limit: once all three phones have a cough there, they agree, so it counts as part of the event and stays in.
4. **Try your own.** Record ten seconds of talking on two phones, cough next to one of them, and open both files.

![Each press of the cough button ruins the phone in use, and the clean take moves to another one](docs/cough.gif)

## What you can do

- Open 2 to 5 sound or video files, from 2 seconds to 5 minutes long. They can start at different times.
- See where each recording was disturbed (red) and which one is used at each moment (its colour in the clean take).
- See how much of the clean take is still noisy, because every phone had a different noise there. Those places stay red.
- Press a name to switch between the clean take and any single recording without losing your place.
- Press any piece of a recording to use that one there instead, and **Choose automatically** to go back.
- Save the result as a WAV file. To save a lined-up single recording, press its name, then use the menu of the player.

Two recordings are enough. Recordings of something else are refused instead of being mixed in.

### Put the clean sound on your video

Each recording shows when it starts in the clean take. If yours says "starts at 0.40 s", this replaces the sound and leaves the
picture untouched (it needs [ffmpeg](https://ffmpeg.org)):

```
ffmpeg -i video.mp4 -ss 0.40 -i clean-take.wav -map 0:v -map 1:a -c:v copy -shortest fixed.mp4
```

## How it works

**1. Line up** ([align.js](align.js)). Each recording becomes 24 frequency bands, each marked only as louder or quieter than its
surroundings. That pattern looks alike on every phone in the room. Matching the patterns gives a rough position, and comparing
phase in six or more places refines it. In recordings longer than two minutes it also shows how fast the two clocks drift apart.
No phone is special: the one that matches the others best keeps the time. A match must be 1.55 times as strong as the second best position, or it is refused.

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

The heavy work runs in a worker ([worker.js](worker.js)), so the page stays responsive. The 22-second example opens in about
1.5 seconds on a laptop, or 4.5 when it runs on battery.

## How well it works

**Words that survive.** The [NOTSOFAR-1](https://huggingface.co/datasets/microsoft/NOTSOFAR) meetings are real conversations, recorded
by several devices on the table and written down by people. The test takes 40 seconds from each of 43 meetings and three separate
devices. Every 2.4 seconds it adds a real cough, sneeze, knock, clap, alarm or burst of typing next to one of them, 15 dB quieter
at the others. Then speech recognition writes down what it hears. No setting of CoughCut was changed because of these recordings.

| While a noise sounds next to one device | Words heard correctly |
|---|---:|
| That device alone | 30.0% |
| All three averaged | 35.0% |
| **CoughCut** | **42.0%** |
| That device, if there had been no noise | 52.5% |

This counts 3,688 words. People in these meetings sit far away and talk over each other, so even without noise the recogniser
misses many of them. Over the whole recordings, noisy or not, CoughCut gets 59.5% of the words wrong and the best of the three
devices 60.2%: it repairs the ruined moments, and it does not make the rest clearer.

**Music.** Real recordings of three concerts, made by people in the audience, with noise added to one phone at a time. The table
shows how much further the music stands above the noise than in the **best single phone**.

| Recordings | Noise reaching the other phones | Improvement |
|---|---|---|
| 3 | None | 33 to 38 dB |
| 2 | None | 11 to 26 dB |
| 3 | 14 dB quieter | 5 to 9 dB |
| 3 | 6 dB quieter | 1 to 3 dB |

Simply averaging the recordings was worse than the best single phone in 9 of these 12 measurements.

## Every claim and its check

| Claim | Result | Check |
|---|---|---|
| Recordings of the same moment are matched | 43 of 43 meetings, usually within 3.6 ms, at most 25 ms | [test_meetings.mjs](tests/test_meetings.mjs) |
| Recordings of something else are refused | 129 of 129 pairs | [test_meetings.mjs](tests/test_meetings.mjs) |
| The noise is left out | 2.4% of it is kept | [test_meetings.mjs](tests/test_meetings.mjs) |
| About half of the lost words come back | 42.0% heard instead of 30.0%, where 52.5% was possible | [test_words.py](tests/test_words.py) |
| Music is cleaner than on the best phone | 1 to 38 dB | [test_benchmark.mjs](tests/test_benchmark.mjs) |
| No other route is cheaper | Compared with all 6561 routes, 50 times | [faults.test.mjs](tests/faults.test.mjs) |
| Broken phones are avoided: covered, clipping, stopped | Under 5% is used | [faults.test.mjs](tests/faults.test.mjs) |
| The order of the files does not matter | All six orders agree | [faults.test.mjs](tests/faults.test.mjs) |
| Clocks of different speeds are followed | 70 millionths measured to within 5 | [align.test.mjs](tests/align.test.mjs) |
| The page works, also after a cough, a wrong file and a bad one | 13 checks in Chrome, Firefox and WebKit | [browser_test.py](tests/browser_test.py) |
| It fits in 300 lines | Counted by the organisers' script | [test.yml](.github/workflows/test.yml) |

The tests in Node.js, the page checks and the line count also [run on GitHub](https://github.com/TushxrTxndon/CoughCut/actions) after every change.

### Where the 300 lines went

| File | Lines | Job |
|---|---:|---|
| [align.js](align.js) | 66 | Find out when each recording started, or refuse it |
| [repair.js](repair.js) | 38 | Find the noise and choose the cheapest route around it |
| [spectrum.js](spectrum.js) | 48 | The Fourier transform, loudness, and joining the pieces |
| [worker.js](worker.js) | 16 | Run those three, and cough on request |
| [app.js](app.js) | 87 | The page: files, waveforms, choosing by hand, playing |
| [wav.js](wav.js) | 11 | Write the sound file |
| [index.html](index.html), [style.css](style.css) | 34 | What you see |

## Run it yourself

Browsers do not load JavaScript modules from a plain file, so start a small web server in this folder:

```
python -m http.server 8000
```

Then open http://localhost:8000. It works in Chrome, Firefox and WebKit, the engine of Safari. It has not been tried in Safari
itself or on a real phone.

| Check | Command | Needs |
|---|---|---|
| Tests | `npm test` | Node.js 22 or newer |
| The page itself | `python tests/browser_test.py` | Chrome, `pip install playwright` |
| Meetings | `node tests/test_meetings.mjs` | ffmpeg, internet, 3 GB of temporary space, about 5 minutes |
| Words in those meetings | `python tests/test_words.py` | the line above, `pip install faster-whisper numpy scipy` |
| Concerts | `node tests/test_benchmark.mjs` | ffmpeg, internet |

## Limits

- **Noise that every phone hears almost equally stays in, and is not marked red.** Comparing phones cannot tell it from the event
  itself: a cough that all of them hear looks like a clap on the stage. The last row of the concert table shows this.
- If two of three phones hear the same noise equally loudly, the majority wins and the noise stays.
- With only two recordings, a phone that is covered up cannot be told apart from a clean one, so check those places by ear.
- If a phone turns its own volume down by about 6 dB, it may still be used for part of that time, so the sound can dip.
- In the meetings, the concerts and the example the recordings are real, but the noises were added to them by a program.
- The figures do not measure how natural the joins sound. No listening test has been done yet.
- The limit for refusing unrelated recordings was set on the concert clips. The meetings were only used to check it.
- Clocks are not corrected when recordings overlap for less than two minutes. There, echoes shift a match more than the clocks do.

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

- The example is 22 seconds of a meeting from [NOTSOFAR-1](https://huggingface.co/datasets/microsoft/NOTSOFAR) by Microsoft
  ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)): MTG_32009, recorded by three devices. It was cut, evened out in volume, and
  given noises from [Freesound](https://freesound.org) that are in the public domain (CC0): coughs by Sempoo (123896) and sagetyrtle (63679),
  sneezes by sagetyrtle (54505) and domrodrig (119102), an alarm clock by hookhead (13613) and a knock by payattention (81001).
- The meeting test downloads NOTSOFAR-1 and noises from [ESC-50](https://github.com/karolpiczak/ESC-50) (CC BY-NC). The concert clips
  belong to the authors of the paper above and are downloaded from their page. None of these are in this repository.
- The code has the [MIT licence](LICENSE).
- Written with AI help: Claude wrote the code and tests, and Astra suggested the idea and reviewed the plan and the result.
