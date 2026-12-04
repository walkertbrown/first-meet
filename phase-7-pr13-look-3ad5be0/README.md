# Phase 7 look re-check: PR #13 at 3ad5be0 (LookieBot)

**Result: fail.** 2 drifts. Neither is a regression: drift 1 is the df4db00 drift 5, only half fixed, and drift 2 is the df4db00 drift 2, half fixed. Everything else from the df4db00 check ([../phase-7-pr13-look-df4db00](../phase-7-pr13-look-df4db00/README.md)) now matches.

**How it was checked:**

- Live on staging (https://first-meet-web-staging.onrender.com, `/healthz` at 3ad5be0), 2026-12-04, 06:55–07:06 UTC.
- Sizes: 320×568, 360×640 and 390×844 light, 390 dark, and 1280×800 light and dark.
- Four runs, one at a time, each in one Chromium context. The pose model, fonts and sample clips were served from the repo copy.
- I only used lifters made from /demo's "Try training". I never used /signin/test, the test meet or the desks.
- The camera was a stand-in that plays `content/samples/good-lift-wabba.mp4`.
- Scripts and logs are in [`runs/`](runs/). Screenshot names are `<screen>-<width>-<theme>.png`.

## Drifts

1. **The demo strip on /session is boxed inside the column, and its words are cut.**
   - **Where:** warm-up, the movements, the film offer, "Anything hurt?" and camera denied.
   - **What's wrong:** `app/session/[id]/page.tsx:45` renders `<DemoStrip />` inside `main.app-main`, so it takes the column's padding.
     - At 390 it's 350×32 at (20, 24), not 390×32 at (0, 0).
     - "DEMO MEET · NOTHING HERE COUNTS" is cut to "DEMO MEET · NOTHING HERE C…" (it needs 230 px and gets 196).
   - **Look 5.14a calls for** the full-width 32 px band at the very top of every demo screen, as Today, Me, Session done and Progress have it.
   - **Fix:** render it outside `main`, the way `components/app-frame.tsx` does.
   - **Shots:** [offer-390-light](offer-390-light.png), [hurt-390-light](hurt-390-light.png), [denied-390-light](denied-390-light.png), [sess-warmup-390-light](sess-warmup-390-light.png). Compare [done-390-light](done-390-light.png).
2. **The stage HUD's weight sits in the middle, and "REP 1" wraps at 320.**
   - **Where:** `/session`, on the stage: Barbell squat and bench, and the Home open set.
   - **What's wrong:** the HUD type is right now: Anybody 900, 118%, 24/26 and 44/44, in `--stage-ink`. The placement isn't.
     - `.meet-hud-right` has `margin-left:auto` (`stage.css:95`), and so does the sound toggle (`try.css:54`, `margin: -10px -12px -10px auto`). The free space is split, so "115 lb", "75 lb" and "25 lb" sit centred between the lift name and the sound icon.
     - At 320, the Home open set's "REP 1" breaks onto two lines (148×118).
   - **Look 5.14b calls for** the weight and counter top right, next to the sound icon, with the counter on one line.
   - **Fix:** what `platform.css:61` does on the meet, e.g. `.try-stagecol .hud .meet-hud-right + .try-sound-toggle { margin-left: 4px; }`, and `.meet-reps { white-space: nowrap; }`.
   - **Shots:** [stage-6000](stage-6000.png), [bench-end-390-light](bench-end-390-light.png), [home-stage-320-vs-390](home-stage-320-vs-390.png).

## Fixed since df4db00 (now matches)

- **Drift 1:** `.try-stagecol[hidden]{display:none}`. The result is a chalk page with the lamps first, at 390 and 1280, light and dark ([result-390-light](result-390-light.png), [result-1280-light](result-1280-light.png), [result-390-dark](result-390-dark.png), [home-result-390-light](home-result-390-light.png)).
- **Drift 2, the type:** the HUD weight and REP counter are styled (placement is drift 2 above).
- **Drift 3:** the open set's stage Done is the stage ghost: `--stage-ink` text, a 1.5 px `--stage-ink` ring, and a 35% dark fill. At 320 it's 288×56 at x 16, inside the gutters. REC sits at y 447, clear above it at 488. `scrollWidth` is 320 ([home-stage-320-vs-390](home-stage-320-vs-390.png), left).
- **Drift 4:** the how-to steps are phone rows with a 120 px frame on the left ([sess-move1-390-light](sess-move1-390-light.png), [sess-move1-320-light](sess-move1-320-light.png)).
- **Drift 5, outside /session:** the strip is there on every session screen (drift 1 above covers its placement).
- **Drift 6:** no focus ring round the screen on load.
- **Drift 7:** "Jump to week n" is the 48 px small ghost, and the stepper's number is 24/28 ([me-390-light](me-390-light.png), [me-stepped-360-light](me-stepped-360-light.png)).
- **Drift 8:** movement names are 600 16/24 ([today-w1-390-light](today-w1-390-light.png)).
- **Drift 9:** the Progress lift names are 17/25 at 700 ([progress-390-light](progress-390-light.png)).
- **Drift 10:** "Film a different lift" reads "Bench press" ([offer-others-390-light](offer-others-390-light.png)).
- **Both minors:** the Barbell warm-up drawing shows the bar, and /demo's training line is Body ([demo-390-light](demo-390-light.png)).
- **NerdCider's item 10:** the warm-up lines are sentence case, in Body L.
- **Session done's small marks (item 8):** the bench shows five 4×12 marks. A rep that came back up is an `--ink` fill. One that didn't is an `--ink-3` 1 px ring with a 4 px `--ink-3` foot. The squat keeps three mini lamps. Checked light and dark on the build's own markup on a live page ([marks-done-390-light](marks-done-390-light.png), [marks-done-390-dark](marks-done-390-dark.png)).
- "Keeping your clip…", then "Clip kept." ([result-kept-390-light](result-kept-390-light.png)).
- Camera denied is ink only, with the steps, Try again and Done ([denied-390-dark](denied-390-dark.png), [denied-1280-light](denied-1280-light.png)).
- **Every screen:** `scrollWidth` equals the viewport. There are no spinners and no emoji.

## Not reached

- **The bench stage after the tap:** the stand-in camera plays a squat clip, so the bar tap never took. After 169 s the stage still said "Bar is loaded. Tap the end of the bar on your screen." That's a limit of my test, not a finding. Its words, HUD and REC match the look, apart from drift 2 ([bench-end-390-light](bench-end-390-light.png)).
- **The bar retry link on the dumbbell deadlift** is new in 4a4e2a9. I'll check it with the next handoff.
