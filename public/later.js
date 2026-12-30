// Doing something later or over and over: a small form under the message box, and what is planned on the board.
import { placePop, S, esc, ui, ib, act, note, menu, show, shut, group, segs, face, api } from './core.js';
const two = n => String(n).padStart(2, '0'),
  stamp = d =>
    `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
const day = (n, h) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    d.setHours(h, 0, 0, 0);
    return d;
  },
  today = d => d.toDateString() === new Date().toDateString();
export const whenOf = ms => {
  const d = new Date(ms),
    t = `${two(d.getHours())}:${two(d.getMinutes())}`;
  return today(d)
    ? `Today ${t}`
    : d.toDateString() === day(1, 0).toDateString()
      ? `Tomorrow ${t}`
      : `${d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })} ${t}`;
};
const ONCE = () => [
    ['30m', 'In 30 minutes', { in: '30m' }],
    ['2h', 'In 2 hours', { in: '2h' }],
    ...(new Date().getHours() < 20 ? [['eve', 'Tonight 20:00', { at: stamp(day(0, 20)) }]] : []),
    ['tom', 'Tomorrow 09:00', { at: stamp(day(1, 9)) }],
    ['pick', 'Pick a time'],
  ],
  OFTEN = [
    ['hour', 'Every hour'],
    ['day', 'Every day'],
    ['weekdays', 'Weekdays'],
    ['week', 'Every week'],
  ];
const WEEK = [
    ['mon', 'M'],
    ['tue', 'T'],
    ['wed', 'W'],
    ['thu', 'T'],
    ['fri', 'F'],
    ['sat', 'S'],
    ['sun', 'S'],
  ],
  LONG = {
    mon: 'Monday',
    tue: 'Tuesday',
    wed: 'Wednesday',
    thu: 'Thursday',
    fri: 'Friday',
    sat: 'Saturday',
    sun: 'Sunday',
  };
export function plan(at, text = '', used = () => {}) {
  const f = {
      kind: 'once',
      once: 'tom',
      often: 'weekdays',
      time: '09:00',
      date: stamp(day(1, 9)).replace(' ', 'T'),
      days: new Set(['mon']),
      who: '',
      busy: false,
    },
    id = S.cur.id;
  const box = show(
    at,
    `<div class="lt"><textarea class="field" rows="3" placeholder="What should happen then?" aria-label="What should happen then"></textarea><div class="lt-how"></div><div class="lt-ends"><button class="pick" data-p="who"></button><span class="grow"></span><button class="btn main" data-p="add">Plan it</button></div></div>`,
    { up: true, cls: 'lt-pop' },
  );
  if (!box) return;
  const area = box.querySelector('textarea'),
    chip = (k, l, on, p) => `<button class="chip" data-p="${p}" data-v="${k}" aria-pressed="${on}">${l}</button>`;
  area.value = text;
  area.focus();
  const draw = () => {
    box.querySelector('.lt-how').innerHTML = `${segs('', f.kind, [
      ['once', 'Once'],
      ['often', 'Again and again'],
    ]).replaceAll('data-do=""', 'data-p="kind"')}<div class="lt-chips">${
      f.kind === 'once'
        ? ONCE()
            .map(([k, l]) => chip(k, l, f.once === k, 'once'))
            .join('')
        : OFTEN.map(([k, l]) => chip(k, l, f.often === k, 'often')).join('')
    }</div>${f.kind === 'once' && f.once === 'pick' ? `<input class="field" type="datetime-local" value="${f.date}" min="${stamp(new Date()).replace(' ', 'T')}" aria-label="Date and time">` : ''}${f.kind === 'often' && f.often !== 'hour' ? `<div class="lt-at">${f.often === 'week' ? `<div class="lt-days">${WEEK.map(([k, l]) => `<button data-p="dayof" data-v="${k}" aria-pressed="${f.days.has(k)}" aria-label="${LONG[k]}">${l}</button>`).join('')}</div>` : ''}<input class="field" type="time" value="${f.time}" aria-label="Time"></div>` : ''}`;
    const s = S.cur.seats.find(s => s.id === f.who);
    box.querySelector('[data-p=who]').innerHTML =
      `${s ? face(s, 'small') : ui.users}<span class="cut">${s ? esc(s.name) : 'Everyone'}</span>`;
    placePop(true, false);
  };
  draw();
  box.oninput = e => {
    if (e.target.type === 'time') f.time = e.target.value;
    if (e.target.type === 'datetime-local') f.date = e.target.value;
  };
  box.onclick = async e => {
    const b = e.target.closest('[data-p]');
    if (!b) return;
    const { p, v } = b.dataset;
    if (p === 'kind') f.kind = v;
    else if (p === 'once') f.once = v;
    else if (p === 'often') f.often = v;
    else if (p === 'dayof') {
      f.days.has(v) && f.days.size > 1 ? f.days.delete(v) : f.days.add(v);
    } else if (p === 'who') {
      const l = [{ id: '' }, ...S.cur.seats.filter(s => !s.away)];
      f.who = l[(l.findIndex(s => s.id === f.who) + 1) % l.length].id;
    } else if (p === 'add') {
      if (f.busy) return;
      if (!area.value.trim()) {
        area.focus();
        return note('Write what should happen.');
      }
      f.busy = true;
      b.disabled = true;
      const when =
        f.kind === 'once'
          ? f.once === 'pick'
            ? { at: f.date.replace('T', ' ') }
            : (ONCE().find(x => x[0] === f.once)?.[2] ?? { in: '2h' })
          : { every: f.often === 'hour' ? '1h' : `${f.often === 'week' ? [...f.days].join() : f.often} ${f.time}` };
      try {
        const r = await api(`threads/${id}/later`, {
          do: 'add',
          text: area.value.trim(),
          ...when,
          ...(f.who ? { who: f.who } : {}),
        });
        shut();
        used();
        note(`Planned: ${whenOf(r.next)}`);
      } catch (x) {
        f.busy = false;
        b.disabled = false;
        note(x.message);
      }
      return;
    }
    draw();
  };
}
const row = p => {
  const s = p.who && S.cur.seats.find(s => s.id === p.who);
  return `<div class="lt-row${p.missed ? ' missed' : ''}">${s ? face(s, 'small') : `<span class="pic">${ui['calendar-clock']}</span>`}<span class="grow"><b>${esc(p.text)}</b><small>${p.missed ? `Missed ${whenOf(p.next)}` : p.says ? `${esc(p.says)}, next ${whenOf(p.next).replace(/^T/, 't')}` : whenOf(p.next)}${p.by === 'user' ? '' : `, ${esc(s ? s.name : 'someone')}’s own plan`}</small></span>${ib('ellipsis', 'More', `data-do="planMore" data-id="${p.id}"`, 'sm')}</div>`;
};
export const plansGroup = () => {
  const l = (S.cur.later ?? []).toSorted((a, b) => a.next - b.next);
  return S.guest ? '' : group('Planned', l.map(row).join(''), { n: l.length });
};
export const LATER = {
  planMore: b => {
    const id = b.dataset.id,
      p = S.cur.later?.find(p => p.id === id);
    if (!p) return;
    menu(
      b,
      [
        { label: 'Do it now', icon: ui.play ?? ui['arrow-up'], run: () => act('later', { do: 'now', id }) },
        { label: p.every ? 'Stop doing this' : 'Take it off', icon: ui.x, run: () => act('later', { do: 'drop', id }) },
      ],
      { end: true },
    );
  },
};
