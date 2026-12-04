'use client';
// Me / Settings (plan 5.22): her card's words (each opens its field; "Save" shows "Saved"), her
// lifting, sound and motion, emails, who sees her meet videos, her corner link, "Delete my videos",
// "Cancel and delete my account" and "Sign out". Everything but the card saves on the tap.
import { useState } from 'react';
import { BusyLabel } from '@/components/busy-label';
import { applyPrefs, type MotionPref, type ThemePref } from '@/lib/prefs';
import { ME_SETTINGS_WORDS as W, WEEK_ORDER, dayName } from '@/lib/settings-words';

export type MeSettingsProps = {
  card: { card_name: string; say_it: string; hometown: string; why_line: string };
  division: 'barbell' | 'home'; canSwitch: boolean;
  units: 'lb' | 'kg'; unitsLocked: boolean;
  barWeight: number | null; barOptions: [number, string][];
  homeWeights: string[]; homeList: { lb: readonly number[]; kg: readonly number[] };
  sessionDays: number[];
  sound: boolean; motion: MotionPref; theme: ThemePref;
  reminders: boolean;
  clipVisibility: 'judges' | 'flight' | 'link';
  cornerToken: string | null;
};

type Patch = Record<string, unknown>;
type Reply = { ok: boolean; status: number; error?: unknown; field?: unknown; token?: unknown; home_weights?: unknown; bar_weight?: unknown };
async function post(url: string, body: unknown): Promise<Reply> {
  const r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  const j = r ? await r.json().catch(() => ({})) as Record<string, unknown> : {};
  return { ok: !!r?.ok, status: r?.status ?? 0, ...j };
}

function Segs({ name, legend, options, value, onChange, disabled }: {
  name: string; legend: string; options: readonly (readonly [string, string])[]; value: string; onChange: (v: string) => void; disabled?: boolean;
}) {
  return (
    <fieldset className="segments" disabled={disabled}>
      <legend>{legend}</legend>
      {options.map(([v, label]) => (
        <label key={v}>
          <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} />
          {label}
        </label>
      ))}
    </fieldset>
  );
}

function Switch({ label, checked, onChange, describedBy }: { label: string; checked: boolean; onChange: (v: boolean) => void; describedBy?: string }) {
  return (
    <label className="switch me-switch">
      {label}
      <input type="checkbox" role="switch" checked={checked} onChange={e => onChange(e.target.checked)} aria-describedby={describedBy} />
      <span aria-hidden="true" />
    </label>
  );
}

const CARD_FIELDS = [
  ['card_name', W.cardName, 40],
  ['say_it', W.sayIt, 40],
  ['hometown', W.hometown, 40],
  ['why_line', W.whyLine, 90],
] as const;

