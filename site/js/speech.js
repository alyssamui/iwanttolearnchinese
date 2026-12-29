// Pronunciation through the device's own text-to-speech voices, so there is no audio to download.
import { h } from './dom.js';

const RATE = 0.8; // a little slower than natural speech
// Apple's novelty voices also claim to speak Mandarin.
const NOVELTY = /^(eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b/i;

/** Best Mandarin voice: mainland before Taiwan, and ones that work offline first. Never Cantonese. */
export function pickVoice(voices) {
  const score = (v) => {
    const lang = v.lang.replace('_', '-').toLowerCase();
    if (!/^(zh|cmn)\b/.test(lang) || /\b(hk|mo|yue)\b/.test(lang)) return 0;
    return (/\btw\b|hant/.test(lang) ? 1 : 9) + (v.localService ? 4 : 0) + (NOVELTY.test(v.name) ? 0 : 2);
  };
  return voices.reduce((best, v) => (score(v) > (best ? score(best) : 0) ? v : best), null);
}

const synth = globalThis.speechSynthesis;
synth?.getVoices(); // browsers load the list in the background after the first request

let current; // held so the browser does not discard it, and its events, mid-sentence

export function stopSpeaking() { current = null; synth?.cancel(); }

function speak(text, onProblem) {
  const voices = synth.getVoices();
  const voice = pickVoice(voices);
  // Some phones report no voices at all yet still speak, so only a list without Mandarin is a no.
  if (voices.length && !voice) return onProblem('This device has no Mandarin voice. Add one in its text-to-speech settings.');
  stopSpeaking();
  const u = current = new SpeechSynthesisUtterance(text);
  u.lang = voice?.lang ?? 'zh-CN';
  if (voice) u.voice = voice;
  u.rate = RATE;
  u.onerror = (e) => {
    if (u !== current || e.error === 'interrupted' || e.error === 'canceled') return;
    onProblem('Could not play the audio. Check that this device has a Mandarin text-to-speech voice.');
  };
  synth.speak(u);
}

/** A Listen button; problems are written to `note`. Nothing when the browser cannot speak. */
export function listenButton(getText, note) {
  if (!synth) return null;
  return h('button', { onclick: () => { note.textContent = ''; speak(getText(), (msg) => { note.textContent = msg; }); } }, 'Listen');
}
