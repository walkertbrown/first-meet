// Staging's test route (plan 3.1): who=good-squat (item 119's staging run, without the judge) answers 404 off staging.
import { describe, expect, it } from 'vitest';
import { POST } from '@/app/api/signin/test/route';

const post = (host: string) => POST(new Request(`https://${host}/api/signin/test`, {
  method: 'POST', headers: { host, 'content-type': 'application/x-www-form-urlencoded' }, body: 'who=good-squat',
}));

describe("staging’s good squat", () => {
  it('is a 404 on production and anywhere the test sign-in is off', async () => {
    expect((await post('first-meet-web.onrender.com')).status).toBe(404);
    expect((await post('example.com')).status).toBe(404);
  });
});
