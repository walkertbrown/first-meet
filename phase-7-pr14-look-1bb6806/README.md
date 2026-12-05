# Phase 7, B: look check of PR #14 at 1bb6806 (LookieBot)

**Result: fail.** There's one drift: the short-stage choice is made on the wrong stage height. The settled screens all match the look. The short-stage panel sentence is new in 1bb6806, so this isn't a regression. Phase 7's count was started over by Walker on Dec 4.

**How it was checked:**

- Live on staging (https://first-meet-web-staging.onrender.com), with /healthz at 1bb6806, on 2026-12-05.
- Three runs, one at a time, each in one Chromium context. The pose model, fonts and sample clips came from the repo copy.
- Each run was a /demo lifter in the Barbell demo meet at 320×568 from the start, using the sample for squats 1 to 3. Squat 3 is the close call. I never used /signin/test or the test meet.
- A per-frame log (rAF) records the lamps, the stage's height, the stage line, the panel sentence and `.result.on`. There are timed shots from the third lamp.
- Scripts and logs are in [`runs/`](runs/).

## Drift

1. **On a short stage, the sentence shows on the stage first, then jumps to the panel.**
   - **Where:** the demo's close sample (squat 3) at 320×568, light and dark.
   - **What's wrong** (`runs/moment3.out`, `runs/short.out`, `runs/fresh640.out`):
     - At the third lamp the stage is still 382 px tall, so the build decides "not short". The stage line mounts and fades in, in its two-line plate.
     - About 420 ms later the result comes in, and the stage shrinks to 259 px over about 250 ms. `shortStage` then flips: the plate disappears, and the panel sentence appears at opacity 1 with no fade.
     - Shots, from the third lamp: [+3 ms](close3-0.png), [+355 ms, the plate on the stage](close3-1.png), [+726 ms, the sentence in the panel](close3-2.png), [+1045 ms](close3-3.png). Side by side: [close3-strip](close3-strip.png).
     - **A reload at 320×568:** for one frame (about 16 ms) the plate shows on the stage at full opacity. Then the sentence swaps into the panel, and the stage drops another 30 px (259 to 229).
     - **The same root cause at 320×640:** the build measures the stage with the sentence already in the panel.
       - Resizing from 320×568 to 320×640 gives a 301 px stage, so the panel stays ([short-320x640-light](short-320x640-light.png)).
       - A fresh load at 320×640 gives 331 px and rightly shows the plate ([fresh-320x640](fresh-320x640.png)): 18 px under the lamps, 31 px above the credit.
       - Same size, two answers.
   - **The look now calls for** (honest light, Dec 5, "Decide once, from the stage as it will stand"):
     - **What to measure:** the stage's height with the result in and without the panel sentence. Under 320 px means the panel, and a resize decides again from the same measure.
     - **Never on the stage first:** on a short stage the line never shows on the stage, not even for one frame. The panel sentence is in the result from its first frame.
     - **The fade:** it fades with the result, 200 ms, 300 ms after "Good lift", as built.

## What matches the look

- **The panel sentence at 320×568, settled** (light and dark, and on a reload):
  - "No referee checked this one, so it counts." is one line, x 20–292, Atkinson Hyperlegible Next 400, 15/22, rgb(166 169 179) (`--stage-ink-2`), with no background.
  - It's 8.0 px under "Good lift"'s box, and "Your hips went…" sits 8.0 px under it.
  - There's no line on the stage, and the credit sits clear under the lamps.
  - Screen readers get "White, white, white." plus the sentence once.
  - Motion off is `transition: none`.
  - Shots: [light](short-320x568-light.png), [dark](short-320x568-dark.png), [over a white wall](short-white-320x568.png).
- **The plate where it stays:** 360×640, 390×844 light and dark, 844×390 and 1280×800 all show it unchanged from 8d914ec.
  - It's one line, `rgb(10 11 14 / .66)`, 18 px under the lamps (12 px in landscape), 79 px or more above the credit, with no panel sentence.
  - Shots: [360](short-360x640-light.png), [390 light](short-390x844-light.png), [390 dark](short-390x844-dark.png), [844×390](short-844x390-light.png), [1280](short-1280x800-light.png).
- **Every size:** scrollWidth equals the viewport, and there are no referee links in the demo.
