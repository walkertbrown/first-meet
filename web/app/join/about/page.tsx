import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { meets } from '@/db/schema';
import { AboutForm } from '@/components/join-forms';
import { JoinShell } from '@/components/join-shell';
import { ABOUT_ERRORS, BAR_WEIGHTS, barWords, birthYears, HOME_WEIGHTS, type AboutField } from '@/lib/join';
import { ahead, joinPlace } from '@/lib/join-page';
import { ABOUT_WORDS, STEP } from '@/lib/join-words';
import '../../try.css';
import '../../platform.css';
import '../../join.css';

// Join, step 2 (plan 5.9).
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'About you', robots: { index: false } };

export default async function AboutPage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { s, row, step } = await joinPlace();
  if (!s || ahead('/join/about', step)) redirect(step);
  const [meet] = await db().select().from(meets).where(eq(meets.id, s.m));
  if (!meet) redirect('/join');
  const meetYear = (meet.opensAt ?? new Date()).getUTCFullYear();
  const e = (await searchParams).e ?? '';
  const errors = Object.fromEntries(e.split(',').filter((k): k is AboutField => k in ABOUT_ERRORS).map(k => [k, ABOUT_ERRORS[k]]));
  return (
    <JoinShell eyebrow={STEP(2)}>
      <h1 className="page-title">{ABOUT_WORDS.title}</h1>
      <p className="body">{ABOUT_WORDS.body}</p>
      <AboutForm
        division={s.d}
        years={birthYears(meetYear)}
        barOptions={BAR_WEIGHTS.map(w => [w, barWords(w)])}
        homeWeights={HOME_WEIGHTS}
        errors={errors}
        defaults={{
          cardName: row?.cardName ?? '', sayIt: row?.sayIt ?? '', birthYear: row?.birthYear ?? null, hometown: row?.hometown ?? '',
          whyLine: row?.whyLine ?? '', email: row?.joinEmail ?? '', units: row?.units === 'kg' ? 'kg' : 'lb',
          barWeight: row?.barWeight ?? 45, homeWeights: row?.homeWeights ?? [],
        }}
      />
    </JoinShell>
  );
}
