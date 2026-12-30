// What a message hands over, and what stands behind it. First the things themselves: pictures, pages, documents and links, each hand-over as one card.
// Then the facts: what changed, what was checked, what was committed, what is still open. All of it is known here already; nothing is claimed that did not happen.
import { S, look, esc, node, ui, setHtml, soulOf } from './core.js';
import { body } from './acts.js';
import { time } from './steps.js';
const src = f => `/api/threads/${f.at ?? S.cur.id}/files/${f.id}`,
  size = b => (b < 1000 ? `${b} B` : b < 1e6 ? `${Math.round(b / 1000)} KB` : `${(b / 1e6).toFixed(1)} MB`),
  sum = l => l.reduce((a, b) => a + b, 0),
  PAGE = /\.html?$/i;

/* ---------- pictures: even rows, their size known before they load ---------- */
const GAP = 8,
  shape = (f, most = 5) => Math.min(most, Math.max(0.42, f.w && f.h ? f.w / f.h : 1.6)),
  tall = r => r < 0.8;
// Cut a run of pictures into rows as equal as they get, in the order they were given.
export function rowsOf(r) {
  const n = Math.min(r.length, r.length <= 3 ? (sum(r) > 5.4 ? 2 : 1) : Math.ceil(sum(r) / 3.9));
  if (n < 2) return [r.length];
  const upTo = [0];
  for (const x of r) upTo.push(upTo.at(-1) + x);
  const want = upTo.at(-1) / n,
    seen = new Map();
  const best = (from, left) => {
    // the split of what is left whose rows stray least from the same width
    const key = from * 1000 + left;
    if (seen.has(key)) return seen.get(key);
    let out = { off: Infinity };
    if (left === 1) out = { off: (upTo.at(-1) - upTo[from] - want) ** 2, l: [r.length - from] };
    else
      for (let k = 1; k <= r.length - from - left + 1; k++) {
        const b = best(from + k, left - 1),
          off = b.off + (upTo[from + k] - upTo[from] - want) ** 2;
        if (off < out.off) out = { off, l: [k, ...b.l] };
      }
    seen.set(key, out);
    return out;
  };
  return best(0, n).l;
}
// How high the rows get and how wide the whole is at most, from nothing but the shapes.
export function plan(r, high) {
  const one = r.length === 1,
    h = high ?? (r.every(tall) ? (one ? 400 : 360) : one ? Math.min(400, 600 / r[0]) : 300),
    parts = rowsOf(r);
  let i = 0;
  return {
    h,
    parts,
    wide: Math.round(Math.min(720, ...parts.map(k => sum(r.slice(i, (i += k))) * h + (k - 1) * GAP))),
  };
}
function gallery(l, high, least = 0) {
  const r = l.map(f => Math.max(least, shape(f, l.length === 1 ? 6 : 5))),
    { parts, wide } = plan(r, high);
  let i = 0;
  const rows = parts.map(k => {
    const row = l.slice(i, i + k),
      w = r.slice(i, i + k);
    i += k;
    return `<div class="hd-line${k > 1 ? ' hd-many' : ''}">${row.map((f, j) => `<button class="pic" data-do="zoom" style="--r:${w[j].toFixed(3)};flex-grow:${Math.round(w[j] * 100)};aspect-ratio:${w[j].toFixed(3)}" aria-label="Open ${esc(f.name)}"><img src="${src(f)}" alt="${esc(f.name)}"${f.w ? ` width="${f.w}" height="${f.h}"` : ''} loading="lazy" decoding="async"></button>`).join('')}</div>`;
  });
  return `<div class="hd-pics" style="max-width:${wide}px">${rows.join('')}</div>`;
}

/* ---------- documents, pages and links ---------- */
// A long name keeps its end, from where a word starts: that is where names of one family differ.
const tail = name =>
  /(?:[-_. ][^-_. ]|[A-Z]).{5,14}$/.exec(name.slice(-17))?.[0].replace(/^[-_. ]/, '') || name.slice(-12);
const named = (name, full = name, end = name.length > 26 ? tail(name) : '') =>
  `<b class="name" title="${esc(full)}"><span class="cut">${esc(end ? name.slice(0, -end.length) : name)}</span>${end && `<span>${esc(end)}</span>`}</b>`;
