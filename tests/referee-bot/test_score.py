"""score.py on a small made-up set: each line passes when it should and fails when it should."""
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import score  # noqa: E402


def attempt(id_, call, lift='bench', division='barbell', ct=None, cut='one'):
    return {'id': id_, 'group': 'g', 'lift': lift, 'division': division, 'call': call, 'cut': cut,
            'command_times': ct if ct is not None else {'loaded': 0, 'start': 1000, 'rack': 5000}}


def calls(left_write=10_000, head_write=0, read=10_000):
    out = []
    for lamp, write, rd in (('left', left_write, 0), ('head', head_write, read), ('right', 0, read)):
        c = {'lamp': lamp, 'try': 1, 'model': score.MODEL, 'stop': 'end_turn', 'input': 500, 'cache_write': write,
             'cache_read': rd, 'output': 2000}
        c['cost_usd'] = round(score.cost_of(c), 5)
        out.append(c)
    return out


def row(id_, lights, sure=True, ms=30_000, measured=None, **kw):
    cs = kw.pop('calls', None) or calls()
    return {'id': id_, 'group': 'g', 'key': '?', 'lights': lights,
            'call': 'white' if lights.count('white') >= 2 else 'red',
            'answers': [{'lamp': l, 'light': x, 'sure': sure} for l, x in zip(('left', 'head', 'right'), lights)],
            'ms': ms, 'calls': cs, 'cost_usd': round(sum(c['cost_usd'] for c in cs), 4), 'measured': measured or []}


SET = [
    attempt('w1', 'white'), attempt('w2', 'white'), attempt('w3', 'white'),
    attempt('r1', 'red:no_pause'), attempt('r2', 'red:no_pause'), attempt('r3', 'red:no_pause'),
    attempt('p1', 'red:no_pause', ct={'loaded': 0, 'start': 1000, 'press_late': 3000, 'press_late_why': 'lost', 'rack': 6000}, cut='lost'),
    attempt('lw', 'white', ct={'loaded': 0, 'start': 1000, 'press_late': 3000, 'press_late_why': 'lost', 'rack': 6000}, cut='lost'),
    attempt('e1', 'either', lift='squat', division='home'),
]
W, R = ['white'] * 3, ['red'] * 3
GOOD = [row('w1', W), row('w2', W), row('w3', W), row('r1', R), row('r2', R), row('r3', R), row('p1', R), row('lw', W), row('e1', R)]


def result(rows):
    for r in rows:
        r['key'] = next(a['call'] for a in SET if a['id'] == r['id'])
    by = {a['id']: a for a in SET}
    out, _ = score.lines(rows, by, 'run')
    return {name: ok for name, ok, _ in out}


