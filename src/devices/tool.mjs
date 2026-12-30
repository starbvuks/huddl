// The tool `device`: how a model uses an app on a simulator or phone. It reads the screen as a short list of what is on it, each with a name to press it by, and gets a picture only when it asks for one.
import { isOf } from './project.mjs';
import { STAMP } from '../devices.mjs';
import { slim } from '../frames.mjs';
import { clean } from '../text.mjs';
import { full, shortPath as short } from '../platform.mjs';
import { redact } from '../redact.mjs';

const MOST = 90,
  LOOKS = new Set(['list', 'look', 'logs']),
  QUIET = /^(group|other|generic|image|window|application|scroll ?view|cell|toolbar|statusbar)$/i,
  BAR = /^(\d{1,2}:\d\d( [AP]M)?$|Cellular\b|Dynamic Island|\d+% battery|.*\bWi-Fi bars\b)/,
  HOME = 'com.apple.springboard',
  WAYS = {
    up: [0.5, 0.72, 0.5, 0.28],
    down: [0.5, 0.3, 0.5, 0.74],
    left: [0.82, 0.5, 0.18, 0.5],
    right: [0.18, 0.5, 0.82, 0.5],
  },
  DOES = ['list', 'open', 'look', 'tap', 'type', 'swipe', 'press', 'set', 'link', 'push', 'logs', 'run', 'off'];
const nap = ms => new Promise(ok => setTimeout(ok, ms));

export const TEXT = asks =>
  `See and use apps on the user's simulators, emulators and phones. They run without a window; the user watches in Huddl. ${asks} Never open Simulator.app and never create devices: this uses the project's own device, or one that is on.
Actions: list. open {app: bundle id, or path: a built .app or .apk to install first, or neither for the newest build of this folder}. look: what is on the screen as lines "@e5 button Sign in"; picture: true adds a picture. tap {on: "@e5" or its words; long}. type {text; on; enter}. swipe {way: up, down, left, right; on}. press {button: home, back, lock, enter, delete}. set {look: light or dark; text: small, large, extra-extra-large, accessibility-large; turn: portrait or landscape; place: "lat,lng"; may: "camera yes"; bar: clean}. link {url}. push {title, text}. logs {find}. run {steps: several of these in order, like [{"tap":"Sign in"},{"type":"a@b.co","on":"Email"},{"wait":"Welcome"}]; stops at the first that fails}. off. Every action answers with what changed, so look again only when you need the whole screen. keep: true on look shows the picture to the user, on the canvas.`;

