"""Find pose points in a clip at chosen times (plan 2.3).

The same MediaPipe model the site serves (web/public/models/pose_landmarker_full.task),
run in VIDEO mode on one pose. Each point is [x, y, visibility, z], rounded the way
tests/judge/pose-page.ts rounds them, so the one judge reads the same shape from
the phone, from Chromium and from here.

Frames are picked the way a browser shows a seek: the last frame that starts at or
before the time asked for.
"""
from __future__ import annotations

import os
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from multiprocessing import get_context
from pathlib import Path

HERE = Path(__file__).resolve().parent
MODEL = Path(os.environ.get('POSE_MODEL', HERE.parent / 'web/public/models/pose_landmarker_full.task'))
GL = HERE / '.gl'


def _load_gl() -> None:
    """Loads the GL dispatch libraries vendor_gl.py put in worker/.gl/, so MediaPipe's
    library links on a machine without them (Render's native runtime)."""
    if not GL.is_dir():
        return
    import ctypes
    from vendor_gl import LIBS
    for lib in LIBS:
        ctypes.CDLL(str(GL / lib), mode=ctypes.RTLD_GLOBAL)


_load_gl()

# Seconds before a wanted time that a seek aims for (a seek lands on the keyframe before it).
SEEK_BACK_S = 0.5


@dataclass
class ClipInfo:
    w: int
    h: int
    duration: float
    rotation: int


def _rotation(frame) -> int:
    """Degrees the clip is turned for display (phones record sideways and tag it)."""
    r = getattr(frame, 'rotation', 0) or 0
    return int(r) % 360


