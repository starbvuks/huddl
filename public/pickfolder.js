// Picking the project a thread works on: what the user works on is there at once, typing finds it wherever it lies, and
// the folders of this computer can be looked through.
import { $, S, ago, api, cmdKey, esc, loader, note, placePop, plain, setHtml, show, shut, ui } from './core.js';

const ICON = {
  home: 'house',
  desktop: 'monitor',
  documents: 'file-text',
  downloads: 'download',
  cloud: 'cloud',
  drive: 'hard-drive',
};
// Where it lies. Of a long path the end says more than the beginning.
const above = p => {
  const at = p.replace(/[\\/][^\\/]*$/, '') || p;
  return at.length > 52 ? `…${at.slice(-51).replace(/^[^\\/]*/, '')}` : at;
};
const sayIt = r => [r.of ? `Copy of ${r.of}` : r.in ? `Part of ${r.in}` : '', r.kind].filter(Boolean).join(', ');
const row = (r, i, on, inside) =>
  `<div class="frow${i === on ? ' on' : ''}" data-i="${i}" role="option" aria-selected="${i === on}"${r.about ? ` data-tip="${esc(r.about)}"` : ''}>${ui[r.project ? 'folder-open' : 'folder']}<span class="grow cut"><b>${esc(r.name)}</b>${sayIt(r) ? `<i>${esc(sayIt(r))}</i>` : ''}${inside ? '' : `<small class="cut">${esc(above(r.path))}</small>`}</span>${r.project && r.when ? `<time>${ago(r.when)}</time>` : ''}${inside ? `<button class="btn" data-use="${i}">Work here</button>${ui['chevron-right']}` : `<button class="ib" data-in="${i}" aria-label="Look inside" data-tip="Look inside">${ui['chevron-right']}</button>`}</div>`;

