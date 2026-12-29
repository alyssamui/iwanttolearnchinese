const TONES = { a: 'āáǎà', e: 'ēéěè', i: 'īíǐì', o: 'ōóǒò', u: 'ūúǔù', ü: 'ǖǘǚǜ', n: ['n', 'ń', 'ň', 'ǹ'], m: ['m̄', 'ḿ', 'm', 'm'] };

/** "nu:3 ren2" to "nǚ rén" */
export function toneMarks(numbered) {
  return numbered.split(' ').map((syl) => {
    const s = syl.replace(/u:/g, 'ü').replace(/U:/g, 'Ü').replace(/v/g, 'ü');
    const m = /^(\D+)([1-5])$/.exec(s);
    if (!m) return s;
    const [, base, tone] = m;
    if (tone === '5') return base;
    const low = base.toLowerCase();
    let at = low.search(/[ae]/);
    if (at < 0) at = low.indexOf('ou');
    if (at < 0) at = Math.max(...[...'iouü'].map((v) => low.lastIndexOf(v)));
    if (at < 0) at = low.search(/[nm]/);
    if (at < 0) return base;
    const marked = TONES[low[at]][tone - 1];
    return base.slice(0, at) + (low[at] === base[at] ? marked : marked.toUpperCase()) + base.slice(at + 1);
  }).join(' ');
}

/** Rewrite CC-CEDICT cross references such as 個|个[ge4] for people: 个 (gè) */
export function tidyMeaning(def) {
  const ref = (s) => s
    .replace(/([^\s,|/()[\]]+)\|([^\s,|/()[\]]+)/g, '$2')
    .replace(/\s*\[([A-Za-z:]+[1-5](?: ?[A-Za-z:]+[1-5])*)\]/g, (_, p) => ` (${toneMarks(p)})`);
  return def.startsWith('CL:') ? `measure word: ${ref(def.slice(3)).replace(/,/g, ', ')}` : ref(def);
}
