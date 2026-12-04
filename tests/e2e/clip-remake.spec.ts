// CT-ITEM-119's staging line (piece 7, "Done (item 119)"), every step on staging @remake:
// her one good squat from staging's test route (who=good-squat); with "Give the test lifter good bench and deadlift attempts now", her clip ends on her total; she taps
// "Share"; a referee turns her bench red; exactly one more run 60 s later; the old clip plays until the new one
// is made; the line shows on 5.30. With the re-make forced to fail ("Make the test lifter's next clip re-make
// fail"), she keeps the old clip and /ops shows "Old total on her clip · <name>"; /ops "Try again" makes it.
// Then "Make the board final" makes no run: a board made final with nothing changed makes none.
// The runs are counted from /api/me/clip-runs, staging's read of her clip's runs.
// About 25 minutes, so CI runs it in its own job after the other end-to-end tests ("@remake").
import { expect, test, type Browser, type Page } from './fixtures';

test.skip(!process.env.E2E_BASE_URL, 'needs staging: the database, R2, the clip runs and the test meet');

/** MEET_WEEK_ACCOUNTS.meetweek.cardName (web/lib/test-signin.ts) */
const HER_NAME = 'Test lifter';
const NEW_TOTAL = 'Your clip ends on your new total now. Share or save it again to send the new one.';
const step = (s: string) => console.log(`${new Date().toISOString().slice(11, 19)} ${s}`);

type Runs = {
  attempt_id: string; status: string | null; card_hash: string | null; remake_failed: boolean;
  waiting: { remake: boolean; due: string; running: boolean } | null;
  queued: string[]; runs: { kind: string; at: string; remake: boolean }[];
  bench: Record<string, string>;
};

async function notEdgeCheck(p: Page) {
  await p.waitForLoadState('load');
  if (await p.getByText('Performing security verification', { exact: false }).count()) {
    throw new Error("Render’s edge bot check (Cloudflare) answered instead of the app; wait a while before running this again");
  }
}

async function testButton(page: Page, name: string) {
  await page.goto('/signin/test');
  await notEdgeCheck(page);
  await page.getByRole('button', { name, exact: true }).click();
}

async function signedIn(browser: Browser, button: string, url: RegExp) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await testButton(page, button);
  await expect(page).toHaveURL(url);
  return page;
}

async function runs(page: Page): Promise<Runs> {
  const r = await page.request.get('/api/me/clip-runs');
  if (/cloudflare/i.test(r.headers()['server'] ?? '') && [403, 429].includes(r.status())) {
    throw new Error(`Render’s edge bot check (Cloudflare ${r.status()}) answered /api/me/clip-runs; wait a while before running this again`);
  }
  expect(r.status(), '/api/me/clip-runs').toBe(200);
  return await r.json() as Runs;
}

