import test from 'node:test';
import assert from 'node:assert/strict';
import { downloadChapters, parsePage } from '../site/js/wikisource.js';

test('reads a chapter: drops header, footnotes, page numbers and navigation', () => {
  const { body, toc } = parsePage(`<div id="headerContainer"><table><tr><td>作者：鲁迅</td></tr></table></div>
<p>第一<span class="pagenum ws-pagenum">12</span>段<sup class="reference">[1]</sup>。
</p><p>甲&amp;乙<br />丙</p>
<table><tr><td><a href="/wiki/B">↑返回顶部</a></td></tr></table><div class="licenseContainer">公有领域</div>`, '药');
  assert.equal(body, '第一段。\n甲&乙\n丙');
  assert.deepEqual(toc, []);
});

test('reads a contents list, even inside a table styled as references', () => {
  const { body, toc } = parsePage(`<p>导言</p><table class="references-small"><tr><td><ul>
<li><a href="/wiki/%E4%B9%A6/1">第一回</a>　　开始</li>
<li><a href="/wiki/%E4%B9%A6/2">第二回</a></li><li><a href="/wiki/Author:X">作者</a></li></ul></td></tr></table>`, '书');
  assert.deepEqual(toc, [{ page: '书/1', title: '第一回 开始' }, { page: '书/2', title: '第二回' }]);
  assert.equal(body, '导言');
});

test('a throttled download waits and carries on', async (t) => {
  t.mock.method(globalThis, 'setTimeout', (fn) => { queueMicrotask(fn); return 0; });
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls++;
    if (calls === 2) throw new TypeError('Failed to fetch'); // how a browser sees the refusal
    if (calls === 3) return new Response('slow down', { status: 429, headers: { 'retry-after': '7' } });
    return Response.json({ parse: { title: 'x', text: `<p>${'字'.repeat(120)}</p>` } });
  });
  const waited = [];
  const chapters = [{ page: 'a', title: 'a', text: null }, { page: 'b', title: 'b', text: null }];
  await downloadChapters(chapters, () => {}, { onWait: (s) => waited.push(s) });
  assert.ok(chapters.every((c) => c.text.length === 120));
  assert.deepEqual(waited, [5, 15]);
});
