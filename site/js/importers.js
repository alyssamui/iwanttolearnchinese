// Turning uploaded files into chapters.
import { splitChapters, splitLong, cleanLines, HAN } from './text.js';

function decodeText(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  // Older Chinese text files are GBK or Big5; both throw on bytes that do not fit.
  for (const enc of ['utf-8', 'gb18030', 'big5']) {
    try { return new TextDecoder(enc, { fatal: true }).decode(bytes); } catch { /* try the next one */ }
  }
  return new TextDecoder('gb18030').decode(bytes);
}

export async function readFile(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const name = file.name.replace(/\.[^.]+$/, '');
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  const book = isZip ? await readEpub(bytes) : { chapters: splitChapters(decodeText(bytes)) };
  return fromChapters(book.title || name, book.chapters);
}

export function fromText(title, text) { return fromChapters(title, splitChapters(text)); }

function fromChapters(title, chapters) {
  if (!chapters.some((c) => HAN.test(c.text))) throw new Error('No Chinese text found in that file.');
  return { title, chapters };
}

/** Minimal zip reader: finds entries through the central directory, inflates with the browser. */
function unzip(bytes) {
  const v = new DataView(bytes.buffer);
  let end = bytes.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('That EPUB file is damaged.');
  const files = new Map();
  let p = v.getUint32(end + 16, true);
  for (let n = v.getUint16(end + 10, true); n > 0; n--) {
    const nameLen = v.getUint16(p + 28, true);
    files.set(new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen)), {
      method: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), at: v.getUint32(p + 42, true),
    });
    p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return async (path) => {
    const f = files.get(path);
    if (!f) throw new Error(`That EPUB is missing ${path}.`);
    const start = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true);
    const data = bytes.subarray(start, start + f.size);
    if (f.method === 0) return new TextDecoder().decode(data);
    return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  };
}

async function readEpub(bytes) {
  const read = unzip(bytes);
  const xml = (s) => new DOMParser().parseFromString(s, 'application/xml');
  const tags = (doc, name) => [...doc.getElementsByTagNameNS('*', name)];
  const opfPath = tags(xml(await read('META-INF/container.xml')), 'rootfile')[0]?.getAttribute('full-path');
  if (!opfPath) throw new Error('That file is not an EPUB book.');
  const opf = xml(await read(opfPath));
  const items = new Map(tags(opf, 'item').map((i) => [i.getAttribute('id'), i.getAttribute('href')]));
  const chapters = [];
  for (const ref of tags(opf, 'itemref')) {
    const href = items.get(ref.getAttribute('idref'));
    if (!href) continue;
    const path = decodeURIComponent(new URL(href, `http://x/${opfPath}`).pathname.slice(1));
    const doc = new DOMParser().parseFromString(await read(path), 'text/html');
    doc.querySelectorAll('script, style, rt, rp, title').forEach((e) => e.remove());
    const heading = doc.querySelector('h1, h2, h3');
    const title = heading?.textContent.replace(/\s+/g, ' ').trim() ?? '';
    doc.querySelectorAll('p, div, br, li, h1, h2, h3, h4, h5, h6, tr, blockquote').forEach((e) => { e.before('\n'); e.after('\n'); });
    const text = cleanLines(doc.body.textContent).join('\n');
    if (HAN.test(text)) chapters.push(...splitLong({ title: title.slice(0, 80), text }));
  }
  return { title: tags(opf, 'title')[0]?.textContent.trim(), chapters };
}
