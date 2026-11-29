// Bundles the Vercel-shaped sources into a single ES-module Cloudflare Worker.
// Run with: npm run build:worker
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

const index = read('src/index.js');
const ui = read('src/ui.js').replace(/^export const /m, 'const ');
const amnezia = read('src/amnezia.js').replace(/^export const /m, 'const ');

const out = index
  .replace("import { UI_HTML } from './ui.js';", ui)
  .replace("import { AMNEZIA_HTML } from './amnezia.js';", amnezia);

if (/^import /m.test(out)) {
  throw new Error('Unresolved import left in worker bundle');
}
writeFileSync(new URL('dist/worker.js', root), out, 'utf8');
console.log('dist/worker.js built (' + out.length + ' chars)');
