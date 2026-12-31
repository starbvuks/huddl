// Simulators, emulators and phones inside Huddl: which there are, who has their hands on one, and what happens on it. Apple's are in devices/ios.mjs, Android's in devices/android.mjs. The page shows one live (public/device.js), the models use one through the tool `device` (devices/tool.mjs).
//
// Nothing runs while nobody looks: the picture is only read while a page shows it, and what reads it ends soon after. A device that was on already is used and left on; only one Huddl started itself is shut down again, once nobody has needed it for a while.
import { EventEmitter } from 'node:events';
import { watch } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Android, sdk } from './devices/android.mjs';
import { piece } from './devices/helper.mjs';
import { Ios, infoOf, running, simctl } from './devices/ios.mjs';
import { builds, isOf, made, ownerOf } from './devices/project.mjs';
import { HOME, full, run, swap } from './platform.mjs';

const SAID = 9, // a piece of the stream that is words for the page, not a picture
  FRESH = 1500,
  REST = 90_000, // what shows a device ends this long after the last look
  IDLE = 15 * 60_000, // and a device Huddl started, this long after the last use
  HELD = 3 * 60_000, // the user has it, until they have not touched it for so long
  BUILDS = /\b(simctl|xcodebuild|xcrun|expo|react-native|flutter|adb|gradlew?|fastlane)\b/,
  SCRIPT = /\b(yarn|npm|pnpm|bun|npx|make|just|nx|\.\/[\w/.-]+)/; // may do the same behind a name of its own, in a project for a phone
/** What the system puts before a line: the day, the time, the process. */
export const STAMP = /^\d{4}-\d\d-\d\d (\d\d:\d\d:\d\d)\S*\s+(?:\w+\s+)?\S+?\[[\d:a-f]+\]\s*/;
const nap = ms => new Promise(ok => setTimeout(ok, ms).unref?.());
const PS = () => run('/bin/ps', ['-axo', 'pid=,lstart=,command='], { maxBuffer: 2 ** 26 }).then(r => r.stdout);
/** The tools this computer has for it. Looking costs a few file names, and starts nothing. */
async function tools(data) {
  const [ctl, home] = [await simctl(), sdk()];
  return [ctl && new Ios({ data, tool: ctl }), home && new Android({ data, tool: home })].filter(Boolean);
}
/** Width and height of a PNG or JPEG. */
export function sizeOf(b) {
  if (b[0] === 0x89) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  for (let i = 2; i + 9 < b.length; ) {
    if (b[i] !== 0xff) return { w: 0, h: 0 };
    const kind = b[i + 1];
    if (kind >= 0xc0 && kind <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(kind))
      return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
    i += 2 + b.readUInt16BE(i + 2);
  }
  return { w: 0, h: 0 };
}

export class Devices extends EventEmitter {
  /** folder(t): where a thread works. engines: the tools, made up in a test. */
  constructor({ data, folder = () => '', engines = tools, ps = PS, now = Date.now, rest = REST, idle = IDLE }) {
    super();
    Object.assign(this, { folder, engines, ps, now, rest, idle });
    this.data = path.join(data, 'devices');
    this.file = path.join(this.data, 'devices.json');
    this.known = [];
    this.views = new Map(); // id: everybody who looks at it
    this.used = new Map(); // id: when somebody last did something with it
    this.wheel = new Map(); // id: the model at work on it
    this.held = new Map(); // id: since when the user has it
    this.starting = new Map();
    this.recording = new Map();
    this.crashes = new Map();
    this.seen = new Set();
    this.last = new Map(); // thread: the device its app ran on last
    this.eyes = new Map(); // acts that may bring an app up
    this.kept = {}; // pictures and films taken here, by thread
    this.tests = 0; // tests in a terminal that drive one right now: none is turned off under them
    this.ours = {}; // what Huddl started: id, and which start of it that was
    this.restored = this.restore();
  }
  async restore() {
    const d = JSON.parse(await readFile(this.file, 'utf8').catch(() => '{}'));
    this.ours = { ...d.ours, ...this.ours };
    this.kept = d.kept ?? {};
    if (Object.keys(this.ours).length) this.arm();
  }
  save() {
    this.saving = (this.saving ?? Promise.resolve())
      .catch(() => {})
      .then(async () => {
        await mkdir(this.data, { recursive: true });
        await writeFile(`${this.file}.new`, JSON.stringify({ ours: this.ours, kept: this.kept }));
        await swap(`${this.file}.new`, this.file);
      });
    return this.saving.catch(e => console.error('Devices could not be saved:', e.message));
  }

