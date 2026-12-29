// Chinese Wikisource: search, and turning its pages into plain text and chapter lists.
// parsePage is DOM-free so scripts/build-books.mjs can share it.
import { cleanLines, HAN } from './text.js';

const API = 'https://zh.wikisource.org/w/api.php';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Wikisource limits requests per minute. Its refusal carries no CORS header, so in a browser it cannot
 * be told apart from a dropped connection: both are retried. Quick lookups give up soon; with
 * `patient` (chapter downloads) the waits are long enough to outlast the limit.
 */
async function call(params, { signal, patient, onWait } = {}) {
  const url = `${API}?${new URLSearchParams({ format: 'json', formatversion: 2, origin: '*', ...params })}`;
  const waits = patient ? [5, 15, 30, 60, 60, 60] : [1, 3];
  for (let attempt = 0; ; attempt++) {
    let res;
    try { res = await fetch(url, { signal }); } catch { signal?.throwIfAborted(); }
    if (res?.ok) {
      const json = await res.json();
      if (json.error) throw new Error(json.error.info);
      return json;
    }
    if (attempt === waits.length || globalThis.navigator?.onLine === false) {
      throw new Error('Could not reach Wikisource, or it is busy. Wait a minute and try again.');
    }
    const seconds = Math.max(waits[attempt], Number(res?.headers.get('retry-after')) || 0);
    if (patient) onWait?.(seconds);
    await sleep(seconds * 1000);
  }
}

export async function search(query, opts) {
  const { query: q } = await call({
    action: 'query', list: 'search', srsearch: query, srlimit: 30, srprop: 'size|snippet',
  }, opts);
  // Court rulings and laws swamp many searches, and a subpage is a chapter of a book already listed.
  return q.search
    .filter((r) => !r.title.includes('/') && !/(判决书|判決書|裁定书|裁定書|决定书|通知书)/.test(r.title))
    .slice(0, 12)
    .map((r) => ({ title: r.title, snippet: decode(r.snippet.replace(/<[^>]+>/g, '')) }));
}

export async function fetchPage(page, opts) {
  const { parse } = await call({
    action: 'parse', page, variant: 'zh-hans', prop: 'text', redirects: 1,
  }, opts);
  return parsePage(parse.text, parse.title);
}

