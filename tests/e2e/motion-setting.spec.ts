// Plan 5.22 and look 6 (Phase 8, choice 5; LookieBot's and NerdCider's six cases): her Motion choice crossed with the
// phone's own setting, at 390. "Less motion" stops motion on any phone; "Full" moves on any phone; only "Follow my
// phone" reads the phone. data-motion is on <html> before <body> is parsed (nothing flashes on first paint), the
// stage's commands keep their full 900 ms with no scale under "Less motion", and the turn-the-phone drawing rests turned.
import { expect, test } from './fixtures';

const CASES = [
  { choice: null, phone: 'reduce', want: 'off' }, { choice: null, phone: 'no-preference', want: 'on' },
  { choice: 'off', phone: 'reduce', want: 'off' }, { choice: 'off', phone: 'no-preference', want: 'off' },
  { choice: 'on', phone: 'reduce', want: 'on' }, { choice: 'on', phone: 'no-preference', want: 'on' },
] as const;
const NAME = { null: 'Follow my phone', off: 'Less motion', on: 'Full' } as const;

for (const c of CASES) {
  test(`${NAME[String(c.choice) as keyof typeof NAME]}, phone ${c.phone}: motion ${c.want}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: c.phone });
    const page = await ctx.newPage();
    await page.addInitScript(choice => {
      try { if (choice) localStorage.setItem('fm-motion', choice); else localStorage.removeItem('fm-motion'); } catch { /* */ }
      // what data-motion was when <body> first arrived: before any paint
      const w = window as unknown as { atBody?: string };
      new MutationObserver((_, o) => {
        if (document.body) { w.atBody = document.documentElement.dataset.motion ?? 'unset'; o.disconnect(); }
      }).observe(document, { childList: true, subtree: true });
    }, c.choice);
    await page.goto('/try'); // a page that carries stage.css and try.css
    expect(await page.evaluate(() => (window as unknown as { atBody?: string }).atBody)).toBe(c.want);
    await expect(page.locator('html')).toHaveAttribute('data-motion', c.want);
    const look = await page.evaluate(() => {
      const box = document.createElement('div');
      box.innerHTML = '<div class="command"><span class="c on">SQUAT!</span></div><div class="turnphone"><div class="phone-draw"></div></div><div class="fade-in">x</div>';
      document.body.appendChild(box);
      const cs = (sel: string) => getComputedStyle(box.querySelector(sel)!);
      const cmd = cs('.c.on');
      return { cmdName: cmd.animationName, cmdMs: parseFloat(cmd.animationDuration) * 1000, cmdTransform: cmd.transform, draw: cs('.phone-draw').transform, fade: cs('.fade-in').animationName };
    });
    // the command's words stay up 900 ms either way (look 6: motion off never takes away reading time)
    expect(look.cmdMs).toBe(900);
    if (c.want === 'off') {
      expect(look).toMatchObject({ cmdName: 'cmd-still', cmdTransform: 'none', fade: 'none' });
      expect(look.draw).toMatch(/^matrix\(0, -1, 1, 0|^matrix\(6\.\d+e-17, -1, 1, 6\.\d+e-17/); // rotate(-90deg), at rest
    } else {
      expect(look).toMatchObject({ cmdName: 'cmd', fade: 'fade-in' });
    }
    await ctx.close();
  });
}

test('"Follow my phone" follows the phone when it changes; "Full" and "Less motion" don’t', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'no-preference' });
  const page = await ctx.newPage();
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'on');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
  // "Full" chosen (as applyPrefs saves it): the phone going back and forth changes nothing. Each change waits for the
  // page to see it; two changes inside one frame are no change at all to the browser.
  await page.evaluate(() => localStorage.setItem('fm-motion', 'on'));
  const phoneReduces = () => page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(phoneReduces).toBe(false);
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'on');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(phoneReduces).toBe(true);
  await page.waitForTimeout(300);
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'on');
  // and "Less motion" holds with the phone allowing motion
  await page.evaluate(() => localStorage.setItem('fm-motion', 'off'));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(phoneReduces).toBe(false);
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
  await ctx.close();
});