  /* ---------- which there are ---------- */
  async all() {
    this.eng ??= Promise.resolve(this.engines(this.data)).then(l => {
      for (const e of l) e.onScreen = (id, s) => this.tell(id, { screen: s });
      return l;
    });
    return this.eng;
  }
  /** Whether there is anything to offer on this computer. */
  async any() {
    return (await this.all()).length > 0 && (await this.look()).length > 0;
  }
  /** As they were the last time somebody looked. Asking is a look, so the next answer is a new one. */
  list() {
    if (!this.at || this.now() - this.at > FRESH) this.look().catch(() => {});
    return this.known;
  }
  look(force, old = FRESH) {
    if (!force && this.at && this.now() - this.at < old) return Promise.resolve(this.known);
    this.looking ??= (async () => {
      await this.restored;
      const got = await Promise.all(
        (await this.all()).map(e =>
          e.list().then(
            l => l.map(d => ({ ...d, e })),
            () => [],
          ),
        ),
      );
      let gone = false;
      this.known = got.flat().map(({ e, ...d }) => {
        Object.defineProperty(d, 'e', { value: e }); // not part of what the page is told
        if (this.starting.has(d.id)) d.state = 'starting';
        d.ours = d.state === 'on' && this.ours[d.id] === d.since;
        return d;
      });
      for (const id of Object.keys(this.ours)) {
        const d = this.known.find(d => d.id === id);
        if (this.starting.has(id) || d?.ours || d?.state === 'starting') continue;
        delete this.ours[id]; // somebody else turned it off, or on again: it is not Huddl's any more
        gone = true;
      }
      if (gone) this.save();
      this.at = this.now();
      return this.known;
    })().finally(() => {
      this.looking = null;
    });
    return this.looking;
  }
  async find(id) {
    const d = this.known.find(d => d.id === id) ?? (await this.look(true)).find(d => d.id === id);
    if (!d) throw new Error('There is no such device here.');
    return d;
  }
  async awake(id) {
    const d = await this.find(id);
    if (d.state === 'on') return d;
    const now = (await this.look(true)).find(d => d.id === id);
    if (now?.state !== 'on') throw new Error(`${d.name} is not on.`);
    return now;
  }
  /** The one that fits a folder: its own, else one that is on already, else a plain phone. `foreign`: it is on for another project. */
  async prefer(folder, type) {
    const l = (await this.look()).filter(d => d.type !== 'tv' || type === 'tv'),
      want = await made(folder),
      fits = l.filter(d => !type || d.type === type),
      kind = d => !want || want === 'both' || d.kind === want,
      on = d => d.state === 'on' || d.state === 'starting',
      own = fits.filter(d => isOf(d, folder)),
      free = fits.filter(d => !ownerOf(d) && kind(d));
    return (
      own.find(on) ??
      free.find(on) ??
      own[0] ??
      free.filter(d => d.kind === 'ios').sort((a, b) => plainest(b) - plainest(a))[0] ??
      free[0] ??
      null
    );
  }
  foreign(d, folder) {
    const o = ownerOf(d);
    return o && !isOf(d, folder) ? o : '';
  }
  async view(folder, thread = '') {
    // The Preview tab asks again and again. Unless somebody is at work on an app, a list some seconds old will do.
    const devices = await this.look(false, this.eyes.size ? FRESH : 10_000),
      app = devices.length ? await made(folder) : '';
    const at = this.last.get(thread),
      live = devices.some(d => d.id === at && d.state === 'on') ? at : '';
    return { devices, app, live, pick: devices.length ? live || ((await this.prefer(folder))?.id ?? '') : '' };
  }
  builds(folder) {
    return builds(folder);
  }