class ScoreLines(unittest.TestCase):
    def test_a_good_run_passes_every_line(self):
        got = result([dict(r) for r in GOOD])
        self.assertTrue(all(got.values()), got)

    def test_all_white_fails_the_catch_lines(self):
        got = result([row(r['id'], W) for r in GOOD])
        self.assertFalse(got['majority red on 80% of sure reds'])
        self.assertFalse(got['majority red on at least 3 sure bench reds'])
        self.assertFalse(got['majority red on 80% of sure bench reds with a Press!'])

    def test_the_bench_reds_in_four_parts_each_with_its_catch_rate(self):
        # 3.4d step 11: the lost-track reds, Nazt, the sure reds with no Press!, and those with an on-time Press!
        nazt = attempt('Nazt', 'red:no_lockout', ct={'loaded': 0, 'start': 1000, 'press': 2500, 'rack': 5000})
        amih = attempt('AMih', 'red:no_lockout', ct={'loaded': 0, 'start': 1000, 'press': 2500, 'rack': 5000})
        st = SET + [nazt, amih]
        rows = [dict(r) for r in GOOD] + [row('Nazt', W), row('AMih', R)]
        rows[6] = row('p1', W)
        for r in rows:
            r['key'] = next(a['call'] for a in st if a['id'] == r['id'])
        _, notes = score.lines(rows, {a['id']: a for a in st}, 'run')
        self.assertIn('bench reds, lost-track reds: 0 of 1 caught; missed: p1', notes)
        self.assertIn('bench reds, Nazt (a lockout red): 0 of 1 caught; missed: Nazt', notes)
        self.assertIn('bench reds, sure reds with no Press!: 3 of 3 caught', notes)
        self.assertIn('bench reds, sure reds with an on-time Press!: 1 of 1 caught', notes)
        # the four parts add up to every sure bench red
        parts = [n for n in notes if n.startswith('bench reds, ')]
        self.assertEqual(sum(int(n.split(': ')[1].split(' of ')[1].split(' ')[0]) for n in parts),
                         sum(1 for a in st if a['call'].startswith('red') and score.bench(a)))

    def test_two_wrong_lights_fail_one_is_allowed(self):
        one = [dict(r) for r in GOOD]
        one[0] = row('w1', R)
        self.assertTrue(result(one)['no wrong light on a sure call'])
        two = [dict(r) for r in one]
        two[1] = row('w2', R)
        self.assertFalse(result(two)['no wrong light on a sure call'])

    def test_a_red_on_a_lost_track_white_counts_against_the_one_allowed(self):
        rows = [dict(r) for r in GOOD]
        rows[0] = row('w1', R)
        rows[7] = row('lw', R)
        self.assertFalse(result(rows)['no majority red on a lost-track white (beyond the 1 allowed)'])

    def test_the_cache_line(self):
        rows = [dict(r) for r in GOOD]
        rows[2] = row('w3', W, calls=calls(head_write=10_000))
        self.assertFalse(result(rows)['the cache works on every attempt'])
        rows[2] = row('w3', W, calls=calls(read=0))
        self.assertFalse(result(rows)['the cache works on every attempt'])

    def test_the_cost_must_match_the_tokens(self):
        rows = [dict(r) for r in GOOD]
        rows[3] = dict(row('r1', R), cost_usd=0.01)
        self.assertFalse(result(rows)['cost written matches the tokens'])

    def test_unsure_lamps_and_slow_answers(self):
        rows = [row(r['id'], r['lights'], sure=False) for r in GOOD]
        self.assertFalse(result(rows)['80% of lamps sure'])
        rows = [row(r['id'], r['lights'], ms=130_000) for r in GOOD]
        self.assertFalse(result(rows)['median time to three lamps under 2 minutes'])

    def test_a_lost_bar_sent_a_pause_figure_fails(self):
        rows = [dict(r) for r in GOOD]
        rows[6] = row('p1', R, measured=['- Pause: the bar was still 0.4 s before Press!'])
        self.assertFalse(result(rows)['no pause figure or sinking line on a lost bar'])

    def test_the_cli_refuses_a_part_run_and_a_different_set(self):
        with tempfile.TemporaryDirectory() as d:
            set_path = os.path.join(d, 'calls.json')
            with open(set_path, 'w') as f:
                json.dump({'attempts': SET}, f)
            with open(os.path.join(d, 'holdout.json'), 'w') as f:
                json.dump({'attempts': ['w3']}, f)
            sha = score.sha256(set_path)
            rows = [dict(r) for r in GOOD if r['id'] != 'w3']
            run = os.path.join(d, 'run-1.json')
            with open(run, 'w') as f:
                json.dump({'calls_sha256': sha, 'runs': 'run_1', 'attempts': rows}, f)
            ok = subprocess.run([sys.executable, '-I', os.path.join(HERE, 'score.py'), '--set', set_path, run], capture_output=True, text=True)
            self.assertEqual(ok.returncode, 0, ok.stdout + ok.stderr)
            with open(run, 'w') as f:
                json.dump({'calls_sha256': sha, 'runs': 'run_1', 'attempts': rows[:-1]}, f)
            part = subprocess.run([sys.executable, '-I', os.path.join(HERE, 'score.py'), '--set', set_path, run], capture_output=True, text=True)
            self.assertEqual(part.returncode, 1)
            self.assertIn('a part run', part.stdout)
            with open(run, 'w') as f:
                json.dump({'calls_sha256': '0' * 64, 'runs': 'run_1', 'attempts': rows}, f)
            other = subprocess.run([sys.executable, '-I', os.path.join(HERE, 'score.py'), '--set', set_path, run], capture_output=True, text=True)
            self.assertEqual(other.returncode, 1)
            self.assertIn('different calls.json', other.stdout)

    def test_a_recorded_row_counts_in_no_line_and_its_pause_red_is_named(self):
        # item 113: the planted cuts are run and printed; a red for the pause on one, or on a pause on the line, goes
        # to The Playner, and fails nothing
        with tempfile.TemporaryDirectory() as d:
            planted = dict(attempt('ak3m3-planted', 'white', cut='planted'), recorded=True, eye_pause_s=0.5)
            line = dict(attempt('AMih', 'white'), eye_pause_s=0.57)
            set_path = os.path.join(d, 'calls.json')
            with open(set_path, 'w') as f:
                json.dump({'attempts': SET + [planted, line]}, f)
            with open(os.path.join(d, 'holdout.json'), 'w') as f:
                json.dump({'attempts': []}, f)
            red = row('ak3m3-planted', R, measured=['- Pause: the bar was still 0.2 s before Press!'])
            for a in red['answers']:
                a['reason'] = 'no_pause'
            run = os.path.join(d, 'run-1.json')
            with open(run, 'w') as f:
                json.dump({'calls_sha256': score.sha256(set_path), 'runs': 'run_1',
                           'attempts': [dict(r) for r in GOOD] + [red, row('AMih', W)]}, f)
            out = subprocess.run([sys.executable, '-I', os.path.join(HERE, 'score.py'), '--set', set_path, run], capture_output=True, text=True)
            self.assertEqual(out.returncode, 0, out.stdout + out.stderr)
            self.assertIn('10 attempts', out.stdout)  # 9 counted + AMih; the planted cut isn't
            self.assertIn('TO THE PLAYNER before the bot is switched on: red for the pause on ak3m3-planted', out.stdout)
            self.assertIn('AMih             counted   eye 0.57 s', out.stdout)