export function MeSettings(p: MeSettingsProps) {
  // ---- your card ----
  const [card, setCard] = useState(p.card);
  const [saved, setSaved] = useState(p.card);
  const [open, setOpen] = useState<string | null>(null);
  const [cardState, setCardState] = useState<'idle' | 'busy' | 'saved'>('idle');
  const [cardError, setCardError] = useState<{ field?: string; text: string } | null>(null);
  const dirty = CARD_FIELDS.some(([k]) => card[k] !== saved[k]);
  const saveCard = async () => {
    setCardState('busy'); setCardError(null);
    const r = await post('/api/me/settings', card);
    if (r.ok) { setSaved(card); setCardState('saved'); setOpen(null); }
    else { setCardState('idle'); setCardError({ field: r.field as string | undefined, text: (r.status === 400 && typeof r.error === 'string') ? r.error : W.failed }); }
  };

  // ---- the rest: saved on the tap ----
  const [s, setS] = useState({
    division: p.division, units: p.units, barWeight: p.barWeight, homeWeights: p.homeWeights, sessionDays: p.sessionDays,
    sound: p.sound, motion: p.motion, theme: p.theme, reminders: p.reminders, clipVisibility: p.clipVisibility,
  });
  const [note, setNote] = useState<Record<string, string>>({});
  const save = async (section: string, patch: Patch, next: Partial<typeof s>) => {
    const before = s;
    const after = { ...s, ...next };
    setS(after);
    setNote(n => ({ ...n, [section]: '' }));
    if ('motion' in next || 'theme' in next || 'sound' in next) applyPrefs({ motion: after.motion, theme: after.theme, sound: after.sound });
    const r = await post('/api/me/settings', patch);
    if (r.ok) {
      const fromServer: Partial<typeof s> = {};
      if (Array.isArray(r.home_weights)) fromServer.homeWeights = (r.home_weights as { weight: number; kind: string }[]).map(w => `${w.weight}:${w.kind}`);
      if (typeof r.bar_weight === 'number' || r.bar_weight === null) fromServer.barWeight = r.bar_weight as number | null;
      setS(x => ({ ...x, ...fromServer }));
      setNote(n => ({ ...n, [section]: W.saved }));
    } else {
      setS(before);
      if ('motion' in next || 'theme' in next || 'sound' in next) applyPrefs({ motion: before.motion, theme: before.theme, sound: before.sound });
      setNote(n => ({ ...n, [section]: r.status === 409 && typeof r.error === 'string' ? r.error : W.failed }));
    }
  };

  // session days: three toggles; saved once three are on
  const [days, setDays] = useState<number[]>(p.sessionDays);
  const toggleDay = (d: number) => {
    const n = days.includes(d) ? days.filter(x => x !== d) : [...days, d];
    setDays(n);
    if (n.length === 3) void save('lifting', { session_days: n }, { sessionDays: n });
    else setNote(x => ({ ...x, lifting: n.length > 3 ? 'Pick three days.' : '' }));
  };

  const weightOn = (w: number) => s.homeWeights.find(x => x.startsWith(`${w}:`))?.split(':')[1];
  const toggleWeight = (w: number, kind: 'pair' | 'bell') => {
    const rest = s.homeWeights.filter(x => !x.startsWith(`${w}:`));
    const n = weightOn(w) === kind ? rest : [...rest, `${w}:${kind}`];
    void save('lifting', { home_weights: n }, { homeWeights: n });
  };

  // ---- corner link ----
  const [token, setToken] = useState(p.cornerToken);
  const [copied, setCopied] = useState(false);
  const [shown, setShown] = useState<string | null>(null);
  const [cornerNote, setCornerNote] = useState('');
  const copy = async () => {
    if (!token) return;
    const url = `${location.origin}/corner/${token}`;
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setShown(url); }
  };
  const newLink = async () => {
    const r = await post('/api/me/corner-link', {});
    if (r.ok && typeof r.token === 'string') { setToken(r.token); setShown(null); setCornerNote(W.newCornerDone); }
    else setCornerNote(W.failed);
  };

  // ---- sheets ----
  const [sheet, setSheet] = useState<'videos' | 'account' | null>(null);
  const [busy, setBusy] = useState(false);
  const [sheetError, setSheetError] = useState('');
  const [videosDone, setVideosDone] = useState(false);
  const [typed, setTyped] = useState('');
  const close = () => { setSheet(null); setSheetError(''); setTyped(''); };
  const deleteVideos = async () => {
    setBusy(true); setSheetError('');
    const r = await post('/api/me/delete-videos', {});
    setBusy(false);
    if (r.ok) { setVideosDone(true); close(); } else setSheetError(typeof r.error === 'string' ? r.error : W.failed);
  };
  const deleteAccount = async () => {
    setBusy(true); setSheetError('');
    const r = await post('/api/me/delete-account', { confirm: typed.trim() });
    if (r.ok) { location.assign('/'); return; }
    setBusy(false);
    setSheetError(typeof r.error === 'string' && r.status !== 400 ? r.error : W.failed);
  };

  return (
    <>
      {/* Your card */}
      <section className="card stack-16" aria-labelledby="me-card-h">
        <h2 className="eyebrow" id="me-card-h">{W.cardEyebrow}</h2>
        <ul className="me-fields">
          {CARD_FIELDS.map(([k, label, max]) => (
            <li key={k}>
              {open === k ? (
                <div className="field">
                  <label className="field-label" htmlFor={`me-${k}`}>{label}</label>
                  <input className="input" id={`me-${k}`} maxLength={max} value={card[k]} autoFocus
                    aria-invalid={cardError?.field === k || undefined} aria-describedby={cardError?.field === k ? `me-e-${k}` : undefined}
                    onChange={e => { setCard(c => ({ ...c, [k]: e.target.value })); setCardState('idle'); }} />
                  {cardError?.field === k && <p className="field-error" id={`me-e-${k}`}>{cardError.text}</p>}
                </div>
              ) : (
                <button type="button" className="me-field" onClick={() => setOpen(k)} aria-expanded="false">
                  <span className="small">{label}</span>
                  <span className="body">{card[k] || '—'}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
        {cardError && !cardError.field && <p className="field-error" role="alert">{cardError.text}</p>}
        <div className="try-actions">
          <button className="btn" type="button" disabled={!dirty && cardState !== 'saved'} aria-busy={cardState === 'busy' || undefined}
            onClick={() => { if (dirty) void saveCard(); }} aria-live="polite">
            {cardState === 'saved' && !dirty ? W.saved : <BusyLabel busy={cardState === 'busy'} rest={W.save} ing="Saving…" />}
          </button>
        </div>
      </section>

      {/* Your lifting */}
      <section className="card stack-16" aria-labelledby="me-lift-h">
        <h2 className="eyebrow" id="me-lift-h">{W.liftingEyebrow}</h2>
        <div className="field">
          <span className="field-label">{W.division}</span>
          <Segs name="division" legend={W.division} disabled={!p.canSwitch} value={s.division}
            options={[['barbell', W.barbell], ['home', W.home]]}
            onChange={v => void save('lifting', { division: v }, { division: v as 'barbell' | 'home' })} />
          <p className="small">{W.switchUntil}</p>
        </div>
        <div className="field">
          <span className="field-label">{W.units}</span>
          <Segs name="units" legend={W.units} disabled={p.unitsLocked} value={s.units} options={[['lb', 'lb'], ['kg', 'kg']]}
            onChange={v => void save('lifting', { units: v }, { units: v as 'lb' | 'kg' })} />
          {p.unitsLocked && <p className="small">{W.unitsLocked}</p>}
        </div>
        {s.division === 'barbell' ? (
          <div className="field">
            <span className="field-label">{W.bar}</span>
            <Segs name="bar_weight" legend={W.bar} value={String(s.barWeight ?? '')}
              options={p.barOptions.filter(([w]) => (s.units === 'kg') === (w < 35)).map(([w, l]) => [String(w), l] as const)}
              onChange={v => void save('lifting', { bar_weight: Number(v) }, { barWeight: Number(v) })} />
          </div>
        ) : (
          <fieldset className="weights">
            <legend>{W.yourWeights}</legend>
            {p.homeList[s.units].map(w => (
              <div className="weight-row" key={`${s.units}-${w}`}>
                <span>{w} {s.units}</span>
                {(['pair', 'bell'] as const).map(kind => (
                  <label className="toggle" key={kind}>
                    <input type="checkbox" checked={weightOn(w) === kind} onChange={() => toggleWeight(w, kind)} aria-label={`${w} ${s.units} ${kind}`} />
                    {kind}
                  </label>
                ))}
              </div>
            ))}
          </fieldset>
        )}
        <fieldset className="me-days">
          <legend className="field-label">{W.days}</legend>
          <div className="me-day-row">
            {WEEK_ORDER.map(d => (
              <label className="toggle" key={d}>
                <input type="checkbox" checked={days.includes(d)} onChange={() => toggleDay(d)} />
                {dayName(d)}
              </label>
            ))}
          </div>
        </fieldset>
        <p className="small me-note" aria-live="polite" data-test="lifting-note">{note.lifting}</p>
      </section>

      {/* Sound and motion */}
      <section className="card stack-16" aria-labelledby="me-sound-h">
        <h2 className="eyebrow" id="me-sound-h">{W.soundEyebrow}</h2>
        <Switch label={W.spoken} checked={s.sound} onChange={v => void save('sound', { sound: v }, { sound: v })} />
        <div className="field">
          <span className="field-label">{W.motion}</span>
          <Segs name="motion" legend={W.motion} value={s.motion}
            options={(['system', 'off', 'on'] as const).map(k => [k, W.motionChoices[k]] as const)}
            onChange={v => void save('sound', { motion: v }, { motion: v as MotionPref })} />
        </div>
        <div className="field">
          <span className="field-label">{W.theme}</span>
          <Segs name="theme" legend={W.theme} value={s.theme}
            options={(['system', 'day', 'lights_down'] as const).map(k => [k, W.themeChoices[k]] as const)}
            onChange={v => void save('sound', { theme: v }, { theme: v as ThemePref })} />
        </div>
        <p className="small me-note" aria-live="polite">{note.sound}</p>
      </section>

      {/* Emails */}
      <section className="card stack-16" aria-labelledby="me-mail-h">
        <h2 className="eyebrow" id="me-mail-h">{W.emailsEyebrow}</h2>
        <Switch label={W.reminders} checked={s.reminders} describedBy="me-rem-small" onChange={v => void save('mail', { reminders: v }, { reminders: v })} />
        <p className="small" id="me-rem-small">{W.remindersSmall}</p>
        <p className="small me-note" aria-live="polite">{note.mail}</p>
      </section>

      {/* Who can see my meet videos */}
      <section className="card stack-16" aria-labelledby="me-vis-h">
        <h2 className="eyebrow" id="me-vis-h">{W.videosEyebrow}</h2>
        <fieldset className="choices" aria-labelledby="me-vis-h">
          {(['judges', 'flight', 'link'] as const).map(k => (
            <label className="choice" key={k}>
              <input type="radio" name="clip_visibility" value={k} checked={s.clipVisibility === k}
                onChange={() => void save('vis', { clip_visibility: k }, { clipVisibility: k })} />
              <span className="choice-text">
                <span className="choice-label">{W.visibility[k][0]}</span>
                <span className="choice-line">{W.visibility[k][1]}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <p className="small me-note" aria-live="polite">{note.vis}</p>
      </section>

      {/* Your corner link */}
      <section className="card stack-16" aria-labelledby="me-corner-h">
        <h2 className="eyebrow" id="me-corner-h">{W.cornerEyebrow}</h2>
        {token && (
          <div className="try-actions">
            <button className="btn ghost" type="button" onClick={() => void copy()} aria-live="polite">{copied ? W.copied : W.copyCorner}</button>
          </div>
        )}
        {shown && <p className="small mw-link">{shown}</p>}
        <p className="small">{W.cornerSmall}</p>
        <button className="link" type="button" onClick={() => void newLink()}>{W.newCorner}</button>
        <p className="small me-note" aria-live="polite">{cornerNote}</p>
      </section>

      {/* Delete my videos, delete my account, sign out */}
      <section className="stack-16 me-end">
        <div className="try-actions">
          <button className="btn ghost" type="button" onClick={() => setSheet('videos')}>{W.deleteVideos}</button>
        </div>
        <p className="body me-note" aria-live="polite" data-test="videos-deleted">{videosDone ? W.videosDeleted : ''}</p>
        <button className="link" type="button" onClick={() => setSheet('account')}>{W.deleteAccount}</button>
        <form method="post" action="/api/signout">
          <button className="link" type="submit">{W.signOut}</button>
        </form>
      </section>

      {sheet && (
        <div className="sheet-scrim" onClick={e => { if (e.target === e.currentTarget && !busy) close(); }}>
          <div className="bottom-sheet stack-16" role="dialog" aria-modal="true" aria-labelledby="me-sheet-title"
            onKeyDown={e => { if (e.key === 'Escape' && !busy) close(); }}>
            {sheet === 'videos' ? (
              <>
                <h2 className="sheet-title" id="me-sheet-title">{W.deleteVideosTitle}</h2>
                <p className="body">{W.deleteVideosBody}</p>
                {sheetError && <p className="field-error" role="alert">{sheetError}</p>}
                <div className="try-actions">
                  <button className="btn" type="button" autoFocus aria-busy={busy || undefined} onClick={() => void deleteVideos()}>
                    <BusyLabel busy={busy} rest={W.deleteVideos} ing="Deleting…" />
                  </button>
                  <button className="btn ghost" type="button" disabled={busy} onClick={close}>{W.keepThem}</button>
                </div>
              </>
            ) : (
              <>
                <h2 className="sheet-title" id="me-sheet-title">{W.deleteAccountTitle}</h2>
                <p className="body">{W.deleteAccountBody}</p>
                <div className="field">
                  <label className="field-label" htmlFor="me-type-delete">{W.typeDelete}</label>
                  <input className="input" id="me-type-delete" autoFocus autoComplete="off" autoCapitalize="characters" spellCheck={false}
                    value={typed} onChange={e => setTyped(e.target.value)} />
                </div>
                {sheetError && <p className="field-error" role="alert">{sheetError}</p>}
                <div className="try-actions">
                  <button className="btn" type="button" disabled={typed.trim() !== 'DELETE' || busy} aria-busy={busy || undefined} onClick={() => void deleteAccount()}>
                    <BusyLabel busy={busy} rest={W.deleteAccountButton} ing="Deleting…" />
                  </button>
                  <button className="btn ghost" type="button" disabled={busy} onClick={close}>{W.cancel}</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
