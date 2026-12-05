'use client';
// /flight's rows (plan 5.21, look 5.8): initials square, first name, age group, then this week's
// three session dots, or on meet weekend her nine. Today's finishers have "Cheer", which opens the
// cheer sheet (look 5.10); she's signed in, so her own name goes with it and there's no name step.
import { useState } from 'react';
import { CheerSheet } from '@/components/corner';
import { NineRow } from '@/components/platform';
import { CHEERS, type CheerKind } from '@/lib/cheer-words';
import type { FlightMate } from '@/lib/flight';

export function FlightList({ mates, cardName, division }: { mates: FlightMate[]; cardName: string; division: 'barbell' | 'home' }) {
  const [sent, setSent] = useState<Record<string, CheerKind>>(() =>
    Object.fromEntries(mates.filter(m => m.cheerSession && m.cheered).map(m => [m.cheerSession as string, m.cheered as CheerKind])));
  const [sheet, setSheet] = useState<FlightMate | null>(null);

  const send = async (m: FlightMate, kind: CheerKind) => {
    const sid = m.cheerSession as string;
    setSent(s => ({ ...s, [sid]: kind }));
    const r = await fetch('/api/training/cheer', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ session_id: sid, kind }) }).catch(() => null);
    if (!r || (!r.ok && r.status !== 409)) setSent(s => { const n = { ...s }; delete n[sid]; return n; });
  };

  return (
    <>
      <ul className="flight-mates" data-test="flight-mates">
        {mates.map(m => {
          const doneN = m.done.filter(Boolean).length;
          const cheered = m.cheerSession ? sent[m.cheerSession] : undefined;
          return (
            <li key={m.id} className="mate-row">
              <span className="initials" aria-hidden="true">{m.initials}</span>
              <span className="mate-who">
                <span className="strong">{m.name}{m.you ? ' (you)' : ''}</span>
                {m.ageGroup && <span className="small">{m.ageGroup}</span>}
              </span>
              {m.nine
                ? <NineRow row={m.nine} division={division} label={`${m.name}’s nine attempts`} />
                : (
                  <span className="dots" role="img" aria-label={`${doneN} of 3 sessions done this week`}>
                    {m.done.map((d, i) => <span key={i} className={d ? 'dot on' : 'dot'} />)}
                  </span>
                )}
              {m.cheerSession && !m.nine && (cheered
                ? <span className="cheer-btn sent" aria-label={`Cheered: ${CHEERS[cheered]}`}>{CHEERS[cheered]}</span>
                : <button type="button" className="cheer-btn" onClick={() => setSheet(m)}>Cheer</button>)}
            </li>
          );
        })}
      </ul>
      {sheet && (
        <CheerSheet
          lifter={sheet.name} row={{ name: 'session' }} name={cardName}
          onClose={() => setSheet(null)}
          onSend={kind => { void send(sheet, kind); }}
        />
      )}
    </>
  );
}