/** One line for each thing somebody could mean, in the order it is on the screen. */
export function asList({ nodes, screen }, most = MOST) {
  const out = [],
    said = new Set();
  for (const n of nodes) {
    const words = clean(n.label || (QUIET.test(n.role) ? '' : n.name), 90),
      value = clean(n.value, 60);
    if (!words && !value && QUIET.test(n.role)) continue;
    if (screen.h && (n.y >= screen.h || n.y + n.h <= 0 || n.x >= screen.w || n.x + n.w <= 0)) continue;
    if (n.y + n.h < (Math.max(screen.w, screen.h) || 850) * 0.075 && BAR.test(words)) continue; // the clock and the battery
    const line = `${n.ref} ${n.role.toLowerCase().replace('genericelement', 'item')}${words ? ` ${words}` : ''}${value && value !== words ? ` = ${value}` : ''}${n.off ? ' (off)' : ''}`,
      key = `${words}|${Math.round(n.x)}|${Math.round(n.y)}|${Math.round(n.h)}`;
    if (words && said.has(key)) continue; // a label and the box around it
    said.add(key);
    out.push(line);
  }
  return out.length > most
    ? [...out.slice(0, most), `and ${out.length - most} more; swipe or name what you look for`]
    : out;
}
/** What is different now, or nothing. */
export function asDiff(d) {
  if (!d) return '';
  const part = (sign, l = []) => {
    const all = asList(
      { nodes: l.map(n => ({ x: 0, y: 0, w: 1, h: 1, role: '', label: '', value: '', ...flat(n) })), screen: {} },
      25,
    );
    return all.map(x => `${sign} ${x}`);
  };
  return [
    ...part('+', d.added),
    ...part('~', d.changed),
    ...(d.removed?.length ? [`- ${d.removed.length} gone`] : []),
  ].join('\n');
}
const flat = n => {
  const x = n.after ?? n.node ?? n;
  return {
    ...x,
    name: x.name ?? x.id ?? '',
    role: x.role || x.type || '',
    label: x.label ?? '',
    value: x.value ?? '',
    ...(x.frame ? { x: x.frame.x, y: x.frame.y } : {}),
  };
};
/** The one that is meant: by its reference, else by its words. The closest wins, and one that can be pressed over plain text. */
export function meant(tree, on) {
  const want = String(on ?? '').trim();
  if (/^@?e\d+$/.test(want)) return tree.nodes.find(n => n.ref === `@${want.replace('@', '')}`) ?? null;
  const w = want.toLowerCase(),
    rank = n => {
      const l = [n.label, n.value, n.name].map(x => String(x ?? '').toLowerCase()),
        hit = l.includes(w) ? 3 : l[0].startsWith(w) ? 2 : l.some(x => x.includes(w)) ? 1 : 0;
      return hit && hit * 10 + (/button|link|field|switch|cell|tab|key/i.test(n.role) ? 5 : 0) - (n.off ? 4 : 0);
    };
  return w
    ? (tree.nodes
        .map(n => [rank(n), n])
        .filter(x => x[0])
        .sort((a, b) => b[0] - a[0])[0]?.[1] ?? null)
    : null;
}

