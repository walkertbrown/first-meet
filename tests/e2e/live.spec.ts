// Meet night, live (plan 5.6): anyone can open /live. It's Lights down, it names the meet night, and
// the board has its Barbell / Home and age segments and "Find a lifter". Meet control is the host's.
import { expect, test } from '@playwright/test';

test.skip(!process.env.E2E_BASE_URL, 'needs a site with a database (staging, or a dev server)');

test('/live: Lights down, the meet night, and the board with its filters', async ({ page }) => {
  await page.goto('/live');
  await expect(page.getByText(/^MEET NIGHT · /)).toBeVisible();
  await expect(page.locator('.lights-down')).toHaveCount(1);
  const board = page.getByRole('region', { name: 'THE BOARD' });
  // the segments are labels: once the board has lifters, their rows say "Open" and "Home" too
  const segment = (s: string) => board.locator('label').filter({ has: page.getByText(s, { exact: true }) });
  for (const s of ['Barbell', 'Home', 'All ages', 'Open', '40–49', '50–59', '60–69', '70+']) await expect(segment(s)).toBeVisible();
  await expect(board.getByPlaceholder('Find a lifter')).toBeVisible();
  await segment('Home').click();
  await expect(board.getByRole('radio', { name: 'Home' })).toBeChecked();
});

// plan 3.2 / 5.6 (approved Dec 1): the real meets are seeded by the deploy, so a visitor who has never
// signed in sees Soo's countdown, not "The next meet night isn't set yet." On staging the next meet can be
// the end-to-end tests' own test meet, so this names no meet; tests/db/next-block.test.ts has Winter.
test("signed out, /live counts down to Soo, not the no-meet page", async ({ page }) => {
  await page.goto('/live');
  await expect(page.getByText(/^MEET NIGHT · \S/)).toBeVisible();
  // 5.6: whole days more than 24 hours out ("88 days"), the ticking clock inside them
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Soo is live in (\d+ days|\d{1,2}:\d{2}:\d{2})$/);
  await expect(page.getByText("The next meet night isn’t set yet.")).toHaveCount(0);
});

// 5.6 (approved Dec 2): outside Eastern and Pacific every /live time says hers in brackets; on either coast
// it's "Eastern · Pacific". The Body is the line under the countdown; more than 6 days out it names the date.
for (const [zone, mine] of [['America/Chicago', true], ['Europe/London', true], ['America/Los_Angeles', false]] as const) {
  test(`/live in ${zone}: ${mine ? '"(… your time)"' : '"Eastern · Pacific"'}`, async ({ browser }) => {
    const ctx = await browser.newContext({ timezoneId: zone });
    const page = await ctx.newPage();
    await page.goto('/live');
    const h1 = page.getByRole('heading', { level: 1 });
    test.skip(!/^Soo is live in /.test(await h1.innerText()), 'the meet is live or over');
    const body = page.locator('main > p.body-l.live-time > span').first();
    if (mine) await expect(body).toHaveText(/^\w+day(, \w+\s\d{1,2},)? at \d{1,2}(:\d{2})? [ap]m Eastern \((\d{1,2}(:\d{2})?\s[ap]m|midnight)(\s\w+day)?\syour\stime\)\.$/);
    else await expect(body).toHaveText(/^\w+day(, \w+ \d{1,2},)? at \d{1,2}(:\d{2})? [ap]m Eastern · \d{1,2}(:\d{2})? [ap]m Pacific\.$/);
    // no height jump: the line is as tall as its hidden "your time" twin, before and after the swap
    if (mine) {
      await page.setViewportSize({ width: 360, height: 800 });
      const h = await body.evaluate(e => [e.parentElement!.getBoundingClientRect().height, e.nextElementSibling!.getBoundingClientRect().height]);
      expect(h[0]).toBe(h[1]);
    }
    const empty = page.locator('.board-empty > span:first-child');
    if (await empty.count() && /opens/.test(await empty.innerText())) {
      await expect(empty).toHaveText(mine ? /Eastern \((\d{1,2}(:\d{2})?\s[ap]m|midnight)(\s\w+day)?\syour\stime\)\.$/ : /Eastern\.$/);
    }
    await ctx.close();
  });
}

