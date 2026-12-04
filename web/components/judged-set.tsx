'use client';
// The judged set (plan 5.17, look 5.14c section 2): her last set of the day's lift, filmed and judged on the phone
// with the meet's own commands, rep by rep. Lights per rep (mini lamps), or the Barbell bench's rep marks. Nothing
// leaves the phone but the calls, unless she taps "Keep this clip" (3.10: training/<lifter>/<id>.webm or .mp4).
import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { SpeakerHigh, SpeakerSlash, X } from '@phosphor-icons/react';
import type { Dims, Part } from '@/lib/judge';
import type { RepLight } from '@/lib/judge/attempt';
import { JudgedSetRun, marksAsLights, type SetEvent, type SetResult } from '@/lib/judge/judged-set';
import type { MeetLiftName } from '@/lib/judge/meet-lift';
import { BAR_FRAME_H } from '@/lib/judge/plate-tracker';
import { smallWidth } from '@/lib/judge/bar-stage';
import { greyFrame, markSide, tapToFrame } from '@/lib/stage/bar-marks';
import { loadPoseModel, LivePose } from '@/lib/stage/pose-live';
import { Voice, type VoiceKey } from '@/lib/stage/voice';
import { Recording, sleep } from '@/lib/stage/recorder';
import { STAGE_WORDS } from '@/lib/stage/try-words';
import { COMMAND_TEXT, MEET_WORDS, liftCommands, setupLine, spotLineShown } from '@/lib/stage/meet-words';
import { REASON_EYEBROW, reasonEyebrow, reasonSentence, type ReasonCode } from '@/lib/reason-words';
import { frameTurn, ORIENT_WORDS, screenTurn, wayFor } from '@/lib/stage/orient';
import { useOrientation } from '@/lib/stage/use-gravity';
import { useDrawnTurn } from '@/lib/stage/drawn-turn';
import { useLand } from '@/lib/stage/land';
import { FrameTurner } from '@/lib/stage/frame-turn';
import { BarFeed, CadencePick, everyFrame, hasFrameCallback, HIDDEN_TICK_MS, type FrameMeta } from '@/lib/stage/bar-cadence';
import { JUDGED_WORDS, judgedLines } from '@/lib/training-words';
import type { Lift } from '@/db/schema';
import { soundPref } from '@/lib/prefs';

export type JudgedSetProps = {
  sessionId: string; lift: Lift; movement: string; division: 'barbell' | 'home'; units: 'lb' | 'kg'; week: number;
  weight: number | null; reps: number | null; demo: boolean; voicePack?: string;
  /** "Done": her set's lights (the bench's marks as lights), or null when nothing was judged (she logs it herself) */
  onDone: (lights: RepLight[] | null) => void;
};

const PARTS: Part[] = ['head', 'hips', 'knees', 'feet'];
const NO_PARTS: Record<Part, boolean> = { head: false, hips: false, knees: false, feet: false };
/** 3.10: the recording runs 1.5 s past "Rack!" / "Down!" */
const AFTER_RACK_MS = 1500;
/** 3.10: a Home set is cut off at 90 s */
const HOME_CAP_MS = 90_000;
const asLift = (l: string): MeetLiftName => (l === 'bench' || l === 'deadlift' ? l : 'squat');
const screenSideNow = () => typeof matchMedia === 'function' && matchMedia('(orientation: landscape)').matches;

type Phase = 'loading' | 'spot' | 'good-spot' | 'tap' | 'loaded' | 'lifting' | 'ended' | 'result' | 'norep';
type Raised = { cap: number; weight: number | null } | null;
type Kept = 'idle' | 'sending' | 'kept' | 'failed';

function containBox(stage: { w: number; h: number }, d: Dims | null) {
  if (!d || !stage.w || !stage.h) return { left: 0, top: 0, width: stage.w, height: stage.h };
  const k = Math.min(stage.w / d.w, stage.h / d.h);
  const width = d.w * k, height = d.h * k;
  return { left: (stage.w - width) / 2, top: (stage.h - height) / 2, width, height };
}

