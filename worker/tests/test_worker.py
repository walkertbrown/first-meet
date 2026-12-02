"""The worker's pieces that don't need MediaPipe (run in CI: python -m unittest discover worker/tests)."""
import hashlib
import hmac
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import poses  # noqa: E402


class UprightRgb(unittest.TestCase):
    """MediaPipe's Image misreads a strided array, and PyAV pads the rows of a frame whose width isn't a multiple of 16 (Dec 2: no poses on a 600-wide clip)."""

    def test_contiguous_at_every_width(self):
        import av
        import numpy as np
        for w in (360, 480, 600, 720, 1080, 1280):
            f = av.VideoFrame(w, 64, 'yuv420p')
            self.assertFalse(f.to_ndarray(format='rgb24').flags['C_CONTIGUOUS'] and w in (360, 600, 1080), f'{w}: PyAV no longer pads')
            a = poses.upright_rgb(f, np)
            self.assertTrue(a.flags['C_CONTIGUOUS'], w)
            self.assertEqual(a.shape, (64, w, 3))


def _portrait_copy(src: str, out: str, w: int) -> None:
    """The deadlift demo laid upright in a w x (w * 16 / 9) frame with no rotation tag, as a phone held upright may store
    its recording (plan 3.3: the squat and deadlift are filmed upright, at 720p)."""
    import av
    import numpy as np
    h = w * 16 // 9
    with av.open(src) as inp, av.open(out, 'w') as o:
        s = o.add_stream('libx264', rate=30)
        s.width, s.height, s.pix_fmt = w, h, 'yuv420p'
        for f in inp.decode(video=0):
            small = np.ascontiguousarray(f.reformat(width=w, height=w * 9 // 16 // 2 * 2, format='rgb24').to_ndarray())
            canvas = np.zeros((h, w, 3), np.uint8)
            top = (h - small.shape[0]) // 2
            canvas[top:top + small.shape[0]] = small
            for pkt in s.encode(av.VideoFrame.from_ndarray(canvas, format='rgb24')):
                o.mux(pkt)
        for pkt in s.encode():
            o.mux(pkt)


class PosesAtPhoneWidths(unittest.TestCase):
    """The Playner, Dec 2: an upright recording stored with no rotation tag, at 720 wide (the product's ask), 1080
    and 540 wide. PyAV pads a width that isn't a multiple of 16, so 1080 and 540 decode strided; before the fix the worker found
    nobody in it (0 of 15 frames). 720 isn't padded, and stays covered."""

    def test_an_upright_720_1080_and_540_wide_recording_has_poses(self):
        import tempfile
        src = str(Path(__file__).resolve().parents[2] / 'tests/clips/deadlift-demo.webm')
        times = list(range(0, 3000, 200))
        with tempfile.TemporaryDirectory() as d:
            for w in (720, 1080, 540):
                out = str(Path(d) / f'upright-{w}.mp4')
                _portrait_copy(src, out, w)
                info = poses.clip_info(out)
                self.assertEqual((info.w, info.h), (w, w * 16 // 9))
                found = sum(1 for f in poses.find_at(out, times) if f['p'])
                self.assertGreaterEqual(found, round(0.8 * len(times)), f'{w} wide: poses on {found} of {len(times)} frames')


class RefereeFramesUpright(unittest.TestCase):
    """The referee bot's JPEGs come through the same decode: a padded 1080 or 540 wide frame keeps its pixels."""

    def test_a_padded_frame_keeps_its_pixels(self):
        import av
        import numpy as np
        import referee_frames
        for w in (1080, 540, 720):
            src = (np.arange(64 * w * 3, dtype=np.uint32) % 251).astype(np.uint8).reshape(64, w, 3)
            f = av.VideoFrame.from_ndarray(src, format='rgb24')
            self.assertTrue(np.array_equal(np.asarray(referee_frames._upright(f, np)), src), w)


class VendorGl(unittest.TestCase):
    def test_reads_a_deb(self):
        import io
        import tarfile
        import vendor_gl
        tar = io.BytesIO()
        with tarfile.open(fileobj=tar, mode='w:xz') as t:
            for name, data in [('./usr/lib/x86_64-linux-gnu/libX.so.1.0.0', b'lib')]:
                info = tarfile.TarInfo(name)
                info.size = len(data)
                t.addfile(info, io.BytesIO(data))
            link = tarfile.TarInfo('./usr/lib/x86_64-linux-gnu/libX.so.1')
            link.type, link.linkname = tarfile.SYMTYPE, 'libX.so.1.0.0'
            t.addfile(link)

        def member(name: str, data: bytes) -> bytes:
            head = f'{name + "/":<16}{0:<12}{0:<6}{0:<6}{100644:<8}{len(data):<10}`\n'.encode()
            return head + data + (b'\n' if len(data) & 1 else b'')

        deb = b'!<arch>\n' + member('debian-binary', b'2.0\n') + member('data.tar.xz', tar.getvalue())
        self.assertEqual(vendor_gl.extract(deb, {'libX.so.1'}), {'libX.so.1': b'lib'})

    def test_pins_every_package(self):
        import vendor_gl
        self.assertTrue(all(len(h) == 64 for h in vendor_gl.DEBS.values()))


class TimingClip(unittest.TestCase):
    def test_made_like_a_phone_clip(self):
        import tempfile
        import av
        import timing_clip
        with tempfile.TemporaryDirectory() as d:
            out = timing_clip.make('t', Path(d) / 't.mp4', {'t': ('half-squat', 2, 1.0)})
            with av.open(str(out)) as c:
                s = c.streams.video[0]
                frames = sum(1 for _ in c.decode(s))
                self.assertEqual((s.codec_context.name, s.width, s.height, frames), ('h264', 960, 720, 30))

    def test_names(self):
        import timing_clip
        self.assertEqual(set(timing_clip.CLIPS), {'timing-barbell-30s', 'timing-home-90s'})


class Grid(unittest.TestCase):
    def test_five_a_second(self):
        self.assertEqual(poses.grid(1.0, 5), [0, 200, 400, 600, 800])

    def test_matches_chromium_frame_times(self):
        # tests/judge/pose-page.ts steps t += 1/fps and stops 20 ms short of the end
        import json
        clips = Path(__file__).resolve().parents[2] / 'tests/clips/poses'
        for f in clips.glob('*.json'):
            raw = json.loads(f.read_text())
            self.assertEqual([x['t'] for x in raw['frames']], poses.grid(raw['duration'], 15), f.name)

    def test_first_pass_frames_are_on_the_second_pass_grid(self):
        self.assertTrue(set(poses.grid(30, 5)) <= set(poses.grid(30, 15)))

    def test_window(self):
        self.assertEqual(poses.grid(3.0, 15, 600, 800), [600, 667, 733, 800])

    def test_middle(self):
        self.assertEqual(poses.middle([0, 200, 400, 600]), 400)
        self.assertIsNone(poses.middle([0]))


class Signing(unittest.TestCase):
    def setUp(self):
        try:
            import main  # noqa: F401
        except ImportError as e:  # the Render SDK isn't installed
            self.skipTest(str(e))

    def test_hmac_over_time_and_body(self):
        import main
        h = main.sign(b'{"a":1}', 'secret', 1700000000)
        want = hmac.new(b'secret', b'1700000000.{"a":1}', hashlib.sha256).hexdigest()
        self.assertEqual(h, {'x-fm-time': '1700000000', 'x-fm-signature': want})

    def test_zoom_times_are_every_frame_in_the_windows(self):
        import main
        got = main.zoom_times(3.0, [[0, 700], [600, 800], [2900, 3100]])
        self.assertEqual(got, [0, 67, 133, 200, 267, 333, 400, 467, 533, 600, 667, 733, 800, 2933])

    def test_no_retries(self):
        import main
        self.assertEqual(main.NO_RETRY.max_retries, 0)


CAMERA = Path(__file__).resolve().parents[2] / 'tests' / 'camera' / 'camera-recording.webm'


class CameraWebm(unittest.TestCase):
    """A browser MediaRecorder WebM (NerdCider's ab059242 on staging) has no length in its
    header. The judge read that as 0 s, looked at no frames, and the attempt waited out two
    leases into a judge_unavailable close call."""

    def test_the_header_has_no_length(self):
        import av
        with av.open(str(CAMERA)) as c:
            self.assertFalse(c.streams.video[0].duration)
            self.assertFalse(c.duration)

    def test_its_length_is_read_from_the_packets(self):
        info = poses.clip_info(str(CAMERA))
        self.assertTrue(10.09 < info.duration < 10.4, info.duration)  # last frame at 10.099 s, plus one frame
        self.assertGreater(len(poses.grid(info.duration, 5)), 45)


class OneBadClip(unittest.TestCase):
    def setUp(self):
        try:
            import main
        except ImportError as e:  # the Render SDK isn't installed
            self.skipTest(str(e))
        self.main = main
        self.sent = []
        self._post = main.post
        main.post = lambda path, payload, timeout=30: (self.sent.append((path, payload)), (200, None))[1]

    def tearDown(self):
        self.main.post = self._post

    def test_an_exception_reports_that_attempt_and_returns(self):
        def boom(job):
            raise RuntimeError('cannot decode')
        out = self.main.attempt_or_report({'attempt_id': 'a1', 'worker_id': 'w1'}, run=boom)
        self.assertIn('cannot decode', out['error'])
        self.assertEqual(self.sent, [('/api/internal/failed', {'attempt_id': 'a1', 'worker_id': 'w1', 'why': out['error']})])

    def test_a_refused_post_reports_too(self):
        self.main.attempt_or_report({'attempt_id': 'a2', 'worker_id': 'w1'}, run=lambda job: {'attempt_id': 'a2', 'error': 'pass 1 post: 400'})
        self.assertEqual(self.sent[0][0], '/api/internal/failed')

    def test_a_good_attempt_reports_nothing(self):
        self.main.attempt_or_report({'attempt_id': 'a3', 'worker_id': 'w1'}, run=lambda job: {'attempt_id': 'a3', 'frames': 9})
        self.assertEqual(self.sent, [])

    def test_a_network_error_is_a_failed_post(self):
        import os
        os.environ.setdefault('JUDGE_CALLBACK_SECRET', 'x')
        old = self.main.APP_URL
        self.main.APP_URL = 'http://127.0.0.1:9'
        import contextlib
        import io
        log = io.StringIO()
        try:
            with contextlib.redirect_stdout(log):
                self.assertEqual(self._post('/api/internal/next', {}, timeout=2), (0, None))
        finally:
            self.main.APP_URL = old
        # in the task's log, so a web service that doesn't answer shows
        self.assertIn('post /api/internal/next: no answer', log.getvalue())

    def test_a_frames_job_it_cannot_fetch_is_skipped_with_a_log_line(self):
        import contextlib
        import io
        self.main.post = lambda path, payload, timeout=30: (self.sent.append((path, payload)), (0, None))[1]
        log = io.StringIO()
        with contextlib.redirect_stdout(log):
            out = self.main.referee_frames_or_report('j1', run=lambda job: self.fail('no job, no frames'))
        self.assertEqual(out, {'job_id': 'j1', 'skipped': 0})
        self.assertIn('referee frames j1: skipped, the job fetch answered 0', log.getvalue())


class RefereeFramesOverTheCap(unittest.TestCase):
    """3.4d step 1 (Dec 2): more frames than upload links stops before any upload and reports `over_cap`."""

    def setUp(self):
        try:
            import main
        except ImportError as e:  # the Render SDK isn't installed
            self.skipTest(str(e))
        self.main = main
        self.sent, self.cut, self.puts = [], [], []
        self._saved = (main.post, main.rf.make_frames, main.urllib.request.urlretrieve, main.urllib.request.urlopen)
        main.urllib.request.urlretrieve = lambda url, path: open(path, 'wb').close()
        main.urllib.request.urlopen = lambda req, timeout=None: self.puts.append(req) or self.fail('nothing is uploaded')

    def tearDown(self):
        self.main.post, self.main.rf.make_frames, self.main.urllib.request.urlretrieve, self.main.urllib.request.urlopen = self._saved

    def job(self, links, **more):
        job = {'job_id': 'j1', 'video_url': 'https://r2.test/v', 'commands': [[200, 'Bar is loaded.']], 'moments': [], 'bench': None,
               'upload_urls': [f'https://r2.test/{n}' for n in range(links)], **more}
        self.main.post = lambda path, payload, timeout=30: (self.sent.append((path, payload)), (200, job if path.endswith('-job') else None))[1]

    def frames(self, n):
        def make(video, commands, moments, bench, cap=60, window=None):
            self.cut.append(cap)
            return [(t * 33, b'jpeg') for t in range(n)], None
        self.main.rf.make_frames = make

    def test_more_frames_than_links_reports_over_cap_with_the_count_and_uploads_nothing(self):
        self.job(4, cut_to_cap=True)
        self.frames(37)
        out = self.main.referee_frames_or_report('j1')
        self.assertEqual(self.cut, [60])   # the switch: cut to the full cap, whatever the links
        self.assertEqual(self.puts, [])
        self.assertEqual(self.sent[-1][0], '/api/internal/referee-frames')
        self.assertEqual(self.sent[-1][1]['ok'], False)
        self.assertEqual(self.sent[-1][1]['error'], 'RuntimeError: over_cap: 37 frames, over the cap of 4')
        self.assertIn('over_cap', out['error'])

    def test_without_the_switch_it_cuts_to_the_links_it_has(self):
        self.job(60)
        self.frames(61)
        self.main.referee_frames_or_report('j1')
        self.assertEqual(self.cut, [60])
        self.assertIn('over_cap: 61 frames, over the cap of 60', self.sent[-1][1]['error'])

    def test_frames_fail_fails_as_a_cut_does_before_any_cut(self):
        self.job(60, fault='frames_fail')
        self.frames(10)
        self.main.referee_frames_or_report('j1')
        self.assertEqual(self.cut, [])
        self.assertEqual(self.sent[-1][1], {'job_id': 'j1', 'ok': False, 'error': 'RuntimeError: the cut failed: test answer "Frames fail"', 'commit': self.main.COMMIT})


class EndCardStillDrawing(unittest.TestCase):
    """render_clip's end card (NerdCider, 64d5e85): a 503 is "still drawing", so the run waits and asks again."""

    def setUp(self):
        try:
            import main
        except ImportError as e:  # the Render SDK isn't installed
            self.skipTest(str(e))
        self.main = main
        self.now = 0.0
        self.slept = []

    def sleep(self, s):
        self.slept.append(s)
        self.now += s

    def opener(self, answers):
        import io
        import urllib.error
        asked = []

        def open_url(url):
            asked.append(url)
            code = answers.pop(0)
            if code == 200:
                class R(io.BytesIO):
                    def __enter__(self):
                        return self

                    def __exit__(self, *a):
                        return False
                return R(b'PNG!')
            raise urllib.error.HTTPError(url, code, 'busy', {'Retry-After': '3'}, None)
        return open_url, asked

    def test_asks_again_until_it_is_drawn(self):
        open_url, asked = self.opener([503, 503, 503, 200])
        png = self.main.fetch_card('/api/card/x.png?f=story&clip=1', open_url=open_url, sleep=self.sleep, clock=lambda: self.now)
        self.assertEqual(png, b'PNG!')
        self.assertEqual(self.slept, [3.0, 3.0, 3.0])
        self.assertEqual(len(asked), 4)

    def test_a_card_never_drawn_fails_after_the_wait(self):
        open_url, _ = self.opener([503] * 100)
        with self.assertRaisesRegex(RuntimeError, 'end card not drawn'):
            self.main.fetch_card('/c', wait_s=20, open_url=open_url, sleep=self.sleep, clock=lambda: self.now)
        self.assertLessEqual(self.now, 20)

    def test_any_other_error_fails_at_once(self):
        import urllib.error
        open_url, _ = self.opener([404])
        with self.assertRaises(urllib.error.HTTPError):
            self.main.fetch_card('/c', open_url=open_url, sleep=self.sleep, clock=lambda: self.now)
        self.assertEqual(self.slept, [])


if __name__ == '__main__':
    unittest.main()


class RefereeFramesAskAgainPastTheEdge(unittest.TestCase):
    """Staging, Dec 1 23:12: Render's edge answered a finished frames report 429 and the frames were lost."""

    def setUp(self):
        try:
            import main
        except ImportError as e:  # the Render SDK isn't installed
            self.skipTest(str(e))
        self.main = main
        self._post = main.post

    def tearDown(self):
        self.main.post = self._post

    def answers(self, *codes):
        sent, left = [], list(codes)
        self.main.post = lambda path, payload, timeout=30: (sent.append(path), (left.pop(0), None))[1]
        return sent

    def test_a_429_then_200_is_one_report(self):
        waits = []
        sent = self.answers(429, 503, 200)
        self.assertEqual(self.main.post_again('/api/internal/referee-frames', {}, sleep=waits.append), (200, None))
        self.assertEqual(len(sent), 3)
        self.assertEqual(waits, [2, 5])

    def test_it_gives_up_after_four_tries(self):
        waits = []
        sent = self.answers(429, 429, 429, 429, 200)
        self.assertEqual(self.main.post_again('/x', {}, sleep=waits.append)[0], 429)
        self.assertEqual(len(sent), 4)
        self.assertEqual(waits, [2, 5, 10])

    def test_the_apps_own_answers_are_not_asked_again(self):
        for code in (200, 400, 401, 409, 0):
            sent = self.answers(code, 200)
            self.assertEqual(self.main.post_again('/x', {}, sleep=lambda s: None)[0], code)
            self.assertEqual(len(sent), 1)

    def test_a_409_after_asking_again_counts_as_landed(self):
        sent = self.answers(502, 409)
        self.assertEqual(self.main.post_again('/api/internal/referee-frames', {}, sleep=lambda s: None)[0], 200)
        self.assertEqual(len(sent), 2)

    def test_a_409_on_the_first_try_is_still_a_409(self):
        self.answers(409)
        self.assertEqual(self.main.post_again('/x', {}, sleep=lambda s: None)[0], 409)
