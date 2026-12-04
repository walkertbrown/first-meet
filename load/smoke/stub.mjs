// A stand-in for First Meet's web service, R2 and Render's API, on this machine only, so the load scripts can be
// run end to end in CI (load/smoke/run.mjs) without touching staging. It answers each call the way the real one
// does in shape (status, redirect, cookie, JSON fields, page text k6 reads), judges every upload 1 s after it is
// sent, and keeps counts at GET /__stats. It knows nothing of judging, cards or queues: it checks the scripts.
import http from 'node:http';
import { randomUUID } from 'node:crypto';

export function startStub(port = 0) {
  const st = {
    demoStarts: 0, platformPages: 0, uploadStarts: 0, signs: 0, puts: 0, putBytes: 0, partLists: 0, uploaded: 0, polls: 0,
    loadTotals: 0, cardPages: 0, stories: 0, paused: 0, resumed: 0, runsListed: 0, runsCancelled: 0, metrics: 0, badAuth: 0,
  };
  const attempts = new Map(); // id -> { uploadedAt }
  const keptTokens = new Set();
  const runs = [{ id: 'trn-stub1', status: 'running' }, { id: 'trn-stub2', status: 'pending' }, { id: 'trn-stub3', status: 'succeeded' }];
  let base = '';

  const body = req => new Promise(res => { const c = []; req.on('data', d => c.push(d)); req.on('end', () => res(Buffer.concat(c))); });
  const json = (res, code, o, h = {}) => { res.writeHead(code, { 'content-type': 'application/json', ...h }); res.end(JSON.stringify(o)); };
  const form = b => Object.fromEntries(new URLSearchParams(b.toString()));
  const cookie = req => /fm_s=([^;]+)/.exec(req.headers.cookie || '')?.[1];

  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, base);
    const p = u.pathname;
    const b = await body(req);
    let m;
    // Render's API
    if (p.startsWith('/v1/')) {
      if (req.headers.authorization !== 'Bearer stub-key') { st.badAuth++; return json(res, 401, { message: 'unauthorized' }); }
      if (req.method === 'GET' && p === '/v1/task-runs') { st.runsListed++; return json(res, 200, runs.map((r, i) => ({ taskRun: r, cursor: `c${i}` }))); }
      if (req.method === 'DELETE' && (m = /^\/v1\/task-runs\/([\w-]+)$/.exec(p))) {
        const r = runs.find(x => x.id === m[1]);
        if (!r || !['running', 'pending'].includes(r.status)) return json(res, 404, {});
        r.status = 'canceled'; st.runsCancelled++; res.writeHead(204); return res.end();
      }
      if (req.method === 'GET' && p.startsWith('/v1/metrics/')) {
        st.metrics++;
        const kind = p.slice('/v1/metrics/'.length);
        const v = { memory: [2.1e8, 3.05e8], 'memory-limit': [5.12e8, 5.12e8], cpu: [0.2, 0.45], 'cpu-limit': [0.5, 0.5], bandwidth: [1.5, 2.5] }[kind];
        if (kind === 'http-requests') return json(res, 200, [
          { labels: [{ field: 'statusCode', value: '200' }], values: [{ timestamp: '2026-12-05T08:00:00Z', value: 120 }], unit: 'count' },
          { labels: [{ field: 'statusCode', value: '429' }], values: [{ timestamp: '2026-12-05T08:00:00Z', value: 3 }], unit: 'count' },
        ]);
        if (!v) return json(res, 404, {});
        const unit = kind.startsWith('memory') ? 'bytes' : kind === 'bandwidth' ? 'MB' : 'cpu';
        return json(res, 200, [{ labels: [{ field: 'instance', value: 'i-1' }], unit, values: v.map((value, i) => ({ timestamp: `2026-12-05T08:0${i}:00Z`, value })) }]);
      }
      return json(res, 404, {});
    }
    // First Meet
    if (req.method === 'POST' && p === '/api/demo/start') {
      st.demoStarts++;
      const id = randomUUID();
      attempts.set(id, {});
      res.writeHead(303, { location: '/platform', 'set-cookie': `fm_s=${id}; Path=/; HttpOnly` }); return res.end();
    }
    if (req.method === 'GET' && p === '/platform') {
      st.platformPages++;
      const id = cookie(req);
      if (!id || !attempts.has(id)) { res.writeHead(307, { location: '/' }); return res.end(); }
      res.writeHead(200, { 'content-type': 'text/html' });
      // as the RSC payload carries her attempt: escaped JSON inside a script
      return res.end(`<!doctype html><main>Squat 1</main><script>self.__next_f.push([1,"{\\"meetName\\":\\"Demo\\",\\"current\\":{\\"id\\":\\"${id}\\",\\"lift\\":\\"squat\\",\\"number\\":1}}"])</script>`);
    }
    if ((m = /^\/api\/attempts\/([0-9a-f-]{36})(\/upload|\/uploaded)?$/.exec(p))) {
      const a = attempts.get(m[1]);
      if (!a || cookie(req) !== m[1]) return json(res, 404, { error: 'not_found' });
      if (m[2] === '/upload' && req.method === 'POST') {
        const q = JSON.parse(b.toString() || '{}');
        if (q.upload_id) { st.signs++; return json(res, 200, { urls: { 1: `${base}/r2/${m[1]}?partNumber=1&uploadId=${q.upload_id}&X-Amz-Signature=stub` } }); }
        if (q.type !== 'video/mp4') return json(res, 400, { error: 'type' });
        st.uploadStarts++; a.uploadId = `up-${m[1].slice(0, 8)}`;
        return json(res, 200, { key: `attempts/${m[1]}.mp4`, upload_id: a.uploadId });
      }
      if (m[2] === '/upload' && req.method === 'GET') { st.partLists++; return json(res, 200, { parts: a.etag ? [{ part: 1, etag: a.etag, size: a.size }] : [] }); }
      if (m[2] === '/uploaded' && req.method === 'POST') {
        const q = JSON.parse(b.toString() || '{}');
        if (q.upload_id !== a.uploadId || !Array.isArray(q.parts) || q.parts[0]?.etag !== a.etag || typeof q.command_times?.rack !== 'number') return json(res, 400, { error: 'bad' });
        st.uploaded++; a.uploadedAt = Date.now(); return json(res, 200, { ok: true, status: 'queued' });
      }
      if (!m[2] && req.method === 'GET') {
        st.polls++;
        const judged = a.uploadedAt && Date.now() - a.uploadedAt > 1000;
        return json(res, 200, { id: m[1], status: judged ? 'judged' : a.uploadedAt ? 'queued' : 'declared', call: judged ? 'white' : null, lights: judged ? ['white', 'white', 'white'] : null, reason: null });
      }
    }
    if (req.method === 'PUT' && (m = /^\/r2\/([0-9a-f-]{36})$/.exec(p))) {
      const a = attempts.get(m[1]);
      if (!a || u.searchParams.get('uploadId') !== a.uploadId) { res.writeHead(403); return res.end(); }
      st.puts++; st.putBytes += b.length; a.etag = `"e${b.length}"`; a.size = b.length;
      res.writeHead(200, { etag: a.etag }); return res.end();
    }
    if (req.method === 'POST' && p === '/api/signin/test') {
      const f = form(b);
      if (f.who === 'pause-starts') { st.paused++; return json(res, 200, { paused_until: new Date(Date.now() + 5 * 60_000).toISOString() }); }
      if (f.who === 'resume-starts') { st.resumed++; return json(res, 200, { paused_until: null }); }
      if (f.who === 'load-total' && f.card_name) {
        st.loadTotals++;
        const tok = randomUUID().replace(/-/g, '').slice(0, 22);
        res.writeHead(303, { location: '/me/card', 'set-cookie': `fm_s=${tok}; Path=/; HttpOnly` }); return res.end();
      }
      return json(res, 404, {});
    }
    if (req.method === 'GET' && p === '/me/card') {
      st.cardPages++;
      const tok = cookie(req);
      if (!tok) { res.writeHead(307, { location: '/' }); return res.end(); }
      res.writeHead(200, { 'content-type': 'text/html' });
      return res.end(`<!doctype html><main><img src="/api/card/${tok}.png?f=story" alt="Your Story card"><img src="/api/card/${tok}.png?f=post" alt=""></main>`);
    }
    if (req.method === 'GET' && (m = /^\/api\/card\/([A-Za-z0-9_-]+)\.png$/.exec(p))) {
      st.stories++;
      // every other one as already drawn
      const kept = st.stories % 2 === 0;
      if (kept) keptTokens.add(m[1]);
      res.writeHead(200, { 'content-type': 'image/png', 'x-card-kept': kept ? '1' : '0', 'cache-control': 'public, max-age=60' });
      return res.end(Buffer.alloc(2048, 7));
    }
    if (p === '/__stats') return json(res, 200, st);
    json(res, 404, { error: 'not_found' });
  });
  return new Promise(res => server.listen(port, '127.0.0.1', () => {
    base = `http://127.0.0.1:${server.address().port}`;
    res({ base, stats: st, close: () => new Promise(r => server.close(r)) });
  }));
}
