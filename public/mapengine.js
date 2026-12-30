// Engine: every job is a cylinder, and the piston stands where the job really stands. Each step somebody takes is a stroke. A thread without jobs shows each person's own turn the same way, so it is never empty.
import { esc, ui, setHtml, node } from './core.js';
import { fitting, LEVEL, WORKS } from './mapdata.js';
import { css, does, facing, ink, question, still } from './mapkit.js';
const LEVELS = {
  jobs: [
    ['In', 100],
    ['Checking', 76],
    ['Doing', 50],
  ],
  turns: [
    ['Said', 100],
    ['Writing', 76],
    ['Thinking', 54],
    ['Reading', 32],
  ],
};
// Where somebody is in their own turn: at the top once they have spoken since the user wrote, at the bottom while they have not begun.
export const turn = p =>
  WORKS.includes(p.state) ? { reading: 32, thinking: 54, writing: 76 }[p.state] : p.spoke ? 100 : 0;
const long = b =>
  Math.round(34 + 66 * Math.min(1, b.k === 'say' ? Math.sqrt((b.n ?? 0) / 1200) : Math.log1p(b.ms / 1000) / 5));

export function mountEngine(root, api) {
  root.classList.add('en');
  root.innerHTML =
    '<div class="en-ask" hidden></div><div class="en-main"><div class="en-chart"><div class="en-levels" aria-hidden="true"></div><div class="en-bank"></div></div><div class="en-list"></div></div>';
  const [ask, main] = root.children,
    [chart, list] = main.children,
    [levels, bank] = chart.children,
    B = new Map(),
    T = new Map();
  let v = null;
  function draw(next) {
    v = next;
    const w = root.clientWidth;
    if (!w) return;
    root.classList.toggle('large', w > 700);
    const live = v.jobs.filter(j => j.state !== 'dropped'),
      jobs = live.length > 0,
      [kind, id] = v.sel,
      has = new Set(),
      rows = [];
    setHtml(
      levels,
      LEVELS[jobs ? 'jobs' : 'turns'].map(([n, y]) => `<div style="top:${100 - y}%"><span>${n}</span></div>`).join(''),
    );
    const room = Math.max(3, Math.floor((chart.clientWidth - 74) / 23)),
      some = jobs ? fitting(live, v.asked, room) : null;
    const banks = jobs
        ? v.rooms.map(r => [r, some.filter(j => j.room === r.id)]).filter(([, l]) => l.length)
        : [[v.rooms[0], v.people]],
      stray = jobs ? some.filter(j => !v.room(j.room)) : [];
    if (stray.length) banks.push([{ id: '', title: 'Elsewhere' }, stray]);
    for (const [r, l] of banks) {
      has.add(r.id);
      let el = B.get(r.id);
      if (!el) {
        el = node('<section class="en-room"><button class="cut" data-do="mapPick"></button></section>');
        B.set(r.id, el);
        bank.append(el);
      }
      css(el, `--n:${l.length}`);
      const b = el.firstChild;
      b.dataset.k = `room:${r.id}`;
      b.hidden = !jobs;
      setHtml(b, esc(r.title));
      for (const x of l) jobs ? job(el, x) : person(el, x);
    }
    for (const [k, el] of B)
      if (!has.has(k)) {
        el.remove();
        B.delete(k);
      }
    const keep = new Set(jobs ? some.map(j => `job:${j.id}`) : v.people.map(p => `seat:${p.id}`));
    for (const [k, t] of T)
      if (!keep.has(k)) {
        t.el.remove();
        T.delete(k);
      }
    if (jobs)
      for (const j of live) {
        const { cls, says } = about(j);
        rows.push([
          j,
          `<button class="en-row ${cls}" data-do="mapPick" data-k="job:${esc(j.id)}" style="${j.by ? ink(v.who(j.by)) : ''}"><u></u><span class="cut">${esc(j.title)}</span><em class="cut">${esc(says)}</em></button>`,
        ]);
      }
    else
      for (const p of v.people) {
        const b = p.beats.findLast(b => b.k === 'say');
        rows.push([
          p,
          `<button class="en-row${kind === 'seat' && id === p.id ? ' hot' : ''}" ${b ? `data-do="mapJump" data-r="${esc(b.r)}" data-n="${b.m}"` : `data-do="mapPick" data-k="seat:${esc(p.id)}"`} style="${ink(p)}"><u></u><span class="cut">${esc(p.name)}</span><em class="cut">${esc(p.on || p.asks || p.err || p.ice || !b ? does(p) : b.x)}</em></button>`,
        ]);
      }
    // The newest that came in are what counts once there are very many: the list keeps all that is alive and the last forty others.
    const over = rows.length - 60,
      l = over > 0 ? rows.filter(([j], i) => j.state !== 'done' || i >= over) : rows,
      came = ([j]) => j.state === 'done';
    setHtml(
      list,
      (jobs && l.length > 12 ? [...l.filter(x => !came(x)), ...l.filter(came).reverse()] : l).map(r => r[1]).join(''),
    );
    const a = v.asks[0];
    ask.hidden = !a || !!api.beside;
    setHtml(ask, a && !api.beside ? question(a) : '');
    root.classList.toggle('picked', !!(kind === 'seat' && jobs));
  }
  function tube(home, key) {
    let t = T.get(key);
    if (!t) {
      const el = node(
          `<div class="en-tube" data-do="mapPick" data-k="${esc(key)}" tabindex="0" role="button"><div class="en-rod"><div class="en-fill"></div><div class="en-head"></div><div class="en-beats"></div></div></div>`,
        ),
        [fill, head, beats] = el.firstChild.children;
      t = { el, rod: el.firstChild, fill, head, beats };
      T.set(key, t);
    }
    if (t.el.parentNode !== home) home.append(t.el);
    return t;
  }
  const strokes = l =>
    l
      .slice(-20)
      .toReversed()
      .map(
        (b, i) =>
          `<i data-beat="${esc(b.id)}" style="--i:${i}"><u class="${b.k === 'say' ? 'say' : ''}${b.s === 0 ? ' no' : ''}" style="width:${long(b)}%"></u></i>`,
      )
      .join('');
  function about(j) {
    const by = v.who(j.by),
      check = j.state === 'check' && v.who(j.checker),
      at = check || by,
      asked = v.asked(j),
      bad = j.state !== 'done' && at?.err,
      [kind, id] = v.sel;
    return {
      by,
      check,
      at,
      says: bad ? at.err : at?.ice && j.state !== 'done' ? `${at.name} is on ice` : v.stage(j),
      cls: [
        j.state,
        asked && 'ask',
        bad && 'wrong',
        kind === 'job' && id === j.id && 'hot',
        kind === 'seat' && (j.by === id || check?.id === id) && 'me',
      ]
        .filter(Boolean)
        .join(' '),
    };
  }
  function job(home, j) {
    const t = tube(home, `job:${j.id}`),
      { by, check, at, says, cls } = about(j),
      who = by || at,
      idle = j.state === 'open' || !at;
    t.el.className = `en-tube ${cls}`;
    t.el.dataset.tip = `${j.title}\n${says}`;
    t.el.setAttribute('aria-label', `${j.title}. ${says}`);
    css(
      t.rod,
      `${who ? ink(who) : ''};transform:translateY(min(${100 - LEVEL[j.state]}%, calc(100% - ${idle ? 0 : 38}px)))`,
    );
    setHtml(
      t.head,
      j.state === 'done'
        ? `<span class="en-check">${ui.check}</span>`
        : idle
          ? ''
          : facing(at, 28) + (check && by && check !== by ? facing(by, 28, true) : ''),
    );
    setHtml(t.beats, j.state === 'done' || j.state === 'open' ? '' : strokes(j.log));
  }
  function person(home, p) {
    const t = tube(home, `seat:${p.id}`),
      at = turn(p);
    t.el.className = `en-tube turn${p.asks ? ' ask' : ''}${p.err ? ' wrong' : ''}${v.sel[1] === p.id ? ' hot' : ''}`;
    if (p.sid) t.el.dataset.spot = p.sid;
    t.el.dataset.tip = `${p.name}\n${does(p)}`;
    t.el.setAttribute('aria-label', `${p.name}. ${does(p)}`);
    css(t.rod, `${ink(p)};transform:translateY(min(${100 - at}%, calc(100% - 52px)))`);
    setHtml(t.head, facing(p, 28));
    setHtml(t.beats, strokes(p.beats));
  }
  function on(type, e) {
    if (still() || !v) return;
    const key =
        type === 'step' || type === 'say' ? (e.job && T.has(`job:${e.job}`) ? `job:${e.job}` : `seat:${e.by}`) : null,
      t = key && T.get(key);
    if (!t) return;
    // The fill and the face go up and come down again; the piston itself only moves when the job does.
    for (const x of [t.fill, t.head, t.beats])
      x.animate(
        [
          { transform: 'none' },
          { transform: 'translateY(-14px)', offset: 0.26, easing: 'cubic-bezier(.3, 0, .5, 1)' },
          { transform: 'none' },
        ],
        { duration: 340, easing: 'cubic-bezier(.2, .9, .3, 1)' },
      );
    t.beats.firstElementChild?.firstChild.animate([{ transform: 'scaleX(.1)' }, { transform: 'none' }], {
      duration: 260,
      easing: 'cubic-bezier(.22, 1, .36, 1)',
    });
  }
  // Pointing at a line lifts out its cylinder, and the other way round.
  let lift = null;
  const light = k => {
    if (k === lift) return;
    lift = k;
    for (const [x, t] of T) t.el.classList.toggle('back', !!k && T.has(k) && x !== k);
    for (const r of list.children) r.classList.toggle('lit', r.dataset.k === k);
  };
  root.addEventListener('pointerover', e => light(e.target.closest?.('.en-row, .en-tube')?.dataset.k ?? null));
  root.addEventListener('pointerleave', () => light(null));
  return { draw, on, off() {} };
}
