'use client';
// A session's screens (plan 5.16): warm up, each movement with its set boxes and a count-up rest
// timer, "How did that feel?" (or week 1's finder), the judged set offer before the last working set
// of the day's judged lift (5.17), then "Anything hurt?". Each tap saves to /api/training/<id>.
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { BarDiagram } from '@/components/bar-diagram';
import { LiftIcon, type LiftIconName } from '@/components/chrome';
import { HowTo, MOVEMENTS, WarmupDrawing } from '@/components/howto';
import { JudgedSet } from '@/components/judged-set';
import type { Lift } from '@/db/schema';
import { finderNext, type Day, type Feel, type Hurt, type PlannedMove, type Profile, type SetKind } from '@/lib/program';
import { SESSION_WORDS as W, loadWords, warmupText, weightWords } from '@/lib/training-words';

export type Logged = { movement: string; setNo: number; kind: SetKind; weight: number | null; repsDone: number | null; feel: Feel | null };
export type RunnerMove = PlannedMove & { name: string; icon: LiftIconName | null; key: string; howto: string[]; /** movements.json's key, for the three-frame drawing (5.16) */ howtoKey: string; barRetryAt: number | null };

const WARMUPS = ['march', 'chair_squat', 'hip_hinge', 'arm_circles', 'light_sets'];
const HURTS: Hurt[] = ['none', 'knee', 'back', 'shoulder', 'hip_or_wrist', 'other'];
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

type Step = { kind: 'warmup' } | { kind: 'move'; i: number } | { kind: 'hurt' } | { kind: 'sentence' };

