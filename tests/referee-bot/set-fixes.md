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

## The counts

Planted rows are counted in no line. The four bench parts add up to the sure bench reds (`score.py`, The
Playner, Dec 2, 3:38 AM); AMih is the one with an on-time Press!.

| | run 1's set | fixed set |
|---|---|---|
| run 1's two thirds: attempts | 69 | 57 |
| sure reds (need 80%) | 31 (25) | 26 (21) |
| sure bench reds | 22 | 23 |
| sure bench reds with a Press! (need 80%) | 7 (6) | 8 (7) |
| bench reds: lost-track, Nazt, no Press!, on-time Press! | 6, 1, 15, 0 | 6, 1, 15, 1 |
| squat and deadlift sure reds | 6 | 0 |
| held back: attempts | 27 | 24 |
| held back: sure reds | 10 | 9 |

Squats and deadlifts have no sure red until VibeSearch's clips come in. If too few come by Dec 2, 2 pm
Pacific, the results say so plainly.

## Still open

- **VibeSearch's licensed squats and deadlifts:** these go in by 2 pm Pacific, with their sources in
  `SOURCES.md`.
