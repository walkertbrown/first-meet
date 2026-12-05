import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Footer, Wordmark } from '@/components/chrome';
import { UNSUBSCRIBE_WORDS as W, unsubscribeLifter } from '@/lib/unsubscribe';

// /unsubscribe (phase 8, RFC 8058): the page a session reminder's link opens. Its button POSTs; opening
// the page changes nothing. A bad or expired link is a 404.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Session reminders', robots: { index: false } };

type Q = { l?: string; t?: string; s?: string; done?: string };

export default async function Page({ searchParams }: { searchParams: Promise<Q> }) {
  const q = await searchParams;
  const done = q.done === '1';
  if (!done && !unsubscribeLifter(q.l ?? null, q.t ?? null, q.s ?? null)) notFound();
  const action = done ? '' : `/api/unsubscribe?${new URLSearchParams({ l: q.l!, t: q.t!, s: q.s! })}`;
  return (
    <div className="wrap page reading">
      <header className="topbar"><Wordmark /></header>
      <main className="stack-16">
        <h1 className="page-title">{W.title}</h1>
        {done ? <p className="body-l" role="status">{W.done}</p> : (
          <form method="post" action={action}>
            <input type="hidden" name="from" value="page" />
            <button className="btn" type="submit">{W.button}</button>
          </form>
        )}
      </main>
      <Footer />
    </div>
  );
}
