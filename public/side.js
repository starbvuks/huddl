// The list of threads on the left: folding, sorting, groups of your own, and moving things where you want them.
import { S, $, ui, esc, node, setHtml, api, note, menu, ago } from './core.js';
import { arrange, baseOf, moved, tidy } from './arrange.js';
import { landing, letGo, over } from './deck.js';

let look = null,
  from = null,
  timer = null,
  parts = [],
  drag = null,
  naming = false,
  direct = () => '',
  seen = () => 0,
  fresh = false,
  go = {};
const more = new Set();
const get = () => {
  if (!look || (!timer && from !== S.settings)) {
    from = S.settings;
    look = tidy(from?.side);
  }
  return look;
};
const send = () => {
  timer = null;
  api('side', look).catch(e => note(e.message));
};
const save = p => {
  look = tidy({ ...get(), ...p });
  drawSide();
  clearTimeout(timer);
  timer = setTimeout(send, 250);
};
addEventListener('pagehide', () => {
  if (timer) {
    clearTimeout(timer);
    send();
  }
});
export const startSide = o => {
  ({ direct, seen, go } = o);
};
export const sideLook = get,
  setSide = save,
  order = () => parts.filter(p => !get().fold.includes(p.key)).flatMap(p => p.list),
  asking = t => !!asks(t);
export const held = () => !!drag?.on || naming;

/* ---------- drawing ---------- */
const up = t => t.room && S.threads.get(t.room.from),
  inner = t => up(t) && !up(t).archived;
// Something only you can do: allow a step, or answer a question that is still open.
const asks = t => t.asks || t.cards,
  need = t =>
    `<span class="needs" data-tip="${t.asks ? 'Needs your yes or no' : 'Has a question for you'}">${ui['circle-question-mark']}</span>`;
const row = t => {
  const on = t.id === S.cur?.id,
    unread = !on && seen(t) < t.count;
  return `<div class="row thread${on ? ' on' : S.deck?.has(t.id) ? ' beside' : ''}${inner(t) ? ' sub' : ''}" data-id="${t.id}"><button class="hit" data-do="open" data-id="${t.id}" ${on ? 'aria-current="page"' : ''}><span class="state">${asks(t) ? need(t) : t.busy ? '<span class="spin"></span>' : unread ? '<span class="dot"></span>' : ui[t.room?.pair ? 'lock' : t.room ? 'door-open' : t.branch ? 'git-branch' : 'message-circle']}</span><span class="cut grow">${esc(t.title)}</span></button><time>${ago(t.at)}</time><button class="ib sm" data-do="threadMenu" data-id="${t.id}" aria-label="Options for ${esc(t.title)}">${ui.ellipsis}</button></div>`;
};
// Folded, the heading still says how many are in it and whether one of them works or waits for you.
const sum = (all, n) => {
  const s = all.some(asks)
    ? need(all.find(asks))
    : all.some(t => t.busy)
      ? '<span class="spin"></span>'
      : all.some(t => t.id !== S.cur?.id && seen(t) < t.count)
        ? '<span class="dot"></span>'
        : '';
  return `<span class="n">${n}</span>${s}`;
};
const head = (p, shut, all) =>
  `<h3 class="proj${shut && all.some(t => t.id === S.cur?.id) ? ' here' : ''}" data-key="${esc(p.key)}"${p.kind === 'own' || p.kind === 'project' ? ' data-move' : ''}><button data-do="fold" data-key="${esc(p.key)}" aria-expanded="${!shut}"${p.path ? ` data-tip="${esc(p.path)}"` : ''}>${ui['chevron-down']}<span class="cut">${esc(p.name)}</span>${shut ? sum(all, p.n ?? p.list.length) : ''}</button>${p.kind === 'own' || p.kind === 'project' ? `<button class="ib sm" data-do="partMenu" data-key="${esc(p.key)}" aria-label="Options for ${esc(p.name)}">${ui.ellipsis}</button><button class="ib sm" data-do="newIn" data-key="${esc(p.key)}" data-tip="New thread here" aria-label="New thread in ${esc(p.name)}">${ui.plus}</button>` : ''}</h3>`;
