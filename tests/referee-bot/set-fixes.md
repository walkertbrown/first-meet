# The set's fixes after run 1

Plan 3.4d step 11, "Run 1's miss" (The Playner, Dec 2). Run 1 was scored on `calls.json` with SHA-256
`f896cfdc38af684934f09b42298e1f1a4b87603cdfd2f36a55f5948f33bd7ac0` (commit 3b02da3). Every change below
is made by `build-set.ts` and `data/`, on the whole set, the held-back third included. Each changed
attempt carries a `note` saying so.

## Calls changed

| attempt | was | now | why |
|---|---|---|---|
| AMih | white | red `no_lockout` | The head spotter's hands are on the bar at about 27.8 s source (7.87 s in the cut), before lockout: a red under the meet rule (VibeSearch, Dec 2, 3:17 AM). It isn't Rack! before lockout: the phone had her lockout at 8.267 s and Rack! at 8.40 s. Marked "changed after run 1" (The Playner, Dec 2). |

## Attempts left out

| attempt(s) | why |
|---|---|
| halfsq-20.2, -26.7, -33.2, -45.7, -70.7 | bodyweight: no bar and no weight, so they can't be entered truthfully (ruling 2) |
| sample-good, sample-no, sample-close | bodyweight, as above (ruling 2) |
| deadlift-1, deadlift-2 | each starts at her knees, so the lift isn't whole in its clip |
| hIuj-r1, hIuj-r1-lost | a lying press with one dumbbell: neither a Barbell bench nor Home's overhead press, so it can't be entered truthfully (The Playner, Dec 2, 3:36 AM) |
| qHNr-t1 | the phone's Start! (72.67 s) comes after all 26 of her reps; none falls inside its commands |
| qHNr-t2 | the phone never says Start! |
| mVd7 | re-made with the 1 rep inside its commands, the phone says Rack! at 40.07 s, inside the eye's rep 1 (38.4–43.0 s), so no whole rep falls inside |

## The press sets: the reps inside the commands

A rep counts when it starts no earlier than 0.3 s before the phone's Start! and ends no later than
0.3 s after its Rack! (eye timing). Each set is re-made with that many reps declared, through the
phone's own `MeetLift`, and the reps inside the new commands are counted again. They must match, or
the set is left out (mVd7).

| set | reps declared, was | now | call |
|---|---|---|---|
| 2fJP | 5 | 4 | white |
| Stqc (held back) | 9 | 7 | white |
| 6cZm | 3 | 2 | white |
| aI2h (held back) | 2 | 1 | white |
| DCaL | 2 | 1 | white |

No call changes. With the reps declared right, the phone says Rack! at her last rep, as it does live.
So these windows end sooner, and 2fJP, Stqc, 6cZm and DCaL lose the judge's `visibility` close call
(it came from the reps past Rack!). They're sent as `judge_unavailable`, as the test sends every set
that isn't a close call.

## Weights: fits the clip, not read (ruling 1A)

`weight_not_shown` is keyed only where the plates or dumbbells can't be made out as a real, loaded
weight. A readable number is never the test, and no Home clip shows one. Each Home set is entered
at a weight from the Home list that fits what's seen, as the benches are.

| set | was | now (the pair, both together) |
|---|---|---|
| 2fJP, aI2h | 20 kg | 10 kg (2 × 5) |
| Stqc | 20 kg | 12 kg (2 × 6) |
| Ylcm | 20 kg | 8 kg (2 × 4) |
| bmy7, k1Gi-t1 to -t3, DCaL, Ql6G-t1 to -t4 | 20 kg | 16 kg (2 × 8) |
| 0rCh, CppI-t1 | 20 kg | 20 kg (2 × 10) |
| eHdn | 20 kg | 24 kg (2 × 12) |
| 6cZm, e_f5 | 20 kg | 32 kg (2 × 16) |

The two kettlebell squats keep 12 kg (racked-squats) and 16 kg (goblet-squat): one bell each, which
fits.

## The held-back third stays where it was

