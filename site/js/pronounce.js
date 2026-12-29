// Works out which recordings to play for a piece of text. No DOM or audio here, so it can be tested in Node.
import { syllables, toneOf } from './text.js';

/** "nǚ" to { base: "nü", tone: 3 } */
function parse(syllable) {
  const base = syllable.toLowerCase().normalize('NFD').replace(/[\u0300\u0301\u0304\u030c]/g, '').normalize('NFC');
  return { base, tone: toneOf(syllable) };
}

/** Tone changes that every speaker makes: 不 and 一 before other tones, and a third tone before another. */
function sandhi(list) {
  const original = list.map((s) => s.tone);
  list.forEach((s, i) => {
    const next = list[i + 1];
    if (!next || next.pauseBefore) return;
    const t = original[i + 1];
    if (s.char === '不' && t === 4) s.tone = 2;
    else if (s.char === '一' && s.alone && t !== 5) s.tone = t === 4 ? 2 : 4;
    else if (original[i] === 3 && t === 3 && (next.word === s.word || s.alone)) s.tone = 2;
  });
}

/** Recording for a syllable; a neutral tone with none of its own borrows another, played short and soft. */
function clipFor({ base, tone }, has) {
  const b = base.replace('ü', 'v');
  const key = (t) => [`${b}${t}`, `${b.replace(/^([jqxy])v/, '$1u')}${t}`].find(has);
  const exact = key(tone);
  if (exact) return { clip: exact };
  if (b === 'r') return has('er2') ? { clip: 'er2', soft: true } : null;
  const other = (tone === 5 ? [4, 1, 3, 2] : [5]).map(key).find(Boolean);
  return other ? { clip: other, soft: tone === 5 } : null;
}

/** @returns {{clip?: string, soft?: boolean, pause?: number}[]} */
export function planReading(word, pinyin, has, isMain) {
  if (isMain && [...word].length > 1 && has(word)) return [{ clip: word }];
  const chars = syllables(word, pinyin) ? [...word] : [];
  const list = pinyin.split(' ').map((s, i) => ({ ...parse(s), char: chars[i], word }));
  sandhi(list);
  return list.map((s) => clipFor(s, has)).filter(Boolean);
}

export function planText(text, dict, has) {
  const list = [];
  const out = [];
  let pause = 0;
  dict.segment(text).forEach((t, w) => {
    if (!t.word) {
      pause = /[。！？；…!?;\n]/.test(t.text) ? 0.4 : /[，、：—,:]/.test(t.text) ? 0.22 : pause;
      return;
    }
    const pinyin = dict.get(t.text)?.readings[0].pinyin;
    if (!pinyin) return;
    const chars = [...t.text];
    pinyin.split(' ').forEach((s, i) => {
      list.push({ ...parse(s), char: chars[i], word: w, text: t.text, start: i === 0, alone: chars.length === 1, pauseBefore: pause });
      pause = 0;
    });
  });
  sandhi(list);
  for (const s of list) {
    if (s.pauseBefore && out.length) out.push({ pause: s.pauseBefore });
    if (!s.alone && has(s.text)) { if (s.start) out.push({ clip: s.text }); continue; }
    const clip = clipFor(s, has);
    if (clip) out.push(clip);
  }
  return out;
}
