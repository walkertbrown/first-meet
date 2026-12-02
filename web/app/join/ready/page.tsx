import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ReadyForm } from '@/components/join-forms';
import { JoinShell } from '@/components/join-shell';
import { READY_QUESTIONS } from '@/lib/join';
import { ahead, joinPlace } from '@/lib/join-page';
import { READY_WORDS, STEP } from '@/lib/join-words';
import '../../try.css';
import '../../platform.css';
import '../../join.css';

// Join, step 3 (plan 5.10).
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'A few health questions', robots: { index: false } };

export default async function ReadyPage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { row, step } = await joinPlace();
  if (!row || ahead('/join/ready', step)) redirect(step);
  const e = (await searchParams).e;
  const kept = (row.readinessAnswers as { answers?: ('yes' | 'no')[] } | null)?.answers;
  return (
    <JoinShell eyebrow={STEP(3)}>
      <h1 className="page-title">{READY_WORDS.title}</h1>
      <p className="body">{READY_WORDS.body}</p>
      <ReadyForm questions={READY_QUESTIONS} initial={READY_QUESTIONS.map((_, i) => kept?.[i] ?? null)} error={e === 'unanswered' || e === 'doctor' ? e : null} />
    </JoinShell>
  );
}