// Look 8 (LookieBot's check of 094e84c; the Playner, Dec 2): "88 days", "February 27" and "(7 pm your time)" never
// break across a line. Each phrase on the page is measured as a Range: one line box, at every phone width.
const PHRASES = String.raw`\d+\s+days|\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}\b|\([^()]*\syour\stime\)`;
for (const zone of ['America/Chicago', 'Europe/London', 'Pacific/Auckland']) {
  test(`/live in ${zone}: "88 days", the date and "(… your time)" never break across a line, 320 to 390 px`, async ({ browser }) => {
    const ctx = await browser.newContext({ timezoneId: zone, viewport: { width: 320, height: 800 } });
    const page = await ctx.newPage();
    await page.goto('/live');
    const h1 = page.getByRole('heading', { level: 1 });
    test.skip(!/^Soo is live in \d+\sdays$/.test(await h1.innerText()), 'the meet is less than a day out, live or over');
    await expect(page.locator('main > p.body-l.live-time > span').first()).toHaveText(/your\stime/);
    for (const width of [320, 360, 375, 390]) {
      await page.setViewportSize({ width, height: 800 });
      const seen = await page.evaluate((src) => {
        const re = new RegExp(src, 'g');
        const out: { text: string; lines: number }[] = [];
        const walk = document.createTreeWalker(document.querySelector('main')!, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          if (n.parentElement?.closest('.live-time-room')) continue;
          for (const m of (n.textContent ?? '').matchAll(re)) {
            const r = document.createRange();
            r.setStart(n, m.index!); r.setEnd(n, m.index! + m[0].length);
            const tops = new Set([...r.getClientRects()].filter(b => b.width > 0).map(b => Math.round(b.top)));
            out.push({ text: m[0], lines: tops.size });
          }
        }
        return out;
      }, PHRASES);
      expect(seen.some(p => /days/.test(p.text)), `"days" at ${width}`).toBe(true);
      expect(seen.some(p => /your\stime/.test(p.text)), `"your time" at ${width}`).toBe(true);
      expect(seen.filter(p => p.lines !== 1), `phrases broken across a line at ${width} px`).toEqual([]);
    }
    await ctx.close();
  });
}

test('/live never scrolls sideways on a phone: the six ages wrap into a 3 x 2 grid', async ({ page }) => {
  for (const width of [360, 375, 390, 430]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/live');
    const m = await page.locator('.live-ages').evaluate(a => {
      const cells = [...a.querySelectorAll('label')].map(l => l.getBoundingClientRect());
      const box = a.getBoundingClientRect();
      return {
        page: document.documentElement.scrollWidth, inner: innerWidth, right: box.right,
        rows: new Set(cells.map(c => Math.round(c.top))).size, perRow: cells.filter(c => Math.round(c.top) === Math.round(cells[0].top)).length,
        heights: cells.map(c => Math.round(c.height)), widths: cells.map(c => c.width), box: box.width,
        radius: getComputedStyle(a).borderTopLeftRadius,
      };
    });
    expect(m.page, `page width at ${width}`).toBeLessThanOrEqual(m.inner);
    expect(m.right, `age grid inside the screen at ${width}`).toBeLessThanOrEqual(m.inner);
    expect(m.rows, `two rows at ${width}`).toBe(2);
    expect(m.perRow, `three to a row at ${width}`).toBe(3);
    for (const h of m.heights) expect(h, '44 px high').toBe(44);
    for (const w of m.widths) expect(Math.abs(w - m.box / 3), 'each about a third of the column').toBeLessThan(2);
    expect(m.radius).toBe('4px');
  }
});

test('meet control is for the host and admins', async ({ page }) => {
  const r = await page.goto('/host/control');
  expect(r?.status()).toBe(403);
  const post = await page.request.post('/api/host/control', { form: { do: 'close' }, maxRedirects: 0 });
  expect([401, 403]).toContain(post.status());
});

test('/status: three rows with their lamps, never red, and when it was updated', async ({ page }) => {
  await page.goto('/status');
  await expect(page.getByRole('heading', { name: 'Platform status' })).toBeVisible();
  for (const r of ['Lifting and recording', 'Judging', 'Referee bot']) await expect(page.getByText(r, { exact: true })).toBeVisible();
  await expect(page.locator('.status-rows .mini-lamp')).toHaveCount(3);
  await expect(page.locator('.status-rows .mini-lamp.red')).toHaveCount(0);
  await expect(page.getByText(/^Updated \d+ seconds? ago\.$/)).toBeVisible();
});
