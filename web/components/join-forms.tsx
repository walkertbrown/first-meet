'use client';
// The join screens' moving parts (5.8–5.14). Each form is a plain form that posts to /api/join/*, so it
// works before the script loads; the script adds the suggestion, inline errors, the counter and the
// boxes that wake up Next.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Division } from '@/db/schema';
import { BusyLabel } from '@/components/busy-label';
import { suggestDivision, type DivisionAnswers } from '@/lib/division';
import { ABOUT_WORDS, DIVISION_WORDS, NEXT, READY_WORDS, WELCOME_WORDS } from '@/lib/join-words';

function useHydrated() {
  const [h, setH] = useState(false);
  useEffect(() => setH(true), []);
  return h;
}

/** What she tapped or typed before the script loaded is still in the page after hydration, but the first
 * re-render would write React's empty state back over it. On mount, hand the page's state to React instead. */
function useAdopt<T extends HTMLElement>(adopt: (el: T) => void) {
  const ref = useRef<T>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on mount, before the first re-render
  useEffect(() => { if (ref.current) adopt(ref.current); }, []);
  return ref;
}
const checkedIn = (el: HTMLElement) => el.querySelector<HTMLInputElement>('input:checked')?.value;

function Segments({ name, legend, options, value, onChange, required }: {
  name: string; legend: string; options: readonly (readonly [string, string])[]; value?: string; onChange?: (v: string) => void; required?: boolean;
}) {
  const ref = useAdopt<HTMLFieldSetElement>(el => { const v = checkedIn(el); if (onChange && v && v !== value) onChange(v); });
  return (
    <fieldset className="segments" ref={ref}>
      <legend>{legend}</legend>
      {options.map(([v, label]) => (
        <label key={v}>
          <input type="radio" name={name} value={v} required={required} {...(onChange ? { checked: value === v, onChange: () => onChange(v) } : { defaultChecked: value === v })} />
          {label}
        </label>
      ))}
    </fieldset>
  );
}

// ---------- step 1: the division ----------

export function DivisionPicker({ initial }: { initial: Division }) {
  const [a, setA] = useState<DivisionAnswers>({});
  const suggestion = useMemo(() => suggestDivision(a), [a]);
  const [picked, setPicked] = useState<Division>(initial);
  useEffect(() => { if (suggestion) setPicked(suggestion.division); }, [suggestion]);
  const order: Division[] = suggestion?.division === 'home' ? ['home', 'barbell'] : ['barbell', 'home'];
  const divisionRef = useAdopt<HTMLFieldSetElement>(el => { const v = checkedIn(el); if (v === 'home' || v === 'barbell') setPicked(v); });
  return (
    <>
      {DIVISION_WORDS.questions.map(q => (
        <div className="ready-q" key={q.name}>
          <p id={`q-${q.name}`}>{q.text}</p>
          <Segments name={`q_${q.name}`} legend={q.text} options={q.options} value={a[q.name as keyof DivisionAnswers]}
            onChange={v => setA(x => ({ ...x, [q.name]: v }))} />
        </div>
      ))}
      <fieldset className="choices" aria-label="Division" ref={divisionRef}>
        {order.map(d => (
          <label className="choice" key={d}>
            <input type="radio" name="division" value={d} checked={picked === d} onChange={() => setPicked(d)} />
            <span className="choice-text"><span className="choice-label">{DIVISION_WORDS[d]}</span></span>
          </label>
        ))}
      </fieldset>
      <p className="small">{DIVISION_WORDS.switch}</p>
      {suggestion?.needWeights && <p className="small" data-test="need-weights">{DIVISION_WORDS.needWeights}</p>}
    </>
  );
}

// ---------- step 2: about you ----------

export type AboutDefaults = {
  cardName: string; sayIt: string; birthYear: number | null; hometown: string; whyLine: string; email: string;
  units: 'lb' | 'kg'; barWeight: number; homeWeights: { weight: number; kind: 'pair' | 'bell' }[];
};
type Errors = Partial<Record<'card_name' | 'birth_year' | 'email', string>>;

