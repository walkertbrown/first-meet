# Copied from the free check (Dec 2). Run with python -I from the worktree root.
# The blind rule on the visible clips: smallest crop side where the track stays m inside the crop
# (crop clamped to the frame; a crop wider than the frame can't be), from `before` ms to the lowest point.
import sys, json, os, cv2
calls, held, srv, clips = sys.argv[1:5]
ha = set(json.load(open(held))['attempts']); need = {}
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
    for m in (0.25, 0.18, 0.12):
        for before in (300, 600):
            pts = [p for p in win if tl - before <= p[0] <= tl]
            got = None
            for k in range(36, 101):
                side = k / 100; s = side * H
                if s > min(W, H): break
                cx, cy = low[1] * W, low[2] * H
                x0 = min(max(0, cx - s / 2), W - s); y0 = min(max(0, cy - s / 2), H - s)
                if all(x0 + m * H <= p[1] * W <= x0 + s - m * H and y0 + m * H <= p[2] * H <= y0 + s - m * H for p in pts):
                    got = side; break
            need.setdefault((m, before), []).append((got, c['id']))
for k, v in sorted(need.items()):
    fails = [i for g, i in v if g is None]
    print(k, 'max', max(g for g, _ in v if g is not None), 'cannot:', fails)
