import { h } from './dom.js';
import { books, places } from './store.js';
import { fromText, readFile } from './importers.js';
import { downloadChapters, openBook, search } from './wikisource.js';
import { scriptLang, shown } from './script.js';
import { toSimplified } from './text.js';

let preloaded = [];
let t2s;
const downloads = new Map(); // book id -> status line while downloading

export function setLibrary(index, conversion) { preloaded = index; t2s = conversion; }

export async function loadBook(id) {
  const info = preloaded.find((b) => b.id === id);
  if (!info) return books.get(id);
  const res = await fetch(`data/books/${id}.json`);
  if (!res.ok) throw new Error('This book has not been saved on this device yet. Connect to the internet and try again.');
  return { ...info, ...await res.json() };
}

const simplify = (chapters) => chapters.map((c) => ({
  ...c, title: toSimplified(c.title, t2s), text: c.text && toSimplified(c.text, t2s),
}));

async function save({ title, chapters, source }) {
  const book = { id: `my-${Date.now().toString(36)}`, title: toSimplified(title, t2s), source, added: Date.now(), chapters: simplify(chapters) };
  await books.put(book);
  navigator.storage?.persist?.(); // ask the browser not to evict saved books
  return book;
}

const left = (book) => book.chapters.filter((c) => c.text === null).length;

async function download(book) {
  if (downloads.has(book.id)) return;
  const report = (msg) => {
    downloads.set(book.id, msg);
    const el = document.querySelector(`[data-status="${book.id}"]`);
    if (el) el.textContent = msg;
  };
  report('Starting download…');
  const stop = new AbortController();
  let gone = false;
  let unsaved = 0;
  const keep = async () => {
    // Deleted while downloading: do not bring it back.
    if (!await books.get(book.id)) { gone = true; stop.abort(); return; }
    await books.put({ ...book, chapters: simplify(book.chapters) });
    unsaved = 0;
  };
  try {
    await downloadChapters(book.chapters, async () => {
      const total = book.chapters.length;
      report(`Saving chapter ${total - left(book)} of ${total}…`);
      if (++unsaved >= 5 || total - left(book) === 1) await keep();
    }, { signal: stop.signal, onWait: () => report('Wikisource asked for a pause. Continuing shortly…') });
    await keep();
  } catch (e) {
    if (!gone) { await keep().catch(() => {}); }
  } finally {
    downloads.delete(book.id);
    dispatchEvent(new Event('library-changed'));
  }
}