/** Her card's Clip segment: the file it plays, fetched as the page fetches it. */
async function clipOnCard(page: Page) {
  await page.goto('/me/card');
  await notEdgeCheck(page);
  await expect(page.getByRole('heading', { name: 'Your meet card', level: 1 })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('radio', { name: 'Clip' }).check();
  const v = page.locator('.card-frame.story video');
  await expect(v).toBeVisible({ timeout: 60_000 });
  const src = (await v.getAttribute('src'))!;
  return { src, ...await plays(page, src) };
}

async function plays(page: Page, src: string) {
  const r = await page.request.get(src);
  return { status: r.status(), type: r.headers()['content-type'] ?? '', bytes: (await r.body()).length };
}

/**
 * The test referee turns two lights on her bench <n> red, so it's no lift and her total changes: "Change the
 * lights" (item 88), through the route its button calls, with the referee's own session. Staging runs with the
 * referee bot off, so under B (3.4d step 11 item 9) her benches got three whites, reason no_referee, which a
 * referee can still change; /referee never lists them, so her bench ids come from /api/me/clip-runs.
 */
async function benchNoLift(desk: Page, her: Page, n: 2 | 3) {
  const id = (await runs(her)).bench[String(n)];
  expect(id, `her bench ${n}`).toMatch(/^[0-9a-f-]{36}$/);
  const r = await desk.request.post(`/api/referee/${id}`, {
    data: { action: 'change', lights: ['red', 'white', 'red'], reasons: ['depth', null, 'depth'] },
  });
  expect(r.status(), `bench ${n}’s change: ${await r.text()}`).toBe(200);
  expect((await r.json()).call, `bench ${n}`).toBe('red');
  return Date.now();
}

const madeRuns = (r: Runs) => r.runs.filter(x => x.kind === 'clip_rendered');

test('@remake item 119 on staging: one re-make a minute after a referee’s change, a forced failure on /ops, and none at final', async ({ browser }) => {
  test.setTimeout(40 * 60_000);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const her = await ctx.newPage();

  // her squat 1: one good squat, the bot's three white lights, through staging's test route (who=good-squat), so this
  // test of re-makes doesn't hang on one exact call from the judge (piece 7's item 119 Done line). The judge's own
  // calls are checked in demo-meet.spec.ts and spot-checks.spec.ts.
  await testButton(her, 'Sign in as a test lifter in meet week');
  await expect(her).toHaveURL(/\/meet-week$/);
  await her.getByRole('button', { name: 'Save my openers' }).click();
  await expect(her.getByRole('status').filter({ hasText: 'Openers saved' })).toBeVisible({ timeout: 30_000 });
  await testButton(her, "Open the test meet’s platform now");
  await expect(her).toHaveURL(/\/platform$/);
  const squat = await her.request.post('/api/signin/test', { form: { who: 'good-squat' }, maxRedirects: 0 });
  expect(squat.status(), "staging’s good squat").toBe(303);
  expect(squat.headers()['location']).toBe('/platform');
  step('squat 1: good lift');

  // "Give the test lifter good bench and deadlift attempts now", then the platform closes: she totals. The button
  // goes to /platform/total, but while the platform is open her squats 2 and 3 are still to come, so that page
  // sends her on to /platform. Her clip is queued by the minute's sweep once it closes.
  await testButton(her, 'Give the test lifter good bench and deadlift attempts now');
  await expect(her).toHaveURL(/\/platform$/);
  await testButton(her, "Close the test meet’s platform now");
  step('good presses; platform closed');

  // her clip is made, ending on her total (one run)
  await expect(async () => {
    const r = await runs(her);
    expect(r.runs.filter(x => x.kind.includes('failed')), 'her first clip').toEqual([]);
    expect(r.status).toBe('ready');
  }).toPass({ timeout: 10 * 60_000, intervals: [10_000] });
  const first = await runs(her);
  expect(madeRuns(first)).toHaveLength(1);
  await her.goto('/platform/total');
  await notEdgeCheck(her);
  await expect(her.getByRole('heading', { name: /^You totaled, / , level: 1 })).toBeVisible({ timeout: 30_000 });
  const old = await clipOnCard(her);
  expect(old).toMatchObject({ status: 200, type: expect.stringMatching(/^video\/mp4/) });
  expect(old.bytes).toBeGreaterThan(50_000);
  expect(old.src).toContain(`v=${first.card_hash}`);
  step('clip made on her total');

  // she taps "Share" (headless Chromium can't share a file, so it saves it, and that counts as sent)
  const saved = her.waitForEvent('download', { timeout: 60_000 });
  const sent = her.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/api/me/card/share-clip'), { timeout: 60_000 });
  await her.getByRole('button', { name: 'Share', exact: true }).click();
  await saved;
  expect((await sent).status(), 'her share').toBe(200);
  await expect(her.getByText(NEW_TOTAL)).toHaveCount(0);
  step('shared');

  // a referee turns her bench 3 red: one re-make, queued a minute on
  const desk = await signedIn(browser, 'Sign in as the test referee', /\/referee/);
  const changedAt = await benchNoLift(desk, her, 3);
  step('bench 3: no lift (referee)');
  const queued = await runs(her);
  expect(queued.waiting, 'a re-make waits').toMatchObject({ remake: true, running: false });
  const due = Date.parse(queued.waiting!.due);
  expect(due - changedAt).toBeGreaterThanOrEqual(55_000);
  expect(due - changedAt).toBeLessThanOrEqual(65_000);

  // until the new one is made, the old clip plays, at its link, on her card
  let checks = 0;
  await expect(async () => {
    const p = await plays(her, old.src);
    expect(p.status, 'the old clip plays while the new one is made').toBe(200);
    checks++;
    const r = await runs(her);
    expect(madeRuns(r)).toHaveLength(2);
  }).toPass({ timeout: 10 * 60_000, intervals: [10_000] });
  const remade = await runs(her);
  const run = madeRuns(remade)[1];
  expect(run.remake).toBe(true);
  expect(Date.parse(run.at), 'made after the minute, not before').toBeGreaterThanOrEqual(due);
  expect(checks).toBeGreaterThan(1);
  expect(remade.card_hash).not.toBe(first.card_hash);
  step(`re-made (${Math.round((Date.parse(run.at) - changedAt) / 1000)} s after the change)`);

  // the line on 5.30, and the new clip at the same link
  const fresh = await clipOnCard(her);
  expect(fresh.status).toBe(200);
  expect(fresh.src).toContain(`v=${remade.card_hash}`);
  await expect(her.getByText(NEW_TOTAL, { exact: true })).toBeVisible();
  step('line on her card');

  // exactly one: nothing more runs or waits
  await her.waitForTimeout(75_000);
  const after = await runs(her);
  expect(after.runs).toHaveLength(remade.runs.length);
  expect(after.waiting).toBeNull();
  step('exactly one re-make');

  // the re-make forced to fail: she keeps the old clip, and /ops names it
  const ops = await signedIn(browser, 'Sign in as the test admin', /\/ops$/);
  await testButton(ops, "Make the test lifter’s next clip re-make fail");
  await expect(ops).toHaveURL(/\/ops$/);
  await benchNoLift(desk, her, 2);
  step('switch on; bench 2: no lift (referee)');
  await expect(async () => {
    const r = await runs(her);
    expect(r.remake_failed).toBe(true);
  }).toPass({ timeout: 12 * 60_000, intervals: [10_000] });
  const failed = await runs(her);
  expect(failed.runs.slice(after.runs.length).map(x => x.kind)).toEqual(['clip_remake_requeued', 'clip_remake_failed']);
  expect(failed).toMatchObject({ status: 'ready', card_hash: remade.card_hash, waiting: null });
  const kept = await clipOnCard(her);
  expect(kept.src).toBe(fresh.src);
  expect(kept.status).toBe(200);
  const oldTotal = ops.locator('form.ops-row', { hasText: `Old total on her clip · ${HER_NAME}` });
  await expect(async () => {
    await ops.reload();
    await notEdgeCheck(ops);
    await expect(oldTotal.first()).toBeVisible({ timeout: 5000 });
  }).toPass({ timeout: 60_000, intervals: [10_000] });
  step('forced failure: old clip kept, /ops line');

  // /ops "Try again": one more try, made as usual
  await oldTotal.first().getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(async () => {
    const r = await runs(her);
    expect(madeRuns(r)).toHaveLength(3);
    expect(r.remake_failed).toBe(false);
  }).toPass({ timeout: 10 * 60_000, intervals: [10_000] });
  const retried = await runs(her);
  expect(retried.card_hash).not.toBe(remade.card_hash);
  step('Try again: made');

  // "Make the board final" with nothing changed: no run
  await testButton(ops, 'Run the clip deadline now');
  await ops.goto('/host/control?meet=test');
  await notEdgeCheck(ops);
  await expect(ops.getByText('Test meet (test meet)')).toBeVisible();
  const final = ops.getByRole('button', { name: 'Make the board final', exact: true }).first();
  // the spot checks (3.4d step 8, item 104): staging runs with REFEREE_BOT off, so under B each is counted as
  // checked when it's made; "Checked" on any still open (none, unless a test answer sent one to the bot). The
  // list is made on the minute's tick after the clip deadline, and its count comes with the desk's refresh.
  await expect(async () => {
    await desk.goto('/referee/spot');
    await notEdgeCheck(desk);
    // only a row still to check: Checked on a row the bot already decided would undo a bot red and move her total
    const open = desk.locator('article.spot-lifter[data-done="no"]').getByRole('button', { name: 'Checked', exact: true });
    for (let i = await open.count(); i > 0; i--) {
      await open.first().click();
      await expect(open).toHaveCount(i - 1, { timeout: 15_000 });
    }
    await expect(desk.getByText(/^0 to check · [1-9]\d* checked$/)).toBeVisible({ timeout: 5000 });
  }).toPass({ timeout: 4 * 60_000, intervals: [15_000] });
  step('spot checks: Checked by the test referee');
  await expect(async () => {
    await ops.reload();
    await expect(final).toBeEnabled({ timeout: 5000 });
  }).toPass({ timeout: 4 * 60_000, intervals: [15_000] });
  const before = await runs(her);
  await final.click();
  await ops.getByRole('dialog').getByRole('button', { name: 'Make the board final', exact: true }).click();
  await expect(ops.getByText('The board is final. Results and awards are public.')).toBeVisible({ timeout: 15_000 });
  step('board final');
  await her.waitForTimeout(90_000);
  const end = await runs(her);
  expect(end.runs).toHaveLength(before.runs.length);
  expect(end.queued).toHaveLength(before.queued.length);
  expect(end.waiting).toBeNull();
  expect(end.card_hash).toBe(retried.card_hash);
  step('no run at final');
  await ctx.close();
});
