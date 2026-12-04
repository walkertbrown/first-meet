import type { Metadata } from 'next';
import { Footer, Wordmark } from '@/components/chrome';
import { Section, Together } from '@/components/reading';
import { PRIVACY_PAGE } from '@/lib/reading-words';

// /privacy (plan 5.38, look 5.14e): public. Everything First Meet keeps, and why.
export const metadata: Metadata = { title: 'Privacy' };

export default function Page() {
  return (
    <div className="wrap page reading">
      <header className="topbar"><Wordmark /></header>
      <main>
        <h1 className="page-title">{PRIVACY_PAGE.title}</h1>
        <p className="body-l read-lead">{PRIVACY_PAGE.lead}</p>
        <div className="read-secs">
          <Section head={PRIVACY_PAGE.keepHead}>
            <ul className="read-list">
              {PRIVACY_PAGE.keep.map(k => <li key={k} className="body">{k}</li>)}
            </ul>
          </Section>
          {PRIVACY_PAGE.sections.map(([head, body]) => (
            <Section key={head} head={head}><p className="body"><Together text={body} /></p></Section>
          ))}
        </div>
        <p className="small read-questions">{PRIVACY_PAGE.questions}</p>
      </main>
      <Footer />
    </div>
  );
}