  /* ---------- on and off ---------- */
  async boot(id) {
    await this.look(true); // it may have been turned off a moment ago
    const d = await this.find(id);
    if (d.state === 'on') return d;
    let going = this.starting.get(id);
    if (!going) {
      going = (async () => {
        this.tell(id, { state: 'starting' });
        // One at a time where it can be: one of Huddl's own that nobody uses makes room.
        for (const x of this.known) if (x.id !== id && this.idles(x.id)) await this.shut(x.id).catch(() => {});
        await d.e.boot(id);
        this.starting.delete(id);
        const now = (await this.look(true)).find(x => x.id === id);
        if (now?.state !== 'on') throw new Error(`${d.name} did not start.`);
        this.ours[id] = now.since;
        now.ours = true;
        this.use(id);
        await this.save();
        return now;
      })().finally(() => {
        this.starting.delete(id);
        this.at = 0;
      });
      this.starting.set(id, going);
    }
    return going;
  }
  /** A test in a terminal turns a phone on by itself and leaves it on. One it names is turned off again like any other Huddl
   * started, once nobody needs it. Before it begins, one that nobody has used for some minutes makes room. */
  async during(text) {
    if (!(await this.all()).length) return null;
    const longer = d =>
        this.known.some(x => x.name.length > d.name.length && x.name.includes(d.name) && text.includes(x.name)),
      names = d => text.includes(d.id) || (text.includes(d.name) && !longer(d)),
      was = new Set((await this.look(true)).filter(d => d.state !== 'off').map(d => d.id));
    for (const d of this.known) {
      if (names(d)) this.use(d.id);
      else if (this.idles(d.id)) await this.shut(d.id).catch(() => {});
    }
    this.tests++;
    return async () => {
      this.tests--;
      let more = false;
      for (const d of await this.look(true)) {
        if (d.state !== 'on' || !names(d)) continue;
        if (!was.has(d.id)) {
          this.ours[d.id] = d.since;
          d.ours = more = true;
        }
        this.use(d.id);
      }
      if (more) await this.save();
    };
  }
  /** Huddl started it, and nobody looks at it or has used it for some minutes. */
  idles(id) {
    const d = this.known.find(d => d.id === id);
    return !!d?.ours && !this.tests && !this.views.get(id)?.size && this.now() - (this.used.get(id) ?? 0) > 5 * 60_000;
  }
  /** Only what Huddl started, or what the user says themselves. */
  async shut(id, { user = false } = {}) {
    const d = await this.awake(id);
    if (!d.ours && !user) throw new Error(`${d.name} was on already, so it stays on.`);
    await d.e.off(id);
    delete this.ours[id];
    this.wheel.delete(id);
    this.held.delete(id);
    this.at = 0;
    this.tell(id, { state: 'off' });
    await this.save();
  }

  /* ---------- looking at it ---------- */
  tell(id, what) {
    if (!this.views.get(id)?.size) return;
    const b = piece(SAID, JSON.stringify(what));
    for (const v of this.views.get(id)) v.take(b);
  }
  /** Shows it live to one page until it is told to stop. take(bytes, picture): every piece, whole. */
  async watch(id, { key = '', jpeg = false, take }) {
    const d = await this.awake(id),
      view = { key, take, end: new AbortController(), log: null },
      set = this.views.get(id) ?? new Set();
    this.views.set(id, set);
    set.add(view);
    this.use(id);
    this.arm();
    const say = what => take(piece(SAID, JSON.stringify(what)));
    say({ state: 'on', held: this.held.has(id), wheel: this.wheel.get(id) ?? null, rec: this.recording.has(id) });
    const run = async () => {
      for (let tries = 0; !view.end.signal.aborted; tries++) {
        const began = this.now(),
          cut = new AbortController();
        view.again = () => cut.abort();
        try {
          await d.e.stream(id, {
            jpeg,
            take: (_, b) => take(b),
            signal: AbortSignal.any([view.end.signal, cut.signal]),
          });
        } catch (e) {
          if (view.end.signal.aborted) return;
          if (cut.signal.aborted) continue;
          const now = (await this.look(true)).find(x => x.id === id);
          if (now?.state !== 'on') return say({ state: now?.state === 'starting' ? 'starting' : 'off' });
          if (this.now() - began > 20_000) tries = 0;
          if (tries > 2) return say({ trouble: e.message });
        }
        await nap(600);
      }
    };
    view.done = run();
    this.front(id);
    return {
      stop: () => {
        if (view.end.signal.aborted) return;
        view.end.abort();
        view.log?.abort();
        set.delete(view);
        this.use(id);
        if (!set.size) this.give(id);
      },
      /** Too much is waiting to be sent: it begins again with a whole picture. */
      again: () => view.again?.(),
    };
  }
  /** The app in front, said to whoever looks. */
  async front(id, sure) {
    const d = this.known.find(d => d.id === id),
      app = d ? await d.e.front(id, sure).catch(() => '') : '';
    if (app) this.tell(id, { app });
    return app;
  }
  async logs(id, key, on) {
    const d = await this.awake(id),
      v = [...(this.views.get(id) ?? [])].find(v => v.key === key);
    if (!v) throw new Error('Open the device first.');
    v.log?.abort();
    v.log = null;
    if (!on) return '';
    const app = await d.e.front(id, true),
      wait = [];
    if (!app || app === 'com.apple.springboard') throw new Error('Open an app first. What it says shows up here.');
    v.log = new AbortController();
    const say = () => v.take(piece(SAID, JSON.stringify({ log: wait.splice(0).slice(-300) })));
    await d.e.logs(
      id,
      app,
      line => {
        if (wait.push(line) === 1) setTimeout(say, 150); // many lines at once are one piece
      },
      v.log.signal,
    );
    return app;
  }
  async shot(id) {
    const d = await this.awake(id);
    this.use(id);
    const [bytes, app] = await Promise.all([d.e.shot(id), d.e.front(id, true).catch(() => '')]);
    return { bytes, ...sizeOf(bytes), app };
  }
  async tree(id) {
    const d = await this.awake(id);
    this.use(id);
    return d.e.tree(id);
  }

