'use client';
// "Jump to week <n>" (Me, demo only; look 5.14a): a − / + stepper, then the button, which posts
// the form (so without script it still jumps, to the week shown first).
import { Minus, Plus } from '@phosphor-icons/react';
import { useState } from 'react';
import { ME_WORDS as W } from '@/lib/training-words';

export function JumpStepper({ start }: { start: number }) {
  const [n, setN] = useState(start);
  const [busy, setBusy] = useState(false);
  return (
    <form method="post" action="/api/training/jump" className="stack-8" onSubmit={() => setBusy(true)}>
      <input type="hidden" name="week" value={n} />
      <div className="stepper" role="group" aria-label="Week">
        <button type="button" className="step-btn" aria-label="Earlier week" disabled={n <= 1} onClick={() => setN(n - 1)}><Minus size={20} weight="bold" /></button>
        <output className="step-n" aria-live="polite">{n}</output>
        <button type="button" className="step-btn" aria-label="Later week" disabled={n >= 12} onClick={() => setN(n + 1)}><Plus size={20} weight="bold" /></button>
      </div>
      <button className="btn ghost small jump-btn" type="submit" aria-busy={busy}>{busy ? W.jumping : W.jump(n)}</button>
    </form>
  );
}
