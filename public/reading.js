// What is opened lies over the app in a window of its own. It is there at once: what takes time comes into it, and never once something else was opened.
import { $, esc, loader, ui } from './core.js';
import { unshaped } from './stage.js';
let turn = 0;
export const bar = (rest = '') =>
  `<header class="top">${rest || '<span class="grow"></span>'}<button class="ib" data-do="reportClose" aria-label="Close" data-tip="Close">${ui.x}</button></header>`;
// What is opened is a window over the app: what lies under it takes no keys and no clicks, and a click beside it closes it.
const UNDER = ['side', 'main', 'room'];
export const beneath = () => {
  const on = ['reader', 'easel'].some(id => !$(id).hidden);
  for (const id of UNDER) $(id).inert = on;
};
for (const id of ['reader', 'easel']) {
  new MutationObserver(beneath).observe($(id), { attributeFilter: ['hidden'] });
  const box = $(id).closest('.lifted');
  let down = false;
  box.addEventListener('pointerdown', e => {
    down = e.target === box;
  });
  box.addEventListener('click', e => {
    if (down && e.target === box) box.dispatchEvent(new CustomEvent('beside'));
  });
}
/** Says that something is coming. The answer tells whether it is still wanted when it is here. */
export function reading(title = '') {
  const mine = ++turn,
    box = $('reader'),
    late = setTimeout(() => {
      if (mine !== turn) return;
      box._html = null;
      unshaped(box);
      box.innerHTML = `${bar(`<b class="cut">${esc(title)}</b><span class="grow"></span>`)}${loader('Opening it')}`;
      box.hidden = false;
    }, 140);
  return () => {
    if (mine !== turn) return false;
    clearTimeout(late);
    unshaped(box);
    return true;
  };
}
/** Whatever is still on its way is not wanted any more. */
export const leave = () => {
  turn++;
};
