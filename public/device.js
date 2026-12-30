// A simulator or phone, live in the Preview tab: what it shows, in a frame like its own, to use with the mouse and the keyboard; a quiet row of tools; who is at work on it and where; what the app says; what lies where on the screen; and comments on a spot, which reach the models like those on any other picture.
import {
  S,
  api,
  calm,
  colorOf,
  esc,
  face,
  ib,
  loader,
  menu,
  node,
  note,
  person,
  seat,
  setHtml,
  show,
  shut,
  store,
  ui,
} from './core.js';
import { marks } from './marks.js';
import { Screen } from './screen.js';

const svg = d =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`,
  // Drawn by Lucide, like all the others (THIRD_PARTY_NOTICES.md).
  OWN = {
    home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .7-1.5l7-6a2 2 0 0 1 2.6 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    turn: '<rect width="10" height="16" x="3" y="5" rx="2"/><path d="M14 2.5a7.5 7.5 0 0 1 7.5 7.5"/><path d="m19 8 2.5 2.500L24 8" /><path d="M16.5 21H19a2 2 0 0 0 2-2v-4"/>',
    camera:
      '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3"/>',
    film: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5" fill="currentColor"/>',
    stop: '<circle cx="12" cy="12" r="9"/><rect x="9" y="9" width="6" height="6" rx="1" fill="currentColor"/>',
    inspect:
      '<path d="M12.034 12.681a.498.498 0 0 1 .647-.647l9 3.500a.5.5 0 0 1-.033.943l-3.444 1.068a1 1 0 0 0-.660.66l-1.067 3.443a.5.5 0 0 1-.943.033z"/><path d="M21 11V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h6"/>',
    text: '<path d="m3 16 4-10 4 10"/><path d="M4.4 13h5.2"/><path d="m14 16 3-7 3 7"/><path d="M15 14h4"/><path d="M3 20h18"/>',
    place:
      '<path d="M20 10c0 5-5.5 10.2-7.4 11.800a1 1 0 0 1-1.2 0C9.5 20.2 4 15 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
    power: '<path d="M12 2v10"/><path d="M18.4 6.600a9 9 0 1 1-12.8 0"/>',
    point: '<path d="M4 4l7.5 16 2.3-6.200L20 11.500z" fill="currentColor" stroke="#fff" stroke-width="1.5"/>',
  },
  icon = k => (OWN[k] ? svg(OWN[k]) : ui[k]),
  tool = (k, tip, on, more = '') =>
    `<button class="ib sm" data-dv="${k}" data-tip="${esc(tip)}" aria-label="${esc(tip)}"${on === undefined ? '' : ` aria-pressed="${!!on}"`}${more}>${icon(k === 'film' && on ? 'stop' : k)}</button>`;
const TEXTS = { small: 'Small', large: 'Normal', 'extra-extra-large': 'Large', 'accessibility-large': 'Largest' },
  PLACES = [
    ['San Francisco', 37.7749, -122.4194],
    ['New York', 40.7128, -74.006],
    ['London', 51.5072, -0.1276],
    ['Berlin', 52.52, 13.405],
    ['Bengaluru', 12.9716, 77.5946],
    ['Tokyo', 35.6762, 139.6503],
  ],
  MAY = {
    ios: ['photos', 'location', 'microphone', 'contacts', 'calendar', 'reminders', 'motion'],
    android: ['camera', 'microphone', 'location', 'contacts', 'calendar', 'photos', 'notifications'],
  },
  HOME_APP = 'com.apple.springboard',
  AWAY = 12_000; // somebody who did nothing for so long is not at work on it any more

let known = { devices: [], pick: '', live: '', app: '' };
/** Which there are, which one fits this thread (`pick`), and on which one its app runs now (`live`). */
export async function devices() {
  known = await api(`devices?thread=${encodeURIComponent(S.cur?.id ?? '')}`);
  return known;
}
const styles = () => {
  if (document.querySelector('link[href="/device.css"]')) return;
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/device.css' }));
};
const post = (id, what, more = {}) => api('devices', { id, do: what, thread: S.cur?.id, ...more }),
  tries = f =>
    f().catch(e => {
      note(e.message);
    });
const kindOf = d => (d.type === 'tablet' ? 'tablet' : d.type === 'tv' ? 'monitor' : 'smartphone');
/** The devices as lines of a menu: what is on comes first, then what fits this project. The rest is one step away when `b`, the button of the menu, is given: a Mac can have fifty. */
export function deviceLines(list, on, run, b) {
  const row = d => ({
      label: d.name,
      sub: `${d.os}${d.state === 'starting' ? ', starting' : ''}`,
      icon: ui[kindOf(d)],
      on: d.id === on,
      run: () => run(d),
    }),
    live = list.filter(d => d.state !== 'off'),
    own = list.filter(d => d.state === 'off' && d.id === known.pick),
    // Those with a plain name before the ones made for another project.
    rest = list
      .filter(d => !live.includes(d) && !own.includes(d))
      .sort((x, y) => PLAIN.test(y.name) - PLAIN.test(x.name)),
    near = b && rest.length > 5 ? [] : rest,
    part = (head, l) => (l.length ? [{ head }, ...l.map(row)] : []);
  return [
    ...part('On now', live),
    ...part(live.length ? 'For this project' : 'Devices', own),
    ...part(live.length || own.length ? 'Off' : 'Devices', near),
    ...(near.length < rest.length
      ? [{ label: 'Another device', icon: ui.smartphone, run: () => menu(b, part('Off', rest)) }]
      : []),
  ];
}
const PLAIN = /^(iPhone|iPad|Pixel|Medium|Small)\b/;

/** One device in its frame. */
class Unit {
  constructor(view, d) {
    this.view = view;
    this.d = d;
    this.el = node(
      `<figure class="dv-unit" data-type="${d.type}" data-kind="${d.kind}"><div class="dv-body"><button class="dv-key dv-up" data-key="up" aria-label="Volume up" tabindex="-1"></button><button class="dv-key dv-down" data-key="down" aria-label="Volume down" tabindex="-1"></button><button class="dv-key dv-lock" data-key="lock" aria-label="Lock" tabindex="-1"></button><div class="dv-glass"><canvas></canvas><div class="dv-touch"></div><textarea class="dv-keys" aria-label="Keys for ${esc(d.name)}" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea><div class="dv-over"></div><div class="dv-wait"></div></div></div><figcaption><b>${esc(d.name)}</b><span>${esc(d.os)}</span></figcaption></figure>`,
    );
    const q = s => this.el.querySelector(s);
    Object.assign(this, {
      body: q('.dv-body'),
      glass: q('.dv-glass'),
      over: q('.dv-over'),
      wait: q('.dv-wait'),
      touch: q('.dv-touch'),
      keys: q('.dv-keys'),
    });
    this.shape =
      d.type === 'tablet' ? { w: 1640, h: 2360 } : d.type === 'tv' ? { w: 1920, h: 1080 } : { w: 1206, h: 2622 };
    this.screen = new Screen({ id: d.id, android: d.kind === 'android', canvas: q('canvas'), on: x => this.heard(x) });
    this.screen.listen(this.touch, this.keys, () => this.on && this.view.mode === 'use');
    this.el.addEventListener('pointerdown', () => view.pick(this), true);
    this.el.addEventListener('click', e => {
      const k = e.target.closest('.dv-key')?.dataset.key;
      if (k) tries(() => post(d.id, 'move', { what: 'press', to: k }));
      if (e.target.closest('[data-start]')) this.start();
    });
    if (d.state === 'on') this.open();
    else if (d.state === 'starting') this.start();
    else this.off();
  }
  get on() {
    return this.state === 'on';
  }
  say(state, html) {
    this.state = state;
    this.el.dataset.state = state;
    setHtml(this.wait, html);
    this.view.draw();
  }
  off(why = '') {
    this.wheel = null;
    this.hand?.remove();
    this.hand = null;
    this.screen.rest();
    this.screen.frames = 0;
    this.say(
      'off',
      `${why ? `<p>${esc(why)}</p>` : ''}<button class="dv-start" data-start>${icon('power')}<span>${why ? 'Try again' : 'Start'}</span></button>`,
    );
  }
  async start() {
    this.say('starting', loader(`Starting ${esc(this.d.name)}`));
    try {
      await post(this.d.id, 'boot');
      if (!this.gone) this.open();
    } catch (e) {
      if (!this.gone) this.off(e.message);
    }
  }
  open() {
    this.say('opening', loader('Opening the screen'));
    this.screen.open();
  }
  heard(x) {
    if (this.gone) return;
    if (x.shape) {
      this.shape = x.shape;
      this.view.lay();
    }
    if (x.first) {
      this.say('on', '');
      this.view.look(this);
    }
    if (x.state === 'off') this.off();
    if (x.trouble) this.off(x.trouble);
    if (x.cut !== undefined && this.state !== 'off') {
      // The line went away: Huddl started again, or the device was turned off. It says which when it is asked again.
      clearTimeout(this.again);
      this.again = setTimeout(async () => {
        const now = (await devices().catch(() => null))?.devices.find(d => d.id === this.d.id);
        if (this.gone) return;
        if (!now || now.state === 'on') this.open();
        else this.off(x.cut);
      }, 1200);
    }
    if (x.wheel !== undefined) this.drive(x.wheel);
    if (x.held !== undefined) {
      this.held = x.held;
      this.view.who();
    }
    if (x.rec !== undefined) {
      this.rec = x.rec ? (this.rec ?? Date.now()) : null;
      this.view.draw();
    }
    if (x.app) {
      this.app = x.app;
      this.view.logs?.about(this);
    }
    if (x.log) this.view.logs?.add(this, x.log);
    if (x.crash) this.view.crashed(x.crash);
  }
  /** Whoever is at work, at the spot they press. */
  drive(w) {
    clearTimeout(this.left);
    this.wheel = w;
    if (w) this.left = setTimeout(() => this.drive(null), Math.max(1000, AWAY));
    this.view.who();
    if (!w) {
      this.hand?.classList.add('dv-away');
      return;
    }
    if (w.x === null || w.x === undefined) return;
    if (!this.hand) {
      this.hand = node('<div class="dv-hand"><i></i><span></span></div>');
      this.over.append(this.hand);
    }
    const s = who(w);
    this.hand.style.setProperty('--c', s ? colorOf(s.id) : 'var(--accent)');
    setHtml(this.hand.lastElementChild, `${OWNED}${s ? face(s, 'tiny') : ''}`);
    this.hand.classList.remove('dv-away');
    Object.assign(this.hand.style, { left: `${w.x * 100}%`, top: `${w.y * 100}%` });
    const ring = this.hand.firstElementChild;
    if (!calm())
      ring.animate(
        [
          { transform: 'scale(0.3)', opacity: 0.9 },
          { transform: 'scale(1.5)', opacity: 0 },
        ],
        { duration: 520, delay: 180, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
  }
  close() {
    this.gone = true;
    clearTimeout(this.again);
    clearTimeout(this.left);
    this.screen.close();
    this.el.remove();
  }
}
const OWNED = svg(OWN.point),
  who = w => seat(w.by) ?? person(w.by) ?? null;

class View {
  constructor(box, bar, id) {
    Object.assign(this, { box, bar, units: [], mode: 'use' });
    this.el = node(
      '<div class="dv"><div class="dv-stage"></div><div class="dv-who" role="status"></div><div class="dv-low"></div></div>',
    );
    this.stage = this.el.firstElementChild;
    this.low = this.el.lastElementChild;
    box.replaceChildren(this.el);
    this.size = new ResizeObserver(() => requestAnimationFrame(() => !this.gone && this.lay()));
    this.size.observe(this.stage);
    // Behind another panel nobody sees it, so nothing is sent.
    this.sight = new IntersectionObserver(l => {
      this.away = !l.at(-1).isIntersecting;
      for (const u of this.units)
        if (this.away) u.screen.rest();
        else if (['on', 'opening'].includes(u.state)) u.screen.open();
    });
    this.sight.observe(this.el);
    this.press = e => {
      const b = e.target.closest('[data-dv]');
      if (b && !b.disabled) this.do(b.dataset.dv, b);
    };
    bar.addEventListener('click', this.press);
    this.el.addEventListener('click', this.press);
    this.escape = e => {
      if (e.key !== 'Escape' || this.mode === 'use' || this.layer?.writing()) return;
      e.stopPropagation();
      this.turnTo('use');
    };
    this.el.addEventListener('keydown', this.escape);
    this.clock = setInterval(() => this.units.some(u => u.rec) && this.draw(), 1000);
    this.begin(id);
  }
  async begin(id) {
    if (!known.devices.some(d => d.id === id)) await tries(devices);
    if (this.gone) return;
    const d = known.devices.find(d => d.id === id);
    if (!d) {
      this.stage.innerHTML = `<div class="empty">${ui.smartphone}<b>This device is not here any more</b></div>`;
      return;
    }
    this.add(d);
  }
  add(d) {
    const u = new Unit(this, d);
    this.units.push(u);
    this.stage.append(u.el);
    this.pick(u);
    this.lay();
  }
  pick(u) {
    if (this.now === u) return;
    this.now = u;
    for (const x of this.units) x.el.classList.toggle('dv-now', x === u && this.units.length > 1);
    if (this.mode !== 'use') this.turnTo('use');
    this.draw();
    this.who();
    if (u.on) this.look(u);
  }
  /** As large as fits, all of them as tall as each other would look side by side on a desk. */
  lay() {
    const l = this.units,
      [W, H] = [this.stage.clientWidth - 40, this.stage.clientHeight - 62];
    if (!l.length || W < 40 || H < 40) return;
    const gap = 28 * (l.length - 1),
      // the frame around the glass, as a share of the shorter side of the glass
      rim = u => (u.d.type === 'tv' ? 0.012 : u.d.type === 'tablet' ? 0.045 : 0.04),
      full = u => {
        const e = rim(u) * 2 * Math.min(u.shape.w, u.shape.h),
          k = u.d.type === 'tablet' ? 1.45 : 1; // a tablet is the larger of the two
        return [
          ((u.shape.w + e) / Math.max(u.shape.w, u.shape.h)) * k,
          ((u.shape.h + e) / Math.max(u.shape.w, u.shape.h)) * k,
        ];
      },
      sizes = l.map(full),
      k = Math.min((W - gap) / sizes.reduce((n, s) => n + s[0], 0), H / Math.max(...sizes.map(s => s[1])), 900);
    for (const [i, u] of l.entries()) {
      const wide = (sizes[i][0] * k) / (u.shape.w + rim(u) * 2 * Math.min(u.shape.w, u.shape.h)),
        [w, h] = [Math.floor(u.shape.w * wide), Math.floor(u.shape.h * wide)],
        short = Math.min(w, h),
        old = u.d.type === 'phone' && Math.max(w, h) / short < 1.9; // one with a round button below the glass
      Object.assign(u.glass.style, { width: `${w}px`, height: `${h}px` });
      u.body.style.setProperty('--rim', `${Math.max(3, rim(u) * short)}px`);
      u.body.style.setProperty(
        '--round',
        `${u.d.type === 'tv' ? 4 : old ? 3 : u.d.type === 'tablet' ? short * 0.035 : short * (u.d.kind === 'android' ? 0.085 : 0.14)}px`,
      );
      u.body.dataset.flat = u.shape.w > u.shape.h;
    }
    this.layer?.place();
    if (this.tight !== (this.bar.parentElement?.clientWidth ?? 999) < 480) this.draw();
  }
  /** How it is set, asked for once when it opens. */
  async look(u) {
    const s = await api(`devices/state?id=${encodeURIComponent(u.d.id)}`).catch(() => null);
    if (!s || u.gone) return;
    u.set = s;
    u.app = s.app || u.app;
    this.draw();
  }

  /* ---------- the tools ---------- */
  draw() {
    const u = this.now;
    if (!u) return setHtml(this.bar, '');
    const sec = u.rec ? Math.floor((Date.now() - u.rec) / 1000) : 0,
      off = u.on ? '' : ' disabled',
      mode = this.mode;
    // In a narrow panel the name of the device needs the room more. What gives way is under More.
    this.tight = (this.bar.parentElement?.clientWidth ?? 999) < 480;
    const wide = html => (this.tight ? '' : html),
      dark = u.set?.look === 'dark';
    setHtml(
      this.bar,
      `<div class="dv-tools">${tool('home', 'Home', undefined, off)}${wide(tool('turn', 'Turn it', undefined, off))}${this.tight && u.rec ? '' : tool(dark ? 'sun' : 'moon', dark ? 'Light mode' : 'Dark mode', undefined, off)}${wide(`${tool('text', 'Text size', undefined, off)}<i></i>`)}${tool('camera', 'Keep a picture', undefined, off)}${this.tight && !u.rec ? '' : tool('film', u.rec ? 'Stop filming' : 'Film it', !!u.rec, off)}${u.rec ? `<span class="dv-rec">${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}</span>` : ''}${wide('<i></i>')}${tool('inspect', 'See what is where', mode === 'inspect', off)}${tool('message-square-plus', 'Comment on a spot', mode === 'comment', off)}${tool('terminal', 'What the app says', !!this.logs, off)}${tool('ellipsis', 'More')}</div>`,
    );
  }
  do(k, b) {
    const u = this.now;
    if (!u) return;
    const id = u.d.id,
      all = (what, to) => Promise.all(this.units.filter(x => x.on).map(x => post(x.d.id, 'change', { what, to })));
    if (k === 'home') return tries(() => post(id, 'move', { what: 'press', to: 'home' }));
    if (k === 'back') return tries(() => post(id, 'move', { what: 'press', to: 'back' }));
    if (k === 'turn') return tries(() => post(id, 'change', { what: 'turn', to: 'next' }));
    if (k === 'moon' || k === 'sun') {
      const to = k === 'moon' ? 'dark' : 'light';
      for (const x of this.units) if (x.set) x.set.look = to;
      this.draw();
      return tries(() => all('look', to));
    }
    if (k === 'text')
      return menu(
        b,
        (u.set?.sizes ?? Object.keys(TEXTS)).map(s => ({
          label: TEXTS[s] ?? s,
          on: u.set?.text === s,
          run: () => {
            for (const x of this.units) if (x.set) x.set.text = s;
            tries(() => all('text', s));
          },
        })),
      );
    if (k === 'camera') return this.keep(u);
    if (k === 'film') return this.film(u);
    if (k === 'inspect' || k === 'message-square-plus') {
      const to = k === 'inspect' ? 'inspect' : 'comment';
      return this.turnTo(this.mode === to ? 'use' : to);
    }
    if (k === 'terminal') return this.toggleLogs();
    if (k === 'ellipsis') return this.more(b, u);
    if (k === 'take') return tries(() => post(id, u.held ? 'give' : 'take'));
  }
  async keep(u) {
    if (!calm()) u.over.append(this.flash());
    await tries(async () => {
      await post(u.d.id, 'keep');
      note('Kept, on the canvas too', {
        label: 'Show',
        run: () => document.querySelector('#tabs [data-v=canvas]')?.click(),
      });
    });
  }
  flash() {
    const f = node('<div class="dv-flash"></div>');
    f.addEventListener('animationend', () => f.remove());
    return f;
  }
  film(u) {
    const on = !u.rec;
    return tries(async () => {
      await post(u.d.id, 'film', { on });
      if (!on)
        note('The film is in Files', {
          label: 'Show',
          run: () => document.querySelector('#tabs [data-v=files]')?.click(),
        });
    });
  }
  more(b, u) {
    const id = u.d.id,
      ios = u.d.kind === 'ios',
      app = u.app && u.app !== HOME_APP ? u.app : '',
      two = this.units.length > 1;
    menu(
      b,
      [
        ...(u.on
          ? [
              ...(this.tight
                ? [
                    { label: 'Turn it', icon: icon('turn'), run: () => this.do('turn', b) },
                    { label: 'Text size', icon: icon('text'), run: () => this.do('text', b) },
                    ...(u.rec ? [] : [{ label: 'Film it', icon: icon('film'), run: () => this.do('film', b) }]),
                    '-',
                  ]
                : []),
              { label: 'Open an app', icon: ui['app-window'], run: () => this.apps(b, u) },
              { label: 'Open a link', icon: ui.link, run: () => this.link(b, u) },
              ...(app
                ? [
                    {
                      label: 'Open it afresh',
                      sub: app,
                      icon: ui['rotate-cw'],
                      run: () => tries(() => post(id, 'open', { app })),
                    },
                    { label: 'Permissions', icon: ui.lock, run: () => this.may(b, u, app) },
                    ...(ios
                      ? [{ label: 'Send it a notification', icon: ui.bell, run: () => this.push(b, u, app) }]
                      : []),
                    {
                      label: 'Clear what it kept',
                      sub: 'As if it was just installed',
                      icon: ui['trash-2'],
                      bad: true,
                      run: () =>
                        tries(async () => {
                          await post(id, 'move', { what: 'reset', to: app });
                          await post(id, 'open', { app });
                        }),
                    },
                  ]
                : []),
              '-',
              { label: 'Location', icon: icon('place'), run: () => this.place(b, u) },
              {
                label: 'Tidy status bar',
                icon: ui.sparkles,
                toggle: !!u.tidy,
                run: on => {
                  u.tidy = on;
                  tries(() => post(id, 'change', { what: 'bar', to: on }));
                },
              },
              ...(ios
                ? [
                    {
                      label: 'Warn of low memory',
                      icon: ui['circle-alert'],
                      run: () => tries(() => post(id, 'change', { what: 'memory' })),
                    },
                  ]
                : []),
              ...(ios ? [] : [{ label: 'Back', icon: ui['arrow-left'], run: () => this.do('back') }]),
            ]
          : []),
        ...(u.on ? ['-'] : []),
        two
          ? { label: 'Show only one', icon: ui['columns-2'], run: () => this.alone(u) }
          : { label: 'A second one beside it', icon: ui['columns-2'], run: () => this.beside(b) },
        ...(u.on ? [{ label: 'Turn it off', icon: icon('power'), run: () => tries(() => post(id, 'off')) }] : []),
      ],
      { end: true },
    );
  }
  alone(u) {
    for (const x of this.units.filter(x => x !== u)) x.close();
    this.units = [u];
    u.el.classList.remove('dv-now');
    this.lay();
    this.draw();
  }
  async beside(b) {
    await tries(devices);
    menu(
      b,
      deviceLines(
        known.devices.filter(d => !this.units.some(u => u.d.id === d.id)),
        '',
        d => this.add(d),
      ),
      { end: true },
    );
  }
  form(b, html, go) {
    const p = show(b, `<form class="dv-form">${html}</form>`, { end: true });
    if (!p) return null;
    const f = p.firstElementChild;
    f.querySelector('input')?.focus();
    f.onsubmit = e => {
      e.preventDefault();
      go(f);
    };
    return f;
  }
  link(b, u) {
    const f = this.form(
      b,
      `<input class="field" name="url" placeholder="shop://cart or https://" aria-label="Link" value="${esc(store.dvLink ?? '')}" autocomplete="off" spellcheck="false"><button class="btn main sm">Open</button>`,
      f => {
        const url = f.url.value.trim();
        if (!url) return;
        store.dvLink = url;
        shut();
        tries(() => post(u.d.id, 'link', { url }));
      },
    );
    f?.url.select();
  }
  push(b, u, app) {
    this.form(
      b,
      '<input class="field" name="title" placeholder="Title" aria-label="Title" autocomplete="off"><input class="field" name="text" placeholder="Text" aria-label="Text" autocomplete="off"><button class="btn main sm">Send</button>',
      f => {
        shut();
        tries(() => post(u.d.id, 'push', { app, title: f.title.value || 'Hello', text: f.text.value }));
      },
    )?.classList.add('dv-tall');
  }
  place(b, u) {
    const go = to => {
      shut();
      u.place = to ? `${to.lat}, ${to.lng}` : '';
      tries(() => post(u.d.id, 'change', { what: 'place', to }));
    };
    const f = this.form(
      b,
      `<div class="dv-pair"><input class="field" name="at" placeholder="48.85, 2.35" aria-label="Latitude and longitude" value="${esc(u.place ?? '')}" autocomplete="off"><button class="btn main sm">Go</button></div>${PLACES.map(([n, a, o]) => `<button type="button" class="opt" data-at="${a},${o}">${n}</button>`).join('')}${u.d.kind === 'ios' ? '<hr><button type="button" class="opt" data-at="">No place</button>' : ''}`,
      f => {
        const [lat, lng] = f.at.value.split(',').map(Number);
        if (Number.isFinite(lat) && Number.isFinite(lng)) go({ lat, lng });
      },
    );
    f?.classList.add('dv-tall');
    f?.addEventListener('click', e => {
      const o = e.target.closest('.opt');
      if (!o) return;
      const [lat, lng] = o.dataset.at.split(',').map(Number);
      go(o.dataset.at ? { lat, lng } : null);
    });
  }
  may(b, u, app) {
    const f = this.form(
      b,
      MAY[u.d.kind]
        .map(
          m =>
            `<div class="dv-line"><span>${m[0].toUpperCase()}${m.slice(1)}</span><div class="seg" role="group" data-m="${m}">${[
              ['yes', 'Yes'],
              ['no', 'No'],
              ...(u.d.kind === 'ios' ? [['ask', 'Ask']] : []),
            ]
              .map(
                ([k, l]) =>
                  `<button type="button" data-how="${k}" aria-pressed="${u.may?.[`${app} ${m}`] === k}">${l}</button>`,
              )
              .join('')}</div></div>`,
        )
        .join(''),
      () => {},
    );
    f?.classList.add('dv-tall');
    f?.addEventListener('click', e => {
      const h = e.target.closest('[data-how]');
      if (!h) return;
      const { m } = h.parentElement.dataset;
      for (const x of h.parentElement.children) x.setAttribute('aria-pressed', x === h);
      (u.may ??= {})[`${app} ${m}`] = h.dataset.how;
      tries(() => post(u.d.id, 'change', { what: 'may', to: { what: m, how: h.dataset.how, app } }));
    });
  }
  async apps(b, u) {
    const f = this.form(
      b,
      `<input class="field" name="q" placeholder="Find an app" aria-label="Find an app" autocomplete="off"><div class="dv-apps scroll">${loader('Looking for apps')}</div>`,
      f => f.querySelector('.opt')?.click(),
    );
    if (!f) return;
    f.classList.add('dv-tall');
    const [built, all] = await Promise.all([
        api(`devices/builds?thread=${encodeURIComponent(S.cur?.id ?? '')}`).catch(() => []),
        api(`devices/apps?id=${encodeURIComponent(u.d.id)}`).catch(() => []),
      ]),
      fresh = built.filter(x => x.kind === u.d.kind),
      draw = () => {
        const q = f.q.value.trim().toLowerCase(),
          hit = l => l.filter(a => !q || `${a.name} ${a.app ?? ''}`.toLowerCase().includes(q)),
          part = (head, l) => (l.length ? `<h4>${head}</h4>${l.join('')}` : ''),
          row = a =>
            `<button type="button" class="opt two" data-app="${esc(a.app)}"><span class="grow">${esc(a.name)}<small>${esc(a.app)}</small></span></button>`;
        f.lastElementChild.innerHTML =
          part(
            'Just built here',
            hit(fresh).map(
              x =>
                `<button type="button" class="opt two" data-file="${esc(x.file)}"><span class="grow">${esc(x.name)}<small>Install and open</small></span></button>`,
            ),
          ) +
            part('Installed', hit(all.filter(a => a.own)).map(row)) +
            part('Comes with it', hit(all.filter(a => !a.own)).map(row)) || '<p class="quiet pad">No app like that</p>';
      };
    draw();
    f.q.oninput = draw;
    f.lastElementChild.onclick = e => {
      const o = e.target.closest('.opt');
      if (!o) return;
      shut();
      tries(() => post(u.d.id, 'open', { app: o.dataset.app, file: o.dataset.file }));
    };
  }

  /* ---------- who is at work on it ---------- */
  who() {
    const u = this.now,
      w = u?.wheel,
      el = this.el.children[1];
    if (!u?.on || (!w && !u.held)) {
      el.classList.remove('dv-there');
      return;
    }
    const s = w && who(w);
    setHtml(
      el,
      u.held
        ? `<span>You have it</span><button class="btn sm" data-dv="take">Hand it back</button>`
        : `${s ? face(s, 'small') : ''}<b>${esc(w.name ?? s?.name ?? '')}</b><span class="cut">${esc(w.doing ?? '')}</span><button class="btn sm" data-dv="take">Take over</button>`,
    );
    el.classList.add('dv-there');
  }

  /* ---------- looking closer ---------- */
  turnTo(mode) {
    this.layer?.el.remove();
    this.layer = null;
    this.still?.remove();
    this.still = null;
    this.eye?.stop();
    this.eye = null;
    this.mode = mode;
    this.el.dataset.mode = mode;
    if (mode === 'inspect') this.eye = inspect(this, this.now);
    if (mode === 'comment') this.comment(this.now);
    this.draw();
  }
  /** The screen stands still while somebody writes: a comment is about what they see. */
  comment(u, spot, about = '') {
    const key = crypto.randomUUID(),
      own = { id: '', rev: 1, at: '', notes: [] },
      still = node(
        `<img class="dv-still" alt="" src="/api/devices/shot?id=${encodeURIComponent(u.d.id)}&hold=${key}">`,
      ),
      send = async (text, at) => {
        try {
          const got = await post(u.d.id, 'comment', { frozen: key, sheet: own.id, text, about, ...at });
          Object.assign(own, { id: got.sheet, rev: got.rev });
          own.notes.push({ id: got.note, by: 'user', text, ...at, rev: got.rev, at: new Date().toISOString() });
          note('They get it now', {
            label: 'Show',
            run: () => document.querySelector('#tabs [data-v=canvas]')?.click(),
          });
          return true;
        } catch (e) {
          note(e.message);
          return false;
        }
      };
    u.over.append(still);
    this.still = still;
    this.layer = marks({
      on: u.over,
      sheet: () => own,
      rev: () => own.rev,
      send,
      within: this.stage,
      pick: n => note(n.text),
    });
    if (spot) {
      const r = u.over.getBoundingClientRect();
      this.layer.el.dispatchEvent(
        new MouseEvent('click', { clientX: r.left + spot.x * r.width, clientY: r.top + spot.y * r.height }),
      );
    }
  }
  toggleLogs() {
    if (this.logs) {
      this.logs.stop();
      this.logs = null;
    } else this.logs = logs(this, this.now);
    this.draw();
    this.lay();
  }
  crashed(c) {
    this.fell?.remove();
    const el = node(
      `<div class="dv-fell" role="alert">${ui['circle-alert']}<div><b>${esc(c.name || c.app)} stopped by itself</b><p>${esc(c.why)}</p>${c.where.length ? `<code>${esc(c.where.join('\n'))}</code>` : ''}</div>${ib('x', 'Close', 'data-x')}</div>`,
    );
    el.querySelector('[data-x]').onclick = () => el.remove();
    this.fell = el;
    this.el.append(el);
  }
  stop() {
    this.gone = true;
    clearInterval(this.clock);
    this.size.disconnect();
    this.sight.disconnect();
    this.eye?.stop();
    this.logs?.stop(true);
    for (const u of this.units) u.close();
    this.bar.removeEventListener('click', this.press);
    setHtml(this.bar, '');
    this.el.remove();
  }
}

/** Point at something, and it says what it is: its words, its kind, its size, and the name the code gave it. */
function inspect(view, u) {
  const el = node('<div class="dv-eye"><div class="dv-hit" hidden></div></div>'),
    card = node('<div class="dv-card" hidden></div>'),
    hit = el.firstElementChild;
  let tree = null,
    at = 0,
    asking = false,
    now = null,
    pinned = false,
    gone = false;
  u.over.append(el);
  view.el.append(card);
  const ask = async () => {
    if (asking || Date.now() - at < 1500) return;
    asking = true;
    try {
      tree = await api(`devices/tree?id=${encodeURIComponent(u.d.id)}`);
    } catch (e) {
      if (!tree && !gone) note(e.message);
    }
    asking = false;
    at = Date.now();
  };
  const find = e => {
    const r = el.getBoundingClientRect(),
      x = ((e.clientX - r.left) / r.width) * tree.screen.w,
      y = ((e.clientY - r.top) / r.height) * tree.screen.h;
    return tree.nodes
      .filter(n => x >= n.x && x <= n.x + n.w && y >= n.y && y <= n.y + n.h)
      .sort((a, b) => a.w * a.h - b.w * b.h || !!b.label - !!a.label)[0];
  };
  const draw = n => {
    now = n;
    hit.hidden = card.hidden = !n;
    if (!n) return;
    const { w, h } = tree.screen,
      pt = v => Math.round(v * 10) / 10;
    Object.assign(hit.style, {
      left: `${(n.x / w) * 100}%`,
      top: `${(n.y / h) * 100}%`,
      width: `${(n.w / w) * 100}%`,
      height: `${(n.h / h) * 100}%`,
    });
    card.classList.toggle('dv-pinned', pinned);
    card.innerHTML = `<b>${esc(n.label || n.name || n.role)}</b><dl><dt>Kind</dt><dd>${esc(n.role)}${n.off ? ', off' : ''}</dd>${n.value && n.value !== n.label ? `<dt>Value</dt><dd>${esc(n.value)}</dd>` : ''}${n.name && n.name !== n.label ? `<dt>Name</dt><dd class="dv-mono">${esc(n.name)}</dd>` : ''}<dt>Size</dt><dd>${pt(n.w)} × ${pt(n.h)}</dd><dt>At</dt><dd>${pt(n.x)}, ${pt(n.y)}</dd></dl>${pinned ? '<div class="ends"><button class="btn sm" data-k="copy">Copy</button><span class="grow"></span><button class="btn main sm" data-k="say">Comment</button></div>' : ''}`;
    const r = hit.getBoundingClientRect(),
      b = view.el.getBoundingClientRect(),
      [cw, ch] = [card.offsetWidth, card.offsetHeight],
      within = (v, size, room) => Math.max(8, Math.min(room - size - 8, v)),
      side = b.right - r.right >= cw + 20 ? r.right + 12 : r.left - b.left >= cw + 20 ? r.left - 12 - cw : null,
      below = r.bottom + 10 + ch < b.bottom - 8;
    // Beside it where there is room, else under or over it: never on top of what it is about.
    card.style.left = `${within((side ?? r.left) - b.left, cw, b.width)}px`;
    card.style.top = `${within((side !== null ? r.top : below ? r.bottom + 10 : r.top - ch - 10) - b.top, ch, b.height)}px`;
  };
  el.onpointermove = e => {
    ask();
    if (!pinned && tree) draw(find(e) ?? null);
  };
  el.onpointerleave = () => !pinned && draw(null);
  el.onclick = e => {
    if (!tree) return;
    const n = find(e);
    pinned = n && n !== now ? true : !pinned;
    draw(n ?? null);
  };
  card.onclick = async e => {
    const k = e.target.closest('[data-k]')?.dataset.k;
    if (k === 'copy') {
      await navigator.clipboard
        .writeText(
          `${now.role} "${now.label || now.name}"${now.name && now.name !== now.label ? ` (${now.name})` : ''}, ${Math.round(now.w)} × ${Math.round(now.h)} at ${Math.round(now.x)}, ${Math.round(now.y)}`,
        )
        .catch(() => {});
      note('Copied');
    }
    if (k === 'say') {
      const n = now,
        { w, h } = tree.screen;
      view.turnTo('comment');
      view.layer.el.remove();
      view.still.remove();
      view.comment(u, { x: (n.x + n.w / 2) / w, y: (n.y + n.h / 2) / h }, `${n.role} "${n.label || n.name}"`);
    }
  };
  ask();
  return {
    stop() {
      gone = true;
      el.remove();
      card.remove();
    },
  };
}

/** What the app prints and logs, as it happens. */
function logs(view, unit) {
  const el = node(
      `<section class="dv-logs"><header><b></b><span class="grow"></span><input class="field" placeholder="Find" aria-label="Find in what it says" autocomplete="off">${ib('copy', 'Copy', 'data-l="copy"')}${ib('trash-2', 'Clear', 'data-l="clear"')}${ib('x', 'Close', 'data-dv="terminal"')}</header><div class="dv-lines scroll" tabindex="0"></div></section>`,
    ),
    box = el.lastElementChild,
    find = el.querySelector('input'),
    all = [];
  let u = null,
    app = '';
  const line = t => {
    const m = /^\d{4}-\d\d-\d\d (\d\d:\d\d:\d\d\.\d{3})\S*\s+(?:(\w+)\s+)?\S+?\[[\d:a-f]+\]\s*(.*)$/s.exec(t),
      text = m ? m[3] : t,
      bad = /\b(error|fatal|exception|crash(ed)?|failed|fault)\b/i.test(text) || m?.[2] === 'E' || /^E\//.test(t),
      odd = !bad && (/\bwarn(ing)?\b/i.test(text) || /^W\//.test(t));
    return `<div${bad ? ' class="dv-bad"' : odd ? ' class="dv-odd"' : ''}>${m ? `<time>${m[1]}</time>` : ''}${esc(text)}</div>`;
  };
  const fits = t => !find.value || t.toLowerCase().includes(find.value.toLowerCase()),
    low = () => box.scrollHeight - box.scrollTop - box.clientHeight < 40,
    quiet = why => {
      box.innerHTML = `<p class="quiet">${esc(why)}</p>`;
    },
    draw = () => {
      if (!all.length) return quiet('Nothing said yet');
      box.innerHTML = all.filter(fits).map(line).join('') || '<p class="quiet">Nothing like that</p>';
      box.scrollTop = box.scrollHeight;
    };
  const listen = async (x, what) => {
    u = x;
    app = what || '';
    all.length = 0;
    el.querySelector('b').textContent = app || 'What the app says';
    quiet('Listening');
    try {
      const got = await post(x.d.id, 'logs', { view: x.screen.key, on: true });
      app = got?.app ?? app;
      el.querySelector('b').textContent = app;
      if (!all.length) quiet('Nothing said yet');
    } catch (e) {
      quiet(e.message);
    }
  };
  find.oninput = draw;
  el.onclick = async e => {
    const k = e.target.closest('[data-l]')?.dataset.l;
    if (k === 'clear') {
      all.length = 0;
      draw();
    }
    if (k === 'copy') {
      await navigator.clipboard.writeText(all.filter(fits).join('\n')).catch(() => {});
      note('Copied');
    }
  };
  view.low.append(el);
  listen(unit, unit.app);
  return {
    add(x, l) {
      if (x !== u) return;
      const down = low(),
        first = !all.length;
      all.push(...l);
      if (first) box.innerHTML = '';
      box.insertAdjacentHTML('beforeend', l.filter(fits).map(line).join(''));
      if (all.length > 2000) {
        all.splice(0, all.length - 1500);
        while (box.childElementCount > 1500) box.firstElementChild.remove();
      }
      if (down) box.scrollTop = box.scrollHeight;
    },
    /** Another app is in front now, so that one is listened to. */
    about(x) {
      if (x === u && x.app !== HOME_APP && x.app !== app) listen(x, x.app);
    },
    stop(quietly) {
      el.remove();
      if (!quietly && u.on) post(u.d.id, 'logs', { view: u.screen.key, on: false }).catch(() => {});
    },
  };
}

/** Shows one device in `box` and its tools in `bar`, until `stop()`. */
export function mountDevice(box, bar, id) {
  styles();
  const v = new View(box, bar, id);
  return { stop: () => v.stop(), view: v };
}