export async function libraryView(view) {
  const mine = (await books.all()).sort((a, b) => b.added - a.added);

  const row = (b, count, extra) => {
    const at = places.value[b.id];
    return h('li', null,
      h('a.open', { href: `#/read/${b.id}` },
        h('.name', { lang: scriptLang() }, shown(b.title)),
        h('.meta', null, [b.english, b.note].filter(Boolean).join('. ') || `${count} ${count === 1 ? 'chapter' : 'chapters'}`),
        at ? h('.place', null, count > 1 ? `Continue at chapter ${at.chapter + 1} of ${count}` : 'Continue reading') : ''),
      extra ?? '');
  };

  const myRow = (b) => {
    const missing = left(b);
    const li = row(b, b.chapters.length, h('button.quiet', {
      'aria-label': `Delete ${b.title}`,
      onclick: async () => {
        if (!confirm(`Delete “${b.title}” from this device?`)) return;
        await books.remove(b.id);
        delete places.value[b.id]; places.save();
        dispatchEvent(new Event('library-changed'));
      },
    }, 'Delete'));
    if (downloads.has(b.id)) li.firstChild.append(h('.meta', { 'data-status': b.id, role: 'status' }, downloads.get(b.id)));
    else if (missing) {
      li.lastChild.before(h('button', { onclick: () => { download(b); dispatchEvent(new Event('library-changed')); } },
        `Download ${missing} more`));
    }
    return li;
  };

  const status = h('p', { role: 'status' });
  const say = (msg, bad) => { status.textContent = msg; status.className = bad ? 'error' : 'hint'; };
  const results = h('ul.shelf.results', { hidden: true });
  const box = h('input', { type: 'search', 'aria-label': 'Book title or author in Chinese', placeholder: 'Title or author, e.g. 三国演义', lang: 'zh-Hans' });

  const add = async (page) => {
    results.hidden = true;
    say(`Opening ${page}…`);
    try {
      const { versions, chapters } = await openBook(page);
      if (versions) { say('This book has several editions. Pick one:'); return list(versions); }
      const book = await save({ title: page.replace(/ \(.*\)$/, ''), chapters, source: `Wikisource: ${page}` });
      if (left(book)) download(book);
      else return void (location.hash = `#/read/${book.id}`);
      dispatchEvent(new Event('library-changed'));
    } catch (e) { say(problem(e), true); }
  };
  const list = (found) => {
    results.replaceChildren(...found.map((r) => h('li', null,
      h('.text', { lang: scriptLang() }, h('.name', null, shown(toSimplified(r.title, t2s))), r.snippet ? h('.meta', null, shown(toSimplified(r.snippet, t2s))) : ''),
      h('button', { onclick: () => add(r.page ?? r.title), 'aria-label': `Add ${toSimplified(r.title, t2s)}` }, 'Add'))));
    results.hidden = false;
  };
  const onSearch = async (e) => {
    e.preventDefault();
    const q = box.value.trim();
    if (!q) return box.focus();
    results.hidden = true;
    say('Searching…');
    try {
      const found = await search(q);
      say(found.length ? '' : 'Nothing found. Try the title in Chinese characters, or upload the text instead.');
      if (found.length) list(found);
    } catch (err) { say(problem(err), true); }
  };

  const importing = async (make) => {
    say('Reading…');
    try { location.hash = `#/read/${(await save(await make())).id}`; } catch (e) { say(problem(e), true); }
  };
  const title = h('input', { type: 'text', id: 'paste-title', lang: 'zh-Hans' });
  const text = h('textarea', { id: 'paste-text', lang: 'zh-Hans' });

  view.replaceChildren(h('.library', null,
    h('section', null, h('h2', null, 'Your books'),
      h('ul.shelf', null, mine.map(myRow), preloaded.map((b) => row(b, b.chapters)))),
    h('section.add', null, h('h2', null, 'Add a book'),
      h('form.row', { onsubmit: onSearch }, box, h('button.primary', { type: 'submit' }, 'Search Wikisource')),
      status, results,
      h('.row', null,
        h('label.file', null, 'Upload a .txt or .epub file', h('input', {
          type: 'file', accept: '.txt,.epub,text/plain,application/epub+zip',
          onchange: (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importing(() => readFile(f)); },
        }))),
      h('details', null, h('summary', null, 'Paste text instead'),
        h('p', null, h('label', { for: 'paste-title' }, 'Title'), title),
        h('p', null, h('label', { for: 'paste-text' }, 'Chinese text'), text),
        h('button', { onclick: () => importing(() => fromText(title.value.trim() || text.value.trim().slice(0, 12), text.value)) }, 'Add text'))),
    h('p.credits', null, 'Dictionary: ', ext('https://cc-cedict.org/', 'CC-CEDICT'), ' (CC BY-SA 4.0). Sentences: ',
      ext('https://tatoeba.org/', 'Tatoeba'), ' (CC BY 2.0). Recordings: ',
      ext('https://github.com/hugolpz/audio-cmn', 'Yue Tan and Chen Wang, audio-cmn'), ' (CC BY-SA). Books: ', ext('https://zh.wikisource.org/', 'Chinese Wikisource'), '.')));
}

const ext = (href, label) => h('a', { href, target: '_blank', rel: 'noopener' }, label);

function problem(e) {
  if (!navigator.onLine) return 'You are offline. Searching needs a connection, but everything under “Your books” still works.';
  return e.message;
}