async function post(sessionId: string, body: Record<string, unknown>): Promise<Record<string, unknown> | null> {
  try {
    const r = await fetch(`/api/training/${sessionId}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return r.ok ? await r.json() as Record<string, unknown> : null;
  } catch { return null; }
}

export function JudgedSet(props: JudgedSetProps) {
  const { sessionId, lift, movement, division, units, weight, reps, onDone } = props;
  const home = division === 'home';
  const bench = lift === 'bench' && !home;
  const open = home && reps === null;
  const [view, setView] = useState<'stage' | 'denied' | 'nocamera'>('stage');
  const [phase, setPhase] = useState<Phase>('loading');
  const [parts, setParts] = useState<Record<Part, boolean>>(NO_PARTS);
  const [line, setLine] = useState<string | null>(null);
  const [command, setCommand] = useState<{ text: string; kind: 'soft' | 'on' } | null>(null);
  const [repsSeen, setRepsSeen] = useState(0);
  const [recOn, setRecOn] = useState(false);
  const [recSec, setRecSec] = useState(0);
  const [slow, setSlow] = useState(false);
  const [sound, setSound] = useState(true);
  useEffect(() => { setSound(soundPref()); }, []); // "Spoken commands" (5.22)
  const [dims, setDims] = useState<Dims | null>(null);
  const [stageSize, setStageSize] = useState({ w: 0, h: 0 });
  const [tapWords, setTapWords] = useState<{ which: 'tap' | 'lost'; on: boolean } | null>(null);
  const [barMark, setBarMark] = useState<{ x: number; y: number; size: number; n: number; on: boolean } | null>(null);
  const [turnShown, setTurnShown] = useState(false);
  const [result, setResult] = useState<SetResult | null>(null);
  const [raised, setRaised] = useState<Raised>(null);
  const [judgedId, setJudgedId] = useState<string | null>(null);
  const [kept, setKept] = useState<Kept>('idle');
  /** each film ("Film again", "Try again") is a new take: the camera effect runs once the stage is drawn */
  const [take, setTake] = useState(0);

  const orient = useOrientation();
  const orientRef = useRef(orient);
  orientRef.current = orient;
  const needWay = wayFor(lift, division);
  const sideways = orient.quarter === 90 || orient.quarter === -90;
  const wantTurn = view === 'stage' && orient.touch && !orient.screenSide && sideways ? screenTurn(orient.quarter!) : 0;
  const drawn = useDrawnTurn(wantTurn, phase === 'loaded' || phase === 'lifting' || phase === 'ended');
  const land = useLand() || drawn !== 0;

  const stageRef = useRef<HTMLDivElement>(null);
  const footageRef = useRef<HTMLDivElement>(null);
  const feedRef = useRef<HTMLVideoElement>(null);
  const markRef = useRef<HTMLDivElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const turnerRef = useRef<FrameTurner | null>(null);
  const runRef = useRef(0);
  const tapRef = useRef<((x: number, y: number) => void) | null>(null);
  const doneRef = useRef<(() => void) | null>(null);
  const clipRef = useRef<Blob | null>(null);
  const voiceRef = useRef<Voice | null>(null);
  voiceRef.current ??= new Voice(props.voicePack ?? 'team');
  useEffect(() => { voiceRef.current!.on = sound; }, [sound]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => flushSync(() => setStageSize({ w: e.contentRect.width, h: e.contentRect.height })));
    ro.observe(el);
    return () => ro.disconnect();
  }, [view]);

  const stopCamera = useCallback(() => {
    turnerRef.current?.stop();
    turnerRef.current = null;
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
  }, []);

  const runCamera = useCallback(async (): Promise<void> => {
    const my = ++runRef.current;
    const alive = () => runRef.current === my;
    const voice = voiceRef.current!;
    const video = feedRef.current!;
    setPhase('loading'); setResult(null); setRaised(null); setJudgedId(null); setKept('idle'); setRepsSeen(0); setCommand(null);
    setBarMark(null); setTapWords(null); setParts(NO_PARTS); clipRef.current = null;
    if (!streamRef.current) {
      if (!navigator.mediaDevices?.getUserMedia) { setView('nocamera'); return; }
      try {
        streamRef.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 1280 } }, audio: false });
      } catch (e) {
        const name = (e as DOMException).name;
        setView(name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'NotReadableError' ? 'nocamera' : 'denied');
        return;
      }
    }
    if (!alive()) return;
    turnerRef.current?.stop();
    turnerRef.current = null;
    const playFrom = async (src: MediaStream) => {
      video.removeAttribute('src');
      video.srcObject = src;
      video.muted = true; video.playsInline = true;
      if (video.readyState < 2) await new Promise(r => video.addEventListener('loadeddata', r, { once: true }));
      await video.play().catch(() => {});
    };
    await playFrom(streamRef.current);
    if (!alive()) return;
    const raw: Dims = { w: video.videoWidth, h: video.videoHeight };
    // look 4b: a phone on its side whose screen didn't turn still gets portrait frames: turn them upright
    const turnNow = frameTurn(orientRef.current.watch.quarter, raw.w, raw.h);
    if (turnNow) {
      turnerRef.current = new FrameTurner(streamRef.current, turnNow, raw.w, raw.h);
      await playFrom(turnerRef.current.stream);
      if (!alive()) return;
    }
    const filmed = turnerRef.current?.stream ?? streamRef.current;
    const d: Dims = turnNow ? { w: raw.h, h: raw.w } : raw;
    setDims(d);

    const slowTimer = setTimeout(() => alive() && setSlow(true), 4000);
    let pose: LivePose;
    try { pose = new LivePose(await loadPoseModel()); } catch { clearTimeout(slowTimer); if (alive()) setSlow(true); return; }
    clearTimeout(slowTimer);
    if (!alive()) return;
    setSlow(false);

    const name = asLift(lift);
    const run = new JudgedSetRun(d, name, { division, reps: open ? null : reps ?? 1 });
    const setup = setupLine(name, division);
    let seenYet = false;
    setPhase('spot'); setLine(setup);
    const gc = document.createElement('canvas');
    const gw = smallWidth(d.w, d.h, BAR_FRAME_H);
    const greyOf = (src: CanvasImageSource) => greyFrame(src, gc, gw, BAR_FRAME_H);
    const grey = () => greyOf(video);
    const placeMark = (x: number, y: number) => {
      const el = markRef.current;
      if (el) { el.style.left = `${(1 - x) * 100}%`; el.style.top = `${y * 100}%`; }
    };
    const endWord = liftCommands(name, division).end;
    const recording = new Recording(home ? 1_500_000 : 2_500_000);
    const t0 = performance.now();
    const turner = turnerRef.current;
    const camVideo = turner?.cameraVideo ?? video;
    const pick = new CadencePick(run.byBar && hasFrameCallback(camVideo));
    const feed = new BarFeed(run, pick, t0);
    let liftAt = 0, endAt = 0, marks = 0, loaded = false, lostOnHooks = false, recTimer: ReturnType<typeof setInterval> | null = null;
    let turnUp = false, turnGone = false;
    const startRec = (at: number) => {
      if (liftAt) return;
      liftAt = at;
      flushSync(() => { setPhase('lifting'); setRecSec(0); setRecOn(true); });
      recTimer = setInterval(() => setRecSec(Math.floor((performance.now() - at) / 1000)), 250);
    };
    const show = (text: string) => flushSync(() => setCommand({ text, kind: 'on' }));
    const softCommand = () => {
      setCommand({ text: home ? MEET_WORDS.soft.home : MEET_WORDS.soft.barbell, kind: 'soft' });
      voice.say(home ? 'weights-ready' : 'bar-loaded');
    };
    // the bench's tap (look 5.14c): wherever she taps on the camera view is the point; a second tap before "Start!" moves it
    tapRef.current = (cx, cy) => {
      if (!alive() || !run.wantsBar || run.lift.phase === 'lifting') return;
      const el = footageRef.current;
      const g = el && grey();
      if (!el || !g) return;
      const p = tapToFrame({ left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight }, cx, cy, true);
      const again = run.lift.phase === 'loaded';
      if (!run.tapBar(g, p.x, p.y, 0)) return;
      flushSync(() => { setTapWords(w => w && { ...w, on: false }); setBarMark({ x: p.x, y: p.y, size: run.lift.plateTap?.size ?? 0.08, n: ++marks, on: true }); });
      placeMark(p.x, p.y);
      if (again && lostOnHooks) { lostOnHooks = false; softCommand(); }
    };

    await new Promise<void>(resolve => {
      let over = false, stopFrames = () => {}, hiddenTimer: ReturnType<typeof setInterval> | null = null;
      const finish = () => {
        over = true; stopFrames();
        if (hiddenTimer) clearInterval(hiddenTimer);
        resolve();
      };
      const handle = (evs: SetEvent[], now: number): boolean => {
        for (const ev of evs) {
          if (ev.type === 'spot') { setParts(cur => (PARTS.every(k => cur[k] === ev.spot.parts[k]) ? cur : ev.spot.parts)); setLine(spotLineShown(setup, seenYet, ev.spot.line)); }
          else if (ev.type === 'good-spot') {
            setPhase('good-spot'); setLine(null); setParts({ head: true, hips: true, knees: true, feet: true });
            setCommand({ text: STAGE_WORDS.goodSpot, kind: 'soft' }); voice.say('good-spot');
          } else if (ev.type === 'tap-ask') {
            setPhase('tap'); setCommand(null); setLine(null); setTapWords({ which: 'tap', on: true });
          } else if (ev.type === 'mark') placeMark(ev.x, ev.y);
          else if (ev.type === 'lost') {
            lostOnHooks = true;
            setBarMark(m => m && { ...m, on: false }); setCommand(null); setTapWords({ which: 'lost', on: true }); voice.say('lost-bar');
          } else if (ev.type === 'loaded') {
            setPhase('loaded'); softCommand(); loaded = true;
            if (turnUp) { turnUp = false; setTurnShown(false); }
            recording.start(filmed);
            if (name === 'deadlift') startRec(now);
          } else if (ev.type === 'call') {
            if (ev.word !== 'press') startRec(now);
            if (run.byBar && ev.word === 'start') setBarMark(m => m && { ...m, on: false });
            show(COMMAND_TEXT[ev.word]); voice.say(ev.word);
          } else if (ev.type === 'rep') {
            startRec(now);
            setRepsSeen(ev.k);
            if (ev.down) { show(COMMAND_TEXT.down); voice.say('down'); }
            else if (ev.k <= 20) voice.say(`count-${ev.k}` as VoiceKey);
          } else if (ev.type === 'end') {
            endAt = now;
            show(endWord); voice.say(ev.key);
            finish(); return true;
          }
        }
        return false;
      };
      // "Done" on an open set: she ends it herself
      doneRef.current = () => { if (!over) handle(run.done(performance.now()), performance.now()); };
      const greyNow = () => greyOf(turner ? turner.picture : video);
      const onFrame = (cbNow: number, meta: FrameMeta) => {
        if (over || !alive()) return;
        const r = feed.frame(cbNow, meta, greyNow);
        if (r) handle(r.evs, r.at);
      };
      if (pick.cadence === 'frame') {
        if (turner) { turner.onFrame = onFrame; stopFrames = () => { turner.onFrame = null; }; }
        else stopFrames = everyFrame(video, onFrame);
      }
      hiddenTimer = setInterval(() => {
        if (over || !alive() || document.visibilityState !== 'hidden') return;
        const now = performance.now();
        if (run.byBar) handle(feed.tick(now, camVideo.currentTime, false, grey), now);
        else handle(run.tick(now - t0), now);
      }, HIDDEN_TICK_MS);
      let lastMedia = -1;
      const tick = () => {
        if (over) return;
        if (!alive()) return finish();
        const now = performance.now();
        // an open set's 8 s still (5.17), on the frames' clock
        if (!run.byBar && handle(run.tick(now - t0), now)) return;
        if (video.currentTime === lastMedia) {
          if (run.byBar && handle(feed.tick(now, camVideo.currentTime, false, grey), now)) return;
          return void requestAnimationFrame(tick);
        }
        lastMedia = video.currentTime;
        const o = orientRef.current;
        if (!loaded && !turnGone) {
          const wrong = o.way !== null && o.way !== needWay;
          if (wrong !== turnUp) { turnUp = wrong; setTurnShown(wrong); }
          if (wrong && o.quarter !== null) return void requestAnimationFrame(tick);
          if (wrong && seenYet) { turnGone = true; turnUp = false; setTurnShown(false); }
        }
        let evs: SetEvent[];
        const barEvs = run.byBar ? feed.tick(now, camVideo.currentTime, true, grey) : [];
        if (run.wantsBar) evs = barEvs;
        else {
          const f = { t: now - t0, p: pose.detect(video) };
          evs = run.feed(f);
          seenYet ||= f.p !== null;
        }
        if (handle(evs, now)) return;
        if (home && liftAt && now - liftAt > HOME_CAP_MS) {
          handle(run.done(now - t0), now);
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    doneRef.current = null;
    tapRef.current = null;
    if (!alive()) return;
    flushSync(() => setPhase('ended'));
    while (performance.now() < endAt + AFTER_RACK_MS) {
      if (!alive()) return;
      await sleep(50);
    }
    if (recTimer) clearInterval(recTimer);
    const blob = await recording.stop().catch(() => null);
    setRecOn(false);
    stopCamera();
    if (!alive()) return;
    await sleep(600);
    if (!alive()) return;
    const res = run.result();
    setCommand(null);
    if (!res) { setPhase('norep'); return; }
    clipRef.current = blob;
    const lights = res.kind === 'marks' ? marksAsLights(res.marks) : res.lights;
    flushSync(() => { setResult(res); setPhase('result'); });
    resultRef.current?.focus();
    // saved as soon as it's judged: the server says whether it raised her cap (5.17)
    const a = await post(sessionId, { op: 'judged', movement, weight, lights });
    if (!alive()) return;
    if (a && typeof a.id === 'string') setJudgedId(a.id);
    if (a?.raised === true && typeof a.cap === 'number') setRaised({ cap: a.cap, weight: typeof a.capWeight === 'number' ? a.capWeight : weight });
  }, [division, home, lift, movement, needWay, open, reps, sessionId, stopCamera, weight]);

  useEffect(() => {
    if (view !== 'stage') return;
    void runCamera();
    return () => { runRef.current++; stopCamera(); };
  }, [runCamera, stopCamera, take, view]);

  /** "Keep this clip" (3.10): a signed PUT to training/<lifter>/<id>.<ext>, then the server checks it's there. */
  async function keepClip() {
    const blob = clipRef.current;
    if (!blob || !judgedId || kept === 'sending' || kept === 'kept') return;
    setKept('sending');
    const type = blob.type || 'video/webm';
    const link = await post(sessionId, { op: 'clip', judged_id: judgedId, type, bytes: blob.size });
    const ok = typeof link?.url === 'string' && await fetch(link.url, { method: 'PUT', headers: { 'content-type': type }, body: blob }).then(r => r.ok, () => false);
    const done = ok && await post(sessionId, { op: 'clip_done', judged_id: judgedId, type });
    setKept(done ? 'kept' : 'failed');
  }

  function finish() {
    runRef.current++;
    stopCamera();
    const lights = result ? (result.kind === 'marks' ? marksAsLights(result.marks) : result.lights) : null;
    onDone(lights);
  }

  const box = containBox(stageSize, dims);
  const lifting = phase === 'lifting' || phase === 'loaded';
  const recLabel = `REC ${Math.floor(recSec / 60)}:${String(recSec % 60).padStart(2, '0')}`;
  const calls = result ? (result.kind === 'marks' ? result.marks.map((b): 'white' | 'red' => (b ? 'white' : 'red')) : result.lights.map(l => l.call)) : [];
  const lines = result ? judgedLines({ division, bench, units, calls, raised }) : null;
  const firstRed = result?.kind === 'lights' ? result.lights.findIndex(l => l.call === 'red') : -1;
  const redCode = firstRed >= 0 && result?.kind === 'lights' ? result.lights[firstRed].reason : null;
  const reason = redCode && redCode in REASON_EYEBROW
    ? { eyebrow: reasonEyebrow(redCode as ReasonCode, home ? firstRed + 1 : null), text: reasonSentence(redCode as ReasonCode, lift, division) }
    : null;
  const stageClass = ['stage', turnShown ? 'turning' : '', phase === 'spot' || phase === 'good-spot' ? 'spotting' : '', recOn ? 'recording' : ''].filter(Boolean).join(' ');

  if (view !== 'stage') {
    return (
      <div className="jset-msg" role="alert">
        {view === 'denied' ? (
          <>
            <h1 className="sheet-title">First Meet can’t see your camera</h1>
            <p className="body">Android Chrome: Tap the icon left of the address, then Permissions, then Camera, Allow.</p>
            <p className="body">iPhone Safari: Tap aA in the address bar, then Website Settings, then Camera, Allow.</p>
          </>
        ) : <p className="body-l">This device has no camera we can use. Open First Meet on your phone.</p>}
        <div className="jset-actions">
          {view === 'denied' && <button className="btn" type="button" onClick={() => { setView('stage'); setTake(t => t + 1); }}>Try again</button>}
          <button className="btn ghost" type="button" onClick={() => onDone(null)}>{JUDGED_WORDS.done}</button>
        </div>
      </div>
    );
  }

  return (
    <div className={`jset try-app${land ? ' land' : ''}${phase === 'result' || phase === 'norep' ? ' jset-done' : ''}`}>
      <section className="try-stagecol full" aria-label="Your set" hidden={phase === 'result'}>
        <div className={stageClass} ref={stageRef}>
          <div className="footage mirror" style={box} ref={footageRef}>
            <video ref={feedRef} className="feed" playsInline muted aria-hidden="true" />
          </div>
          {bench && barMark && (
            <div className="barmark-layer" style={box} aria-hidden="true">
              <div key={barMark.n} ref={markRef} className={`barmark${barMark.on ? '' : ' off'}`}
                style={{ left: `${(1 - barMark.x) * 100}%`, top: `${barMark.y * 100}%`, width: markSide(box.height, barMark.size), height: markSide(box.height, barMark.size) }}>
                <i /><i /><i /><i />
              </div>
            </div>
          )}
          {bench && (phase === 'tap' || phase === 'loaded') && (
            <button className="tap-target" type="button" aria-label={MEET_WORDS.bench.tap}
              onPointerDown={e => tapRef.current?.(e.nativeEvent.offsetX, e.nativeEvent.offsetY)}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { const f = footageRef.current; if (f) tapRef.current?.(f.offsetLeft + f.offsetWidth / 2, f.offsetTop + f.offsetHeight / 2); } }} />
          )}
          <div className="vignette" />
          <div className="hud meet-hud">
            <button className="close" type="button" aria-label="Stop filming" onClick={() => onDone(null)} disabled={lifting}><X weight="bold" /></button>
            <div className="meet-hud-text">
              <div className="eyebrow">{movement.toUpperCase()}</div>
            </div>
            <div className="meet-hud-right">
              {weight !== null && <div className="meet-hud-weight num">{`${weight} ${units}`}</div>}
              {home && (phase === 'lifting' || recOn) && (
                <div key={repsSeen} className="meet-reps num" aria-live="polite">{open ? JUDGED_WORDS.repHud(repsSeen) : `${repsSeen} / ${reps}`}</div>
              )}
            </div>
            <button className="close try-sound-toggle" type="button" aria-label={sound ? 'Sound on' : 'Sound off'} aria-pressed={sound} onClick={() => setSound(s => !s)}>
              {sound ? <SpeakerHigh weight="bold" /> : <SpeakerSlash weight="bold" />}
            </button>
          </div>
          <div className="command" aria-live="assertive">
            {command && <span key={command.text} className={`c ${command.kind === 'soft' ? 'soft hold' : 'on'}`}>{command.text}</span>}
          </div>
          {/* CT-ITEM-124 (look 5.14b, LookieBot Dec 4): in landscape the counter takes the meet's place, centred under
              the command; portrait keeps the hung one in the HUD. CSS shows one of the two (display: none hides the
              other from screen readers too). */}
          {home && (phase === 'lifting' || recOn) && (
            <div key={repsSeen} className="meet-reps num" aria-live="polite">{open ? JUDGED_WORDS.repHud(repsSeen) : `${repsSeen} / ${reps}`}</div>
          )}
          <div className={`spotstack${bench ? ' overtap' : ''}`}>
            {phase === 'spot' && line && !turnShown && <p className="spotline" aria-live="polite">{line}</p>}
          </div>
          {turnShown && (
            <div className={`turnphone${orient.noMotion ? ' dimmed' : ''}`} aria-live="polite">
              <div className={`phone-draw to-${needWay}`} aria-hidden="true" />
              <p className="body">{ORIENT_WORDS.turn[needWay]}</p>
              {orient.noMotion && orient.kind && <p className="body">{ORIENT_WORDS.lock[orient.kind]}</p>}
            </div>
          )}
          {bench && tapWords && (phase === 'tap' || phase === 'loaded') && (
            <div key={tapWords.which} className={`tapwords${tapWords.on ? '' : ' out'}`} aria-live="polite">
              <p className="sheet-title">{tapWords.which === 'tap' ? MEET_WORDS.bench.tap : MEET_WORDS.bench.lost}</p>
              <p className="small">{tapWords.which === 'tap' ? MEET_WORDS.bench.tapSmall : MEET_WORDS.bench.lostSmall}</p>
            </div>
          )}
          <div className="spotparts" aria-label="What the phone can see">
            {PARTS.map(p => <span key={p} className={parts[p] ? 'seen' : ''}>{p}</span>)}
          </div>
          <div className="rec" aria-hidden="true"><b /><span>{recLabel}</span></div>
          {slow && <p className="small jset-slow">{STAGE_WORDS.slowModel}</p>}
          {open && phase === 'lifting' && (
            <button className="btn ghost jset-stop" type="button" onClick={() => doneRef.current?.()}>{JUDGED_WORDS.done}</button>
          )}
          {phase === 'norep' && (
            <div className="jset-norep" role="status">
              <p className="body">{JUDGED_WORDS.noRep}</p>
              <button className="btn" type="button" onClick={() => setTake(t => t + 1)}>{MEET_WORDS.bench.filmAgain}</button>
              <button className="btn ghost" type="button" onClick={() => onDone(null)}>{JUDGED_WORDS.done}</button>
            </div>
          )}
        </div>
      </section>

      {phase === 'result' && result && lines && (
        <div className="jset-result" ref={resultRef} tabIndex={-1}>
          {result.kind === 'marks' ? (
            <ul className="rep-marks" aria-label={JUDGED_WORDS.lampsLabel(result.marks.length)}>
              {result.marks.map((up, i) => <li key={i} className={`rep-mark${up ? ' up' : ''}`} aria-label={JUDGED_WORDS.markLabel(i + 1, up)} />)}
            </ul>
          ) : (
            <ul className="rep-lamps" aria-label={JUDGED_WORDS.lampsLabel(result.lights.length)}>
              {result.lights.map((l, i) => (
                <li key={i} aria-label={JUDGED_WORDS.repLabel(i + 1, l.call)}><i className={`mini-lamp${l.call === 'close' ? ' ring' : ` ${l.call}`}`} aria-hidden="true" /></li>
              ))}
            </ul>
          )}
          <p className="sheet-title jset-line">{lines.line}</p>
          {lines.all && <p className="body jset-all">{lines.all}</p>}
          {lines.small && <p className="small jset-small">{lines.small}</p>}
          {reason && <div className="why jset-why"><b className="eyebrow">{reason.eyebrow}</b><span className="body">{reason.text}</span></div>}
          <div className="jset-actions">
            {clipRef.current && (kept === 'idle' || kept === 'failed') && (
              <button className="link" type="button" onClick={() => void keepClip()} disabled={!judgedId}>{JUDGED_WORDS.keep}</button>
            )}
            <p className="small jset-kept" role="status">
              {kept === 'sending' ? JUDGED_WORDS.keeping : kept === 'kept' ? JUDGED_WORDS.kept : kept === 'failed' ? JUDGED_WORDS.keepFailed : ''}
            </p>
            <button className="btn ghost" type="button" onClick={finish}>{JUDGED_WORDS.done}</button>
          </div>
        </div>
      )}
    </div>
  );
}