let last = null; // what was there the last time, so it is there at once
/** @param {Element} at @param {{ now?: string, begin?: boolean, only?: boolean, choose: (path: string, began?: boolean) => any }} o */
export function pickFolder(at, { now = '', begin = false, only = false, choose }) {
  const box = show(
    at,
    `<label class="find">${ui.search}<input placeholder="Find a project, or paste a path or a GitHub link" aria-label="Find a project" autocomplete="off" spellcheck="false"></label><div class="fwhere"><nav class="fplaces scroll" aria-label="Places"></nav><div class="fmain"><div class="fcrumbs" hidden></div><div class="flist scroll" role="listbox"></div></div></div><div class="ffoot"></div>`,
    { cls: 'folders' },
  );
  if (!box) return;
  const input = box.querySelector('input'),
    [places, crumbs, out, foot] = ['.fplaces', '.fcrumbs', '.flist', '.ffoot'].map(s => box.querySelector(s));
  let here = null, // the folder that is being looked at
    found = last,
    starts = last?.starts ?? [],
    rows = [],
    on = 0,
    turn = 0,
    making = begin,
    usual = '', // where a new project goes when the user does not say
    called = '', // what the new project is called, as far as it was typed
    busy = false,
    failed = '';
  const typed = () => input.value.trim(),
    take = (p, began = false) => {
      shut();
      choose(p, began);
    },
    into = () => here?.into ?? here?.path ?? usual;
  const draw = () => {
    if (!box.isConnected) return;
    const q = typed(),
      inside = here ? here.rows.filter(r => !q || r.name.toLowerCase().includes(q.toLowerCase())) : [],
      others = here && !q ? [] : (found?.q === q ? found.rows : []).filter(r => !inside.some(x => x.path === r.path));
    rows = [...inside, ...others];
    on = Math.max(0, Math.min(on, rows.length - 1));
    const wait = !failed && (here ? here.wait : !found || found.q !== q || (found.looking && !rows.length));
    setHtml(
      places,
      `<button data-at="" aria-current="${!here}">${ui['folder-open']}<span class="cut">Projects</span></button>${starts
        .map(
          p =>
            `<button data-at="${esc(p.path)}" aria-current="${here?.path === p.path}">${ui[ICON[p.icon]] ?? ui.folder}<span class="cut">${esc(p.name)}</span></button>`,
        )
        .join('')}`,
    );
    crumbs.hidden = !here;
    if (here)
      setHtml(
        crumbs,
        (here.crumbs ?? [])
          .map(
            (c, i, l) =>
              `<button data-at="${esc(c.path)}"${i === l.length - 1 ? ' aria-current="true"' : ''}>${esc(c.name)}</button>`,
          )
          .join(ui['chevron-right']),
      );
    setHtml(
      out,
      failed
        ? `<p class="quiet pad">${esc(failed)}</p>`
        : wait && !rows.length
          ? loader(here ? 'Opening' : 'Looking for your projects')
          : `${found?.web && found.q === q && !only ? `<div class="fweb">${ui['git-branch'] ?? ui.download}<span class="grow"><b class="cut">${esc(found.web)}</b><small class="cut">${busy ? `Getting it into ${esc(found.into)}` : `Goes in ${esc(found.into)}`}</small></span><button class="btn main" data-do2="bring"${busy ? ' disabled' : ''}>${busy ? 'Getting it' : 'Get it'}</button></div>${others.length ? '<h4>Here already</h4>' : ''}` : ''}${inside.map((r, i) => row(r, i, on, true)).join('')}${here && others.length ? '<h4>Elsewhere</h4>' : ''}${others.map((r, i) => row(r, inside.length + i, on, false)).join('')}${here?.more && !q ? `<p class="quiet pad">${here.more} more. Type a name to find them.</p>` : ''}` ||
            `<p class="quiet pad">${here && !q ? 'No folders in here.' : `Nothing called “${esc(q)}”. Look through your folders on the left${only ? '' : ', or begin it'}.`}</p>${!q || only || /[\\/]/.test(q) ? '' : `<button class="btn fnew" data-do2="new" data-name="${esc(q)}">${ui['folder-plus']}<span class="cut">New project “${esc(q)}”</span></button>`}`,
    );
    const none = now ? `<button class="btn" data-do2="none">${only ? 'Let Huddl choose' : 'No folder'}</button>` : '',
      begins = only ? none : `<button class="btn" data-do2="new">${ui['folder-plus']}New project</button>`;
    box.classList.toggle('making', making);
    box.classList.toggle('only', only);
    setHtml(
      foot,
      making
        ? `<input class="field" maxlength="60" placeholder="Name of the new project" aria-label="Name of the new project" autocomplete="off" spellcheck="false"><button class="btn" data-do2="stop">Cancel</button><button class="btn main" data-do2="make">${busy ? 'Creating' : 'Create'}</button><small class="cut">${into() ? `Goes in ${esc(into())}. Open another folder above to have it there.` : ''}</small>`
        : here
          ? `${begins}<span class="grow"></span><button class="btn main" data-do2="here"${here.can ? '' : ' disabled'}><span class="cut">${here.can ? `${only ? 'Use' : 'Work in'} ${esc(here.name)}` : 'Pick a folder'}</span></button>`
          : `${begins}<span class="grow cut quiet">${now ? `Now: ${esc(now)}` : ''}</span>${only ? '' : none}`,
    );
    const field = making && foot.querySelector('input');
    if (field && field.value !== called) field.value = called;
    if (making) foot.querySelector('[data-do2="make"]').disabled = busy || !called.trim() || !into();
    foot.hidden = !foot.childElementCount;
  };
  const seen = () => out.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  const search = async () => {
    const q = typed(),
      mine = ++turn;
    try {
      const got = await api(`projects?q=${encodeURIComponent(q)}`);
      if (mine !== turn || !box.isConnected) return;
      found = { ...got, q, starts };
      if (!q) last = found;
      draw();
      if (got.looking) setTimeout(() => mine === turn && box.isConnected && search(), 500);
    } catch (e) {
      if (mine !== turn) return;
      failed = e.message;
      draw();
    }
  };
  const go = async p => {
    const mine = ++turn;
    failed = '';
    input.value = '';
    on = 0;
    if (p === '') {
      here = null;
      found = last;
      draw();
      return search();
    }
    here = { path: p, name: p.split(/[\\/]/).filter(Boolean).pop() ?? p, crumbs: here?.crumbs, rows: [], wait: true };
    const slow = setTimeout(draw, 120);
    try {
      const got = await api(`folders?p=${encodeURIComponent(p)}`);
      if (mine !== turn) return;
      here = got;
      starts = got.places;
    } catch (e) {
      if (mine !== turn) return;
      failed = e.message;
    } finally {
      clearTimeout(slow);
    }
    draw();
    out.scrollTop = 0;
    (making ? foot.querySelector('input') : input).focus();
  };
  // A new project: its name, and where it goes. That is where the others are, until another folder is opened above.
  const start = async (name = called) => {
    making = true;
    called = name;
    input.value = '';
    draw();
    foot.querySelector('input').focus();
    if (here) return;
    const mine = ++turn;
    try {
      const got = await api('folders?new=1');
      if (mine !== turn || !box.isConnected) return;
      here = got;
      usual = got.into;
      starts = got.places;
    } catch (e) {
      if (mine !== turn) return;
      failed = e.message;
    }
    draw();
    foot.querySelector('input')?.focus();
  };
  const make = async () => {
    const name = called.trim();
    if (!name || busy || !into()) return;
    busy = true;
    draw();
    try {
      const { path } = await api('folders', { ...(!here || here.into ? {} : { in: here.path }), name, project: true });
      last = null;
      take(path, true);
    } catch (e) {
      note(e.message);
      busy = false;
      draw();
    }
  };
  const bring = async () => {
    if (busy) return;
    const web = typed();
    busy = true;
    draw();
    try {
      const { path } = await api('folders', { web });
      last = null;
      if (box.isConnected) take(path);
      else note(`It is in ${path}`);
    } catch (e) {
      note(e.message);
      busy = false;
      draw();
    }
  };
  foot.oninput = e => {
    called = e.target.value;
    foot.querySelector('[data-do2="make"]').disabled = !called.trim() || !into();
  };
  input.oninput = () => {
    on = 0;
    failed = '';
    if (typed() || !here) search();
    if (here || !typed()) draw();
  };
  box.onkeydown = e => {
    if (e.target !== input) {
      if (e.key === 'Enter' && e.target.matches('.ffoot input')) make();
      return;
    }
    const step = { ArrowDown: 1, ArrowUp: rows.length - 1 }[e.key],
      end = input.selectionStart === input.value.length;
    if (step !== undefined) {
      e.preventDefault();
      on = (on + step) % Math.max(1, rows.length);
      draw();
      seen();
    } else if (((e.key === 'ArrowRight' && end) || e.key === 'Tab') && rows[on] && !e.shiftKey) {
      e.preventDefault();
      go(rows[on].path);
    } else if (['Backspace', 'ArrowLeft'].includes(e.key) && !input.value && here) {
      e.preventDefault();
      go(here.up);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (here?.can && cmdKey(e) && !making) take(here.path);
      else if (rows[on] && (making || (here?.rows.includes(rows[on]) && !cmdKey(e)))) go(rows[on].path);
      else if (rows[on]) take(rows[on].path);
      else out.querySelector('.fnew, .fweb .btn')?.click();
    }
  };
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-at],[data-use],[data-in],[data-do2]'),
      r = e.target.closest('.frow');
    if (b?.dataset.at !== undefined) go(b.dataset.at);
    else if (b?.dataset.use) take(rows[b.dataset.use].path);
    else if (b?.dataset.in) go(rows[b.dataset.in].path);
    else if (b)
      ({
        here: () => take(here.path),
        none: () => take(''),
        make,
        bring,
        new: () => start(b.dataset.name),
        stop: () => {
          making = false;
          if (here?.into) go('');
          else draw();
          input.focus();
        },
      })[b.dataset.do2]();
    else if (r)
      making || here?.rows.includes(rows[r.dataset.i]) ? go(rows[r.dataset.i].path) : take(rows[r.dataset.i].path);
  });
  draw();
  placePop(false);
  const a = at.getBoundingClientRect(),
    x = a.left + a.width / 2 - box.offsetWidth / 2;
  // On Windows the buttons of the window lie at the top, and nothing goes there.
  const strip = Number.parseFloat(getComputedStyle(document.body).paddingTop) || 0;
  if (box.offsetTop < strip + 8) box.style.top = `${strip + 8}px`;
  if (a.width) box.style.left = `${Math.max(8, Math.min(x, innerWidth - box.offsetWidth - 8))}px`;
  input.focus();
  if (begin) start();
  else if (only)
    api('folders?new=1').then(
      d => go(d.into === d.path ? d.path : '~'),
      () => go('~'),
    );
  else search();
  // Where looking around can start does not change often: it comes a moment later the first time.
  if (!starts.length)
    api('folders')
      .then(d => {
        starts = starts.length ? starts : d.places;
        if (last) last.starts = starts;
        draw();
      })
      .catch(() => {});
}

