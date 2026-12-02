"""The free recount before the last retune (plan 3.4d step 11, "Run 1 again's miss", The Playner, Dec 2, 5:21 AM).

Applies the new bot rule to run 1 again's committed answers, with no API call and no held-back attempt:
when the bot judges a pause from the frames (no Press!, or a lost bar with a late Press!), white needs the bar still
for 0.5 s or more, counted as (still frames - 1) / 15 s; anything shorter is red `no_pause`.

- A lamp is re-read only when its note gives a from-to still time. The time is snapped to the 15-a-second grid
  (round(dt x 15) / 15), which is (still frames - 1) / 15.
- A lamp that gave no time ("Not sure, so the benefit of the doubt") keeps its white: the not-sure rule is frozen.
  Those are counted apart.
- A lamp red for anything but the pause keeps its light.
- Attempts where the phone's Press! came on time, or may have come early on a lost bar, aren't judged from the
  frames, so they don't change (the early-Press! rule protects her).

  python3 tests/referee-bot/retune/recount_05.py results/run-1-again.json results/run-1-again-recount-05.json
"""
from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

FROM_FRAMES = 'judge the pause by eye'
SPAN = re.compile(r'from (?:about )?(\d+(?:\.\d+)?) ?s to (?:Press! at )?(?:about )?(\d+(?:\.\d+)?) ?s')


def still_s(note: str) -> float | None:
    m = SPAN.search(note or '')
    if not m:
        return None
    return round((float(m[2]) - float(m[1])) * 15) / 15


def recount(run: dict) -> tuple[dict, list[dict]]:
    out = json.loads(json.dumps(run))
    out['recount'] = 'free recount of run 1 again under the 0.5 s rule: no API call, not a run'
    log = []
    for a in out['attempts']:
        if not any(FROM_FRAMES in line.lower() for line in a.get('measured') or []):
            continue
        for lamp in a['answers']:
            was = lamp['light'], lamp['reason']
            s = still_s(lamp.get('note'))
            if lamp['light'] == 'red' and lamp['reason'] != 'no_pause':
                kind = 'other red, kept'
            elif s is None:
                kind = 'no time, kept' + (' (not sure)' if lamp.get('sure') is False else '')
            else:
                lamp['light'], lamp['reason'] = ('white', None) if s >= 0.5 - 1e-9 else ('red', 'no_pause')
                kind = 'read'
            lamp['recount'] = {'still_s': None if s is None else round(s, 3), 'was': list(was), 'kind': kind}
        a['lights'] = [x['light'] for x in a['answers']]
        a['call'] = 'red' if a['lights'].count('red') >= 2 else 'white'
        log.append({'id': a['id'], 'key': a['key'], 'eye': a['eye_pause_s'], 'held_back': a['held_back'],
                    'stills': [x['recount']['still_s'] for x in a['answers']],
                    'kinds': [x['recount']['kind'] for x in a['answers']],
                    'was': run_call(run, a['id']), 'now': a['call']})
    return out, log


def run_call(run: dict, i: str) -> str:
    return next(a['call'] for a in run['attempts'] if a['id'] == i)


def main() -> None:
    src, dst = Path(sys.argv[1]), Path(sys.argv[2])
    run = json.loads(src.read_text())
    assert not any(a['held_back'] for a in run['attempts']), 'a held-back attempt is in the run'
    out, log = recount(run)
    dst.write_text(json.dumps(out, indent=1) + '\n')
    print(f'{"attempt":16} {"key":14} {"eye":>5}  {"bot read still (s)":24} was    -> now')
    for r in sorted(log, key=lambda r: (r['key'], r['id'])):
        st = ', '.join('-' if s is None else f'{s:.2f}' for s in r['stills'])
        flag = '  <- SURE WHITE TURNS RED' if r['key'] == 'white' and r['now'] == 'red' else ''
        print(f'{r["id"]:16} {r["key"]:14} {r["eye"] if r["eye"] is not None else "-":>5}  {st:24} {r["was"]:6} -> {r["now"]}{flag}')
    kinds = Counter(k for r in log for k in r['kinds'])
    print('\nlamps re-read:', dict(kinds))
    reds = [r for r in log if r['key'].startswith('red')]
    print(f'frame-judged sure reds caught: {sum(r["now"] == "red" for r in reds)} of {len(reds)} (was {sum(r["was"] == "red" for r in reds)})')
    turned = [r['id'] for r in log if r['key'] == 'white' and r['now'] == 'red']
    print(f'sure whites turned red: {len(turned)}: {", ".join(turned) or "none"}')


if __name__ == '__main__':
    main()