export function drawSide() {
  if (held() || S.side) return;
  const l = get(),
    live = [...S.threads.values()].filter(t => !t.archived && !t.dm && (!t.room?.pair || t.id === S.cur?.id)),
    inside = new Map();
  for (const t of live.toSorted((a, b) => a.at.localeCompare(b.at)))
    if (inner(t)) inside.set(t.room.from, [...(inside.get(t.room.from) ?? []), t]);
  const SHOWN = l.show || 1e6;
  parts = arrange(
    live.filter(t => !inner(t)),
    l,
    Date.now(),
    t => ([t, ...(inside.get(t.id) ?? [])].some(asks) ? 2 : t.id !== S.cur?.id && seen(t) < t.count ? 1 : 0),
  );
  const out = [],
    dms = l.dms ? direct() : null;
  if (dms?.html) {
    const shut = l.fold.includes('dms');
    out.push(
      `<section data-key="dms">${head({ key: 'dms', kind: 'dms', name: 'Direct messages', n: dms.n, list: [] }, shut, dms.all)}${shut ? '' : dms.html}</section>`,
    );
  }
  for (const p of parts) {
    const shut = l.fold.includes(p.key),
      all = p.list.flatMap(t => [t, ...(inside.get(t.id) ?? [])]),
      long = p.kind === 'project' && p.list.length > SHOWN + 1,
      some =
        long && !more.has(p.key)
          ? p.list.filter((t, i) => i < SHOWN || t.id === S.cur?.id || t.id === S.cur?.room?.from)
          : p.list;
    out.push(
      `<section data-key="${esc(p.key)}">${head(p, shut, all)}${
        shut
          ? ''
          : `${
              some
                .flatMap(t => [t, ...(inside.get(t.id) ?? [])])
                .map(row)
                .join('') || '<p class="void">Drag threads here</p>'
            }${long && (more.has(p.key) || some.length < p.list.length) ? `<button class="row morerow" data-do="unfold" data-key="${esc(p.key)}">${more.has(p.key) ? 'Show fewer' : `${p.list.length - some.length} more`}</button>` : ''}`
      }</section>`,
    );
  }
  if (fresh) {
    $('threads')._html = null;
    fresh = false;
  }
  setHtml($('threads'), out.join(''));
}

/* ---------- what you can do ---------- */
const part = k => parts.find(p => p.key === k),
  movable = () => parts.filter(p => p.kind === 'own' || p.kind === 'project').map(p => p.key),
  headOf = k => [...$('threads').querySelectorAll('h3[data-key]')].find(h => h.dataset.key === k);
