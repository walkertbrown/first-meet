// Phase 9's load test, staging only (web/lib/load-test.ts): the failure part's switch and the cards part's
// totals answer 404 off staging, and the dispatcher only honours the switch on staging's service.
import { describe, expect, it } from 'vitest';
import { POST } from '@/app/api/signin/test/route';
import { pauseHonoured, pauseMinutes, PAUSE_DEFAULT_MIN, PAUSE_MAX_MIN } from '@/lib/load-test';

const post = (host: string, who: string) => POST(new Request(`https://${host}/api/signin/test`, {
  method: 'POST', headers: { host, 'content-type': 'application/x-www-form-urlencoded' }, body: `who=${who}&minutes=5`,
}));

describe("the load test's staging switches", () => {
  it('are a 404 on production and anywhere the test sign-in is off', async () => {
    for (const who of ['pause-starts', 'resume-starts', 'load-total']) {
      expect((await post('first-meet-web.onrender.com', who)).status).toBe(404);
      expect((await post('example.com', who)).status).toBe(404);
    }
  });

  it("the dispatcher honours the switch only with the test sign-in on, and never on production's service", () => {
    expect(pauseHonoured({ STAGING_TEST_SIGNIN: 'on', RENDER_SERVICE_NAME: 'first-meet-web-staging' })).toBe(true);
    expect(pauseHonoured({ STAGING_TEST_SIGNIN: 'on', RENDER_SERVICE_NAME: 'first-meet-web' })).toBe(false);
    expect(pauseHonoured({ RENDER_SERVICE_NAME: 'first-meet-web-staging' })).toBe(false);
    expect(pauseHonoured({ STAGING_TEST_SIGNIN: 'off' })).toBe(false);
  });

  it('holds for 1 to 10 minutes, 5 if not said', () => {
    expect(pauseMinutes('5')).toBe(5);
    expect(pauseMinutes(null)).toBe(PAUSE_DEFAULT_MIN);
    expect(pauseMinutes('soon')).toBe(PAUSE_DEFAULT_MIN);
    expect(pauseMinutes('0')).toBe(1);
    expect(pauseMinutes('90')).toBe(PAUSE_MAX_MIN);
    expect(pauseMinutes(2.6)).toBe(3);
  });
});
