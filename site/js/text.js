// Pure text logic: dictionary access, word segmentation, script conversion, chapter splitting.
// No DOM here, so the build scripts and tests can use it from Node.

export const HAN = /[\u3007\u3400-\u9fff\uf900-\ufaff\u{20000}-\u{323af}]/u;
const HAN_RUN = /[\u3007\u3400-\u9fff\uf900-\ufaff\u{20000}-\u{323af}]+/gu;
const MAX_WORD = 10;

/**
 * Dictionary file: one word per line, tab separated:
 *   word, frequency, HSK level (0 = none) and the traditional form if it differs, then pairs of pinyin
 *   (with "|" and its traditional characters where simplified merged several) and "/"-joined meanings.
 */
export class Dictionary {
  constructor(source) {
    this.lines = new Map();
    this.total = 0;
    for (const line of source.split('\n')) {
      if (!line) continue;
      const a = line.indexOf('\t');
      const b = line.indexOf('\t', a + 1);
      const freq = +line.slice(a + 1, b);
      this.total += freq;
      this.lines.set(line.slice(0, a), { freq, rest: line.slice(b + 1) });
    }
    this.logTotal = Math.log(this.total);
  }

  has(word) { return this.lines.has(word); }

  get(word) {
    const hit = this.lines.get(word);
    if (!hit) return null;
    const [info, ...cols] = hit.rest.split('\t');
    const [level, traditional = word] = info.split(' ');
    const readings = [];
    for (let i = 0; i < cols.length; i += 2) {
      const [pinyin, from = ''] = cols[i].split('|');
      readings.push({ pinyin, from, meanings: cols[i + 1].split('/') });
    }
    return { word, traditional, level: +level, readings };
  }

  /** Readings of a character as used in some word: those of the same traditional character come first. */
  readingsAs(char, traditional) {
    const all = this.get(char)?.readings ?? [];
    const own = all.filter((r) => r.from.includes(traditional));
    return [...own, ...all.filter((r) => !own.includes(r))];
  }

  /** The traditional form of one word. */
  traditional(word) {
    const rest = this.lines.get(word)?.rest;
    if (!rest) return word;
    const info = rest.slice(0, rest.indexOf('\t'));
    return info.split(' ')[1] ?? word;
  }

  /** Converting word by word gets 头发 and 发现 right, which character by character cannot. */
  toTraditional(text) {
    return this.segment(text).map((t) => (t.word ? this.traditional(t.text) : t.text)).join('');
  }

  /** Split a run of Chinese characters into the most probable sequence of dictionary words. */
  segmentRun(run) {
    const chars = [...run];
    const n = chars.length;
    const cost = new Array(n + 1).fill(Infinity);
    const step = new Array(n + 1).fill(1);
    cost[n] = 0;
    for (let i = n - 1; i >= 0; i--) {
      let word = '';
      for (let len = 1; len <= MAX_WORD && i + len <= n; len++) {
        word += chars[i + len - 1];
        const hit = this.lines.get(word);
        if (!hit && len > 1) continue;
        const c = this.logTotal - Math.log(hit?.freq || 1) + cost[i + len];
        if (c < cost[i]) { cost[i] = c; step[i] = len; }
      }
    }
    const out = [];
    for (let i = 0; i < n; i += step[i]) out.push(chars.slice(i, i + step[i]).join(''));
    return out;
  }

  /** Tokens for display: {text, word: true} is tappable, everything else is punctuation and the like. */
  segment(text) {
    const out = [];
    let last = 0;
    for (const m of text.matchAll(HAN_RUN)) {
      if (m.index > last) out.push({ text: text.slice(last, m.index), word: false });
      for (const w of this.segmentRun(m[0])) out.push({ text: w, word: true });
      last = m.index + m[0].length;
    }
    if (last < text.length) out.push({ text: text.slice(last), word: false });
    return out;
  }
}

const MARKS = [
  [1, /[āēīōūǖ]|m̄/i], [2, /[áéíóúǘńḿ]/i], [3, /[ǎěǐǒǔǚň]/i], [4, /[àèìòùǜǹ]/i],
];
/** Tone 1 to 4, or 5 for neutral. */
export function toneOf(syllable) {
  for (const [tone, re] of MARKS) if (re.test(syllable)) return tone;
  return 5;
}

/** One pinyin syllable per character, or null when they do not line up. */
export function syllables(word, pinyin) {
  const parts = pinyin.split(' ');
  return parts.length === [...word].length ? parts : null;
}

/** Traditional-to-simplified characters, from a file of "traditional, simplified" character pairs. */
export function parseConversion(source) {
  const chars = [...source.trim()];
  const map = new Map();
  for (let i = 0; i < chars.length; i += 2) map.set(chars[i], chars[i + 1]);
  return map;
}

export function convert(text, map) {
  let out = '';
  for (const c of text) out += map.get(c) ?? c;
  return out;
}

/** Convert only when the text really is traditional: 乾 or 著 also occur in simplified text. */
export function toSimplified(text, map) {
  let han = 0, trad = 0;
  for (const c of text) {
    if (!HAN.test(c)) continue;
    han++;
    if (map.has(c)) trad++;
  }
  return trad > han * 0.05 ? convert(text, map) : text;
}

const HEADING = /^(第\s*[零〇一二三四五六七八九十百千两0-9０-９]+\s*[章回节卷部集篇](?![。，、])|序[章言幕]?$|楔子|引子|尾声|后记|Chapter\s+\d+).{0,40}$/i;
const MAX_CHAPTER = 9000;

export function cleanLines(text) {
  return text.replace(/\r\n?/g, '\n').split('\n')
    .map((l) => l.replace(/[\s\u3000\u200b\ufeff]+/gu, ' ').trim()).filter(Boolean);
}

/** Split a plain-text book on its chapter headings, then break up anything too long to show at once. */
export function splitChapters(text) {
  const chapters = [];
  let current = { title: '', lines: [] };
  for (const line of cleanLines(text)) {
    if (line.length <= 50 && HEADING.test(line)) {
      if (current.lines.length || current.title) chapters.push(current);
      current = { title: line, lines: [] };
    } else current.lines.push(line);
  }
  chapters.push(current);
  // A table of contents at the top looks like a list of empty chapters.
  const real = chapters.filter((c) => c.lines.length);
  return real.flatMap(({ title, lines }) => splitLong({ title, text: lines.join('\n') }));
}

export function splitLong({ title, text }) {
  if (text.length <= MAX_CHAPTER) return [{ title, text }];
  // A single huge paragraph still has to be cut somewhere: at sentence ends.
  const lines = text.split('\n').flatMap((l) =>
    l.length <= 2000 ? [l] : l.match(/[\s\S]{1,1500}(?:[。！？!?]["”’」』]?|$)|[\s\S]{1,1500}/g));
  const parts = [[]];
  let size = 0;
  for (const line of lines) {
    if (size && size + line.length > MAX_CHAPTER) { parts.push([]); size = 0; }
    parts.at(-1).push(line);
    size += line.length;
  }
  return parts.map((p, i) => ({
    title: parts.length === 1 ? title : `${title} (${i + 1}/${parts.length})`.trim(),
    text: p.join('\n'),
  }));
}