def safe(rows, st=SET):
    by = {a['id']: a for a in st}
    for r in rows:
        r['key'] = by[r['id']]['call']
    return {name: ok for name, ok, _ in score.safe_lines(rows, by, 'run')}


class SafeToSwitchOn(unittest.TestCase):
    """3.4d step 11, Run 1 again's miss, item 7: no majority red on any sure white, half the sure reds caught."""

    def test_a_good_run_is_safe(self):
        got = safe([dict(r) for r in GOOD])
        self.assertTrue(all(got.values()), got)

    def test_one_red_on_a_sure_white_is_not_safe_though_step_11_allows_it(self):
        rows = [dict(r) for r in GOOD]
        rows[0] = row('w1', R)
        self.assertTrue(result([dict(r) for r in rows])['no wrong light on a sure call'])
        self.assertFalse(safe(rows)['no majority red on any sure white'])
        rows = [dict(r) for r in GOOD]
        rows[7] = row('lw', R)
        got = safe(rows)
        self.assertFalse(got['no majority red on any sure white'])
        self.assertFalse(got['no majority red on a lost-track white'])

    def test_half_the_reds_caught_is_safe_though_it_fails_80_percent(self):
        rows = [dict(r) for r in GOOD]
        rows[3] = row('r1', W)
        rows[4] = row('r2', W)  # 2 of 4 sure reds caught, 2 of 4 bench reds
        self.assertFalse(result([dict(r) for r in rows])['majority red on 80% of sure reds'])
        got = safe(rows)
        self.assertTrue(got['majority red on half the sure reds'], got)
        self.assertTrue(got['majority red on half the sure bench reds'], got)
        rows[5] = row('r3', W)  # 1 of 4
        got = safe(rows)
        self.assertFalse(got['majority red on half the sure reds'])
        self.assertFalse(got['majority red on half the sure bench reds'])

    def test_it_keeps_step_11s_lamps_median_cache_and_cost_lines(self):
        got = safe([row(r['id'], r['lights'], sure=False) for r in GOOD])
        self.assertFalse(got['80% of lamps sure'])
        rows = [dict(r) for r in GOOD]
        rows[2] = row('w3', W, calls=calls(read=0))
        self.assertFalse(safe(rows)['the cache works on every attempt'])
        self.assertNotIn('85% of attempts agree', safe([dict(r) for r in GOOD]))

    def test_every_red_lamp_on_a_white_or_an_either_of_0_4_s_is_named_even_on_a_white_call(self):
        st = SET + [dict(attempt('e2', 'either'), eye_pause_s=0.47), dict(attempt('e3', 'either'), eye_pause_s=0.33)]
        by = {a['id']: a for a in st}
        one = ['white', 'red', 'white']
        rows = [dict(r) for r in GOOD] + [row('e2', one), row('e3', one)]
        rows[0] = row('w1', one)
        for r in rows:
            r['key'] = by[r['id']]['call']
        named = score.named_red_lamps(rows, by)
        self.assertEqual(len(named), 2, named)
        self.assertIn('w1', named[0])
        self.assertIn('sure white: head red', named[0])
        self.assertIn('the call white', named[0])
        self.assertIn('either, eye pause 0.47 s', named[1])

    def test_the_cli_exits_3_when_only_safe_to_switch_on_passes(self):
        with tempfile.TemporaryDirectory() as d:
            set_path = os.path.join(d, 'calls.json')
            with open(set_path, 'w') as f:
                json.dump({'attempts': SET}, f)
            with open(os.path.join(d, 'holdout.json'), 'w') as f:
                json.dump({'attempts': []}, f)
            run = os.path.join(d, 'run-1.json')

            def cli(rows):
                with open(run, 'w') as f:
                    json.dump({'calls_sha256': score.sha256(set_path), 'runs': 'run_1', 'attempts': rows}, f)
                return subprocess.run([sys.executable, '-I', os.path.join(HERE, 'score.py'), '--set', set_path, run], capture_output=True, text=True)
            rows = [dict(r) for r in GOOD]
            rows[3] = row('r1', W)
            rows[4] = row('r2', W)
            out = cli(rows)
            self.assertEqual(out.returncode, 3, out.stdout + out.stderr)
            self.assertIn('"safe to switch on" passes', out.stdout)
            rows[0] = row('w1', R)
            out = cli(rows)
            self.assertEqual(out.returncode, 1, out.stdout + out.stderr)


