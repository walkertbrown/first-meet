// /live with no `real` meet at all (plan 5.6, approved Dec 1, after NerdCider's 2f1db34 note): the
// Lights-down page with its header and footer, and a Primary back to /, never a bare light page.
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('@/db', () => ({ db: () => ({}), hasDb: () => true }));
vi.mock('@/lib/host-data', () => ({ liveMeet: async () => null }));

describe('/live with no real meet (5.6)', () => {
  it('is Lights down, with the header, "MEET NIGHT", the title, a Primary "Back to First Meet" to / and the footer', async () => {
    const { default: Page } = await import('../../web/app/live/page');
    const html = renderToStaticMarkup(await Page());
    expect(html).toContain('class="lights-down lights-always"');
    expect(html).toContain('<main class="live-column">');
    expect(html).toMatch(/<header class="topbar"><a [^>]*class="wordmark"/);
    expect(html).toContain('<span class="eyebrow">MEET NIGHT</span>');
    expect(html).toContain('<h1 class="page-title">The next meet night isn&#x27;t set yet.</h1>');
    expect(html).toMatch(/<a class="btn" href="\/">Back to First Meet<\/a>/);
    expect(html).toContain('<footer class="footer">');
  });
});
