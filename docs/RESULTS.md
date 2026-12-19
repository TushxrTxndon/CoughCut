# All results

Every table can be made again with the command above it. Speech recognition varies by about one point from run to run.

"Background" and "overall sound" are what Microsoft's DNSMOS model expects listeners to say, from 1 to 5. No people have rated the sound yet.
"Words wrong" counts missed, changed and added words over the whole recording. For single devices it shows the best of the three,
which is only known afterwards.

## Meetings with added noises

`node tests/test_meetings.mjs`, then `python tests/test_words.py`

40 seconds from each of 43 [NOTSOFAR-1](https://huggingface.co/datasets/microsoft/NOTSOFAR) meetings, three devices each. Every 2.4 seconds
a real cough, sneeze, knock, clap, alarm or burst of typing is added beside one of them, 15 dB quieter at the others. 11 of these meetings
were used to choose settings.

| Sound | Words heard during a noise | Words wrong | Background | Overall sound |
|---|---:|---:|---:|---:|
| The device beside the noise | 30.6% | 59.5% | 1.64 | 1.40 |
| Average of all three | 33.0% | 65.3% | 1.30 | 1.19 |
| Leaving out the loud ones | 37.3% | 59.7% | 1.58 | 1.33 |
| **CoughCut** | **42.1%** | **59.5%** | **2.21** | **1.79** |
| That device, without the noise | 53.1% | 48.3% | 2.68 | 2.08 |

Over the 43 meetings, CoughCut hears more words during a noise than

- the device beside it: 11.8 points on average (95% range 9.1 to 14.5), better in 37 meetings and worse in 5
- the average of all three: 9.6 points (6.7 to 12.6), better in 36 and worse in 6
- leaving out the loud ones: 4.8 points (2.6 to 7.0), better in 30 and worse in 11

"Leaving out the loud ones" is the idea of [Aziz, Adi and Peleg](https://arxiv.org/abs/2408.17434), rebuilt for this test
([test_others.mjs](../tests/test_others.mjs)), not their own program. CoughCut brings back half of the recognition accuracy that the noise
took away: 11.5 of 22.5 points.

All 43 meetings were lined up, usually within 3.6 ms and at most 25 ms. All 129 pairs from different meetings were refused. 4.0% of the
noise beside a device is kept.

## Dinner parties with nothing added

`node tests/test_dinners.mjs`, then `python tests/test_words.py dinners`

30 pieces of 40 seconds from five [DiPCo](https://huggingface.co/datasets/huckiyang/DiPCo) dinner parties: four people talking over each
other, cutlery and music. This is the evaluation half of the dataset. Settings were only chosen on the other half.

| Sound | Words heard | Words wrong | Background | Overall sound |
|---|---:|---:|---:|---:|
| One device (average of three) | 47.6% | 75.7% | 1.53 | 1.38 |
| Average of all three | 48.2% | 80.4% | 1.36 | 1.25 |
| Leaving out the loud ones | 45.1% | 78.2% | 1.62 | 1.38 |
| **CoughCut** | **48.2%** | 79.3% | **1.63** | **1.46** |

All 30 pieces were lined up, usually within 6.6 ms and at most 32 ms. Sound needs 3 ms per metre, so part of that is the size of the room.
With no loud noise to avoid, CoughCut hears as many words as the others and sounds a little cleaner.

## What each step adds

Measured on the 11 meetings that were used to choose settings:

| Version | Words heard during a noise | Words wrong | Background | Overall sound |
|---|---:|---:|---:|---:|
| Only the clearest phone | 36.3% | 61.8% | 1.80 | 1.50 |
| Changing phones around the noise | 37.4% | 61.3% | 1.94 | 1.68 |
| ... with an evened out tone | 40.6% | 58.8% | 1.95 | 1.69 |
| **... with the echo of the noise turned down (CoughCut)** | **42.1%** | 59.8% | **2.24** | **1.81** |

## What did not work

| Idea | Result on those 11 meetings |
|---|---|
| Turning the echo down gradually instead of at once | As many words, but more noise left in all 11 (background 2.06) |
| Turning it down by at most 5 or 3 dB instead of 8 | The same: no more words, and a background of 2.16 or 2.09 |
| Preferring the clearest phone more strongly | Slightly more words, but 5.7% of the noise stayed in instead of 4.0% |

## Concerts

`node tests/test_benchmark.mjs`

Three concerts recorded by people in the audience, with noise added to one phone at a time. How much further the music stands above the
noise than on the best single phone:

| Recordings | Noise reaching the other phones | Improvement |
|---|---|---|
| 3 | None | 21 to 38 dB |
| 2 | None | 7 to 23 dB |
| 3 | 14 dB quieter | 5 to 13 dB |
| 3 | 6 dB quieter | 0 to 1 dB |

It was better in 11 of 12 cases and 0.4 dB worse in one. Averaging was worse than the best phone in 9 of 12. One missed burst weighs heavily
here: the 7 dB come from a single one at the very quiet start of a concert.

## Bugs put in on purpose

`node tests/test_bugs.mjs`

| Bug | Caught by |
|---|---|
| Accepts recordings of something else | refuses a recording of something else |
| Skips the fine matching | finds start times to 2 ms, at the start, middle and end |
| Ignores that clocks drift | in a long recording, follows clocks that run at different speeds |
| Trusts the quietest phone, even one that is covered | avoids a phone that is covered up |
| Lets two coughs confirm each other | a loud cough beside two phones at once: they do not confirm each other, so it uses the third |
| Takes a muted pause for a phone that stopped | stays on a phone that mutes itself in the pauses |
| Does not notice a phone that stopped | changes from one phone to another in the pauses |
| Does not even out the tone | avoids a phone that stops recording |
| Changes phones for free | avoids a phone that is covered up |
| Changes phones in the middle of a word | avoids a phone that is covered up |
| Chooses each moment on its own, not the whole route | avoids a phone that is covered up |
| Leaves the echo of a noise in | the faint echo of a noise is turned down, but talking over it stays |
| Turns the talking down together with the echo | the faint echo of a noise is turned down, but talking over it stays |
| Joins pieces without overlapping them | identical recordings come back unchanged |

14 of 14 are caught. Without a bug, nothing fails.