if __name__ == '__main__':
    unittest.main()


def by_rule(id_):
    return {'id': id_, 'group': 'g', 'key': '?', 'by_rule': 'lost_track', 'lights': list(W), 'call': 'white', 'cost_usd': 0, 'calls': []}


class RuleA(unittest.TestCase):
    """Item 9 (Walker's A, Dec 3): lost-track benches white by rule, never sent, scored against "safe to switch on"."""
    LINE = 'A: no lost-track bench sent to the bot, and nothing else kept from it'

    def rows(self):
        return [dict(r) for r in GOOD if r['id'] not in ('p1', 'lw')] + [by_rule('p1'), by_rule('lw')]

    def safe_a(self, rows):
        by = {a['id']: a for a in SET}
        for r in rows:
            r['key'] = by[r['id']]['call']
        return {name: ok for name, ok, _ in score.safe_lines(rows, by, 'run', True)}

    def test_by_rule_whites_ask_no_lamp_and_count_as_whites(self):
        rows = self.rows()
        got = self.safe_a(rows)
        self.assertTrue(all(got.values()), got)
        by = {a['id']: a for a in SET}
        out, _ = score.lines(rows, by, 'run', True)
        detail = {name: d for name, _, d in out}
        # the lost-track sure red counts as missed; lamps and times are only the asked attempts'
        self.assertIn('3 of 4', detail['majority red on 80% of sure reds'])
        self.assertIn('of 21', detail['80% of lamps sure'])
        self.assertIn('over 7 of 7', detail['median time to three lamps under 2 minutes'])

    def test_a_lost_track_bench_sent_or_another_kept_back_fails_the_rule(self):
        rows = self.rows()
        rows[-1] = row('lw', W)
        self.assertFalse(self.safe_a(rows)[self.LINE])
        rows = self.rows()
        rows[0] = by_rule('w1')
        self.assertFalse(self.safe_a(rows)[self.LINE])

    def test_the_rule_line_is_only_for_a_results_file_run_under_a(self):
        self.assertNotIn(self.LINE, safe([dict(r) for r in GOOD]))
