// Downloads the preloaded public-domain books from Chinese Wikisource. Slow on purpose: the site throttles.
// Usage: node scripts/build-books.mjs [id ...]   (no ids = every book not built yet)
import fs from 'node:fs';
import { openBook, downloadChapters } from '../site/js/wikisource.js';
import { parseConversion, splitLong, toSimplified } from '../site/js/text.js';

const single = (title, page = title) => ({ title, page, text: null });
const BOOKS = [
  { id: 'sanwen', title: '现代散文四篇', english: 'Four Short Essays', author: '许地山、朱自清', note: 'A page or two each. A good place to start.',
    pages: [single('落花生', '落花生 (許地山)'), single('匆匆'), single('背影'), single('荷塘月色')] },
  { id: 'nahan', title: '呐喊', english: 'Call to Arms', author: '鲁迅', note: 'Lu Xun’s first story collection.', page: '吶喊', front: '自序' },
  { id: 'zhaohua-xishi', title: '朝花夕拾', english: 'Dawn Blossoms Plucked at Dusk', author: '鲁迅', note: 'Lu Xun’s childhood memories.', page: '朝花夕拾' },
  { id: 'xiyouji', title: '西游记', english: 'Journey to the West', author: '吴承恩', note: 'The Monkey King classic. Older language, 100 chapters.', page: '西遊記' },
];

const data = new URL('../site/data/', import.meta.url);
const t2s = parseConversion(fs.readFileSync(new URL('t2s.txt', data), 'utf8'));
const only = process.argv.slice(2);

for (const b of BOOKS) {
  const file = new URL(`books/${b.id}.json`, data);
  if (only.length ? !only.includes(b.id) : fs.existsSync(file)) continue;
  const chapters = b.pages ?? (await openBook(b.page)).chapters;
  if (!b.pages && !chapters[0].page) { // text on the contents page itself: a preface, or a repeat of chapter one
    if (b.front) chapters[0].title = b.front; else chapters.shift();
  }
  const partial = new URL(`../.sources/${b.id}.partial.json`, import.meta.url);
  if (fs.existsSync(partial)) { // an earlier run was interrupted
    const had = new Map(JSON.parse(fs.readFileSync(partial)).map((c) => [c.page, c.text]));
    for (const c of chapters) c.text ??= had.get(c.page) ?? null;
  }
  await downloadChapters(chapters, () => {
    fs.writeFileSync(partial, JSON.stringify(chapters));
    console.log(b.id, chapters.filter((c) => c.text !== null).length, '/', chapters.length);
  }, { onWait: (s) => console.log(`throttled, waiting ${s}s`) });
  const done = chapters.filter((c) => c.text).flatMap((c) =>
    splitLong({ title: toSimplified(c.title, t2s).replace(/一作“[^”]*”/g, '') || b.title, text: toSimplified(c.text, t2s) }));
  fs.writeFileSync(file, JSON.stringify({ chapters: done }));
  console.log(b.id, done.length, 'chapters', done.reduce((n, c) => n + c.text.length, 0), 'chars');
}
const index = BOOKS.map(({ id, title, english, author, note }) => {
  const file = new URL(`books/${id}.json`, data);
  return fs.existsSync(file) && { id, title, english, author, note, chapters: JSON.parse(fs.readFileSync(file)).chapters.length };
}).filter(Boolean);
fs.writeFileSync(new URL('books/index.json', data), JSON.stringify(index, null, 1));
