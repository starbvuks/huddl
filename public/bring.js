// Bringing in a conversation from Claude Code, Codex or T3 Code (src/bringin.mjs): the list to pick from, and the old conversation inside its entry in the chat.
// Loaded when somebody opens one of the two.
import { render } from './chat.js';
import {
  S,
  ago,
  api,
  byNumber,
  clock,
  esc,
  loader,
  mark,
  node,
  note,
  placePop,
  plain,
  setHtml,
  show,
  shut,
  ui,
} from './core.js';

if (!document.querySelector('link[href="/bring.css"]'))
  document.head.append(node('<link rel="stylesheet" href="/bring.css">'));

const long = ms => {
    const m = Math.round(ms / 60_000);
    return m < 1
      ? '1 min'
      : m < 60
        ? `${m} min`
        : m < 48 * 60
          ? `${Math.round(m / 60)} h`
          : `${Math.round(m / 1440)} days`;
  },
  says = s =>
    [
      s.app,
      s.name,
      `${long(s.at - s.began)} long`,
      s.busy ? 'still working' : s.here ? (s.here.more ? 'here already, and went on since' : 'here already') : '',
    ]
      .filter(Boolean)
      .join(', ');
const row = (s, i, on) =>
  `<div class="frow oldRow${i === on ? ' on' : ''}" data-i="${i}" role="option" aria-selected="${i === on}" data-tip="${esc([s.cwd, s.branch].filter(Boolean).join('\n'))}">${mark({ provider: s.provider, model: s.model })}<span class="grow cut"><b>${esc(s.title)}</b><small class="cut">${esc(says(s))}${s.title === s.first ? '' : `<span class="oldFirst">${esc(s.first)}</span>`}</small></span><time>${ago(s.at)}</time></div>`;

const lists = new Map(); // what was there the last time, by thread, so it is there at once
/** @param {Element} at @param {{ workIn: (dir: string) => any, open: (id: string, still: boolean) => any, go: (n: number) => any }} app */
export function pickOld(at, app) {
  const done = async (id, n) => {
      if (S.cur?.id !== id) return;
      await app.open(id, true);
      app.go(n);
    },
    project = async () => {
      const { pickFolder } = await import('./pickfolder.js');
      pickFolder(at, { choose: dir => app.workIn(dir).then(() => S.cur?.folder && pickOld(at, app)) });
    };
  const { id, folder } = S.cur;
  const box = show(
    at,
    `<label class="find">${ui.search}<input placeholder="Find a conversation" aria-label="Find a conversation" autocomplete="off" spellcheck="false"></label><div class="flist scroll" role="listbox" aria-label="Conversations"></div><div class="ffoot" hidden></div>`,
    { cls: 'folders', mid: true },
  );
  if (!box) return;
  const input = box.querySelector('input'),
    [out, foot] = ['.flist', '.ffoot'].map(s => box.querySelector(s));
  let list = lists.get(`${id} ${folder}`),
    failed = '',
    rows = [],
    on = 0,
    sure = null, // one that is still working, and whether to take it as it is
    going = false;
  const draw = () => {
    if (!box.isConnected) return;
    const q = plain(input.value).toLowerCase().trim().split(/\s+/).filter(Boolean),
      of = s => [s.title, s.first, s.app, s.name, s.branch, s.cwd].join(' ').toLowerCase();
    rows = (list ?? []).filter(s => q.every(w => of(s).includes(w)));
    on = Math.max(0, Math.min(on, rows.length - 1));
    box.classList.toggle('oldGoing', going);
    setHtml(
      out,
      !folder
        ? '<div class="empty"><b>Pick the project first</b><p>Then the conversations you had in it are here.</p><button class="btn main" data-old="project">Pick a project</button></div>'
        : failed
          ? `<p class="quiet pad">${esc(failed)}</p>`
          : !list
            ? loader('Looking for your conversations')
            : rows.map((s, i) => row(s, i, on)).join('') ||
              (q.length
                ? `<p class="quiet pad">No conversation with “${esc(input.value.trim())}”.</p>`
                : `<div class="empty"><b>No conversations in this project yet</b><p>What you talk about with Claude Code, Codex or T3 Code in ${esc(folder)} shows up here.</p></div>`),
    );
    setHtml(
      foot,
      going
        ? '<span class="grow cut quiet shine">Bringing it in</span>'
        : sure
          ? `<span class="grow">It is still working there. What it has so far can come in now, and the rest later.</span><button class="btn" data-old="wait">Not now</button><button class="btn main" data-old="now">Bring it in</button>`
          : '',
    );
    foot.hidden = !foot.childElementCount;
  };
  const bring = async (s, yes = false) => {
    if (going) return;
    if (s.here && !s.here.more) {
      shut();
      return done(id, s.here.n);
    }
    sure = s.busy && !yes ? s : null;
    if (sure) return draw();
    going = true;
    draw();
    try {
      const r = await api(`threads/${id}/bringin`, { key: s.key });
      lists.delete(`${id} ${folder}`);
      if (box.isConnected) shut();
      await done(id, r.n);
    } catch (e) {
      note(e.message);
      going = false;
      draw();
    }
  };
  input.oninput = () => {
    on = 0;
    sure = null;
    draw();
  };
  box.onkeydown = e => {
    const step = { ArrowDown: 1, ArrowUp: rows.length - 1 }[e.key];
    if (step !== undefined) {
      e.preventDefault();
      on = (on + step) % Math.max(1, rows.length);
      sure = null;
      draw();
      out.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && e.target === input && !e.isComposing) {
      e.preventDefault();
      if (rows[on]) bring(rows[on], sure === rows[on]);
    }
  };
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-old]')?.dataset.old,
      r = e.target.closest('.oldRow');
    if (b === 'project') {
      shut();
      project();
    } else if (b === 'now') bring(sure, true);
    else if (b) {
      sure = null;
      draw();
    } else if (r) {
      on = +r.dataset.i;
      bring(rows[on]);
    }
  });
  draw();
  placePop(false);
  // In the middle over what opened it, like the folders.
  const a = at.getBoundingClientRect(),
    strip = Number.parseFloat(getComputedStyle(document.body).paddingTop) || 0;
  if (box.offsetTop < strip + 8) box.style.top = `${strip + 8}px`;
  if (a.width)
    box.style.left = `${Math.max(8, Math.min(a.left + a.width / 2 - box.offsetWidth / 2, innerWidth - box.offsetWidth - 8))}px`;
  input.focus();
  if (folder)
    api(`threads/${id}/bringin`).then(
      r => {
        list = r.list;
        lists.set(`${id} ${folder}`, list);
        draw();
      },
      e => {
        failed = e.message;
        draw();
      },
    );
}

