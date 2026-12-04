#!/usr/bin/env node
// The web service's own numbers for a part's window, from Render's metrics API (read only): peak memory against
// its limit (512 MB on Starter), peak CPU against its limit, the requests it answered by status (429s among them),
// and the bandwidth it sent. Run it after a part, with the window the part ran in.
//   RENDER_API_KEY=… node load/render-metrics.mjs --from <ISO> --to <ISO> [--service srv-…] [--step 60]
// --service defaults to staging's web service. It prints numbers only, never a reply's body.
import { args, asMB, PRODUCTION_WEB_ID, renderApi, seriesPeak, seriesSum, STAGING_WEB_ID, sumByLabel } from './helpers.mjs';
const API = renderApi();

const a = args(process.argv.slice(2));
const key = process.env.RENDER_API_KEY ?? '';
if (!key) { console.error('RENDER_API_KEY is needed'); process.exit(2); }
const service = String(a.service ?? STAGING_WEB_ID);
if (!/^srv-[a-z0-9]+$/.test(service)) { console.error('--service: a srv- id'); process.exit(2); }
const from = new Date(String(a.from ?? '')), to = a.to ? new Date(String(a.to)) : new Date();
if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to <= from) { console.error('--from and --to: ISO times, from before to'); process.exit(2); }
const step = String(Number(a.step ?? 60) || 60);

async function get(path, extra = {}) {
  const q = new URLSearchParams({ resource: service, startTime: from.toISOString(), endTime: to.toISOString(), ...extra });
  const r = await fetch(`${API}/metrics/${path}?${q}`, { headers: { authorization: `Bearer ${key}`, accept: 'application/json' } });
  console.log(`  ${path}: ${r.status}`);
  return r.ok ? r.json().catch(() => []) : [];
}

console.log(`web service ${service}${service === PRODUCTION_WEB_ID ? ' (production)' : service === STAGING_WEB_ID ? ' (staging)' : ''}, ${from.toISOString()} to ${to.toISOString()}`);
const mem = seriesPeak(await get('memory', { resolutionSeconds: step }));
const memLimit = seriesPeak(await get('memory-limit', { resolutionSeconds: step }));
const cpu = seriesPeak(await get('cpu', { resolutionSeconds: step, aggregationMethod: 'MAX' }));
const cpuLimit = seriesPeak(await get('cpu-limit', { resolutionSeconds: step }));
const byStatus = sumByLabel(await get('http-requests', { resolutionSeconds: step, aggregateBy: 'statusCode' }), 'statusCode');
const bw = seriesSum(await get('bandwidth'));
const n = v => (v === null || v === undefined ? '-' : Math.round(v * 1000) / 1000);
const mb = asMB(mem.peak, mem.unit), lim = asMB(memLimit.peak, memLimit.unit);
console.log(`peak memory: ${n(mb)} MB of ${n(lim ?? 512)} MB${mb !== null ? ` (${Math.round((mb / (lim ?? 512)) * 100)}%)` : ''}${mem.at ? ` at ${mem.at}` : ''}`);
console.log(`peak CPU: ${n(cpu.peak)} of ${n(cpuLimit.peak)} CPU${cpu.at ? ` at ${cpu.at}` : ''}`);
console.log(`requests by status: ${Object.entries(byStatus).map(([k, v]) => `${k} ${Math.round(v)}`).join(', ') || '-'}`);
console.log(`429s answered: ${Math.round(byStatus['429'] ?? 0)}`);
console.log(`bandwidth: ${n(bw.sum)}${bw.unit && /^[A-Za-z]{1,8}$/.test(bw.unit) ? ` ${bw.unit}` : ''}`);
