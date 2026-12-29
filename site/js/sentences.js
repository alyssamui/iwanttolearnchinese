import { h } from './dom.js';
import { clearLookup, makeTappable, words } from './lookup.js';
import { scriptLang, traditionalButton } from './script.js';
import { learned, settings } from './store.js';
import { listenToText, stopSpeaking } from './speech.js';
import { answer, now, pick } from './schedule.js';

const LEVELS = ['HSK 1', 'HSK 2', 'HSK 3', 'HSK 4', 'HSK 5', 'HSK 6', 'Advanced'];
let all;

async function load() {
  if (all) return all;
  const res = await fetch('data/sentences.txt');
  if (!res.ok) throw new Error('The sentences have not been saved on this device yet. Connect to the internet and try again.');
  all = (await res.text()).split('\n').map((l) => {
    const [id, author, level, zh, en] = l.split('\t');
    return { id, author, level: +level, zh, en };
  });
  return all;
}

export async function sentencesView(view) {
  await load();
  let pool, current, showPinyin = false;

  const level = h('select', { 'aria-label': 'Level', onchange: () => { settings.value.level = +level.value; settings.save(); setLevel(); } },
    LEVELS.map((l, i) => h('option', { value: `${i + 1}` }, l)));
  level.value = settings.value.level;
  const count = h('p', { role: 'status' });
  const zh = h('.hanzi', { lang: 'zh-Hans' });
  makeTappable(zh);
  const english = h('p.english');
  const source = h('p.source');
  const card = h('.card', null, zh, english, source);
  const pinyin = h('button', { onclick: () => { showPinyin = !showPinyin; draw(); } }, 'Pinyin');
  const meaning = h('button', { onclick: () => { english.textContent = english.textContent ? '' : current.en; meaning.setAttribute('aria-pressed', !!english.textContent); } }, 'English');
  const respond = (gotIt) => () => {
    learned.value[current.id] = answer(learned.value[current.id], gotIt);
    learned.save();
    next();
  };
  const note = h('p.hint', { role: 'status' });
  const buttons = h('div', null,
    note,
    h('.row', null, listenToText(() => current.zh, note), pinyin, traditionalButton(draw), meaning),
    h('.row', null, h('button', { onclick: respond(false) }, 'Show again soon'), h('button.primary', { onclick: respond(true) }, 'Got it')));

  view.replaceChildren(h('.study', null, h('.head', null, level, count), card, buttons));

  function setLevel() { pool = all.filter((s) => s.level === settings.value.level); current = null; next(); }

  function next() {
    current = pick(pool, learned.value, { skip: current?.id });
    showPinyin = false;
    note.textContent = '';
    english.textContent = '';
    meaning.setAttribute('aria-pressed', false);
    let known = 0, due = 0;
    for (const s of pool) {
      const st = learned.value[s.id];
      if (st?.[0]) known++;
      if (st && st[1] <= now()) due++;
    }
    count.textContent = `${known.toLocaleString()} of ${pool.length.toLocaleString()} learned${due ? `, ${due} to review` : ''}`;
    buttons.hidden = !current;
    draw();
  }

  function draw() {
    clearLookup();
    if (!current) {
      zh.replaceChildren();
      source.textContent = 'You have been through every sentence at this level. Reviews will appear here when they are due, or choose another level.';
      return;
    }
    pinyin.setAttribute('aria-pressed', showPinyin);
    zh.classList.toggle('pinyin', showPinyin);
    zh.lang = scriptLang();
    zh.replaceChildren(...words(current.zh, showPinyin));
    source.replaceChildren('Sentence by ', h('a', { href: `https://tatoeba.org/en/sentences/show/${current.id}`, target: '_blank', rel: 'noopener' }, `${current.author} on Tatoeba`));
  }

  setLevel();
  return stopSpeaking;
}
