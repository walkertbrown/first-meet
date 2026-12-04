// The R2 client against a stand-in S3 server: R2 refuses a PUT without Content-Length (411),
// which is how the Workflow's poses failed to save on staging.
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { R2 } from '../../web/lib/r2';

type Seen = { method: string; url: string; headers: IncomingMessage['headers']; body: string };
const seen: Seen[] = [];
const busyHits = new Map<string, number>();
let server: Server;
let endpoint = '';

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => {
      seen.push({ method: req.method!, url: req.url!, headers: req.headers, body });
      if (req.method === 'PUT' && !req.headers['content-length']) { res.statusCode = 411; return res.end(); }
      // ".../busy-<n>-..." answers 503 its first n times, as a busy R2 does
      const busy = /busy-(\d+)-/.exec(req.url!);
      if (busy) {
        const k = `${req.method} ${req.url}`;
        busyHits.set(k, (busyHits.get(k) ?? 0) + 1);
        if (busyHits.get(k)! <= Number(busy[1])) { res.statusCode = 503; return res.end('SlowDown'); }
      }
      res.statusCode = 200;
      res.end();
    });
  });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>(r => server.close(() => r())));

const client = () => new R2({ R2_ENDPOINT: endpoint, R2_ACCESS_KEY_ID: 'test', R2_SECRET_ACCESS_KEY: 'test', R2_BUCKET: 'b', R2_PREFIX: 'staging/' });

describe('R2 client', () => {
  it('putJson sends Content-Length, the body and a signature', async () => {
    seen.length = 0;
    await client().putJson('poses/a.json', { frames: [1, 2, 3] });
    const req = seen[0];
    expect(req.method).toBe('PUT');
    expect(req.url).toBe('/b/staging/poses/a.json');
    expect(req.headers['content-length']).toBe(String(req.body.length));
    expect(JSON.parse(req.body)).toEqual({ frames: [1, 2, 3] });
    expect(req.headers.authorization).toMatch(/^AWS4-HMAC-SHA256 /);
    expect(req.headers['transfer-encoding']).toBeUndefined();
  });

  it('put sends Content-Length for bytes too', async () => {
    seen.length = 0;
    await client().put('health/ok.txt', new TextEncoder().encode('ok'), 'text/plain');
    expect(seen[0].headers['content-length']).toBe('2');
  });
});

describe('a busy R2 (a 5xx): two more tries for a request that is safe to send again', () => {
  const tries = (key: string, method: string) => seen.filter(x => x.method === method && x.url.includes(key)).length;

  it('a copy that gets 503 twice is made on the third try', async () => {
    await client().copy('samples/good.mp4', 'videos/busy-2-a.mp4');
    expect(tries('busy-2-a', 'PUT')).toBe(3);
  });

  it('three 503s in a row: the copy fails, after three tries and no more', async () => {
    await expect(client().copy('samples/good.mp4', 'videos/busy-3-b.mp4')).rejects.toThrow('R2 copy 503');
    expect(tries('busy-3-b', 'PUT')).toBe(3);
  });

  it('HEAD and a JSON PUT are tried again too', async () => {
    expect(await client().head('videos/busy-1-c.mp4')).toMatchObject({ bytes: 0 });
    expect(tries('busy-1-c', 'HEAD')).toBe(2);
    await client().putJson('poses/busy-1-d.json', { ok: true });
    expect(tries('busy-1-d', 'PUT')).toBe(2);
  });

  it("starting an upload (a POST) isn’t sent twice", async () => {
    await expect(client().startUpload('videos/busy-1-e.webm', 'video/webm')).rejects.toThrow('R2 start upload 503');
    expect(tries('busy-1-e', 'POST')).toBe(1);
  });

  it('a kept training clip\'s link signs its size and type, and runs out in 10 minutes (NerdCider, phase 7, item 2)', async () => {
    const u = new URL(await client().signedPutSized('training/l/j.webm', 1234, 'video/webm'));
    expect(u.searchParams.get('X-Amz-SignedHeaders')).toBe('content-length;content-type;host');
    expect(u.searchParams.get('X-Amz-Expires')).toBe('600');
    const other = new URL(await client().signedPutSized('training/l/j.webm', 1235, 'video/webm'));
    // the same key at another size is another signature: a body of any other size doesn't match
    expect(other.searchParams.get('X-Amz-Signature')).not.toBe(u.searchParams.get('X-Amz-Signature'));
  });
});
