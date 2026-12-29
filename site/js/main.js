import { h } from './dom.js';
import { Dictionary, parseConversion } from './text.js';
import { clearLookup, hideLookup, setDictionary } from './lookup.js';
import { libraryView, setLibrary } from './library.js';
import { setScriptDictionary } from './script.js';
import { setSpeechDictionary } from './speech.js';
import { readerView } from './reader.js';
import { sentencesView } from './sentences.js';

const view = document.getElementById('view');
let leave = null;
let turn = 0;

async function route() {
  const mine = ++turn;
  leave?.();
  leave = null;
  const [, page = 'books', id] = location.hash.split('/');
  const reading = page === 'read' || page === 'sentences';
  for (const a of document.querySelectorAll('[data-tab]')) {
    a.toggleAttribute('aria-current', a.dataset.tab === (page === 'sentences' ? 'sentences' : 'books'));
    if (a.hasAttribute('aria-current')) a.setAttribute('aria-current', 'page');
  }
  document.body.classList.toggle('reading-view', reading);
  if (reading) clearLookup(); else hideLookup();
  scrollTo(0, 0);
  try {
    const done = page === 'read' ? await readerView(view, decodeURIComponent(id))
      : page === 'sentences' ? await sentencesView(view) : await libraryView(view);
    if (mine === turn) leave = done; else done?.();
  } catch (e) {
    if (mine === turn) view.replaceChildren(h('p.error', { role: 'alert' }, e.message));
  }
}

const text = async (path) => {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`Could not load ${path}`);
  return res.text();
};

async function offline() {
  const el = document.getElementById('offline');
  if (!('serviceWorker' in navigator)) { el.textContent = 'Offline use is not supported in this browser'; return; }
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data.saving) el.textContent = `Saving for offline: ${e.data.saving}%`;
    if (e.data.failed) el.textContent = 'Offline copy incomplete. Reload to retry.';
    if (e.data.saved) el.textContent = 'Ready offline';
  });
  try {
    if (!navigator.serviceWorker.controller) el.textContent = 'Saving for offline…';
    await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    await navigator.serviceWorker.ready;
    el.textContent = 'Ready offline';
  } catch {
    if (!navigator.serviceWorker.controller) el.textContent = 'Could not save for offline use';
    else el.textContent = 'Ready offline';
  }
}

try {
  const [dict, t2s, index] = await Promise.all([text('data/dict.txt'), text('data/t2s.txt'), text('data/books/index.json')]);
  const dictionary = new Dictionary(dict);
  setDictionary(dictionary);
  setScriptDictionary(dictionary);
  setSpeechDictionary(dictionary);
  setLibrary(JSON.parse(index), parseConversion(t2s));
  addEventListener('hashchange', route);
  addEventListener('library-changed', () => { if (/^(#\/books|#?\/?)$/.test(location.hash)) route(); });
  await route();
} catch {
  view.replaceChildren(h('p.error', { role: 'alert' }, 'Could not load the dictionary. Connect to the internet once so it can be saved, then reload.'));
}
offline();