export function SessionRunner(props: {
  id: string; profile: Profile; week: number; day: Day; judged: Lift | null; moves: RunnerMove[]; logged: Logged[];
  filmDone: boolean; allWhiteYet: Record<string, boolean>; demo: boolean; voicePack?: string;
  /** `?warm=done`: "Done warming up" tapped before the page's script was there (NerdCider, phase 7, item 4) */
  warmedUp?: boolean;
}) {
  const { id, profile: p, moves } = props;
  const router = useRouter();
  const [logged, setLogged] = useState<Logged[]>(props.logged);
  const firstOpen = moves.findIndex(m => !doneWith(m, props.logged));
  const [step, setStep] = useState<Step>(props.logged.length ? (firstOpen < 0 ? { kind: 'hurt' } : { kind: 'move', i: firstOpen }) : props.warmedUp ? { kind: 'move', i: 0 } : { kind: 'warmup' });
  const [err, setErr] = useState<string | null>(null);
  const [filmLift, setFilmLift] = useState<Lift | null>(props.filmDone ? null : props.judged);
  const [filming, setFilming] = useState(false);
  const [hurt, setHurt] = useState<Hurt | null>(null);
  const [busy, setBusy] = useState(false);
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => { top.current?.focus(); window.scrollTo(0, 0); }, [step, filming]);

  async function post(body: Record<string, unknown>) {
    setErr(null);
    try {
      const r = await fetch(`/api/training/${id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (!r.ok) throw new Error(String(r.status));
      return await r.json() as Record<string, unknown>;
    } catch { setErr(W.saveFailed); return null; }
  }

  async function saveSet(s: Logged, repsTarget: number | null) {
    const before = logged;
    setLogged(l => [...l.filter(x => !(x.movement === s.movement && x.setNo === s.setNo)), s]);
    const ok = await post({ op: 'set', ...s, repsTarget });
    if (!ok) setLogged(before);
    return !!ok;
  }

  if (step.kind === 'warmup') {
    return (
      <div className="sess" ref={top} tabIndex={-1}>
        <h1 className="sheet-title">{W.warmTitle}</h1>
        <ol className="warm-list">
          {WARMUPS.map(k => <li key={k} className="body-l" data-warmup={k}>{MOVEMENTS[k] ? <WarmupDrawing k={k} barbell={p.division === 'barbell'} /> : warmupText(k)}</li>)}
        </ol>
        <div className="primary-zone sess-zone">
          {/* a link, so a tap before the script loads still moves on: the server renders the first lift (item 4) */}
          <a className="btn" href={`/session/${id}?warm=done`} onClick={e => { e.preventDefault(); setStep({ kind: 'move', i: 0 }); }}>{W.warmDone}</a>
        </div>
      </div>
    );
  }

  if (step.kind === 'hurt') {
    return (
      <div className="sess" ref={top} tabIndex={-1}>
        <h1 className="sheet-title" id="hurt-q">{W.hurtTitle}</h1>
        <div className="choice-btns" role="group" aria-labelledby="hurt-q">
          {HURTS.map(h => (
            <button key={h} className="choice-btn" aria-pressed={hurt === h} onClick={() => setHurt(h)}>{W.hurts[h]}</button>
          ))}
        </div>
        {err && <p className="small err" role="alert">{err}</p>}
        <div className="primary-zone sess-zone">
          <button className="btn" disabled={!hurt || busy} onClick={async () => {
            setBusy(true);
            const ok = await post({ op: 'finish', hurt });
            setBusy(false);
            if (!ok) return;
            if (hurt === 'none') router.push(`/session/${id}/done`); else setStep({ kind: 'sentence' });
          }}>{busy ? W.finishing : W.finish}</button>
        </div>
      </div>
    );
  }

  if (step.kind === 'sentence') {
    return (
      <div className="sess" ref={top} tabIndex={-1}>
        <p className="body-l" role="status">{W.hurtSentence}</p>
        <div className="primary-zone sess-zone"><button className="btn" onClick={() => router.push(`/session/${id}/done`)}>{W.continue}</button></div>
      </div>
    );
  }

  const m = moves[step.i];
  const next = () => setStep(step.i + 1 < moves.length ? { kind: 'move', i: step.i + 1 } : { kind: 'hurt' });
  const mainLifts = moves.filter(x => x.lift && !x.finder).map(x => x.lift!) as Lift[];
  const offerHere = filmLift !== null && m.lift === filmLift && !m.finder && m.sets.some(s => s.weight !== null);

  if (filming && m.lift) {
    const lastSet = m.sets.filter(s => s.kind !== 'workup').at(-1)!;
    return (
      <div className="sess" ref={top} tabIndex={-1}>
        <JudgedSet
          sessionId={id} lift={m.lift} movement={m.movement} division={p.division} units={p.units} week={props.week}
          weight={lastSet.weight} reps={lastSet.reps} demo={props.demo} voicePack={props.voicePack}
          onDone={async lights => {
            setFilming(false); setFilmLift(null);
            if (lights) {
              const k = m.sets.length;
              await saveSet({ movement: m.movement, setNo: k, kind: lastSet.kind, weight: lastSet.weight, repsDone: lights.length, feel: null }, lastSet.reps);
            }
          }}
        />
      </div>
    );
  }

  return (
    <MoveScreen
      key={m.movement} ref_={top} m={m} n={step.i + 1} of={moves.length} p={p} logged={logged} err={err} week={props.week}
      saveSet={saveSet}
      saveFeel={feel => post({ op: 'feel', movement: m.movement, feel })}
      offer={offerHere ? {
        lift: filmLift!, nameOf: l => moves.find(x => x.lift === l && !x.finder)?.name ?? l, others: mainLifts.filter(l => l !== filmLift && !moves.slice(0, step.i).some(x => x.lift === l)),
        firstAllWhite: props.week >= 8 && props.week <= 11 && !props.allWhiteYet[filmLift!],
        film: () => setFilming(true),
        notToday: async () => { setFilmLift(null); await post({ op: 'skip_film' }); },
        move: (l: Lift) => setFilmLift(l),
      } : null}
      onNext={next}
    />
  );
}

function doneWith(m: PlannedMove, logged: Logged[]) {
  const mine = logged.filter(l => l.movement === m.movement);
  if (m.finder) return mine.some(l => l.kind === 'too_heavy') || (mine.length > 0 && mine.at(-1)!.feel !== null && mine.at(-1)!.feel !== 'easy') || mine.length >= 5;
  return mine.length >= m.sets.length && mine.some(l => l.feel !== null);
}

type Offer = { lift: Lift; others: Lift[]; nameOf: (l: Lift) => string; firstAllWhite: boolean; film: () => void; notToday: () => void; move: (l: Lift) => void };

function MoveScreen({ m: planned, n, of, p, logged, err, week, saveSet, saveFeel, offer, onNext, ref_ }: {
  m: RunnerMove; n: number; of: number; p: Profile; logged: Logged[]; err: string | null; week: number;
  saveSet: (s: Logged, target: number | null) => Promise<boolean>; saveFeel: (f: Feel) => Promise<unknown>;
  offer: Offer | null; onNext: () => void; ref_: React.RefObject<HTMLDivElement | null>;
}) {
  const [retryBar, setRetryBar] = useState(() => planned.barRetryAt !== null && logged.some(l => l.movement === 'deadlift' && l.kind === 'finder'));
  const m: RunnerMove = retryBar && planned.barRetryAt !== null
    ? { ...planned, movement: 'deadlift', lift: 'deadlift', finder: true, barRetry: false, sets: [{ kind: 'finder', reps: 8, weight: planned.barRetryAt }], name: 'Deadlift', icon: 'deadlift', key: 'deadlift', barRetryAt: null }
    : planned;
  const mine = logged.filter(l => l.movement === m.movement).sort((a, b) => a.setNo - b.setNo);
  // The finder grows a set at a time; otherwise the plan's sets.
  const finderRows = mine.filter(l => l.kind === 'finder');
  const tooHeavy = mine.some(l => l.kind === 'too_heavy');
  const finderNextW = m.finder && m.lift && finderRows.length && finderRows.at(-1)!.feel ? finderNext(p, m.lift, finderRows) : null;
  const sets = m.finder
    ? [...finderRows.map(r => ({ kind: 'finder' as SetKind, reps: 8, weight: r.weight })), ...(finderRows.length === 0 || (finderNextW !== null && !tooHeavy) ? [{ kind: 'finder' as SetKind, reps: 8, weight: finderRows.length ? finderNextW : m.sets[0].weight }] : [])]
    : m.sets;
  const doneCount = mine.filter(l => l.kind !== 'too_heavy').length;
  const current = sets[Math.min(doneCount, sets.length - 1)];
  const weight = current?.weight ?? null;
  const finderDone = m.finder && (tooHeavy || (finderRows.length > 0 && finderRows.at(-1)!.feel !== null && (finderRows.at(-1)!.feel !== 'easy' || finderNextW === null)));
  const allDone = !m.finder && doneCount >= sets.length;
  // Q6: she pulled the bar retry's 8, so her deadlift is on the bar, whatever she answers
  const barNow = retryBar && finderRows[0]?.weight === planned.barRetryAt && (finderRows[0]?.repsDone ?? 0) >= 8 && (finderRows[0]?.feel === 'right' || finderRows[0]?.feel === 'hard');
  const feel = mine.find(l => l.feel)?.feel ?? null;
  const [restFrom, setRestFrom] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [picker, setPicker] = useState<{ setNo: number; max: number; kind: SetKind; weight: number | null; target: number | null; current: number | null } | null>(null);
  // look 5.8, "How many did you do?" (LookieBot, Dec 4): focus goes to the current count on open; Escape, or a
  // pick, closes it and puts focus back on that set's button.
  const setBtns = useRef(new Map<number, HTMLButtonElement>());
  const pickRef = useRef<HTMLDivElement>(null);
  const openSetNo = picker?.setNo ?? null;
  useEffect(() => {
    if (openSetNo === null) return;
    const box = pickRef.current;
    (box?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]') ?? box?.querySelector<HTMLButtonElement>('button'))?.focus();
  }, [openSetNo]);
  const backToSet = (setNo: number) => requestAnimationFrame(() => setBtns.current.get(setNo)?.focus());
  const [offerShown, setOfferShown] = useState(false);
  const [otherList, setOtherList] = useState(false);
  const press = useRef<{ t: ReturnType<typeof setTimeout> | null; long: boolean }>({ t: null, long: false });

  useEffect(() => {
    if (restFrom === null) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [restFrom]);

  const lastWorkIdx = sets.map(s => s.kind).lastIndexOf(sets.some(s => s.kind === 'last') ? 'last' : 'work');
  const offerNow = offer && !offerShown && doneCount === lastWorkIdx;

  async function tap(k: number, s: { kind: SetKind; reps: number | null; weight: number | null }, done: { repsDone: number | null } | undefined) {
    if (press.current.long) { press.current.long = false; return; }
    // Q7 (ruled Dec 3, 11:20 PM): a done set opens "How many did you do?" on a tap, Enter or Space
    if (done) { setPicker({ setNo: k + 1, max: s.reps ?? 20, kind: s.kind, weight: s.weight, target: s.reps, current: done.repsDone ?? s.reps }); return; }
    if (s.kind === 'last' || s.reps === null) { setPicker({ setNo: k + 1, max: 20, kind: s.kind, weight: s.weight, target: null, current: null }); return; }
    if (await saveSet({ movement: m.movement, setNo: k + 1, kind: s.kind, weight: s.weight, repsDone: s.reps, feel: null }, s.reps)) setRestFrom(Date.now());
  }
  function down(k: number, s: { kind: SetKind; reps: number | null; weight: number | null }) {
    press.current.long = false;
    press.current.t = setTimeout(() => {
      press.current.long = true;
      setPicker({ setNo: k + 1, max: s.reps ?? 20, kind: s.kind, weight: s.weight, target: s.reps, current: mine.find(l => l.setNo === k + 1 && l.kind !== 'too_heavy')?.repsDone ?? s.reps });
    }, 550);
  }
  const up = () => { if (press.current.t) clearTimeout(press.current.t); press.current.t = null; };

  if (offerNow && offer) {
    const bench = offer.lift === 'bench' && p.division === 'barbell';
    return (
      <div className="sess" ref={ref_} tabIndex={-1}>
        <p className="eyebrow">{`TODAY’S JUDGED LIFT · ${m.name.toUpperCase()}`}</p>
        <h1 className="sheet-title">{`Film your last ${m.name.toLowerCase()} set?`}</h1>
        <p className="body-l">
          {bench ? 'Your phone calls every rep, like on meet day.' : 'Your phone judges every rep, like on meet day.'} Film today, or save it for a home session. Nothing is uploaded unless you keep it.
          {offer.firstAllWhite ? ' One all-white set before week 12 means this lift is already yours on meet day.' : ''}
        </p>
        {otherList ? (
          <div className="choice-btns">
            {offer.others.map(l => <button key={l} className="choice-btn" onClick={() => { setOtherList(false); offer.move(l); }}>{offer.nameOf(l)}</button>)}
          </div>
        ) : offer.others.length > 0 && (
          <p><button className="link" onClick={() => setOtherList(true)}>Film a different lift</button></p>
        )}
        <div className="primary-zone sess-zone stack-8">
          <button className="btn" onClick={offer.film}>Film my set</button>
          <button className="btn ghost" onClick={() => { setOfferShown(true); offer.notToday(); }}>Not today</button>
        </div>
      </div>
    );
  }

  const unit = p.units;
  const showWeight = weight !== null && !tooHeavy;
  return (
    <div className="sess" ref={ref_} tabIndex={-1}>
      <div className="head">
        <p className="eyebrow">{W.of(n, of)}</p>
        <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {m.icon && <LiftIcon name={m.icon} size={32} />}{tooHeavy ? 'Dumbbell deadlift' : m.name}
        </h1>
        {m.because && <p className="small because">{W.because[m.because]}</p>}
      </div>
      {showWeight && (
        <div className="stack-8">
          <p className="weight-xl" data-test="weight">{weight}<span className="unit">{unit}</span></p>
          {p.division === 'barbell' && m.lift && m.movement !== 'floor_press' && <BarDiagram weight={weight} units={unit} label={loadWords(p, m, weight)} />}
          <p className="small">{loadWords(p, m, weight)}</p>
        </div>
      )}
      {m.tempo && <p className="body-l">{W.tempo}</p>}
      {tooHeavy && <p className="body-l">{W.tooHeavyNote(unit)}</p>}
      {m.howto.length > 0 && (
        <details className="card">
          <summary className="strong howto-head">{W.howTo}</summary>
          {MOVEMENTS[m.howtoKey] ? <HowTo k={m.howtoKey} /> : <ol className="howto-lines">{m.howto.map(l => <li key={l}>{l}</li>)}</ol>}
        </details>
      )}
      {m.barRetryAt !== null && mine.length === 0 && (
        <p><button className="link" onClick={() => setRetryBar(true)}>{W.tryBar(weightWords(m.barRetryAt, unit))}</button></p>
      )}

      {!tooHeavy && (
        <ul className="set-boxes" aria-label="Sets">
          {sets.map((s, k) => {
            const done = mine.find(l => l.setNo === k + 1 && l.kind !== 'too_heavy');
            const reachable = k <= doneCount;
            const label = m.finder ? W.finderSet(k + 1, s.reps ?? 8) : s.kind === 'workup' ? `Warm-up triple: ${weightWords(s.weight, unit)}` : W.setButton(k + 1, s.reps);
            return (
              <li key={k}>
                <button
                  className="set-btn" data-done={done ? 'true' : 'false'} disabled={!reachable || (m.finder && k < finderRows.length)}
                  ref={el => { if (el) setBtns.current.set(k + 1, el); else setBtns.current.delete(k + 1); }}
                  onClick={() => tap(k, s, done)} onPointerDown={() => done && down(k, s)} onPointerUp={up} onPointerLeave={up} onContextMenu={e => e.preventDefault()}
                  aria-label={done ? `Set ${k + 1}: ${done.repsDone ?? s.reps ?? 0} reps, done. Change the reps.` : label}
                >
                  <span className="set-box" aria-hidden="true">{done ? (done.repsDone ?? '✓') : k + 1}</span>
                  <span>{label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {/* "Too heavy to start": the finder's way out, and after the bar retry her way back to dumbbells any session
          before her first deadlift set (NerdCider's Q6, ruled Dec 3, 11:50 PM) */}
      {m.lift === 'deadlift' && m.movement === 'deadlift' && p.division === 'barbell' && week < 12 && mine.length === 0 && (
        <button className="btn ghost" onClick={async () => { await saveSet({ movement: m.movement, setNo: 1, kind: 'too_heavy', weight: m.sets[0].weight, repsDone: 0, feel: null }, null); }}>{W.tooHeavy}</button>
      )}

      {picker && (
        <div className="card stack-8" role="group" aria-labelledby="howmany" ref={pickRef}
          onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); const n = picker.setNo; setPicker(null); backToSet(n); } }}>
          <p className="strong" id="howmany">{W.howMany}</p>
          {picker.kind === 'last' && <p className="small">{W.lastSetHelp}</p>}
          <div className="reps-pick">
            {Array.from({ length: picker.max + 1 }, (_, r) => r).filter(r => picker.kind !== 'last' || r > 0).map(r => (
              <button key={r} aria-pressed={r === picker.current} onClick={async () => {
                const pk = picker; setPicker(null); backToSet(pk.setNo);
                if (await saveSet({ movement: m.movement, setNo: pk.setNo, kind: pk.kind, weight: pk.weight, repsDone: r, feel: null }, pk.target)) setRestFrom(Date.now());
                backToSet(pk.setNo);
              }}>{r}</button>
            ))}
          </div>
        </div>
      )}

      {restFrom !== null && !allDone && !finderDone && <p className="small rest-line" aria-live="off">{W.rest(m.restS, clock(Math.max(0, Math.floor((now - restFrom) / 1000))))}</p>}

      {barNow && <p className="small">{W.barNow(unit)}</p>}
      {m.finder && finderRows.length > 0 && finderRows.at(-1)!.feel === null && !tooHeavy && (
        <Choices q={W.finderQ} words={W.finders} value={null} onPick={async f => {
          const r = finderRows.at(-1)!;
          await saveSet({ ...r, feel: f as Feel }, 8);
        }} />
      )}
      {/* 4.5: "How did that feel?" for the main lifts only (The Playner, Dec 4) */}
      {allDone && m.lift && !m.unfound && (
        <Choices q={W.feelQ} words={W.feels} value={feel} onPick={async f => {
          const r = mine.at(-1)!;
          if (await saveSet({ ...r, feel: f as Feel }, sets[r.setNo - 1]?.reps ?? null)) await saveFeel(f as Feel);
        }} />
      )}
      {err && <p className="small err" role="alert">{err}</p>}

      {(finderDone || tooHeavy || (allDone && (feel || !m.lift || m.unfound))) && (
        <div className="primary-zone sess-zone"><button className="btn" onClick={onNext}>{W.next}</button></div>
      )}
    </div>
  );
}

function Choices<K extends string>({ q, words, value, onPick }: { q: string; words: Record<K, string>; value: K | null; onPick: (k: K) => void }) {
  const qid = `q-${q.length}`;
  return (
    <div className="stack-8">
      <p className="strong" id={qid}>{q}</p>
      <div className="choice-btns" role="group" aria-labelledby={qid}>
        {(Object.keys(words) as K[]).map(k => <button key={k} className="choice-btn" aria-pressed={value === k} onClick={() => onPick(k)}>{words[k]}</button>)}
      </div>
    </div>
  );
}
