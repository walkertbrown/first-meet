"""The referee bot's still frames (plan 3.4d step 1).

The web service says which attempt, its commands and the moments that matter (the judge's reps);
this picks the frames, burns the time and the last command into each one (LookieBot's 5.14d),
and returns them as JPEGs 512 px wide at quality 80.

Which frames:
- 2 a second from the first command to "Rack!" (or the end);
- every frame from 0.4 s before to 0.4 s after each moment (each rep's bottom and lockout);
- on the bench, every frame from 0.7 s before the touch to 0.4 s after it (plan 3.4d, Dec 2: a flat or slowly
  sinking path puts its lowest point late), every frame 0.4 s either side of the lockout, and with a "Press!" every
  frame from the touch to 0.3 s after it (the pause). `bench_path.bench_way` finds them: from the saved bar path
  first, else the path up to where it was lost and the wrists after, else the wrists alone (poses run here).
  With none of those, fixed spans of every frame: 1.0 s before "Press!" to 0.5 s after, or with no "Press!",
  0.5 s after "Start!" for 1.5 s; either way, plus every frame from 0.6 s before "Rack!".
- At most 60, always (plan 3.4d step 1, Dec 2): the 2-a-second frames thin evenly first, then the moments of reps
  the judge passed cleanly. If the flagged frames alone are still over 60, every flagged moment keeps its own frame
  and the ones nearest it, and all their spans shrink evenly to fit; on the bench, the touch and the pause last.
- On a Barbell bench with the server's bar track, one more picture, last: "the bar up close" (plan 3.4d step 11.3,
  Dec 2). It counts as one frame against the 60, and is for the bot only (`up_close`).
"""
from __future__ import annotations

import io
from dataclasses import dataclass, field
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

CAP = 60
EVERY_MS = 500
AROUND_MS = 400
TOUCH_BEFORE_MS = 700  # the bench touch, every way in (plan 3.4d)
WIDTH = 512
QUALITY = 80
# 5.14d: #F1EFE8 with a 2 px #0D0E13 outline, Atkinson Hyperlegible Next 700 at 22 px, 12 px in
INK = (0xF1, 0xEF, 0xE8)
OUTLINE = (0x0D, 0x0E, 0x13)
TEXT_PX = 22
INSET = 12
FONT = Path(__file__).resolve().parent.parent / 'web' / 'card-fonts' / 'atkinson-700.ttf'

# priorities when thinning: lower goes first
EVERY, CLEAN, FLAGGED = 0, 1, 2


@dataclass(order=True)
class Pick:
    t_ms: int
    keep: int = field(default=EVERY, compare=False)


def frame_times(fps: float, duration_ms: int) -> list[int]:
    """The clip's frame times, from its rate (the decoder later shows the frame at or before each)."""
    step = 1000 / max(1.0, fps)
    n = int(duration_ms / step) + 1
    return [round(i * step) for i in range(n)]


