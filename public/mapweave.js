// Weave: now is at the top and everything before it falls away below. One ribbon a person, all equally wide. They lie side by side while they share a room, bend when somebody goes elsewhere, and are bright where somebody worked.
import { esc, ui, setHtml, node, clock } from './core.js';
import { css, does, facing, hop, ink, question, still } from './mapkit.js';
import { along, bends, depth, weave } from './maplay.js';
const EASE = 'cubic-bezier(.22, 1, .36, 1)';

export function mountWeave(root, api) {
  root.classList.add('wv');
  root.innerHTML =
    '<div class="wv-ask" hidden></div><div class="wv-top"><div class="wv-people"></div><div class="wv-rooms"></div></div><div class="wv-scroll" tabindex="0" role="log" aria-label="What happened, newest first"><div class="wv-run"></div></div><button class="wv-back" data-do="mapNow" hidden></button>';
  const [ask, top, scroll, back] = root.children,
    [heads, rooms] = top.children,
    run = scroll.firstChild,
    P = new Map();
  let v = null,
    L = null,
    ways = {},
    was = null,
    due = 0,
    moment = '';
  function draw(next) {
    v = next;
    const w = root.clientWidth,
      tall = scroll.clientHeight;
    if (!w || !v.run) return;
    const l = [v.you, ...v.people],
      ids = v.people.map(p => p.id),
      large = w > 640,
      thin = l.length > 7 || w < 360,
      B = large ? 32 : thin ? 16 : 22,
      G = large ? 26 : thin ? 9 : 14,
      order = [v.rooms[0].id, ...v.order.filter(r => r !== v.rooms[0].id)];
    const key = L?.rows.at(-1),
      high = L?.H;
    L = weave(v.run, ids, order, { B, G, tall });
    const { rows, H, right } = L,
      small = w - right < 190,
      n = x => x.toFixed(1),
      defs = [],
      paths = [],
      ties = [],
      text = [],
      has = new Set(['user', ...ids]);
    // What was going on at each height: bright where they did something, and a little around everything they said.
    const lit = Object.fromEntries([...has].map(id => [id, []]));
    for (const r of rows) {
      if (r.k === 'did') lit[r.by]?.push([depth(rows, r.at) - 5, depth(rows, r.from) + 5]);
      if (r.k === 'say') lit[r.by]?.push([r.y - 9, r.y + 9]);
    }
    for (const p of l) if (p.on) lit[p.id].unshift([-20, Math.max(26, p.since ? depth(rows, p.since) + 5 : 0)]);
    ways = {};
    for (const p of l) {
      const id = p.id,
        W = bends(rows, id);
      ways[id] = W;
      const mid = x => n(x + B / 2);
      let d = '',
        at = W.top,
        on = false;
      const start = y => {
        d += `M${mid(at)} ${n(y)}`;
        on = true;
      };
      if (at !== undefined) start(-2);
      for (const [y0, y1, , b] of W.l) {
        if (at !== undefined && b !== undefined)
          d += `V${n(y0)}C${mid(at)} ${n((y0 + y1) / 2)} ${mid(b)} ${n((y0 + y1) / 2)} ${mid(b)} ${n(y1)}`;
        else if (at !== undefined) {
          d += `V${n((y0 + y1) / 2)}`;
          on = false;
        } else {
          at = b;
          start((y0 + y1) / 2);
        }
        at = b;
      }
      if (on) d += `V${n(H)}`;
      const flat = [];
      for (const s of lit[id].sort((a, b) => a[0] - b[0])) {
        const z = flat.at(-1);
        if (z && s[0] <= z[1] + 14) z[1] = Math.max(z[1], s[1]);
        else flat.push([...s]);
      }
      const stop = (y, up) =>
        `<stop offset="${(Math.max(0, Math.min(H, y)) / H).toFixed(5)}" class="${up ? 'wv-lit' : 'wv-dim'}"/>`;
      defs.push(
        `<linearGradient id="wv-g-${esc(id)}" class="${p.id === 'user' ? 'you' : ''}" style="${ink(p)}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${n(H)}">${stop(0, flat[0]?.[0] <= 0)}${flat.map(([a, b]) => (a > 0 ? stop(a - 10, false) + stop(a, true) : '') + stop(b, true) + stop(b + 10, false)).join('')}</linearGradient>`,
      );
      paths.push(
        `<g style="${ink(p)}" class="wv-one${p.id === 'user' ? ' you' : ''}" data-of="${esc(id)}"><path d="${d}" stroke="url(#wv-g-${esc(id)})" stroke-width="${B - 1}"/></g>`,
      );
    }
    const said = rows.filter(r => r.told);
    for (const r of rows) {
      const y = n(r.y),
        mid = id => n(r.xs[id] + B / 2);
      if (r.k === 'say')
        for (const to of r.to)
          if (to !== r.by && r.xs[to] !== undefined && r.xs[r.by] !== undefined)
            ties.push(
              `<g class="wv-tie" data-of="${esc(`${r.by} ${to}`)}"><path d="M${mid(r.by)} ${y}H${mid(to)}"/><circle cx="${mid(r.by)}" cy="${y}" r="3"/></g>`,
            );
      if (r.k === 'in' && r.xs[r.by] !== undefined)
        ties.push(`<circle class="wv-in" data-of="${esc(r.by)}" cx="${mid(r.by)}" cy="${y}" r="5.5"/>`);
    }
    for (const [i, r] of said.entries()) {
      const p = v.who(r.by),
        room = v.room(r.r),
        deep = (said[i - 1]?.y ?? H) - r.y > 46,
        to =
          r.k === 'say'
            ? `data-do="mapJump" data-r="${esc(r.r)}" data-n="${r.n}"${r.q ? ' data-ask="1"' : ''}`
            : r.k === 'in'
              ? `data-do="mapPick" data-k="job:${esc(r.id)}"`
              : room?.here
                ? `data-do="mapPick" data-k="room:${esc(r.r)}"`
                : `data-do="open" data-id="${esc(r.r)}"`;
      text.push(
        `<button${small ? ` data-tip="${esc(clock(r.at))}"` : ''} class="wv-t ${r.k}${deep ? ' deep' : ''}${r.by === 'user' ? ' you' : ''}" ${to} data-of="${esc([r.by, ...(r.to ?? [])].join(' '))}" style="top:${(r.y - 11).toFixed(1)}px;left:${right}px;${ink(r.by === 'user' ? 'user' : p)}" aria-label="${esc(`${clock(r.at)}, ${r.k === 'room' ? 'new room' : r.k === 'in' ? 'job in' : v.name(r.by)}: ${r.x}`)}">${r.k === 'in' ? ui.check : r.k === 'room' ? ui['door-open'] : '<u></u>'}<span class="cut">${esc(r.x)}</span><em>${esc(clock(r.at))}</em></button>`,
      );
    }
    // Nothing said yet: who is here, so there is something to read beside the ribbons.
    if (!said.length && v.run.id)
      for (const [i, p] of v.people.entries())
        text.push(
          `<button class="wv-t in" data-do="mapPick" data-k="seat:${esc(p.id)}" data-of="${esc(p.id)}" style="top:${12 + i * 30}px;left:${right}px;${ink(p)}"><u></u><span class="cut">${esc(p.name)}</span><em>${esc(does(p))}</em></button>`,
        );
    setHtml(
      run,
      `<svg width="${w}" height="${n(H)}" aria-hidden="true"><defs>${defs.join('')}</defs>${paths.join('')}${ties.join('')}</svg>${text.join('')}`,
    );
    css(run, `height:${n(H)}px`);
    root.classList.toggle('large', large);
    root.classList.toggle('tight', small);
    const [kind, id] = v.sel;
    root.classList.toggle('picked', kind === 'seat');
    if (kind === 'seat')
      for (const x of run.querySelectorAll('[data-of]')) x.classList.toggle('me', x.dataset.of.split(' ').includes(id));
    const a = v.asks[0];
    ask.hidden = !a;
    setHtml(ask, a ? question(a) : '');
    const open = Math.min(
      9,
      Math.max(
        v.rooms.filter(r => !r.shut && !r.pair).length,
        ...rows.map(r => new Set([v.rooms[0].id, ...Object.values(r.where)]).size),
      ),
    );
    css(top, `height:${Math.max(large ? 88 : 40, open * 26 + 28)}px`);
    css(rooms, `left:${right}px`);
    for (const p of l) {
      let el = P.get(p.id);
      if (!el) {
        el = node(`<button class="wv-who" data-do="mapPick" data-k="seat:${esc(p.id)}"></button>`);
        P.set(p.id, el);
        heads.append(el);
      }
      if (p.sid) el.dataset.spot = p.sid;
      el.classList.toggle('hot', kind === 'seat' && id === p.id);
      css(el, `width:${B}px`);
    }
    for (const [k, el] of P)
      if (!l.some(p => p.id === k)) {
        el.remove();
        P.delete(k);
      }
    // New rows push the rest down. Who is reading further below keeps their place.
    const grew = high && key ? (rows.find(r => r.k === key.k && r.at === key.at)?.y ?? key.y) - key.y : 0;
    if (grew > 1 && scroll.scrollTop > 8) scroll.scrollTop += grew;
    else if (grew > 1 && !still())
      run.animate([{ transform: `translateY(${-grew}px)` }, { transform: 'none' }], {
        duration: grew > 40 ? 480 : 300,
        easing: EASE,
      });
    moment = '';
    ride(true);
  }
  // The faces are the heads of the ribbons, so each one stays on its own while the ribbons go by, and the rooms beside them are the ones of that moment.
  function ride(settle) {
    due = 0;
    if (!L) return;
    const y = scroll.scrollTop,
      past = y > 24,
      { rows, B } = L,
      row = past ? (rows.findLast(r => r.y >= y) ?? rows[0]) : rows.at(-1);
    css(back, '');
    back.hidden = !past;
    if (past) setHtml(back, `Now${ui['arrow-up']}`);
    for (const [id, el] of P) {
      const x = along(ways[id] ?? { l: [] }, y),
        gone = x === undefined,
        p = id === 'user' ? v.you : v.who(id);
      el.classList.toggle('glide', !!settle && was !== null);
      el.classList.toggle('gone', gone);
      if (!gone) el.style.transform = `translateX(${x.toFixed(2)}px)`;
      setHtml(el, facing(p, B, past));
      const says = id === 'user' ? p.name : past ? p.name : `${p.name}\n${does(p)}`;
      if (el.dataset.tip !== says) {
        el.dataset.tip = says;
        el.setAttribute('aria-label', says);
      }
    }
    was = y;
    const key = `${rows.indexOf(row)} ${past}`;
    if (key === moment) return;
    moment = key;
    const live = v.rooms.filter(r => !r.shut && !r.pair),
      at = past
        ? v.order
            .filter(id => id === v.rooms[0].id || Object.values(row.where).includes(id))
            .slice(0, 9)
            .map(id => v.room(id))
            .filter(Boolean)
        : live;
    setHtml(
      rooms,
      `${past ? `<time>${esc(v.when(row.at))}</time>` : ''}${at
        .map(r => {
          const l = v.people.filter(p => (past ? row.where[p.id] : p.room) === r.id),
            j = v.jobs.filter(j => j.room === r.id);
          return `<button data-do="mapPick" data-k="room:${esc(r.id)}" data-id="${esc(r.id)}" class="wv-room${!past && r.asks.length ? ' ask' : ''}"><u>${r.main ? '<i style="--p:var(--text)"></i>' : ''}${l.map(p => `<i style="${ink(p)}"></i>`).join('')}</u><span class="cut">${esc(r.title)}</span>${j.length && !past ? `<em>${j.filter(j => j.state === 'done').length} of ${j.length}</em>` : ''}</button>`;
        })
        .join('')}`,
    );
  }
  scroll.addEventListener(
    'scroll',
    () => {
      due ||= requestAnimationFrame(() => ride());
      if (v?.run?.more && scroll.scrollTop + scroll.clientHeight > scroll.scrollHeight - 600) api.older();
    },
    { passive: true },
  );
  // The ribbons can be pulled like the time line of the other two: hold them anywhere and drag.
  let hold = null;
  scroll.addEventListener('pointerdown', e => {
    if (e.button || e.pointerType === 'touch' || e.target.closest('.wv-t')) return;
    hold = { y: e.clientY, top: scroll.scrollTop, id: e.pointerId };
  });
  scroll.addEventListener('pointermove', e => {
    if (!hold) return;
    if (!hold.on) {
      if (Math.abs(e.clientY - hold.y) < 4) return;
      hold.on = true;
      scroll.setPointerCapture(hold.id);
      root.classList.add('pulling');
    }
    scroll.scrollTop = hold.top - (e.clientY - hold.y);
  });
  for (const k of ['pointerup', 'pointercancel'])
    scroll.addEventListener(k, () => {
      hold = null;
      root.classList.remove('pulling');
    });
  return {
    draw,
    on(type, e) {
      if (type === 'step' && scroll.scrollTop < 8) hop(P.get(e.by)?.firstChild, 4);
    },
    now: () => scroll.scrollTo({ top: 0, behavior: still() ? 'auto' : 'smooth' }),
    past: () => scroll.scrollTop > 24,
    off() {
      cancelAnimationFrame(due);
    },
  };
}
