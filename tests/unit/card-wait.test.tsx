// Item 120 (held, ITEM_120=on) on her card page: the line while a Story or Post is slow to draw, under the honest
// line (Playner and LookieBot, Dec 1), and "Share" that waits on the file showing "Sharing". The timing in a real
// browser is in tests/e2e/card-wait.spec.ts.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { CARD_WORDS } from '@/lib/card/card-words';
import { CardScreen, WAIT_LINE_MS } from '@/components/card-screen';
import { WAIT_LINE_TEST_COOKIE, waitLineOn } from '@/lib/card/card-wait';

const screen = (o: Partial<Parameters<typeof CardScreen>[0]> = {}) => renderToStaticMarkup(
  <CardScreen token="AbCdEfGhIjKlMnOp" name="Diane R." judgesOnly={false} clip={{ ready: true, failed: null, shared: false }} {...o} />);

describe('item 120: her card is still being drawn', () => {
  it('the words and the wait, as the plan has them', () => {
    expect(CARD_WORDS.stillDrawing).toBe("Your card is still being drawn. It's worth the wait.");
    expect(CARD_WORDS.sharing).toBe('Sharing');
    expect(WAIT_LINE_MS).toBe(6000);
  });

  it('the switch: off unless ITEM_120=on, or a staging test browser with its cookie', () => {
    expect(waitLineOn({})).toBe(false);
    expect(waitLineOn({ ITEM_120: 'off' })).toBe(false);
    expect(waitLineOn({ ITEM_120: 'on' })).toBe(true);
    const cookie = `a=1; ${WAIT_LINE_TEST_COOKIE}=on`;
    expect(waitLineOn({ STAGING_TEST_SIGNIN: 'on', RENDER_SERVICE_NAME: 'first-meet-web-staging' }, cookie)).toBe(true);
    expect(waitLineOn({ STAGING_TEST_SIGNIN: 'on', RENDER_SERVICE_NAME: 'first-meet-web-staging' }, 'a=1')).toBe(false);
    // never in production, cookie or not
    expect(waitLineOn({ STAGING_TEST_SIGNIN: 'on', RENDER_SERVICE_NAME: 'first-meet-web' }, cookie)).toBe(false);
    expect(waitLineOn({ RENDER_SERVICE_NAME: 'first-meet-web-staging' }, cookie)).toBe(false);
  });

  it('not on the first paint: it waits 6 s for the image in her browser', () => {
    for (const start of ['Story', 'Post'] as const) {
      expect(screen({ start, waitLine: true })).not.toContain(CARD_WORDS.stillDrawing);
    }
  });

  it('switch off: "Share" is as it was; on: it keeps its width with "Sharing" held in the same place', () => {
    expect(screen()).toContain('type="button">Share</button>');
    expect(screen()).not.toContain('busy-label');
    const on = screen({ waitLine: true });
    expect(on).toContain('<span class="busy-label"><span>Share</span><span>Sharing</span></span>');
    expect(on).toContain('>Save to my phone</button>');
  });

  it('look: Small in --ink-2, 12 px under the honest line, its width; no motion of its own', () => {
    const src = readFileSync('web/components/card-screen.tsx', 'utf8');
    // the honest line stays first, then this line, then the Clip line's place and the buttons
    const honest = src.indexOf('<p className="caption honest">');
    const wait = src.indexOf('<p className="small card-wait" role="status">');
    expect(honest).toBeGreaterThan(0);
    expect(wait).toBeGreaterThan(honest);
    expect(wait).toBeLessThan(src.indexOf('className="body clip-line"'));
    const css = readFileSync('web/app/card.css', 'utf8');
    expect(css).toMatch(/\.card-page \.card-wait \{ color: var\(--ink-2\); margin: 12px auto 0; max-width: 360px; text-align: center; \}/);
    expect(css).toMatch(/\.card-page \.clip-line, \.card-page \.card-wait \{ max-width: 420px; \}/);
    expect(css).not.toMatch(/card-wait[^}]*(animation|transition)/);
  });
});