def pick(fps: float, duration_ms: int, commands: list[tuple[int, str]], moments: list[dict],
         pause: tuple[int, int] | None = None, fallback: list[tuple[int, int]] | None = None, cap: int = CAP,
         report: dict | None = None) -> list[int]:
    """The frame times to send, sorted. `commands`: [(ms, word)], in time order. `moments`: [{ms, flagged, before?}] (`before`: ms of every frame before it, else AROUND_MS).
    `pause`: the bench's (lowest point, "Press!") when poses found it; `fallback`: spans of every frame.
    `report` (recut.py): given a dict, it gets 'capped' when the flagged frames alone were over the cap:
    {'flagged': how many they were, 'spans_ms': [[from, to]] each flagged moment's and span's every frame as cut}."""
    frames = frame_times(fps, duration_ms)
    first = commands[0][0] if commands else 0
    rack = next((t for t, w in commands if w in ('Rack!', 'Down!')), duration_ms)
    spans = list(fallback or [])
    if pause:
        spans.append((pause[0], pause[1] + 300))
    step = 1000 / max(1.0, fps)

    def collect(s_rep: float, s_last: float) -> dict[int, int]:
        """The picks with each flagged span scaled: `s_rep` for the reps' moments, `s_last` for the bench's touch
        (a moment with `before`), the pause and the fixed spans, which shrink last. A moment always keeps its own frame."""
        got: dict[int, int] = {}

        def add(t: int, keep: int) -> None:
            t = max(0, min(duration_ms, t))
            got[t] = max(got.get(t, -1), keep)

        def own(ms: float, keep: int) -> None:
            if frames:
                add(min(frames, key=lambda f: abs(f - ms)), keep)

        t = first
        while t <= rack:
            add(t, EVERY)
            t += EVERY_MS
        for m in moments:
            flagged = bool(m.get('flagged'))
            keep = FLAGGED if flagged else CLEAN
            s = (s_last if 'before' in m else s_rep) if flagged else 1.0
            lo, hi = m['ms'] - m.get('before', AROUND_MS) * s, m['ms'] + AROUND_MS * s
            own(m['ms'], keep)
            for f in frames:
                if lo <= f <= hi:
                    add(f, keep)
        for a, b in spans:
            mid, half = (a + b) / 2, (b - a) / 2 * s_last
            own(mid, FLAGGED)
            for f in frames:
                if mid - half <= f <= mid + half:
                    add(f, FLAGGED)
        # two picks closer than half a frame show the same frame: keep the more important
        merged: dict[int, int] = {}
        for t in sorted(got):
            near = next((k for k in merged if abs(k - t) < step / 2), None)
            if near is None:
                merged[t] = got[t]
            else:
                merged[near] = max(merged[near], got[t])
        return merged

    def flagged_n(got: dict[int, int]) -> int:
        return sum(1 for k in got.values() if k == FLAGGED)

    def widest(at) -> float:
        """The largest scale in [0, 1] whose flagged frames fit the cap (they only grow with it)."""
        lo, hi = 0.0, 1.0
        for _ in range(24):
            mid = (lo + hi) / 2
            if flagged_n(at(mid)) <= cap:
                lo = mid
            else:
                hi = mid
        return lo

    # plan 3.4d step 1 (Dec 2): the cap is 60, always. Over it the 2-a-second frames thin, then the clean reps';
    # if the flagged frames alone are still over, every flagged span shrinks evenly, the bench's touch and pause last
    got = collect(1.0, 1.0)
    if flagged_n(got) > cap:
        before = flagged_n(got)
        if flagged_n(collect(0.0, 1.0)) <= cap:
            s_rep, s_last = widest(lambda s: collect(s, 1.0)), 1.0
        else:
            s_rep, s_last = 0.0, widest(lambda s: collect(0.0, s))
        got = collect(s_rep, s_last)
        if report is not None:
            cut = [[m['ms'] - m.get('before', AROUND_MS) * (s_last if 'before' in m else s_rep), m['ms'] + AROUND_MS * (s_last if 'before' in m else s_rep)]
                   for m in moments if m.get('flagged')]
            cut += [[(a + b) / 2 - (b - a) / 2 * s_last, (a + b) / 2 + (b - a) / 2 * s_last] for a, b in spans]
            report['capped'] = {'flagged': before, 'spans_ms': [[round(x), round(y)] for x, y in cut]}
    return sorted(thin(got, cap))


