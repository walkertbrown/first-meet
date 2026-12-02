'use client';
// "Your meet card" (plan 5.30, look 9) in her browser: the four formats in segments, and the buttons.
//   Share: Web Share with the file where the phone can, or the file downloads.
//   Save to my phone: always the download. It never shares anything (item 99).
//   Copy my card link: /card/<token>.
// On the Clip segment, "Share" or "Copy my card link" puts this clip, and only this clip, on her card
// link the first time (item 99), so the line under it changes.
// Item 120 (`waitLine`, ITEM_120=on): after 6 s with no Story or Post image, a line under the honest line says it's still
// being drawn, gone when the image arrives; "Share" tapped before the file is there shows "Sharing" until it is.
import { useCallback, useEffect, useRef, useState } from 'react';
import { BusyLabel } from '@/components/busy-label';
import { CardPng } from '@/components/card-png-frame';
import { CARD_WORDS, type CardSegment } from '@/lib/card/card-words';
import { HONEST_LINE } from '@/lib/site';

type Props = {
  token: string;
  name: string;
  /** `failed`: couldn't be made (item 102); 'retry' offers "Try again" once, 'final' doesn't */
  clip: { ready: boolean; failed: null | 'retry' | 'final'; shared: boolean; newTotal?: boolean; version?: string | null };
  /** her videos are "Only the judges", so the Clip says who can watch it */
  judgesOnly: boolean;
  /** the segment it opens on (Story; a test can open it on Clip) */
  start?: CardSegment;
  /** item 120's line while a card is slow to draw (ITEM_120=on; card-wait.ts) */
  waitLine?: boolean;
};

/** Item 120: how long her card page waits for the Story or Post image before it says it's still being drawn. */
export const WAIT_LINE_MS = 6000;
const isImage = (seg: CardSegment) => seg === 'Story' || seg === 'Post';

const fileUrl = (token: string, seg: CardSegment, download = false, version?: string | null) => {
  const q = download ? 'download=1' : '';
  // a clip made again (item 119) is at the same file: its card's hash keeps a cached old one from playing
  if (seg === 'Clip') return `/api/card/${token}.mp4${q || version ? `?${[q, version ? `v=${version}` : ''].filter(Boolean).join('&')}` : ''}`;
  return `/api/card/${token}.png?f=${seg === 'Post' ? 'post' : 'story'}${q ? `&${q}` : ''}`;
};

/** The certificate at its true size (8.5 × 11 in at 96 px), scaled to the frame, so it prints as itself. */
function PrintPreview({ frame }: { frame: React.RefObject<HTMLIFrameElement | null> }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(360 / 816);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / 816));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="card-print-frame" ref={box}>
      <iframe ref={frame} src="/me/card/print?embed=1" title="Your certificate" tabIndex={-1}
        style={{ width: 816, height: 1056, border: 0, transform: `scale(${scale})`, transformOrigin: '0 0' }} />
    </div>
  );
}

