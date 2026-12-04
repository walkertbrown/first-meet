import { Fragment } from 'react';
import { KEEP_TOGETHER } from '@/lib/reading-words';

/** A Body sentence with 5.14e's phrases kept on one line ("90 days", "7 days", "12-week", "weight × good reps"). */
export function Together({ text }: { text: string }) {
  return (
    <>
      {text.split(KEEP_TOGETHER).map((part, i) => (i % 2 ? <span key={i} className="nb">{part}</span> : <Fragment key={i}>{part}</Fragment>))}
    </>
  );
}

/** One reading section (5.14e): its Eyebrow as an h2, then Body 8 px under it. */
export function Section({ head, children }: { head: string; children: React.ReactNode }) {
  return (
    <section className="read-sec">
      <h2 className="eyebrow">{head}</h2>
      {children}
    </section>
  );
}
