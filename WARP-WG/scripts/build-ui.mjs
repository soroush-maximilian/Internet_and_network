// Regenerates src/amnezia.js from src/amnezia.html.
// Run with: npm run build:ui
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const html = readFileSync(new URL('src/amnezia.html', root), 'utf8');
const out =
  '// Generated from src/amnezia.html — do not edit by hand.\n' +
  '// Run `npm run build:ui` after changing the HTML source.\n' +
  'export const AMNEZIA_HTML = ' + JSON.stringify(html) + ';\n';
writeFileSync(new URL('src/amnezia.js', root), out, 'utf8');
console.log('src/amnezia.js regenerated (' + html.length + ' chars of HTML)');
