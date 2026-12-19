# CoughCut

**One cough can change what a sentence means.**

| | "... robots will **?** be able to provide the same level of care as a human nurse or doctor" |
|---|---|
| Phone A, with a cough | 🔴 "now" 14 times, "enable" 9 times, "not" 9 times, "never" 4 times |
| CoughCut's clean take | 🟢 "never" **36 times out of 36** |

That is what three speech recognisers hear in the example, each with 12 settings ([check it](tests/test_never.py)). What was said is "never".

**[▶ Try it in your browser](https://tushxrtxndon.github.io/CoughCut/)**

![Three recordings with their noise in red, and a clean take that steps around all of it](docs/coughcut.png)

Several people record the same speech, lesson or show. One recording has a cough in it, another a ringing phone, a third someone
rustling a bag. CoughCut lines the recordings up and, at every moment, uses the one that was not disturbed. Your recordings stay on
your computer.

Code Olympics Winter 2026, **Sprint** lane. 300 of 300 lines hold all of this, without a library:

| Part | How |
|---|---|
| Fourier transform | Written out in 16 lines |
| Lining up recordings that start at different times | Fingerprints in 24 bands, then phase correlation to a fraction of a millisecond |
| Clocks that run at different speeds | Measured from the recordings themselves |
| Choosing the best phone at each moment | Dynamic programming: the cheapest of all possible routes |
| Turning down the echo of a noise | Learned from the phone that the noise ruined |
| The page | Waveforms, choosing by hand, a real cough to test it with, and saving |

## Judge it in two minutes

1. **Hear the problem.** Press the name `Example A` and play. At 2 seconds a cough lands on the word "never". In `Example B`, a sneeze
   hides "human nurse" at 4 seconds. In `Example C`, an alarm rings from 7 to 9.
2. **Hear the repair.** Press `Clean take` and play it from the start. The noises are gone and every word is there.
3. **Ruin it yourself.** Press the waveform of the clean take to choose a moment, then press **Cough on the phone in use**. A real cough lands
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

The clearest phone is the one with the quietest pauses, because it is close and picks up less hiss and echo. The others count as up to
1 dB noisier. So CoughCut stays on the clearest phone and comes back to it, unless there is a real noise.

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
1.5 seconds on a laptop.

## How well it works

| Real recordings | Lined up | What CoughCut does |
|---|---|---|
| 43 meetings, with noises added | 43 of 43 | During a noise, speech recognition hears 42.1% of the words, instead of 30.6% on the phone beside it |
| 30 pieces of dinner parties, nothing added | 30 of 30 | A cleaner background, 1.63 of 5 against 1.53 for one device and 1.36 for the average, with as many words heard |
| 3 concerts, with noises added | All | Cleaner than the best phone in 11 of 12 cases, by up to 38 dB |

The background score is what Microsoft's DNSMOS model expects listeners to say. The dinners come from a dataset half that was never used
to choose settings. **[All results, what each step adds, and what did not work](docs/RESULTS.md)**.

## Every claim and its check

| Claim | Result | Check |
|---|---|---|
| Recordings of the same moment are matched | 43 of 43 meetings, usually within 3.6 ms, at most 25 ms | [test_meetings.mjs](tests/test_meetings.mjs) |
| Recordings of something else are refused | 129 of 129 pairs | [test_meetings.mjs](tests/test_meetings.mjs) |
| It also works at dinner parties it was never tuned on | 30 of 30 pieces of dinner parties, usually within 6.6 ms | [test_dinners.mjs](tests/test_dinners.mjs) |
| The noise is left out | 4.0% of it is kept | [test_meetings.mjs](tests/test_meetings.mjs) |
| The cough no longer changes the sentence | "never" 36 of 36 times, instead of 4 | [test_never.py](tests/test_never.py) |
| The tests notice when a rule is broken | 14 of 14 bugs, put in on purpose, are caught | [test_bugs.mjs](tests/test_bugs.mjs) |
| Words hidden by a noise come back | 42.1% heard instead of 30.6%, where 53.1% was possible | [test_words.py](tests/test_words.py) |
| Music is cleaner than on the best phone | In 11 of 12 cases, by up to 38 dB | [test_benchmark.mjs](tests/test_benchmark.mjs) |
| No other route is cheaper | Compared with all 6561 routes, 50 times | [faults.test.mjs](tests/faults.test.mjs) |
| Broken phones are avoided: covered, clipping, stopped | Under 5% is used | [faults.test.mjs](tests/faults.test.mjs) |
| The order of the files does not matter | All six orders agree | [faults.test.mjs](tests/faults.test.mjs) |
| Clocks of different speeds are followed | 70 millionths measured to within 5 | [align.test.mjs](tests/align.test.mjs) |
| The page works, also after a cough, a wrong file and a bad one | 13 checks in Chrome, Firefox and WebKit | [browser_test.py](tests/browser_test.py) |
| It fits in 300 lines | Counted by the organisers' script | [test.yml](.github/workflows/test.yml) |

The tests in Node.js, the bugs on purpose, the page checks and the line count also [run on GitHub](https://github.com/TushxrTxndon/CoughCut/actions) after every change.

### Where the 300 lines went

| File | Lines | Job |
|---|---:|---|
| [align.js](align.js) | 65 | Find out when each recording started, or refuse it |
| [repair.js](repair.js) | 51 | Find the noise, choose the cheapest route around it, and turn down its echo |
| [spectrum.js](spectrum.js) | 45 | The Fourier transform, loudness, and joining the pieces |
| [worker.js](worker.js) | 14 | Run those three, and cough on request |
| [app.js](app.js) | 82 | The page: files, waveforms, choosing by hand, playing |
| [wav.js](wav.js) | 11 | Write the sound file |
| [index.html](index.html), [style.css](style.css) | 32 | What you see |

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
| Dinner parties | `node tests/test_dinners.mjs`, then `python tests/test_words.py dinners` | the same |
| "Now" or "never" | `python tests/test_never.py` | the same |
| Bugs on purpose | `node tests/test_bugs.mjs` | Node.js, about 1 minute |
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
- The cough of the button is also by Sempoo (123896).
- The meeting test downloads NOTSOFAR-1 and noises from [ESC-50](https://github.com/karolpiczak/ESC-50) (CC BY-NC). The concert clips
  belong to the authors of [Audio Enhancement from Multiple Crowdsourced Recordings](https://arxiv.org/abs/2408.17434) (Aziz, Adi and
  Peleg, 2024) and are downloaded from their page. The dinner parties are
  [DiPCo](https://huggingface.co/datasets/huckiyang/DiPCo) by Amazon (CDLA-Permissive 1.0). The listening scores come from Microsoft's
  [DNSMOS](https://github.com/microsoft/DNS-Challenge/tree/master/DNSMOS). None of these are in this repository.
- The code has the [MIT licence](LICENSE).
- Written with AI help: Claude wrote the code and tests, and Astra suggested the idea and reviewed the plan and the result.
