# Listening tests

Computers did all the measuring in [the results](RESULTS.md). These two tests ask people. Neither has been done yet.

## 1. Blind comparison, 5 minutes per listener

**[Open the listening test](https://tushxrtxndon.github.io/CoughCut/tests/test_listening.html)**, with headphones.

**What is compared.** 12 moments of real meetings from NOTSOFAR-1 with a cough, sneeze, alarm or knock added beside one device, as in the
[meetings test](RESULTS.md#meetings-with-added-noises). Each is played in three versions: the device beside the noise, "leaving out the loud
ones" (the published method, as rebuilt in [test_others.mjs](../tests/test_others.mjs)), and CoughCut with everything that the saved file has.

**How the moments were chosen.** By rule, not by ear: every third meeting, without the one in the example, and in each the first noise after
the second one that has at least three words spoken during it. The first 12 were taken. All three versions are equally loud between the noises.

**What keeps it blind.** Moments and versions come in a new random order for each listener, with only the numbers 1 to 3. The answers are shown
as letters at the end. All three versions have to be played before answering.

**What is asked.** In which one can you follow the talking best? Which one is the most pleasant to listen to? "No difference" is an answer too.
Before that, each listener hears the sentence of the example once, either with the cough or repaired, and types the missing word. Nobody hears
both, because whoever has heard the word once hears it again.

**Who can take part.** Anyone with normal hearing who understands English and has not heard the example before. Ask at least 10 people, decide
on the number beforehand, and keep every complete answer.

**Adding it up.** Put each listener's line in a text file, then:

```
node tests/test_listening.mjs answers.txt
```

It shows how often each version was chosen, with a 95% range that treats listeners, not answers, as the independent samples. If the range of
CoughCut overlaps the range of another version, the test has not shown a difference. Report that too.

## 2. Three real phones, 15 minutes

Everything else in this repository uses noises that were added by a computer, or rooms where nobody planned a noise. This one has real noises
at known words.

1. Put three phones on a table, a metre apart, in a triangle: A, B and C. The reader sits at the same distance from all three. Note the phones,
   the size of the room, and the app used to record.
2. Start recording on all three, at different times. Wait 5 seconds.
3. Read the 12 sentences at an ordinary pace, with 2 seconds in between. At the **bold** word, a second person makes the noise in the table, 10 cm from
   the phone named there.
4. Stop all three. Open the three files on the page, and save the clean take. Change no settings and keep the first attempt.

| | Sentence | Noise | Phone |
|---:|---|---|---|
| 1 | The meeting is on **Tuesday** at the town hall. | Cough | A |
| 2 | You should **never** open that window. | Knock on the table | B |
| 3 | She paid **fifteen** euros for the ticket. | Rustle a bag | C |
| 4 | The blue folder belongs to my brother. | None | |
| 5 | We **can't** finish this before lunch. | Clap | B |
| 6 | Take the **second** street on the left. | Cough | C |
| 7 | He left his **umbrella** on the train. | Knock on the table | A |
| 8 | The kitchen was painted last summer. | None | |
| 9 | Please add **sugar** to the list. | Rustle a bag | A |
| 10 | The bus leaves at **seven** every morning. | Clap | C |
| 11 | Nobody **asked** about the second report. | Cough | B |
| 12 | Their garden is smaller than ours. | None | |

**Scoring.** Find three listeners who have not seen this table, and one recording for each: the first gets phone A, the second phone B, the third the clean
take. Each writes down the 12 sentences after hearing every sentence once. Count the right bold words out of 9, and the right words in
sentences 4, 8 and 12, where the clean take should do no harm. With 9 listeners, every recording has three.

**What to report.** The three recordings, the saved clean take, both counts for every listener, the number of likely repairs and the red seconds
that the page shows, and anything that went wrong.
