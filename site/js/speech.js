// Pronunciation. Words play from recordings that ship with the app. Sentences use the device's Mandarin
// voice when it has one that works, since it flows better, and the same recordings otherwise.
import { h } from './dom.js';
import { planReading, planText } from './pronounce.js';

let dict;
export function setSpeechDictionary(d) { dict = d; }

// --- Recordings ---

let index; // clip name -> [pack, offset, length]
const packs = new Map();
const KEEP = 12; // packs held in memory

async function get(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res;
}
function loadIndex() {
  return index ??= get('data/audio/index.txt').then((r) => r.text()).then((t) => new Map(t.split('\n').map((l) => {
    const [key, ...where] = l.split('\t');
    return [key, where.map(Number)];
  }))).catch((e) => { index = undefined; throw e; });
}
function loadPack(n) {
  const hit = packs.get(n) ?? get(`data/audio/${n}.bin`).then((r) => r.arrayBuffer());
  packs.delete(n);
  packs.set(n, hit); // most recently used last
  hit.catch(() => packs.delete(n));
  if (packs.size > KEEP) packs.delete(packs.keys().next().value);
  return hit;
}

let ctx;
/** Must run inside the tap itself: phones only allow sound that a tap started. */
function unlock() {
  ctx ??= new (window.AudioContext ?? window.webkitAudioContext)();
  if (navigator.audioSession) navigator.audioSession.type = 'playback'; // play even with the iPhone's silent switch on
  if (ctx.state !== 'running') ctx.resume();
}

/** Where the sound starts and ends, and how loud it is, so that clips by two speakers join up evenly. */
function measure(buffer) {
  const d = buffer.getChannelData(0);
  let peak = 0;
  for (const x of d) if (Math.abs(x) > peak) peak = Math.abs(x);
  const floor = peak * 0.04;
  let a = 0, b = d.length - 1;
  while (a < b && Math.abs(d[a]) < floor) a++;
  while (b > a && Math.abs(d[b]) < floor) b--;
  const pad = buffer.sampleRate * 0.02;
  const start = Math.max(0, a - pad) / buffer.sampleRate;
  return { start, length: Math.min(d.length, b + pad) / buffer.sampleRate - start, gain: peak ? 0.8 / peak : 0 };
}

let turn = 0; // goes up whenever playback is stopped or replaced
let playing = [];

export function stopSpeaking() {
  turn++;
  for (const s of playing) s.stop();
  playing = [];
  globalThis.speechSynthesis?.cancel();
}

async function playPlan(makePlan) {
  const mine = turn;
  const clips = await loadIndex();
  const plan = makePlan((key) => clips.has(key));
  if (!plan.some((p) => p.clip)) throw new Error('nothing to play');
  const sounds = await Promise.all(plan.map(async (p) => {
    if (!p.clip) return null;
    const [n, at, size] = clips.get(p.clip);
    return ctx.decodeAudioData((await loadPack(n)).slice(at, at + size));
  }));
  if (mine !== turn) return;
  let at = ctx.currentTime + 0.05;
  plan.forEach((p, i) => {
    if (p.pause) { at += p.pause; return; }
    const { start, length, gain } = measure(sounds[i]);
    const seconds = p.soft ? Math.min(length, 0.22) : length;
    const source = ctx.createBufferSource();
    const volume = ctx.createGain();
    source.buffer = sounds[i];
    volume.gain.setValueAtTime(p.soft ? gain * 0.6 : gain, at);
    volume.gain.setValueAtTime(p.soft ? gain * 0.6 : gain, at + seconds * 0.8);
    volume.gain.linearRampToValueAtTime(0, at + seconds);
    source.connect(volume).connect(ctx.destination);
    source.start(at, start, seconds);
    playing.push(source);
    at += seconds + 0.03;
  });
}

// --- The device's own voice ---

// Apple's novelty voices also claim to speak Mandarin.
const NOVELTY = /^(eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b/i;

/** Best Mandarin voice that works offline, mainland before Taiwan. Never Cantonese. */
export function pickVoice(voices) {
  const score = (v) => {
    const lang = v.lang.replace('_', '-').toLowerCase();
    if (!v.localService || NOVELTY.test(v.name) || !/^(zh|cmn)\b/.test(lang) || /\b(hk|mo|yue)\b/.test(lang)) return 0;
    return /\btw\b|hant/.test(lang) ? 1 : 2;
  };
  return voices.reduce((best, v) => (score(v) > (best ? score(best) : 0) ? v : best), null);
}
globalThis.speechSynthesis?.getVoices(); // browsers load the list after the first request

/** Resolves true once the device is really speaking, false if it cannot. */
function deviceSpeaks(text) {
  const voice = pickVoice(globalThis.speechSynthesis?.getVoices() ?? []);
  if (!voice) return Promise.resolve(false);
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = 0.8;
    u.onstart = () => resolve(true);
    u.onerror = u.onend = () => resolve(false); // no effect once started
    setTimeout(() => resolve(false), 1500);
    speechSynthesis.speak(u);
  });
}

// --- Buttons ---

function listenButton(play, note, label) {
  return h('button.listen', {
    'aria-label': label,
    onclick: async () => {
      note.textContent = '';
      stopSpeaking();
      const mine = turn;
      try { unlock(); await play(() => mine === turn); } catch {
        if (mine === turn) note.textContent = navigator.onLine ? 'Could not play the audio. Try again.' : 'The audio has not been saved on this device yet. Connect to the internet and try again.';
      }
    },
  }, 'Listen');
}

/** For one reading of a word. `isMain` marks the reading that a recording of the whole word uses. */
export function listenToReading(word, pinyin, isMain, note) {
  return listenButton(() => playPlan((has) => planReading(word, pinyin, has, isMain)), note, `Listen to ${pinyin}`);
}

export function listenToText(getText, note) {
  return listenButton(async (current) => {
    const text = getText();
    if (await deviceSpeaks(text) || !current()) return;
    globalThis.speechSynthesis?.cancel(); // in case it was only slow to start
    await playPlan((has) => planText(text, dict, has));
  }, note);
}
