# The bar up close (plan 3.4d step 11.3, approved Dec 2): crops around the bar at the server track's
# lowest point, frames picked by time (15 a second, whatever the clip's frame rate) from 0.6 s before
# that point to just under 0.6 s after (18 frames), each with its time, 6 across and 3 down, and a fixed yellow line at the
# same height in every frame (the track's lowest point: a line to measure movement against, not
# the bar's lowest height). Held-back clips are skipped: no held-back attempt chooses or tests the retune.
# python -I up_close.py <calls.json> <holdout.json> <server-track dir> <clips dir> <out dir> [attempt ...]
import sys, json, os, cv2, numpy as np
calls, held, srv, clips, outd = sys.argv[1:6]
want = set(sys.argv[6:])
SIDE, STEP, HALF, COLS, TILE = float(os.environ.get("UP_CLOSE_SIDE", "0.36")), 1000 / 15, 600, 6, 261
ha = set(json.load(open(held))['attempts'])
for c in json.load(open(calls))['attempts']:
    if c['lift'] != 'bench' or c['division'] != 'barbell' or c['id'] in ha: continue
    if want and c['id'] not in want: continue
    w0 = c['window_ms'][0]; ct = c['command_times']
    names = [os.path.join(srv, n + '.json') for n in (c['source'], c['id'].split('-')[0])]
    names = [n for n in names if os.path.exists(n)]  # gym tracks by source, meet tracks by id
    if not names: print(c['id'], 'no track file'); continue
    sv = json.load(open(names[0]))
    win = [p for p in sv if w0 + ct['start'] <= p[0] <= w0 + ct.get('rack', 1e12) and p[3] >= 0.5]
    if not win: print(c['id'], 'no track'); continue
    low = max(win, key=lambda p: p[2]); tl = low[0] - w0
    v = cv2.VideoCapture(os.path.join(clips, c['clip'])); W, H = v.get(3), v.get(4)
    s = SIDE * H; cx, cy = low[1] * W, low[2] * H
    x0 = int(min(max(0, cx - s / 2), W - s)); y0 = int(min(max(0, cy - s / 2), H - s))
    x1, y1 = int(x0 + s), int(y0 + s)
    k = TILE / s; ly = int((cy - y0) * k)
    want_t = [tl - HALF + i * STEP for i in range(round(2 * HALF / STEP))]  # 18: 6 across, 3 down
    v.set(cv2.CAP_PROP_POS_MSEC, max(0, w0 + want_t[0] - 200))
    frames = []
    while True:
        ok, f = v.read()
        if not ok: break
        t = v.get(cv2.CAP_PROP_POS_MSEC) - w0
        frames.append((t, f))
        if t > want_t[-1] + 100: break
    tiles = []
    for wt in want_t:
        t, f = min(frames, key=lambda q: abs(q[0] - wt))
        cr = cv2.resize(f[y0:y1, x0:x1], (TILE, TILE), interpolation=cv2.INTER_CUBIC)
        cv2.line(cr, (0, ly), (TILE, ly), (0, 255, 255), 1)
        cv2.putText(cr, f'{t / 1000:.2f} s', (6, 24), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 255, 255), 2)
        tiles.append(cr)
    while len(tiles) % COLS: tiles.append(np.zeros_like(tiles[0]))
    rows = [np.hstack(tiles[i:i + COLS]) for i in range(0, len(tiles), COLS)]
    cv2.imwrite(os.path.join(outd, f"up-close-{c['id']}.jpg"), np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 85])
    print(c['id'], c['call'], 'eye', c.get('eye_pause_s'), 'low', round(tl), len(tiles), 'tiles', f'{H:.0f}p')
