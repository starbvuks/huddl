// Floor: the rooms as rooms. The light is on where somebody works, and a room that waits for the user is the only bright one.
import { esc, linked, list, modelName, ui, setHtml, node, clock } from './core.js';
import { strides } from './mapdata.js';
import { roleName } from './roles.js';
import { pairOf } from './heard.js';
import { bars, comet, css, does, facing, hop, ink, pop, question, rise, shove } from './mapkit.js';
import { arrange, crews, curve, desks, lineup, own, strokes, tracks, way } from './maplay.js';

export function mountFloor(root, api) {
  root.classList.add('fl');
  root.innerHTML =
    '<div class="fl-body"><div class="fl-rooms"></div><svg class="fl-links" aria-hidden="true"></svg><div class="fl-seats"></div><div class="fl-list"></div></div>';
  const body = root.firstChild,
    [roomsEl, links, seats, listEl] = body.children,
    R = new Map(),
    P = new Map();
  let v = null,
    L = { rects: {}, spots: {} },
    kept = new Map(),
    T = [],
    drag = null;
  const between = (a, b) =>
      Object.values(L.spots).some(
        p =>
          p !== a &&
          p !== b &&
          Math.abs(p.y - a.y) < 4 &&
          Math.abs(p.y - b.y) < 4 &&
          p.x > Math.min(a.x, b.x) &&
          p.x < Math.max(a.x, b.x),
      ),
    box = () => [body.clientWidth, body.clientHeight],
    tone = id => ink(id === 'user' ? id : v.who(id));
  const cut = b => (b.row ? 8 : 0) || Math.max(3, Math.floor((Math.min(b.span - (b.slim ? 10 : 28), 232) + 3) / 7));

  // The groups at work in a room. Where nobody spoke to anybody in particular, the room itself says that they are together.
  const together = l => {
    const near = {};
    for (const m of Object.values(v.d.near ?? {}))
      for (const k in m) near[k] = near[k] ? [near[k][0] + m[k][0], Math.max(near[k][1], m[k][1])] : m[k];
    for (const [a, b] of v.linked) near[pairOf(a, b)] ??= [1, Number.MAX_SAFE_INTEGER];
    const seen = Object.values(near)
      .map(x => x[1])
      .filter(t => t < Number.MAX_SAFE_INTEGER);
    for (const k in near) if (near[k][1] === Number.MAX_SAFE_INTEGER) near[k] = [near[k][0], Math.max(0, ...seen)];
    return crews(near, l);
  };
  // While it plays back, what goes away fades.
  const leave = el => {
    if (!root.closest('.reel')) return el.remove();
    el.classList.add('bye');
    setTimeout(() => el.remove(), 500);
  };
  function draw(next) {
    const one = next.sel[0] === 'seat',
      two = next.sel[0] === 'pair' || next.sel[0] === 'crew',
      told = () => list(next.sel[1].split('>').map(next.name));
    if (one || two)
      next = lineup(
        next,
        one ? `Who ${next.sel[1] === 'user' ? 'you talk' : `${next.name(next.sel[1])} talks`} with` : told(),
      );
    v = one || two ? next : desks(next);
    const wh = box();
    if (!wh[0]) return;
    L = arrange(v, wh, kept);
    kept = L.kept;
    const { rects, spots } = L,
      [kind, id] = v.sel;
    links.style.height = `${L.tall}px`;
    body.classList.toggle('more', L.tall > wh[1] + 2);
    root.classList.toggle('picked', one || two);
    for (const r of v.rooms) if (rects[r.id]) room(r, rects[r.id]);
    for (const [k, x] of R)
      if (!rects[k]) {
        leave(x.el);
        R.delete(k);
      }
    const near = new Set(kind === 'crew' ? id.split('>') : []),
      d = [];
    for (const [k, n, r] of one || kind === 'pair' ? v.ties : []) {
      const [a, b] = k.split('>'),
        A = spots[a],
        B = spots[b];
      if (!A || !B || next.in(a) !== r || next.in(b) !== r) continue;
      const hot = (kind === 'seat' && (a === id || b === id)) || (kind === 'pair' && k === id);
      if (!hot && v.in(a) !== v.in(b)) continue;
      if (hot) near.add(a).add(b);
      d.push([k, curve(A, B, between(A, B)), a, b, hot, n]);
    }
    const most = Math.max(1, ...d.map(x => x[5]));
    const n = x => x.toFixed(1);
    // One person or two: their own lines. Otherwise whoever works together hangs on one track, however many they are.
    T = [];
    if (kind === 'crew') T = tracks([{ ids: id.split('>'), w: 0 }], spots, Object.values(rects)[0]);
    else if (!d.length && !one && !two)
      for (const r of v.rooms) {
        if (!rects[r.id] || r.shut || r.pair) continue;
        const l = v.people.filter(p => p.room === r.id && !p.ice).map(p => p.id);
        T.push(...tracks(together(l), spots, rects[r.id]));
      }
    let g = 0;
    const track = t => {
      let defs = '',
        reach = '',
        lines_ = '';
      for (const { d, p, q, along } of strokes(t)) {
        let paint;
        if (along.length > 1) {
          defs += `<linearGradient id="fl-g${g}" gradientUnits="userSpaceOnUse" x1="${n(p[0])}" y1="${n(p[1])}" x2="${n(q[0] + 0.1)}" y2="${n(q[1] + 0.1)}">${along.map(([id, at]) => `<stop offset="${at.toFixed(3)}" style="${tone(id)}"/>`).join('')}</linearGradient>`;
          paint = `stroke="url(#fl-g${g++})"`;
        } else paint = `class="one" style="${tone(along[0][0])}"`;
        reach += `<path class="reach" d="${d}"/>`;
        lines_ += `<path d="${d}" ${paint}/>`;
      }
      const k = t.ids.join('>');
      return `<g class="fl-tie fl-track${kind === 'crew' ? ' hot' : ''}" data-do="mapPick" data-k="${t.ids.length > 2 ? 'crew' : 'pair'}:${esc(t.ids.length > 2 ? k : pairOf(...t.ids))}" data-tip="${esc(v.crewSays(t.ids))}"><defs>${defs}</defs>${reach}${lines_}</g>`;
    };
    setHtml(
      links,
      T.map(track).join('') ||
        d
          .map(
            ([k, [p, q, e], a, b, hot, count], i) =>
              `<linearGradient id="fl-g${i}" gradientUnits="userSpaceOnUse" x1="${n(p[0])}" y1="${n(p[1])}" x2="${n(e[0] + 0.1)}" y2="${n(e[1] + 0.1)}"><stop style="${tone(a)}"/><stop offset="1" style="${tone(b)}"/></linearGradient><g class="fl-tie${hot ? ' hot' : ''}${count ? '' : ' set'}${v.faint ? ' faint' : ''}" style="--o:${(0.2 + 0.65 * Math.sqrt(count / most)).toFixed(2)}" data-do="mapPick" data-k="pair:${esc(k)}" data-tip="${esc(v.pairSays(k))}"><path class="reach" d="M${n(p[0])} ${n(p[1])}Q${n(q[0])} ${n(q[1])} ${n(e[0])} ${n(e[1])}"/><path d="M${n(p[0])} ${n(p[1])}Q${n(q[0])} ${n(q[1])} ${n(e[0])} ${n(e[1])}" stroke="url(#fl-g${i})"/></g>`,
          )
          .join(''),
    );
    // What is left under the rooms goes to what comes next and what came in last.
    let room_ = v.lined || v.beside ? 0 : Math.floor((wh[1] - L.tall - 12) / 34);
    const part = (name, l, icon) => {
      l = l.slice(0, Math.max(0, Math.min(5, room_ - 1)));
      if (!l.length) return '';
      room_ -= l.length + 1;
      return `<h5>${name}</h5>${l.map(j => `<button data-do="mapPick" data-k="job:${esc(j.id)}">${icon}<span class="cut">${esc(j.title)}</span>${j.landed ? `<em>${esc(clock(Date.parse(j.landed)))}</em>` : ''}</button>`).join('')}`;
    };
    listEl.style.top = `${L.tall + 12}px`;
    setHtml(
      listEl,
      part(
        'Up next',
        v.jobs.filter(j => j.state === 'open'),
        ui.circle ?? '<i></i>',
      ) +
        part(
          'Finished last',
          v.jobs
            .filter(j => j.state === 'done')
            .sort((a, b) => String(b.landed ?? b.at).localeCompare(String(a.landed ?? a.at))),
          ui.check,
        ),
    );
    for (const p of [v.you, ...v.people]) seat(p, spots[p.id], near);
    for (const [k, el] of P)
      if (!spots[k]) {
        leave(el);
        P.delete(k);
      }
  }
  function room(r, [x, y, w, h]) {
    let o = R.get(r.id);
    if (!o) {
      const el = node(
        `<section class="fl-room" data-do="mapPick" data-k="${r.desk ? `job:${esc(r.desk)}` : `room:${esc(r.id)}`}" data-id="${esc(r.desk ? v.rooms[0].id : r.id)}" role="button" tabindex="0"><div class="fl-lights"></div><div class="fl-in"></div></section>`,
      );
      o = { el, light: new Map() };
      R.set(r.id, o);
      roomsEl.append(el);
    }
    const { el } = o,
      hot = !r.shut && r.asks.length > 0,
      l = v.people.filter(p => p.room === r.id),
      jobs = v.jobs.filter(j => j.room === r.id),
      done = jobs.filter(j => j.state === 'done').length,
      quiet = r.shut || r.pair;
    el.classList.toggle('ask', hot);
    el.classList.toggle('desk', !!r.desk);
    el.classList.toggle('closed', !!quiet);
    el.classList.toggle('here', r.desk ? v.sel[0] === 'job' && v.sel[1] === r.desk : !!r.here && !v.single && !L.alone);
    el.setAttribute(
      'aria-label',
      [
        r.title,
        r.shut ? 'closed' : r.pair ? 'a private chat' : `${l.length} here`,
        jobs.length && `${done} of ${jobs.length} jobs in`,
        hot && 'waits for you',
      ]
        .filter(Boolean)
        .join(', '),
    );
    css(el, `width:${w}px;height:${h}px;transform:translate(${x}px, ${y}px)`);
    // The light over somebody is on while they work. Under it, everything they did last.
    const here = new Set();
    for (const p of quiet ? [] : r.main ? [v.you, ...l] : l) {
      const s = L.spots[p.id];
      if (!s) continue;
      here.add(p.id);
      let q = o.light.get(p.id);
      if (!q) {
        q = { light: node('<div class="fl-light"></div>'), rods: node('<div class="fl-rods"></div>') };
        el.firstChild.append(q.light, q.rods);
        o.light.set(p.id, q);
      }
      const wide = Math.max(150, s.span * 1.9),
        many = cut(s),
        rw = many * 7;
      css(
        q.light,
        s.row
          ? `${ink(p)};width:${w}px;height:${s.row.h.toFixed(1)}px;transform:translateY(${(s.row.top - y).toFixed(1)}px)`
          : `${ink(p)};width:${wide}px;transform:translateX(${(s.x - x - wide / 2).toFixed(1)}px)`,
      );
      q.light.classList.toggle('inrow', !!s.row);
      q.rods.classList.toggle('inrow', !!s.row);
      q.light.classList.toggle('on', !!p.on && !hot);
      css(
        q.rods,
        `${ink(p)};width:${rw}px;height:${s.rod}px;transform:translate(${(s.row ? w - rw - 14 : s.x - x - rw / 2).toFixed(1)}px, ${(s.floor - s.rod).toFixed(1)}px)`,
      );
      q.rods.classList.toggle('on', !!p.on || v.past);
      q.rods.dataset.of = p.id;
      setHtml(q.rods, s.rod < 14 ? '' : bars(p.beats.slice(-many)));
    }
    for (const [k, q] of o.light)
      if (!here.has(k)) {
        q.light.remove();
        q.rods.remove();
        o.light.delete(k);
      }
    const last = r.last,
      title =
        r.here || r.desk || v.past
          ? `<b class="cut">${esc(r.title)}</b>`
          : `<button class="cut" data-do="open" data-id="${esc(r.id)}">${esc(r.title)}</button>`;
    if (r.main && L.alone)
      return void setHtml(
        el.lastChild,
        `<div class="fl-you"><b>${esc(v.you.name)}</b><small>${v.asks.length ? `${v.asks.length} ${v.asks.length === 1 ? 'thing waits' : 'things wait'} for you` : 'Nothing is waiting for you'}</small></div>`,
      );
    setHtml(
      el.lastChild,
      `<div class="fl-head">${title}${r.shut ? `<em>Closed ${esc(v.when(r.shut))}</em>` : r.pair ? `<em>${r.count} ${r.count === 1 ? 'message' : 'messages'}</em>` : r.desk && r.job.state === 'check' ? `<em>Checking</em>` : !r.main && jobs.length ? `<em>${done} of ${jobs.length} done</em>` : ''}</div>${quiet ? '' : hot ? question(r.asks[0]) : r.main || r.desk ? '' : last ? `<button class="fl-last cut" data-do="mapJump" data-r="${esc(r.id)}" data-n="${last.n}"><b>${esc(v.name(last.by))}</b> ${esc(last.x)}</button>` : r.for ? `<p class="fl-last cut">${esc(r.for)}</p>` : ''}`,
    );
  }
  // In a row there is space to say more than that somebody is free: what they do, or what they did last, or what they are here for.
  const lately = p => {
    const says = p.id === 'user' ? '' : does(p),
      b = own(p).at(-1);
    if (says && says !== 'Free') return says;
    if (b) return strides([b])[0].x;
    return p.id === 'user'
      ? ''
      : p.s.role || p.s.part
        ? roleName(p.s.role || p.s.part)
        : linked(p.s.provider)
          ? `Ready, ${modelName(p.s.provider, p.s.model)}`
          : 'Not connected';
  };
  // Whoever works says what they are at beside their name, and under it what they did just before.
  const deeds = p => {
    const line = (x, more = '') => `<small class="cut"${more}>${esc(x)}</small>`,
      help = p.helpers?.length ?? 0,
      l = p.on ? strides(own(p)) : [];
    return (
      (help ? line(`${help === 1 ? 'Helper' : `${help} helpers`}: ${p.helpers.map(h => h.x).join(', ')}`) : '') +
      (l.length ? l.map(d => line(d.x, ` data-beat="${esc(d.id)}"`)).join('') : line(lately(p)))
    );
  };
  function seat(p, s, near) {
    let el = P.get(p.id);
    if (!s) {
      el?.remove();
      P.delete(p.id);
      return;
    }
    const you = p.id === 'user',
      what = s.row ? lately(p) : you ? '' : does(p),
      hot = v.sel[0] === 'seat' && v.sel[1] === p.id;
    if (!el) {
      el = node(
        `<div class="fl-seat" data-do="mapPick" data-k="seat:${esc(p.id)}" data-of="${esc(p.id)}" tabindex="0" role="button"></div>`,
      );
      P.set(p.id, el);
      seats.append(el);
    }
    if (p.sid) el.dataset.spot = p.sid;
    else delete el.dataset.spot;
    for (const [k, on] of [
      ['hot', hot],
      ['near', near.has(p.id)],
      ['on-ask', v.room(v.in(p.id))?.asks.length > 0],
      ['low', s.low],
      ['bare', s.bare],
      ['slim', s.slim],
      ['inrow', s.row],
      ['wrong', p.err],
    ])
      el.classList.toggle(k, !!on);
    const subs = p.helpers?.length
      ? `\n${p.helpers.length} ${p.helpers.length === 1 ? 'helper' : 'helpers'} at work: ${p.helpers.map(h => h.x).join(', ')}`
      : '';
    if (s.slim || subs) el.dataset.tip = you ? p.name : `${p.name}\n${what}${subs}`;
    else delete el.dataset.tip;
    el.style.setProperty('--cw', `${(s.row?.w ?? s.cw).toFixed(1)}px`);
    if (drag?.id !== p.id || !drag.on)
      el.style.transform = `translate(${s.x.toFixed(1)}px, ${(s.y - s.z / 2).toFixed(1)}px)`;
    el.setAttribute('aria-label', you ? p.name : `${p.name}. ${what}`);
    setHtml(
      el,
      `<span class="fl-face">${facing(p, s.z)}${p.ice ? `<span class="fl-mark cold">${ui.snowflake}</span>` : p.err ? `<span class="fl-mark wrong">${ui.x}</span>` : p.muted ? `<span class="fl-mark">${ui['volume-x']}</span>` : ''}${
        p.helpers?.length
          ? `<span class="fl-subs" style="${ink(p)}">${p.helpers
              .slice(0, 3)
              .map(() => '<i></i>')
              .join('')}${p.helpers.length > 3 ? `<em>${p.helpers.length}</em>` : ''}</span>`
          : ''
      }</span>${
        s.row
          ? `<span class="fl-says"><span class="fl-who"><b class="cut">${esc(p.name)}</b>${p.on || p.ice || p.err || p.asks ? `<em class="cut">${esc(does(p))}</em>` : ''}</span>${deeds(p)}</span>`
          : `<b class="cut">${esc(p.name)}</b>${what && !s.slim ? `<small class="cut">${esc(what)}</small>` : ''}`
      }`,
    );
  }
  // Something happened just now: a stroke in their bars, a line lighting up, a job landing.
  function on(type, e) {
    if (type === 'step' || type === 'say') {
      for (const o of R.values()) {
        const q = o.light.get(e.by);
        if (q) {
          shove(q.rods, 7);
          rise(q.rods.lastElementChild?.firstChild);
        }
      }
      hop(P.get(e.by)?.firstChild);
    }
    if (type === 'say')
      for (const to of e.to) {
        const A = L.spots[e.by],
          B = L.spots[to];
        const on = A && B && T.find(t => t.ids.includes(e.by) && t.ids.includes(to));
        if (on) comet(body, way(on, e.by, to), tone(e.by), true);
        else if (A?.row && B?.row) {
          const x = A.x - A.z / 2 - 4;
          comet(
            body,
            [
              [x, A.y],
              [x - 10, A.y],
              [x - 10, B.y],
              [x, B.y],
            ],
            tone(e.by),
            true,
          );
        } else if (A && B) comet(body, curve(A, B, between(A, B)), tone(e.by));
      }
    if (type === 'job') {
      const i = v?.jobs.filter(j => j.room === e.room).findIndex(j => j.id === e.id);
      if (i >= 0) pop(R.get(e.room)?.el.querySelector('.fl-head em'));
    }
  }

  /* ---------- take hold of somebody: onto a person to put the two face to face, into a room to take them there ---------- */
  seats.addEventListener('pointerdown', e => {
    const el = e.target.closest('.fl-seat');
    if (!el || el.dataset.of === 'user' || e.button || e.ctrlKey) return;
    drag = { id: el.dataset.of, el, x: e.clientX, y: e.clientY, s: L.spots[el.dataset.of] };
  });
  const move = e => {
    if (!drag) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!drag.on) {
      if (Math.hypot(dx, dy) < 6) return;
      api.now();
      drag.on = true;
      drag.el.setPointerCapture(e.pointerId);
      drag.el.classList.add('held');
      body.append((drag.aim = node('<div class="fl-aim"></div>')));
      api.hold(true, v.who(drag.id));
    }
    const X = drag.s.x + dx,
      Y = drag.s.y + dy,
      me = v.who(drag.id);
    if (!me) return;
    const onto = Object.entries(L.spots).find(
        ([id, p]) => id !== drag.id && (p.row ? Math.abs(p.y - Y) < 20 : Math.hypot(p.x - X, p.y - Y) < 30),
      )?.[0],
      into = Object.entries(L.rects).find(([, [x, y, w, h]]) => X > x && X < x + w && Y > y && Y < y + h)?.[0],
      r = v.room(into),
      zone = api.zone(e.clientX, e.clientY),
      ok = r && !r.shut && !r.pair && !r.desk && into !== me.room;
    drag.to = zone
      ? [zone]
      : onto && api.may('bring', drag.id, onto)
        ? ['bring', onto]
        : ok && api.may('move', drag.id, into)
          ? ['move', into]
          : null;
    drag.el.style.transform = `translate(${X}px, ${Y - drag.s.z / 2}px)`;
    drag.aim.hidden = !!zone;
    drag.aim.textContent =
      drag.to?.[0] === 'bring'
        ? onto === 'user'
          ? `Have ${me.name} come to you`
          : `Bring ${me.name} to ${v.name(onto)}`
        : drag.to?.[0] === 'move'
          ? `Take to ${r.title}`
          : me.name;
    drag.aim.style.transform = `translate(${Math.max(0, Math.min(body.clientWidth - drag.aim.offsetWidth, X + 30))}px, ${Math.max(0, Y - 40)}px)`;
    for (const [k, el] of P) el.classList.toggle('over', drag.to?.[0] === 'bring' && k === onto);
    for (const [k, o] of R) o.el.classList.toggle('over', drag.to?.[0] === 'move' && k === into);
  };
  const drop = e => {
    const d = drag;
    drag = null;
    if (!d?.on) return;
    d.aim.remove();
    d.el.classList.remove('held');
    for (const x of [...P.values(), ...[...R.values()].map(o => o.el)]) x.classList.remove('over');
    api.hold(false);
    const stop = e => {
      e.stopPropagation();
      e.preventDefault();
    };
    addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => removeEventListener('click', stop, true), 60);
    if (e.type === 'pointerup' && d.to) api.drop(d.id, ...d.to, d.el);
    draw(v);
  };
  root.addEventListener('pointermove', move);
  root.addEventListener('pointerup', drop);
  root.addEventListener('pointercancel', drop);
  // The arrows go to whoever stands in that direction.
  root.addEventListener('keydown', e => {
    const at = e.target.closest?.('.fl-seat')?.dataset.of,
      d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!at || !d || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    const a = L.spots[at],
      n = Object.entries(L.spots)
        .filter(([k]) => k !== at)
        .map(([k, b]) => {
          const x = b.x - a.x,
            y = b.y - a.y,
            f = x * d[0] + y * d[1],
            g = Math.abs(x * d[1]) + Math.abs(y * d[0]);
          return [k, f > 4 ? f + g * 2 : Infinity];
        })
        .sort((x, y) => x[1] - y[1])[0];
    if (n?.[1] < Infinity) P.get(n[0]).focus();
  });
  return { draw, on, off() {} };
}
