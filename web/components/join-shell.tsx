import Link from 'next/link';
import { X } from '@phosphor-icons/react/dist/ssr';

/** The join screens' frame (look 5.14a): the close mark, then one 560 px column. */
export function JoinShell({ eyebrow, children, close = '/' }: { eyebrow?: string; children: React.ReactNode; close?: string }) {
  return (
    <div className="try-page">
      <div className="try-top"><Link className="try-close" href={close} aria-label="Back to First Meet"><X weight="bold" /></Link></div>
      <main className="try-col">
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        {children}
      </main>
    </div>
  );
}
