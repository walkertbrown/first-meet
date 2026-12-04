#!/usr/bin/env node
// The load test's smoke run (CI and by hand): each k6 part, tiny, against load/smoke/stub.mjs on this machine,
// then the failure wrapper with its cancel step and the metrics script against the stub's Render API. It checks
// that every lifter got through, every card came, the switch went on and off, and the in-flight runs were the ones
// cancelled. It loads nothing remote.   K6=~/.local/bin/k6 node load/smoke/run.mjs
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStub } from './stub.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const load = join(here, '..');
const K6 = process.env.K6 || 'k6';
const out = mkdtempSync(join(tmpdir(), 'fm-load-smoke-'));
const stub = await startStub();
const fails = [];
const expect = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };

function run(cmd, argv, env) {
  return new Promise(res => {
    const p = spawn(cmd, argv, { cwd: load, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let text = '';
    p.stdout.on('data', d => { text += d; });
    p.stderr.on('data', d => { text += d; });
    p.on('close', code => res({ code, text }));
  });
}
const summary = (part) => JSON.parse(readFileSync(join(out, `${part}-smoke.json`), 'utf8')).metrics;
const count = (m, name) => m[name]?.values?.count ?? 0;
const tiny = { BASE_URL: stub.base, RUN_ID: 'smoke', SUMMARY_DIR: out, POLL_S: '0.3', MAX_WAIT_S: '20', K6_NO_USAGE_REPORT: 'true' };

try {
  for (const [part, env] of [
    ['steady', { RATE: '30', MINUTES: '0.1' }],
    ['burst', { COUNT: '4', MINUTES: '0.05' }],
    ['cards', { COUNT: '4', MINUTES: '0.05', CARD_ASK_MIN_S: '0', CARD_ASK_MAX_S: '0.5', CARD_WAIT_S: '10' }],
  ]) {
    const before = { ...stub.stats };
    const r = await run(K6, ['run', '-q', `${part}.js`], { ...tiny, ...env });
    expect(r.code === 0, `${part}: k6 ran (exit ${r.code})`);
    if (r.code !== 0) { console.log(r.text.slice(-2000)); continue; }
    const m = summary(part);
    if (part === 'cards') {
      const asked = count(m, 'fm_cards_asked');
      expect(asked >= 2 && asked === stub.stats.loadTotals - before.loadTotals, `cards: every total asked for her Story (${asked})`);
      expect(count(m, 'fm_cards_failed') === 0, 'cards: no Story failed');
      expect(count(m, 'fm_cards_kept') >= 1, 'cards: X-Card-Kept counted');
      expect(!!m.fm_card_story_s, 'cards: Story time recorded');
      expect(stub.stats.stories - before.stories === asked, 'cards: only the Story fetched, once each');
    } else {
      const up = count(m, 'fm_attempts_uploaded');
      expect(up >= 2 && up === stub.stats.uploaded - before.uploaded, `${part}: uploads went through (${up})`);
      expect(count(m, 'fm_attempts_lit') === up && count(m, 'fm_attempts_unlit') === 0, `${part}: every upload got lights`);
      expect(count(m, 'fm_attempts_not_started') === 0, `${part}: every lifter started`);
      expect(stub.stats.putBytes - before.putBytes >= up * 117082, `${part}: the real sample clips were sent`);
      expect((m.fm_upload_to_lights_s?.values?.med ?? 0) >= 1, `${part}: upload to lights timed`);
    }
    expect(/First Meet load test/.test(r.text), `${part}: the summary printed`);
  }

  const before = { ...stub.stats };
  const f = await run('bash', ['failure.sh'], {
    ...tiny, RATE: '30', MINUTES: '0.1', PAUSE_AT_S: '2', K6,
    RENDER_API: `${stub.base}/v1`, RENDER_API_KEY: 'stub-key', RENDER_WORKFLOW_ID: 'wfl-stub', JUDGE_WORKFLOW_SLUG: 'first-meet-judge',
  });
  expect(f.code === 0, `failure.sh ran (exit ${f.code})`);
  if (f.code !== 0) console.log(f.text.slice(-2000));
  expect(stub.stats.paused - before.paused === 1, 'failure: the switch went on once');
  expect(stub.stats.runsCancelled - before.runsCancelled === 2, 'failure: the two in-flight runs were cancelled, not the finished one');
  expect(/cancel trn-stub1: 204/.test(f.text) && /cancelled: 2, not cancelled: 0/.test(f.text), 'failure: the cancel printed codes and ids');
  expect(stub.stats.resumed - before.resumed >= 1, 'failure: teardown turned the switch off');
  expect(!f.text.includes('stub-key'), 'failure: the key was never printed');
  const fm = summary('failure');
  expect(count(fm, 'fm_attempts_lit') === count(fm, 'fm_attempts_uploaded') && count(fm, 'fm_attempts_uploaded') >= 2, 'failure: every upload got lights');

  const mr = await run('node', ['render-metrics.mjs', '--from', '2026-12-05T08:00:00Z', '--to', '2026-12-05T08:10:00Z'], { RENDER_API: `${stub.base}/v1`, RENDER_API_KEY: 'stub-key' });
  expect(mr.code === 0 && /peak memory: 305 MB of 512 MB \(60%\)/.test(mr.text), 'metrics: peak memory against 512 MB');
  expect(/peak CPU: 0.45 of 0.5 CPU/.test(mr.text) && /429s answered: 3/.test(mr.text), 'metrics: CPU and 429s');
  expect(!mr.text.includes('stub-key'), 'metrics: the key was never printed');
  expect(stub.stats.badAuth === 0, 'Render stub: every call carried the key');

  const off = await run('node', ['cancel-workers.mjs'], { RENDER_API: 'https://example.com/v1', RENDER_API_KEY: 'stub-key', RENDER_WORKFLOW_ID: 'wfl-stub' });
  expect(off.code !== 0 && /only point at this machine/.test(off.text), 'cancel: RENDER_API elsewhere than this machine is refused');
  const prod = await run('node', ['cancel-workers.mjs'], { RENDER_API: `${stub.base}/v1`, RENDER_API_KEY: 'stub-key', RENDER_WORKFLOW_ID: 'wfl-dboh27ajnfac73esfhl0' });
  expect(prod.code !== 0 && /production/.test(prod.text), "cancel: production's judge Workflow is refused");
  const noSlug = await run('node', ['cancel-workers.mjs'], { RENDER_API: `${stub.base}/v1`, RENDER_API_KEY: 'stub-key', RENDER_WORKFLOW_ID: 'wfl-stub' });
  expect(noSlug.code !== 0 && /JUDGE_WORKFLOW_SLUG/.test(noSlug.text), 'cancel: without the slug nothing is listed or cancelled');
} finally {
  await stub.close();
}
console.log(fails.length ? `\n${fails.length} failed` : '\nsmoke run passed');
process.exit(fails.length ? 1 : 0);