  /* ---------- hands on it ---------- */
  /** What the user does on it. If somebody else is at work there, it is the user's from this moment on. */
  async input(id, list) {
    const d = await this.awake(id);
    this.use(id);
    if (this.held.has(id)) this.held.set(id, this.now());
    else if (this.wheel.has(id)) this.take(id);
    let ok = true;
    for (const e of (Array.isArray(list) ? list : []).slice(0, 200)) {
      const c = checked(e);
      if (!c) continue;
      if (c.text) await d.e.type(id, c.text);
      else ok = (await (c.usage === undefined ? d.e.touch(id, c) : d.e.key(id, c))) !== false && ok;
    }
    return ok;
  }
  take(id) {
    this.held.set(id, this.now());
    this.tell(id, { held: true });
  }
  give(id) {
    if (this.held.delete(id)) this.tell(id, { held: false });
  }
  has(id) {
    const at = this.held.get(id);
    if (at !== undefined && this.now() - at > HELD) this.give(id);
    return this.held.has(id);
  }
  /** Before a model does something there. It waits for the user to be done, for a while. */
  async mine(id, who, ms = 30_000) {
    const until = Date.now() + ms;
    while (this.has(id)) {
      if (Date.now() > until)
        throw new Error(
          'The user has the device in their own hands right now. Go on with something else, and look again later: the screen will be another one.',
        );
      await nap(300);
    }
    this.use(id);
    this.drive(id, who);
  }
  /** Who is at work on it, and where. x and y: shares of the screen. */
  drive(id, who) {
    const now = { ...this.wheel.get(id), x: null, y: null, ...who, at: this.now() };
    this.wheel.set(id, now);
    if (now.thread) this.last.set(now.thread, id);
    this.tell(id, { wheel: now });
  }
  leave(id) {
    if (this.wheel.delete(id)) this.tell(id, { wheel: null });
  }

  /* ---------- apps ---------- */
  async open(id, app, { by = 'user', thread = '', folder = '' } = {}) {
    const d = await this.awake(id);
    this.use(id);
    const pid = await d.e.open(id, app);
    if (pid) this.seen.add(`${id} ${pid}`);
    this.crashes.set(id, this.now());
    this.tell(id, { app });
    if (thread) this.last.set(thread, id);
    this.emit('ran', { id, name: d.name, app, folder, thread, by });
    return pid;
  }
  async install(id, file) {
    const d = await this.awake(id);
    this.use(id);
    return d.e.install(id, full(file));
  }
  /** Any of the smaller things: set, press, link, push, apps, close, reset, state. */
  async does(id, what, ...a) {
    const d = await this.awake(id);
    this.use(id);
    return d.e[what](id, ...a);
  }
  async film(id, on) {
    const d = await this.awake(id);
    this.use(id);
    if (on) {
      if (this.recording.has(id)) throw new Error('It is recording already.');
      this.recording.set(id, await d.e.record(id, true));
      this.tell(id, { rec: true });
      return null;
    }
    const token = this.recording.get(id);
    if (!token) throw new Error('It is not recording.');
    this.recording.delete(id);
    this.tell(id, { rec: false });
    return d.e.record(id, false, token);
  }
  /** What went wrong with an app there since it was opened. Said once. */
  async crash(id) {
    const from = this.crashes.get(id),
      d = this.known.find(d => d.id === id);
    if (!from || !d) return null;
    const c = await d.e.crash(id, from).catch(() => null);
    if (c) {
      this.crashes.set(id, c.at + 1);
      // Its own last words say more than the name of a signal.
      c.said = (await d.e.lately(id, c.app, 40).catch(() => [])).slice(-3).map(x => x.replace(STAMP, '').slice(0, 400));
      const last = c.said.findLast(x => /fatal error|precondition|exception|assert|failed to|terminating/i.test(x));
      if (last && /^(EXC_|SIG)/.test(c.why)) c.why = last.replace(/^\S+\.swift:\d+: /, '');
      this.tell(id, { crash: c });
    }
    return c;
  }

