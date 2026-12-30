// The Code and Preview tabs: what changed in the thread's folder, who is building what, its branches and commits, and the app itself while it runs.
import {
  loader,
  S,
  $,
  esc,
  ui,
  ib,
  group,
  face,
  person,
  api,
  note,
  ago,
  menu,
  show,
  shut,
  setHtml,
  store,
  groupOf,
  node,
} from './core.js';
import { pick } from './panel.js';
import { insert } from './app.js';
const $r = () => $('review'),
  of = () => groupOf(S.cur)?.id ?? S.cur?.id,
  KIND = { A: 'New', M: 'Changed', D: 'Deleted', R: 'Renamed', T: 'Changed' };
let tabOn = '',
  code = null,
  codeOf = '',
  turn = 0,
  due = 0,
  failed = '',
  off = new Set(),
  words = '',
  sending = false,
  pull = null,
  pullOf = '';
export const hasCode = () => !!S.cur?.folder && !S.cur.dm;
const count = (a, d) =>
    a === null || a === undefined
      ? '<span class="cnt">Not text</span>'
      : `<span class="cnt">${a ? `<ins>+${a}</ins>` : ''}${d ? `<del>−${d}</del>` : ''}</span>`,
  sum = l =>
    count(
      l.reduce((n, f) => n + (f.add ?? 0), 0),
      l.reduce((n, f) => n + (f.del ?? 0), 0),
    );
const split = p => {
  const i = p.lastIndexOf('/');
  return [p.slice(i + 1), i < 0 ? '' : p.slice(0, i)];
};

/* ---------- the Code tab ---------- */
const had = new Map(); // the last look at each folder: there at once, brought up to date right after
export async function warmCode() {
  if (!hasCode() || S.side || S.pane || had.has(of())) return;
  const at = of(),
    got = await api(`threads/${S.cur.id}/code`).catch(() => null);
  if (got && !had.has(at)) had.set(at, got);
  if (got && !code && tabOn === 'code' && of() === at) {
    code = got;
    codeOf = at;
    draw();
  }
}
async function load() {
  const id = S.cur?.id,
    at = S.cur && of(),
    mine = ++turn;
  if (!hasCode()) return;
  try {
    const got = await api(`threads/${id}/code`);
    had.set(at, got);
    if (mine !== turn || S.cur?.id !== id) return;
    code = got;
    codeOf = of();
    failed = '';
    for (const p of off) if (!got.files?.some(f => f.path === p)) off.delete(p);
    seekPull(id);
  } catch (e) {
    if (mine === turn) failed = e.message;
  }
  draw();
}
// Whether this branch could be asked for, or already is. GitHub is asked once for each new commit, not every time something changes.
// Whether the open request is fine, in one word for its colour and one sentence for its tip.
const prIs = o => {
  const c = o.checks ?? { all: 0, going: 0, bad: [] };
  return c.bad.length
    ? ['bad', `${c.bad.length} of ${c.all} ${c.all === 1 ? 'check' : 'checks'} failed`]
    : o.clash
      ? ['bad', 'It no longer fits with the main branch']
      : o.review === 'changes'
        ? ['bad', 'Someone asked for changes']
        : c.going
          ? ['going', `${c.going} of ${c.all} ${c.all === 1 ? 'check is' : 'checks are'} still running`]
          : c.all
            ? ['ok', `${c.all === 1 ? 'The check' : `All ${c.all} checks`} passed`]
            : ['', o.title];
};
let again = 0,
  pullFor = '';