/** One piece of work on one device: who does it, and everything it needs to say. */
class Session {
  constructor(devices, d, who, signal) {
    Object.assign(this, { devices, d, id: d.id, who, signal });
  }
  async ready(doing, at = {}) {
    if (this.signal?.aborted) throw new Error('It was stopped.');
    await this.devices.mine(this.id, { ...this.who, doing, ...at });
  }
  async find(on, tries = 6) {
    let tree;
    for (let i = 0; i < tries; i++) {
      tree = await this.devices.tree(this.id);
      const n = meant(tree, on);
      if (n) return { n, x: (n.x + n.w / 2) / tree.screen.w, y: (n.y + n.h / 2) / tree.screen.h };
      if (/^@/.test(String(on))) break; // a reference does not come back by waiting
      await nap(700);
    }
    throw new Error(`"${clean(on, 60)}" is not on the screen. There now:\n${asList(tree, 40).join('\n')}`);
  }
  async tap({ on, long }) {
    const { n, x, y } = await this.find(on),
      name = n.label || n.name || n.ref;
    await this.ready(`${long ? 'Holding' : 'Pressing'} ${clean(name, 40)}`, { x, y });
    await nap(180); // so that whoever watches sees where, before it happens
    return { did: `Pressed ${clean(name, 60)}`, diff: await this.d.e.tap(this.id, n.ref, long) };
  }
  async type({ text, on, enter }) {
    let diff = null;
    if (on) ({ diff } = await this.tap({ on }));
    await this.ready('Typing');
    if (text) await this.devices.does(this.id, 'type', String(text).slice(0, 2000));
    if (enter) await this.devices.does(this.id, 'press', 'enter');
    await this.devices.does(this.id, 'settle');
    return { did: `Typed ${JSON.stringify(clean(redact(String(text ?? '')), 60))}`, diff };
  }
  async swipe({ way = 'up', on }) {
    let line = Object.hasOwn(WAYS, way) && WAYS[way];
    if (!line) throw new Error('Swipe up, down, left or right.');
    if (on) {
      const { x, y } = await this.find(on),
        [a, b, c, d] = line,
        keep = v => Math.min(0.95, Math.max(0.05, v));
      line = [
        keep(x + (a - 0.5) * 0.8),
        keep(y + (b - 0.5) * 0.8),
        keep(x + (c - 0.5) * 0.8),
        keep(y + (d - 0.5) * 0.8),
      ];
    }
    const [x, y, X, Y] = line,
      e = this.d.e;
    await this.ready(`Swiping ${way}`, { x, y });
    await e.touch(this.id, { type: 'begin', x, y });
    for (let i = 1; i <= 14; i++) {
      await e.touch(this.id, { type: 'move', x: x + ((X - x) * i) / 14, y: y + ((Y - y) * i) / 14 });
      await nap(14);
    }
    await e.touch(this.id, { type: 'end', x: X, y: Y });
    await e.settle(this.id);
    return { did: `Swiped ${way}`, whole: true };
  }
  async press({ button = 'home' }) {
    await this.ready(`Pressing ${clean(button, 20)}`);
    await this.devices.does(this.id, 'press', String(button));
    await this.devices.does(this.id, 'settle');
    return { did: `Pressed ${clean(button, 20)}`, whole: true };
  }
  async open({ app, path }) {
    let what = app,
      file = path && full(path);
    if (!what && !file) {
      const l = await this.devices.builds(this.who.folder),
        hit = l.find(b => b.kind === this.d.kind);
      if (!hit)
        throw new Error('Nothing is built in this folder yet. Build it for a simulator first, or say which app.');
      file = hit.file;
    }
    await this.ready('Opening the app');
    if (file) what = (await this.devices.install(this.id, file)) || what;
    if (!what) throw new Error('It is installed. Say which app to open, by its bundle id.');
    if (!/\./.test(what)) {
      const l = await this.devices.does(this.id, 'apps'),
        hit = l.find(a => a.name.toLowerCase() === what.toLowerCase());
      if (!hit)
        throw new Error(
          `There is no app "${clean(what, 60)}". There are: ${l
            .map(a => a.name)
            .join(', ')
            .slice(0, 600)}`,
        );
      what = hit.app;
    }
    await this.devices.open(this.id, what, this.who);
    for (let i = 0; i < 16 && (await this.devices.front(this.id, true)) !== what; i++) {
      this.fell = await this.devices.crash(this.id);
      if (this.fell) return { did: `Opened ${what}, and it stopped at once` };
      await nap(400);
    }
    await nap(500);
    await this.devices.does(this.id, 'settle');
    return { did: `Opened ${what}${file ? ` from ${short(file)}` : ''}`, whole: true };
  }
  async wait({ for: on }) {
    await this.find(on, 20);
    return { did: `"${clean(on, 60)}" is there` };
  }
  async set(a) {
    const did = [];
    await this.ready('Changing how it is set');
    const go = async (what, v, say) => {
      await this.devices.does(this.id, 'set', what, v);
      did.push(say);
    };
    if (a.look) await go('look', a.look, `${a.look === 'dark' ? 'dark' : 'light'} mode`);
    if (a.text) await go('text', a.text, `text ${a.text}`);
    if (a.turn) await go('turn', a.turn, a.turn);
    if (a.bar) await go('bar', a.bar === 'clean', 'status bar');
    if (a.place) {
      const [lat, lng] = String(a.place).split(',').map(Number);
      if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) throw new Error('A place is "lat,lng", like "48.85,2.35".');
      await go('place', { lat, lng }, `at ${lat}, ${lng}`);
    }
    if (a.may) {
      const [what, how = 'yes'] = String(a.may).trim().split(/\s+/);
      await go('may', { what, how, app: a.app ?? (await this.devices.front(this.id, true)) }, `${what}: ${how}`);
    }
    if (!did.length) throw new Error('Say what to set: look, text, turn, place, may or bar.');
    await this.devices.does(this.id, 'settle');
    return { did: `Set ${did.join(', ')}` };
  }
  async link({ url }) {
    await this.ready('Opening a link');
    await this.devices.does(this.id, 'link', address(url));
    await nap(800);
    await this.devices.does(this.id, 'settle');
    return { did: `Opened ${clean(url, 120)}`, whole: true };
  }
  async push({ app, title, text }) {
    await this.ready('Sending a notification');
    const to = app ?? (await this.devices.front(this.id, true));
    await this.devices.does(this.id, 'push', to, {
      aps: { alert: { title: clean(title, 80), body: clean(text, 300) } },
    });
    return { did: `Sent a notification to ${to}` };
  }
  async logs({ find, app }) {
    const what = app ?? (await this.devices.front(this.id, true));
    if (!what || what === HOME) throw new Error('Open an app first.');
    const w = String(find ?? '').toLowerCase(),
      l = (await this.devices.does(this.id, 'lately', what, 600)).filter(x => !w || x.toLowerCase().includes(w)),
      times = new Map(); // the system says the same thing many times over
    for (const x of l) {
      const said = x.replace(STAMP, '').slice(0, 300),
        n = times.get(said)?.n ?? 0;
      times.delete(said);
      times.set(said, { n: n + 1, at: STAMP.exec(x)?.[1] ?? '' });
    }
    return {
      did: times.size
        ? redact(
            [...times]
              .slice(-40)
              .map(([x, { n, at }]) => `${at && `${at} `}${x}${n > 1 ? ` (${n} times)` : ''}`)
              .join('\n'),
          )
        : `${what} said nothing${w ? ' like that' : ' yet'}.`,
    };
  }
}
/** A link that opens an app or a page. One that reads a file or runs something is not one. */
export function address(url) {
  const u = String(url ?? '').trim();
  if (!/^[a-z][\w+.-]*:\S+$/i.test(u) || /^(file|javascript|data):/i.test(u) || u.length > 2000)
    throw new Error('That is not a link an app could open.');
  return u;
}
/** A step of a flow as it is written: {tap: "Sign in"}, {type: "x", on: "Email"}, {wait: "Welcome"}. */
export function stepOf(s) {
  const one = {
      open: 'app',
      tap: 'on',
      type: 'text',
      swipe: 'way',
      press: 'button',
      wait: 'for',
      link: 'url',
      look: '',
    },
    kind = Object.keys(one).find(k => s?.[k] !== undefined) ?? (s?.set ? 'set' : null);
  if (!kind) throw new Error(`A step is one of ${Object.keys(one).join(', ')}, set.`);
  const { [kind]: v, ...rest } = s;
  if (kind === 'set') return { kind, ...v };
  return { ...rest, kind, ...(one[kind] && typeof v !== 'boolean' ? { [one[kind]]: v } : {}) };
}
const says = {
  open: a => `Open ${a.app || (a.path ? short(full(a.path)) : 'the newest build')}`,
  look: a => (a.picture || a.keep ? 'Look at the screen' : 'Read the screen'),
  tap: a => `${a.long ? 'Hold' : 'Press'} ${clean(a.on, 60)}`,
  type: a => `Type ${JSON.stringify(clean(redact(String(a.text ?? '')), 50))}${a.on ? ` in ${clean(a.on, 40)}` : ''}`,
  swipe: a => `Swipe ${clean(a.way ?? 'up', 10)}`,
  press: a => `Press ${clean(a.button ?? 'home', 20)}`,
  set: a =>
    `Set ${['look', 'text', 'turn', 'place', 'may', 'bar']
      .filter(k => a[k])
      .map(k => clean(a[k], 30))
      .join(', ')}`,
  link: a => `Open ${clean(a.url, 80)}`,
  push: a => `Send the notification ${JSON.stringify(clean(a.title ?? a.text, 60))}`,
  logs: () => 'Read what the app says',
  run: a => `Go through ${Array.isArray(a.steps) ? a.steps.length : 0} steps`,
  off: () => 'Turn it off',
};

