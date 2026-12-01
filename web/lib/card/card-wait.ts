// Item 120 (held for Walker's yes, behind ITEM_120=on): her card page's line when a card is slow to draw.
// After 6 s with no Story or Post image, one Small line in `--ink-2`, 12 px under the honest line, and gone when
// the image arrives. "Share" stays; a tap before the file is there shows "Sharing" until it is.
// The line itself is in card-screen.tsx (WAIT_LINE_MS); this is the switch, read on the server.
import { testSigninOn } from '@/lib/test-signin';

/** The cookie a staging test sets to see item 120 in its own browser before the switch is on; never in production. */
export const WAIT_LINE_TEST_COOKIE = 'fm-test-item-120';

export function waitLineOn(env: Record<string, string | undefined> = process.env, cookie?: string | null, host?: string | null) {
  if (env.ITEM_120 === 'on') return true;
  return testSigninOn(env, host) && (cookie ?? '').split(/;\s*/).includes(`${WAIT_LINE_TEST_COOKIE}=on`);
}