const watchPull = () => {
  clearTimeout(again);
  if (pull?.open)
    again = setTimeout(
      () => {
        if (document.hidden || (!$r() && !$('paneBar').querySelector('.pr'))) return watchPull();
        pullOf = '';
        if (S.cur && code) seekPull(S.cur.id);
      },
      pull.open.checks?.going ? 20_000 : 120_000,
    );
};
async function seekPull(id) {
  const at = `${of()} ${code.branch} ${code.commits?.[0]?.hash}`;
  if (!code.repo || at === pullOf) return;
  const whose = `${of()} ${code.branch}`;
  pullOf = at;
  if (whose !== pullFor) pull = null;
  pullFor = whose;
  const got = await api(`threads/${id}/pull`).catch(() => null);
  if (pullOf !== at) return;
  pull = got;
  draw();
  watchPull();
}
// After something was changed or run, look again, but not for every single step.
export function codeChanged() {
  if (!hasCode() || !['code', 'preview'].includes(tabOn)) return;
  clearTimeout(due);
  due = setTimeout(() => {
    if (tabOn === 'code') load();
    else {
      seek();
      // An app reloads itself. A page out of the folder does not.
      if (shown?.key.includes('/')) shown.again?.();
    }
  }, 700);
}
export function drawCode(now) {
  const was = tabOn;
  tabOn = now;
  if (codeOf !== of()) {
    code = had.get(of()) ?? null;
    if (code) codeOf = of();
    off.clear();
    words = '';
  }
  if (now === 'code') {
    draw();
    if (was !== 'code' || !code) load();
  }
  if (now === 'preview') {
    if (was !== now || !shown) seek();
    frameIt();
  } else if (was === 'preview' || shown) leave();
}
const fileRow = f => {
  const [name, dir] = split(f.path),
    out = off.has(f.path);
  return `<div class="chg${out ? ' out' : ''}"><button class="incl" role="checkbox" aria-checked="${!out}" aria-label="Include ${esc(f.path)}" data-do="codePick" data-f="${esc(f.path)}">${out ? '' : ui.check}</button><button class="grow" data-do="review" data-f="${esc(f.path)}" data-tip="${esc(f.from ? `${f.from} is now ${f.path}` : f.path)}"><b class="cut${f.kind === 'D' ? ' gone' : ''}">${esc(name)}</b><small class="cut">${esc(dir)}</small>${f.kind === 'M' ? '' : `<em>${KIND[f.kind] ?? ''}</em>`}${count(f.add, f.del)}</button></div>`;
};
const going = () => S.cur?.jobs?.some(j => ['open', 'doing', 'check', 'paused'].includes(j.state));
// The code view reads the same state, and hears of it when it changes.
export const codeState = () => ({ code: codeOf === (S.cur && of()) ? code : (had.get(S.cur && of()) ?? null), pull }),
  loadCode = () => load();
