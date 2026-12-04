// Staging's "Emails it would have sent" (plan 3.1): on staging only, only while nothing can be sent,
// and each link in a body its own tap target.
import { describe, expect, it } from 'vitest';
import { bodyParts, wouldHaveSentOn } from '../../web/lib/would-have-sent';

describe('Emails it would have sent', () => {
  it('shows on staging only, and only with no RESEND_API_KEY', () => {
    expect(wouldHaveSentOn({ STAGING_TEST_SIGNIN: 'on', RENDER_SERVICE_NAME: 'first-meet-web-staging' })).toBe(true);
    expect(wouldHaveSentOn({ STAGING_TEST_SIGNIN: 'on', RENDER_SERVICE_NAME: 'first-meet-web' })).toBe(false);
    expect(wouldHaveSentOn({ RENDER_SERVICE_NAME: 'first-meet-web-staging' })).toBe(false);
    expect(wouldHaveSentOn({ STAGING_TEST_SIGNIN: 'on', RENDER_SERVICE_NAME: 'first-meet-web-staging', RESEND_API_KEY: 're_x' })).toBe(false);
    expect(wouldHaveSentOn({ STAGING_TEST_SIGNIN: 'on' }, 'first-meet-web.onrender.com')).toBe(false);
    expect(wouldHaveSentOn({ STAGING_TEST_SIGNIN: 'on' }, 'localhost:3417')).toBe(true);
  });

  it('splits a body into lines, each link apart from the words around it', () => {
    const parts = bodyParts('Tap to sign in:\nhttps://x.test/signin/link?t=abc_DEF-1 (15 minutes)\nThanks');
    expect(parts).toEqual([
      [{ text: 'Tap to sign in:' }],
      [{ href: 'https://x.test/signin/link?t=abc_DEF-1' }, { text: ' (15 minutes)' }],
      [{ text: 'Thanks' }],
    ]);
    expect(bodyParts('Go to http://a.test, then https://b.test.')[0]).toEqual([
      { text: 'Go to ' }, { href: 'http://a.test' }, { text: ', then ' }, { href: 'https://b.test' }, { text: '.' },
    ]);
  });
});
