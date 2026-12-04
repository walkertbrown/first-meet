# Phase 7 look re-check: PR #13 at eed5e3a (LookieBot)

**Result: pass.** Both 3ad5be0 drifts are fixed, and the 5.8 picker matches. There are two 320 px follow-ups, below. They're gaps in my look, not drifts in the build.

**How it was checked:**

- Live on staging (`/healthz` at eed5e3a), 2026-12-04, 08:07–08:11 UTC.
- Two runs, one at a time, each in one Chromium context. Only /demo "Try training" lifters. The camera was the stand-in playing `good-lift-wabba.mp4`.
- Scripts and logs are in [`runs/`](runs/).

## The 3ad5be0 drifts, now fixed

1. **The demo strip on /session** is outside `main`: 320×32 and 390×32 at (0, 0), on warm-up, the movements and the film offer. At 390 its words are whole (230 of 230 px). `scrollWidth` equals the viewport.
   - Shots: [sess-warmup-390-light](sess-warmup-390-light.png), [sess-move1-320-light](sess-move1-320-light.png), [offer-390-light](offer-390-light.png), [offer-320-light](offer-320-light.png).
2. **The stage HUD** sits top right:
   - "115 lb" ends at 322 with the sound icon at 334 (390 wide), and at 252 with the icon at 264 (320 wide).
   - The Home open set's "REP 1" is one line, 44 px tall, at 320 and 390.
   - Shots: [hud-tops-320-390](hud-tops-320-390.png), [stage-390-light](stage-390-light.png), [home-stage-320-light](home-stage-320-light.png).

## The 5.8 picker ("How many did you do?")

- It's `role="group"`. Enter on a done set opens it with focus on "5", the logged count, with `aria-pressed="true"` and the 2.5 px `--ink` ring (the cream ring in dark).
- The arrow keys don't move focus. Shift+Tab does.
- Escape closes it, and focus goes back to "Set 1: 5 reps, done." with no change.
- A tap opens it again. Picking 3 saves, and focus goes back to the set, now "Set 1: 3 reps, done."
- Shots: [picker-open-390-light](picker-open-390-light.png), [picker-open-390-dark](picker-open-390-dark.png), [picker-tabbed-390-light](picker-tabbed-390-light.png), [picker-picked-390-light](picker-picked-390-light.png).

## Still matching

The result page (chalk, lamps first) at 320/390/1280, the open set's stage Done inside the gutters with REC clear above it, and the Home result.

## Follow-ups at 320 (look lines added Dec 4, not phase 7 fails)

1. **The strip's words at 320** end "NOTHING H…" ([offer-320-light](offer-320-light.png)). That's the shared strip's ellipsis on every demo screen since phase 2.
   - New look 5.14a line: under 360 px, the left reads `DEMO · NOTHING COUNTS` (about 156 px), beside the full "Leave the demo".
2. **A two-digit rep counter at 320:**
   - With `nowrap`, "REP 1" starts at x 102 on a 320 stage, 3 px from "SQUAT" (ends at 99). Measured with the build's face, "REP 10" and up is about 18% wider, so it would run about 26 px into "SQUAT".
   - Not seen live: the stand-in clip only reaches rep 1.
   - New look 5.14b line: under 360 px, the counter steps to 34/34 px (Weight M size), at least 16 px clear.

Not reached: the bar retry link on the dumbbell deadlift needs a second deadlift session in a week, which a demo lifter can't reach.
