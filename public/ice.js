// Putting people on ice for a while and bringing them back: from someone's own menu in one click, or several at once.
import { look, S, $, esc, ui, ib, api, note, menu, show, shut, placePop, face, mark, seat, list } from './core.js';
import { openSettings } from './settings.js';
import { morning, untilSays, iceSays, left, calledOnIce } from './until.js';
const two = n => String(n).padStart(2, '0'),
  local = ms => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
  },
  big = t => t[0].toUpperCase() + t.slice(1);
const here = s => s.away !== 'left',
  awake = () => S.cur.seats.filter(s => !s.muted && here(s)),
  cold = (t = S.cur) => t.seats.filter(s => s.ice);
const TIMES = [
  ['30', '30 minutes', () => Date.now() + 30 * 60_000],
  ['60', '1 hour', () => Date.now() + 60 * 60_000],
  ['morning', '', () => morning()],
  ['open', 'Until I bring them back', () => null],
];
const named = ([k, l]) =>
  k === 'morning'
    ? `Until ${new Date(morning()).toDateString() === new Date().toDateString() ? 'the' : 'tomorrow'} morning`
    : l;
export const iceLeft = s => (s.ice ? (s.ice.until ? `${left(s.ice.until)} left` : 'On ice') : ''),
  iceTip = s => big(iceSays(s.ice));

async function put(ids, until, id = S.cur.id) {
  const names = list(ids.map(i => seat(i)?.name).filter(Boolean));
  try {
    await api(`threads/${id}/ice`, { seats: ids, until: until === null ? null : new Date(until).toISOString() });
    note(
      `${names} ${ids.length === 1 ? 'is' : 'are'} ${iceSays({ until: until === null ? null : new Date(until).toISOString() })}`,
    );
    return true;
  } catch (e) {
    note(e.message);
    return false;
  }
}
async function back(ids, { calm = false, id = S.cur.id } = {}) {
  const names = list(ids.map(i => seat(i)?.name).filter(Boolean));
  if (!calm && names) note(`Bringing ${names} back`);
  try {
    await api(`threads/${id}/ice`, { seats: ids, back: true, ...(calm ? { calm } : {}) });
    if (!calm) note(`${names} ${ids.length === 1 ? 'is' : 'are'} back`);
    return true;
  } catch (e) {
    note(e.message);
    return false;
  }
}

// One person: the four usual times, or a time of your own.
export function iceMenu(at, id, o = {}) {
  const s = seat(id);
  if (!s) return;
  const alone = !s.ice && !awake().some(x => x.id !== id);
  if (alone) return note('Somebody has to stay awake. Bring one back first.');
  menu(
    at,
    [
      { head: s.ice ? `${s.name} is ${iceSays(s.ice)}` : `Put ${s.name} on ice` },
      ...(s.ice
        ? [
            { label: s.ice.out ? 'Try again now' : 'Bring back now', icon: ui.sun, run: () => back([id]) },
            ...(s.ice.out ? [] : ['-', { head: 'Or change until when' }]),
          ]
        : []),
      ...(s.ice?.out ? [] : TIMES).map(([k, label, end]) => ({
        label: named([k, label]),
        sub: k === 'morning' ? big(untilSays(end())) : '',
        on: s.ice && k === 'open' ? !s.ice.until : undefined,
        icon: ui[k === 'open' ? 'snowflake' : k === 'morning' ? 'sun' : 'clock'],
        run: () => put([id], end()),
      })),
      ...(s.ice?.out
        ? []
        : [{ label: 'Pick a time', icon: ui['calendar-clock'], run: () => chill(at, [id], 'pick', o) }]),
      ...(!s.ice && awake().length > 2
        ? ['-', { label: 'Several at once', icon: ui.users, run: () => chill(at, [id], undefined, o) }]
        : []),
    ],
    o,
  );
}