function draw() {
  document.dispatchEvent(new Event('code'));
  if (tabOn !== 'code' || !S.cur) return;
  const c = code,
    box = $('code');
  if (!c) {
    setHtml($('paneBar'), '');
    return setHtml(
      box,
      failed
        ? `<div class="empty">${ui['git-branch']}<b>Could not read this folder</b><p>${esc(failed)}</p></div>`
        : loader(),
    );
  }
  if (!c.repo) {
    setHtml($('paneBar'), `<span class="label cut">${esc(c.folder)}</span>`);
    return setHtml(
      box,
      `<div class="empty">${ui['git-branch']}<b>No history here yet</b><p>This folder does not use Git, so there are no changes to compare. Ask one of them to set it up.</p></div>`,
    );
  }
  setHtml(
    $('paneBar'),
    `<button class="pick" data-do="codeBranch" data-tip="Branches">${ui['git-branch']}<span class="cut">${esc(c.branch || 'No branch')}</span>${ui['chevron-down']}</button><span class="grow"></span>${c.own?.ahead ? `<button class="btn sm${going() ? '' : ' main'}" data-do="codeLand" data-tip="${going() ? 'Still being built. ' : ''}Merge ${c.own.ahead} ${c.own.ahead === 1 ? 'commit' : 'commits'} into ${esc(c.own.from)}">${ui['git-merge']}Bring into ${esc(c.own.from)}</button>` : ''}${c.ahead && !c.own ? `<button class="btn sm" data-do="codePush" data-tip="Send ${c.ahead} ${c.ahead === 1 ? 'commit' : 'commits'} to where this project is shared">${ui['arrow-up-from-line']}Push ${c.ahead}</button>` : ''}${pull?.open ? `<button class="btn sm pr ${prIs(pull.open)[0]}" data-do="codePr" aria-haspopup="menu" data-tip="${esc(prIs(pull.open)[1])}">${ui['git-pull-request']}#${pull.open.number}<i></i></button>` : pull?.subjects.length ? `<button class="btn sm" data-do="codePull" data-tip="Ask to bring this branch into ${esc(pull.base)}">${ui['git-pull-request']}Pull request</button>` : ''}${c.files.length ? ib('maximize', 'Review everything', 'data-do="review"') : ''}`,
  );
  const many = new Set(c.commits.map(x => x.by)).size > 1,
    typing = document.activeElement?.id === 'codeSay',
    top = box.scrollTop,
    n = c.files.length - off.size,
    by = j => {
      const who = person(j.by),
        eye = person(j.checker);
      return `<button class="job copy" data-do="review" data-copy="${j.id}">${who ? face(who, 'small') : ''}<span class="grow"><b class="cut">${esc(j.title)}</b><small class="cut">${j.state === 'paused' ? 'Paused' : j.state === 'check' && eye ? `${esc(eye.name)} is checking it` : `${esc(who?.name ?? 'Someone')} is building it`} in a copy</small></span>${j.files.length ? sum(j.files) : '<span class="cnt">Nothing yet</span>'}</button>`;
    };
  setHtml(
    box,
    group('Being built', c.copies.map(by).join(''), { n: c.copies.length }) +
      (c.files.length
        ? `<section class="group"><header>Changes<span class="n">${c.files.length + c.more}</span><span class="grow"></span>${sum(c.files)}</header><div class="list">${c.files.map(fileRow).join('')}${c.more ? `<p class="hint pad">And ${c.more} more</p>` : ''}</div><form class="commit" id="codeForm"><input class="field" id="codeSay" placeholder="What changed?" aria-label="What changed" maxlength="200" autocomplete="off"><button class="btn main" ${n && !sending ? '' : 'disabled'}>${sending ? 'Saving' : off.size ? `Commit ${n}` : 'Commit'}</button></form></section>`
        : `<div class="empty small">${ui['circle-check']}<b>Nothing waiting</b><p>Everything here is committed.</p></div>`) +
      group(
        'Commits',
        c.commits
          .map(
            x =>
              `<button class="cmt" data-do="review" data-hash="${x.hash}"><span class="grow"><b class="cut">${esc(x.subject)}</b><small class="cut">${many ? `${esc(x.by)}, ` : ''}${ago(x.at) === 'now' ? 'just now' : `${ago(x.at)} ago`}</small></span><code>${x.hash}</code></button>`,
          )
          .join(''),
      ),
  );
  const say = $('codeSay');
  if (say) {
    say.value = words;
    say.oninput = () => {
      words = say.value;
    };
    if (typing) say.focus();
    $('codeForm').onsubmit = e => {
      e.preventDefault();
      save();
    };
  }
  box.scrollTop = top;
}
async function save() {
  if (!words.trim()) return $('codeSay').focus();
  sending = true;
  draw();
  try {
    const { hash } = await api(`threads/${S.cur.id}/code`, {
      do: 'commit',
      message: words,
      files: code.files.filter(f => !off.has(f.path)).map(f => f.path),
    });
    words = '';
    off.clear();
    note(`Committed as ${hash}`);
  } catch (e) {
    note(e.message);
  }
  sending = false;
  await load();
}
async function to(name, fresh) {
  try {
    await api(`threads/${S.cur.id}/code`, { do: 'branch', name, fresh });
    note(`On ${name}`);
  } catch (e) {
    note(e.message);
  }
  load();
}
// What goes out is on screen before it goes: where to, how much, and the words.
function askPull() {
  const p = pull,
    id = S.cur.id,
    n = p.subjects.length,
    title =
      n === 1
        ? p.subjects[0]
        : p.branch
            .replace(/^[\w-]+\//, '')
            .replace(/[-_]+/g, ' ')
            .replace(/^./, c => c.toUpperCase()),
    d = node('<dialog id="pullAsk" class="plate" aria-label="Create a pull request"></dialog>');
  document.body.append(d);
  d.onclose = () => d.remove();
  d.onclick = e => {
    if (e.target === d) d.close();
  };
  d.innerHTML = `<h2>Create a pull request</h2><p class="say">Sends ${n} ${n === 1 ? 'commit' : 'commits'} from <b>${esc(p.branch)}</b> to ${esc(p.repo)} on GitHub, and asks to bring ${n === 1 ? 'it' : 'them'} into <b>${esc(p.base)}</b>.</p><form><label for="ptitle">Title</label><input class="field" id="ptitle" maxlength="240" autocomplete="off" required value="${esc(title)}"><label for="ptext">What it does</label><textarea class="field" id="ptext" rows="7">${esc(
    n > 1
      ? p.subjects
          .slice()
          .reverse()
          .map(s => `- ${s}`)
          .join('\n')
      : '',
  )}</textarea>${code.files.length ? `<p class="fine">${code.files.length} changed ${code.files.length === 1 ? 'file is' : 'files are'} not committed yet and will not be in it.</p>` : ''}<p class="wrong" role="alert"></p><div class="ends"><label class="tickline"><input type="checkbox" name="draft"><span>Not finished yet (draft)</span></label><span class="grow"></span><button type="button" class="btn" data-x="close">Cancel</button><button class="btn main">Create</button></div></form>`;
  const f = d.querySelector('form'),
    go = f.querySelector('.btn.main');
  d.querySelector('[data-x]').onclick = () => d.close();
  d.showModal();
  f.onsubmit = async e => {
    e.preventDefault();
    if (go.disabled) return;
    go.disabled = true;
    go.textContent = 'Creating';
    d.querySelector('.wrong').textContent = '';
    try {
      const made = await api(`threads/${id}/code`, {
        do: 'pull',
        title: f.elements.ptitle.value,
        text: f.elements.ptext.value,
        draft: f.elements.draft.checked,
      });
      pull = { ...p, open: made };
      d.close();
      note('Pull request created');
      if (S.cur?.id === id) load();
    } catch (x) {
      d.querySelector('.wrong').textContent = x.message;
      go.disabled = false;
      go.textContent = 'Create';
    }
  };
}
function branches(b) {
  menu(b, [
    {
      label: 'New branch',
      icon: ui.plus,
      run: () => {
        const p = show(
            b,
            `<label class="find">${ui['git-branch']}<input placeholder="Name of the new branch" aria-label="Name of the new branch" autocomplete="off" spellcheck="false"></label>`,
            { cls: 'folders' },
          ),
          i = p?.querySelector('input');
        if (!i) return;
        i.focus();
        i.onkeydown = e => {
          if (e.key === 'Enter' && i.value.trim()) {
            const n = i.value.trim().replace(/\s+/g, '-');
            shut();
            to(n, true);
          }
        };
      },
    },
    '-',
    ...code.branches.slice(0, 24).map(x => ({
      label: x.name,
      sub: x.away ? 'Open in another copy' : '',
      key: ago(x.at),
      icon: ui['git-branch'],
      on: x.name === code.branch,
      run: () =>
        x.name === code.branch ? null : x.away ? note('Someone has that branch open in another copy.') : to(x.name),
    })),
  ]);
}

/* ---------- reading the changes ---------- */
export function filesIn(patch) {
  const out = [];
  let f = null,
    a = 0,
    b = 0;
  const tidy = p => p.replace(/^"|"$/g, '').replace(/^[ab]\//, '');
  for (const l of patch.split('\n')) {
    if (l.startsWith('diff --git ')) {
      const m = l.match(/ "?b\/(.+?)"?$/);
      f = { path: m ? m[1] : '', rows: [], add: 0, del: 0, kind: 'M', head: true };
      out.push(f);
      continue;
    }
    if (!f) continue;
    const at = l.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)/);
    if (at) {
      f.head = false;
      a = +at[1];
      b = +at[2];
      f.rows.push(['@', '', '', at[3].trim()]);
      continue;
    }
    if (f.head) {
      if (l.startsWith('new file')) f.kind = 'A';
      else if (l.startsWith('deleted file')) f.kind = 'D';
      else if (l.startsWith('rename from ')) {
        f.kind = 'R';
        f.from = l.slice(12);
      } else if (l.startsWith('Binary files')) f.flat = true;
      else if (l.startsWith('+++ ') && !l.includes('/dev/null')) f.path = tidy(l.slice(4).replace(/\t$/, ''));
      else if (l.startsWith('--- ') && f.kind === 'D') f.path = tidy(l.slice(4));
      continue;
    }
    if (l[0] === '+') {
      f.add++;
      f.rows.push(['+', '', b++, l.slice(1)]);
    } else if (l[0] === '-') {
      f.del++;
      f.rows.push(['-', a++, '', l.slice(1)]);
    } else if (l[0] === ' ') f.rows.push([' ', a++, b++, l.slice(1)]);
  }
  return out;
}
const BIG = 900,
  table = f =>
    f.flat
      ? '<p class="hint pad">Not text, so there is nothing to read here.</p>'
      : !f.rows.length
        ? `<p class="hint pad">${f.from ? `It was called ${esc(f.from)}. Nothing else changed.` : 'It is empty.'}</p>`
        : `<table>${f.rows.map(([k, a, b, t], i) => (k === '@' ? (i || t ? `<tr class="at"><td></td><td></td><td>${esc(t) || '⋯'}</td></tr>` : '') : `<tr${k === ' ' ? '' : ` class="${k === '+' ? 'ins' : 'del'}"`}><td>${a}</td><td>${b}</td><td>${esc(t) || ' '}</td></tr>`)).join('')}</table>`;
