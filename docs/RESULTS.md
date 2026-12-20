# All results

Every table can be made again with the command above it. Speech recognition varies by about one point from run to run.

"Background" and "overall sound" are what Microsoft's DNSMOS model expects listeners to say, from 1 to 5. No people have rated the sound yet.
"Words wrong" counts missed, changed and added words over the whole recording. For single devices it shows the best of the three,
which is only known afterwards.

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
| Talking compared with the noise, in the clean take | 10.7 dB above it |
| Time spent on the device beside a noise | 4.1% |
| Time spent on a covered device (20 dB quieter for 1.5 seconds), of three | 17.3% |
| Time spent on a covered device, of two | 33.1% |

Before CoughCut had a rule for covered devices, it spent 84% (of three) and 98% (of two) of that time on them, measured on 11 of the meetings.

The first line is from the current version. The others were measured just before short recordings were lined up better, which moves these
recordings by about a millisecond.

To measure the noise, talking and noise go through the same choices separately, so that what is left of each can be measured. The blending of step 5 cannot be
split like that, so it is left out of these two lines.

### Words

| Sound | Words heard during a noise | Words wrong | Background | Overall sound |
|---|---:|---:|---:|---:|
| The device beside the noise | 28.1% | 63.3% | 1.56 | 1.37 |
| Average of all three | 32.7% | 66.4% | 1.22 | 1.16 |
| Leaving out the loud ones | 35.2% | 62.4% | 1.64 | 1.38 |
| CoughCut before it blended phones | 34.3% | 65.5% | 2.32 | 1.83 |
| That device, without the noise | 52.5% | 50.9% | 2.69 | 2.08 |

Blending was added after that, and compared on the same meetings with the same noises in other simulated rooms:

| Sound | Words heard during a noise | Words wrong | Background | Overall sound |
|---|---:|---:|---:|---:|
| Leaving out the loud ones | 35.1% | 63.3% | 1.66 | 1.39 |
| CoughCut before it blended phones | 34.8% | 65.9% | 2.27 | 1.81 |
| **CoughCut** | **39.3%** | **62.0%** | 2.18 | 1.78 |

Per meeting, CoughCut hears 4.9 points more words during a noise than without blending (95% range 2.8 to 7.1), and 4.5 points more than
"leaving out the loud ones" (2.1 to 7.0).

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
| One device (average of three) | 47.4% | **74.5%** | 1.55 | **1.40** |
| Average of all three | 47.8% | 77.1% | 1.34 | 1.24 |
| Leaving out the loud ones | 45.1% | 78.3% | **1.61** | 1.38 |
| **CoughCut** | **50.8%** | 76.1% | 1.50 | 1.37 |

All 30 pieces were lined up, usually within 6.6 ms and at most 32 ms. Sound needs 3 ms per metre, so part of that is the size of the room.
Per piece, CoughCut hears 2.8 points more words than one device (95% range 0.3 to 5.3), 3.0 more than the average of all three (0.3 to 5.7)
and 5.3 more than "leaving out the loud ones" (2.2 to 8.7). It also writes down more words that were not said, so over everything it makes
slightly more mistakes than the best device, and the background is about the same. Before it blended phones it heard 45.6% of the words.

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
| The clean take is closer to the true sound than the best single phone, two batches | 174 of 192 (120 before) |
| Unrelated or silent recordings refused | 47 of 48 |

The scenes are random notes, with noises at known places. The clean take loses mostly with two phones when one of them is covered: it wins
10 of those 24 scenes.

## When it works, and when it does not

| What happens | What CoughCut does | Try it |
|---|---|---|
| A cough, sneeze or alarm beside one phone | Uses another phone there | The example, or the cough button |
| Two phones disturbed at once, the third not | Uses the third | `node --test --test-name-pattern="two phones disturbed"` |
| A phone stops recording | Never uses the missing part | `node --test --test-name-pattern="stops recording"` |
| A covered phone, three phones | Avoids it 83% of the time | `node tests/test_meetings.mjs` |
| A covered phone, two phones | Avoids it 67% of the time | `node tests/test_meetings.mjs` |
| Recordings of something else | Refuses them | `node --test --test-name-pattern=refuses` |
| **Every phone disturbed at the same moment** | The noise stays, marked in red | Press the cough button three times without moving |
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
| 2 | None | 7 to 22 dB |
| 3 | 14 dB quieter | 5 to 11 dB |
| 3 | 6 dB quieter | -1 to 1 dB |

It was better in 11 of 12 cases and 1.0 dB worse in one. Music and noise are measured apart here, so blending is left out.

## Bugs put in on purpose

`node tests/test_bugs.mjs`

| Bug | Caught by |
|---|---|
| Accepts recordings of something else | refuses a recording of something else |
| Accepts a match whose pieces disagree | refuses claps with a similar rhythm, because the pieces of the match disagree |
| Looks at long pieces only, where one noise can decide | in four seconds, a loud noise that reaches every phone does not shift the match |
| Skips the fine matching | finds start times to 2 ms, at the start, middle and end |
| Ignores that clocks drift | in a long recording, follows clocks that run at different speeds |
| Trusts the quietest phone, even one that is covered | a covered phone, while the others do not agree exactly |
| Takes a good phone for covered when both others are noisy | a good phone is not taken for a covered one when two others rustle in a pause |
| Takes a quiet moment for a covered phone when there are two | two phones are enough |
| Forgets that a room keeps an echo alive | the faint echo of a noise is turned down, but talking over it stays |
| Blends in a phone that has a noise | a pitch that is faint on one phone comes back from the others, but not from a noisy one |
| Never blends the phones | the same |
| Lets two coughs confirm each other | a loud cough beside two phones at once: they do not confirm each other, so it uses the third |
| Takes a muted pause for a phone that stopped | stays on a phone that mutes itself in the pauses |
| Does not notice a phone that stopped | changes from one phone to another in the pauses |
| Does not even out the tone | avoids a phone that stops recording |
| Changes phones for free | avoids a phone that is covered up |
| Changes phones in the middle of a word | avoids a phone that is covered up |
| Chooses each moment on its own, not the whole route | avoids a phone that is covered up |
| Leaves the echo of a noise in | the faint echo of a noise is turned down, but talking over it stays |
| Turns the talking down together with the echo | the faint echo of a noise is turned down, but talking over it stays |
| Takes a phone that stopped for a repaired noise | finds the three coughs that were left out, and where |
| Counts one loud word as a noise | one loud word beside a phone does not count as a noise |
| Joins pieces without overlapping them | identical recordings come back unchanged |

23 of 23 are caught. Without a bug, nothing fails.
