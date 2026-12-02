// The card PNG drawer's thread (see card-draw.ts): Satori and resvg, which block whatever thread they run on.
// It gets the card fonts once, then a plain element tree and a size per message, and answers with the PNG.
import { readlinkSync } from 'node:fs';
import { setPriority } from 'node:os';
import { parentPort, workerData } from 'node:worker_threads';

// The lowest CPU priority, for this thread only (Linux's nice is per thread): on staging's 0.1 CPU a Story takes
// about 22 s, and five clips queued at once (ten cards drawn ahead) held the server thread past Render's 5 s
// health check twice on Dec 1, and staging was restarted. Now a drawing only gets the CPU the server leaves.
try {
  setPriority(Number(readlinkSync('/proc/thread-self').split('/').pop()), 19);
} catch {
  // not Linux (a laptop): the thread keeps its priority
}

const { ImageResponse } = await import('next/dist/compiled/@vercel/og/index.node.js');

parentPort.on('message', async ({ id, tree, size }) => {
  try {
    const png = await new ImageResponse(tree, { ...size, fonts: workerData.fonts }).arrayBuffer();
    parentPort.postMessage({ id, png }, [png]);
  } catch (e) {
    parentPort.postMessage({ id, error: String(e?.stack ?? e) });
  }
});
