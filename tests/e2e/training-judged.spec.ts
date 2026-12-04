// Phase 7 end to end on staging: "Try training" from /demo, "Jump to week 5" in Me, session A's squat sets, then
// the judged set (5.17) filmed with the stand-in camera (the good sample squat). Her phone calls the rep with the
// meet's own commands and judge: the result page shows a lamp per rep, the line, and "Keep this clip". Only against a
// running site with its database (E2E_BASE_URL).
import { expect, test } from './fixtures';
import { fakeCamera } from './fake-camera';

test.skip(!process.env.E2E_BASE_URL, 'needs staging: the database');

test('training: week 5 session A, then the judged squat set on the phone (5.17)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fakeCamera(page);
  await page.goto('/demo');
  await page.getByLabel('Name on your card').fill('E2E training');
  await page.getByRole('button', { name: 'Try training' }).click();
  await expect(page).toHaveURL(/\/today$/);

  // Me: "Jump to week 5" (demo only)
  await page.goto('/me');
  const later = page.getByRole('button', { name: 'Later week' });
  await expect(async () => {
    await later.click({ timeout: 2000 });
    await expect(page.getByRole('button', { name: /^Jump to week [2-9]/ })).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
  while (!(await page.getByRole('button', { name: 'Jump to week 5' }).isVisible())) await later.click();
  await page.getByRole('button', { name: 'Jump to week 5' }).click();
  await page.waitForURL(u => !u.pathname.startsWith('/me') || u.search.length > 0);

  await page.goto('/today');
  await page.getByRole('button', { name: /^(Start session|Back to my session)$/ }).click();
  await expect(page).toHaveURL(/\/session\/[\w-]+$/);
  await expect(async () => {
    const warm = page.getByRole('link', { name: 'Done warming up' });
    if (await warm.isVisible()) await warm.click({ timeout: 2000 });
    await expect(page.locator('.set-btn').first()).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });

  // session A's judged lift is the squat: tap its sets until the offer comes (before the last set)
  const offer = page.getByRole('heading', { name: 'Film your last squat set?' });
  for (let i = 0; i < 12 && !(await offer.isVisible()); i++) {
    await page.locator('.set-btn[data-done="false"]:not([disabled])').first().click();
    await expect(page.locator('.set-btn[data-done="true"]')).toHaveCount(i + 1, { timeout: 15_000 }).catch(() => {});
  }
  await expect(offer).toBeVisible();
  await page.getByRole('button', { name: 'Film my set' }).click();

  // the stage: the meet's own commands, then the result page
  await expect(page.locator('.jset .command')).toBeAttached({ timeout: 60_000 });
  const lamps = page.locator('.rep-lamps li');
  await expect(page.locator('.jset-line')).toHaveText(/^\d+ of \d+ reps? with white lights\.$/, { timeout: 4 * 60_000 });
  expect(await lamps.count()).toBeGreaterThan(0);
  // "Keep this clip": the upload link signs the clip's size (NerdCider item 2), and R2 takes it
  await page.getByRole('button', { name: 'Keep this clip' }).click();
  await expect(page.getByText('Clip kept.')).toBeVisible({ timeout: 60_000 });

  // "Done": back in the session, the set saved with the reps she did
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('.jset')).toHaveCount(0);
  await expect(page.locator('.set-btn[data-done="true"]').last()).toHaveAttribute('aria-label', /done/);

  // Q7: a done set changes its reps by keyboard too: Enter opens "How many did you do?"
  const first = page.locator('.set-btn[data-done="true"]').first();
  await expect(first).toHaveAttribute('aria-label', /^Set 1: \d+ reps, done\. Change the reps\.$/);
  await first.focus();
  await page.keyboard.press('Enter');
  // look 5.8: a group, not a dialog; focus on the current count; Escape closes with no change, focus back on the set
  const pick = page.getByRole('group', { name: 'How many did you do?' });
  await expect(pick).toBeVisible();
  await expect(pick.locator('button[aria-pressed="true"]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(pick).toHaveCount(0);
  await expect(first).toBeFocused();
  await page.keyboard.press('Enter');
  await pick.getByRole('button', { name: '4', exact: true }).click();
  await expect(first).toHaveAttribute('aria-label', 'Set 1: 4 reps, done. Change the reps.', { timeout: 15_000 });
  await expect(first).toBeFocused();
});

test('training: "Done warming up" tapped before the page\'s script loads still moves on (NerdCider item 4)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/demo');
  await page.getByLabel('Name on your card').fill('E2E warm-up');
  await page.getByRole('button', { name: 'Try training' }).click();
  await expect(page).toHaveURL(/\/today$/);
  await page.getByRole('button', { name: /^(Start session|Back to my session)$/ }).click();
  await expect(page).toHaveURL(/\/session\/[\w-]+$/);
  const url = page.url();
  // a fresh load with the page's scripts held back: only the server's HTML is there
  let release!: () => void;
  const held = new Promise<void>(r => { release = r; });
  // a held request the click's navigation cancels is already handled when it's let go (CI, 93b3652)
  await page.route('**/_next/static/chunks/**', async route => { await held; await route.continue().catch(() => undefined); });
  await page.goto(url, { waitUntil: 'commit' });
  await page.getByRole('link', { name: 'Done warming up' }).click();
  await expect(page).toHaveURL(/\?warm=done$/);
  await expect(page.locator('.set-btn').first()).toBeVisible();
  release();
  await page.unroute('**/_next/static/chunks/**');
});
