# CleanTake

**Every phone ruined a different moment. Keep the best of each.**

Two or more people record the same speech, lesson or show. One recording has a cough in it, another a ringing phone,
a third someone rustling a bag. CleanTake lines the recordings up and, at every moment, uses the one that was not disturbed.

**[Try it in your browser](https://tushxrtxndon.github.io/Cleantake/)** and press "Try the example".
Your recordings stay on your computer.

Code Olympics Winter 2026, **Sprint** lane: 299 of 300 lines, no libraries.

## What you can do

- Open 2 to 5 sound or video files, from 2 seconds to 5 minutes long. They can start at different times.
- See where each recording was disturbed (red) and which one is used at each moment (its colour in the clean take).
- Press a name to switch between the clean take and any single recording without losing your place.
- Press any piece of a recording to use that one there instead.
- Save the result as a WAV file.

Recordings of something else are refused instead of being mixed in.

## Run it yourself

Browsers do not load JavaScript modules from a plain file, so start a small web server in this folder:

```
python -m http.server 8000
```

Then open http://localhost:8000. It has been tested in Chrome only.

To run the tests you need Node.js 22.3 or later: `npm test`

## How it works

1. **Line up** ([align.js](align.js)). Each recording becomes a pattern of 24 frequency bands, each marked as louder or
   quieter than its surroundings. That pattern looks alike on every phone in the room. Matching the patterns gives a rough
   position, and comparing phase refines it. Several points along the recording show how fast the two clocks drift apart.
2. **Compare** ([repair.js](repair.js)). Noise almost always adds sound. Once the recordings have the same tone, whatever one
   of them has on top of the quietest one is treated as noise.
3. **Choose** ([repair.js](repair.js)). Dynamic programming finds the route through time with the least noise and the fewest changes.
4. **Join** ([spectrum.js](spectrum.js)). The chosen pieces are evened out in tone and overlapped, so one fades into the next.

The heavy work runs in a worker, so the page stays responsive.

## How well it works

The table shows how much further the sound stands above the noise than in the **best single recording**. It uses real
recordings of three concerts, made by different people, with noise added digitally to one phone at a time.

| Noise reaching the other phones | Improvement |
|---|---|
| None | 12 to 46 dB |
| 14 dB quieter | 5 to 8 dB |
| 6 dB quieter | -1 to 1 dB |

## Limits

- **Noise that every phone hears almost equally stays in.** The last row of the table shows this.
- These figures do not measure how natural the joins sound. No listening test has been done yet.
- The limit for refusing unrelated recordings was set on the same concert clips: all 33 unrelated pairs were refused.
- One phone in those clips was hard to place. Its timing differed by 20 to 64 ms depending on the phone it was compared with.
- The example is a computer-made tune in a simulated room, not a real recording.

## Credits

- The problem, and the concert clips used for measuring, come from
  [Audio Enhancement from Multiple Crowdsourced Recordings](https://arxiv.org/abs/2408.17434) (Aziz, Adi and Peleg, 2024).
  Their method drops outliers and averages the rest; CleanTake picks one recording at a time. The clips are not included here.
- Written with AI help: Claude wrote the code and tests, and Astra suggested the idea and reviewed the plan.
