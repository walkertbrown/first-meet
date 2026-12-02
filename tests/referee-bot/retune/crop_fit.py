# Copied from the free check (Dec 2). Run with python -I from the worktree root.
# Which crop sides hold the bar's end (track point + the gap read by eye at the low frame), from a time
# before the lowest point to the lowest point. Crop clamped to the frame as up_close.py does.
import sys, json, os, cv2
calls, held, srv, clips, gapf = sys.argv[1:6]
G = json.load(open(gapf)); ha = set(json.load(open(held))['attempts'])
rows = []
for c in json.load(open(calls))['attempts']:
    if c['lift'] != 'bench' or c['division'] != 'barbell' or c['id'] in ha: continue
    if c['id'].endswith('-lost') or 'planted' in c['id']: continue
    w0 = c['window_ms'][0]; ct = c['command_times']
    names = [n for n in (os.path.join(srv, k + '.json') for k in (c['source'], c['id'].split('-')[0])) if os.path.exists(n)]
    if not names: continue
    sv = json.load(open(names[0]))
    win = [p for p in sv if w0 + ct['start'] <= p[0] <= w0 + ct.get('rack', 1e12) and p[3] >= 0.5]
    low = max(win, key=lambda p: p[2]); tl = low[0]
    v = cv2.VideoCapture(os.path.join(clips, c['clip'])); W, H = v.get(3), v.get(4)
    res = {}
    for kind in ('hub', 'tip'):
        g = G[kind].get(c['id']) or G[kind][c['id'].split('-')[0]]
        for before in (600, 300):
            pts = [p for p in win if tl - before <= p[0] <= tl]
            for side in (0.36, 0.4, 0.45, 0.5, 0.55, 0.6, 0.7, 0.8, 0.9, 1.0):
                s = side * H; cx, cy = low[1] * W, low[2] * H
                x0 = min(max(0, cx - s / 2), W - s); y0 = min(max(0, cy - s / 2), H - s)
                ok = all(x0 <= p[1] * W + g[0] * H <= x0 + s and y0 <= p[2] * H + g[1] * H <= y0 + s for p in pts)
                if ok: res[(kind, before)] = side; break
            else: res[(kind, before)] = None
    rows.append((c['id'], res))
    print(f"{c['id']:15} hub: from-0.6 {res[('hub',600)]} from-0.3 {res[('hub',300)]}   tip: from-0.6 {res[('tip',600)]} from-0.3 {res[('tip',300)]}")
for k in (('hub',600),('hub',300),('tip',600),('tip',300)):
    vals = [r[k] for _, r in rows]
    print(k, 'needs', 'NONE FITS' if None in vals else max(vals))
