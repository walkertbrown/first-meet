// Plan 5.37 and 5.38 (phase 6): the reading pages' words, exactly, and look 5.14e's rules.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { KEEP_TOGETHER, PRIVACY_PAGE, redLightReasons, RULES_PAGE } from '../../web/lib/reading-words';

const read = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');

describe('/rules (5.37)', () => {
  it('has the plan’s own words', () => {
    expect(RULES_PAGE.title).toBe('The rules');
    expect(RULES_PAGE.placing).toEqual(['PLACING', 'Barbell lifters are placed by total, Home lifters by score (weight × good reps, added up). Each division is placed within its age groups. A tie goes to whoever made her last counted lift first.']);
    // B (3.4d step 11 item 9, CT-ITEM-123)
    expect(RULES_PAGE.closeCalls[1]).toBe('When the judge can’t be sure, you get the benefit of the doubt: the lift counts. Every bench press counts too, since a phone can’t judge a bench well enough yet.');
    expect(RULES_PAGE.program[1]).toBe("The First Meet team wrote the 12-week program to be gentle on purpose. It hasn’t been reviewed by a coach. If anything hurts, stop, and tell the app in your session.");
    expect(RULES_PAGE.join).toBe('Join the next meet');
  });
  it('lists 3.5\'s reasons, each eyebrow then the meet’s sentence', () => {
    const r = redLightReasons();
    expect(r.map(x => x.eyebrow)).toEqual(['DEPTH', 'LOCKOUT', 'PAUSE', 'FEET', 'HITCH', 'WEIGHT', 'FRAME']);
    expect(r[0].sentences).toEqual(['Almost. Your hips stopped just above your knees. Sit back a little further and take it again.']);
    expect(r[1].sentences).toHaveLength(3);
    expect(r[5].sentences[0]).toMatch(/^We couldn’t see the weight clearly\. On your next attempt/);
  });
  it('takes 5.11\'s sections and waiver from join-words, so /join/rules and /rules can’t drift apart', () => {
    const page = read('web/app/rules/page.tsx');
    expect(page).toContain('RULES_WORDS.sections.map');
    expect(page).toContain('{RULES_WORDS.waiver}');
    expect(page).not.toContain('checkbox');
  });
});

describe('/privacy (5.38)', () => {
  it('has the plan’s own words', () => {
    expect(PRIVACY_PAGE.lead).toBe('First Meet is a prototype. Here is everything we keep, and why.');
    expect(PRIVACY_PAGE.keep).toHaveLength(5);
    expect(PRIVACY_PAGE.sections.map(s => s[0])).toEqual(['WHAT STAYS ON YOUR PHONE', 'WHO SEES YOUR VIDEOS', 'HOW LONG', 'WHO HELPS US RUN IT', 'NO ADS, NO SELLING', 'YOUR CHOICE']);
    expect(PRIVACY_PAGE.sections[1][1]).toBe('The judge, which is a computer. Your corner and anyone with your card link, only if you choose so in Me.');
    expect(JSON.stringify(PRIVACY_PAGE)).not.toMatch(/Anthropic|referee bot/);
    expect(PRIVACY_PAGE.sections[2][1]).toBe('Meet videos are deleted 90 days after the meet unless you keep your clip. Demo meet lifters are deleted after 7 days.');
    expect(PRIVACY_PAGE.questions).toBe('Questions? Reply to any email from us.');
  });
});

describe('look 5.14e', () => {
  const css = read('web/app/pages.css');
  it('never breaks "90 days", "7 days", "12-week" or "weight × good reps"', () => {
    for (const p of ['90 days', '7 days', '12-week', 'weight × good reps']) expect(`a ${p} b`.split(KEEP_TOGETHER)).toContain(p);
    expect(css).toContain('.nb { white-space: nowrap; }');
  });
  it('has the 560 px column, 32 px sections, 8 px under each Eyebrow, and a square marker, never a dot', () => {
    expect(css).toContain('.reading main { max-width: 560px;');
    expect(css).toContain('.read-secs { display: flex; flex-direction: column; gap: 32px; margin-top: 32px; }');
    expect(css).toContain('.read-sec > .eyebrow + * { margin-top: 8px; }');
    expect(css).toMatch(/\.read-list li::before \{[^}]*left: -14px;[^}]*width: 5px; height: 5px; background: var\(--ink-2\); \}/);
    expect(css).not.toMatch(/\.read-list[^}]*border-radius/);
    expect(css).toContain('.read-reasons .eyebrow { margin: 0; color: var(--ink); }');
    expect(css).toContain('.reading .read-join { margin-top: 48px; width: 100%; }');
  });
});