  /* ---------- what was taken here ---------- */
  keep(thread, item) {
    this.kept[thread] = [...(this.kept[thread] ?? []), { ...item, at: new Date().toISOString() }].slice(-200);
    this.save();
  }
  taken(thread) {
    return this.kept[thread] ?? [];
  }

  /* ---------- an app somebody brought up by themselves ---------- */
  /** Every step of a model passes by here. One that may bring up an app has the list of what runs looked at while it goes on. */
  async saw(t, act) {
    if (act.kind !== 'run' || !['running', 'done', 'failed', 'stopped'].includes(act.state)) return;
    const text = act.detail ?? '',
      own = BUILDS.test(text);
    if (!own && !SCRIPT.test(text)) return;
    if (!(await this.all()).length || (!own && !this.eyes.has(act.id) && !(await made(this.folder(t))))) return;
    if (act.state === 'running')
      this.eyes.set(act.id, {
        thread: t.id,
        by: act.by,
        folder: full(act.folder) || this.folder(t),
        from: Date.parse(act.began ?? act.at),
        until: Infinity,
      });
    else if (this.eyes.has(act.id)) this.eyes.get(act.id).until = this.now() + 12_000;
    else return;
    if (!this.peeking)
      this.peeking = this.peek().finally(() => {
        this.peeking = null;
      });
  }
  async peek() {
    for (let i = 0; this.eyes.size; i++) {
      for (const [id, x] of this.eyes) if (this.now() > x.until) this.eyes.delete(id);
      if (!this.eyes.size) return;
      await this.ranNow(i % 3 === 0).catch(() => {});
      await nap(this.peekMs ?? 3000);
    }
  }
  async ranNow(android) {
    const all = [...this.eyes.values()].sort((a, b) => b.from - a.from);
    if (process.platform === 'darwin')
      for (const p of started(await this.ps())) {
        const key = `${p.id} ${p.pid}`,
          who = !this.seen.has(key) && all.find(x => p.at >= x.from - 2000);
        if (!who) continue;
        this.seen.add(key);
        await this.came(p.id, (await infoOf(p.bundle)).id || p.name, who);
      }
    if (!android) return;
    for (const d of await this.look()) {
      if (d.kind !== 'android' || d.state !== 'on') continue;
      const app = await d.e.front(d.id),
        pid = app && (await d.e.sh(d.id, 'pidof', app).catch(() => '')).trim(),
        key = `${d.id} ${pid}`;
      if (!pid || this.seen.has(key)) continue;
      this.seen.add(key);
      if (this.fronts?.has(d.id) && !/^com\.(android|google)\./.test(app)) await this.came(d.id, app, all[0]);
      (this.fronts ??= new Set()).add(d.id); // what was in front when the looking began is nobody's doing
    }
  }
  async came(id, app, { thread, by, folder }) {
    const d = await this.find(id).catch(() => null);
    if (!d) return;
    this.use(id);
    this.crashes.set(id, this.now());
    this.tell(id, { app });
    if (thread) this.last.set(thread, id);
    this.emit('ran', { id, name: d.name, app, folder, thread, by });
  }

