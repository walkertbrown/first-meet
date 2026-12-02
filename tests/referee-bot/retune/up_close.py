# The bar up close (step 11's retune, a draft, not yet approved): crops around the bar at its lowest
# point, 2x, every other frame (15 a second) from 0.6 s before it to 0.6 s after, each with its time,
# and a yellow line at the bar's lowest height. Centred on the server's bar track.
# python -I up_close.py <calls.json> <server-track dir> <clips dir> <attempt> <out.jpg> [side=0.28]
import sys, json, cv2, numpy as np
calls, srv, clips, aid, out = sys.argv[1:6]
side = float(sys.argv[6]) if len(sys.argv) > 6 else 0.28
c = {a['id']: a for a in json.load(open(calls))['attempts']}[aid]
w0, w1 = c['window_ms']; b = c['bench']; ct = c['command_times']
src = c['source']
sv = json.load(open(srv + '/' + src + '.json'))
win = [p for p in sv if w0 + ct['start'] <= p[0] <= w0 + ct['rack'] and p[3] >= 0.5]
low = max(win, key=lambda p: p[2]); tl = low[0] - w0
v = cv2.VideoCapture(clips + '/' + c['clip']); W, H = v.get(3), v.get(4)
cx, cy, s = low[1] * W, low[2] * H, side * H
x0, y0 = int(max(0, cx - s / 2)), int(max(0, cy - s / 2))
x1, y1 = int(min(W, x0 + s)), int(min(H, y0 + s))
ly = int((cy - y0) * 2)
v.set(cv2.CAP_PROP_POS_MSEC, w0 + tl - 800)
tiles, n = [], 0
while True:
    ok, f = v.read()
    if not ok: break
    t = v.get(cv2.CAP_PROP_POS_MSEC) - w0
    if t < tl - 600: continue
    if t > tl + 600: break
    n += 1
    if n % 2: continue  # 15 fps, as sent
    cr = cv2.resize(f[y0:y1, x0:x1], None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC)
    cv2.line(cr, (0, ly), (cr.shape[1], ly), (0, 255, 255), 1)
    cv2.putText(cr, f'{t/1000:.2f}', (6, 22), cv2.FONT_HERSHEY_SIMPLEX, 0.65, (0, 255, 255), 2)
    tiles.append(cr)
cols = 9
while len(tiles) % cols: tiles.append(np.zeros_like(tiles[0]))
img = np.vstack([np.hstack(tiles[i:i + cols]) for i in range(0, len(tiles), cols)])
if img.shape[1] > 1800: img = cv2.resize(img, None, fx=1800 / img.shape[1], fy=1800 / img.shape[1])
cv2.imwrite(out, img); print(aid, 'lowest at', round(tl), 'eye', c.get('eye_pause_s'), img.shape)
