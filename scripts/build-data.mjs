// Turns .sources/ (see fetch_sources.py) into the compact files the app loads.
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Dictionary, HAN, convert, parseConversion } from '../site/js/text.js';
import { toneMarks, tidyMeaning } from './cedict.mjs';

const root = new URL('../', import.meta.url);
const src = (f) => fs.readFileSync(new URL(`.sources/${f}`, root));
const out = (f, s) => {
  fs.writeFileSync(new URL(`site/data/${f}`, root), s);
  console.log(f, (s.length / 1e6).toFixed(2), 'M chars');
};
const allHan = (w) => [...w].every((c) => HAN.test(c));

// Traditional to simplified
let pairs = '';
for (const line of src('TSCharacters.txt').toString().split('\n')) {
  if (!line || line.startsWith('#')) continue;
  const [t, s] = line.split('\t');
  const first = s.split(' ')[0].trim();
  if (t !== first) pairs += t + first;
}
out('t2s.txt', pairs);
const t2s = parseConversion(pairs);

// Word frequencies, HSK levels (2021 standard; 7 stands for the combined 7-9 band), usual readings
const freq = new Map(src('dict.txt').toString().split('\n').map((l) => l.split(' ')).map(([w, f]) => [w, +f]));
const hsk = new Map();
for (const e of JSON.parse(src('complete.min.json'))) {
  const n = e.l.filter((l) => l[0] === 'n').map((l) => parseInt(l.slice(1), 10));
  if (n.length) hsk.set(e.s, Math.min(...n, 7));
}
const usual = new Map();
for (const m of src('kHanyuPinlu.txt').toString().matchAll(/^U\+\w+: (\S+)\s+# (\S)/gmu)) usual.set(m[2], m[1].split(','));
// Most common reading when the character stands alone, where the source orders by overall use.
for (const [c, p] of Object.entries({ 长: 'cháng', 还: 'hái', 得: 'de', 地: 'de', 着: 'zhe', 都: 'dōu', 只: 'zhǐ', 为: 'wèi', 和: 'hé', 好: 'hǎo', 要: 'yào', 大: 'dà', 会: 'huì', 没: 'méi', 说: 'shuō', 看: 'kàn', 那: 'nà', 了: 'le', 过: 'guò', 给: 'gěi', 行: 'xíng', 东西: 'dōng xi', 地方: 'dì fang', 多少: 'duō shao', 便: 'biàn', 吧: 'ba', 吗: 'ma', 呢: 'ne', 啊: 'a' })) usual.set(c, [p]);

// Usual traditional forms of single characters, most common first
const s2t = new Map();
for (const line of src('STCharacters.txt').toString().split('\n')) {
  if (!line || line.startsWith('#')) continue;
  const [s, t] = line.split('\t');
  s2t.set(s, t.trim().split(' '));
}
// Standing alone these usually mean "inside" and "o'clock".
s2t.set('里', ['裡']);
s2t.set('钟', ['鐘']);

// CC-CEDICT, grouped by simplified word, then by reading
const words = new Map();
const forms = new Map(); // word -> [{traditional, pinyin}], leaving out mere variants
for (const line of gunzipSync(src('cedict_1_0_ts_utf-8_mdbg.txt.gz')).toString().split(/\r?\n/)) {
  const m = /^(\S+) (\S+) \[([^\]]+)\] \/(.*)\/$/.exec(line);
  if (!m || !allHan(m[2])) continue;
  const [, trad, simp, py, defs] = m;
  const pinyin = toneMarks(py);
  if (!/^(old |archaic |Japanese |erroneous |ancient )?variant of /i.test(defs)) {
    if (!forms.has(simp)) forms.set(simp, []);
    forms.get(simp).push({ trad, pinyin });
  }
  if (!words.has(simp)) words.set(simp, new Map());
  const readings = words.get(simp);
  if (!readings.has(pinyin)) readings.set(pinyin, new Set());
  for (const d of defs.split('/')) if (d) readings.get(pinyin).add(tidyMeaning(d).replace(/\t/g, ' '));
}
const isVariant = (d) => /^(old |archaic |Japanese |erroneous |ancient )?variant of /i.test(d);
/** The traditional form to show for a word, given its most common reading. */
function traditional(word, pinyin) {
  const all = forms.get(word) ?? [];
  if ([...word].length === 1) {
    const usualForm = (s2t.get(word) ?? []).find((t) => all.some((f) => f.trad === t));
    if (usualForm) return usualForm;
  }
  return (all.find((f) => f.pinyin === pinyin) ?? all[0])?.trad ?? word;
}
/** For a character that merges several traditional ones: "|" and those this reading belongs to. */
function merged(word, pinyin) {
  const all = forms.get(word) ?? [];
  if ([...word].length > 1 || new Set(all.map((f) => f.trad)).size < 2) return '';
  const own = new Set(all.filter((f) => f.pinyin === pinyin).map((f) => f.trad));
  return own.size ? `|${[...own].join('')}` : '';
}
const lines = [];
for (const [word, readings] of words) {
  const rank = ([pinyin, defs]) => {
    const list = usual.get(word);
    const at = list ? list.indexOf(pinyin) : -1;
    return (at >= 0 ? at : 20)
      + (/^\p{Lu}/u.test(pinyin) ? 100 : 0) // surnames and other proper names
      + (defs.every(isVariant) ? 200 : 0);
  };
  let list = [...readings].map(([p, d]) => [p, [...d].sort((a, b) => isVariant(a) - isVariant(b))]);
  list.sort((a, b) => rank(a) - rank(b));
  const trad = traditional(word, list[0][0]);
  lines.push([word, freq.get(word) ?? 0, `${hsk.get(word) ?? 0}${trad === word ? '' : ` ${trad}`}`, ...list.flatMap(([p, d]) => [p + merged(word, p), d.join('/')])].join('\t'));
}
const dictText = lines.join('\n');
out('dict.txt', dictText);
console.log(lines.length, 'words');

// Sentences, each with an estimated HSK level: the hardest word in it.
const dict = new Dictionary(dictText);
const levelOf = (w) => {
  const readings = dict.get(w)?.readings;
  if (w.length > 1 && readings?.every((r) => /^\p{Lu}/u.test(r.pinyin))) return 1; // names are not vocabulary
  const own = dict.get(w)?.level;
  if (own) return own;
  const chars = [...w].map((c) => dict.get(c)?.level || 7);
  return w.length > 1 ? Math.min(7, Math.max(...chars) + 1) : 7;
};
const seen = new Set();
const sentences = [];
for (const line of src('sentences.tsv').toString().split('\n')) {
  if (!line) continue;
  const [id, author, raw, en] = line.split('\t');
  const zh = convert(raw, t2s).trim();
  const key = [...zh].filter((c) => HAN.test(c)).join('');
  if (key.length < 3 || key.length > 40 || /[A-Za-zＡ-Ｚａ-ｚ]/.test(zh) || seen.has(key)) continue;
  seen.add(key);
  const level = Math.max(...dict.segment(zh).filter((t) => t.word).map((t) => levelOf(t.text)));
  sentences.push([id, author, level, zh, en].join('\t'));
}
out('sentences.txt', sentences.join('\n'));
const byLevel = {};
for (const s of sentences) byLevel[s.split('\t')[2]] = (byLevel[s.split('\t')[2]] ?? 0) + 1;
console.log(sentences.length, 'sentences by level', byLevel);
