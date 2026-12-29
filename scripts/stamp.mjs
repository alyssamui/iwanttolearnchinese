// Writes site/sw.js with a content hash for every file the app needs offline.
// Run after changing anything in site/ (npm start and the deploy workflow do it for you).
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const site = fileURLToPath(new URL('../site/', import.meta.url));
const files = {};
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) { walk(full); continue; }
    const rel = path.relative(site, full).split(path.sep).join('/');
    if (rel !== 'sw.js') files[rel] = createHash('sha256').update(fs.readFileSync(full)).digest('hex').slice(0, 12);
  }
})(site);
const template = fs.readFileSync(new URL('sw.template.js', import.meta.url), 'utf8');
fs.writeFileSync(path.join(site, 'sw.js'), template.replace('__FILES__', () => JSON.stringify(files, null, 1)));
console.log(`Stamped ${Object.keys(files).length} files`);
