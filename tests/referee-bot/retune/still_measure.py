# Copied from the free check (Dec 2). Run with python -I from the worktree root.
# Measure the bar's motion by template matching: a patch around the server track's point at its lowest
# frame, matched in every frame (15 a second by time) from 0.9 s before to 0.9 s after. Prints dy per frame
# (source px, + is down) and the longest run within 2 px of the low frame, for the given attempts.
import sys, json, os, cv2, numpy as np
calls, srv, clips = sys.argv[1:4]; want = sys.argv[4:]
for c in json.load(open(calls))['attempts']:
    if c['id'] not in want: continue
    w0 = c['window_ms'][0]; ct = c['command_times']
    names = [os.path.join(srv, n + '.json') for n in (c['source'], c['id'].split('-')[0])]
    sv = json.load(open([n for n in names if os.path.exists(n)][0]))
    win = [p for p in sv if w0 + ct['start'] <= p[0] <= w0 + ct.get('rack', 1e12) and p[3] >= 0.5]
    low = max(win, key=lambda p: p[2]); tl = low[0] - w0
    v = cv2.VideoCapture(os.path.join(clips, c['clip'])); W, H = v.get(3), v.get(4)
    v.set(cv2.CAP_PROP_POS_MSEC, max(0, w0 + tl - 1100)); fr = []
    while True:
        ok, f = v.read()
        if not ok: break
        t = v.get(cv2.CAP_PROP_POS_MSEC) - w0; fr.append((t, cv2.cvtColor(f, cv2.COLOR_BGR2GRAY)))
        if t > tl + 1000: break
    pick = lambda wt: min(fr, key=lambda q: abs(q[0] - wt))
    ts = [tl - 900 + i * 1000 / 15 for i in range(27)]
    t0, g0 = pick(tl); P = int(0.06 * H); cx, cy = int(low[1] * W), int(low[2] * H)
    tpl = g0[max(0, cy - P):cy + P, max(0, cx - P):cx + P]
    R = int(0.25 * H); ys = []
    for wt in ts:
        t, g = pick(wt)
        ax, ay = max(0, cx - P - R), max(0, cy - P - R)
        reg = g[ay:cy + P + R, ax:cx + P + R]
        m = cv2.matchTemplate(reg, tpl, cv2.TM_CCOEFF_NORMED); _, sc, _, loc = cv2.minMaxLoc(m)
        ys.append((t, ay + loc[1] - max(0, cy - P), ax + loc[0] - max(0, cx - P), sc))
    i0 = min(range(len(ys)), key=lambda k: abs(ys[k][0] - tl))
    a = b = i0
    while a > 0 and abs(ys[a - 1][1]) <= 2 and abs(ys[a-1][2]) <= 2: a -= 1
    while b < len(ys) - 1 and abs(ys[b + 1][1]) <= 2 and abs(ys[b+1][2]) <= 2: b += 1
    print(f"{c['id']:15} eye {c.get('eye_pause_s')} H{H:.0f} still<=2px {(ys[b][0]-ys[a][0])/1000 + 1/15:.2f}s ({ys[a][0]/1000:.2f}-{ys[b][0]/1000:.2f}) low {tl/1000:.2f}")
    print('   ', ' '.join(f"{t/1000:.2f}:{dy:+d}" + ('?' if sc < 0.6 else '') for t, dy, dx, sc in ys))
