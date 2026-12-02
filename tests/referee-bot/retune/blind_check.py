# The blind check (plan 3.4d step 11.3; The Playner, Dec 2, 4:20 AM). Run with python -I from the worktree root:
#   python -I tests/referee-bot/retune/blind_check.py <calls.json> <holdout.json> <clips dir>
# On every bench with an up-close picture, the server's track (the set's bench.track, as framesJob sends it) must stay
# MARGIN of the frame's height inside the picture's square over the last 0.3 s down to the lowest point. The lowest
# point and the square are the worker's own (referee_frames.up_close_at and up_close_crop), so this is the product's cut.
# Seen benches (run 1's two thirds) print their smallest margin. Held-back benches print only pass or fail: no number,
# no picture, so nothing about them is used to choose the retune.
import json
import os
import sys

import cv2

sys.path.insert(0, os.path.join(os.getcwd(), 'worker'))
import referee_frames as rf  # noqa: E402
from bench_path import PATH_SCORE  # noqa: E402

MARGIN = 0.13
BEFORE_MS = 300
calls, held, clips = sys.argv[1:4]
hb = json.load(open(held))
hb = set(hb['attempts'] if isinstance(hb, dict) else hb)
seen = []
for c in json.load(open(calls))['attempts']:
    b = c.get('bench') or {}
    if c['lift'] != 'bench' or c['division'] != 'barbell' or not b.get('track'):
        continue
    ct = c['command_times']
    dur = c['window_ms'][1] - c['window_ms'][0]
    rack = ct.get('rack')
    at = rf.up_close_at(b['track'], int(b['start_ms']), int(b['rack_ms']) if b.get('rack_ms') is not None else dur)
    if not isinstance(at, tuple):
        print(f"{c['id']:24} {'held back' if c['id'] in hb else 'seen':9} no picture ({at})")
        continue
    v = cv2.VideoCapture(os.path.join(clips, c['clip']))
    W, H = int(v.get(3)), int(v.get(4))
    v.release()
    x0, y0, s = rf.up_close_crop(W, H, at[1], at[2])
    pts = [p for p in b['track']['path'] if p[3] >= PATH_SCORE and at[0] - BEFORE_MS <= p[0] <= at[0]]
    m = min(min(p[1] * W - x0, x0 + s - p[1] * W, p[2] * H - y0, y0 + s - p[2] * H) / H for p in pts)
    if c['id'] in hb:
        print(f"{c['id']:24} held back {'pass' if m >= MARGIN else 'FAIL'}")
    else:
        seen.append(m)
        print(f"{c['id']:24} seen      {m:.3f} {'pass' if m >= MARGIN else 'FAIL'}")
print(f'seen: smallest margin {min(seen):.3f} over {len(seen)} benches')
