import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AgreeNext } from '@/components/join-forms';
import { JoinShell } from '@/components/join-shell';
import { ahead, joinPlace } from '@/lib/join-page';
import { RULES_WORDS, STEP } from '@/lib/join-words';
import '../../try.css';
import '../../platform.css';
import '../../join.css';

// Join, step 4 (plan 5.11). Not reviewed by a coach or a lawyer (#safety-review).
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'How First Meet works', robots: { index: false } };

export default async function RulesPage() {
  const { s, row, step } = await joinPlace();
  if (!row || ahead('/join/rules', step)) redirect(step);
  return (
    <JoinShell eyebrow={STEP(4)}>
      <h1 className="page-title">{RULES_WORDS.title}</h1>
      <ul className="rules">
        {RULES_WORDS.sections.map(([head, body]) => (
          <li key={head}>
            <h2 className="eyebrow">{head}</h2>
            <p className="body">{body}</p>
            {head === 'THE LIGHTS' && s?.d === 'home' && <p className="body" data-test="home-press">{RULES_WORDS.homePress}</p>}
          </li>
        ))}
      </ul>
      <form className="join-form" method="post" action="/api/join/rules">
        <div className="waiver">
          <p className="strong">{RULES_WORDS.waiverHead}</p>
          <blockquote className="body">{RULES_WORDS.waiver}</blockquote>
        </div>
        <AgreeNext name="agree" label={RULES_WORDS.agree} />
      </form>
    </JoinShell>
  );
}
