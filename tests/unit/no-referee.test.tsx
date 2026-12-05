// B (plan 3.4d step 11 item 9, "A missed, so B is in force"; CT-ITEM-123; look 5.14f): the referee bot
// stays off, every close call and bench counts with three whites and "No referee checked this one,
// so it counts.", and no line says a referee or the referee bot judges.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CloseCall } from '@/components/sample-replay';
import { NO_REFEREE_SMALL, refereeWords } from '@/lib/referee/words';
import { botLine, resultsLine, NO_REFEREE_FINDING } from '@/lib/referee/spot';
import { meetResult } from '@/lib/stage/meet-words';
import { CLOSE_LANDS_AT } from '@/lib/sample-meet';
import { NO_REFEREE_OPS } from '@/lib/ops';

const src = (f: string) => readFileSync(join(__dirname, '../../web', f), 'utf8');
const meet = src('components/meet-attempt.tsx');
const stageCss = src('app/stage.css');
const a = (o: Partial<Parameters<typeof meetResult>[0]>) => ({ call: null, lights: null, reason: null, red_rep: null, reps_declared: null, ...o });

describe('the result (5.25 under B)', () => {
  it('a let-through lift is a good lift with three whites and the plan’s Small', () => {
    expect(NO_REFEREE_SMALL).toBe('No referee checked this one, so it counts.');
    for (const lift of ['squat', 'bench', 'deadlift']) {
      expect(meetResult(a({ call: 'white', lights: ['white', 'white', 'white'], reason: 'no_referee', lift })))
        .toMatchObject({ title: 'Good lift', small: NO_REFEREE_SMALL, noReferee: true, lamps: ['white', 'white', 'white'] });
    }
  });
  it('an ordinary good lift has no such line', () => {
    expect(meetResult(a({ call: 'white', lights: ['white', 'white', 'white'], lift: 'squat' }))!.noReferee).toBeUndefined();
  });
});

describe('the stage (look 5.14f)', () => {
  it('with the bot off a bench is sent as any lift, with no referee step, pulse or demo link', () => {
    expect(meet).toContain('const viaRef = bench && bot;');
    expect(meet).toContain("setWaitLine(viaRef ? rw.benchSending : MEET_WORDS.sending);");
    expect(meet).toContain("if (s?.call === 'close' && !pulsing && !bench && bot) {");
    expect(meet).toContain("phase === 'close' && demoReferee && bot && <Link");
  });
  it('the Small sits under the lamps, not in the panel; the live region says it once', () => {
    expect(meet).toContain('{noRefLine && noRefAt === \'stage\' && <p className={`norefline${settledOpen ? \' now\' : \'\'}`} aria-hidden="true">{NO_REFEREE_SMALL}</p>}');
    expect(meet).toContain('{result.small && !result.noReferee && <p className="small">{result.small}</p>}');
    expect(meet).toContain(': <p className="sr">{`White, white, white. ${NO_REFEREE_SMALL}`}</p>)}');
    expect(meet).toContain('if (res.noReferee) setNoRefLine(true);');
  });
  it('fades in over 200 ms, 300 ms after the third lamp, at most 560 px and balanced; motion off, at once', () => {
    expect(stageCss).toMatch(/\.norefline \{[^}]*max-width: 560px;[^}]*text-wrap: balance;[^}]*color: var\(--stage-ink\);[^}]*animation: wl-in 200ms var\(--ease-out\) 300ms backwards;/);
    expect(stageCss).toContain('@media (prefers-reduced-motion: reduce) { .norefline { animation: none; } }');
  });
  it('sits on a dark plate, words in stage ink and no shadow, 4 px higher so the words stay put (LookieBot Dec 4)', () => {
    expect(stageCss).toMatch(/\.norefline \{[^}]*top: 194px;[^}]*width: fit-content; padding: 4px 12px; border-radius: 4px; background: rgb\(10 11 14 \/ \.66\); text-shadow: none;/);
    expect(stageCss).toContain('.norefline { top: calc(162px + var(--sa-t)); }');
    const platformCss = readFileSync(join(process.cwd(), 'web/app/platform.css'), 'utf8');
    expect(platformCss).toContain('.meet-app .norefline { top: 218px; pointer-events: none; }');
    expect(readFileSync(join(process.cwd(), 'web/app/try.css'), 'utf8')).toContain('.try-app.land .norefline { top: 84px; }');
  });
  it('on a portrait stage under 320 px tall the stage shows the lamps alone, and the panel shows the sentence (plan 3.4d)', () => {
    // decided once, before the first frame, from the stage as it will stand (LookieBot Dec 5): the stage and panel now,
    // less the panel's content without the sentence (at most 400 px); until then neither shows
    expect(meet).toContain("const [noRefAt, setNoRefAt] = useState<'stage' | 'panel' | null>(null);");
    // measured without touching the sentence: a display toggle in .on's frame restarts it and kills its fade (NerdCider, 3e44646)
    expect(meet).not.toContain('line.style.display');
    expect(meet).toContain('content -= rb.height - Math.max(minH, natural - lineSpace);');
    expect(meet).toContain('will += el.getBoundingClientRect().height - Math.min(PANEL_MAX_PX, content);');
    expect(meet).toContain("if (will < 320) next = 'panel';");
    expect(meet).not.toContain('stageSize.h < 320');
    // the "Next" row is laid out, unseen, while the lamps light, and fades in with the result
    expect(meet).toContain("{(phase === 'close' || (judged && (resultOn || (!!result && !land)))) && (");
    expect(meet).toContain("<div className={`after${phase !== 'close' && !resultOn ? ' pre' : ''}`}>");
    expect(meet).toContain("{result.noReferee && (noRefAt === 'panel'");
    expect(meet).toContain('? <><p className="sr">White, white, white.</p><p className="noref-panel">{NO_REFEREE_SMALL}</p></>');
    const tryCss = readFileSync(join(process.cwd(), 'web/app/try.css'), 'utf8');
    expect(tryCss).toContain('.result p.noref-panel { margin-top: 8px; font-size: 15px; line-height: 22px; color: var(--stage-ink-2); transition: opacity 200ms 300ms var(--ease-out); }');
    expect(tryCss).toContain('@media (prefers-reduced-motion: reduce) { .result p.noref-panel { transition: none; } }');
    expect(tryCss).toContain('.after.pre { visibility: hidden; animation: none; }');
  });
  it('her clip keeps the judge’s marks grey, not lamp white', () => {
    expect(meet).toContain("const colour = phase === 'close' || noRefLine ? 'var(--stage-ink-2)'");
  });
});