/* ---------- the old conversation, inside its entry ---------- */
const STEP = 20,
  read = new Map();
const spoken = x =>
  `<section class="oldTurn" data-n="${x.n ?? ''}"><div class="oldSaid${x.agent ? ' other' : ''}">${x.agent ? '<small>Another agent</small>' : ''}<div class="body bubble"></div></div>${x.said.length > 1 ? `<details class="oldWay"><summary>${ui['chevron-right']}What it said on the way</summary></details>` : ''}${x.said.length ? '<div class="body oldBack"></div>' : ''}<small class="oldWhen">${[x.at ? clock(x.at) : '', x.files.length ? `${x.files.length} ${x.files.length > 1 ? 'files' : 'file'} changed` : ''].filter(Boolean).join(', ')}</small></section>`;
function turn(x) {
  const el = node(spoken(x)),
    way = el.querySelector('.oldWay');
  render(el.querySelector('.bubble'), x.text || 'A picture', false, true, true);
  if (x.said.length) render(el.querySelector('.oldBack'), x.said.at(-1), false, true);
  if (x.files.length) el.querySelector('.oldWhen').dataset.tip = x.files.slice(0, 20).join('\n');
  way?.addEventListener(
    'toggle',
    () => {
      for (const s of x.said.slice(0, -1)) {
        const p = node('<div class="body"></div>');
        way.append(p);
        render(p, s, false, true);
      }
    },
    { once: true },
  );
  return el;
}
/** Somebody took it up, or could not. */
export function changed({ n, state, says }) {
  const m = byNumber(n),
    el = document.querySelector(`.brought[data-n="${n}"] .oldHead small`);
  if (m?.brought) Object.assign(m.brought, { state, says });
  if (el) el.textContent = says;
}
/** Goes to something the user said there: the entry opens at it. */
export function goOld(n, go) {
  const m = S.cur.messages.find(x => x.brought && n < x.n && n >= x.n - x.brought.asks);
  if (!m) return;
  go(m.n);
  const el = document.querySelector(`.brought[data-n="${m.n}"]`);
  if (el) openOld(el, n);
}
/** Opens or closes an entry. With `n`, opens it at that one of their old messages. */
export async function openOld(el, n) {
  const m = byNumber(+el.dataset.n),
    box = el.querySelector('.oldIn'),
    open = n !== undefined || box.hidden;
  if (!m?.brought) return;
  box.hidden = !open;
  el.querySelector('.oldHead').setAttribute('aria-expanded', open);
  if (!open) return;
  const { id } = m.brought;
  if (!read.has(id)) {
    if (!box.childElementCount) box.innerHTML = loader('Opening the conversation');
    try {
      const got = await api(`threads/${S.cur.id}/bringin/${id}`);
      // The user's own messages there have the numbers just before the entry.
      let k = m.n - got.turns.filter(x => !x.agent).length;
      for (const x of got.turns) if (!x.agent) x.n = k++;
      read.set(id, got);
    } catch {
      box.innerHTML =
        '<p class="quiet pad">The old conversation is not here any more. What everybody was told of it stays.</p>';
      return;
    }
  }
  if (!box.isConnected) return;
  const { turns, left } = read.get(id);
  let from = Math.max(0, turns.length - STEP);
  if (n !== undefined)
    from = Math.min(
      from,
      Math.max(
        0,
        turns.findIndex(x => x.n === n),
      ),
    );
  const list = node('<div class="oldList scroll" tabindex="0" aria-label="The old conversation"></div>'),
    more = node('<button class="btn oldMore">Show earlier</button>'),
    fill = (a, b) => turns.slice(a, b).map(turn),
    can = () => {
      more.hidden = !from;
    };
  more.onclick = () => {
    const was = from,
      tall = list.scrollHeight - list.scrollTop;
    from = Math.max(0, from - STEP);
    more.after(...fill(from, was));
    can();
    list.scrollTop = list.scrollHeight - tall;
  };
  can();
  if (left)
    list.append(node(`<p class="quiet">${left} older messages are not kept here. They are still in the original.</p>`));
  list.append(more, ...fill(from, turns.length));
  if (!turns.length)
    list.append(node('<p class="quiet">Nothing was said in between. It only finished what it was doing.</p>'));
  box.replaceChildren(list);
  const to = n !== undefined && list.querySelector(`[data-n="${n}"]`);
  if (to) {
    list.scrollTop = to.offsetTop - list.offsetTop - 12;
    to.classList.add('oldHit');
  } else list.scrollTop = list.scrollHeight;
}
