# CoughCut

**Three phones. Three different noises. One clearer recording.**

*Code Olympics Winter 2026, Sprint lane: 300 of 300 lines, no libraries, runs in your browser.*

A cough, a crying baby, a barking dog, an alarm: one noise beside your phone can ruin a recording. But often other people recorded the same
moment, from another seat. CoughCut lines up 2 to 5 of those recordings and, at every moment, uses a phone that was not disturbed. It runs
in your browser, and your recordings stay on your computer.

**[▶ Open it](https://tushxrtxndon.github.io/CoughCut/) and press "Hear before and after".** There is nothing to upload or install: six
examples are waiting. All of it is 300 lines without a library, also the Fourier transform.

**We tried it for real**: three phones in one room, one person reading, a friend making noises beside one phone at a time, nothing added
afterwards. CoughCut found how far apart the phones started and all five noises, and stepped around every one
([the result](#tried-for-real-three-phones-one-room-a-friend-making-noises); on the page it is the example marked ★).

<a href="https://youtu.be/efTH1QmqLwM"><img src="docs/demo-poster.png" width="640" alt="Watch the 2-minute video: a real cough hides the word never, and CoughCut gets it back"></a>

**[▶ Watch the 2-minute video](https://youtu.be/efTH1QmqLwM)** with sound, or [the copy on the page](https://tushxrtxndon.github.io/CoughCut/docs/demo.mp4) (subtitles in [docs/demo.vtt](docs/demo.vtt)). Its waveforms, start times and noise marks are what the page computed.

**Judging it?** `npm run judge` runs the quick checks side by side and prints pass or fail, in about 4 minutes. It also checks that
the numbers in this README are the ones it measured, and saves the run, with revision, machine and seed, to
[evidence/judge.json](evidence/judge.json). Every other claim names its own check under [Every claim and its check](#every-claim-and-its-check).

| The brief asks for | Where |
|---|---|
| Lane and limit | Sprint, 300 of 300 lines, counted by the organisers' script on every change: [where they went](#where-the-300-lines-went) |
| How to run it | [Open the page](https://tushxrtxndon.github.io/CoughCut/), or [Run it yourself](#run-it-yourself) |
| Decisions | [How it works](#how-it-works), and [what each step adds, and what did not work](docs/RESULTS.md) |
| Use of AI | [Credits](#credits) |
| A live link and a short video | Above |

![A cough, a crying baby and a barking dog each ruin the phone in use, and the clean take moves to another one](docs/cough.gif)

## Tried for real: three phones, one room, a friend making noises

> Three phones around a room record one person reading an announcement. A friend makes noises beside one phone at a time.
> **Nothing was added afterwards.** It is the second example on the page: 24 seconds of it.

Nobody told CoughCut when each phone started. It found out: phone A started **2.39 seconds** after phone B, and phone C **0.17
seconds** after it. Then it found 5 loud noises, each beside one phone, and at every one the clean take uses a phone that was not
disturbed.

| | What a speech recogniser writes ([Whisper](https://github.com/openai/whisper), base.en; CoughCut itself does not transcribe) |
|---|---|
| Phone B, with a noise beside it | "some of these details **have been sorted**" and "do not bring any **photo rights** into the lab" |
| Phone C, with a noise beside it | "do not bring any **code attached** into the lab" |
| CoughCut's clean take | "some of these details **are important**" and "do not bring any **food or drink** into the lab" |

What was said: "some of these details are important" and "do not bring any food or drinks into the lab".

We also played these recordings to 10 friends in a blind test, without telling them which sound was which. They found the clean take's speech clear and easy to recognise. We did not write their answers down, so treat it as our word, not a study; the [blind listening test](https://tushxrtxndon.github.io/CoughCut/tests/test_listening.html) lets you check with your own ears.

## Who is it for, and which noises?

| You recorded | What ruins it | How CoughCut helps |
|---|---|---|
| A lecture or a talk | Somebody coughs, sneezes or laughs beside you | Several students record, and one clean sound is made from all of them |
| An interview or a meeting | A knock, typing, keys, an alarm | Every phone on the table becomes a spare microphone |
| A school play, a wedding, a concert | A crying baby, a barking dog, clapping | The families' videos can share one clean sound ([how](#put-the-clean-sound-on-your-video)) |

It does not need to know the noise. It compares the phones, and whatever is much louder on one of them counts as a noise. Here is how loud the
talking is compared with the noise, in 43 real meetings with 1,290 noises added. Below 0 dB, the noise is louder:

| Used while making it | On the phone beside it | In the saved sound | Tried only afterwards | On the phone beside it | In the saved sound |
|---|---:|---:|---|---:|---:|
| Cough | -12 dB | **+6 dB** | Crying baby | -7 dB | **+12 dB** |
| Sneeze | -11 dB | **+8 dB** | Barking dog | -11 dB | **+9 dB** |
| Knock | -9 dB | **+7 dB** | Laughing | -13 dB | **+4 dB** |
| Clapping | -9 dB | **+10 dB** | Breaking glass | -6 dB | **+13 dB** |
| Alarm clock | -1 dB | **+17 dB** | Car horn | -10 dB | **+8 dB** |
| Typing | -7 dB | **+12 dB** | Siren | -11 dB | **+7 dB** |

## Can you hear the missing word?

> "... robots will **\_\_\_** be able to provide the same level of care as a human nurse or doctor."

On phone A, a cough lands on that word, and the sentence can end up meaning the opposite. Speech recognisers show what is left of it:

| | What they write there, in 36 tries |
|---|---|
| Phone A, with the cough | "now" 14 times, "enable" 9, "not" 9, "never" 4 |
| CoughCut's clean take | "never" **36 times** |

What was said is "never". The 36 tries are three recognisers with 12 settings each, all on this **one** recording ([check it](tests/test_never.py)).
They are neither 36 recordings nor 36 listeners. The tables below cover many recordings.

## How well it works

| Tested on | Lined up | What CoughCut does |
|---|---|---|
| 43 meetings, with noises added | 43 of 43 | Talking goes from 8 dB below a noise to 10 dB above it. Speech recognition hears 39% of the words during a noise, against 28% on the device beside it and 36% with a published method |
| The same 43 meetings, **without noises** | 43 of 43 | Does not cost words: speech recognition hears 52.4%, against 52.3% on the devices themselves |
| 30 pieces of dinner parties, **nothing added** | 30 of 30 | Speech recognition hears 52% of the words, against 47% on one device and 46% with the published method |
| 3 concerts, with noises added | All | Cleaner than the best phone in 11 of 12 cases, by up to 38 dB. Measured before the last step, blending |
| 1,056 simulated scenes | All | Closer to the true sound than the best phone in 976. Most of the others have only two phones, and one of them is covered |

The noises reach the other phones through a simulated room with an echo. The published method is our rebuild of
[Aziz, Adi and Peleg, 2024](https://arxiv.org/abs/2408.17434). The dinners come from a dataset half that was never used
to choose settings. An earlier, easier version of the meeting test added each noise after lining up, as an exact copy on every device, and gave
42.1% of the words; the harder test above replaced it, and its 39% is the number we stand by.
**[All results, what each step adds, and what did not work](docs/RESULTS.md)**

## Try it in 30 seconds

1. Press **Hear before and after**. You hear the noisiest phone for four seconds, and then the same seconds repaired. The page marks which
   one is playing, and shows the missing word at the end.
2. Choose another example from the list, and press the button again.
3. Ruin it yourself. Press the waveform of a phone, and the playhead (the black line) moves there. Choose a cough, a sneeze, a baby, a dog or an
   alarm, and press **Add to the phone you hear**. The noise lands on that phone, and the clean take steps around it. If you chose the clean take,
   the noise lands on the phone that it uses there. Press again, and the third phone takes over. **Undo** takes them out again.

### The six examples

Each one is lined up and repaired live in your browser, like your own files would be.

| Example | What to listen for | The recording | The noise |
|---|---|---|---|
| Meeting: a cough over one word | "never" | Real meeting, three devices | Added: a real cough beside phone A |
| **★ Recorded by us in a real room: three phones, a friend making noises** | "important" | **Recorded for this project**, three phones | **Real**: made beside one phone at a time, nothing added |
| Meeting: a crying baby, a barking dog and an alarm | "cat or dog" | Real meeting | Added: a real one of each, beside a different phone |
| Meeting: a sneeze over two words | "human nurse" | The same as the first | Added: a real sneeze beside phone B |
| Dinner party | "firecrackers" | Real dinner, three devices | **Natural**: cutlery and other guests, nothing added |
| Too hard | "not be cheating" | Real meeting | Added: an alarm, equally loud on every phone. It stays in, because no phone missed it |

![Three recordings with their noise in red, and a clean take that steps around all of it](docs/coughcut.png)

## What fits in 300 lines

Code Olympics Winter 2026, **Sprint** lane: at most 300 lines with HTML and CSS, and no libraries.

| Part | How |
|---|---|
| Fourier transform | Written out in 16 lines |
| Lining up recordings that start at different times | Fingerprints in 24 bands, then phase correlation to a fraction of a millisecond |
| Clocks that run at different speeds | Measured from the recordings themselves |
| Choosing the best phone at each moment | Dynamic programming: the cheapest of all possible routes |
| Turning down the echo of a noise | Learned from the phone that the noise ruined |
| Bringing back pitches that one phone missed | Blended from every phone that is not disturbed |
| The page | Examples with a hidden word, waveforms, before and after at one press, five real sounds to ruin it with, and saving |

## What you can do

- Open 2 to 5 sound or video files, from 4 seconds to 5 minutes long. They can start at different times, but should share 4 seconds or
  more. 10 is better.
- See where each recording was disturbed (red) and which one is used at each moment (its colour in the clean take). The clean take is red
  where every phone was disturbed.
- Press any waveform to play that recording from there, or a name to switch recordings without losing your place. A playhead runs through all
  waveforms.
- Save the result as a WAV file.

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
phase in 13 or more short pieces refines it. A loud noise spoils only some of those pieces, and the middle value ignores them. In recordings
longer than two minutes the pieces also show how fast the two clocks drift apart. No phone is special: the one that matches the others
best keeps the time.

A recording of something else has to be refused. So a match must be 1.55 times as strong as the second best position, and its pieces must
agree: usually within 12 ms of each other.

**2. Compare** ([repair.js](repair.js)). Noise adds sound. Once the recordings have the same tone, the normal level is
the quietest one that another recording confirms to within 4 dB, and anything above it is noise. Louder than nearly all the talking
that does not count: two phones with a cough each would confirm each other.

A covered microphone is quiet too. It is noticed when it is 6 dB quieter than all the others, while those agree and hear nothing louder
than ordinary talking. With only two phones, it must be 12 dB quieter than the other one, and 6 dB below its normal level.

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
smallest gaps between the two recordings nearby show how faint its echo is. That much is taken off the recording in use. Walls keep an
echo alive after the noise has stopped, so it is followed while it fades.

**5. Blend and join** ([spectrum.js](spectrum.js)). Walls make every place in a room swallow some pitches. So each pitch gets the average
loudness of all phones that are not disturbed at that moment, while the waves themselves come from the chosen one. Adding the waves
together would blur them. The pieces overlap, so one fades into the next.

The heavy work runs in a worker ([worker.js](worker.js)), so the page stays responsive. The first example opens in about
3 seconds on a laptop, and three recordings of one minute take 7 ([all times](docs/RESULTS.md#speed)).

## Every claim and its check

| Claim | Result | Check |
|---|---|---|
| Recordings of the same moment are matched, also with noises in them | 43 of 43 meetings, usually within 1.6 ms, at most 6 ms | [test_meetings.mjs](tests/test_meetings.mjs) |
| Recordings of something else are refused | 129 of 129 pairs | [test_meetings.mjs](tests/test_meetings.mjs) |
| Short recordings of something else are refused too | 515 of 516 pairs of 4 seconds | [all results](docs/RESULTS.md#short-recordings) |
| It also works at dinner parties it was never tuned on | 30 of 30 pieces of dinner parties, usually within 6.6 ms | [test_dinners.mjs](tests/test_dinners.mjs) |
| The noise is turned down in the saved sound | Talking is 10.1 dB above it, instead of 8.1 dB below it | [test_meetings.mjs](tests/test_meetings.mjs) |
| It works for noises that were not used while making it | Talking is 8.8 dB above them, instead of 9.6 dB below | [test_meetings.mjs](tests/test_meetings.mjs) with `other` |
| In the first example, the cough no longer changes the sentence | "never" in 36 of 36 tries, instead of 4 | [test_never.py](tests/test_never.py) |
| The tests notice when a rule is broken | 23 of 23 bugs, put in on purpose, are caught | [test_bugs.mjs](tests/test_bugs.mjs) |
| More words are heard at real dinner parties, with nothing added | 52.4%, against 47.3% on one device | [test_dinners.mjs](tests/test_dinners.mjs), then [test_words.py](tests/test_words.py) |
| Words hidden by a noise come back | 39.3% heard, against 35.6% with a published method | [test_meetings.mjs](tests/test_meetings.mjs), then [test_words.py](tests/test_words.py) |
| Recordings without a noise do not lose words | 52.4% of the words heard, against 52.3% on the devices themselves | the same |
| A covered phone is noticed in real meetings | Used 17% of that time with three phones and 25% with two | [test_meetings.mjs](tests/test_meetings.mjs) |
| Music is cleaner than on the best phone | In 11 of 12 cases, by up to 38 dB | [test_benchmark.mjs](tests/test_benchmark.mjs) |
| No other route is cheaper | 10,000 random cases, compared with all 44,695,000 possible routes | [test_reliability.mjs](tests/test_reliability.mjs) |
| The Fourier transform is right | 1,200 transforms agree with the textbook sum to 8 decimals | [test_reliability.mjs](tests/test_reliability.mjs) |
| The clean take is closer to the true sound than the best single phone | In 976 of 1,056 simulated scenes | [test_many.mjs](tests/test_many.mjs) |
| Four-second recordings are lined up too | Within 2 ms in 1,056 of 1,056 simulated scenes | [test_many.mjs](tests/test_many.mjs) |
| Quiet recordings work just as well | The same choice at 30 dB quieter, and silent pauses do no harm | [faults.test.mjs](tests/faults.test.mjs) |
| Phones that clip or stop are avoided | Under 5% is used | [faults.test.mjs](tests/faults.test.mjs) |
| The order of the files does not matter | All six orders agree | [faults.test.mjs](tests/faults.test.mjs) |
| Clocks of different speeds are followed | 70 millionths measured to within 5 | [align.test.mjs](tests/align.test.mjs) |
| The page works, also after five kinds of noise, a wrong file and a bad one | 50 checks in Chrome, Firefox and WebKit | [browser_test.py](tests/browser_test.py) |
| It fits in 300 lines | Counted by the organisers' script | [test.yml](.github/workflows/test.yml) |
| It keeps working through long use | 10 rounds of other examples, comparisons cut off, noises added and taken out, saved files and your own files: memory stays between 12 and 20 MB, old sounds are freed, no errors. It found one bug, now fixed: opening the same files again after an example did nothing | [test_endurance.py](tests/test_endurance.py), [its last run](evidence/endurance.json) |
| The numbers in this README are the measured ones | 11 of them are compared with a fresh run, which fails if one differs | `npm run judge`, [its last run](evidence/judge.json) |

The tests in Node.js, the 10,000 random cases and simulated scenes with their quality limits, the bugs on purpose, the page checks and the line count also [run on GitHub](https://github.com/TushxrTxndon/CoughCut/actions) after every change.

### Where the 300 lines went

| File | Lines | Job |
|---|---:|---|
| [align.js](align.js) | 61 | Find out when each recording started, or refuse it |
| [repair.js](repair.js) | 64 | Find the noise, choose the cheapest route around it, and turn down its echo |
| [spectrum.js](spectrum.js) | 58 | The Fourier transform, loudness, and blending and joining the pieces |
| [worker.js](worker.js) | 13 | Run those three, and add a noise on request |
| [app.js](app.js) | 78 | The page: examples, files, waveforms, the playhead, comparing, playing |
| [wav.js](wav.js) | 7 | Write the sound file |
| [index.html](index.html), [style.css](style.css) | 19 | What you see |

## Run it yourself

Browsers do not load JavaScript modules from a plain file, so start a small web server in this folder:

```
python -m http.server 8000
```

Then open http://localhost:8000. It works in Chrome, Firefox and WebKit, the engine of Safari.

| Check | Command | Needs |
|---|---|---|
| **Everything quick, in one go** | `npm run judge`: the tests, the bugs on purpose, the random cases and the official line count side by side, one pass or fail, and a check that this README states every number they measured. It writes what was run, on which revision and machine, with which seed, to [evidence/judge.json](evidence/judge.json) | Node.js 22 or newer, Python 3, internet, about 4 minutes |
| Tests | `npm test` | Node.js 22 or newer |
| The page itself | `python tests/browser_test.py` | Chrome, `pip install playwright` |
| Long use | `python tests/test_endurance.py` | the same, about 5 minutes |
| Meetings | `node tests/test_meetings.mjs`, and the six other noises with `node tests/test_meetings.mjs other` | ffmpeg, internet, 3 GB of temporary space, about 4 minutes |
| Words in those meetings | `python tests/test_words.py` | the line above, `pip install faster-whisper numpy scipy` |
| Dinner parties | `node tests/test_dinners.mjs`, then `python tests/test_words.py dinners` | the same |
| "Now" or "never" | `python tests/test_never.py` | the same |
| Random cases | `node tests/test_reliability.mjs`, and 1,056 scenes with `node tests/test_many.mjs` | Node.js, about 1 and 3 minutes |
| Speed | `python tests/test_speed.py` | Chrome, `pip install playwright numpy psutil` |
| Bugs on purpose | `node tests/test_bugs.mjs` | Node.js, about 1 minute |
| Bugs written by rule, 442 of them | `node tests/test_mutants.mjs` | Node.js, about 20 minutes |
| Concerts | `node tests/test_benchmark.mjs` | ffmpeg, internet |
| Your own ears | [Blind listening test](https://tushxrtxndon.github.io/CoughCut/tests/test_listening.html) | Headphones, 5 minutes. [How it works](docs/LISTENING.md) |

## Good to know

- A noise that every phone hears equally stays in: it sounds like part of the event, such as applause.
- Three recordings work better than two: a covered phone is noticed more often, and there is more to blend.

## Credits

- The first example and the one with the sneeze are 19 seconds of a meeting from [NOTSOFAR-1](https://huggingface.co/datasets/microsoft/NOTSOFAR) by Microsoft
  ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)): MTG_32256, recorded by three devices on the table (sc_rockfall_1,
  sc_panacast_0 and sc_rockfall_2). It was cut, evened out in volume, and given noises that reach the other devices 36 dB quieter.
  They come from [Freesound](https://freesound.org) and are in the public domain (CC0): coughs by Sempoo (123896) and sagetyrtle (63679),
  sneezes by sagetyrtle (54505) and domrodrig (119102), an alarm clock by hookhead (13613) and a knock by payattention (81001).
- Two more examples are from other NOTSOFAR-1 meetings (CC BY 4.0), recorded by sc_plaza_0, sc_rockfall_0 and sc_meetup_0: the baby, the dog and
  the alarm from MTG_32311, and "Too hard" from MTG_32005. They were cut and evened out in volume. The first got the sounds below, 30 dB
  quieter on the other devices. In the second, the alarm was added to all three.
- "Real room" was recorded for this project on three phones. Phone A is as it was; phones B and C lost their first 2.5 seconds,
  where we were still setting up. All three end after "into the lab", and are saved in the same format as the other examples.
- "Dinner party" is from [DiPCo](https://huggingface.co/datasets/huckiyang/DiPCo) by Amazon
  ([CDLA-Permissive 1.0](https://cdla.dev/permissive-1-0/)): session S08, devices U01, U02 and U03. It was only cut and evened out in volume.
- The sounds to try are by Sempoo (cough, 123896), sagetyrtle (sneeze, 54505), the_yura (baby, 211527), InDaHouse20 (dog, 114587) and hookhead
  (alarm, 13613), all from Freesound and in the public domain (CC0).
- The listening test has 12 pieces of other NOTSOFAR-1 meetings (CC BY 4.0), cut, mixed with those six noises and processed as it says in
  [LISTENING.md](docs/LISTENING.md).
- The meeting test downloads NOTSOFAR-1 and noises from [ESC-50](https://github.com/karolpiczak/ESC-50) (CC BY-NC). The concert clips
  belong to the authors of [Audio Enhancement from Multiple Crowdsourced Recordings](https://arxiv.org/abs/2408.17434) (Aziz, Adi and
  Peleg, 2024) and are downloaded from their page. The dinner test
  downloads other parts of DiPCo. The listening scores come from Microsoft's
  [DNSMOS](https://github.com/microsoft/DNS-Challenge/tree/master/DNSMOS). Apart from the pieces of NOTSOFAR-1
  and DiPCo named above, none of these are in this repository.
- The code has the [MIT licence](LICENSE).
- Written with AI help: Claude wrote the code and tests, and Astra suggested the idea, reviewed the plan and the result, and
  wrote [test_reliability.mjs](tests/test_reliability.mjs).
- The video was made with AI tools too. Its voice is [Kokoro](https://github.com/hexgrad/kokoro) (the af_heart voice, run locally), and its
  music was generated in code for it. Every waveform, noise mark, start time and route in it comes from the recordings and from what the page computed.
