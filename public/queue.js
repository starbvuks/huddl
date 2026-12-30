// Between your keyboard and the thread: what you send stands in the chat at once, and what you line up waits above the prompt.
import { S, $, api, esc, ib, node, note, setHtml, ui } from './core.js';
import { place, scroll } from './chat.js';
const out = new Set(),
  same = (a, b) => a.trim().slice(0, 400) === b.trim().slice(0, 400);
// Your own words, before the thread has said it has them. After a moment without an answer it says so.
export function echo(id, { text, files = [], about = [] }) {
  const e = { id, text, el: null };
  if (S.cur?.id === id && !S.deck) {
    $('list').querySelector('.hello')?.remove();
    e.el = place({ n: -1, from: 'user', text, files, about, at: new Date().toISOString() }, true);
    e.el.classList.add('sending');
    scroll.stick = true;
    $('feed').scrollTop = $('feed').scrollHeight;
  }
  const slow = setTimeout(() => e.el?.classList.add('slow'), 900);
  e.done = () => {
    clearTimeout(slow);
    out.delete(e);
    e.el?.remove();
  };
  out.add(e);
  return e;
}
export const arrived = (id, m) => {
  for (const e of out) if (e.id === id && same(e.text, m.text)) return e.done();
};
export function drawQueue() {
  const l = S.cur?.queue ?? [],
    box = $('queue');
  box.hidden = !l.length;
  if (box.querySelector('textarea')) return;
  setHtml(
    box,
    l
      .map(
        (q, i) =>
          `<div class="queued" data-id="${q.id}"><span class="ic">${i ? '' : (ui['list-end'] ?? ui.clock)}</span><button class="grow cut" data-do="queueEdit" data-tip="Change it">${esc(q.text || q.files.map(f => f.name ?? 'A file').join(', '))}</button>${q.files?.length && q.text ? `<small>${q.files.length} ${q.files.length === 1 ? 'file' : 'files'}</small>` : ''}${ib('arrow-up', 'Send it now', 'data-do="queueNow"')}${ib('x', 'Take it out', 'data-do="queueDrop"')}</div>`,
      )
      .join(''),
  );
}
const say = (b, what, more = {}) =>
  api(`threads/${S.cur.id}/queue`, { do: what, id: b.closest('.queued').dataset.id, ...more }).catch(e =>
    note(e.message),
  );
export const QUEUE = {
  queueNow: b => say(b, 'now'),
  queueDrop: b => say(b, 'drop'),
  queueEdit: b => {
    const row = b.closest('.queued'),
      q = S.cur.queue.find(q => q.id === row.dataset.id);
    if (!q) return;
    const t = node('<textarea rows="1" aria-label="Your message"></textarea>');
    t.value = q.text;
    b.replaceWith(t);
    const fit = () => {
      t.style.height = '0';
      t.style.height = `${Math.min(t.scrollHeight, 160)}px`;
    };
    t.oninput = fit;
    fit();
    t.focus();
    t.setSelectionRange(t.value.length, t.value.length);
    let over = false;
    const end = keep => {
      if (over) return;
      over = true;
      if (keep && t.value.trim() !== q.text) say(t, 'edit', { text: t.value });
      t.remove();
      $('queue')._html = null;
      drawQueue();
    };
    t.onblur = () => end(true);
    t.onkeydown = e => {
      if (e.isComposing) return;
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        end(true);
        $('text').focus();
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        end(false);
        $('text').focus();
      }
    };
  },
};
