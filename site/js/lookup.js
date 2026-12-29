// Tappable Chinese text, and the panel that explains whatever was tapped.
import { h } from './dom.js';
import { listenToReading, stopSpeaking } from './speech.js';
import { scriptLang, shownWord } from './script.js';
import { syllables, toneOf } from './text.js';

let dict;
let selected = null;
const panel = document.getElementById('lookup');
const wide = matchMedia('(min-width: 62rem)');

export function setDictionary(d) { dict = d; }

/** Elements for a line of Chinese, one span per word. */
export function words(text, withPinyin) {
  return dict.segment(text).map((t) => {
    if (!t.word) return document.createTextNode(t.text);
    const span = h('span.w');
    span.dataset.w = t.text; // always simplified, which is what the dictionary is keyed by
    const glyphs = shownWord(t.text);
    const pinyin = withPinyin && dict.get(t.text)?.readings[0].pinyin;
    if (!pinyin) span.textContent = glyphs;
    else {
      const parts = syllables(t.text, pinyin);
      const chars = parts ? [...glyphs] : [glyphs];
      span.append(...chars.map((c, i) => h('ruby', null, c, h('rt', { lang: 'zh-Latn' }, parts ? parts[i] : pinyin))));
    }
    return span;
  });
}

/** Make a container of words() respond to taps and arrow keys. */
export function makeTappable(container) {
  container.tabIndex = 0;
  container.setAttribute('role', 'group');
  container.setAttribute('aria-label', 'Chinese text. Use the left and right arrow keys to look up words.');
  container.addEventListener('click', (e) => {
    if (!getSelection().isCollapsed) return; // they are selecting text to copy
    const w = e.target.closest('.w');
    if (w) select(w === selected ? null : w); else if (!wide.matches) select(null);
  });
  container.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const all = [...container.querySelectorAll('.w')];
    const at = all.indexOf(selected);
    const next = at < 0 ? all[0] : all[at + (e.key === 'ArrowRight' ? 1 : -1)];
    if (next) { e.preventDefault(); select(next); }
  });
}
addEventListener('keydown', (e) => { if (e.key === 'Escape') select(null); });

function select(span) {
  selected?.classList.remove('on');
  selected = span;
  stopSpeaking();
  if (!span) return idle();
  span.classList.add('on');
  show(span.dataset.w);
  // Keep the tapped word clear of the sheet and the toolbars.
  const box = span.getBoundingClientRect();
  const floor = wide.matches ? innerHeight : panel.getBoundingClientRect().top;
  if (box.bottom > floor - 12 || box.top < 120) scrollBy({ top: box.top - Math.max(130, floor * 0.45) });
}

export function clearLookup() { select(null); }
/** For views with no Chinese text to tap. */
export function hideLookup() { select(null); panel.hidden = true; }

function idle() {
  document.body.classList.remove('looking');
  panel.hidden = !wide.matches;
  panel.replaceChildren(h('p.hint', null, 'Tap a word to see its pinyin and meaning.'));
}
wide.addEventListener('change', () => { if (!selected && document.body.classList.contains('reading-view')) idle(); });

const colored = (pinyin) => pinyin.split(' ').flatMap((s, i) => [i ? ' ' : '', h(`span.t${toneOf(s)}`, null, s)]);

/** `glyph` is how the word was written where it was tapped: 发 may be 發 or 髮. */
function show(word, glyph = shownWord(word), backTo, traditional) {
  const entry = dict.get(word);
  const readings = traditional ? dict.readingsAs(word, traditional) : entry?.readings ?? [];
  const chars = [...word];
  const glyphs = [...glyph];
  const origins = [...(entry?.traditional ?? word)];
  const inWord = readings[0] && syllables(word, readings[0].pinyin);
  const note = h('p.hint', { role: 'status' });
  panel.replaceChildren(
    h('.top', null,
      h('.word', { lang: scriptLang() }, glyph),
      h('div', null,
        backTo && h('button.quiet', { onclick: () => show(backTo) }, 'Back to ', h('span', { lang: scriptLang() }, shownWord(backTo))),
        h('button.quiet', { onclick: clearLookup }, 'Close'))),
    note,
    entry?.level ? h('p.level', null, `HSK ${entry.level === 7 ? '7–9' : entry.level}`) : '',
    ...readings.map((r) => h('.reading', null,
      h('.say', null, h('p.py', { lang: 'zh-Latn' }, colored(r.pinyin)),
        listenToReading(word, r.pinyin, r.pinyin === entry.readings[0].pinyin, note)),
      h(r.meanings.length > 1 ? 'ol' : 'ol.one', null, r.meanings.map((m) => h('li', null, m))))),
    readings.length ? '' : h('p.hint', null, 'Not in the dictionary. It may be a rare character.'),
    chars.length > 1 ? h('.parts', null, chars.map((c, i) => part(c, glyphs[i], origins[i], inWord?.[i], word))) : '',
  );
  panel.hidden = false;
  panel.scrollTop = 0;
  document.body.classList.add('looking');
}

const bare = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** One character of a longer word, glossed with the reading it has in that word. */
function part(char, glyph, traditional, syllable, word) {
  const all = dict.readingsAs(char, traditional);
  const r = (syllable && (all.find((x) => x.pinyin.toLowerCase() === syllable.toLowerCase())
    ?? all.find((x) => bare(x.pinyin) === bare(syllable)))) || all[0];
  return h('button', { onclick: () => show(char, glyph, word, traditional) },
    h('span.c', { lang: scriptLang() }, glyph),
    h('span.py', { lang: 'zh-Latn' }, colored(syllable ?? r?.pinyin ?? '')),
    h('span.gloss', null, r ? r.meanings.slice(0, 3).join('; ') : ''));
}
