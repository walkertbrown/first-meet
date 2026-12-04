# Measuring the deadlift lockout (item 122)

- `*.track.json`: per-frame near-side hip and knee angles, the product's own `measure`, made by `track.ts` from the
  worker's poses of each licensed deadlift clip (the clips are in `tests/clips/SOURCES.md`). `../poses/` holds the
  poses trimmed to the attempts.
- `rule-sim.py`: item 122 re-told in Python over the tracks, used to choose the 0.2 s and 0.8 s waits before the rule
  was built (Dec 2, 5:55 AM). `python3 -I rule-sim.py 0.8`
- `peaks.py`, `show.py`: the hip's peaks and a frame-by-frame print of a stretch.
- The product's own caller and judge on the same clips: `npx tsx tests/deadlift-lockout/lockout.ts`, tested in
  `tests/unit/deadlift-lockout.test.ts`.