function rename(k) {
  const p = part(k),
    h = headOf(k);
  if (!p || !h || naming) return;
  naming = true;
  const input = node('<input class="field" maxlength="60" aria-label="Name">');
  input.value = p.name;
  h.replaceChildren(input);
  h.scrollIntoView({ block: 'nearest' });
  input.focus();
  input.select();
  let over = false;
  const end = keep => {
    if (over) return;
    over = true;
    naming = false;
    fresh = true;
    const v = input.value.trim(),
      l = get();
    if (!keep || !v || v === p.name) return drawSide();
    if (p.kind === 'own') save({ groups: l.groups.map(g => (g.id === p.id ? { ...g, name: v } : g)) });
    else {
      const names = { ...l.names };
      if (v === baseOf(p.path)) delete names[p.path];
      else names[p.path] = v;
      save({ names });
    }
  };
  input.onkeydown = e => {
    if (e.key === 'Enter') end(true);
    if (e.key === 'Escape') {
      e.stopPropagation();
      end(false);
    }
  };
  input.onblur = () => end(true);
}
const unpin = t => {
  if (t?.pinned) {
    t.pinned = false;
    api(`threads/${t.id}`, { pinned: false }).catch(e => note(e.message));
  }
};
const place = (id, g) => {
  const put = { ...get().put };
  delete put[id];
  if (g) {
    put[id] = g;
    unpin(S.threads.get(id));
  }
  save({ put });
};
function group(id) {
  const g = crypto.randomUUID().slice(0, 6),
    l = get();
  if (id) unpin(S.threads.get(id));
  save({
    groups: [...l.groups, { id: g, name: 'New group' }],
    ...(id ? { put: { ...l.put, [id]: g } } : {}),
    ...(l.order.length ? { order: [`g:${g}`, ...l.order] } : {}),
    fold: l.fold.filter(k => k !== `g:${g}`),
  });
  rename(`g:${g}`);
}
// Where a thread can go, for its own menu.
export function groupItems(at, id) {
  const t = S.threads.get(id),
    l = get(),
    now = l.put[id];
  if (!t || inner(t) || t.dm) return [];
  const pick = () =>
    menu(at, [
      { head: 'Move to' },
      ...l.groups.map(g => ({ label: g.name, on: g.id === now, run: () => place(id, g.id) })),
      ...(l.groups.length ? ['-'] : []),
      { label: 'New group', icon: ui.plus, run: () => group(id) },
      ...(now ? [{ label: 'Take out of the group', icon: ui.x, run: () => place(id) }] : []),
    ]);
  return [{ label: 'Move to a group', icon: ui['folder-open'], run: () => (l.groups.length ? pick() : group(id)) }];
}
export const SIDE_DO = {
  fold: b => {
    const l = get(),
      k = b.dataset.key;
    save({ fold: l.fold.includes(k) ? l.fold.filter(x => x !== k) : [...l.fold, k] });
    [...$('threads').querySelectorAll('[data-do=fold]')].find(x => x.dataset.key === k)?.focus({ focusVisible: false });
  },
  unfold: b => {
    const k = b.dataset.key;
    more.has(k) ? more.delete(k) : more.add(k);
    drawSide();
  },
  newIn: async b => {
    const p = part(b.dataset.key);
    if (!p) return;
    const l = get();
    if (l.fold.includes(p.key)) save({ fold: l.fold.filter(k => k !== p.key) });
    await go.new(p.path);
    if (p.kind === 'own' && S.cur) place(S.cur.id, p.id);
  },
  arrange: b => {
    const l = get(),
      hand = !!l.order.length || !!Object.keys(l.rows).length,
      keys = [...(l.dms ? ['dms'] : []), ...parts.map(p => p.key)],
      by = (v, label) => ({ label, on: l.by === v, run: () => save({ by: v }) }),
      sort = (v, label) => ({ label, on: !hand && l.sort === v, run: () => save({ sort: v, order: [], rows: {} }) });
    menu(b, [
      { head: 'Group by' },
      by('project', 'Project'),
      by('date', 'Date'),
      by('none', 'Nothing'),
      { head: 'Sort by' },
      sort('recent', 'Last used'),
      sort('made', 'Newest first'),
      sort('name', 'Name'),
      ...(hand ? [{ label: 'Your own order', on: true, run() {} }] : []),
      '-',
      { label: 'New group', icon: ui.plus, run: () => group() },
      ...(l.fold.length ? [{ label: 'Unfold all', icon: ui['chevron-down'], run: () => save({ fold: [] }) }] : []),
      ...(keys.every(k => l.fold.includes(k))
        ? []
        : [
            {
              label: 'Fold all',
              icon: ui['chevron-right'] ?? ui['chevron-down'],
              run: () => save({ fold: [...new Set([...l.fold, ...keys])] }),
            },
          ]),
      { label: 'What needs you first', toggle: l.first, run: v => save({ first: v }) },
      { label: 'Direct messages', toggle: l.dms, run: v => save({ dms: v }) },
    ]);
  },
  partMenu: b => {
    const p = part(b.dataset.key),
      l = get(),
      keys = movable();
    if (!p) return;
    const i = keys.indexOf(p.key),
      to = order => save({ order });
    menu(b, [
      { label: 'New thread here', icon: ui.plus, run: () => SIDE_DO.newIn({ dataset: { key: p.key } }) },
      {
        label: 'Rename',
        sub: p.kind === 'project' ? 'Only here, not the folder itself' : '',
        icon: ui.pencil,
        run: () => rename(p.key),
      },
      ...(i > 0
        ? [{ label: 'Move to the top', icon: ui['arrow-up'], run: () => to(moved(keys, p.key, keys[0])) }]
        : []),
      '-',
      p.kind === 'own'
        ? {
            label: 'Remove the group',
            sub: 'Its threads stay',
            icon: ui.x,
            run: () => save({ groups: l.groups.filter(g => g.id !== p.id), order: l.order.filter(k => k !== p.key) }),
          }
        : {
            label: p.list.length === 1 ? 'Archive its thread' : `Archive its ${p.list.length} threads`,
            sub: 'You can bring them back in Settings',
            icon: ui.archive,
            run: () => go.archive(p.list.map(t => t.id)),
          },
    ]);
  },
};

