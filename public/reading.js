// What is opened lies in the middle, where the conversation is, and the lists beside it stay. It is there at once: what takes time comes into it, and never once something else was opened.
import { $, esc, loader, ui } from './core.js';
let turn = 0;
export const bar = (rest = '') =>
  `<header class="top drag"><span class="when-hidden"><span class="lights"></span><button type="button" class="ib" data-do="side" aria-label="Show threads">${ui['panel-left']}</button></span><button class="ib" data-do="reportClose" aria-label="Back to the chat" data-tip="Back to the chat">${ui['arrow-left']}</button>${rest}</header>`;
/** Says that something is coming. The answer tells whether it is still wanted when it is here. */
export function reading(title = '') {
  const mine = ++turn,
    box = $('reader'),
    late = setTimeout(() => {
      if (mine !== turn) return;
      box._html = null;
      box.innerHTML = `${bar(`<b class="cut">${esc(title)}</b>`)}${loader('Opening it')}`;
      box.hidden = false;
    }, 140);
  return () => {
    if (mine !== turn) return false;
    clearTimeout(late);
    return true;
  };
}
/** Whatever is still on its way is not wanted any more. */
export const leave = () => {
  turn++;
};