export function CardScreen({ token, name, clip, judgesOnly, start = 'Story', waitLine = false }: Props) {
  const [seg, setSeg] = useState<CardSegment>(start);
  const [ready, setReady] = useState(clip.ready);
  const [failed, setFailed] = useState(clip.failed);
  const [shared, setShared] = useState(clip.shared);
  // item 119: "Your clip ends on your new total now…", until she taps Share or Save to my phone on this clip
  const [newTotal, setNewTotal] = useState(!!clip.newTotal);
  const [copied, setCopied] = useState(false);
  const [shown, setShown] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileFailed, setFileFailed] = useState(false);
  const printFrame = useRef<HTMLIFrameElement>(null);

  // item 120: the segments whose image is in, whether 6 s have passed on this one, and a Share tap waiting on the file
  const [drawn, setDrawn] = useState<ReadonlySet<CardSegment>>(() => new Set());
  const [late, setLate] = useState(false);
  const [pending, setPending] = useState(false);
  const storyDrawn = useCallback(() => setDrawn(d => (d.has('Story') ? d : new Set(d).add('Story'))), []);
  const postDrawn = useCallback(() => setDrawn(d => (d.has('Post') ? d : new Set(d).add('Post'))), []);
  useEffect(() => {
    setLate(false);
    setPending(false);
    if (!waitLine || !isImage(seg)) return;
    const t = setTimeout(() => setLate(true), WAIT_LINE_MS);
    return () => clearTimeout(t);
  }, [seg, waitLine]);

  // the clip takes about a minute: while she's on Clip, look again every 8 s until it's there, then it plays
  useEffect(() => {
    if (ready || failed || seg !== 'Clip') return;
    const t = setInterval(async () => {
      try {
        const r = await fetch('/api/me/card/share-clip', { cache: 'no-store' });
        const j = r.ok ? await r.json() as { ready?: boolean; failed?: null | 'retry' | 'final' } : null;
        if (j?.ready) setReady(true);
        else if (j?.failed) setFailed(j.failed);
      } catch { /* try again */ }
    }, 8000);
    return () => clearInterval(t);
  }, [ready, failed, seg]);

  // "Try again" (item 102): queued once more, and the making line is back
  const tryAgain = async () => {
    try {
      const r = await fetch('/api/me/card/retry-clip', { method: 'POST' });
      if (r.ok) setFailed(null);
    } catch { /* she can tap again */ }
  };

  // Web Share needs the file in hand when she taps, so fetch this segment's file ahead of the tap
  useEffect(() => {
    setFile(null);
    setFileFailed(false);
    if (seg === 'Print' || (seg === 'Clip' && !ready)) return;
    let gone = false;
    (async () => {
      try {
        const r = await fetch(fileUrl(token, seg, false, clip.version));
        if (!r.ok) { if (!gone) setFileFailed(true); return; }
        const b = await r.blob();
        const ext = seg === 'Clip' ? 'mp4' : 'png';
        if (!gone) setFile(new File([b], `first-meet-${seg.toLowerCase()}.${ext}`, { type: seg === 'Clip' ? 'video/mp4' : 'image/png' }));
      } catch { if (!gone) setFileFailed(true); /* the button downloads instead */ }
    })();
    return () => { gone = true; };
  }, [seg, ready, token, clip.version]);

  // `via`: Share and Copy my card link put her clip on her card link (item 99); Share and Save to my phone
  // send this clip, so a clip made again later says so (item 119).
  const shareClip = useCallback(async (via: 'share' | 'save' | 'copy') => {
    if (seg !== 'Clip' || !ready) return;
    if (via === 'copy' && shared) return;
    // The line says her clip is on her card link only once that's saved: a reload or a tab closed right after
    // the tap still saves it (keepalive), and a save that fails leaves the line as it was for the next tap.
    try {
      const r = await fetch('/api/me/card/share-clip', {
        method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ via }),
      });
      if (!r.ok) return;
      if (via !== 'save') setShared(true);
      if (via !== 'copy') setNewTotal(false);
    } catch { /* the next tap tries again */ }
  }, [seg, ready, shared]);

  const saveFile = () => {
    const a = document.createElement('a');
    a.href = fileUrl(token, seg, true, clip.version);
    a.download = '';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };
  const download = () => { saveFile(); void shareClip('save'); };

  const share = async () => {
    // item 120: the card is still being drawn, so "Sharing" shows until the file is there (the effect below)
    if (waitLine && isImage(seg) && !file && !fileFailed) { setPending(true); return; }
    if (file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: `${name}'s meet card` });
        void shareClip('share');
      } catch (e) {
        // she closed the share sheet: nothing was shared
        if ((e as Error)?.name !== 'AbortError') { saveFile(); void shareClip('share'); }
      }
      return;
    }
    saveFile();
    void shareClip('share');
  };

  // item 120: the tap that came before the file goes on once it's there (or downloads, if it couldn't be fetched)
  const shareRef = useRef(share);
  shareRef.current = share;
  useEffect(() => {
    if (!pending || (!file && !fileFailed)) return;
    setPending(false);
    void shareRef.current();
  }, [pending, file, fileFailed]);

  const copy = async () => {
    const url = `${location.origin}/card/${token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { setShown(url); }
    void shareClip('copy');
  };

  const clipLine = judgesOnly && seg === 'Clip' && ready ? (shared ? CARD_WORDS.shared : CARD_WORDS.onlyYou) : null;
  const newTotalLine = seg === 'Clip' && ready && newTotal;
  const fileButtons = seg !== 'Print';
  const noFile = seg === 'Clip' && !ready;
  const stillDrawing = waitLine && late && isImage(seg) && !drawn.has(seg);

  return (
    <>
      <h1 className="page-title">{CARD_WORDS.title}</h1>
      <fieldset className="segments">
        <legend>Card format</legend>
        {CARD_WORDS.segments.map(s => (
          <label key={s}><input type="radio" name="card-format" value={s} checked={seg === s} onChange={() => setSeg(s)} />{s}</label>
        ))}
      </fieldset>

      {seg === 'Story' && <CardPng key="Story" kind="story" src={fileUrl(token, 'Story')} alt={`${name}'s meet card, story size`} height={1920} onDrawn={storyDrawn} />}
      {seg === 'Post' && <CardPng key="Post" kind="post" src={fileUrl(token, 'Post')} alt={`${name}'s meet card, post size`} height={1350} onDrawn={postDrawn} />}
      {seg === 'Clip' && (
        <div className="card-frame story">
          {ready
            ? <video src={fileUrl(token, 'Clip', false, clip.version)} controls playsInline preload="metadata" aria-label={`${name}'s lift clip`} />
            : failed
              ? (
                <div className="card-making card-failed" style={{ height: '100%' }} role="status">
                  <div>
                    <h2 className="sheet-title">{CARD_WORDS.failedTitle}</h2>
                    <p className="body">{failed === 'retry' ? CARD_WORDS.failedBody : CARD_WORDS.failedFinal}</p>
                    {failed === 'retry' && <button className="btn ghost on-stage" type="button" onClick={() => void tryAgain()}>{CARD_WORDS.tryAgain}</button>}
                  </div>
                </div>
              )
              : <div className="card-making" style={{ height: '100%' }}><p className="body" aria-live="polite">{CARD_WORDS.making}</p></div>}
        </div>
      )}
      {seg === 'Print' && <PrintPreview frame={printFrame} />}

      <p className="caption honest">{HONEST_LINE}</p>
      {newTotalLine && <p className="body clip-new">{CARD_WORDS.newTotal}</p>}
      {stillDrawing && <p className="small card-wait" role="status">{CARD_WORDS.stillDrawing}</p>}
      {clipLine && <p className="body clip-line" aria-live="polite">{clipLine}</p>}

      <div className="try-actions">
        {fileButtons ? (
          <>
            <button className="btn" type="button" onClick={() => void share()} disabled={noFile} aria-busy={pending || undefined}>
              {waitLine ? <BusyLabel busy={pending} rest={CARD_WORDS.share} ing={CARD_WORDS.sharing} /> : CARD_WORDS.share}
            </button>
            <button className="btn ghost" type="button" onClick={download} disabled={noFile}>{CARD_WORDS.save}</button>
          </>
        ) : (
          <>
            <button className="btn" type="button" onClick={() => printFrame.current?.contentWindow?.print()}>{CARD_WORDS.print}</button>
            <p className="small">{CARD_WORDS.pdf}</p>
          </>
        )}
        <button className="btn ghost" type="button" onClick={() => void copy()} aria-live="polite">{copied ? CARD_WORDS.copied : CARD_WORDS.copy}</button>
      </div>
      {shown && <p className="small card-link-shown">{shown}</p>}
    </>
  );
}