export function AboutForm({ division, years, barOptions, homeWeights, defaults, errors: first }: {
  division: Division; years: number[]; barOptions: [number, string][]; homeWeights: { lb: readonly number[]; kg: readonly number[] };
  defaults: AboutDefaults; errors: Errors;
}) {
  const [errors, setErrors] = useState<Errors>(first);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState(defaults.whyLine);
  const [units, setUnits] = useState(defaults.units);
  const [have, setHave] = useState<Record<string, 'pair' | 'bell'>>(() => Object.fromEntries(defaults.homeWeights.map(w => [String(w.weight), w.kind])));
  const formRef = useAdopt<HTMLFormElement>(f => {
    const w = f.querySelector<HTMLInputElement>('[name="why_line"]');
    if (w) setWhy(w.value);
    const ticked = [...f.querySelectorAll<HTMLInputElement>('input[name="home_weight"]:checked')].map(i => i.value.split(':'));
    if (f.querySelector('input[name="home_weight"]')) setHave(Object.fromEntries(ticked.map(([wt, kind]) => [wt, kind as 'pair' | 'bell'])));
    // 5.9 before the script loads: a field she changed while the page was still the server's loses its error too
    const changed = (n: string) => [...f.querySelectorAll<HTMLInputElement | HTMLSelectElement>(`[name="${n}"]`)].some(el =>
      el instanceof HTMLSelectElement ? [...el.options].some(o => o.selected !== o.defaultSelected)
        : el.type === 'radio' || el.type === 'checkbox' ? el.checked !== el.defaultChecked : el.value !== el.defaultValue);
    const gone = Object.keys(first).filter(changed);
    if (gone.length) setErrors(es => Object.fromEntries(Object.entries(es).filter(([k]) => !gone.includes(k))));
  });
  // focus the first error when a Next brings errors back, never when one clears while she types
  const [tries, setTries] = useState(0);
  useEffect(() => {
    const k = Object.keys(errors)[0];
    if (k) formRef.current?.querySelector<HTMLElement>(`[name="${k}"]`)?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on each Next's answer only
  }, [tries, formRef]);
  // plan 5.9: a field's error clears as soon as that field changes; the others stay until the next Next
  const clear = (e: React.FormEvent<HTMLFormElement>) => {
    const n = (e.target as HTMLInputElement).name as keyof Errors;
    if (errors[n]) setErrors(es => Object.fromEntries(Object.entries(es).filter(([k]) => k !== n)));
  };
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const r = await fetch('/api/join/about', { method: 'POST', body: new FormData(e.currentTarget), headers: { 'x-fm-fetch': '1' } });
      const j = await r.json().catch(() => ({}));
      if (j.errors) { setErrors(j.errors); setTries(t => t + 1); setBusy(false); return; }
      location.assign(j.next ?? '/join/ready');
    } catch { formRef.current?.submit(); }
  };
  const field = (name: keyof Errors, label: string, help: string | null, control: React.ReactElement) => (
    <div className="field">
      <label className="field-label" htmlFor={`f-${name}`}>{label}</label>
      {control}
      {errors[name] ? <p className="field-error" id={`e-${name}`}>{errors[name]}</p> : help && <p className="field-help" id={`h-${name}`}>{help}</p>}
    </div>
  );
  const described = (name: keyof Errors) => ({ id: `f-${name}`, 'aria-invalid': errors[name] ? true : undefined, 'aria-describedby': errors[name] ? `e-${name}` : `h-${name}` });
  const toggle = (w: number, kind: 'pair' | 'bell') => setHave(h => {
    const n = { ...h };
    if (n[w] === kind) delete n[w]; else n[w] = kind;
    return n;
  });
  return (
    <form ref={formRef} className="join-form" method="post" action="/api/join/about" onSubmit={submit} onInput={clear} onChange={clear} noValidate>
      {field('card_name', ABOUT_WORDS.cardName.label, ABOUT_WORDS.cardName.help,
        <input className="input" name="card_name" maxLength={40} defaultValue={defaults.cardName} autoComplete="name" {...described('card_name')} />)}
      <div className="field">
        <label className="field-label" htmlFor="f-say_it">{ABOUT_WORDS.sayIt.label}</label>
        <input className="input" id="f-say_it" name="say_it" maxLength={40} defaultValue={defaults.sayIt} placeholder={ABOUT_WORDS.sayIt.placeholder} autoComplete="off" aria-describedby="h-say_it" />
        <p className="field-help" id="h-say_it">{ABOUT_WORDS.sayIt.help}</p>
      </div>
      {field('birth_year', ABOUT_WORDS.birthYear.label, ABOUT_WORDS.birthYear.help,
        <select className="input" name="birth_year" defaultValue={defaults.birthYear ?? ''} autoComplete="bday-year" {...described('birth_year')}>
          <option value="" disabled />
          {years.map(y => <option key={y} value={y}>{y}</option>)}
        </select>)}
      <div className="field">
        <label className="field-label" htmlFor="f-hometown">{ABOUT_WORDS.hometown.label}</label>
        <input className="input" id="f-hometown" name="hometown" maxLength={40} defaultValue={defaults.hometown} placeholder={ABOUT_WORDS.hometown.placeholder} autoComplete="address-level2" />
      </div>
      <div className="field">
        <label className="field-label" htmlFor="f-why">{ABOUT_WORDS.why.label}</label>
        <input className="input" id="f-why" name="why_line" maxLength={90} value={why} onChange={e => setWhy(e.target.value)} placeholder={ABOUT_WORDS.why.placeholder} autoComplete="off" aria-describedby="h-why" />
        <div className="field-count"><p className="field-help" id="h-why">{ABOUT_WORDS.why.help}</p><span className="num" aria-hidden="true">{why.length}/90</span></div>
      </div>
      {field('email', ABOUT_WORDS.email.label, ABOUT_WORDS.email.help,
        <input className="input" type="email" name="email" maxLength={254} defaultValue={defaults.email} autoComplete="email" inputMode="email" {...described('email')} />)}
      <div className="field">
        <span className="field-label" id="l-units">{ABOUT_WORDS.units}</span>
        <Segments name="units" legend={ABOUT_WORDS.units} options={[['lb', 'lb'], ['kg', 'kg']]} value={units} onChange={v => setUnits(v as 'lb' | 'kg')} />
      </div>
      {division === 'barbell' ? (
        <div className="field">
          <span className="field-label">{ABOUT_WORDS.bar.label}</span>
          <Segments name="bar_weight" legend={ABOUT_WORDS.bar.label} options={barOptions.map(([w, l]) => [String(w), l] as const)} value={String(defaults.barWeight)} />
          <p className="field-help">{ABOUT_WORDS.bar.help}</p>
        </div>
      ) : (
        <fieldset className="weights">
          <legend>{ABOUT_WORDS.weights.label}</legend>
          {homeWeights[units].map(w => (
            <div className="weight-row" key={`${units}-${w}`}>
              <span>{w} {units}</span>
              {(['pair', 'bell'] as const).map(kind => (
                <label className="toggle" key={kind}>
                  <input type="checkbox" name="home_weight" value={`${w}:${kind}`} checked={have[w] === kind} onChange={() => toggle(w, kind)} aria-label={`${w} ${units} ${kind}`} />
                  {kind}
                </label>
              ))}
            </div>
          ))}
          <p className="field-help">{ABOUT_WORDS.weights.help}</p>
        </fieldset>
      )}
      <div className="try-actions">
        <button className="btn" type="submit" aria-busy={busy || undefined}><BusyLabel busy={busy} rest={NEXT} ing="Saving…" /></button>
      </div>
    </form>
  );
}

