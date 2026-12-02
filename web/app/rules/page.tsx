import type { Metadata } from 'next';
import Link from 'next/link';
import { Footer, Wordmark } from '@/components/chrome';
import { Section, Together } from '@/components/reading';
import { RULES_WORDS } from '@/lib/join-words';
import { redLightReasons, RULES_PAGE } from '@/lib/reading-words';
import '../join.css';

// /rules (plan 5.37, look 5.14e): public, a rule book handed over at the scorer's table. 5.11's sections and
// waiver come from join-words, so they match /join/rules word for word. Not reviewed by a coach or a lawyer.
export const metadata: Metadata = { title: 'The rules' };

const Body = ({ text }: { text: string }) => <p className="body"><Together text={text} /></p>;

export default function Page() {
  return (
    <div className="wrap page reading">
      <header className="topbar"><Wordmark /></header>
      <main>
        <h1 className="page-title">{RULES_PAGE.title}</h1>
        <div className="read-secs">
          {RULES_WORDS.sections.map(([head, body]) => (
            <Section key={head} head={head}>
              <Body text={body} />
              {head === 'THE LIGHTS' && <Body text={RULES_WORDS.homePress} />}
            </Section>
          ))}
          <Section head={RULES_PAGE.placing[0]}><Body text={RULES_PAGE.placing[1]} /></Section>
          <Section head={RULES_PAGE.redLights}>
            <ul className="read-reasons">
              {redLightReasons().map(r => (
                <li key={r.eyebrow}>
                  <h3 className="eyebrow">{r.eyebrow}</h3>
                  {r.sentences.map(s => <p key={s} className="body">{s}</p>)}
                </li>
              ))}
            </ul>
          </Section>
          <Section head={RULES_PAGE.closeCalls[0]}><Body text={RULES_PAGE.closeCalls[1]} /></Section>
          <div className="waiver">
            <p className="strong">{RULES_WORDS.waiverHead}</p>
            <blockquote className="body">{RULES_WORDS.waiver}</blockquote>
          </div>
          <Section head={RULES_PAGE.program[0]}><Body text={RULES_PAGE.program[1]} /></Section>
        </div>
        <Link className="btn read-join" href="/join">{RULES_PAGE.join}</Link>
      </main>
      <Footer />
    </div>
  );
}