def thin(got: dict[int, int], cap: int) -> list[int]:
    """Drop the least important evenly until `cap` are left: the 2-a-second ones, then clean reps', then (only
    when the flagged moments' own frames alone are over the cap) the flagged ones."""
    out = dict(got)
    for level in (EVERY, CLEAN, FLAGGED):   # the flagged only when their own frames alone are over the cap
        over = len(out) - cap
        if over <= 0:
            break
        ts = sorted(t for t, k in out.items() if k == level)
        if not ts:
            continue
        drop = min(over, len(ts))
        keep_n = len(ts) - drop
        # keep `keep_n` spread evenly over the level's frames
        kept = {ts[round(i * (len(ts) - 1) / (keep_n - 1))] for i in range(keep_n)} if keep_n > 1 else ({ts[len(ts) // 2]} if keep_n == 1 else set())
        for t in ts:
            if t not in kept:
                del out[t]
    return list(out)


def last_command(t_ms: int, commands: list[tuple[int, str]]) -> str | None:
    word = None
    for at, w in commands:
        if at <= t_ms:
            word = w
    return word


def label(t_ms: int, commands: list[tuple[int, str]]) -> list[str]:
    lines = [f'{t_ms / 1000:.2f} s']
    w = last_command(t_ms, commands)
    if w:
        lines.append(f'after {w}')
    return lines


def burn(img: Image.Image, lines: list[str]) -> Image.Image:
    """512 px wide, the time and the command at the top left (5.14d)."""
    w, h = img.size
    out = img.convert('RGB').resize((WIDTH, max(1, round(h * WIDTH / w))), Image.Resampling.LANCZOS)
    d = ImageDraw.Draw(out)
    font = ImageFont.truetype(str(FONT), TEXT_PX)
    y = INSET
    for line in lines:
        d.text((INSET, y), line, font=font, fill=INK, stroke_width=2, stroke_fill=OUTLINE, anchor='lt')
        y += round(TEXT_PX * 1.25)
    return out


def jpeg(img: Image.Image) -> bytes:
    buf = io.BytesIO()
    img.save(buf, format='JPEG', quality=QUALITY)
    return buf.getvalue()


BENCH_POSE_FPS = 15
# a bench with no Press! whose touch can't be found: every frame from 0.5 s after Start! for 1.5 s
NO_PRESS_FROM_MS = 500
NO_PRESS_FOR_MS = 1500


# "The bar up close" (plan 3.4d step 11.3, The Playner, Dec 2, 4:05 and 4:12 AM)
UP_SIDE = 0.5            # the crop's side, a share of the frame's height (the free check: 0.5 over the last 0.3 s down)
UP_STEP_MS = 1000 / 15   # frames by time, 15 a second, whatever the clip's frame rate
UP_HALF_MS = 600         # from 0.6 s before the lowest point to just under 0.6 s after: 18 frames
UP_COLS = 6              # 6 across and 3 down, so each frame reaches the bot at about 260 px
UP_TILE = 261
UP_TEXT_PX = 18
UP_LINE = (255, 230, 0)  # the thin yellow line, in the same place in every frame
# the first steady rise: the smoothed track going up on every point, at least this share of the frame's height over at
# least this long (Buildnanafest's numbers; the plan gives none)
RISE_H = 0.03
RISE_MS = 300


def up_close_at(track: dict | None, start: int, end: int) -> tuple[int, float, float] | str:
    """Where the bar up close centres, (t ms, x, y), on the server's track (`{'path': [[t, x, y, score], ...],
    'stuck': [[a, b], ...]}`, from the attempt's start), or why there's no picture: 'no_track' (no point that counts
    from Start! to `end`) or 'stuck'.

    The lowest point is the track's lowest before its first steady rise, never a point inside the rise; a single frame
    that jumps away from the frames on both sides never counts (The Playner, Dec 2, 4:15 AM). So the track is smoothed
    as measureBar smooths it (the median within SMOOTH_MS either side), and on a flat bottom it's the first point. If
    the track is stuck anywhere in the way down (a stuck stretch from Start! to the rise's start), no picture: inside
    one, the track doesn't know where the bar is."""
    from bench_path import PATH_SCORE, _smooth
    track = track or {}
    pts = sorted((float(p[0]), float(p[1]), float(p[2])) for p in (track.get('path') or []) if p[3] >= PATH_SCORE and start <= p[0] <= end)
    if not pts:
        return 'no_track'
    sm = [y for _, y in _smooth([(t, y) for t, _, y in pts])]
    rise = len(pts) - 1
    for i in range(len(pts) - 1):
        j = i
        while j + 1 < len(pts) and sm[j + 1] < sm[j] and not (pts[j][0] - pts[i][0] >= RISE_MS and sm[i] - sm[j] >= RISE_H):
            j += 1
        if pts[j][0] - pts[i][0] >= RISE_MS and sm[i] - sm[j] >= RISE_H:
            rise = i
            break
    if any(a <= pts[rise][0] and b >= start for a, b in (track.get('stuck') or [])):
        return 'stuck'
    k = max(range(rise + 1), key=lambda n: (sm[n], -n))
    return round(pts[k][0]), pts[k][1], sm[k]


def up_close_times(t_low: int, duration_ms: int) -> list[int]:
    """The 18 times, by time: 15 a second from 0.6 s before the lowest point, inside the clip."""
    n = round(2 * UP_HALF_MS / UP_STEP_MS)
    return [min(max(0, round(t_low - UP_HALF_MS + i * UP_STEP_MS)), duration_ms) for i in range(n)]


def up_close_crop(w: int, h: int, x: float, y: float, side: float = UP_SIDE) -> tuple[int, int, int]:
    """The square (left, top, side in px) around the bar's point, kept inside the frame."""
    s = max(1, min(round(side * h), w, h))
    cx, cy = x * w, y * h
    return int(min(max(0, cx - s / 2), w - s)), int(min(max(0, cy - s / 2), h - s)), s


def up_close_sheet(imgs: list[Image.Image], times: list[int], x: float, y: float, side: float = UP_SIDE) -> Image.Image:
    """The picture: each frame cut to the square, 261 px, its time at the top left, and the yellow line at the bar's point."""
    font = ImageFont.truetype(str(FONT), UP_TEXT_PX)
    rows = -(-len(imgs) // UP_COLS)
    sheet = Image.new('RGB', (UP_COLS * UP_TILE, rows * UP_TILE), OUTLINE)
    for i, (img, t) in enumerate(zip(imgs, times)):
        w, h = img.size
        x0, y0, s = up_close_crop(w, h, x, y, side)
        tile = img.convert('RGB').crop((x0, y0, x0 + s, y0 + s)).resize((UP_TILE, UP_TILE), Image.Resampling.BICUBIC)
        d = ImageDraw.Draw(tile)
        ly = round((y * h - y0) * UP_TILE / s)
        d.line([(0, ly), (UP_TILE, ly)], fill=UP_LINE, width=1)
        d.text((6, 6), f'{t / 1000:.2f} s', font=font, fill=INK, stroke_width=2, stroke_fill=OUTLINE, anchor='lt')
        sheet.paste(tile, ((i % UP_COLS) * UP_TILE, (i // UP_COLS) * UP_TILE))
    return sheet


def make_frames(video: str, commands: list[tuple[int, str]], moments: list[dict], bench: dict | None,
                cap: int = CAP, window: tuple[int, int] | None = None, report: dict | None = None) -> tuple[list[tuple[int, bytes]], dict | None]:
    """One attempt's frames from a clip on disk: [(t_ms, jpeg)] in time order, and on the bench how its touch was
    found ({'way', 'touch', 'lockout', 'cover', 'lost'}, from `bench_path.bench_way`; None off the bench). The
    worker's job and tests/referee-bot/recut.py both run this, so the referee bot test sees exactly the frames the
    product sends.

    `window` (ms of the clip, recut.py only) treats that stretch of a longer clip as the attempt:
    every time in and out is from the window's start, as if the phone had filmed only that. `report`: as `pick`'s.

    With the server's bar track (`bench['track']`), the last frame is the bar up close, at its lowest point's time,
    and `how['up_close']` is that time; the rest are picked under a cap one less. With no track, or one stuck on the
    way down, it isn't made (`how['up_close']` None, `how['up_close_why']` says which)."""
    import av
    import poses
    from bench_path import LOCKOUT_MS, bench_way
    info = poses.clip_info(video)
    with av.open(video) as c:
        rate = c.streams.video[0].average_rate
    fps = min(float(rate) if rate else 15.0, 15.0)
    w0, w1 = window if window else (0, int(info.duration * 1000))
    duration_ms = w1 - w0
    moments = list(moments or [])
    pause = None
    fallback = None
    how = None
    if bench:
        start = int(bench['start_ms'])
        press = int(bench['press_ms']) if bench.get('press_ms') is not None else None
        rack = int(bench['rack_ms']) if bench.get('rack_ms') is not None else None
        end = min(duration_ms, press + LOCKOUT_MS, rack if rack is not None else duration_ms) if press is not None \
            else min(duration_ms, rack if rack is not None else duration_ms)
        ran: list[list[dict]] = []

        def wrists() -> list[dict]:
            # the poses run only when the path can't give both moments
            if not ran:
                grid = poses.grid(info.duration, BENCH_POSE_FPS, w0 + start, w0 + end)
                ran.append([{**f, 't': f['t'] - w0} for f in poses.find_at(video, grid)])
            return ran[0]

        how = bench_way(bench.get('path'), wrists, start, press, rack, duration_ms)
        at = up_close_at(bench.get('track'), start, rack if rack is not None else duration_ms)
        how['up_close'] = at[0] if isinstance(at, tuple) else None
        if not isinstance(at, tuple):
            how['up_close_why'] = at
        if how['touch'] is not None:
            low, top = how['touch'], how['lockout']
            if press is not None:
                pause = (low, press)
            moments.append({'ms': low, 'flagged': True, 'before': TOUCH_BEFORE_MS})
            if top is not None:
                moments.append({'ms': top, 'flagged': True})
        else:
            racked = [(rack - 600, rack)] if rack is not None else []
            if press is not None:
                fallback = [(press - 1000, press + 500)] + racked
            else:
                fallback = [(start + NO_PRESS_FROM_MS, start + NO_PRESS_FROM_MS + NO_PRESS_FOR_MS)] + racked
    up = how.get('up_close') if how else None
    times = pick(fps, duration_ms, commands, moments, pause=pause, fallback=fallback, cap=cap - (1 if up is not None else 0), report=report)
    imgs = grab(video, [t + w0 for t in times])
    out = [(t, jpeg(burn(img, label(t, commands)))) for t, img in zip(times, imgs)]
    if up is not None:
        _, x, y = at
        ts = up_close_times(up, duration_ms)
        out.append((up, jpeg(up_close_sheet(grab(video, [t + w0 for t in ts]), ts, x, y))))
    return out, how


def grab(path: str, times_ms: list[int]) -> list[Image.Image]:
    """The frame showing at each time (the one at or before it), upright."""
    import av
    import numpy as np
    times = sorted(times_ms)
    out: list[Image.Image] = []
    with av.open(path) as c:
        s = c.streams.video[0]
        s.thread_type = 'AUTO'
        prev = None
        i = 0
        for frame in c.decode(s):
            start = float(frame.pts * s.time_base) if frame.pts is not None else float(frame.time or 0)
            while i < len(times) and times[i] / 1000 < start - 1e-6:
                out.append(_upright(prev if prev is not None else frame, np))
                i += 1
            if i >= len(times):
                break
            prev = frame
        while i < len(times) and prev is not None:
            out.append(_upright(prev, np))
            i += 1
    return out


def _upright(frame, np) -> Image.Image:
    from poses import _rotation
    arr = frame.to_ndarray(format='rgb24')
    rot = _rotation(frame)
    if rot:
        arr = np.ascontiguousarray(np.rot90(arr, k=rot // 90))
    return Image.fromarray(arr)


def spot_times(clip: dict) -> list[int]:
    """A spot check's frames for one clip (3.4d step 1): at "Start!" and where the weight is clearest (the
    judge's `judged_frame_ms`), each once, in time order. A clip with neither gives its first frame."""
    got = sorted({int(t) for t in (clip.get('start_ms'), clip.get('weight_ms')) if t is not None and t >= 0})
    return got or [0]


def spot_label(clip: dict, t_ms: int, start_ms: int | None) -> list[str]:
    """Which attempt this frame is from, then the moment: "Squat 1 · 100 kg", "at Start!" or "weight clearest"."""
    return [str(clip['label']), 'at Start!' if start_ms is not None and t_ms == start_ms else 'weight clearest']


def make_spot_frames(video: str, clip: dict) -> list[tuple[int, bytes]]:
    times = spot_times(clip)
    start = int(clip['start_ms']) if clip.get('start_ms') is not None else None
    imgs = grab(video, times)
    return [(t, jpeg(burn(img, spot_label(clip, t, start)))) for t, img in zip(times, imgs)]
