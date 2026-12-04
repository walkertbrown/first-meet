// The signed-in frame (plan 5, "The app's frame on a phone"): the page, then a bottom bar of four
// tabs, 64 px, each a Phosphor icon at 24 px with its label in Caption. The current tab's label is
// Atkinson 700 with a 3 px --ink bar above it. Wider than 1024 px, the four sit in a left column.
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Barbell, ChartLineUp, UsersThree, UserCircle } from '@phosphor-icons/react/dist/ssr';
import { Wordmark } from './chrome';
import { DemoStrip } from './demo-strip';
import '../app/training.css';

export type Tab = 'today' | 'progress' | 'flight' | 'me';
const TABS: { key: Tab; href: string; label: string; Icon: typeof Barbell }[] = [
  { key: 'today', href: '/today', label: 'Today', Icon: Barbell },
  { key: 'progress', href: '/progress', label: 'Progress', Icon: ChartLineUp },
  { key: 'flight', href: '/flight', label: 'Flight', Icon: UsersThree },
  { key: 'me', href: '/me', label: 'Me', Icon: UserCircle },
];

export function AppFrame({ tab, children, demo }: { tab: Tab; children: ReactNode; demo?: boolean }) {
  return (
    <>
    {demo && <DemoStrip />}
    <div className="app">
      <nav className="tabs" aria-label="First Meet">
        <div className="tabs-mark"><Wordmark href="/today" /></div>
        <ul>
          {TABS.map(({ key, href, label, Icon }) => (
            <li key={key}>
              <Link href={href} className="tab" aria-current={tab === key ? 'page' : undefined}>
                <Icon size={24} weight={tab === key ? 'bold' : 'regular'} aria-hidden="true" />
                <span className="caption">{label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <main className="app-main">
        {children}
      </main>
    </div>
    </>
  );
}