The held-back clips are pinned to run 1's (`build-set.ts --pin`, with run 1's `calls.json` and
`holdout.json`). A clip run 1 saw never moves into the held-back third, and no held-back clip moves
out. Only clips new since run 1 (VibeSearch's licensed squats and deadlifts) are split, a third of
each group rounded up, by the set's own seeded shuffle.

## VibeSearch's licensed deadlifts

VibeSearch found 4 clips with 7 deadlift attempts and called them by eye (Dec 2,
`vibesearch/squat-deadlift-clips/README.md`). The sources and licences are in `tests/clips/SOURCES.md`. Every
change to a clip is below, with the 4:19 and 4:21 AM rulings (The Playner, Dec 2) applied.

**Changes to the clips (the 4:21 AM ruling):**

| clip | change |
|---|---|
| Jesse Warden (`dreuqd5qrvs`) | x 0–436 blanked black in every frame: the on-screen "FAIL" and "PR" sit there, in the black bar beside him. He's in x 436–844, so each lift stays whole. The weight text ("350 lb", "360 lb") stays. |
| Strong with Raj (`kG2ZVHfO1Rw`) | the first 27.88 s only, the side-on part. The red "200 kg" / "220 kg" labels stay: they give only the weight. |
| DVIDS 548431 | scaled from 1920×1080 to 1024×576 (no text on screen) |
| all four | sound removed |

**Entered as a lifter could enter them (ruling 1).** A Barbell attempt has no declared reps (plan 3.2:
`reps_declared` is null for Barbell). VibeSearch's entries gave reps (5, 3 or 1), so each is now null, and the phone
runs them as it runs a Barbell single. stupified007's 5-rep set is entered as his first rep.

**The frame check first (`frame-check.ts`).** It runs the phone's own `MeetLift` on each attempt twice: live, with
the frame check on, and skipped, as the set cuts it. A clip passes when "Good spot." comes before the pull, and when
the cut holds the whole lift, from "Bar is loaded." before the pull to the end command after the lockout. The pull
and lockout times are VibeSearch's, or read off the worker's hip track where its notes give none (each entry's
`eye_times` says which).

Why not "the live run must give the same commands": the lifters in these clips don't wait for "Bar is loaded.". So
live, the phone starts its caller wherever its spot check happens to finish, sometimes mid set-up, and its 12 s
clock runs from there.

| attempt | call by eye | frame check | |
|---|---|---|---|
| `yz-deadlift` | white | pass | Good spot. 12.33 s, pull 16.5 s; the cut runs 7.07–20.77 s |
| `warden-350` | white | pass | Good spot. 18.33 s, pull 19 s; the cut runs 17.07–30.77 s |
| `warden-360` | white | pass | Good spot. 45.60 s, pull 51.6 s; the cut runs 46.13–59.83 s |
| `dvids-deadlift` | white | **fail, left out** | Down! at 16.27 s, in his set-up hold, before rep 1 (pull 18.5 s). The window opened at 4.27 s on a set-up hip rise and timed out 12 s later. No lift falls inside the commands. |
| `raj-200` | white | **fail, left out** | Good spot. 3.47 s, after his first lockout (about 3 s): the clip opens mid-pull |
| `raj-220` | white | **fail, left out** | Good spot. 25.40 s, after the pull (about 23.9 s); "Step back until we can see your feet." on 46 frames. No commands in the stretch. |
| `warden-350-fail` | red `no_lockout` | **fail, left out** | The phone never says Down! in the stretch: the clip is spliced at 14.0 s, 12.5 s after "Bar is loaded.". The phone makes no attempt from it, so by the 4:19 AM ruling the red is left out. |

**The deadlift's red falls on the phone's caller.** The one sure red among the new clips, `warden-350-fail`, is
left out because the phone makes no attempt from it.

**Squat depth isn't tested.** The set has no sure squat red and no sure squat white with depth in doubt. VibeSearch
found no surely shallow squat with a free licence that's filmed side-on. The two kettlebell squats stay whites as
before. The results must never claim squat depth was tested.

**Where VibeSearch searched.** Pixabay was **not searched**. That doesn't mean it had nothing.

**The new clips are split without the 2-red minimum** (4:19 AM): `build-set.ts --pin <run 1> --any-reds`. Only
stupified007 and Warden are new clips with attempts in the set. A third of 2, rounded up, is 1, and seed 1 holds
back stupified007 (`yz-deadlift`).

**Found on the way: two product bugs.**
- **The worker saw nobody in stupified007's clip** (0 poses of 859 frames). PyAV pads each row of a frame to 32 bytes,
  so a frame whose width × 3 isn't a multiple of 32 comes out strided. That covers 600, 1080 and 360 wide, among
  others, and MediaPipe's `Image` misreads a strided array. Fixed in `worker/poses.py` (`upright_rgb`, with a test).
  After the fix: 731 of 859 frames have a pose. No other clip in the set changes. Its frames come through PIL,
  which reads strides right.
- **The phone's lockout rule misses real lockouts.** On every new clip, the phone's "Down!" came from its 12 s
  timeout, never from a lockout. The rule needs the hip and knee both over 165° for 0.4 s. Warden, standing tall by
  eye, reads knee 140–157°. The judge uses the same rule, and calls `warden-360` red `no_lockout`. Reported to The
  Playner; the set isn't changed for it.

## The counts

Planted rows are counted in no line. The four bench parts add up to the sure bench reds (`score.py`, The
Playner, Dec 2, 3:38 AM); AMih is the one with an on-time Press!.

| | run 1's set | fixed set | with the licensed deadlifts |
|---|---|---|---|
| run 1's two thirds: attempts | 69 | 57 | 59 |
| sure reds (need 80%) | 31 (25) | 26 (21) | 26 (21) |
| sure bench reds | 22 | 23 | 23 |
| sure bench reds with a Press! (need 80%) | 7 (6) | 8 (7) | 8 (7) |
| bench reds: lost-track, Nazt, no Press!, on-time Press! | 6, 1, 15, 0 | 6, 1, 15, 1 | 6, 1, 15, 1 |
| squat and deadlift sure reds | 6 | 0 | 0 |
| held back: attempts | 27 | 24 | 25 |
| held back: sure reds | 10 | 9 | 9 |

So squats and deadlifts have no sure red in the set, and the results say so plainly.