/* ---------- moving things ---------- */
const box = $('threads'),
  line = node('<i class="dropline" hidden></i>'),
  at = (y, els) =>
    els.find(el => {
      const r = el.getBoundingClientRect();
      return y < r.top + r.height / 2;
    }) ?? null;
// A thread goes anywhere in its own part, into a group of yours, to the pinned ones, or back to where it belongs. Its project is a folder, so another project is no place for it.
function spot(y) {
  const secs = [...box.querySelectorAll(':scope > section')];
  if (drag.head) {
    const all = secs.filter(s => movable().includes(s.dataset.key)),
      over = at(y, all);
    return { before: over?.dataset.key ?? null, el: over ?? all.at(-1), end: !over };
  }
  if (drag.only) return null;
  const s = secs.find(s => {
      const r = s.getBoundingClientRect();
      return y >= r.top && y < r.bottom;
    }),
    p = s && part(s.dataset.key);
  if (!p) return null;
  const t = S.threads.get(drag.id),
    here = p.list.some(x => x.id === drag.id),
    home =
      p.kind === 'project'
        ? t.folder === p.path
        : p.kind === 'all' || (p.kind === 'date' && !(get().by === 'project' && t.folder));
  if ((!here && !['own', 'pinned'].includes(p.kind) && !home) || (here && p.kind === 'date')) return null;
  const rows = [...s.querySelectorAll('.thread:not(.sub)')].filter(r => r.dataset.id !== drag.id),
    first = rows.length && at(y, rows);
  if (!rows.length || p.kind === 'date') return { p, into: s };
  if (first) return { p, before: first.dataset.id, el: first };
  const tail = rows.at(-1),
    after = p.list.filter(x => x.id !== drag.id),
    next = after[after.findIndex(x => x.id === tail.dataset.id) + 1];
  let el = tail;
  while (el.nextElementSibling?.matches('.sub')) el = el.nextElementSibling;
  return { p, before: next?.id ?? null, el, end: true };
}
function mark(to) {
  box.querySelector('.into')?.classList.remove('into');
  line.hidden = !to || !!to.into || !to.el;
  document.body.classList.toggle('nodrop', !to);
  if (to?.into) to.into.classList.add('into');
  if (!line.hidden) {
    const r = to.el.getBoundingClientRect(),
      b = box.getBoundingClientRect();
    const y = (to.end ? r.bottom : r.top) - 1;
    Object.assign(line.style, {
      top: `${y}px`,
      left: `${b.left + 10}px`,
      width: `${b.width - 20}px`,
      visibility: y < b.top - 2 || y > b.bottom ? 'hidden' : '',
    });
  }
}
function lift() {
  const el = drag.el,
    r = el.getBoundingClientRect();
  drag.on = true;
  drag.ghost = node('<div class="ghost"></div>');
  drag.ghost.append(el.cloneNode(true));
  Object.assign(drag.ghost.style, { left: `${r.left + 12}px`, width: `${r.width - 24}px` });
  document.body.append(drag.ghost);
  el.classList.add('lifted');
  document.body.append(line);
  document.body.classList.add('moving');
  getSelection().removeAllRanges();
  const roll = () => {
    if (!drag?.on) return;
    const b = box.getBoundingClientRect(),
      d = drag.now < b.top + 28 ? -1 : drag.now > b.bottom - 28 ? 1 : 0;
    if (d) {
      box.scrollTop += d * 7;
      follow();
    }
    drag.roll = requestAnimationFrame(roll);
  };
  drag.roll = requestAnimationFrame(roll);
}
// Over the conversations a thread can open beside them (deck.js). In the list it moves up and down as always.
const follow = () => {
  const out = !drag.head && drag.nowX > box.getBoundingClientRect().right && over(drag.id, drag.nowX, drag.now);
  drag.out = out;
  drag.ghost.style.transform = out
    ? `translate(${drag.nowX - parseFloat(drag.ghost.style.left) + 12}px, ${drag.now + 9}px)`
    : `translateY(${drag.now + 9}px)`;
  if (!out) over(null, -1, -1);
  drag.to = out ? null : spot(drag.now);
  mark(drag.to);
  if (out) document.body.classList.toggle('nodrop', !landing());
};
function drop(keep) {
  if (!drag) return;
  const d = drag;
  if (!d.on) {
    drag = null;
    return;
  }
  cancelAnimationFrame(d.roll);
  d.ghost.remove();
  line.remove();
  d.el.classList.remove('lifted');
  box.querySelector('.into')?.classList.remove('into');
  document.body.classList.remove('moving', 'nodrop');
  drag = null;
  fresh = true;
  const stop = e => {
    e.stopPropagation();
    e.preventDefault();
  };
  addEventListener('click', stop, { capture: true, once: true });
  setTimeout(() => removeEventListener('click', stop, true), 60);
  const to = d.to;
  if (!d.head) letGo(d.id, keep && d.out, d.make);
  if (!keep || !to) return drawSide();
  const l = get();
  if (d.head) return save({ order: moved(movable(), d.head, to.before) });
  const t = S.threads.get(d.id),
    p = to.p,
    put = { ...l.put },
    rows = { ...l.rows };
  if (p.kind === 'own') put[t.id] = p.id;
  else if (p.kind !== 'pinned') delete put[t.id];
  if (!!t.pinned !== (p.kind === 'pinned')) {
    t.pinned = p.kind === 'pinned';
    api(`threads/${t.id}`, { pinned: t.pinned }).catch(e => note(e.message));
  }
  if ((to.into && p.list.length) || p.kind === 'date') {
    /* folded, or by day: it goes in, and the order there takes care of itself */
  } else
    rows[p.key] = moved(
      p.list.map(x => x.id),
      t.id,
      to.before,
    );
  save({ put, rows });
}
box.addEventListener('pointerdown', e => {
  if (e.button || e.ctrlKey || S.guest || e.target.closest('.ib, input, .morerow')) return;
  const h = e.target.closest('h3[data-move]'),
    r = e.target.closest('.thread'),
    hit = r?.matches('.dm') ? r.querySelector('.hit') : null;
  if (h || r)
    drag = {
      el: h ?? r,
      head: h?.dataset.key,
      id: r?.dataset.id ?? hit?.dataset.id,
      only: !!r?.matches('.sub, .dm'),
      make: () => go.dm(hit.dataset.soul),
      nowX: e.clientX,
      x: e.clientX,
      y: e.clientY,
      now: e.clientY,
      pointer: e.pointerId,
      t: performance.now(),
    };
});
addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.pointer) return;
  if (!e.buttons) return drop(false);
  drag.now = e.clientY;
  drag.nowX = e.clientX;
  if (!drag.on) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8 || performance.now() - drag.t < 120) return; // a quick click with a shaky hand is still a click
    if (!drag.el.isConnected)
      drag.el = drag.head
        ? headOf(drag.head)
        : (box.querySelector(`.thread[data-id="${drag.id}"]`) ??
          box.querySelector(`.hit[data-id="${drag.id}"]`)?.closest('.thread'));
    if (!drag.el) {
      drag = null;
      return;
    }
    lift();
  }
  follow();
});
addEventListener('pointerup', () => drop(true));
addEventListener('pointercancel', () => drop(false));
addEventListener('blur', () => drop(false));
addEventListener(
  'keydown',
  e => {
    if (e.key === 'Escape' && drag?.on) {
      e.stopImmediatePropagation();
      drop(false);
    }
  },
  true,
);