const VOID = new Set(['br', 'img', 'hr', 'wbr', 'input', 'meta', 'link', 'col']);
const BLOCK = new Set(['p', 'div', 'dd', 'dt', 'dl', 'li', 'ul', 'ol', 'tr', 'table', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote']);
const SKIP_TAG = new Set(['style', 'script', 'sup', 'rt', 'rp']);
const SKIP_ATTR = /(?:^|\s)(headerContainer|ws-header|mw-editsection|noprint|ws-noexport|references?|pagenum|license\w*|plainSister|toc|catlinks|mw-empty-elt)(?=\s|$)/i;
const NAMESPACE = /^(author|category|special|file|image|page|index|wikisource|template|help|portal|user|talk|作者|分类|分類|维基文库|維基文庫)[^/]*:/i;

/** @returns {{body: string, toc: {page: string, title: string}[]}} */
export function parsePage(html, title) {
  const stack = [];
  const toc = [];
  let out = [], prose = []; // prose leaves tables out: they are nearly always navigation
  let link = null;
  const emit = (s, inTable) => { out.push(s); if (!inTable) prose.push(s); };

  const close = () => {
    const el = stack.pop();
    if (el.tag === 'a' && link) { link.done = true; link = null; }
    if (el.tag === 'li' && el.links.length) {
      const text = cleanLines(el.text).join(' ');
      if (el.links.length === 1 && text.length <= 60) el.links[0].title = text;
      out.length = el.out; prose.length = el.prose; // contents entries are not body text
    }
    if (BLOCK.has(el.tag) && !el.skip) emit('\n', el.table);
  };

  for (const m of html.matchAll(/<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9]*)([^>]*)>|[^<]+/g)) {
    const [raw, slash, name, attrs] = m;
    const top = stack.at(-1);
    if (!name) {
      if (raw.startsWith('<!--') || top?.skip) continue;
      // Line breaks in the markup are only whitespace; real breaks come from block tags.
      const text = decode(raw).replace(/\n/g, '');
      if (link) link.title += text;
      for (const el of stack) if (el.tag === 'li') el.text += text;
      if (!top?.summary) emit(text, top?.table);
      continue;
    }
    const tag = name.toLowerCase();
    if (slash) {
      if (stack.some((e) => e.tag === tag)) while (stack.at(-1).tag !== tag) close();
      if (stack.at(-1)?.tag === tag) close();
      continue;
    }
    if (BLOCK.has(tag) && !top?.skip) emit('\n', top?.table);
    if (VOID.has(tag)) continue;
    const idClass = [...attrs.matchAll(/\b(?:id|class)="([^"]*)"/g)].map((a) => a[1]).join(' ');
    const el = {
      tag, links: [], text: '', out: out.length, prose: prose.length,
      skip: top?.skip || SKIP_TAG.has(tag) || SKIP_ATTR.test(idClass),
      table: top?.table || tag === 'table',
      summary: top?.summary || /\bws-summary\b/.test(idClass),
    };
    stack.push(el);
    const href = tag === 'a' && !el.skip && /\bhref="\/wiki\/([^"#?]+)"/.exec(attrs);
    if (href) {
      const page = decodeURIComponent(href[1]).replace(/_/g, ' ');
      const li = stack.findLast((e) => e.tag === 'li');
      if (!NAMESPACE.test(page) && page !== title && (li || page.startsWith(`${title}/`))) {
        link = { page, title: '' };
        toc.push(link);
        li?.links.push(link);
      }
    }
  }
  while (stack.length) close();

  const seen = new Set();
  const body = cleanLines(prose.join('')).join('\n') || cleanLines(out.join('')).join('\n');
  return {
    body,
    toc: toc.filter((t) => t.title.trim() && !seen.has(t.page) && seen.add(t.page))
      .map(({ page, title: t }) => ({ page, title: t.replace(/[\s\u3000]+/g, ' ').trim() })),
  };
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function decode(s) {
  return s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) =>
    hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(+dec) : ENTITIES[name] ?? all);
}

const hanCount = (s) => { let n = 0; for (const c of s) if (HAN.test(c)) n++; return n; };

/**
 * A book's chapters. Those with text are done; the rest carry the page still to be downloaded,
 * so an interrupted download can pick up where it stopped.
 * Some titles are only a list of editions; then the result is {versions} for the reader to pick from.
 */
export async function openBook(page, opts) {
  const { body, toc } = await fetchPage(page, opts);
  if (toc.length && /版本/.test(body.slice(0, 80)) && hanCount(body) < 300) {
    if (toc.length > 1) return { versions: toc };
    return openBook(toc[0].page, opts);
  }
  if (toc.length < 2) {
    if (hanCount(body) < 20) throw new Error('That page has no readable text.');
    return { chapters: [{ title: '', text: body }] };
  }
  const chapters = toc.slice(0, 500).map((t) => ({ title: t.title, page: t.page, text: null }));
  if (hanCount(body) > 300) chapters.unshift({ title: page, text: body });
  return { chapters };
}

/** Fill in missing chapters one at a time, calling onProgress after each. */
export async function downloadChapters(chapters, onProgress, opts = {}) {
  const seen = new Set(chapters.map((c) => c.page));
  for (let i = 0; i < chapters.length; i++) {
    if (chapters[i].text !== null) continue;
    opts.signal?.throwIfAborted();
    const { body, toc } = await fetchPage(chapters[i].page, { ...opts, patient: true });
    const nested = toc.filter((t) => !seen.has(t.page));
    if (hanCount(body) < 100 && nested.length > 1) { // a volume that only lists its own chapters
      nested.forEach((t) => seen.add(t.page));
      chapters.splice(i, 1, ...nested.map((t) => ({ title: t.title, page: t.page, text: null })));
      i--;
    } else chapters[i].text = body;
    await onProgress(chapters);
    await sleep(opts.pace ?? 700);
  }
}
