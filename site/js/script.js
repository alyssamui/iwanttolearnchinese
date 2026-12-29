// Which characters to show. Everything is stored and looked up in simplified; traditional is display only.
import { h } from './dom.js';
import { settings } from './store.js';

let dict;
const isTraditional = () => settings.value.traditional === true;

export function setScriptDictionary(d) { dict = d; applyScript(); }

/** Text in the characters currently chosen. */
export const shown = (text) => (isTraditional() ? dict.toTraditional(text) : text);
export const shownWord = (word) => (isTraditional() ? dict.traditional(word) : word);

/** The language tag matters: it selects the right glyph shapes and screen reader voice. */
export const scriptLang = () => (isTraditional() ? 'zh-Hant' : 'zh-Hans');

function applyScript() { document.body.classList.toggle('traditional', isTraditional()); }

/** A toggle button; `redraw` runs after each change. */
export function traditionalButton(redraw) {
  const button = h('button', {
    'aria-label': 'Traditional characters', title: 'Traditional characters', 'aria-pressed': `${isTraditional()}`,
    onclick: () => {
      settings.value.traditional = !isTraditional();
      settings.save();
      applyScript();
      button.setAttribute('aria-pressed', isTraditional());
      redraw();
    },
  }, h('span', { lang: 'zh-Hant' }, '繁體'));
  return button;
}