let open = [],
  title = '';
async function review(b) {
  const { f, copy, hash } = b.dataset,
    id = S.cur.id,
    box = $r(),
    job = copy && code?.copies.find(j => j.id === copy),
    done = hash && code?.commits.find(c => c.hash === hash);
  shut();
  title = done ? done.subject : job ? job.title : 'Changes';
  box.innerHTML = `<header class="top">${ui[done ? 'git-commit-horizontal' : 'file-diff']}<b class="cut">${esc(title)}</b><small class="cut quiet">${done ? `${esc(done.by)}, ${ago(done.at) === 'now' ? 'just now' : `${ago(done.at)} ago`}` : esc(job ? job.branch : (code?.branch ?? ''))}</small><span class="grow"></span><button class="btn sm" data-do="reviewAsk">${ui['messages-square']}Ask about this</button>${ib('x', 'Close', 'data-do="reviewShut"')}</header><div class="reads"><nav class="scroll"></nav><div class="diffs scroll" tabindex="-1">${loader()}</div></div>`;
  box.showModal();
  box.querySelector('.diffs').focus();
  let text;
  try {
    const r = await fetch(
      `/api/threads/${id}/patch?${new URLSearchParams({ ...(copy ? { copy } : {}), ...(hash ? { hash } : {}) })}`,
    );
    text = await r.text();
    if (!r.ok) throw new Error(text);
  } catch (e) {
    box.querySelector('.diffs').innerHTML =
      `<div class="empty">${ui['file-diff']}<b>Could not read that</b><p>${esc(e.message)}</p></div>`;
    return;
  }
  open = filesIn(text);
  if (!open.length) {
    box.querySelector('.diffs').innerHTML = `<div class="empty">${ui['circle-check']}<b>Nothing changed here</b></div>`;
    return;
  }
  box.querySelector('nav').innerHTML = open
    .map((x, i) => {
      const [name, dir] = split(x.path);
      return `<button data-do="reviewGo" data-i="${i}" data-tip="${esc(x.path)}"><span class="grow"><b class="cut${x.kind === 'D' ? ' gone' : ''}">${esc(name)}</b><small class="cut">${esc(dir)}</small></span>${count(x.flat ? null : x.add, x.del)}</button>`;
    })
    .join('');
  box.querySelector('.diffs').innerHTML =
    open
      .map(
        (x, i) =>
          `<section class="fdiff" data-i="${i}"><header><b class="cut">${esc(x.path)}</b>${x.kind === 'M' ? '' : `<em>${KIND[x.kind] ?? ''}</em>`}<span class="grow"></span>${count(x.flat ? null : x.add, x.del)}</header><div class="lines">${x.rows.length > BIG ? `<button class="morebtn" data-do="reviewMore" data-i="${i}">Show ${x.rows.length.toLocaleString()} lines</button>` : table(x)}</div></section>`,
      )
      .join('') +
    (text.length >= 400_000
      ? '<p class="hint pad">There is more than fits here. Open the files one by one in your editor for the rest.</p>'
      : '');
  if (f) goTo(open.findIndex(x => x.path === f));
}
const goTo = i => {
  const s = $r().querySelector(`.fdiff[data-i="${i}"]`);
  if (!s) return;
  const more = s.querySelector('.morebtn');
  if (more) s.querySelector('.lines').innerHTML = table(open[i]);
  s.scrollIntoView({ block: 'start' });
  for (const b of $r().querySelectorAll('nav button')) b.classList.toggle('on', b.dataset.i === String(i));
};
function ask() {
  const words = getSelection().toString().trim(),
    at = getSelection().anchorNode?.parentElement?.closest?.('.fdiff'),
    f = open[+(at ?? $r().querySelector('nav .on'))?.dataset.i];
  $r().close();
  pick('code', {
    kind: 'quote',
    text: (words && at
      ? `In ${f.path}:\n${words}`
      : f && open.length > 1
        ? `The changes in ${f.path} (${title})`
        : open.length === 1
          ? `The changes in ${open[0].path} (${title})`
          : `The changes in ${open.length} files (${title})`
    ).slice(0, 1200),
    by: 'user',
  });
  $('text').focus();
}

