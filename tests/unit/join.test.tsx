// Joining (plan 5.8–5.14, phase 6): the meet she's offered, the division helper, the forms' checks,
// the join cookie, Stripe's webhook signature, and the screens' words.
import { describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { momentLink } from '../../web/lib/host-data';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('@/db', () => ({ db: () => ({}), hasDb: () => true }));

import {
  ageGroupFor, birthYears, decodeJoin, encodeJoin, mondayOnOrAfter, offerFor, offerWords, parseAbout, parseReady, planLine,
  READY_QUESTIONS, stepFor, suggestDivision, type RealMeet,
} from '../../web/lib/join';
import { signWebhook, stripe, stripeTestMode, verifyWebhook } from '../../web/lib/stripe';
import { hashToken, noAccountBody, signinBody, siteOrigin, SIGNIN_SUBJECT } from '../../web/lib/auth';
import { refundRowWords } from '../../web/lib/ops-money';
import { AboutForm, AgreeNext, DivisionPicker, ReadyForm } from '../../web/components/join-forms';
import { ABOUT_WORDS, DIVISION_WORDS, PAY_WORDS, READY_WORDS, RULES_WORDS, SIGNIN_WORDS, WELCOME_WORDS } from '../../web/lib/join-words';

const plain = (s: string) => s.replace(/⁠/g, '').replace(/ /g, ' ');
const meet = (slug: string, name: string, block: string, opens: string, closes: string): RealMeet =>
  ({ id: slug, slug, name, blockStartsOn: block, opensAt: new Date(opens), closesAt: new Date(closes) });
// Winter 2027: block from Mon Dec 7, meet weekend Fri Feb 26 – Sat Feb 27 (Eastern)
const WINTER = meet('winter-2027', 'Winter 2027', '2026-12-07', '2027-02-26T23:00:00Z', '2027-02-28T03:00:00Z');
const SPRING = meet('spring-2027', 'Spring 2027', '2027-03-08', '2027-05-28T23:00:00Z', '2027-05-30T03:00:00Z');

describe('the meet she can join (5.8)', () => {
  it('before the block: the block that starts on the next Monday, in the plan’s words', () => {
    const o = offerFor([SPRING, WINTER], '2026-12-01')!;
    expect(o).toMatchObject({ start: '2026-12-07', weeks: 12, late: false, skipped: false });
    expect(plain(offerWords(o).line)).toBe('Train from Mon Dec 7 · meet weekend Feb 26–27');
    expect(offerWords(o).label).toBe('Winter 2027');
    expect(offerWords(o).small).toBeNull();
  });
  it('a Monday is its own next Monday', () => {
    expect(mondayOnOrAfter('2026-12-07')).toBe('2026-12-07');
    expect(mondayOnOrAfter('2026-12-08')).toBe('2026-12-14');
  });
  it('late with 6 or more weeks left: "Join now: <N> weeks of training, then the meet."', () => {
    const o = offerFor([WINTER, SPRING], '2026-12-29')!; // next Monday Jan 4: weeks 5–12 left
    expect(o).toMatchObject({ meet: WINTER, start: '2027-01-04', weeks: 8, late: true });
    expect(offerWords(o).line).toBe('Join now: 8 weeks of training, then the meet.');
    expect(offerFor([WINTER], '2027-01-12')!.weeks).toBe(6); // Jan 18: exactly 6
  });
  it('under 6 weeks: the meet after, with "Until then…"', () => {
    const o = offerFor([WINTER, SPRING], '2027-01-19')!; // next Monday Jan 25: 5 weeks
    expect(o).toMatchObject({ meet: SPRING, start: '2027-03-08', late: false, skipped: true });
    expect(offerWords(o).small).toBe('Until then, you can try lifts and watch meet night free.');
  });
  it('nothing to offer: null', () => { expect(offerFor([WINTER], '2027-03-01')).toBeNull(); });
});

describe('the division helper (5.8)', () => {
  it('suggests nothing until all three are answered', () => {
    expect(suggestDivision({ barbell: 'yes', weights: 'yes' })).toBeNull();
  });
  it.each([
    [{ barbell: 'yes', weights: 'yes', where: 'gym' }, 'barbell', false],
    [{ barbell: 'yes', weights: 'yes', where: 'home' }, 'home', false],
    [{ barbell: 'yes', weights: 'no', where: 'home' }, 'barbell', false],
    [{ barbell: 'no', weights: 'yes', where: 'gym' }, 'home', false],
    [{ barbell: 'no', weights: 'no', where: 'gym' }, 'home', true],
  ] as const)('%o → %s', (a, division, needWeights) => {
    expect(suggestDivision(a)).toEqual({ division, needWeights });
  });
  it('the picker shows the three questions, both cards, and "You can switch until week 8."', () => {
    const h = plain(renderToStaticMarkup(<DivisionPicker initial="barbell" />));
    for (const q of DIVISION_WORDS.questions) expect(h).toContain(plain(q.text).replace(/'/g, '&#x27;'));
    expect(h).toContain(DIVISION_WORDS.barbell);
    expect(h).toContain(DIVISION_WORDS.home);
    expect(h).toContain('You can switch until week 8.');
    expect(h).toMatch(/checked="" value="barbell"/);
    expect(h).not.toContain('data-test="need-weights"');
  });
});

describe('about you (5.9)', () => {
  const form = (o: Record<string, string | string[]>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(o)) for (const x of [v].flat()) f.append(k, x);
    return f;
  };
  it('the age group is the meet’s year minus her birth year (3.6)', () => {
    expect(ageGroupFor(2027, 1987)).toBe('40–49');
    expect(ageGroupFor(2027, 1988)).toBe('Open');
    expect(ageGroupFor(2027, 1957)).toBe('70+');
    expect(birthYears(2027)[0]).toBe(2009);
    expect(birthYears(2027)).toHaveLength(83);
  });
  it('every error at once, in the plan’s words', () => {
    const r = parseAbout(form({ card_name: ' ', birth_year: '2015', email: 'dana@' }), 'barbell', 2027);
    expect(r).toEqual({ ok: false, errors: {
      card_name: 'Add the name you’d like on your card.',
      birth_year: 'Pick the year you were born.',
      email: 'That email doesn’t look right. Check it and try again.',
    } });
  });
  it('a good form: trimmed, the email lower-cased, the why line cut at 90, the bar for Barbell only', () => {
    const r = parseAbout(form({ card_name: ' Dana  R. ', birth_year: '1962', email: ' Dana@Example.COM ', why_line: 'x'.repeat(120), units: 'kg', bar_weight: '20' }), 'barbell', 2027);
    expect(r.ok && r.about).toMatchObject({ cardName: 'Dana R.', email: 'dana@example.com', units: 'kg', barWeight: 20, homeWeights: [] });
    expect(r.ok && r.about.whyLine).toHaveLength(90);
  });
  it('Home keeps only weights on her units’ list', () => {
    const r = parseAbout(form({ card_name: 'Dana', birth_year: '1962', email: 'd@x.org', units: 'lb', home_weight: ['10:pair', '25:bell', '11:pair', '10:hat'] }), 'home', 2027);
    expect(r.ok && r.about).toMatchObject({ barWeight: null, homeWeights: [{ weight: 10, kind: 'pair' }, { weight: 25, kind: 'bell' }] });
  });
  it('the form: every label, helper and placeholder, and the 90-character counter', () => {
    const h = plain(renderToStaticMarkup(<AboutForm division="home" years={birthYears(2027)} barOptions={[]} homeWeights={{ lb: [5, 8], kg: [2] }} errors={{}}
      defaults={{ cardName: '', sayIt: '', birthYear: null, hometown: '', whyLine: 'Groceries', email: '', units: 'lb', barWeight: 45, homeWeights: [] }} />)).replace(/&#x27;/g, '’');
    for (const w of [ABOUT_WORDS.cardName.help, ABOUT_WORDS.sayIt.placeholder, ABOUT_WORDS.birthYear.help, ABOUT_WORDS.hometown.placeholder, ABOUT_WORDS.why.placeholder, ABOUT_WORDS.email.help, ABOUT_WORDS.weights.help]) {
      expect(h).toContain(w);
    }
    expect(h).toContain('9/90');
    expect(h).toContain('value="5:pair"');
    expect(h).not.toContain(ABOUT_WORDS.bar.label);
  });
  it('an error replaces the helper, with a ring', () => {
    const h = renderToStaticMarkup(<AboutForm division="barbell" years={[1990]} barOptions={[[45, '45 lb']]} homeWeights={{ lb: [], kg: [] }} errors={{ email: 'That email doesn’t look right. Check it and try again.' }}
      defaults={{ cardName: '', sayIt: '', birthYear: null, hometown: '', whyLine: '', email: 'x', units: 'lb', barWeight: 45, homeWeights: [] }} />);
    expect(h).toMatch(/name="email"[^>]*aria-invalid="true"|aria-invalid="true"[^>]*name="email"/);
    expect(h).toContain('class="field-error"');
    expect(h).not.toContain(ABOUT_WORDS.email.help);
    expect(h).toContain(ABOUT_WORDS.bar.help);
  });
});

describe('ready to lift (5.10)', () => {
  const answers = (yes: number[]) => {
    const f = new FormData();
    READY_QUESTIONS.forEach((_, i) => f.set(`q${i + 1}`, yes.includes(i) ? 'yes' : 'no'));
    return f;
  };
  it('all no: through; any yes: only with the doctor box', () => {
    expect(parseReady(answers([]))).toEqual({ ok: true, answers: Array(8).fill('no'), doctor: false });
    expect(parseReady(answers([2]))).toEqual({ ok: false, reason: 'doctor' });
    const f = answers([2]); f.set('doctor', 'on');
    expect(parseReady(f)).toMatchObject({ ok: true, doctor: true });
    const g = answers([]); g.delete('q8');
    expect(parseReady(g)).toEqual({ ok: false, reason: 'unanswered' });
  });
  it('eight questions; the doctor card shows on a yes', () => {
    expect(READY_QUESTIONS).toHaveLength(8);
    const none = renderToStaticMarkup(<ReadyForm questions={READY_QUESTIONS} initial={Array(8).fill('no')} error={null} />);
    expect(none).not.toContain('doctor-card');
    const yes = plain(renderToStaticMarkup(<ReadyForm questions={READY_QUESTIONS} initial={['yes', ...Array(7).fill('no')]} error={null} />)).replace(/&#x27;/g, '’');
    expect(yes).toContain(READY_WORDS.cardTitle);
    expect(yes).toContain(READY_WORDS.doctor);
  });
});

describe('the rules (5.11) and where she belongs', () => {
  it('five sections, the waiver, and the box', () => {
    expect(RULES_WORDS.sections.map(s => s[0])).toEqual(['YOUR ATTEMPTS', 'THE LIGHTS', 'NO SCALES', 'YOUR VIDEO', 'YOUR SAFETY']);
    // B (3.4d step 11 item 9): the judge is a computer, a close call and every bench count, no referee bot
    expect(RULES_WORDS.sections[1][1]).toBe('Your phone calls the commands. A judge watches your video and gives three lights. Two or more white lights is a good lift. The judge is a computer. When it can’t be sure, you get the benefit of the doubt: a close call counts, and so does every bench press, since a phone can’t judge a bench well enough yet. Keep your plates or dumbbells where the phone can see them.');
    expect(RULES_WORDS.sections[3][1]).toBe('Training videos stay on your phone unless you keep one. Meet videos are seen by the judge, a computer, and by your corner if you share it. They’re deleted 90 days after the meet unless you keep your clip.');
    expect(RULES_WORDS.sections.map(s => s[1]).join(' ')).not.toMatch(/referee bot|Anthropic/);
    const h = renderToStaticMarkup(<AgreeNext name="agree" label={RULES_WORDS.agree} />);
    expect(h).toContain('name="agree"');
  });
  it('each page sends her to the step she’s on', () => {
    const s = { m: 'm', d: 'barbell' as const, exp: 0 };
    expect(stepFor(null, null)).toBe('/join');
    expect(stepFor(s, null)).toBe('/join/about');
    expect(stepFor(s, { readinessOkAt: null, waiverOkAt: null })).toBe('/join/ready');
    expect(stepFor(s, { readinessOkAt: new Date(), waiverOkAt: null })).toBe('/join/rules');
    expect(stepFor(s, { readinessOkAt: new Date(), waiverOkAt: new Date() })).toBe('/join/pay');
  });
  it('the join cookie is signed and runs out', () => {
    const j = encodeJoin({ m: 'meet', d: 'home', p: 'row' }, 1_000, 'k');
    expect(decodeJoin(j.value, 2_000, 'k')).toMatchObject({ m: 'meet', d: 'home', p: 'row' });
    expect(decodeJoin(j.value, 2_000, 'other')).toBeNull();
    expect(decodeJoin(j.value, 1_000 + 3 * 86_400_000, 'k')).toBeNull();
    expect(decodeJoin(j.value.replace(/^./, c => (c === 'a' ? 'b' : 'a')), 2_000, 'k')).toBeNull();
  });
});

describe('pay (5.12) and Stripe', () => {
  it('the two plans, in the plan’s words', () => {
    expect(planLine('block', 'Winter 2027')).toBe('12 weeks of training and the Winter meet.');
    expect(planLine('season', 'Winter 2027')).toBe('Four blocks and four meets. Save $87.');
    expect(PAY_WORDS.cancelled).toBe('Nothing was charged. You can try again when you’re ready.');
  });
  it('the test-mode line only with a test key', () => {
    expect(stripeTestMode({ STRIPE_SECRET_KEY: 'sk_test_x' } as NodeJS.ProcessEnv)).toBe(true);
    expect(stripeTestMode({ STRIPE_SECRET_KEY: 'sk_live_x' } as NodeJS.ProcessEnv)).toBe(false);
    expect(stripeTestMode({} as NodeJS.ProcessEnv)).toBe(false);
  });
  it('a live key is treated as no key: nothing is charged during the contest', () => {
    expect(stripe({ STRIPE_SECRET_KEY: 'sk_live_x' } as NodeJS.ProcessEnv)).toBeNull();
    expect(stripe({ STRIPE_SECRET_KEY: 'rk_live_x' } as NodeJS.ProcessEnv)).toBeNull();
    expect(stripe({} as NodeJS.ProcessEnv)).toBeNull();
    expect(stripe({ STRIPE_SECRET_KEY: 'sk_test_x' } as NodeJS.ProcessEnv)).not.toBeNull();
  });
  it('the webhook takes only Stripe’s signature, inside 5 minutes', () => {
    const body = '{"type":"checkout.session.completed"}';
    const now = 1_800_000_000;
    const sig = signWebhook(body, 'whsec_a', now);
    expect(verifyWebhook(body, sig, 'whsec_a', now + 10)).toBe(true);
    expect(verifyWebhook(body, sig, 'whsec_b', now)).toBe(false);
    expect(verifyWebhook(body + ' ', sig, 'whsec_a', now)).toBe(false);
    expect(verifyWebhook(body, sig, 'whsec_a', now + 301)).toBe(false);
    expect(verifyWebhook(body, null, 'whsec_a', now)).toBe(false);
    expect(verifyWebhook(body, sig, undefined, now)).toBe(false);
    expect(verifyWebhook(body, `${sig},v1=${'0'.repeat(64)}`, 'whsec_a', now)).toBe(true);
  });
  it('a bad signature is a 400 before anything is read', async () => {
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_a';
    const { POST } = await import('../../web/app/api/stripe/webhook/route');
    const r = await POST(new Request('http://x/api/stripe/webhook', { method: 'POST', body: '{}', headers: { 'stripe-signature': 't=1,v1=00' } }));
    expect(r.status).toBe(400);
  });
});

describe('sign-in (5.13) and Welcome (5.14)', () => {
  it('the email’s words', () => {
    expect(SIGNIN_SUBJECT).toBe('Your First Meet sign-in link');
    expect(signinBody('https://x/l')).toBe("Tap to sign in: https://x/l. It works for 15 minutes, once. If you didn’t ask for this, you can ignore it.");
    expect(noAccountBody('https://x/join')).toBe("Someone asked to sign in to First Meet with this email, but there’s no account. Join at https://x/join.");
    expect(SIGNIN_WORDS.sent('a@b.co')).toBe('Check your email. We sent a sign-in link to a@b.co. It works for 15 minutes.');
    expect(SIGNIN_WORDS.expired).toBe('That link has expired. Links work for 15 minutes, once.');
  });
  it('only the hash of a link is kept', () => {
    expect(hashToken('abc')).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken('abc')).not.toContain('abc');
  });
  // plan 2.1 (CT-ITEM-122's push, Dec 2): SITE_URL, never Host or X-Forwarded-Host
  it('links in emails use SITE_URL; off Render the request’s own URL, never its Host headers; on Render without it, an error', () => {
    const req = new Request('http://10.0.0.1:3000/x', { headers: { 'x-forwarded-host': 'evil.example', host: 'evil.example', 'x-forwarded-proto': 'https' } });
    expect(siteOrigin(req, { SITE_URL: 'https://first.example/' } as NodeJS.ProcessEnv)).toBe('https://first.example');
    expect(siteOrigin(req, { SITE_URL: 'https://first-meet-web.onrender.com', RENDER: 'true' } as NodeJS.ProcessEnv)).toBe('https://first-meet-web.onrender.com');
    expect(siteOrigin(req, {} as NodeJS.ProcessEnv)).toBe('http://10.0.0.1:3000');
    expect(() => siteOrigin(req, { RENDER: 'true' } as NodeJS.ProcessEnv)).toThrow('SITE_URL is not set');
    expect(momentLink('r1', { SITE_URL: 'https://first-meet-web-staging.onrender.com', APP_URL: 'https://other.example' } as NodeJS.ProcessEnv))
      .toBe('https://first-meet-web-staging.onrender.com/moment/r1');
    expect(() => momentLink('r1', { RENDER: 'true', APP_URL: 'https://other.example' } as NodeJS.ProcessEnv)).toThrow('SITE_URL is not set');
  });
  it('on Render the app won’t start without an https SITE_URL; off Render it starts', () => {
    const run = (env: Record<string, string>) => spawnSync(process.execPath, ['scripts/site-url-check.mjs'], { env: { PATH: process.env.PATH ?? '', ...env } }).status;
    expect(run({ RENDER: 'true' })).toBe(1);
    expect(run({ RENDER: 'true', SITE_URL: 'http://first-meet-web.onrender.com' })).toBe(1);
    expect(run({ RENDER: 'true', SITE_URL: 'not a url' })).toBe(1);
    expect(run({ RENDER: 'true', SITE_URL: 'https://first-meet-web.onrender.com' })).toBe(0);
    expect(run({})).toBe(0);
    expect(readFileSync('package.json', 'utf8')).toMatch(/"start": "node scripts\/site-url-check\.mjs && /);
  });
  it('Welcome’s words, and /ops’s MONEY row', () => {
    expect(WELCOME_WORDS.eyebrow('Winter 2027')).toBe('YOU’RE IN · WINTER 2027');
    expect(WELCOME_WORDS.first(3)).toBe('You’re the first in Flight 3. Others join as they sign up this week.');
    expect(WELCOME_WORDS.refunded).toBe('You were already in, so we’ve refunded this payment.');
    expect(refundRowWords({ at: '2026-12-02T15:04:00Z', card_name: 'Dana R.', refund_id: 're_123' })).toBe('Refunded, already in · Dana R. · re_123 · Dec 2, 10:04 AM ET');
  });
});
