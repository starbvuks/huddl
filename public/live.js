// The button that opens the code view, and the ways into it from the rest of the app. The view itself is in ide.js.
import { S, $, store, groupOf, note } from './core.js';
import { IDE_CMD, IDE_DO, findIn, focusIde, ideOn, quick, startIde, stopIde } from './ide.js';
import { hub } from './ide-hub.js';
const box = () => $('studio'),
  of = () => groupOf(S.cur)?.id ?? S.cur?.id;
// Watching is one more open line to the server, so among several panes one at a time has it.
const lit = on => {
  const k = `studio:${of()}`;
  if (S.pane) return parent.room.deck.air(window.frameElement, on);
  if (on === undefined) return store[k] === '1';
  if (on) store[k] = '1';
  else store.removeItem(k);
};
export const canWatch = () => !!S.cur && !S.side && !S.guest && !S.cur.dm && !!S.cur.hands;
export function drawStudio() {
  if (S.deck) {
    stopIde();
    box().hidden = true;
    $('main').classList.remove('coding');
    return;
  }
  const can = canWatch(),
    want = can && lit(),
    id = of();
  $('liveBtn').hidden = !can;
  if (hub.id && (!want || hub.id !== id)) stopIde();
  $('main').classList.toggle('coding', want);
  $('liveBtn').setAttribute('aria-pressed', String(want));
  box().hidden = !want;
  liveDot();
  if (want && !hub.id) startIde(id);
}
// A dot on the button while someone is making something, so there is a reason to look.
export const liveDot = () =>
  $('liveBtn').classList.toggle('onAir', !!S.cur?.jobs?.some(j => j.state === 'doing' && !j.dig));
const enter = () => {
  if (!canWatch()) {
    note('That opens in a thread with a folder.');
    return false;
  }
  if (!ideOn()) {
    lit(true);
    drawStudio();
  }
  return ideOn();
};
export const LIVE_DO = {
  ...IDE_DO,
  studio: () => {
    if (!canWatch()) return;
    lit(!lit());
    drawStudio();
    if (!ideOn()) $('text').focus();
    else focusIde();
  },
  askedFile: b => {
    if (enter()) hub.open(b.dataset.path, { place: '' });
  },
  openFile: () => {
    if (enter()) quick();
  },
};
// The keys of the code view. The four that show a tool open the view as well; the others only mean something inside it.
const OPENS = ['codefiles', 'codefind', 'codechanges', 'codechecks'];
export const CODE_CMD = Object.fromEntries(
  Object.entries(IDE_CMD).map(([k, f]) => [
    k,
    () => {
      if (OPENS.includes(k) ? enter() : ideOn()) f();
    },
  ]),
);
export const canCode = id => canWatch() && (OPENS.includes(id) || ideOn()),
  findInFile = () => ideOn() && findIn();
