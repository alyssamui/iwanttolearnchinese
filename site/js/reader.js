import { h } from './dom.js';
import { loadBook } from './library.js';
import { clearLookup, makeTappable, words } from './lookup.js';
import { scriptLang, shown, traditionalButton } from './script.js';
import { places, settings } from './store.js';

const SIZES = [1.125, 1.25, 1.5, 1.75, 2, 2.5];

export async function readerView(view, id) {
  const book = await loadBook(id);
  if (!book) { view.replaceChildren(h('p', null, 'That book is not on this device. ', h('a', { href: '#/books' }, 'Back to your books'))); return; }

  const last = book.chapters.length - 1;
  let place = places.value[id] ?? { chapter: 0, paragraph: 0 };
  if (place.chapter > last) place = { chapter: 0, paragraph: 0 };
  let paragraphs = [];

  const name = (c, i) => c.title || (last ? `${i + 1}` : book.title);
  const picker = h('select', { 'aria-label': 'Chapter', lang: 'zh-Hans', onchange: () => go(picker.selectedIndex) },
    book.chapters.map(() => h('option')));
  const nameChapters = () => {
    picker.lang = text.lang = scriptLang();
    book.chapters.forEach((c, i) => { picker.options[i].textContent = shown(name(c, i)); });
  };
  const pinyin = h('button', { onclick: () => { settings.value.pinyin = !settings.value.pinyin; settings.save(); draw(); } }, 'Pinyin');
  const traditional = traditionalButton(() => { track(); nameChapters(); draw(); });
  const resize = (by) => () => {
    const at = SIZES.indexOf(settings.value.size) + by;
    if (SIZES[at]) { settings.value.size = SIZES[at]; settings.save(); draw(); }
  };
  const smaller = h('button', { onclick: resize(-1), 'aria-label': 'Smaller text' }, 'A−');
  const larger = h('button', { onclick: resize(1), 'aria-label': 'Larger text' }, 'A+');
  const text = h('article.hanzi', { lang: 'zh-Hans' });
  makeTappable(text);
  const prev = h('button', { onclick: () => go(place.chapter - 1) }, 'Previous chapter');
  const next = h('button.primary', { onclick: () => go(place.chapter + 1) }, 'Next chapter');

  view.replaceChildren(h('.tools', null, picker, pinyin, traditional, smaller, larger), text, last ? h('.turn', null, prev, next) : '');

  function go(chapter) {
    place = { chapter, paragraph: 0 };
    remember();
    draw();
  }
  function remember() { places.value[id] = place; places.save(); }

  function draw() {
    clearLookup();
    const { chapter, paragraph } = place;
    const c = book.chapters[chapter];
    picker.selectedIndex = chapter;
    pinyin.setAttribute('aria-pressed', settings.value.pinyin);
    smaller.disabled = settings.value.size === SIZES[0];
    larger.disabled = settings.value.size === SIZES.at(-1);
    prev.disabled = chapter === 0;
    next.disabled = chapter === last;
    text.style.setProperty('--size', `${settings.value.size}rem`);
    text.classList.toggle('pinyin', settings.value.pinyin);
    if (c.text === null) {
      paragraphs = [];
      text.replaceChildren(h('p.hint', { lang: 'en' }, 'This chapter has not been downloaded yet. Finish the download from your books.'));
      return;
    }
    const title = name(c, chapter);
    const lines = c.text.split('\n');
    if (lines[0] === title) lines.shift();
    paragraphs = lines.map((l) => h('p', null, words(l, settings.value.pinyin)));
    text.replaceChildren(h('h1', null, words(title, false)), ...paragraphs);
    if (paragraph && paragraphs[paragraph]) paragraphs[paragraph].scrollIntoView();
    else scrollTo(0, 0);
  }

  function track() {
    // First paragraph still showing below the toolbars, by binary search as chapters can be long.
    let lo = 0, hi = paragraphs.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (paragraphs[mid].getBoundingClientRect().bottom > 120) hi = mid; else lo = mid + 1;
    }
    if (paragraphs.length && lo !== place.paragraph) { place.paragraph = lo; remember(); }
  }
  let timer;
  const onScroll = () => { clearTimeout(timer); timer = setTimeout(track, 200); };
  // Phones may freeze or close the app the moment it is hidden, before the timer runs.
  const onHide = () => { if (document.visibilityState === 'hidden') track(); };

  nameChapters();
  draw();
  remember();
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('pagehide', track);
  document.addEventListener('visibilitychange', onHide);
  return () => {
    clearTimeout(timer);
    track();
    removeEventListener('scroll', onScroll);
    removeEventListener('pagehide', track);
    document.removeEventListener('visibilitychange', onHide);
  };
}
