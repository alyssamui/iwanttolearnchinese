// Packs spoken Mandarin recordings into site/data/audio/. Needs git on the PATH.
// Source: https://github.com/hugolpz/audio-cmn (CC BY-SA), fetched to the system temp folder.
// Usage: node scripts/build-audio.mjs [existing clone]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Dictionary } from '../site/js/text.js';

const PACK = 1.2e6; // bytes; one lookup loads one pack
const clone = process.argv[2] ?? path.join(os.tmpdir(), 'audio-cmn');
if (!fs.existsSync(path.join(clone, '24k-abr'))) {
  const git = (...args) => execFileSync('git', args, { stdio: 'inherit' });
  git('clone', '--depth', '1', '--filter=blob:none', '--sparse', 'https://github.com/hugolpz/audio-cmn', clone);
  git('-C', clone, 'sparse-checkout', 'set', '24k-abr');
}
const data = fileURLToPath(new URL('../site/data/', import.meta.url));
const dict = new Dictionary(fs.readFileSync(path.join(data, 'dict.txt'), 'utf8'));
const list = (dir) => fs.readdirSync(path.join(clone, '24k-abr', dir)).filter((f) => f.endsWith('.mp3')).sort()
  .map((f) => [f.slice(4, -4), path.join(clone, '24k-abr', dir, f)]);

// Every syllable, then whole words. Single characters are left out: their syllable says which reading it is.
const words = list('hsk');
const clips = list('syllabs').map(([k, f]) => [k.replace(/^_/, '').replace(/^([jqxy])v/, '$1u'), f]);
const have = new Set(clips.map(([k]) => k));
// The syllable set lacks these neutral-tone particles, but they were recorded as words.
for (const [key, word] of Object.entries({ de5: '的', le5: '了', zhe5: '着', ma5: '吗', ne5: '呢', ba5: '吧', men5: '们' })) {
  const hit = !have.has(key) && words.find(([w]) => w === word);
  if (hit) clips.push([key, hit[1]]);
}
clips.push(...words.filter(([w]) => [...w].length > 1 && dict.has(w)));

const out = path.join(data, 'audio');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const index = [];
let pack = [], size = 0, n = 0;
const flush = () => { if (size) fs.writeFileSync(path.join(out, `${n++}.bin`), Buffer.concat(pack)); pack = []; size = 0; };
const seen = new Set();
for (const [key, file] of clips) {
  if (seen.has(key)) continue;
  seen.add(key);
  const bytes = fs.readFileSync(file);
  if (size + bytes.length > PACK) flush();
  index.push(`${key}\t${n}\t${size}\t${bytes.length}`);
  pack.push(bytes);
  size += bytes.length;
}
flush();
fs.writeFileSync(path.join(out, 'index.txt'), index.join('\n'));
console.log(`${index.length} clips in ${n} packs`);
