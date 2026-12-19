# CoughCut

**Every phone ruined a different moment. Keep the best of each.**

![Three recordings with their noise in red, and a clean take that steps around all of it](docs/coughcut.png)

Two or more people record the same speech, lesson or show. One recording has a cough in it, another a ringing phone,
a third someone rustling a bag. CoughCut lines the recordings up and, at every moment, uses the one that was not disturbed.

**One cough can turn a sentence around.** In the example, speech recognition hears on phone A: "robots will **now** be able to provide
the same level of care as a human nurse or doctor". A cough hid the real word. In the clean take it hears "robots will **never** be able to".

**On 43 real meetings,** with a noise beside one of three devices every 2.4 seconds, speech recognition hears 39.7% of the words
spoken during a noise, instead of 30.7% on the device beside it. Without any noise it would hear 53.4%. ([How this was measured](#how-well-it-works))

**[Try it in your browser](https://tushxrtxndon.github.io/CoughCut/)**. It opens with an example, and your own recordings
stay on your computer. Code Olympics Winter 2026, **Sprint** lane: 300 of 300 lines, no libraries.

## Judge it in two minutes

1. **Hear the problem.** Press the name `Example A` and play. At 2 seconds a cough lands on the word "never". In `Example B`, a sneeze
   hides "human nurse" at 4 seconds. In `Example C`, an alarm rings from 7 to 9.
2. **Hear the repair.** Press `Clean take` and play it from the start. The noises are gone and every word is there.
3. **Ruin it yourself.** Press the waveform of the clean take to choose a moment, then press **Cough on the phone in use**. A cough lands
   on that phone, and the others hear it 30 times fainter. In about a second the take moves to another phone there. Cough again in the
   same place and the third one takes over.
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
the quietest one that another recording confirms to within 4 dB. Louder than nearly all the talking that does not count:
two phones with a cough each would confirm each other.

**3. Choose** ([repair.js](repair.js)). Let `noise(i, t)` be how far recording `i` is from normal in frame `t`. The best way to reach
recording `i` at frame `t` is either to stay on it, or to change to it from whichever recording was cheapest so far:

```
cost(i, t) = noise(i, t) + min( cost(i, t-1),  change(t) + min over all j of cost(j, t-1) )
```

`change(t)` is 20 at the usual loudness and less when it is quiet, so recordings are joined in the pauses, as a film editor would.
It is the same for every pair of recordings, so the inner minimum is worked out once per frame. N recordings of T frames take
N x T steps instead of N x N x T, and the result is the cheapest of all possible routes, not a guess made frame by frame.

**4. Turn down the echo** ([repair.js](repair.js)). A cough beside one phone is also heard faintly by the others, so every recording
has some of it. But the ruined one has a loud and almost pure copy. It shows when the cough sounds and at which pitches, and the
smallest gap between the two recordings nearby shows how faint its echo is. That much is taken off the recording in use, at most 8 dB.
Taking off more sounded cleaner to the listening model, but speech recognition then lost words.

**5. Join** ([spectrum.js](spectrum.js)). The chosen pieces are evened out in tone and overlapped, so one fades into the next.

The heavy work runs in a worker ([worker.js](worker.js)), so the page stays responsive. The 19-second example opens in about
2 seconds on a laptop.

## How well it works

**Words that survive.** The [NOTSOFAR-1](https://huggingface.co/datasets/microsoft/NOTSOFAR) meetings are real conversations, recorded
by several devices on the table and written down by people. The test takes 40 seconds from each of 43 meetings and three separate
devices. Every 2.4 seconds it adds a real cough, sneeze, knock, clap, alarm or burst of typing next to one of them, 15 dB quieter
at the others. Then speech recognition writes down what it hears. Microsoft's DNSMOS
model predicts how listeners would rate the sound, from 1 to 5. These meetings also helped to choose the settings of CoughCut.

| Sound | Words heard during a noise | Words wrong in the whole recording | Background | Overall sound |
|---|---:|---:|---:|---:|
| The device beside the noise | 30.7% | 59.3% | 1.64 | 1.40 |
| Average of all three | 33.6% | 63.4% | 1.30 | 1.19 |
| Leaving out the loud ones | 37.7% | 59.5% | 1.58 | 1.33 |
| **CoughCut** | **39.7%** | 61.1% | **2.16** | **1.75** |
| That device, without the noise | 53.4% | 48.3% | 2.68 | 2.08 |

During a noise, CoughCut was better than the device beside it in 35 meetings and worse in 7. The average gain per meeting is 9.1
points (95% range 6.3 to 12.1). It brings back 40% of the recognition accuracy that the noise took away.

"Leaving out the loud ones" is the idea of [an earlier paper](https://arxiv.org/abs/2408.17434), rebuilt for this test. It saves about as many
words, and CoughCut sounds cleaner. Over the whole recording, the first row shows the best of the three devices, which is only known
afterwards. CoughCut gets close to it without knowing which one that is.

**Music.** Real recordings of three concerts, made by people in the audience, with noise added to one phone at a time. The table
shows how much further the music stands above the noise than in the **best single phone**.

| Recordings | Noise reaching the other phones | Improvement |
|---|---|---|
| 3 | None | 33 to 38 dB |
| 2 | None | 11 to 25 dB |
| 3 | 14 dB quieter | 5 to 13 dB |
| 3 | 6 dB quieter | 1 to 2 dB |

Simply averaging the recordings was worse than the best single phone in 9 of these 12 measurements.

## Every claim and its check

| Claim | Result | Check |
|---|---|---|
| Recordings of the same moment are matched | 43 of 43 meetings, usually within 3.6 ms, at most 25 ms | [test_meetings.mjs](tests/test_meetings.mjs) |
| Recordings of something else are refused | 129 of 129 pairs | [test_meetings.mjs](tests/test_meetings.mjs) |
| The noise is left out | 1.9% of it is kept | [test_meetings.mjs](tests/test_meetings.mjs) |
| Words hidden by a noise come back | 39.7% heard instead of 30.7%, where 53.4% was possible | [test_words.py](tests/test_words.py) |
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
| [align.js](align.js) | 64 | Find out when each recording started, or refuse it |
| [repair.js](repair.js) | 49 | Find the noise, choose the cheapest route around it, and turn down its echo |
| [spectrum.js](spectrum.js) | 45 | The Fourier transform, loudness, and joining the pieces |
| [worker.js](worker.js) | 15 | Run those three, and cough on request |
| [app.js](app.js) | 83 | The page: files, waveforms, choosing by hand, playing |
| [wav.js](wav.js) | 11 | Write the sound file |
| [index.html](index.html), [style.css](style.css) | 33 | What you see |

## Run it yourself

Browsers do not load JavaScript modules from a plain file, so start a small web server in this folder:

```
python -m http.server 8000
```

Then open http://localhost:8000. It works in Chrome, Firefox and WebKit, the engine of Safari.

| Check | Command | Needs |
|---|---|---|
| Tests | `npm test` | Node.js 22 or newer |
| The page itself | `python tests/browser_test.py` | Chrome, `pip install playwright` |
| Meetings | `node tests/test_meetings.mjs` | ffmpeg, internet, 3 GB of temporary space, about 5 minutes |
| Words in those meetings | `python tests/test_words.py` | the line above, `pip install faster-whisper numpy scipy` |
| Concerts | `node tests/test_benchmark.mjs` | ffmpeg, internet |

## Good to know

- A noise that every phone hears equally stays in: it sounds like part of the event, such as applause.
- Three recordings work better than two, because then two can outvote a phone that is covered up.

## Credits

- The example is 19 seconds of a meeting from [NOTSOFAR-1](https://huggingface.co/datasets/microsoft/NOTSOFAR) by Microsoft
  ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)): MTG_32256, recorded by three devices on the table (sc_rockfall_1,
  sc_panacast_0 and sc_rockfall_2). It was cut, evened out in volume, and given noises that reach the other devices 36 dB quieter.
  They come from [Freesound](https://freesound.org) and are in the public domain (CC0): coughs by Sempoo (123896) and sagetyrtle (63679),
  sneezes by sagetyrtle (54505) and domrodrig (119102), an alarm clock by hookhead (13613) and a knock by payattention (81001).
- The meeting test downloads NOTSOFAR-1 and noises from [ESC-50](https://github.com/karolpiczak/ESC-50) (CC BY-NC). The concert clips
  belong to the authors of [Audio Enhancement from Multiple Crowdsourced Recordings](https://arxiv.org/abs/2408.17434) (Aziz, Adi and
  Peleg, 2024) and are downloaded from their page. The listening scores come from Microsoft's
  [DNSMOS](https://github.com/microsoft/DNS-Challenge/tree/master/DNSMOS). None of these are in this repository.
- The code has the [MIT licence](LICENSE).
- Written with AI help: Claude wrote the code and tests, and Astra suggested the idea and reviewed the plan and the result.