// Several at once, or a time of your own: who, until when, and what happens to what they are doing.
export function chill(at, ids = [], time = look('ice'), o = {}) {
  const f = { who: new Set(ids), time, date: local(morning()), busy: false },
    id = S.cur.id,
    box = show(
      at,
      '<div class="chill"><h4>Put on ice</h4><div class="ch-who" role="group" aria-label="Who"></div><div class="lt"><div class="lt-how"></div></div><p class="ch-say"></p><div class="ends"><button class="btn" data-x="no">Cancel</button><button class="btn main" data-x="go">Put on ice</button></div></div>',
      { cls: 'chillpop', ...o },
    );
  if (!box) return;
  const part = q => box.querySelector(q),
    all = () => S.cur.seats.filter(here),
    lone = () => !awake().some(s => !f.who.has(s.id));
  const draw = () => {
    const at = document.activeElement?.dataset,
      key =
        box.contains(document.activeElement) &&
        (at.w ? `[data-w="${CSS.escape(at.w)}"]` : at.t ? `[data-t="${at.t}"]` : '');
    part('.ch-who').innerHTML = all()
      .map(
        s =>
          `<div class="ch-one">${`<button class="opt" role="checkbox" aria-checked="${f.who.has(s.id)}" data-w="${esc(s.id)}">${face(s, 'tiny')}<span class="grow cut">${esc(s.name)}</span>${s.ice ? `<small>${esc(iceLeft(s))}</small>` : ''}<span class="incl">${ui.check}</span></button>`}${s.ice ? ib('sun', `Bring ${s.name} back`, `data-b="${esc(s.id)}"`) : ''}</div>`,
      )
      .join('');
    part('.lt-how').innerHTML =
      `<div class="lt-chips">${[...TIMES, ['pick', 'Pick a time']].map(([k, l]) => `<button class="chip" data-t="${k}" aria-pressed="${f.time === k}">${named([k, l])}</button>`).join('')}</div>${f.time === 'pick' ? `<input class="field" type="datetime-local" value="${f.date}" min="${local(Date.now())}" aria-label="Until when">` : ''}`;
    if (key) part(key)?.focus();
    say();
    placePop(o.up, o.end);
  };
  const end = () => (f.time === 'pick' ? new Date(f.date).getTime() : TIMES.find(t => t[0] === f.time)[2]()),
    say = () => {
      const e = end(),
        bad = !f.who.size
          ? 'Pick who gets a break.'
          : lone()
            ? 'Somebody has to stay awake. Leave one out.'
            : f.time === 'pick' && !(e > Date.now())
              ? 'That time has passed.'
              : '';
      part('.ch-say').classList.toggle('bad', !!bad && f.who.size > 0);
      part('.ch-say').textContent =
        bad ||
        `${e === null ? 'They stay on ice until you bring them back.' : `They come back by themselves ${/^\d/.test(untilSays(e)) && !/ at /.test(untilSays(e)) ? `at ${untilSays(e)}` : untilSays(e)}.`} What they are doing goes back on the list.`;
      part('[data-x=go]').disabled = !!bad || f.busy;
    };
  draw();
  (ids.length && time === 'pick' ? part('.field') : part('[data-w]'))?.focus({ focusVisible: false });
  box.oninput = e => {
    if (e.target.type === 'datetime-local') {
      f.date = e.target.value;
      say();
    }
  };
  box.onclick = async e => {
    const b = e.target.closest('button');
    if (!b) return;
    const { w, t, b: up, x } = b.dataset;
    if (w) f.who.has(w) ? f.who.delete(w) : f.who.add(w);
    else if (t) f.time = t;
    else if (x === 'no') return shut();
    else if (up) {
      b.disabled = true;
      f.who.delete(up);
      await back([up]);
      if (box.isConnected) setTimeout(() => box.isConnected && draw(), 60);
      return;
    } else if (x === 'go') {
      f.busy = true;
      b.disabled = true;
      if (await put([...f.who], end(), id)) shut();
      f.busy = false;
      if (box.isConnected) say();
      return;
    }
    draw();
  };
}

// Someone on ice is not woken by a mention: you decide. Resolves to true when the message may go out now.
export function askBack(text, at = $('send')) {
  if (S.guest || !S.cur?.seats.some(s => s.ice)) return true;
  const ids = S.cur.dm || (S.side && !awake().length) ? cold().map(s => s.id) : calledOnIce(text, S.cur.seats);
  if (!ids.length) return true;
  const who = ids.map(seat),
    one = who.length === 1,
    same = who.every(s => s.ice.until === who[0].ice.until),
    anchor = at.hidden || !at.offsetWidth ? $('box') : at,
    id = S.cur.id;
  return new Promise(done => {
    const box = show(
      anchor,
      `<div class="wake" role="dialog" aria-label="Bring them back?"><div class="wk-top"><span class="pairfaces">${who.map(s => face(s)).join('')}</span><div class="grow"><b>Bring ${one ? esc(who[0].name) : 'them'} back?</b><p>${esc(one ? `${who[0].name} is ${iceSays(who[0].ice)}.` : `${list(who.map(s => s.name))} are ${same ? iceSays(who[0].ice) : 'on ice'}.`)} If you just send it, they read it when they are back.</p></div></div><div class="ends"><button class="btn plain" data-x="no">Cancel</button><span class="grow"></span><button class="btn" data-x="later">Send anyway</button><button class="btn main" data-x="back">Bring back and send</button></div></div>`,
      { up: true, end: true, cls: 'wakepop' },
    );
    if (!box) return done(false);
    let over = false;
    const fin = v => {
        if (over) return;
        over = true;
        gone.disconnect();
        done(v);
      },
      gone = new MutationObserver(() => {
        if (!box.isConnected) fin(false);
      });
    gone.observe(document.body, { childList: true });
    box.onkeydown = e => {
      if (e.repeat && e.key === 'Enter') e.preventDefault();
    };
    box.onclick = async e => {
      const x = e.target.closest('[data-x]')?.dataset.x;
      if (!x) return;
      if (x === 'back') {
        e.target.closest('button').disabled = true;
        if (!(await back(ids, { calm: true, id }))) return shut();
        fin(true);
      } else fin(x === 'later');
      shut();
    };
    box.querySelector('.main').focus({ focusVisible: false });
  });
}

