# The retune's frames check (plan 3.4d step 11.3)

Step 11.3: read the 10 bench reds' frames first; if they can't show a 0.3 s pause apart from a 0.5 s
one, the frames change too. These strips are the proposed change, drafted here for The Playner to
approve. Nothing in the bot uses them yet.

`up_close.py` cuts around the bar at its lowest point (from the server's bar track): a square 0.28
of the frame's height, at 2×, every other frame (15 a second) from 0.6 s before the lowest point to
0.6 s after, each with its time, and a yellow line at the track's lowest height.

| strip | key | by eye | still in the strip |
|---|---|---|---|
| 6K8v-r3 | red `no_pause` | 0.17 s | about 2.73–2.86 s (0.13 s); sinking from 2.33 to 2.73 |
| VM_y-r3 | red `no_pause` | 0.20 s | about 1.30–1.50 s (0.20 s) |
| VM_y-r4 | red `no_pause` | 0.20 s | about 1.37–1.50 s (0.13 s) |
| Nv9h-r2 | red `no_pause` | 0.24 s | about 2.03–2.30 s (0.27 s) |
| xXFj-r1 | red `no_pause` | 0.20 s | about 2.30–2.57 s (0.27 s) |
| 83WA-r1 | white | 0.70 s | about 2.40–3.07 s (0.67 s) |
| 83WA-r2 | white | 0.64 s | about 2.33–2.87 s (0.54 s) |

At the frames' sent size (512 px, the whole picture), 6K8v-r3 looks still from about 2.60 to 2.93 s
(0.33 s): the sink is about 4 px a frame and doesn't show.

Run: `python3 -I up_close.py <calls.json> tests/bench-commands/data/server <clips dir> <attempt> <out.jpg>`