def upright_rgb(frame, np):
    """A decoded frame as one contiguous RGB array, turned upright. PyAV pads the rows of a frame whose width isn't
    a multiple of 16 (1080, 600, 540 or 360 wide; NerdCider, Dec 2), so it comes back strided, and MediaPipe's Image
    reads a strided array as if it weren't: it found nobody in any frame of a 600-wide clip, or of a phone's upright
    1080 x 1920 recording with no rotation tag (Dec 2)."""
    arr = frame.to_ndarray(format='rgb24')
    rot = _rotation(frame)
    if rot:
        arr = np.rot90(arr, k=rot // 90)
    return np.ascontiguousarray(arr)


def clip_info(path: str) -> ClipInfo:
    import av
    with av.open(path) as c:
        s = c.streams.video[0]
        duration = float(s.duration * s.time_base) if s.duration else float(c.duration or 0) / 1_000_000
        first = next(c.decode(s))
        rot = _rotation(first)
        w, h = first.width, first.height
    if rot in (90, 270):
        w, h = h, w
    if duration <= 0:
        duration = measured_duration(path)
    return ClipInfo(w=w, h=h, duration=duration, rotation=rot)


def measured_duration(path: str) -> float:
    """A clip's length read from its packets. The browser's MediaRecorder writes a WebM with no
    length in its header (it doesn't know it while recording), so this is the only way to know."""
    import av
    with av.open(path) as c:
        s = c.streams.video[0]
        pts = sorted(pk.pts for pk in c.demux(s) if pk.pts is not None)
        # packets with no duration of their own: the last frame shows for one average frame
        last = pts[-1] + ((pts[-1] - pts[0]) / (len(pts) - 1) if len(pts) > 1 else 0) if pts else 0
        return float((last - pts[0]) * s.time_base) if pts else 0.0


def grid(duration: float, fps: int, start_ms: int = 0, end_ms: int | None = None) -> list[int]:
    """Times in ms on an fps grid, the way pose-page.ts steps a clip (stops 20 ms short of the end)."""
    out = []
    k = 0
    last = duration - 0.02
    while True:
        t = k / fps
        if t >= last:
            break
        ms = round(t * 1000)
        if ms >= start_ms and (end_ms is None or ms <= end_ms):
            out.append(ms)
        k += 1
    return out


# A fresh landmarker for every run of frames. In VIDEO mode it tracks the body from frame to frame,
# so one kept for the process carried the last clip's track into the next: staging's warm workers read
# the good-lift sample's 3000 ms frame at depth 0.145, a fresh process 0.039, and judged a different
# frame (13 Nov). The model's bytes are read once per process; only the tracker is new each time.
_model: bytes | None = None


def _landmarker():
    global _model
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions
    from mediapipe.tasks.python.vision import PoseLandmarker, PoseLandmarkerOptions, RunningMode
    if _model is None:
        _model = MODEL.read_bytes()
    _ = mp
    return PoseLandmarker.create_from_options(PoseLandmarkerOptions(
        base_options=BaseOptions(model_asset_buffer=_model, delegate=BaseOptions.Delegate.CPU),
        running_mode=RunningMode.VIDEO,
        num_poses=1,
    ))


def warm() -> bool:
    """Loads MediaPipe and the model's bytes in this process, so the first clip doesn't pay for them."""
    _landmarker().close()
    return True


def _point(q) -> list[float]:
    return [round(q.x, 4), round(q.y, 4), round(q.visibility or 0.0, 3), round(q.z, 4)]


def find_at(path: str, times_ms: list[int]) -> list[dict]:
    """Pose points at each time in `times_ms` (sorted, ms from the clip's start), on a fresh tracker."""
    if not times_ms:
        return []
    import av
    import mediapipe as mp
    import numpy as np

    times = sorted(times_ms)
    out: list[dict] = []
    with _landmarker() as lm, av.open(path) as c:
        s = c.streams.video[0]
        s.thread_type = 'AUTO'
        first_s = times[0] / 1000
        if first_s > 0.5:
            c.seek(int(max(0.0, first_s - SEEK_BACK_S) / s.time_base), stream=s, backward=True, any_frame=False)
        i = 0
        prev = None  # (start_s, frame)

        def emit(frame, t_ms):
            img = mp.Image(image_format=mp.ImageFormat.SRGB, data=upright_rgb(frame, np))
            res = lm.detect_for_video(img, t_ms)
            p = res.pose_landmarks[0] if res.pose_landmarks else None
            out.append({'t': t_ms, 'p': [_point(q) for q in p] if p else None})

        for frame in c.decode(s):
            start = float(frame.pts * s.time_base) if frame.pts is not None else float(frame.time or 0)
            # every wanted time before this frame starts is shown by the previous frame
            while i < len(times) and times[i] / 1000 < start - 1e-6:
                if prev is not None:
                    emit(prev[1], times[i])
                elif not out:
                    emit(frame, times[i])  # asked for a time before the first frame
                i += 1
            if i >= len(times):
                break
            prev = (start, frame)
        while i < len(times) and prev is not None:
            emit(prev[1], times[i])
            i += 1
    return out


_pool: ProcessPoolExecutor | None = None


def pool(workers: int = 2) -> ProcessPoolExecutor:
    """Two processes, one per CPU, each with its own landmarker (plan 2.3, "split in two")."""
    global _pool
    if _pool is None:
        _pool = ProcessPoolExecutor(max_workers=workers, mp_context=get_context('spawn'))
        list(_pool.map(_warm_one, range(workers)))
    return _pool


def middle(times_ms: list[int]) -> int | None:
    """The first pass splits halfway through its frames."""
    return sorted(times_ms)[len(times_ms) // 2] if len(times_ms) > 1 else None


# The live server's two passes (plan 2.3), shared by worker/main.py and worker/cli.py, so CI's worker
# test feeds the landmarker exactly as the live judge does (The Playner, 13 Nov: the close-call sample
# read 1000 ms on staging and 1200 ms in CI, because the test ran pass 1 unsplit).
FIRST_FPS = 5
ZOOM_FPS = 15


def first_pass(path: str, duration: float) -> list[dict]:
    """Pass 1: the whole clip at 5 a second, in two halves at once, split halfway through its frames."""
    first = grid(duration, FIRST_FPS)
    return find_split(path, first, middle(first))


def zoom_times(duration: float, windows: list[list[int]]) -> list[int]:
    """Every frame of the 15-a-second grid inside each window, the first pass's included.

    The landmarker tracks the body from frame to frame (VIDEO mode, as on the phone and in
    Chromium), so a point depends on the frames before it. Found again inside a window, in
    one unbroken run, the frames near the calls match an unbroken 15-a-second pass; the
    web service keeps pass 2's point wherever both passes have a frame.
    """
    out: set[int] = set()
    for a, b in windows:
        out.update(grid(duration, ZOOM_FPS, max(0, a), b))
    return sorted(out)


def second_pass(path: str, duration: float, windows: list[list[int]], split_ms: int | None) -> list[dict]:
    """Pass 2: the 15-a-second grid inside the web service's zoom windows, split where it says."""
    return find_split(path, zoom_times(duration, windows), split_ms)


def _warm_one(_: int) -> bool:
    return warm()


def find_split(path: str, times_ms: list[int], split_ms: int | None) -> list[dict]:
    """Finds poses at `times_ms` in two halves at once, split at `split_ms`; None runs them whole."""
    times = sorted(set(times_ms))
    if not times:
        return []
    if split_ms is None:
        return pool().submit(find_at, path, times).result()
    a = [t for t in times if t < split_ms]
    b = [t for t in times if t >= split_ms]
    p = pool()
    fa = p.submit(find_at, path, a)
    fb = p.submit(find_at, path, b)
    return fa.result() + fb.result()