/* ---------- the app while it is being built ---------- */
// What there is to look at, and which of it is shown. How a page is shown is public/preview.js, a phone or simulator public/device.js. One of those is shown when it was chosen, when the app of this thread runs on it and no page does, or when there is no page and the project is one for a phone.
let kit = null, // public/preview.js, read when the first page is shown
  unit = null, // public/device.js, read once there is a device to show
  reading = null;
const phones = async () => {
  if (unit) return unit.devices();
  const there = await api(`devices?thread=${encodeURIComponent(S.cur?.id ?? '')}`);
  if (!there.devices.length) return there;
  unit = await import('./device.js');
  return unit.devices();
};
const kitIn = () => {
  if (reading) return;
  reading = import('./preview.js').then(
    m => {
      kit = m;
      frameIt();
    },
    () => {
      reading = null;
      note('The preview could not be opened. Load Huddl again.');
    },
  );
};
let seen = null,
  shown = null, // { key, stop, update?, again? }
  seeking = 0;
const spot = () => `preview:${of()}`;
const leave = () => {
    clearTimeout(seeking);
    seeking = 0;
    shown?.stop();
    shown = null;
  },
  tidyUrl = u => u.replace(/^http:\/\//, '').replace(/\/$/, '');
const keyOf = p => (p.path ? `${p.job ?? ''}/${p.path}` : p.port ? String(p.port) : `device:${p.id}`),
  nameIt = p => (p.port ? p.title || tidyUrl(p.url) : (p.path ?? p.name)),
  iconOf = p => (p.port ? 'globe' : p.path ? 'file-text' : p.type === 'tablet' ? 'tablet' : 'smartphone'),
  all = () => (seen ? [...seen.running, ...seen.copies, ...seen.pages] : []),
  phoneNow = want => {
    const p = seen?.phones;
    if (!unit || !p?.devices.length) return null;
    const by = id => p.devices.find(d => d.id === id),
      chosen = String(want ?? '').startsWith('device:') && by(want.slice(7));
    if (chosen) return chosen;
    if (want && all().length) return null;
    return by((!seen.running.length && p.live) || (!all().length && p.app && p.pick) || '') ?? null;
  };
async function seek() {
  clearTimeout(seeking);
  const id = S.cur?.id;
  if (!hasCode() || tabOn !== 'preview') return;
  try {
    const [got, there] = await Promise.all([api(`threads/${id}/previews`), phones().catch(() => null)]);
    if (S.cur?.id !== id || tabOn !== 'preview') return;
    seen = { ...got, phones: there, of: of() };
  } catch {
    seen ??= { running: [], pages: [], copies: [], of: of() };
  }
  frameIt();
  if (!document.hidden) seeking = setTimeout(seek, shown ? 15_000 : 4000);
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && tabOn === 'preview') seek();
});
function frameIt() {
  if (tabOn !== 'preview' || !S.cur) return;
  const box = $('preview'),
    bar = $('paneBar');
  if (seen && seen.of !== of()) {
    leave();
    seen = null;
  }
  const l = all(),
    want = store[spot()],
    now =
      phoneNow(shown?.key ?? want) ?? l.find(p => keyOf(p) === shown?.key) ?? l.find(p => keyOf(p) === want) ?? l[0];
  if (!now) {
    if (shown) leave();
    setHtml(bar, '<span class="label">Preview</span>');
    return setHtml(
      box,
      seen
        ? `<div class="empty">${ui['app-window']}<b>Nothing to show yet</b><p>When they start the app or make a page in this folder, it opens here by itself.</p>${seen.phones?.devices.length ? '<button class="btn" data-do="previewPick">Show a simulator</button>' : ''}</div>`
        : loader('Looking for the app'),
    );
  }
  const what = { ...now, key: keyOf(now), name: nameIt(now) };
  setHtml(
    bar,
    `<button class="pick" data-do="previewPick" data-tip="What to show">${ui[iconOf(now)]}<span class="cut">${esc(what.name)}</span>${ui['chevron-down']}</button><span class="grow"></span><span class="pv-own"></span>`,
  );
  const own = bar.querySelector('.pv-own');
  const page = !!(now.port || now.path);
  if (shown?.key === what.key && (page || shown.bar === own)) {
    shown.bar = own;
    return shown.update?.(what);
  }
  if (page && !kit) {
    setHtml(box, loader('Looking for the app'));
    return kitIn();
  }
  shown?.stop();
  box._html = null;
  if (!page) box.replaceChildren();
  shown = page ? kit.mountPage(box, own, what) : { ...unit.mountDevice(box, own, now.id), bar: own };
  shown.key = what.key;
}
const choose = p => {
  store[spot()] = keyOf(p);
  shown?.stop();
  shown = null;
  frameIt();
};
document.addEventListener('preview-port', async ({ detail }) => {
  const at = () => seen?.of === of() && seen.running.find(p => p.port === detail.port);
  if (!at()) await seek();
  const p = at();
  p ? choose(p) : note(`Nothing of this project answers on port ${detail.port}.`);
});
export const CDO = {
  codePick: b => {
    const f = b.dataset.f;
    off.has(f) ? off.delete(f) : off.add(f);
    draw();
  },
  codeBranch: branches,
  codePull: askPull,
  codePr: b => {
    const o = pull?.open;
    if (!o) return;
    const c = o.checks,
      web = u => window.open(u, '_blank', 'noopener'),
      what = c.bad.length
        ? `${c.bad.length === 1 ? 'The check' : 'The checks'} ${c.bad
            .slice(0, 5)
            .map(x => `"${x.name}"`)
            .join(', ')} failed`
        : o.clash
          ? 'It no longer fits with the main branch'
          : o.review === 'changes'
            ? 'Someone asked for changes'
            : '';
    menu(
      b,
      [
        { head: prIs(o)[1] },
        { label: 'Open on GitHub', sub: o.title, icon: ui['external-link'], run: () => web(o.url) },
        ...(what
          ? [
              {
                label: 'Have them fix it',
                sub: 'Puts it in your message, so you can change it first',
                icon: ui['arrow-up'],
                run: () =>
                  insert(`${what} on pull request #${o.number}. Find out why, fix it and push it to the same branch.`),
              },
            ]
          : []),
        ...(c.bad.length
          ? [
              '-',
              ...c.bad
                .slice(0, 6)
                .map(x => ({ label: x.name, sub: 'Failed', icon: ui.x, run: () => web(x.url || o.url) })),
            ]
          : []),
      ],
      { end: true },
    );
  },
  codeLand: async b => {
    b.disabled = true;
    try {
      const r = await api(`threads/${S.cur.id}/code`, { do: 'land' });
      note(`It is in ${r.into} now`);
    } catch (e) {
      note(e.message);
    }
    load();
  },
  codePush: async b => {
    b.disabled = true;
    try {
      await api(`threads/${S.cur.id}/code`, { do: 'push' });
      note('Pushed');
    } catch (e) {
      note(e.message);
    }
    load();
  },
  review,
  reviewShut: () => $r().close(),
  reviewGo: b => goTo(+b.dataset.i),
  reviewMore: b => {
    b.parentElement.innerHTML = table(open[+b.dataset.i]);
  },
  reviewAsk: ask,
  previewPick: b => {
    const row = p => ({
        label: nameIt(p),
        sub: p.port
          ? tidyUrl(p.url)
          : p.job
            ? `In ${code?.copies?.find(c => c.id === p.job)?.title ?? 'a copy being built'}`
            : (p.app ?? ''),
        icon: ui[iconOf(p)],
        on: keyOf(p) === shown?.key,
        run: () => choose(p),
      }),
      part = (head, l) => (l?.length ? [{ head }, ...l.map(row)] : []);
    menu(b, [
      ...part('Running now', seen.running),
      ...part('Being built', seen.copies),
      ...part('Pages in this folder', seen.pages),
      ...(unit?.deviceLines(
        seen.phones?.devices ?? [],
        shown?.key?.startsWith('device:') ? shown.key.slice(7) : '',
        choose,
        b,
      ) ?? []),
    ]);
  },
};
