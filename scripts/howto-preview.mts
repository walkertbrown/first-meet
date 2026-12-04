// Renders every how-to and warm-up drawing (components/howto.tsx) to one static HTML file, Day and
// Lights down side by side, for looking at the drawings outside the app.
//   npx tsx scripts/howto-preview.mts <out.html>
import { readFileSync, writeFileSync } from 'node:fs';
import Module from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = process.argv[2];
if (!out) {
  console.error('usage: npx tsx scripts/howto-preview.mts <out.html>');
  process.exit(1);
}
// the component imports its stylesheet, as Next does; here (tsx loads it through require) a .css
// import is an empty module
type Loaders = Record<string, (m: { exports: unknown }) => void>;
(Module as unknown as { _extensions: Loaders })._extensions['.css'] = (m) => { m.exports = {}; };

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const React = await import('react');
const { createElement } = React;
// tsx compiles the component's JSX to React.createElement (there's no root tsconfig to say otherwise)
Object.assign(globalThis, { React });
const { renderToStaticMarkup } = await import('react-dom/server');
const { HowTo, WarmupDrawing, MOVEMENTS } = await import('../web/components/howto.tsx');

const globals = readFileSync(join(root, 'web/app/globals.css'), 'utf8');
const block = (start: string) => globals.slice(globals.indexOf(start), globals.indexOf('}', globals.indexOf(start)));
const tokens = (css: string) => ['--chalk', '--ink', '--ink-2', '--ink-3', '--rule']
  .map((v) => `${v}:${new RegExp(`${v}:\\s*([^;]+);`).exec(css)?.[1]}`).join(';');
const eyebrow = /\.eyebrow\s*\{[^}]*\}/.exec(globals)?.[0] ?? '';

const items = Object.entries(MOVEMENTS).map(([k, m]) => {
  const title = 'name' in m ? `${m.name}${m.homeName ? ` · Home: ${m.homeName}` : ''}` : 'Warm-up';
  const body = 'howto' in m ? createElement(HowTo, { k }) : createElement(WarmupDrawing, { k });
  return `<section><h2>${title} <code>${k}</code></h2>${renderToStaticMarkup(body)}</section>`;
}).join('');

writeFileSync(out, `<!doctype html><html><head><meta charset="utf-8"><title>How-to drawings</title><style>
body{margin:0;font:15px/22px Verdana,sans-serif;display:grid;grid-template-columns:repeat(2,600px)}
.col{padding:16px;background:var(--chalk);color:var(--ink)}
.day{${tokens(block(':root {'))}}
.dark{${tokens(block(':root[data-theme="dark"]'))}}
h2{font-size:15px;margin:24px 0 8px;color:var(--ink)} code{color:var(--ink-3);font-weight:400}
${eyebrow.replace('var(--font-display)', '"Arial Narrow",sans-serif')}
${readFileSync(join(root, 'web/app/howto.css'), 'utf8')}
</style></head><body><div class="col day">${items}</div><div class="col dark">${items}</div></body></html>`);
console.log(`wrote ${out}`);
