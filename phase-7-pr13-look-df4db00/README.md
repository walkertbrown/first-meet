# Phase 7 look check: PR #13 at df4db00 (LookieBot)

**Result: fail.** 10 drifts and 2 minor ones. Nothing here had passed before, so none are regressions.

**How it was checked:**

- Live on staging (https://first-meet-web-staging.onrender.com), 2026-12-04, 04:30–04:50 UTC.
- Sizes: 320×568, 360×640 and 390×844 light, 390 dark, and 1280×800 light and dark.
- Four runs, one at a time, each in one Chromium context. The pose model, fonts and sample clips were served from the repo copy.
- I only used lifters made from /demo's "Try training". I never used /signin/test, the test meet or the desks.
- The camera was a stand-in that plays the repo's `content/samples/good-lift-wabba.mp4`.
- Scripts and logs are in [`runs/`](runs/). Every screenshot name is `<screen>-<width>-<theme>.png`.

## Drifts

1. **The result keeps the dead stage.** This is the biggest one.
   - **Where:** the judged-set result page, Barbell and Home, light and dark.
   - **What's wrong:** the stage column gets the `hidden` attribute (`judged-set.tsx`, `try-stagecol full`), but `try.css:32` `.try-stagecol{display:flex}` beats `[hidden]`.
     - At 390, about 550 px of black sits above the lamp row.
     - At 1280, a 1058×875 black box sits top left, with the result under it.
   - **Look 5.14c §2 calls for** a result that is a page of its own: chalk, with the lamps first.
   - **Fix:** `.try-stagecol[hidden]{display:none}`.
   - **Shots:** [result-390-light](result-390-light.png), [result-1280-light](result-1280-light.png), [result-390-dark](result-390-dark.png), [home-result-390-light](home-result-390-light.png).
2. **The stage HUD's weight and rep counter are unstyled.**
   - **Where:** `/session`, on the stage.
   - **What's wrong:** `.meet-hud-weight`, `.meet-hud-right` and `.meet-reps` are only defined in `platform.css`. `app/session/[id]/page.tsx` imports `try.css` and `training.css` but not `platform.css`.
     - "115 lb", "25 lb" and "REP 1" come out as plain body text.
     - They sit next to "SQUAT" instead of top right.
   - **Look 5.14b calls for** the weight and counter in HUD weight type, top right, in `--stage-ink`, with the 6 px / 200 ms drop on each rep.
   - **Fix:** load those rules on `/session`.
   - **Shots:** [stage-6000](stage-6000.png), [home-stage-390-light](home-stage-390-light.png).
3. **The open set's stage "Done" can hardly be seen, and runs off the edge.**
   - **Where:** Home, weeks 8–11.
   - **What's wrong:** `.jset-stop` is the chalk-page ghost, `--ink` (#16181F) on the dark stage.
     - `.btn{width:100%}` plus `left:16px; right:16px` makes it 320 px wide starting at x 16, so it ends 16 px past the right edge at 320.
     - The REC line sits on top of it.
   - **The look calls for** a stage button in `--stage-ink` (look's stage ghost: 1.5 px ring, `--stage-ink` when on), sized inside the 16 px gutters, with REC clear of it.
   - **Fix:** `.jset-stop{width:auto; color:var(--stage-ink); box-shadow:inset 0 0 0 1.5px var(--stage-ink)}`, and lift the REC line above it.
   - **Shots:** [home-stage-320-light](home-stage-320-light.png), [home-stage-390-light](home-stage-390-light.png).
4. **The how-to drawings are too small on phones.**
   - **What's wrong:** the frames are 98 px at 390 and 75 px at 320. Look 7 says 120–200 px. The Eyebrow step lines wrap to 5 lines at 390 and 7 at 320.
   - **Proposal:** below desktop, each step becomes a row, with a 120 px frame on the left and its words on the right. I'm mailing The Playner for a look 7 phone line.
   - **Shots:** [sess-move1-390-light](sess-move1-390-light.png), [sess-move1-320-light](sess-move1-320-light.png).
5. **There's no demo strip on the session screens.**
   - **Where:** warm-up, the movements, the film offer, "Anything hurt?", after hurt, and camera denied.
   - **Look 5.14a says** every demo screen has one. Today, Me, Session done and Progress have it.
   - **Shots:** [sess-warmup-390-light](sess-warmup-390-light.png), [offer-390-light](offer-390-light.png), [hurt-390-light](hurt-390-light.png), [denied-390-light](denied-390-light.png).
6. **A focus ring goes round the whole screen when a session screen loads.**
   - **What's wrong:** the build focuses the `tabindex="-1"` `.sess` on load, and the focus ring draws round the whole screen.
   - **Fix:** `.sess:focus{outline:none}`. Focus still moves; only the ring goes.
   - **Shot:** [sess-warmup-390-light](sess-warmup-390-light.png).
7. **Me's "Jump to week n" is the wrong button.**
   - **What's wrong:** it's a 64 px primary, and the week number is Anybody 900 32/25.
   - **Look 5.14a calls for** a small ghost: 48 px, a 1.5 px `--ink` ring, Body 17 Strong, and the stepper's number in Number S 24/28.
   - **Shots:** [me-390-light](me-390-light.png), [me-stepped-360-light](me-stepped-360-light.png).
8. **The movement-row names are too heavy.**
   - **What's wrong:** they're Atkinson 700 17/25.
   - **Look (the movement rows line) calls for** 600 16/24.
   - **Shot:** [today-w1-390-light](today-w1-390-light.png) (Today).
9. **The Progress card's lift names come out at the browser's default h2 size.**
   - **What's wrong:** they're 25.5 px with a 25 px line height. `.strong` only sets the weight, so `<h2>` keeps 1.5em.
   - **The look calls for** Body 17/25 at 700.
   - **Fix:** `.lift-card h2{font-size:17px;line-height:25px}`.
   - **Shot:** [progress-390-light](progress-390-light.png).
10. **The "Film a different lift" choice reads "bench".**
    - **What's wrong:** the choice reads lowercase "bench", from `LIFT_WORD` in `session-runner.tsx:20`.
    - **It should read** "Bench press", the lift's name as everywhere else.
    - **Shot:** [offer-others-390-light](offer-others-390-light.png).

### Minor

- A Barbell lifter's last warm-up drawing shows a dumbbell. Shot: [sess-warmup-390-light](sess-warmup-390-light.png).
- /demo's training line is Body L. The plan says Body. Shot: [demo-390-light](demo-390-light.png).

## What matches the look

- **Movement rows:** the 24 px icons with an 8 px gap, the accessory starting at 32 px, the how-to strokes, the set boxes, the finder choices, the rest line and countdown, the tabs, and the primary buttons.
- **Film offer:** Eyebrow, Sheet title, Body, the link, the primary and the ghost.
- **Bench offer:** the same offer, for the bench ([offer-bench-390-light](offer-bench-390-light.png)).
- **Rep marks:** match, checked on the build's own markup ([marks-css-390-light](marks-css-390-light.png), [marks-css-390-dark](marks-css-390-dark.png)).
- **The result, under the stage block:**
  - The 12 px mini lamps, the 28/32 Sheet title, Body "All white.", the link, and the 56 px Done ghost.
  - Keep goes "Keeping your clip…" ([result-keeping-390](result-keeping-390.png)), then "Clip kept." in Small `--ink-2`.
- **Anything hurt?:**
  - 56 px choices, with a 2.5 px `--ink` ring when picked ([hurt-picked-390-light](hurt-picked-390-light.png)).
  - Finish is disabled, then enabled.
- **Session done:** the list with a mini lamp, and Back to Today.
- **Progress chart:** a 2 px `--ink` line, filled dots, Small "Best judged" lines, and Meet total 48.
- **Camera denied:** ink only and no red, as look 5.15 asks, with the steps, Try again and Done ([denied-390-dark](denied-390-dark.png), [denied-1280-light](denied-1280-light.png)).
- **Every screen:** `scrollWidth` equals the viewport, except the stage Done in drift 3. There are no spinners and no emoji.