const abouts = new Map(),
  ICON = {
    'Web page': 'app-window',
    Table: 'table',
    Changes: 'file-diff',
    Audio: 'audio-lines',
    Video: 'play',
    Drawing: 'image',
  },
  byName = n =>
    PAGE.test(n)
      ? 'app-window'
      : /\.[ct]sv$|\.xlsx?$/i.test(n)
        ? 'table'
        : /\.(diff|patch)$/i.test(n)
          ? 'file-diff'
          : /\.(json|[mc]?[jt]sx?|css|py|swift|rs|go|sh|sql|ya?ml|toml|xml)$/i.test(n)
            ? 'code-xml'
            : 'file-text';
const says = a =>
    !a
      ? ''
      : a.code
        ? `<code>${esc(a.code)}</code>`
        : `${a.title ? `<span>${esc(a.title)}</span>${a.say ? '. ' : ''}` : ''}${esc(a.say ?? '')}`,
  meta = (f, a) => [a?.kind, a?.count, size(f.size)].filter(Boolean).join(', ');
function doc(f) {
  const text = f.type === 'text/plain',
    a = abouts.get(src(f)),
    known = a && !a.then ? a : null,
    what = `data-id="${esc(f.id)}" data-t="${esc(f.at ?? S.cur.id)}" data-name="${esc(f.name)}"`,
    inside = `<span class="hd-tile">${ui[byName(f.name)]}</span><span class="in">${named(f.name)}<small class="cut">${esc(meta(f, known))}</small>${text ? `<span class="say">${says(known)}</span>` : ''}</span>`;
  return `<div class="doc${text ? ' reads' : ''}" data-f="${esc(f.id)}" data-size="${f.size}"${known ? '' : ` data-ask="${src(f)}"`}>${text ? `<button class="hd-main" data-do="sharedOpen" ${what}>${inside}</button>` : `<a class="hd-main" href="${src(f)}" download="${esc(f.name)}">${inside}</a>`}<span class="hd-does">${text ? `<button class="btn sm" data-do="sharedOpen" ${what}>${PAGE.test(f.name) ? 'Open page' : 'Open'}</button>` : ''}<a class="ib sm" href="${src(f)}" download="${esc(f.name)}" data-tip="Save" aria-label="Save ${esc(f.name)}">${ui.download}</a></span></div>`;
}
const HERE = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?=[:/]|$)/i,
  short = u => u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
const link = l => {
  const here = HERE.test(l.url),
    at = short(l.url);
  return `<a class="lcard" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer"><span class="hd-tile${l.picture ? ' photo' : ''}">${l.picture ? `<img src="/api/threads/${S.cur.id}/files/${esc(l.picture)}" alt="" loading="lazy" decoding="async">` : ui[here ? 'app-window' : 'globe']}</span><span class="in"><b class="cut">${esc(l.title || (here ? 'Running on this Mac' : at))}</b><small class="cut">${esc(l.title && !here ? l.site : at)}</small>${l.about ? `<span class="say">${esc(l.about)}</span>` : ''}</span>${here ? '<span class="btn sm">Open</span>' : ui['external-link']}</a>`;
};
// A page and the picture of it belong together, so they are one card. Pictures alone need no frame around them.
export function handed(m) {
  const all = m.files ?? [],
    pics = all.filter(f => f.type.startsWith('image/')),
    docs = all.filter(f => !pics.includes(f)),
    links = look('links') === 'off' ? [] : (m.links ?? []),
    user = m.from === 'user';
  if (!all.length && !links.length) return '';
  const rows = docs.map(doc).join(''),
    more = links.map(link).join(''),
    side = docs.length && pics.length && pics.every(f => tall(shape(f))) && sum(pics.map(f => shape(f))) < 1.05,
    wide = pics.length === 1 && shape(pics[0], 6) >= 1.2;
  const card = docs.length
    ? `<div class="hd-card${side ? ' hd-beside' : ''}">${pics.length ? `<div class="hd-stage${wide ? ' hd-full' : ''}"${side ? ` style="--beside:${Math.round(sum(pics.map(f => shape(f))) * 300 + (pics.length - 1) * GAP)}px"` : ''}>${wide ? gallery(pics, 380, 1.9) : gallery(pics, side ? 300 : user ? 220 : undefined)}</div>` : ''}<div class="hd-rows">${rows}${more}</div></div>`
    : '';
  return `<div class="shared${user ? '' : ' theirs'}">${card || `${pics.length ? gallery(pics, user ? 220 : undefined) : ''}${more ? `<div class="hd-card"><div class="hd-rows">${more}</div></div>` : ''}`}</div>`;
}
// How a document begins is asked for when it comes near the screen, once. Its place is kept free, so nothing moves.
let near = null;
const eye = () =>
  (near ??= new IntersectionObserver(
    l => {
      for (const e of l)
        if (e.isIntersecting) {
          near.unobserve(e.target);
          e.target._near?.();
        }
    },
    { root: document.getElementById('feed'), rootMargin: '600px' },
  ));