// The faces next to the message box: who listens, who is on ice.
export const facesMenu = (b, mute) => {
  const c = cold(),
    l = S.cur.seats.filter(s => !s.ice);
  menu(
    b,
    [
      { head: 'Listening' },
      ...l.map(s => ({ label: s.name, icon: mark(s), toggle: !s.muted, run: on => mute(s, on) })),
      ...(c.length
        ? [
            '-',
            { head: 'On ice' },
            ...c.map(s => ({
              label: s.name,
              icon: mark(s),
              ...(s.ice.out ? { sub: iceTip(s) } : { key: esc(iceLeft(s)) }),
              run: () => iceMenu(b, s.id, { up: true, end: true }),
            })),
          ]
        : []),
      ...(l.length > 1
        ? [
            '-',
            { label: 'Put on ice', icon: ui.snowflake, run: () => chill(b, [], undefined, { up: true, end: true }) },
          ]
        : []),
    ],
    { up: true, end: true },
  );
};
// Their own line on the meter of what they run on. Everybody on that AI has one too, under AI accounts.
const AT = [10, 20, 30, 40, 50, 60, 70, 80, 90];
const own = s => {
  const u = S.usage?.[s.provider],
    l = u?.limits?.filter(l => !l.label.includes(', ')),
    m = ['This month', 'This week', '5-hour limit']
      .map(x => l?.find(y => y.label === x))
      .find(x => x && x.used !== undefined);
  return m
    ? [
        {
          label: 'Budget',
          sub: s.cap ? `Stops when ${m.label.toLowerCase()} is at ${s.cap}%` : 'Stops them at a line you choose',
          icon: ui.gauge,
          run: () =>
            menu($('here'), [
              { head: `${m.label}, ${m.used}% used now` },
              { label: 'No budget of their own', on: !s.cap, run: () => cap(s, null) },
              ...AT.filter(n => n > m.used || n === s.cap).map(n => ({
                label: `Stop at ${n}%`,
                on: s.cap === n,
                run: () => cap(s, n),
              })),
            ]),
        },
      ]
    : [];
};
const cap = (s, at) =>
  api('budgets', { thread: S.cur.id, seat: s.id, at }).then(
    u => {
      S.usage = u;
      note(at ? `${s.name} goes on ice at ${at}%.` : `${s.name} has no budget of their own now.`);
    },
    x => note(x.message),
  );
export const iceItems = s => [...calm(s), ...own(s)];
const calm = s =>
  s.ice?.budget && !s.ice.out
    ? [{ label: 'At your budget', sub: iceTip(s), icon: ui.snowflake, run: () => openSettings('link') }]
    : s.ice
      ? [
          { label: s.ice.out ? 'Try again now' : 'Bring back', sub: iceTip(s), icon: ui.sun, run: () => back([s.id]) },
          ...(s.ice.out ? [] : [{ label: 'Change until when', icon: ui.clock, run: () => iceMenu($('here'), s.id) }]),
        ]
      : S.cur.seats.some(x => x.id !== s.id && !x.muted && here(x))
        ? [
            {
              label: 'Put on ice',
              sub: 'Stays here, does nothing, costs nothing',
              icon: ui.snowflake,
              run: () => iceMenu($('here'), s.id),
            },
          ]
        : [];
export const ICE = {
  ice: b => iceMenu(b, b.dataset.id, b.closest('#title, #room') ? { end: true } : {}),
  thaw: b => back([b.dataset.id]),
  chill: b => chill(b, [], undefined, { end: true }),
};
export const iceActions = () =>
  S.cur?.dm
    ? []
    : [
        ...(S.cur && awake().length > 1
          ? [
              [
                'Put someone on ice',
                'snowflake',
                () => chill($('faces').offsetWidth ? $('faces') : $('box'), [], undefined, { up: true, end: true }),
              ],
            ]
          : []),
        ...(S.cur ? cold().map(s => [`Bring ${s.name} back`, 'sun', () => back([s.id])]) : []),
      ];
