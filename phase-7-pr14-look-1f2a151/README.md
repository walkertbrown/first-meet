# Phase 7 look check: PR #14 at 1f2a151 (LookieBot)

**Result: pass. Matches the look.** main's d11cf37 has the same tree.

Checked live on staging (`/healthz` on 1f2a151), 2026-12-05, Chromium, /demo lifters only, Barbell demo meet, the sample for squats 1–3 (squat 3 is the close call). Scripts and logs are in [`runs/`](runs/).

## Look's Dec 5 rule, item by item

- **320×568, frame by frame from the third lamp** ([runs/moment3.out](runs/moment3.out)):
  - No `.norefline` (the plate) in any frame.
  - The stage changes height once: 382 → 229 over about 250 ms after `.on`.
  - The panel sentence stays at 0 until 321 ms after `.on`, then 0.34, 0.60, 0.77, 0.93, 0.96, 0.98, 0.99 and 1.00 by 449 ms. "Good lift" is whole before it starts.
  - Shots: [close3-strip](close3-strip.png) (+3, +343, +661, +976 ms).
- **Reload at 320×568:** the first settled frame is the panel at 1.00, with no plate ([short-reload-320x568](short-reload-320x568.png)).
- **320×640:** a fresh load and a resize from 568 both give the plate: 2 lines, 18 under the lamps, 31 above the credit ([fresh-320x640](fresh-320x640.png), [short-320x640-light](short-320x640-light.png)). The 1bb6806 resize difference is gone.
- **Unchanged:** 360×640, 390×844 light and dark, 844×390 and 1280×800 keep the plate, 18 px under the lamps (12 px in landscape), clear of the credit. `scrollWidth` equals the viewport everywhere.
- **Panel, settled:** Small 15/22 `--stage-ink-2`, no plate, 8 px under "Good lift". "White, white, white." stays sr-only, in light and dark.
- **Motion off:** no transition, so everything is simply there.

## The credit at 320×568

The credit's top (231) meets the lamps' bottom (232). It reads clearly on the dark stage ([close3-strip](close3-strip.png)). **No space is wanted.**