// ---------- step 3: ready ----------

export function ReadyForm({ questions, initial, error }: { questions: readonly string[]; initial: readonly ('yes' | 'no' | null | undefined)[]; error: 'unanswered' | 'doctor' | null }) {
  // one entry per question, never a hole: the server's undefined arrives as a hole, which every() and map() skip
  const [answers, setAnswers] = useState<('yes' | 'no' | null)[]>(() => Array.from(questions, (_, i) => initial[i] ?? null));
  const [doctor, setDoctor] = useState(false);
  const hydrated = useHydrated();
  const formRef = useAdopt<HTMLFormElement>(f => setDoctor(!!f.querySelector<HTMLInputElement>('input[name="doctor"]')?.checked));
  const anyYes = answers.includes('yes');
  const allAnswered = answers.every(Boolean);
  // before the script, Next always works and the server checks; after it, Next waits for what it needs
  const off = hydrated && (!allAnswered || (anyYes && !doctor));
  return (
    <form className="join-form" method="post" action="/api/join/ready" ref={formRef}>
      {questions.map((q, i) => (
        <div className="ready-q" key={i}>
          <p>{q}</p>
          <Segments name={`q${i + 1}`} legend={q} options={[['yes', 'Yes'], ['no', 'No']]} value={answers[i] ?? undefined}
            onChange={v => setAnswers(a => a.map((x, j) => (j === i ? (v as 'yes' | 'no') : x)))} />
        </div>
      ))}
      {error === 'unanswered' && !allAnswered && <p className="field-error">Answer each question, then Next.</p>}
      {/* without the script, a yes comes back from the server with ?e=doctor, and the card is there for her */}
      {(anyYes || (!hydrated && error === 'doctor')) && (
        <div className="doctor-card" data-test="doctor-card">
          <h2 className="sheet-title">{READY_WORDS.cardTitle}</h2>
          <p className="body">{READY_WORDS.cardBody}</p>
          <label className="check"><input type="checkbox" name="doctor" checked={doctor} onChange={e => setDoctor(e.target.checked)} />{READY_WORDS.doctor}</label>
        </div>
      )}
      <div className="try-actions"><button className="btn" type="submit" disabled={off}>{NEXT}</button></div>
    </form>
  );
}

