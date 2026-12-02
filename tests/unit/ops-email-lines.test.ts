// 5.39 and The Playner (Dec 1): /ops's email lines sit under ERRORS, in the plan's words, never as an
// alert at the top: "Email limit reached today · <n> not sent" and "Emails that failed · <n>".
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const page = readFileSync('web/app/ops/page.tsx', 'utf8');
const email = readFileSync('web/lib/email.ts', 'utf8');

describe('/ops email lines', () => {
  it('the limit line has 5.39\'s words', () => {
    expect(email).toContain('return `Email limit reached today · ${waiting.toLocaleString(\'en-US\')} not sent`;');
  });
  it('both lines are inside the ERRORS section, and neither is an alert', () => {
    const errors = page.slice(page.indexOf('id="ops-ERRORS"'));
    const before = page.slice(0, page.indexOf('id="ops-ERRORS"'));
    expect(errors).toContain('{mailLine && <p className="ops-row"><span>{mailLine}</span></p>}');
    expect(errors).toContain('Emails that failed · <span className="num">{mailFailed}</span>');
    expect(before).not.toContain('{mailLine &&');
  });
});