  /* ---------- putting it away ---------- */
  use(id) {
    this.used.set(id, this.now());
    this.arm();
  }
  arm() {
    if (this.timer) return;
    this.timer = setInterval(() => this.sweep().catch(() => {}), Math.min(20_000, this.rest));
    this.timer.unref?.();
    this.listen();
  }
  // A crash report is a file that appears. The folder is listened to, not read over and over.
  listen() {
    if (process.platform !== 'darwin' || this.ear) return;
    try {
      let due = null;
      this.ear = watch(path.join(HOME, 'Library/Logs/DiagnosticReports'), (_, f) => {
        if (!f?.endsWith('.ips') || due) return;
        due = setTimeout(() => {
          due = null;
          for (const id of this.views.keys()) if (this.views.get(id).size) this.crash(id);
        }, 800);
      });
      this.ear.unref?.();
      this.ear.on('error', () => {});
    } catch {}
  }
  async sweep() {
    const now = this.now(),
      still = id => !this.views.get(id)?.size && !this.recording.has(id) && now - (this.used.get(id) ?? 0) > this.rest,
      all = await this.all();
    for (const [id, w] of this.wheel) if (now - w.at > 12_000) this.leave(id);
    let busy = false;
    for (const id of new Set([...this.used.keys(), ...Object.keys(this.ours)])) {
      this.has(id);
      if (!still(id)) {
        busy = true;
        continue;
      }
      for (const e of all) if (e.live(id)) e.drop(id);
      if (!this.ours[id]) {
        this.used.delete(id);
        continue;
      }
      if (!this.used.has(id)) this.used.set(id, now); // from before a restart: it gets its time as well
      if (this.eyes.size || this.tests || now - this.used.get(id) < this.idle) {
        busy = true;
        continue;
      }
      this.used.delete(id);
      await this.shut(id).catch(() => {});
    }
    if (busy || this.wheel.size) return;
    clearInterval(this.timer);
    this.timer = null;
    this.ear?.close();
    this.ear = null;
  }
  /** Huddl closes. What showed them ends with it; what is on stays on until it is open again. */
  close() {
    clearInterval(this.timer);
    this.ear?.close();
    this.eng?.then(l => {
      for (const e of l) for (const d of this.known) if (e.live(d.id)) e.drop(d.id);
    });
  }
}
/** The apps that run in simulators, with when they were started. */
export function started(ps) {
  const at = new Map();
  const plain = ps
    .split('\n')
    .map(l => {
      const m = /^\s*(\d+)\s+(\w{3}\s+\w{3}\s+\d+\s+[\d:]+\s+\d{4})\s+(.*)$/.exec(l);
      if (!m?.[3].includes('CoreSimulator')) return '';
      at.set(+m[1], Date.parse(m[2]));
      return `${m[1]} ${m[3]}`;
    })
    .filter(Boolean)
    .join('\n');
  return running(plain).map(p => ({ ...p, at: at.get(p.pid) }));
}
// Newer and plainer first: an iPhone 17 rather than an iPhone 17 Pro Max or one of the year before.
const plainest = d => {
  const n = +(/\d+/.exec(d.model)?.[0] ?? 0),
    os = +(/[\d.]+/.exec(d.os)?.[0] ?? 0);
  return (
    (d.type === 'phone' ? 1e6 : 0) + os * 1e4 + n * 10 - (/(Pro|Max|Plus|Air|\de\b|mini|SE)/.test(d.model) ? 5 : 0)
  );
};
const share = v => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : null);
/** One touch or key from the page, and nothing else. */
export function checked(e) {
  if (typeof e?.text === 'string') return e.text.length <= 2000 && e.text ? { text: e.text } : null;
  if (Number.isInteger(e?.usage))
    return ['down', 'up'].includes(e.type) && e.usage > 0 && e.usage < 0xe8 ? { type: e.type, usage: e.usage } : null;
  const [x, y] = [share(e?.x), share(e?.y)];
  if (x === null || y === null) return null;
  if (e.type === 'scroll')
    return Number.isFinite(e.dx) && Number.isFinite(e.dy)
      ? { type: 'scroll', x, y, dx: Math.max(-1, Math.min(1, e.dx)), dy: Math.max(-1, Math.min(1, e.dy)) }
      : null;
  if (!['begin', 'move', 'end'].includes(e.type)) return null;
  const [x2, y2] = [share(e.x2), share(e.y2)];
  return {
    type: e.type,
    x,
    y,
    ...(x2 !== null && y2 !== null ? { x2, y2 } : {}),
    ...([1, 2, 3, 4].includes(e.edge) ? { edge: e.edge } : {}),
  };
}
