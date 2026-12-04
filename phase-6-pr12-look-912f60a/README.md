# Phase 6 look check, PR #12 at 912f60a (staging /healthz 912f60a), Dec 4, 01:22–01:30 UTC

Headless Chromium, one context per zone, widths swept by resizing.

- `check-part1.txt` (check.mjs): /live in seven zones, every width from 320 to 430 px. It records sideways scroll, the midnight
  bracket's own line count against its unbroken width (measured in place), the swap's heights over the first 4 s at 390,
  and screenshots.
  **Ignore its "room>shown" lines.** They count distinct rect tops through a Range, and the new `.live-night` inline-block
  adds a rect with its own top, so every room containing a midnight bracket over-counts by one. Part 2 measures this properly.
- `check-part2.txt` (check2.mjs):
  - Each span's real height, cloned alone into the line at its own width, in four zones from 320 to 430 px. At every
    width, in both lines, the held cell equals the tallest real form.
  - /platform, signed in as the test lifter in meet week, in six zones.
  - /rules.
  **The /platform "BREAKS 320:1 …" lines are a script bug.** It compared the string "1" to the number 1, so every entry
  there reads "one line": the bracket from "(" onward sits on one line at every width from 320 to 430 px in every zone.
- Screenshots: `live-<zone>-<width>-<scheme>.png` and `platform-<zone>-<width>-<scheme>.png`. /live is always Lights down
  (plan 5.6), and /platform is Lights down on meet weekend (5.24), so their "light" shots are dark by design.
  `live-azores-{320,324,325,330}-meetline.png` show the safety break. `live-{auckland,pagopago}-{320,430}-boardline.png`
  show the board line.
