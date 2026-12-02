// A 'use client' module's exports reach server code as client references: a component works, but a plain
// object, string or number is an empty stand-in there (on phase 6, "Email me a link" rendered as a blank
// button). So no server file imports a value that isn't a function from a 'use client' module.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const web = join(__dirname, '../../web');
const files: string[] = [];
(function walk(d: string) {
  for (const f of readdirSync(d)) {
    if (f === '.next' || f === 'node_modules') continue;
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p); else if (/\.tsx?$/.test(f)) files.push(p);
  }
})(web);
const src = new Map(files.map(f => [f, readFileSync(f, 'utf8')]));
const isClient = (f: string) => /^\s*['"]use client['"]/.test(src.get(f)!);
/** The names a client module exports as plain values: `export const X = <not a function>`. */
const values = (f: string) => new Set([...src.get(f)!.matchAll(/^export (?:const|let|var) (\w+)\s*(?::[^=]+)?=\s*(.)/gm)]
  .filter(m => !/[(f]/.test(m[2])).map(m => m[1]));
const resolve = (spec: string) => {
  const base = join(web, spec.replace(/^@\//, ''));
  return ['.tsx', '.ts', '/index.tsx', '/index.ts'].map(e => base + e).find(p => src.has(p));
};

describe("server code imports only functions from 'use client' modules", () => {
  it('finds join-forms.tsx as a client module', () => expect(isClient(join(web, 'components/join-forms.tsx'))).toBe(true));
  it('no server file imports a client module’s plain value', () => {
    const bad: string[] = [];
    for (const f of files) {
      if (isClient(f)) continue;
      for (const m of src.get(f)!.matchAll(/^import\s+(?!type\b)\{([^}]+)\}\s+from\s+'(@\/[^']+)'/gm)) {
        const target = resolve(m[2]);
        if (!target || !isClient(target)) continue;
        const vals = values(target);
        for (const name of m[1].split(',').map(s => s.trim().replace(/^type\s+.*/, '').split(/\s+as\s+/)[0]).filter(Boolean)) {
          if (vals.has(name)) bad.push(`${relative(web, f)} imports ${name} from ${m[2]}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});
