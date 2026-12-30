// Finding words in the thread that is open. Every message is searched, also the ones that are not on the page yet.
import { S, $, ui, node, plain } from './core.js';
import { go } from './chat.js';
let bar = null,
  hits = [],
  at = 0,
  of = '';
const marks = window.CSS?.highlights && window.Highlight ? CSS.highlights : null;
export const closeFind = () => {
  if (!bar) return false;
  bar.remove();
  bar = null;
  marks?.delete('found');
  marks?.delete('foundnow');
  $('text').focus();
  return true;
};
function light(q) {
  if (!marks) return;
  const all = [],
    now = [];
  if (q) {
    const w = document.createTreeWalker($('list'), NodeFilter.SHOW_TEXT, n =>
      n.parentElement.closest('.body') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT,
    );
    for (let n; (n = w.nextNode()); ) {
      const t = n.data.toLowerCase();
      for (let i = t.indexOf(q); i >= 0; i = t.indexOf(q, i + q.length)) {
        const r = new Range();
        r.setStart(n, i);
        r.setEnd(n, Math.min(n.length, i + q.length));
        (+n.parentElement.closest('.msg')?.dataset.n === hits[at] ? now : all).push(r);
      }
    }
  }
  marks.set('found', new Highlight(...all));
  marks.set('foundnow', new Highlight(...now));
}
export function findIn() {
  if (!S.cur) return;
  if (bar) {
    bar.querySelector('input').focus();
    return bar.querySelector('input').select();
  }
  of = S.cur.id;
  hits = [];
  at = 0;
  bar = node(
    `<div id="finder" role="search"><label class="find">${ui.search}<input placeholder="Find in this thread" aria-label="Find in this thread" autocomplete="off" spellcheck="false"></label><output></output><button class="ib sm" data-way="-1" data-tip="Earlier" aria-label="Earlier">${ui['chevron-down']}</button><button class="ib sm" data-way="1" data-tip="Later" aria-label="Later">${ui['chevron-down']}</button><button class="ib sm" data-way="0" aria-label="Close">${ui.x}</button></div>`,
  );
  $('feed').before(bar);
  const input = bar.querySelector('input'),
    out = bar.querySelector('output'),
    q = () => input.value.trim().toLowerCase();
  const show = jump => {
    out.textContent = !q() ? '' : hits.length ? `${at + 1} of ${hits.length}` : 'Nothing';
    for (const b of bar.querySelectorAll('[data-way="1"], [data-way="-1"]')) b.disabled = hits.length < 2;
    if (jump && hits.length) go(hits[at], true);
    light(q());
  };
  const look = () => {
      const w = q();
      hits = w ? S.cur.messages.filter(m => plain(m.text).toLowerCase().includes(w)).map(m => m.n) : [];
      at = Math.max(0, hits.length - 1);
      show(true);
    },
    turn = d => {
      if (!hits.length) return;
      at = (at + d + hits.length) % hits.length;
      show(true);
    };
  input.oninput = look;
  input.onkeydown = e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      turn(e.shiftKey ? 1 : -1);
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeFind();
    }
  };
  bar.onclick = e => {
    const b = e.target.closest('[data-way]');
    if (b) +b.dataset.way ? turn(+b.dataset.way) : closeFind();
  };
  const said = getSelection().toString().trim();
  if (said && said.length < 80 && !said.includes('\n')) {
    input.value = said;
    look();
  } else show();
  input.focus();
  input.select();
}
// Another thread: what was looked for belongs to the last one.
export const leaveFind = () => {
  if (bar && S.cur?.id !== of) closeFind();
};
