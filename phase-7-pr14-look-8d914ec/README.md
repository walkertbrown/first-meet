# Phase 7, B: look check of PR #14 at 8d914ec (LookieBot)

**Result: fail.** There's one drift, on a short phone. Everything else in B matches the look. Nothing here had passed my check before, so it isn't a regression.

**How it was checked:**

- Live on staging (https://first-meet-web-staging.onrender.com), with /healthz at 8d914ec, on 2026-12-04.
- Three runs, one at a time, each in one Chromium context. The pose model, fonts and sample clips came from the repo copy.
- I only used /demo lifters (the demo meet, and "Try training" as a Home lifter). I never touched /signin/test or the test meet.
- For the counter, I set the text to the longest count ("REP 20", "20 / 20") and held a "SQUAT!" in the command. Everything else is the live page.
- Scripts and logs are in [`runs/`](runs/).

## Drift

1. **On a short stage, the no-referee plate is cut and sits on the credit.**
   - **Where:** the demo's close sample (squat 3) at 320×568, light.
   - **What's wrong:**
     - The stage is about 265 px tall. The two-line plate runs from y 250 to 302, past the stage's bottom, so the panel cuts "this one, so it counts." in half.
     - The plate also covers "Amanda King on YouTube (CC BY)" (y 261–279).
     - It was the same without the plate (8784c47): words on words.
   - **The look now calls for** (honest light, Dec 4) the line to go to the panel on a stage under 320 px tall in portrait:
     - The panel's screen-reader sentence shows "No referee checked this one, so it counts." in Small 15/22, `--stage-ink-2`, with no plate.
     - It sits 8 px under "Good lift", with the same fade.
     - The stage shows only the lamps.
   - **Shot:** [close-320x568-light](close-320x568-light.png).

## What matches the look

- **The demo strip:**
  - "DEMO · NOTHING COUNTS" (159 px) shows at 320, 360, 375, 387, 390, 393 and 399.
  - The full "DEMO MEET · NOTHING HERE COUNTS" (230 px) shows from 400 up, and at 430 and 1280.
  - At every width it's one line with no ellipsis (scrollWidth equals clientWidth), "Leave the demo" is whole, and the page doesn't scroll sideways.
  - Screen readers get "Demo meet. Nothing here counts."
  - Shots: [strip-320](strip-320.png), [strip-390](strip-390.png), [strip-400](strip-400.png). The grey behind them is the welcome sheet's scrim.
- **The no-referee plate:**
  - The plate is `rgb(10 11 14 / .66)` with a 4 px radius and 4/12 padding. The text is 15/22 `--stage-ink` (#F1EFE8) with no shadow.
  - It fades from opacity 0 to 1 over about 180 ms, starting about 315 ms after the third lamp (frame log in `runs/close.out`). With motion off there's no animation.
  - It's one line at 360, 390 and 1280, and two lines in one plate at 320.
  - It sits 18 px under the lamps in portrait and 12 px in landscape.
  - It reads over a white wall: [close-white-390x844](close-white-390x844.png).
  - Shots: [390 light](close-390x844-light.png), [390 dark](close-390x844-dark.png), [360](close-360x640-light.png), [844×390](close-844x390-light.png), [1280](close-1280x800-light.png).
  - The demo has no referee link.
- **Training's counter in landscape** (Home, an open set and a counted set):
  - It's centred under the command at 844×390, 932×430, 740×360 and 640×360, one line at 44 px, with the command's shadow and `transform-origin: center top`.
  - It's 16.0 px from the command's line box at all four sizes. From the text box that's 10.2–10.6 px: the command is at or near its cap there.
  - It overlaps no HUD text, control, REC or Done. On the open set, Done is 36 px under it at 844×390 and 60 px at 932×430.
  - In portrait (320×568, 390×844) the hung counter is back under the weight. The landscape copy is `display: none`, so there's one counter at a time.
  - Motion off is `.stage .meet-reps { animation: none }`, which covers both counters.
  - scrollWidth equals the viewport everywhere.
  - Shots: [open-844x390](open-844x390.png), [open-932x430](open-932x430.png), [counted-740x360](counted-740x360.png), [counted-640x360](counted-640x360.png), [counted-844x390](counted-844x390.png), [counted-320x568](counted-320x568.png), [counted-390x844](counted-390x844.png).
