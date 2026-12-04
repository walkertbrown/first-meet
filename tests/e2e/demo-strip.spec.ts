// CT-ITEM-124 (plan 5.36, look 5.14a, LookieBot Dec 4): the demo strip is one line with no ellipsis on every demo
// screen. "DEMO · NOTHING COUNTS" up to 399 px, "DEMO MEET · NOTHING HERE COUNTS" from 400 (the full line needs 388,
// so 12 px spare). Screen readers hear "Demo meet. Nothing here counts." at every width; "Leave the demo" is whole.
import { expect, test, type Page } from './fixtures';

const WIDTHS = [320, 360, 375, 387, 390, 393, 399, 400, 430];

async function checkStrip(page: Page, where: string) {
  for (const w of WIDTHS) {
    await page.setViewportSize({ width: w, height: 800 });
    await page.waitForTimeout(150);
    const r = await page.evaluate(() => {
      const strip = document.querySelector('.demo-strip') as HTMLElement;
      const eyebrow = strip.querySelector('.eyebrow') as HTMLElement;
      const shown = [strip.querySelector('.demo-strip-long'), strip.querySelector('.demo-strip-short')]
        .filter(e => e && (e as HTMLElement).getBoundingClientRect().width > 1) as HTMLElement[];
      const leave = strip.querySelector('a, button') as HTMLElement;
      return {
        shown: shown.map(e => e.textContent), cut: eyebrow.scrollWidth > eyebrow.clientWidth,
        lines: (() => { const rg = document.createRange(); rg.selectNodeContents(shown[0]); return new Set(Array.from(rg.getClientRects()).map(x => Math.round(x.top))).size; })(),
        leaveCut: leave.scrollWidth > leave.clientWidth, leaveRight: leave.getBoundingClientRect().right, width: document.documentElement.clientWidth,
      };
    });
    const at = `${where} at ${w}`;
    expect(r.shown, at).toEqual([w < 400 ? 'DEMO · NOTHING COUNTS' : 'DEMO MEET · NOTHING HERE COUNTS']);
    expect(r.cut, at).toBe(false);
    expect(r.lines, at).toBe(1);
    expect(r.leaveCut, at).toBe(false);
    expect(r.leaveRight, at).toBeLessThanOrEqual(r.width);
    // what a screen reader reads: the plan's sentence, once
    expect(await page.locator('.demo-strip .eyebrow').evaluate(e => {
      const out: string[] = [];
      const walk = (n: Node) => {
        if (n.nodeType === 3) { out.push(n.textContent || ''); return; }
        const el = n as HTMLElement;
        if (el.getAttribute?.('aria-hidden') === 'true' || getComputedStyle(el).display === 'none') return;
        n.childNodes.forEach(walk);
      };
      walk(e);
      return out.join('').trim();
    }), at).toBe('Demo meet. Nothing here counts.');
  }
}

test('the demo strip at nine widths, on /demo and on the platform: one line, no ellipsis; short words up to 399 (look 5.14a)', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/demo');
  await checkStrip(page, '/demo');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByLabel('Name on your card').fill('Maria Delgado-Okafor');
  await page.getByRole('button', { name: 'Start the demo meet' }).click();
  await expect(page).toHaveURL(/\/platform/, { timeout: 30_000 });
  await expect(page.locator('.demo-strip')).toBeVisible();
  await checkStrip(page, '/platform');
});
