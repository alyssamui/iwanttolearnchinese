import test from 'node:test';
import assert from 'node:assert/strict';
import { pickVoice } from '../site/js/speech.js';

const v = (name, lang, localService = true) => ({ name, lang, localService });

test('picks a Mandarin voice that works offline', () => {
  const pick = (...voices) => pickVoice(voices)?.name ?? null;
  assert.equal(pick(v('Sinji', 'zh-HK'), v('Meijia', 'zh-TW'), v('Eddy', 'zh-CN'), v('Tingting', 'zh-CN')), 'Tingting');
  assert.equal(pick(v('Online', 'zh-CN', false), v('Huihui', 'zh-CN')), 'Huihui');
  assert.equal(pick(v('Android', 'zh_CN')), 'Android');
  assert.equal(pick(v('Online', 'zh-CN', false)), 'Online');
  assert.equal(pick(v('Samantha', 'en-US'), v('Sinji', 'zh-HK'), v('Yue', 'yue-HK')), null);
});