export const whenNear = (el, f) => {
  el._near = f;
  eye().observe(el);
};
export function watch(root) {
  for (const el of root.querySelectorAll('.doc[data-ask]'))
    whenNear(el, async () => {
      const at = el.dataset.ask;
      if (!abouts.has(at))
        abouts.set(
          at,
          fetch(`${at}/about`)
            .then(
              r => (r.ok ? r.json() : {}),
              () => ({}),
            )
            .then(a => {
              abouts.set(at, a);
              return a;
            }),
        );
      const a = await abouts.get(at);
      el.removeAttribute('data-ask');
      el.querySelector('small').textContent = meta({ size: +el.dataset.size }, a);
      const say = el.querySelector('.say'),
        icon = ICON[a.kind];
      if (say) say.innerHTML = says(a);
      if (icon) el.querySelector('.hd-tile').innerHTML = ui[icon];
    });
}

/* ---------- what stands behind it ---------- */
const parts = n => (S.cur.trace ?? []).filter(g => g.m === n),
  who = soul => S.cur.seats.find(s => soulOf(S.cur, s) === soul || s.id === soul)?.name;
// The message that ends a job answers for all of it, not only for its last hour.
const jobOf = m => {
  const j = (S.cur.jobs ?? []).find(j => j.state === 'done' && parts(m.n).some(g => g.job === j.id));
  return j && !S.cur.trace.some(g => g.job === j.id && g.m > m.n) ? j : null;
};
const place = p => {
    const l = p.split(/[\\/]/),
      name = l.pop();
    return [name, l.slice(-2).join('/').replace(/^~$/, '')];
  },
  counts = f =>
    `<span class="cnt">${f.plus ? `<ins>+${f.plus}</ins>` : ''}${f.minus ? `<del>−${f.minus}</del>` : ''}</span>`;
const row = (label, html) =>
    `<div class="pr-row"><span class="pr-lab">${label}</span><div class="pr-val">${html}</div></div>`,
  opens = (ids, html, cls = '') =>
    ids.length
      ? `<details class="pr-item${cls}" data-ids="${esc(ids.join())}"><summary>${html}<span class="chev">${ui['chevron-right']}</span></summary><div class="pr-in"></div></details>`
      : `<div class="pr-item still${cls}"><div class="sum">${html}</div></div>`;
