# The retune's frames check (plan 3.4d step 11.3)

`up_close.py` makes "the bar up close": crops around the server bar track's lowest point, frames
picked by time (15 a second, whatever the clip's frame rate) from 0.6 s before that point to just under
0.6 s after (18 frames, 6 across and 3 down), each with its time, and a fixed yellow line in the same
place in every frame (the track's lowest point). The crop's side is `UP_CLOSE_SIDE` (default 0.36 of
the frame's height). Held-back attempts are skipped: no held-back attempt chooses or tests the retune.

    python -I tests/referee-bot/retune/up_close.py <calls.json> <holdout.json> tests/bench-commands/data/server <clips> <out dir> [attempt ...]

## The free check (Dec 2), on the two thirds' Barbell benches

26 attempts have a server track (the 27 clips less bench-demo, which has none). Every one is from
the scored two thirds; the tools skip held-back attempts.

**Sure whites' still time.** By eye from the strips, checked with `still_measure.py` (a patch at the
track point, matched in every frame) where the match is clean. Times are in the cut.

| attempt | key, by eye | still | how read |
|---|---|---|---|
| cE2t | 0.88 s | about 0.9 s (2.58–3.46) | measured, within 2 px |
| Ecs1 | 0.67 s | about 0.8 s (2.10–2.90, to the strip's end) | by eye; the match sits on her hand |
| Ecs2 | 0.66 s | about 0.6 s (1.97–2.60) | by eye; measured within 5 px on a 360p meet clip |
| uGCh | 1.07 s | about 0.9 s (2.27–3.07) | measured, within 2 px |
| 83WA-r1 | 0.70 s | 0.53 s (2.47–2.94) | measured, within 2 px |
| 83WA-r2 | 0.64 s | 0.53 s (2.37–2.83) | measured, within 2 px |
| 8qzW-r1 | 0.67 s | about 0.67 s (2.80–3.47) | by eye at side 0.5; dark clip, the track is off the bar |
| IA0P-r2 | 0.60 s | about 0.4 s (3.07–3.47); sinking slowly from 2.67 | by eye, sleeve tip |
| IA0P-r3-stuck | 0.30 s | about 0.27–0.33 s (2.67–2.94); sinking slowly from 2.34 | by eye, strip re-centred at 2.95 s (the track's lowest, 3.39 s, is during the slow rise) |

**The crop.** "The bar's end" read as the end of the bar at the plate (the collar, or the hub where
the bar points at the camera). `gaps.json` holds the gap from the track point to it, read by eye at
the lowest frame on a 0.05 H grid (`hub`), and to the sleeve's tip (`tip`). `crop_fit.py` finds the
smallest side that holds it:

| from the lowest point back | holds the bar's end at the plate | holds the sleeve's tip |
|---|---|---|
| 0.3 s | 0.45 (8qzW-r1; the rest 0.36) | 0.55 |
| 0.6 s (the strip's first frame) | 0.8 (Nv9h-r5, xXFj-r2) | 0.8 |

At 0.36 the bar's end leaves the crop on 13 of 26: 8qzW-r1 for the whole strip (at the left edge),
and on 12 fast reds (Nv9h-r2 to -r5, xXFj-r1 to -r4, VM_y-r4) in the first one to three frames,
where the bar is still dropping in from above.

`blind_need.py`: the blind rule (the track kept a margin inside the crop) on these 26 needs a side of
0.74 at a margin of 0.25 and 0.6 at 0.18, from 0.3 s back. At 0.45 the smallest margin seen is 0.105
(Nv9h-r3).

## The build (Dec 2, after The Playner's 4:05-4:15 AM rulings)

`worker/referee_frames.py` makes "the bar up close" on every Barbell bench with a server track: the square is 0.5 of
the frame's height, 18 frames at 15 a second from 0.6 s before the lowest point, 6 across at 261 px, each with its
time, and a fixed yellow line at the lowest point's height. The lowest point is the smoothed track's lowest before its
first steady rise (going up on every point, 0.03 of the height over at least 0.3 s), so a one-frame jump never counts.
A track stuck anywhere on the way down sends no picture (`up_close_why: stuck`), nor does no track (`no_track`).

On the recut set (`calls.json` as built at this commit), every bench has the picture except IA0P-r3-stuck (stuck on
the way down) and the three bench-demo reps (no track, as before).

### The blind check (`blind_check.py`), with the worker's own lowest point and square

| | result |
|---|---|
| held-back benches (19 attempts) | all pass at 0.13 |
| seen benches, smallest margin | 0.115, Nv9h-r3 |

The 0.13 margin came from the free check, which took the raw track's lowest point. With the worker's smoothed lowest
point, Nv9h-r3 keeps 0.115: it comes down fast, and 0.3 s before the lowest point the bar is near the square's top.
Its picture still holds the hub through the last 0.3 s down. Every held-back bench passes the stricter 0.13, so it
passes 0.115 too. The check can't promise the bar's end on a held-back clip with a gap between track and bar end as
wide as 8qzW-r1's: its sleeve leaves the square's left edge after 3.6 s, on the way back up.