// ---------- step 4: the waiver's box ----------

export function AgreeNext({ label, name }: { label: string; name: string }) {
  const [on, setOn] = useState(false);
  const hydrated = useHydrated();
  const box = useAdopt<HTMLInputElement>(el => setOn(el.checked));
  return (
    <>
      <label className="check"><input type="checkbox" ref={box} name={name} checked={on} onChange={e => setOn(e.target.checked)} />{label}</label>
      <div className="try-actions"><button className="btn" type="submit" disabled={hydrated && !on}>{NEXT}</button></div>
    </>
  );
}

// ---------- sign-in's email: its error clears as soon as the field changes (plan 5.9) ----------

export function SigninEmail({ label, error }: { label: string; error: string | null }) {
  const [shown, setShown] = useState(error);
  return (
    <div className="field">
      <label className="field-label" htmlFor="f-email">{label}</label>
      <input className="input" id="f-email" type="email" name="email" maxLength={254} autoComplete="email" inputMode="email" required
        aria-invalid={shown ? true : undefined} aria-describedby={shown ? 'e-email' : undefined} autoFocus={!!error}
        onInput={() => setShown(null)} />
      {shown && <p className="field-error" id="e-email">{shown}</p>}
    </div>
  );
}

// ---------- step 5 and sign-in: a submit that says it's working ----------

export function BusySubmit({ rest, ing, ghost }: { rest: string; ing: string; ghost?: boolean }) {
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const f = ref.current?.form;
    if (!f) return;
    const on = () => setBusy(true);
    const off = () => setBusy(false);
    f.addEventListener('submit', on);
    window.addEventListener('pageshow', off); // back from Stripe: the button wakes up again
    return () => { f.removeEventListener('submit', on); window.removeEventListener('pageshow', off); };
  }, []);
  return (
    <button ref={ref} className={ghost ? 'btn ghost' : 'btn'} type="submit" aria-busy={busy || undefined}>
      <BusyLabel busy={busy} rest={rest} ing={ing} />
    </button>
  );
}

// ---------- Welcome: the corner link ----------

export function CopyCornerLink({ token }: { token: string }) {
  const [copied, setCopied] = useState(false);
  const [shown, setShown] = useState<string | null>(null);
  const copy = async () => {
    const url = `${location.origin}/corner/${token}`;
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setShown(url); }
  };
  return (
    <>
      <button className="btn ghost" type="button" onClick={() => void copy()} aria-live="polite">{copied ? WELCOME_WORDS.copied : WELCOME_WORDS.copy}</button>
      {shown && <p className="small">{shown}</p>}
    </>
  );
}
