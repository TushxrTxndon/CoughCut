# All results

Every table can be made again with the command above it. Speech recognition varies by about one point from run to run.

"Background" and "overall sound" are what Microsoft's DNSMOS model expects listeners to say, from 1 to 5. No people have rated the sound
yet: [the blind test for that](LISTENING.md) is ready.
"Words wrong" counts missed, changed and added words over the whole recording. For single devices it shows the best of the three,
which is only known afterwards.

**What exactly was measured.** Blending is the last step, and it mixes the phones, so it cannot always be measured apart.

| Numbers | Sound they describe |
|---|---|
| "Never", all tables with words and background, "in the saved sound", closer to the true sound in the random cases | The saved sound, with everything |
| "Before blending", and all concerts | The same choices and the turned-down echo, but not blended |
| Lined up, refused, time spent on a device | The choices, not a sound |

## Meetings with added noises

`node tests/test_meetings.mjs`, then `python tests/test_words.py`

40 seconds from each of 43 [NOTSOFAR-1](https://huggingface.co/datasets/microsoft/NOTSOFAR) meetings, three devices each. Every 2.4 seconds
a real cough, sneeze, knock, clap, alarm or burst of typing is added beside one of them. The others hear it 15 dB quieter and through a
simulated room: a little later, and with an echo that takes half a second to fade by 60 dB. All of that happens before the recordings are
lined up. Versions of CoughCut were compared on these same meetings, so on new ones the numbers may differ a little.

| | Result |
|---|---|
| Meetings lined up, with the noise in them | 43 of 43, usually within 1.6 ms, at most 6 ms |
| Pairs from different meetings refused | 129 of 129 |
| Talking compared with the noise, on the device beside it | 8.1 dB below it |
| Talking compared with the noise, before blending | 10.7 dB above it |
| Talking compared with the noise, in the saved sound | 10.1 dB above it |
| Time spent on the device beside a noise | 4.1% |
| Time spent on a covered device (20 dB quieter for 1.5 seconds), of three | 17.2% |
| Time spent on a covered device, of two | 24.5% (33.1% before its limits were changed) |

Before CoughCut had a rule for covered devices, it spent 84% (of three) and 98% (of two) of that time on them, measured on 11 of the meetings.

Before blending, talking and noise go through the same choices separately, so what is left of each can be measured. Blending works on the
mixture. So for the saved sound, the same recordings are made twice with the same choices, with and without the noises, and everything that
differs counts as noise. Blending costs half a decibel there, and brings back words (below).

### Other noises

`node tests/test_meetings.mjs other` adds six kinds of noise that were never used while CoughCut was made, to the same meetings. 43 of 43 are lined up,
and 2.1% of the time is spent on the device beside a noise. This is how loud the talking is compared with each kind (each was added 107 or 108 times):

| Noise | Time on the device beside it | Talking, on that device | Talking, in the saved sound |
|---|---:|---:|---:|
| Coughing | 3.3% | -12.3 dB | 6.3 dB |
| Sneezing | 7.7% | -10.5 dB | 8.4 dB |
| Knocking on a door | 1.8% | -8.8 dB | 7.2 dB |
| Clapping | 0.0% | -9.3 dB | 10.0 dB |
| Alarm clock | 8.7% | -0.5 dB | 16.9 dB |
| Typing | 3.0% | -7.4 dB | 11.5 dB |
| **New:** crying baby | 0.1% | -7.1 dB | 11.9 dB |
| **New:** barking dog | 4.6% | -10.5 dB | 9.1 dB |
| **New:** laughing | 0.1% | -13.0 dB | 4.4 dB |
| **New:** breaking glass | 6.6% | -6.0 dB | 13.2 dB |
| **New:** car horn | 1.3% | -9.7 dB | 7.6 dB |
| **New:** siren | 0.1% | -11.3 dB | 6.5 dB |
| All six new ones | 2.1% | -9.6 dB | 8.8 dB |

The example with the baby and the dog showed a bug. On recordings that were silent in more than half of the time, which noise suppression in phones can cause, CoughCut
took that silence for the usual loudness and stopped with an error. And recordings 30 dB quieter could end on other phones than the same ones at a normal volume.
Now silence does not count, and [two tests](../tests/faults.test.mjs) check both.

### Covered devices

With two devices, a covered one has to be 12 dB quieter than the other and 6 dB below its own normal level. These limits were partly chosen on
these meetings. They help most when a device is covered well: one that is only 12 dB quieter for half a second is still missed as often as before
(67.9%, and 67.4% before).

### Words

| Sound | Words heard during a noise | Words wrong | Background | Overall sound |
|---|---:|---:|---:|---:|
| The device beside the noise | 28.1% | 63.3% | 1.56 | 1.37 |
| Average of all three | 32.7% | 66.4% | 1.22 | 1.16 |
| Leaving out the loud ones | 35.2% | 62.4% | 1.64 | 1.38 |
| CoughCut before it blended phones | 34.3% | 65.5% | 2.32 | 1.83 |
| That device, without the noise | 52.5% | 50.9% | 2.69 | 2.08 |

Blending was added after that. This is the current version, on the same meetings with the same noises in other simulated rooms:

| Sound | Words heard during a noise | Words wrong | Background | Overall sound |
|---|---:|---:|---:|---:|
| The device beside the noise | 28.0% | 63.8% | 1.56 | 1.37 |
| Average of all three | 33.4% | 65.1% | 1.24 | 1.18 |
| Leaving out the loud ones | 35.6% | 62.6% | 1.66 | 1.38 |
| **CoughCut** | **39.3%** | **61.1%** | **2.22** | **1.79** |
| That device, without the noise | 52.3% | 50.9% | 2.68 | 2.08 |

Per meeting, CoughCut hears 3.8 points more words during a noise than "leaving out the loud ones" (95% range 1.8 to 5.8, better in 29
meetings and worse in 12), 6.1 more than the average of all three (4.0 to 8.1) and 11.8 more than the device beside the noise (9.3 to 14.3).

"Words wrong" adds up three kinds of mistakes. For every 100 words that were spoken:

| Sound | Replaced by another word | Missing | Added, but never said |
|---|---:|---:|---:|
| The device beside the noise | 26.0 | 34.8 | **4.3** |
| Average of all three | 27.8 | 32.4 | 4.9 |
| Leaving out the loud ones | 25.9 | 32.3 | **4.3** |
| **CoughCut** | **24.8** | **31.1** | 5.2 |

### Does it harm recordings that nothing disturbed?

No words are lost. The same 43 meetings went through CoughCut once more, without the added noises. The words are counted in the same moments as above:

| Sound | Words heard | Words wrong | Background | Overall sound |
|---|---:|---:|---:|---:|
| One device (average of three) | 52.3% | **50.9%** | 2.68 | 2.08 |
| CoughCut | **52.4%** | 53.0% | **2.91** | **2.13** |

It hears as many words as the devices themselves: 0.1 points fewer per meeting (95% range 2.5 fewer to 2.2 more), better in 21 meetings and worse
in 21. Over the whole recording it makes 53 mistakes per 100 words, and the devices 52 on average (51 the best one, which is only known
afterwards). It misses fewer words (29 instead of 31) and adds or replaces more (24 instead of 22).

### Older comparisons

When blending was added, it was also compared with the version just before it: 39.3% of the words instead of 34.8%, 4.9 points more per
meeting (2.8 to 7.1).

"Leaving out the loud ones" is the idea of [Aziz, Adi and Peleg](https://arxiv.org/abs/2408.17434), rebuilt for this test
([test_others.mjs](../tests/test_others.mjs)), not their own program.

An earlier version of this test added the noise after lining up, as an exact copy on every device. That was too easy: it gave 42.1% of
the words, and hid that turning down the echo cost words in a room.

## Dinner parties with nothing added

`node tests/test_dinners.mjs`, then `python tests/test_words.py dinners`

30 pieces of 40 seconds from five [DiPCo](https://huggingface.co/datasets/huckiyang/DiPCo) dinner parties: four people talking over each
other, cutlery and music. This is the evaluation half of the dataset. Settings were only chosen on the other half.

| Sound | Words heard | Words wrong | Background | Overall sound |
|---|---:|---:|---:|---:|
| One device (average of three) | 47.3% | **75.4%** | 1.55 | **1.40** |
| Average of all three | 48.3% | 78.8% | 1.34 | 1.24 |
| Leaving out the loud ones | 45.7% | 80.3% | **1.61** | 1.38 |
| **CoughCut** | **52.4%** | 75.9% | 1.49 | 1.36 |

"Words wrong" adds up three kinds of mistakes. For every 100 words that were spoken:

| Sound | Replaced by another word | Missing | Added, but never said |
|---|---:|---:|---:|
| One device (average of three) | 34.5 | 18.2 | **24.0** |
| Average of all three | 38.1 | **13.6** | 27.1 |
| Leaving out the loud ones | 35.9 | 18.4 | 26.0 |
| **CoughCut** | **31.8** | 15.7 | 28.4 |

So more words come out right, and fewer get lost. But the recogniser also writes down more words that the sentences of the dataset do not have.
Together that makes as many mistakes as the best device, which is only known afterwards.

All 30 pieces were lined up, usually within 6.6 ms and at most 32 ms. Sound needs 3 ms per metre, so part of that is the size of the room.
Per piece, CoughCut hears 5.1 points more words than one device (95% range 2.7 to 7.6), 4.5 more than the average of all three (1.8 to 7.3)
and 7.2 more than "leaving out the loud ones" (4.3 to 10.6). The background is about the same. Before it blended phones it heard 45.6% of the words.

## Short recordings

Pieces of those 43 meetings, with the noises in them. "Before" looked at pieces of 3 seconds. Now a recording is compared in at least 13
pieces, which are shorter when the recordings are short, and the pieces have to agree.

| Length | Usual error before | Now | Further than 8 ms off before | Now |
|---|---:|---:|---:|---:|
| 4 seconds | 3.9 ms | 3.1 ms | 17 of 172 | 12 of 172 |
| 5 seconds | 3.9 ms | 2.8 ms | 14 of 172 | 9 of 172 |
| 7 seconds | 3.7 ms | 2.7 ms | 8 of 172 | 5 of 172 |
| 10 seconds | 2.1 ms | 2.4 ms | 3 of 172 | 0 of 172 |
| 20 seconds | 1.7 ms | 1.9 ms | 0 of 172 | 0 of 172 |

| Length | Recordings of something else accepted, without the rule that pieces agree | With it | True matches kept |
|---|---:|---:|---:|
| 2 seconds | 187 of 516 | 27 of 516 | they share too little: 17 of 344 |
| 3 seconds | 52 of 516 | 3 of 516 | 337 of 344 |
| 4 seconds | 22 of 516 | 1 of 516 | 342 of 344 |
| 6 seconds | 12 of 516 | 1 of 516 | 344 of 344 |
| 10 seconds | 6 of 516 | 1 of 516 | 343 of 344 |

The limit of 12 ms was chosen on these same pieces.

## Random cases

`node tests/test_reliability.mjs`, and again with `--challenge --seed=91307`

| | Result |
|---|---|
| Choosing phones: random cases where the choice is as cheap as the best of all possible routes | 10,000 of 10,000, against 44,695,000 routes |
| Fourier transforms that agree with the textbook sum | 1,200 of 1,200 |
| Simulated four-second scenes lined up within 2 ms, two batches | 192 of 192 (114 before) |
| The clean take is closer to the true sound than the best single phone, two batches | 179 of 192 (120 at first) |
| Unrelated or silent recordings refused | 47 of 48 |

The scenes are random notes, with noises at known places. The clean take loses mostly with two phones when one of them is covered: it wins
15 of those 24 scenes, and won 10 before the limits for covered phones were changed. GitHub runs both batches after every change. They fail
below 94 of 96 scenes lined up, 85 of 96 better than the best phone, or 23 of 24 refused.

### 1,056 other scenes

`node tests/test_many.mjs`

Those two batches were looked at while CoughCut was made. So this runs eleven more that were not used to
choose anything: seeds 1 to 11, every second one harder.

| Phones | What is wrong | Scenes | Within 2 ms | Better than the best phone | Gain: middle | Worst 5% below | Worst |
|---:|---|---:|---:|---:|---:|---:|---:|
| 2 | A noise beside each in turn, which no other phone hears | 132 | 132 | 132 | 17.6 dB | 13.2 dB | 9.6 dB |
| 2 | ... which the other hears 15 dB quieter | 132 | 132 | 132 | 14.5 dB | 8.0 dB | 7.0 dB |
| 2 | ... which the other hears 6 dB quieter | 132 | 132 | 130 | 1.2 dB | 0.5 dB | -0.6 dB |
| 2 | No noise, but each is covered in turn | 132 | 132 | **87** | 2.4 dB | -8.4 dB | -16.4 dB |
| 3 | A noise beside each in turn, which no other phone hears | 132 | 132 | 132 | 14.7 dB | 10.7 dB | 9.0 dB |
| 3 | ... which the others hear 15 dB quieter | 132 | 132 | 132 | 12.3 dB | 6.9 dB | 6.1 dB |
| 3 | ... which the others hear 6 dB quieter | 132 | 132 | 100 | 0.7 dB | -0.7 dB | -1.0 dB |
| 3 | No noise, but each is covered in turn | 132 | 132 | 131 | 12.0 dB | 3.0 dB | -0.2 dB |
| | **All** | **1,056** | **1,056** | **976 (92%)** | 11.2 dB | -0.5 dB | -16.4 dB |

263 of 264 unrelated or silent recordings were refused. Every scene is four seconds of random notes, made by the same program, so these are
many cases of eight situations, not 1,056 kinds of recordings. The script prints the command that repeats each of the worst scenes, for example
`node tests/test_reliability.mjs --seed=8 --challenge --case=9`.

**What did not work.** The weak spot is a covered microphone with only two phones. A better rule for it seemed easy: a phone is covered when it drops
6 dB below its *own* usual level while the other one does not rise. On 48 simulated scenes of that kind it won 40 instead of 35. But on the real
meetings, a noise in a pause looks just like that. Time on a covered device fell from 23.6% to 18.7%, but time beside a noise rose from 8.5% to 11.5%
(all pairs of devices). Coughs are more common than hands over microphones, so the old rule stays. Three phones do not have this problem.

## Speed

`python tests/test_speed.py`

From choosing the files until the clean take can be played and saved: reading them, lining up, repairing, drawing and writing the WAV file. Chrome 159,
Windows 11, 12 cores, plugged in, with a new page for each run. The middle of five runs, or of three for 5 minutes. In brackets, the most memory
that the page needed.

| Length of each recording | 2 phones | 3 phones | 5 phones |
|---|---:|---:|---:|
| 10 seconds | 1.0 s (274 MB) | 1.7 s (291 MB) | 2.6 s (296 MB) |
| 30 seconds | 2.9 s (314 MB) | 4.3 s (349 MB) | 6.4 s (392 MB) |
| 1 minute | 4.7 s (384 MB) | 6.7 s (437 MB) | 11.0 s (517 MB) |
| 5 minutes, the longest allowed | 23.1 s (956 MB) | 32.7 s (1.2 GB) | 52.2 s (1.5 GB) |

Opening the page takes 2.4 to 3.0 seconds until the first example is ready. Saving needs no time of its own, because the file is already made. A laptop on
battery can be several times slower. Phones were not measured.

## When it works, and when it does not

| What happens | What CoughCut does | Try it |
|---|---|---|
| A cough, a crying baby, a dog or an alarm beside one phone | Uses another phone there | The first three examples, or the button under the player |
| Two phones disturbed at once, the third not | Uses the third | `node --test --test-name-pattern="two phones disturbed"` |
| A phone stops recording | Never uses the missing part | `node --test --test-name-pattern="stops recording"` |
| A covered phone, three phones | Avoids it 83% of the time | `node tests/test_meetings.mjs` |
| A covered phone, two phones | Avoids it 76% of the time | `node tests/test_meetings.mjs` |
| Recordings of something else | Refuses them | `node --test --test-name-pattern=refuses` |
| **Every phone disturbed at the same moment** | The noise stays, marked in red | Choose the clean take and press "beside the phone you hear" three times |
| **A noise that all phones hear equally** | It stays: it sounds like part of the event | `node tests/test_benchmark.mjs`, "6 dB quieter" |
| **The same sound repeated without change** | Refuses to guess which repeat is the right one | `node --test --test-name-pattern=loop` |

## What each idea adds

Words heard during a noise, and the background, on those 43 meetings. Each idea was tried on its own.

| Idea | Words | Background |
|---|---:|---:|
| Always choosing the right phone, as if the noises were known (22 meetings) | 35.0% instead of 32.9% | 2.02 instead of 2.05 |
| Taking each band from whichever phones agree (22 meetings) | 33.9% instead of 32.9% | 2.00 instead of 2.05 |
| Removing the noise perfectly from the chosen phone (22 meetings) | 46.5% instead of 32.9% | 2.90 instead of 2.05 |
| Not turning down the echo at all | 35.6% | 1.85 |
| Turning it down as before, for a quarter of a second around each moment | 33.3% | 2.02 |
| **Turning it down while it fades in the room** | 34.2% | 2.28 |
| **... and blending the loudness of all undisturbed phones** | 39.3% | 2.18 |
| ... also blending slightly noisy ones (8 dB instead of 5) | 38.9% | 2.12 |
| ... blending only the cleanest ones (3 dB) | 36.6% | 2.28 |

More ways to blend, compared on 24 of the meetings. None of them hears more words, so the plain average stays:

| Blend | Words | Background |
|---|---:|---:|
| **Plain average of all undisturbed phones** | 34.5% | 2.10 |
| Cleaner phones count more | 33.7% to 33.9% | 2.12 |
| Average in decibels | 33.7% | 2.19 |
| Limiting a phone that is louder than the middle one | 32.0% | 2.17 |
| No blending while no phone is disturbed | 32.0% | 2.21 |

So choosing phones is nearly as good as it can be. What is left is the noise that every phone hears.

## Concerts

`node tests/test_benchmark.mjs`

Three concerts recorded by people in the audience, with noise added to one phone at a time. How much further the music stands above the
noise than on the best single phone:

| Recordings | Noise reaching the other phones | Improvement |
|---|---|---|
| 3 | None | 20 to 38 dB |
| 2 | None | 6.5 to 22 dB |
| 3 | 14 dB quieter | 5 to 11 dB |
| 3 | 6 dB quieter | -0.3 to 1.3 dB |

It was better in 11 of 12 cases and 0.3 dB worse in one. Music and noise are measured apart here, so blending is left out: these
are not numbers for the saved file.

## Bugs put in on purpose

`node tests/test_bugs.mjs`

| Bug | Caught by |
|---|---|
| Accepts recordings of something else | refuses a loop that fits in many places |
| Accepts a match whose pieces disagree | refuses claps with a similar rhythm, because the pieces of the match disagree |
| Looks at long pieces only, where one noise can decide | in four seconds, a loud noise that reaches every phone does not shift the match |
| Skips the fine matching | finds start times to 2 ms, at the start, middle and end |
| Ignores that clocks drift | in a long recording, follows clocks that run at different speeds |
| Trusts the quietest phone, even one that is covered | a covered phone, while the others do not agree exactly |
| Lets two coughs confirm each other | a loud cough beside two phones at once: they do not confirm each other, so it uses the third |
| Takes a muted pause for a phone that stopped | stays on a phone that mutes itself in the pauses |
| Counts the silence in pauses as the usual loudness | phones that are silent most of the time, as noise suppression makes them, still give a sound |
| Hears nothing in quiet recordings | identical recordings come back unchanged |
| Does not notice a phone that stopped | the clean take is never silent while a phone has sound |
| Takes a good phone for covered when both others are noisy | a good phone is not taken for a covered one when two others rustle in a pause |
| Takes a quiet moment for a covered phone when there are two | two phones are enough |
| Forgets that a room keeps an echo alive | the faint echo of a noise is turned down, but talking over it stays |
| Does not even out the tone | two phones are enough |
| Changes phones for free | avoids a phone that is covered up |
| Changes phones in the middle of a word | no other route is cheaper: checked against all 6561 routes, 50 times |
| Chooses each moment on its own, not the whole route | avoids a phone that is covered up |
| Leaves the echo of a noise in | the faint echo of a noise is turned down, but talking over it stays |
| Turns the talking down together with the echo | identical recordings come back unchanged |
| Blends in a phone that has a noise | a pitch that is faint on one phone comes back from the others, but not from a noisy one |
| Never blends the phones | a pitch that is faint on one phone comes back from the others, but not from a noisy one |
| Joins pieces without overlapping them | identical recordings come back unchanged |

23 of 23 are caught. Without a bug, nothing fails.

## Bugs written by rule

The 23 bugs above were chosen by hand. [test_mutants.mjs](../tests/test_mutants.mjs) writes them by rule instead: in the four engine files
it makes every change a typo could make, one at a time (`<` for `<=`, `+` for `-`, `max` for `min`, `&&` for `||`, a number one higher, and so
on), and runs the quick tests on each. 442 changes, about 20 minutes on 16 cores.

| Kind of change | Noticed by a test |
|---|---:|
| Arithmetic and logic | 208 of 261 (80%) |
| A tuned number one higher, such as 100 Hz for 101 Hz or 15 dB for 16 dB | 67 of 152 (44%) |
| `<` for `<=`, between two measured values | 3 of 29 |
| All | 278 of 442 (63%) |

Most changes that pass are harmless by design. A threshold found by measuring can move by one without a different answer, and two
measured levels are practically never exactly equal. Others pointed at real gaps, and three tests now close them: the WAV header is
checked field by field, a recording that starts later must come back as its own samples moved, and two identical recordings must come
back to 0.00001. Every change that still passes is listed by `node tests/test_mutants.mjs --list`.
