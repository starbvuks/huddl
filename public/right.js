// The right-click menu. Everything you can do to a person, a thread, a message, a file or a note is one click away, right where the pointer is.
import { S, $, ui, seat, soulOf, node, menu, shut, api, note } from './core.js';
import { roleName } from './roles.js';
import { pinsFor } from './pins.js';
import { iceItems } from './ice.js';

const here = node('<i id="here" aria-hidden="true"></i>');
const TYPES = 'input, textarea, [contenteditable=true], .xterm, .cm-editor';
const label = b => b.dataset.tip || b.getAttribute('aria-label') || b.textContent.trim();

export function startRight({ DO, may, editSeat, leave, clip }) {
  document.body.append(here);
  const at = (x, y, data = {}) => {
    for (const k of Object.keys(here.dataset)) delete here.dataset[k];
    Object.assign(here.dataset, data);
    Object.assign(here.style, { left: `${x}px`, top: `${y}px` });
    return here;
  };
  // Runs one of the app's own actions as if its button had been under the pointer.
  const go = (name, data) => {
    Object.keys(here.dataset).forEach(k => {
      delete here.dataset[k];
    });
    Object.assign(here.dataset, data);
    DO[name]?.(here);
  };
  const from = b => ({ label: label(b), icon: b.innerHTML, run: () => go(b.dataset.do, { ...b.dataset }) });
  const quick = el =>
    [...el.querySelectorAll('.quick [data-do], .acts [data-do]')]
      .filter(b => !b.disabled && may(b.dataset.do))
      .map(from);
  const edit = (s, part) => {
    editSeat(here, s.id);
    const p = $('pop');
    if (part === 'role') p?.querySelector('[data-x=roles]')?.click();
    else {
      const i = p?.querySelector(part === 'model' ? '#sFind' : '#sName');
      i?.focus();
      i?.select();
    }
  };

  function person(s) {
    return [
      { head: s.name },
      ...(S.cur.dm
        ? []
        : [
            { label: 'Message privately', icon: ui['message-circle'], run: () => go('dm', { soul: soulOf(S.cur, s) }) },
          ]),
      { label: `Mention ${s.name}`, icon: ui.reply, run: () => go('askSeat', { id: s.id }) },
      '-',
      { label: 'Rename', icon: ui.pencil, run: () => edit(s, 'name') },
      { label: 'Role', sub: roleName(s.role ?? s.part ?? ''), icon: ui.users, run: () => edit(s, 'role') },
      { label: 'Change model', icon: ui['sliders-horizontal'], run: () => edit(s, 'model') },
      {
        label: 'Start fresh',
        sub: 'They read the notes and the last part again',
        icon: ui['rotate-cw'],
        run: () =>
          api(`threads/${S.cur.id}/fresh`, { seat: s.id }).then(
            () => note(`${s.name} starts fresh`),
            e => note(e.message),
          ),
      },
      ...iceItems(s),
      ...(s.ice
        ? []
        : [
            {
              label: s.muted ? 'Listen again' : 'Mute',
              sub: s.muted ? '' : 'Quiet unless you mention them',
              icon: ui[s.muted ? 'volume-2' : 'volume-x'],
              run: () => go('mute', { id: s.id }),
            },
          ]),
      ...(S.cur.seats.length > 1
        ? ['-', { label: 'Remove from this thread', icon: ui['user-minus'], bad: true, run: () => leave(s) }]
        : []),
    ];
  }
  const who = t => {
    const row = t.closest('.person[data-id]:not(.place), [data-spot]');
    if (row) return seat(row.dataset.id ?? row.dataset.spot);
    const dm = t.closest('.hit[data-soul]');
    if (dm) return S.cur?.seats.find(s => soulOf(S.cur, s) === dm.dataset.soul);
    const head = t.closest('.msg .head .face, .msg .head b');
    if (head) return seat(S.cur?.messages.find(m => m.n === +head.closest('.msg').dataset.n)?.from);
  };

  function items(t) {
    const words = getSelection().toString().trim(),
      copy =
        words && getSelection().containsNode(t, true) ? [{ label: 'Copy', icon: ui.copy, run: () => clip(words) }] : [],
      more = l => (copy.length && l.length ? [...copy, '-', ...l] : [...copy, ...l]);
    const a = t.closest('a[href]');
    if (a && /^https?:/.test(a.href))
      return more([
        { label: 'Open', icon: ui['external-link'], run: () => a.click() },
        { label: 'Copy link', icon: ui.link, run: () => clip(a.href) },
        ...pinsFor(t),
      ]);
    const s = !S.guest && !S.side && who(t);
    if (s) return person(s);
    const thread =
      !S.guest &&
      !S.side &&
      t.closest(
        '.thread[data-id], .nook[data-id], .fl-room[data-id], .wv-room[data-id], .place[data-id], .thread .hit[data-id]',
      );
    if (thread) return { thread: thread.dataset.id };
    const row = t.closest('.item, .msg, .madepic, [data-do=fileOpen]') ?? t.closest(':has(> .quick)');
    if (!row) return more(pinsFor(t));
    const first =
        row.dataset.do === 'goto'
          ? [{ label: 'Go to the message', icon: ui['message-circle'], run: () => go('goto', { ...row.dataset }) }]
          : row.dataset.do === 'fileOpen'
            ? [{ label: 'Open', icon: ui['file-text'], run: () => go('fileOpen', { ...row.dataset }) }]
            : [],
      rest = quick(row);
    return more([...first, ...rest, ...pinsFor(t)]);
  }

  document.addEventListener('contextmenu', e => {
    const t = e.target.closest?.('*');
    if (!t || t.closest(TYPES)) return;
    e.preventDefault();
    if (t.closest('#pop')) return;
    const h = t.closest('#threads h3[data-move]');
    if (h) {
      shut();
      at(e.clientX, e.clientY, { key: h.dataset.key });
      return DO.partMenu(here);
    }
    const list = items(t);
    shut();
    if (list.thread) {
      at(e.clientX, e.clientY, { id: list.thread });
      DO.threadMenu(here);
    } else if (list.length) menu(at(e.clientX, e.clientY), list);
  });
  // Two clicks on a name change it, the way they do in a list of files.
  document.addEventListener('dblclick', e => {
    if (S.guest || S.side || e.target.closest(TYPES)) return;
    const row = e.target.closest('.person[data-id]:not(.place)'),
      t = e.target.closest('#threads .thread[data-id]');
    if (row && !e.target.closest('.quick')) {
      shut();
      at(e.clientX, e.clientY);
      const s = seat(row.dataset.id);
      if (s) edit(s, 'name');
    } else if (t && !e.target.closest('.ib')) DO.renameRow(t);
  });
}