export function facts(m) {
  const j = jobOf(m),
    l = j ? S.cur.trace.filter(g => g.job === j.id && g.m && g.m <= m.n) : parts(m.n),
    files = new Map(),
    checks = new Map(),
    commits = [];
  let more = 0;
  for (const g of l) {
    for (const f of g.files ?? []) {
      const old = files.get(f.t);
      files.delete(f.t);
      files.set(
        f.t,
        old
          ? {
              ...f,
              ids: [...old.ids, f.id],
              plus: (old.plus ?? 0) + (f.plus ?? 0),
              minus: (old.minus ?? 0) + (f.minus ?? 0),
              fresh: old.fresh,
            }
          : { ...f, ids: [f.id] },
      );
    }
    more += Math.max(0, (g.sum.file ?? 0) - (g.files?.length ?? 0));
    for (const c of g.checks ?? []) {
      checks.delete(c.by);
      checks.set(c.by, c);
    }
    commits.push(...(g.commits ?? []));
  }
  if (j)
    for (const t of j.files ?? [])
      if (![...files.keys()].some(k => k === t || k.endsWith(`/${t}`))) files.set(t, { t, ids: [] });
  if (j?.commit && !commits.some(c => c.at.startsWith(j.commit) || j.commit.startsWith(c.at)))
    commits.push({ at: j.commit, t: '' });
  const given = new Set((m.files ?? []).map(f => f.name)),
    all = [...files.values()]
      .filter(f => !given.has(place(f.t)[0]))
      .sort((a, b) => (b.plus ?? 0) + (b.minus ?? 0) - (a.plus ?? 0) - (a.minus ?? 0)),
    few = all.length > 5 ? 4 : 5,
    file = f => {
      const [name, dir] = place(f.t);
      return opens(
        f.ids,
        `${named(name, f.t)}<small class="cut">${esc(dir)}</small>${f.fresh ? '<small class="tag">new</small>' : ''}<span class="grow"></span>${counts(f)}`,
      );
    },
    rest = all.slice(few),
    out = [];
  if (all.length)
    out.push(
      row(
        'Changed',
        all.slice(0, few).map(file).join('') +
          (rest.length
            ? `<div class="pr-rest" hidden>${rest.map(file).join('')}${more ? `<span class="pr-quiet">and ${more} more, in the steps below</span>` : ''}</div><button class="pr-more" data-do="restOf">${rest.length + more} more ${rest.length + more === 1 ? 'file' : 'files'}</button>`
            : more
              ? `<span class="pr-quiet">and ${more} more, in the steps below</span>`
              : ''),
      ),
    );
  const read =
      j &&
      {
        fine: n => `Read by ${n}, nothing to change`,
        found: n => `Read by ${n}, something has to change`,
        going: n => `${n} is reading it`,
      }[j.read]?.(who(j.reader) ?? 'someone else'),
    seen = [...checks.values()].map(c =>
      opens(
        [c.id],
        `<span class="pr-ok${c.fail ? ' no' : ''}">${ui[c.fail ? 'circle-alert' : 'circle-check']}<b>${c.fail ? `${c.fail} failed` : `${c.pass} passed`}</b></span>${c.fail && c.pass ? `<span class="pr-quiet">${c.pass} passed</span>` : ''}<code class="cut">${esc(c.by)}</code><span class="grow"></span>`,
      ),
    );
  if (!seen.length && j?.proof)
    seen.push(
      opens(
        [],
        `<span class="pr-ok">${ui['circle-check']}<b>Seen to work</b></span><code class="cut">${esc(j.proof)}</code>`,
      ),
    );
  if (read) seen.push(opens([], `<span class="cut">${esc(read)}</span>`, j.read === 'found' ? ' no' : ''));
  if (seen.length) out.push(row('Checked', seen.join('')));
  if (commits.length)
    out.push(
      row(
        'Commit',
        commits
          .slice(-3)
          .map(c =>
            opens(
              c.id ? [c.id] : [],
              `<code>${esc(c.at)}</code><span class="cut">${esc(c.t)}</span>${c.on ? `<small class="cut on">${ui['git-branch']}${esc(c.on)}</small>` : ''}<span class="grow"></span>`,
            ),
          )
          .join(''),
      ),
    );
  if (j?.heads) out.push(row('Still open', `<p>${esc(j.heads)}</p>`));
  if (!out.length && !j) return '';
  const took = j?.began && j.landed ? time(new Date(j.landed) - new Date(j.began)) : '';
  return `${j ? `<header${j.read === 'found' || (!j.landed && j.copy) ? ` class="yet">${ui.circle}` : `>${ui['circle-check']}`}<b>${esc(j.title)}</b><small>${[j.landed ? 'Landed' : j.copy ? 'Not landed yet' : 'Done', took].filter(Boolean).join(', ')}</small></header>` : ''}${out.join('')}`;
}
export function drawFacts(box, m) {
  const html = facts(m);
  setHtml(box.firstElementChild, html);
  box.classList.toggle('pr-bare', !html);
}
export const proof = (m, work) => {
  const box = node('<section class="pr-box"><div class="pr-facts"></div><div class="pr-way"></div></section>');
  box.lastElementChild.append(...work);
  drawFacts(box, m);
  return box;
};
// The change itself, or what came out, comes when somebody opens it.
document.addEventListener(
  'toggle',
  e => {
    const d = e.target;
    if (!d.matches?.('.pr-item') || !d.open || d._in) return;
    d._in = true;
    for (const id of d.dataset.ids.split(',')) {
      const el = node(`<div class="act one" data-act="${esc(id)}"><div class="in"></div></div>`);
      d.lastElementChild.append(el);
      body(el);
    }
  },
  true,
);
export const RESULTS = {
  restOf: b => {
    b.previousElementSibling.hidden = false;
    b.remove();
  },
};
