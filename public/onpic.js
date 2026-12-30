// Commenting on a picture that was opened out of the chat or the files. The first comment puts the picture on the canvas, where whoever made it hears about it. In a private chat it stays there: the comments go to the chat as a message, with the picture marked.
import { S, api, esc, node, note, person, ui } from './core.js';
import { EASEL, became } from './canvas.js';
import { marked, marks } from './marks.js';

const open = new Set();
export const marksChanged = () => {
  for (const o of open) o();
};
const HERE = /^\/api\/threads\/([\w-]+)\/(?:files|made|canvas)\//;

// frame: the element around the picture. stage: what moves and sizes it. within: the window it is in. leave: closes that window.
export function commentable({ img, frame, stage, within, leave }) {
  const url = new URL(img.src, location.href),
    [, thread] = (url.origin === location.origin && url.pathname.match(HERE)) || [];
  if (!thread || S.guest) return { close() {}, escape: () => false };
  const src = url.pathname + url.search,
    bar = node('<div class="mk-bar" role="status"></div>'),
    mine = []; // in a private chat: what was said so far
  let at = null, // where it is on the canvas: id and version
    own = null, // that thing, when the thread on the screen is another one
    card = null;
  const sheet = () => {
      if (at?.private) return { id: '', rev: 0, at: '', notes: mine };
      return (at?.id && ((S.cur?.sheets ?? []).find(s => s.id === at.id && !s.gone) ?? own)) || null;
    },
    rev = () => (at?.private ? 0 : at?.rev),
    layer = marks({ on: frame, sheet, rev, send, pick, within, ready: () => !stage.moved && !shut() }),
    refresh = () => {
      layer.draw();
      const n = sheet()?.notes.filter(n => !n.done).length ?? 0;
      bar.innerHTML = n
        ? `<span>${n} comment${n > 1 ? 's' : ''}</span>${at.private ? '<button data-send>Send them</button>' : sheet() === own ? '' : '<button data-board>Open on the canvas</button>'}`
        : `${ui['message-square-plus']}<span>Click anywhere to say what should change</span>`;
    };

  async function send(text, spot) {
    if (at?.private) {
      mine.push({ id: `m${mine.length}`, by: 'user', text, ...spot, rev: 0, at: new Date().toISOString() });
      refresh();
      return true;
    }
    try {
      const got = await api(`threads/${thread}/canvas`, { do: 'comment', src, text, ...spot });
      at = { id: got.id, rev: got.rev };
      if (!(S.cur?.sheets ?? []).some(s => s.id === at.id)) {
        own ??= { id: at.id, rev: at.rev, at: '', notes: [] };
        own.notes.push({ id: got.note, by: 'user', text, ...spot, rev: at.rev, at: new Date().toISOString() });
      }
      refresh();
      return true;
    } catch (e) {
      note(e.message);
      return false;
    }
  }
  // Reading one, right where it is.
  function shut() {
    if (!card) return false;
    card.remove();
    card = null;
    return true;
  }
  function pick(n, pin) {
    const again = card?.dataset.c === n.id;
    shut();
    if (again) return;
    const by = n.by === 'user' ? 'You' : (person(n.by)?.name ?? n.name ?? ''),
      s = sheet();
    card = node(
      `<div class="mk-card" data-c="${n.id}"><b>${esc(by)}</b><p>${esc(n.text)}</p>${at.private || s === own ? '' : became(n, s, false)}<div class="ends">${n.by === 'user' ? '<button class="btn sm" data-k="unsay">Remove</button>' : ''}<span class="grow"></span>${at.private || s === own ? '' : '<button class="btn sm" data-k="settle">Settled</button>'}</div></div>`,
    );
    within.append(card);
    const p = pin.getBoundingClientRect(),
      w = within.getBoundingClientRect(),
      fit = (v, size, from, to) => Math.max(from + 8, Math.min(to - size - 8, v)),
      right = p.right + 10 + card.offsetWidth < w.right - 8;
    card.style.left = `${fit(right ? p.right + 10 : p.left - 10 - card.offsetWidth, card.offsetWidth, w.left, w.right)}px`;
    card.style.top = `${fit(p.top - 8, card.offsetHeight, w.top, w.bottom)}px`;
    card.onclick = async e => {
      const k = e.target.closest('[data-k]')?.dataset.k;
      e.stopPropagation();
      if (!k) return;
      shut();
      if (at.private || s === own) s.notes.splice(s.notes.indexOf(n), 1);
      if (!at.private)
        await api(`threads/${thread}/canvas`, { id: at.id, do: k, comment: n.id, done: true }).catch(x =>
          note(x.message),
        );
      refresh();
    };
  }
  async function deliver() {
    if (!mine.length) return;
    const l = mine.splice(0),
      body = await marked(img, l),
      name = (img.alt || 'picture').replace(/\.\w+$/, '');
    try {
      const r = await fetch(`/api/threads/${thread}/upload`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-room-file', 'x-name': encodeURIComponent(`${name}, marked.png`) },
        body,
      });
      if (!r.ok) throw new Error(await r.text());
      await api(`threads/${thread}/say`, {
        text: `On “${name}”:\n${l.map((n, i) => `${i + 1}. ${n.text}`).join('\n')}`,
        files: [await r.json()],
      });
    } catch (e) {
      mine.unshift(...l);
      refresh();
      note(e.message);
      throw e;
    }
  }
  bar.onclick = e => {
    e.stopPropagation();
    if (e.target.closest('[data-board]')) {
      leave();
      EASEL.sheetOpen({ dataset: { id: at.id } });
    } else if (e.target.closest('[data-send]')) deliver().then(leave, () => {});
  };
  frame.addEventListener('pointerdown', () => {
    stage.moved = false;
  });
  within.append(bar);
  open.add(refresh);
  refresh();
  api(`threads/${thread}/canvas`, { do: 'on', src }).then(
    r => {
      if (r.none) return close();
      at = r.id || r.private ? r : null;
      if (at?.rev === undefined && at?.id) at.rev = sheet()?.rev;
      refresh();
    },
    () => close(),
  );
  function close() {
    open.delete(refresh);
    layer.el.remove();
    bar.remove();
    shut();
  }
  return {
    close: () => {
      deliver().catch(() => {});
      close();
    },
    escape: () => layer.drop() || shut(),
  };
}
