// Staging's test sign-in (plan 3.1): makes the account if it doesn't exist, gives it the normal
// 90-day session cookie, then goes to its page. Anywhere but staging, a 404. No mail is sent:
// .invalid addresses never get mail.
import { db, hasDb } from '@/db';
import { remakeOn } from '@/lib/card/clip-remake';
import { loadTotalAccount, pauseHonoured, pauseStarts, resumeStarts } from '@/lib/load-test';
import { cookieHeader, encodeSession } from '@/lib/session';
import { MEET_WEEK_ACCOUNTS, TEST_ACCOUNTS, WINDOW_BUTTONS, testGoodPresses, testGoodSquat, testRemakeFault, testFramesOverCap, demoTotaledAccount, meetWeekAccount, setTestHourNow, testAccount, testMeetWindow, testSigninOn, testSpotScene, TEST_MEET_SLUG, type MeetWeekWho, type TestWho, type WindowButton } from '@/lib/test-signin';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!testSigninOn(process.env, req.headers.get('host')) || !hasDb()) return new Response('Not found', { status: 404 });
  const form = await req.formData().catch(() => null);
  const who = String(form?.get('who') ?? '');
  // item 82: the test meet's hour, decided on the next read
  if (who === 'hour-now') {
    await setTestHourNow(db());
    return new Response(null, { status: 303, headers: { location: '/meet-week' } });
  }
  // item 86: the test meet's window by hand; each goes to the platform
  if (who in WINDOW_BUTTONS) {
    if (!await testMeetWindow(db(), who as WindowButton)) return new Response('No test meet yet', { status: 409 });
    return new Response(null, { status: 303, headers: { location: '/platform' } });
  }
  // item 119: good bench and deadlift for the test lifter; without a good squat, a line on /ops
  if (who === 'good-presses' && remakeOn()) {
    const r = await testGoodPresses(db());
    if (r === 'no-meet') return new Response('No test meet yet', { status: 409 });
    return new Response(null, { status: 303, headers: { location: r === 'ok' ? '/platform/total' : '/ops' } });
  }
  // item 119's staging run: her squat 1 as one good squat, without the judge (no button; the test posts it)
  if (who === 'good-squat' && remakeOn()) {
    const r = await testGoodSquat(db());
    if (r !== 'ok') return new Response(r === 'no-meet' ? 'No test meet yet' : 'Sign in as a test lifter in meet week first', { status: 409 });
    return new Response(null, { status: 303, headers: { location: '/platform' } });
  }
  // item 119: her next clip re-make fails both tries, so /ops shows "Old total on her clip"
  if (who === 'remake-fault' && remakeOn()) {
    if (!await testRemakeFault(db())) return new Response('Sign in as a test lifter in meet week first', { status: 409 });
    return new Response(null, { status: 303, headers: { location: '/ops' } });
  }
  // 3.4d step 1 (Dec 2): her next referee frames go over the cap in the worker, on the real path
  if (who === 'frames-over-cap') {
    if (!await testFramesOverCap(db())) return new Response('Sign in as a test lifter in meet week first', { status: 409 });
    return new Response(null, { status: 303, headers: { location: '/ops' } });
  }
  // phase 5 (item 104): the spot checks' scene; meet control shows "Make the board final" waiting
  if (who === 'spot-scene') {
    if (!await testSpotScene(db())) return new Response('Sign in as a test lifter in meet week first', { status: 409 });
    // on the test meet itself, not whichever meet control would pick first
    return new Response(null, { status: 303, headers: { location: `/host/control?meet=${TEST_MEET_SLUG}` } });
  }
  // phase 9's load test (lib/load-test.ts): the failure part's switch, for `minutes` (1 to 10, 5 if not given)
  // ruled Dec 3 (gap 17): the switch answers only while staging's LOAD_TEST_WINDOW setting is on
  if ((who === 'pause-starts' || who === 'resume-starts') && !pauseHonoured()) return new Response('Not found', { status: 404 });
  if (who === 'pause-starts') {
    const until = await pauseStarts(db(), form?.get('minutes'));
    return Response.json({ paused_until: until.toISOString() });
  }
  if (who === 'resume-starts') {
    await resumeStarts(db());
    return Response.json({ paused_until: null });
  }
  // phase 9's cards part: a new demo lifter whose total has just settled, then her card page
  if (who === 'load-total') {
    const { id, next } = await loadTotalAccount(db(), form?.get('card_name'));
    const s = encodeSession(id, 'lifter');
    return new Response(null, { status: 303, headers: { location: next, 'set-cookie': cookieHeader(s.value, s.maxAge) } });
  }
  // 5.36: a demo lifter who has totaled, for the sample host desk
  if (who === 'demo-totaled') {
    const { id, next } = await demoTotaledAccount(db());
    const s = encodeSession(id, 'lifter');
    return new Response(null, { status: 303, headers: { location: next, 'set-cookie': cookieHeader(s.value, s.maxAge) } });
  }
  if (!(who in TEST_ACCOUNTS) && !(who in MEET_WEEK_ACCOUNTS)) return new Response('Unknown test account', { status: 400 });
  const { id, next } = who in MEET_WEEK_ACCOUNTS ? await meetWeekAccount(db(), who as MeetWeekWho) : await testAccount(db(), who as TestWho);
  const s = encodeSession(id, 'lifter');
  return new Response(null, { status: 303, headers: { location: next, 'set-cookie': cookieHeader(s.value, s.maxAge) } });
}

export const GET = () => new Response('Not found', { status: 404 });