describe('the sample meet’s close call (5.4)', () => {
  it('pulses with "Too close to call", then three whites and the no-referee line', () => {
    const before = renderToStaticMarkup(<CloseCall t={CLOSE_LANDS_AT - 1} />);
    expect(before).toContain('Too close to call');
    expect(before).toContain('lamp pulse');
    expect(before).not.toContain('referee bot');
    const after = renderToStaticMarkup(<CloseCall t={CLOSE_LANDS_AT + 2} />);
    expect(after).toContain(NO_REFEREE_SMALL);
    expect(after).not.toContain('Too close to call');
    expect((after.match(/lamp white/g) ?? []).length).toBe(3);
  });
  it('crossfades over 400 ms from the third lamp', () => {
    const mid = renderToStaticMarkup(<CloseCall t={CLOSE_LANDS_AT + 0.66 + 0.2} />);
    expect(mid).toContain('Too close to call');
    expect(mid).toContain(NO_REFEREE_SMALL);
  });
});

describe('the other screens', () => {
  it('the landing FAQ and Try a lift (5.1, 5.2)', () => {
    const w = refereeWords(false);
    expect(w.faqVideos).toBe('In Try a lift and training, nobody: your phone judges you and nothing is uploaded. Your meet attempts are seen by the judge, a computer, and, if you choose, your corner. You can delete every video any time.');
    expect(w.tryClose).toBe('That one was right on the line. In a meet, it would count: a close call gets the benefit of the doubt. Try once more and sit a little deeper.');
  });
  it('/referee’s spot page and results (5.31)', () => {
    expect(botLine({ bot: NO_REFEREE_FINDING, job: null, botOn: false }, () => 'Squat 1')).toBe('Counted as checked. No referee looked at it.');
    expect(resultsLine({ bot: NO_REFEREE_FINDING, person: null })).toBeNull();
    // no "Checked by" line at all with the bot off, even after a person's check
    expect(resultsLine({ bot: null, person: { outcome: 'checked', problems: [] } }, false)).toBeNull();
    expect(resultsLine({ bot: { outcome: 'checked', problems: [] }, person: null }, false)).toBeNull();
  });
  it('/ops: the line in the close-call queue row’s place', () => {
    expect(NO_REFEREE_OPS).toBe('Referee bot: off. Every close call and bench counts.');
    expect(src('lib/ops.ts')).toContain("bot ? { label: 'Close calls waiting', value: String(n.queue.closeCalls) } : { label: NO_REFEREE_OPS, value: '', line: true },");
    expect(src('app/ops/page.tsx')).toContain('opsSections(n, budgets, bot.on)');
  });
});