/** Those that matter one by one, and the names of the rest: a Mac can have fifty of them. */
function overview(devices, all, folder, line) {
  const near = all.filter(d => d.state !== 'off' || isOf(d, folder)),
    rest = Map.groupBy(
      all.filter(d => !near.includes(d)),
      d => (devices.foreign(d, folder) ? 'Of other projects, not to be used' : `Off, ${d.os}`),
    );
  return [...near.map(line), ...[...rest].map(([k, l]) => `${k}: ${l.map(d => d.name).join(', ')}`)].join('\n');
}

/** What somebody asked the tool for, described before it happens. */
export async function deviceStep(desk, { t, by, a, act }) {
  const { devices } = desk;
  if (!devices || t.guest() || !(await devices.any())) throw new Error('There are no devices to use here.');
  const kind = String(a.action ?? '');
  if (!DOES.includes(kind)) throw new Error(`Actions: ${DOES.join(', ')}.`);
  const folder = devices.folder(t),
    all = await devices.look(true),
    line = d =>
      `- ${d.name} (${d.os}${d.type === 'phone' ? '' : `, ${d.type}`}), ${d.state}${isOf(d, folder) ? ", this project's own" : devices.foreign(d, folder) ? ', of another project' : ''}`;
  if (kind === 'list') {
    const pick = await devices.prefer(folder);
    return { text: `${overview(devices, all, folder, line)}\n${pick ? `Without a name, ${pick.name} is used.` : ''}` };
  }
  const want = clean(a.device, 80).toLowerCase(),
    named =
      want &&
      all
        .filter(d => d.id.toLowerCase() === want || d.name.toLowerCase() === want)
        .sort((x, y) => (y.state === 'on') - (x.state === 'on'))[0],
    d = want ? named : await devices.prefer(folder);
  if (!d)
    throw new Error(
      want
        ? `There is no device "${clean(a.device, 60)}". There are:\n${overview(devices, all, folder, line)}`
        : 'There is no device that fits this folder.',
    );
  if (kind === 'off' && !d.ours) throw new Error(`${d.name} was not started by Huddl, so leave it on.`);
  if (d.state === 'off' && !['open', 'run', 'link'].includes(kind))
    throw new Error(`${d.name} is off. Open an app and it starts.`);
  // Only one at a time: whoever works in the other one would lose half the computer.
  const other = d.state === 'off' && all.find(x => x.state !== 'off' && !x.real && x.id !== d.id);
  if (other && !devices.idles(other.id))
    throw new Error(
      `${other.name} is on, and only one runs at a time here. ${devices.foreign(other, folder) ? 'It is of another project, so leave it alone and try again later' : `Use it: device "${other.name}"`}.`,
    );
  const steps = kind === 'run' ? (Array.isArray(a.steps) ? a.steps : []).slice(0, 30).map(stepOf) : [{ ...a, kind }];
  if (!steps.length) throw new Error('Say the steps.');
  for (const s of steps) if (s.kind === 'link') address(s.url);
  const who = { by, name: t.name(by), thread: t.id, folder },
    foreign = devices.foreign(d, folder);
  return {
    act: {
      kind: 'device',
      title: act.why || says[kind](a),
      detail: `${d.name}\n${steps.map(s => (says[s.kind] ?? (x => `Wait for ${clean(x.for, 60)}`))(s)).join('\n')}`,
      device: d.id,
      ...(LOOKS.has(kind) && !a.keep ? { reads: true } : {}),
      warn: [...(foreign ? ['It belongs to another project'] : []), ...(d.real ? ['A real phone'] : [])],
    },
    go: job => {
      const stop = new AbortController();
      job.stop = () => stop.abort();
      return work(desk, { t, by, d, steps, who, signal: stop.signal });
    },
  };
}
async function work({ devices, canvas }, { t, by, d, steps, who, signal }) {
  const out = [],
    content = [];
  let keep = {},
    isError = false,
    whole = false;
  const s = new Session(devices, d, who, signal),
    was = await devices.front(d.id);
  try {
    if (d.state !== 'on') {
      await devices.boot(d.id);
      out.push(`${d.name} is on.`);
    }
    for (const [i, step] of steps.entries()) {
      if (signal.aborted) throw new Error('It was stopped.');
      if (step.kind === 'off') {
        await devices.shut(d.id);
        return { content: [{ type: 'text', text: `${d.name} is off.` }] };
      }
      if (step.kind === 'look') {
        whole = true;
        if (!step.picture && !step.keep) continue;
        devices.drive(d.id, { ...who, doing: 'Looking' });
        const { bytes, app } = await devices.shot(d.id),
          pic = await small(bytes);
        content.push({
          type: 'image',
          data: pic.toString('base64'),
          mimeType: pic[0] === 0x89 ? 'image/png' : 'image/jpeg',
        });
        if (step.keep) keep = { file: await kept({ devices, canvas }, t, by, d, bytes, app) };
        continue;
      }
      try {
        const r = await s[step.kind](step),
          diff = asDiff(r.diff);
        out.push(steps.length > 1 ? `${i + 1}. ${r.did}` : r.did, ...(diff && steps.length === 1 ? [diff] : []));
        whole = !!r.whole && !['logs'].includes(step.kind);
      } catch (e) {
        throw new Error(steps.length > 1 ? `Step ${i + 1} did not work: ${e.message}` : e.message);
      }
    }
    if (whole || steps.length > 1) {
      const app = await devices.front(d.id, true);
      out.push(
        `On the screen${app ? ` (${app})` : ''}:`,
        ...asList(await devices.tree(d.id), steps.length > 1 ? 50 : MOST),
      );
    }
  } catch (e) {
    isError = true;
    out.push(e.message);
  }
  let crash = s.fell ?? (await devices.crash(d.id));
  // An app that was there and is gone after a press: the report about it takes the Mac a moment.
  const pressed = steps.some(x => ['tap', 'type', 'swipe', 'link', 'push'].includes(x.kind)),
    left = steps.some(x => x.kind === 'press' || x.kind === 'off');
  if (!crash && pressed && !left && (steps.length > 1 || (was && was !== HOME)))
    for (let i = 0; i < 10 && !crash && (await devices.front(d.id)) === HOME; i++) {
      await nap(500);
      crash = await devices.crash(d.id);
    }
  if (crash) {
    const said = crash.said?.filter(x => !x.includes(crash.why)) ?? [];
    out.push(
      `${crash.name || crash.app} crashed: ${redact(crash.why)}`,
      ...crash.where.map(x => `  in ${x}`),
      ...(said.length ? ['It said last:', ...said.map(redact)] : []),
    );
  }
  return { content: [{ type: 'text', text: out.join('\n') }, ...content], isError: isError || !!crash, keep };
}
/** As large as it has to be to be read, and no larger. */
async function small(bytes) {
  return (await slim(bytes).catch(() => null))?.full ?? bytes;
}
/** A picture of the screen that stays: with the message, in the thread's files, and on the canvas. */
async function kept({ devices, canvas }, t, by, d, bytes, app) {
  const title = `${app.split('.').at(-1) || 'Screen'} on ${d.name}`,
    file = await canvas.files.add(t.id, `${title}.png`, bytes),
    at = canvas.files.at(t.id, file.id),
    { frames } = canvas;
  t.attach(by, { files: [file] });
  devices.keep(t.id, { file: file.id, title, by, device: d.name });
  if (frames?.counts(t))
    await frames.picture(t, at, { ...frames.who(t, by), of: frames.of(t, { by }), key: `device ${file.id}`, title });
  return file;
}
