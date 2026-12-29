import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Dictionary, parseConversion, splitChapters, splitLong, syllables, toneOf, toSimplified } from '../site/js/text.js';
import { tidyMeaning, toneMarks } from '../scripts/cedict.mjs';
import { answer, pick } from '../site/js/schedule.js';

const data = (f) => fs.readFileSync(new URL(`../site/data/${f}`, import.meta.url), 'utf8');
const dict = new Dictionary(data('dict.txt'));
const t2s = parseConversion(data('t2s.txt'));
const seg = (s) => dict.segment(s).map((t) => t.text).join('|');

test('groups characters into words', () => {
  assert.equal(seg('我喜欢学习中文。'), '我|喜欢|学习|中文|。');
  assert.equal(seg('他是研究生物的。'), '他|是|研究|生物|的|。');
  assert.equal(seg('你好，world！图书馆在哪里？'), '你好|，world！|图书馆|在|哪里|？');
});

test('segmenting never loses text', () => {
  for (const { chapters } of ['sanwen', 'nahan'].map((b) => JSON.parse(data(`books/${b}.json`)))) {
    for (const c of chapters) assert.equal(dict.segment(c.text).map((t) => t.text).join(''), c.text);
  }
  assert.equal(seg('𠮷野家'), dict.segment('𠮷野家').map((t) => t.text).join('|'));
});

test('puts the everyday reading first', () => {
  const first = (w) => dict.get(w).readings[0].pinyin;
  for (const [w, p] of Object.entries({ 的: 'de', 了: 'le', 长: 'cháng', 还: 'hái', 东西: 'dōng xi', 金刚: 'jīn gāng', 王: 'wáng', 女: 'nǚ', 不: 'bù', 是: 'shì', 我: 'wǒ' })) assert.equal(first(w), p, w);
});

test('converts simplified text to traditional word by word', () => {
  const to = (s) => dict.toTraditional(s);
  assert.equal(to('我喜欢学习中文。'), '我喜歡學習中文。');
  assert.equal(to('他的头发很长，我发现了。'), '他的頭髮很長，我發現了。');
  assert.equal(to('皇后以后在公里外的房子里。'), '皇后以後在公里外的房子裡。');
  assert.equal(to('你在干什么？面条是干净的。'), '你在幹什麼？麵條是乾淨的。');
  assert.equal(to('你好 world'), '你好 world');
});

test('explains a merged character by the traditional one the word uses', () => {
  const first = (char, trad) => dict.readingsAs(char, trad)[0];
  assert.match(first('发', '髮').meanings.join(), /hair/);
  assert.equal(first('发', '發').pinyin, 'fā');
  assert.equal(first('干', '乾').pinyin, 'gān');
  assert.equal(first('干', '幹').pinyin, 'gàn');
  assert.equal(first('学', '學').pinyin, 'xué');
});

test('tone marks', () => {
  assert.equal(toneMarks('nu:3 ren2'), 'nǚ rén');
  assert.equal(toneMarks('gui4 liu2 xue2 dou1'), 'guì liú xué dōu');
  assert.equal(toneMarks('Bei3 jing1'), 'Běi jīng');
  assert.equal(toneMarks('Ou1 zhou1'), 'Ōu zhōu');
  assert.deepEqual(['mā', 'má', 'mǎ', 'mà', 'ma', 'lǜ'].map(toneOf), [1, 2, 3, 4, 5, 4]);
  assert.equal(syllables('一点儿', 'yī diǎn'), null);
});

test('cleans up dictionary cross references', () => {
  assert.equal(tidyMeaning('CL:個|个[ge4],位[wei4]'), 'measure word: 个 (gè), 位 (wèi)');
  assert.equal(tidyMeaning('variant of 著|着[zhe5]'), 'variant of 着 (zhe)');
});

test('converts traditional text and leaves simplified text alone', () => {
  assert.equal(toSimplified('這個學生喜歡讀書', t2s), '这个学生喜欢读书');
  const s = '乾隆是清朝的皇帝，他的统治时间很长，在历史上非常有名。';
  assert.equal(toSimplified(s, t2s), s);
});

test('splits plain text into chapters', () => {
  const c = splitChapters('书名\r\n第一章 开始\r\n　　你好。\r\n第二章 结束\n再见。\n第一回，他没有说话。');
  assert.deepEqual(c.map((x) => x.title), ['', '第一章 开始', '第二章 结束']);
  assert.equal(c[1].text, '你好。');
  assert.match(c[2].text, /第一回，他没有说话/);
});

test('breaks up very long chapters without losing text', () => {
  for (const text of ['他说了一句话。'.repeat(5000), '字'.repeat(25000)]) {
    const parts = splitLong({ title: 'x', text });
    assert.ok(parts.length > 1 && parts.every((p) => p.text.length < 11000));
    assert.equal(parts.map((p) => p.text).join('').replaceAll('\n', ''), text);
  }
});

test('schedules reviews', () => {
  const s = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(answer(undefined, true, 0), [1, 1440]);
  assert.deepEqual(answer([3, 0], false, 0), [0, 10]);
  assert.equal(pick(s, { a: [1, 5], b: [1, 3] }, { time: 10 }).id, 'b');
  assert.equal(pick(s, { a: [1, 50], b: [1, 50] }, { time: 10 }).id, 'c');
  assert.equal(pick(s, { a: [1, 50], b: [1, 50], c: [1, 50] }, { time: 10 }), null);
});
