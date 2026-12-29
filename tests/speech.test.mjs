import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Dictionary } from '../site/js/text.js';
import { planReading, planText } from '../site/js/pronounce.js';
import { pickVoice } from '../site/js/speech.js';

const file = (f) => new URL(`../site/data/${f}`, import.meta.url);
const dict = new Dictionary(fs.readFileSync(file('dict.txt'), 'utf8'));
const clips = fs.readFileSync(file('audio/index.txt'), 'utf8').split('\n').map((l) => l.split('\t'));
const names = new Set(clips.map(([k]) => k));
const has = (k) => names.has(k);
const show = (plan) => plan.map((p) => (p.pause ? '/' : p.clip)).join(' ');

test('every clip is a complete MP3 inside its pack', () => {
  const packs = new Map();
  for (const [key, n, at, size] of clips) {
    if (!packs.has(n)) packs.set(n, fs.readFileSync(file(`audio/${n}.bin`)));
    const p = packs.get(n);
    assert.ok(+at + +size <= p.length, key);
    const magic = p.subarray(+at, +at + 3);
    assert.ok(magic.toString() === 'ID3' || (magic[0] === 0xff && (magic[1] & 0xe0) === 0xe0), key);
  }
});

test('uses the recording of a word, and the right syllable for each reading', () => {
  assert.equal(show(planReading('喜欢', 'xǐ huan', has, true)), '喜欢');
  assert.equal(show(planReading('长', 'cháng', has, true)), 'chang2');
  assert.equal(show(planReading('长', 'zhǎng', has, false)), 'zhang3');
  assert.equal(show(planReading('东西', 'dōng xī', has, false)), 'dong1 xi1');
  assert.equal(show(planReading('女', 'nǚ', has, true)), 'nv3');
  assert.equal(show(planReading('句', 'jù', has, true)), 'ju4');
});

test('plans sentences with pauses and tone changes', () => {
  assert.equal(show(planText('我不去，他去。', dict, has)), 'wo3 bu2 qu4 / ta1 qu4');
  assert.match(show(planText('我很好', dict, () => false) .concat(planText('我很好', dict, (k) => /\d$/.test(k) && has(k)))), /^wo2 hen2 hao3$/);
  assert.equal(show(planText('他的', dict, has)), 'ta1 de5');
});

test('almost every sentence can be spoken in full', () => {
  let missing = 0, total = 0;
  for (const line of fs.readFileSync(file('sentences.txt'), 'utf8').split('\n').filter((_, i) => i % 20 === 0)) {
    for (const t of dict.segment(line.split('\t')[3])) {
      if (!t.word) continue;
      total++;
      if (!planText(t.text, dict, has).length) missing++;
    }
  }
  assert.ok(missing / total < 0.001, `${missing} of ${total} words have no audio`);
});

test('uses only a real Mandarin device voice that works offline', () => {
  const v = (name, lang, localService = true) => ({ name, lang, localService });
  const pick = (...voices) => pickVoice(voices)?.name ?? null;
  assert.equal(pick(v('Sinji', 'zh-HK'), v('Meijia', 'zh-TW'), v('Eddy', 'zh-CN'), v('Tingting', 'zh-CN')), 'Tingting');
  assert.equal(pick(v('Android', 'zh_CN')), 'Android');
  assert.equal(pick(v('Online', 'zh-CN', false), v('Samantha', 'en-US'), v('Yue', 'yue-HK')), null);
});