/* ---------- a new thread: the projects at hand ---------- */
let pick = () => {},
  named = '',
  asked = 0;
export const atHand = f => {
  pick = f;
  near($('text').value);
};
// Where it lies, without its own name, which stands in front.
const shorter = p => p.replace(/^\/(?:Users|home)\/[^/]+/, '~').replace(/[\\/][^\\/]+[\\/]?$/, '');
const empty = () =>
  S.cur &&
  !S.cur.folder &&
  !S.cur.messages.length &&
  !S.cur.room &&
  !S.cur.dm &&
  !S.guest &&
  $('list').querySelector('.near');
/** Shows a few projects under the greeting, or the ones that are named in what is being typed. */
export async function near(text = '') {
  const at = empty();
  if (!at) return;
  const mine = ++asked,
    said = plain(text).trim().slice(0, 1500);
  if (said === named && at.childElementCount) return;
  named = said;
  let hit = [];
  if (said.length > 3) hit = (await api(`projects?named=${encodeURIComponent(said)}`).catch(() => null))?.rows ?? [];
  if (!hit.length && !last) last = { ...(await api('projects?q=').catch(() => ({ rows: [] }))), q: '', starts: [] };
  if (mine !== asked || !at.isConnected) return;
  const l = hit.length ? hit : (last?.rows ?? []).slice(0, 4);
  setHtml(
    at,
    l
      .map(
        r =>
          `<button class="bRow${hit.length ? ' meant' : ''}" data-near="${esc(r.path)}" data-tip="${esc([r.path, r.about].filter(Boolean).join('\n'))}">${ui.folder}<b class="cut">${hit.length ? `Work in ${esc(r.name)}` : esc(r.name)}</b><small class="cut">${esc(shorter(r.path))}</small></button>`,
      )
      .join(''),
  );
  if (last?.looking) {
    last = null;
    setTimeout(() => empty() && near(named), 900);
    named = '';
  }
}
let soon = 0;
export const tellNear = text => {
  if (!empty()) return;
  clearTimeout(soon);
  soon = setTimeout(near, 250, text);
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-near]');
  if (b) pick(b.dataset.near);
});
new MutationObserver(() => {
  const at = $('list').querySelector('.near');
  if (at && !at.childElementCount) {
    named = '\0';
    near($('text')?.value ?? '');
  }
}).observe($('list'), { childList: true });
