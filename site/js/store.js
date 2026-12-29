// Everything saved on this device. Imported books go in IndexedDB; small state in localStorage.

let opening;
function db() {
  return opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('reader', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('books', { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function run(mode, fn) {
  const tx = (await db()).transaction('books', mode);
  const req = fn(tx.objectStore('books'));
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}
export const books = {
  all: () => run('readonly', (s) => s.getAll()),
  get: (id) => run('readonly', (s) => s.get(id)),
  put: (book) => run('readwrite', (s) => s.put(book)),
  remove: (id) => run('readwrite', (s) => s.delete(id)),
};

function saved(key, fallback) {
  let value;
  try { value = JSON.parse(localStorage.getItem(key)); } catch { /* unreadable: start fresh */ }
  value ??= fallback;
  return { value, save() { localStorage.setItem(key, JSON.stringify(value)); } };
}
export const settings = saved('settings', { size: 1.5, pinyin: false, level: 1 });
/** book id -> {chapter, paragraph} */
export const places = saved('places', {});
/** sentence id -> [step, due time in minutes] */
export const learned = saved('sentences', {});
