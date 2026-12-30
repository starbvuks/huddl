// Apple's simulators, through simctl and through what shows them (helper.mjs). Every call names its simulator, and nothing here ever goes through a shell or opens Simulator.app.
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, readFile, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { HOME, run, start } from '../platform.mjs';
import { Helper, TAG, piece, pieces } from './helper.mjs';
import { keysFor } from './keyboard.mjs';
import { fetched } from './parts.mjs';

const SETS = `${path.sep}CoreSimulator${path.sep}Devices${path.sep}`,
  BUNDLE = /^[A-Za-z0-9][\w.-]{1,200}$/,
  REPORTS = path.join(HOME, 'Library/Logs/DiagnosticReports'),
  SIZES = ['small', 'large', 'extra-extra-large', 'accessibility-large'],
  TURNS = ['portrait', 'landscape_left', 'portrait_upside_down', 'landscape_right'],
  MAY = ['all', 'calendar', 'contacts', 'location', 'location-always', 'photos', 'microphone', 'motion', 'reminders'],
  // Consumer page of a keyboard: how a phone's own buttons are told apart.
  BUTTONS = { lock: [12, 0x30], up: [12, 0xe9], down: [12, 0xea], siri: [12, 0xcf] };
export const app = id => {
  if (!BUNDLE.test(String(id ?? ''))) throw new Error('That is not the name of an app.');
  return String(id);
};
/** Where simctl is. Asked for in this way no Mac without Xcode puts up a window that offers to install it. */
export async function simctl() {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') return null;
  const dir =
      process.env.DEVELOPER_DIR || (await run('/usr/bin/xcode-select', ['-p']).catch(() => ({ stdout: '' }))).stdout,
    at = dir && path.join(dir.trim(), 'usr/bin/simctl');
  return at && existsSync(at) ? at : null;
}
/** What simctl lists, as Huddl shows it. Watches and televisions are left out: there is nothing to touch on them. */
export function read(json) {
  const out = [];
  for (const [runtime, list] of Object.entries(json.devices ?? {})) {
    const os = runtime
      .split('.')
      .at(-1)
      .replace(/^(\w+?)-/, '$1 ')
      .replaceAll('-', '.');
    if (!/^iOS /.test(os)) continue;
    for (const d of list) {
      const type = String(d.deviceTypeIdentifier ?? '');
      if (d.isAvailable === false || !/iPhone|iPad/.test(type)) continue;
      out.push({
        id: d.udid,
        kind: 'ios',
        name: d.name,
        model: type
          .split('.')
          .at(-1)
          .replace(/-(?=\d+-?inch)/, ' ')
          .replaceAll('-', ' '),
        type: /iPad/.test(type) ? 'tablet' : 'phone',
        os,
        state: { Booted: 'on', Booting: 'starting', 'Shutting Down': 'stopping' }[d.state] ?? 'off',
        since: d.lastBootedAt ?? d.lastUsedAt ?? '', // of one that is on, both are when it was started
      });
    }
  }
  return out;
}
/** Which apps of a developer run in which simulator. One look at the process list says it for all of them. */
export function running(ps) {
  const out = [];
  for (const line of ps.split('\n')) {
    const at = line.indexOf(SETS),
      m = at > 0 && /^\s*(\d+)\s/.exec(line),
      inside = m && line.slice(at + SETS.length),
      hit =
        inside &&
        /^([0-9A-F-]{36})\/data\/Containers\/Bundle\/Application\/[0-9A-F-]+\/([^/]+)\.app\/([^/]+)$/.exec(inside);
    if (!hit || !(hit[3] === hit[2] || hit[3].startsWith(`${hit[2]} `))) continue; // not its extensions
    const from = line.indexOf('/', m[0].length - 1),
      bundle = line.slice(from, line.indexOf('.app/', at) + 4);
    out.push({ id: hit[1], pid: +m[1], name: hit[2], bundle });
  }
  return out;
}

// A spot as somebody holding it sees it, on the glass as it is built. The same turns as in serve-sim's own page.
const glass = (turn, x, y) =>
    ({ landscape_left: [y, 1 - x], landscape_right: [1 - y, x], portrait_upside_down: [1 - x, 1 - y] })[turn] ?? [x, y],
  EDGE = { landscape_left: 4, landscape_right: 1, portrait_upside_down: 2 }; // where the lower edge is then

export class Ios {
  constructor({ data, tool, ctl, parts = fetched, helper = o => new Helper(o), launchOut = true }) {
    Object.assign(this, { data, tool, parts, newHelper: helper, launchOut });
    this.ctl = ctl ?? ((args, o) => run(this.tool, args, { maxBuffer: 2 ** 26, timeout: 60_000, ...o }));
    this.helpers = new Map();
    this.pids = new Map(); // file: the process that writes to it
    this.turns = new Map();
  }
  async list() {
    return read(JSON.parse((await this.ctl(['list', 'devices', '-j'])).stdout));
  }
  async boot(id) {
    await this.ctl(['boot', id]).catch(e => {
      if (!/current state: Booted/.test(e.stderr ?? '')) throw plain(e);
    });
    await this.ctl(['bootstatus', id], { timeout: 240_000 }).catch(e => {
      throw plain(e);
    });
  }
  async off(id) {
    this.drop(id);
    await this.ctl(['shutdown', id]).catch(e => {
      if (!/current state: Shutdown/.test(e.stderr ?? '')) throw plain(e);
    });
  }

  /* ---------- what shows it ---------- */
  async helper(id) {
    let h = this.helpers.get(id);
    if (!h || h.gone) {
      const main = await this.parts(path.join(this.data, 'parts'));
      h = this.helpers.get(id);
      if (!h || h.gone) {
        h = this.newHelper({ id, main, home: path.join(this.data, 'run') });
        this.helpers.set(id, h);
        h.onEnd = () => this.helpers.get(id) === h && this.helpers.delete(id);
        h.onScreen = s => {
          this.turns.set(id, s.orientation ?? 'portrait');
          this.onScreen?.(id, this.screenOf(s));
        };
      }
    }
    await h.up();
    return h;
  }
  screenOf(s) {
    return { w: s.width, h: s.height, turn: s.orientation ?? 'portrait' };
  }
  drop(id) {
    this.helpers.get(id)?.stop();
    this.helpers.delete(id);
  }
  live(id) {
    return this.helpers.has(id);
  }
  /** Sends the picture on, piece by piece, until `signal` says it is enough. */
  async stream(id, { jpeg = false, take, signal }) {
    const h = await this.helper(id);
    if (h.screen) this.onScreen?.(id, this.screenOf(h.screen));
    const r = await h.stream(jpeg ? 'mjpeg' : 'avcc', signal);
    if (!r.ok) throw new Error('The simulator shows no picture.');
    const eat = jpeg ? jpegs(b => take(4, piece(4, b))) : pieces(take);
    for await (const chunk of r.body) eat(chunk);
  }
  async shot(id) {
    const live = this.helpers.get(id);
    if (live?.url) {
      const r = await live.ask('/screenshot').catch(() => null);
      if (r?.ok) return this.upright(id, Buffer.from(await r.arrayBuffer()));
    }
    const file = path.join(this.data, `shot-${process.pid}-${Date.now()}.png`);
    await mkdir(this.data, { recursive: true });
    try {
      await this.ctl(['io', id, 'screenshot', '--type=png', file]);
      return await readFile(file);
    } catch (e) {
      throw plain(e);
    } finally {
      await rm(file, { force: true });
    }
  }
  // The picture comes as the glass is built. Held sideways, it is turned as somebody holding it sees it.
  async upright(id, bytes) {
    const by = { landscape_left: 90, landscape_right: 270, portrait_upside_down: 180 }[this.turns.get(id)];
    if (!by) return bytes;
    const file = path.join(this.data, `turn-${process.pid}-${Date.now()}.jpg`);
    await mkdir(this.data, { recursive: true });
    try {
      await writeFile(file, bytes);
      await run('/usr/bin/sips', ['-r', String(by), file]);
      return await readFile(file);
    } finally {
      await rm(file, { force: true });
    }
  }

  /* ---------- hands on it ---------- */
  async touch(id, e) {
    const h = await this.helper(id),
      turn = this.turns.get(id),
      [x, y] = glass(turn, e.x, e.y);
    if (e.type === 'scroll') {
      const [a, b] = glass(turn, 0, 0),
        [c, d] = glass(turn, e.dx, e.dy);
      return h.send(TAG.scroll, { dx: c - a, dy: d - b, x, y });
    }
    if (e.x2 !== undefined) {
      const [x2, y2] = glass(turn, e.x2, e.y2);
      return h.send(TAG.two, { type: e.type, x1: x, y1: y, x2, y2 });
    }
    return h.send(TAG.touch, { type: e.type, x, y, ...(e.edge ? { edge: EDGE[turn] ?? e.edge } : {}) });
  }
  async key(id, e) {
    const h = await this.helper(id);
    return h.send(TAG.key, { type: e.type, usage: e.usage });
  }
  async press(id, name) {
    const h = await this.helper(id);
    if (name === 'home') return h.send(TAG.button, { button: 'home' });
    if (name === 'enter' || name === 'delete' || name === 'escape') {
      for (const k of keysFor(name)) await h.send(TAG.key, k);
      return true;
    }
    const b = Object.hasOwn(BUTTONS, name) && BUTTONS[name];
    if (!b) throw new Error('Buttons: home, lock, up, down, siri, enter, delete, escape.');
    return h.send(TAG.button, { page: b[0], usage: b[1], phase: 'press', button: '' });
  }
  async type(id, text) {
    const h = await this.helper(id),
      keys = keysFor('text', text);
    if (keys) {
      for (const k of keys) if (!(await h.send(TAG.key, k))) throw new Error('The simulator did not take the keys.');
      return;
    }
    // Letters no key has go over the simulator's own pasteboard. The Mac's is never touched.
    await this.put(id, text);
    for (const k of keysFor('paste')) await h.send(TAG.key, k);
  }
  put(id, text) {
    return new Promise((ok, no) => {
      const c = start(this.tool, ['pbcopy', id], { stdio: ['pipe', 'ignore', 'ignore'] });
      c.on('error', no);
      c.on('close', code => (code ? no(new Error('The text could not be put in.')) : ok()));
      c.stdin.on('error', () => {});
      c.stdin.end(text);
    });
  }
  async tree(id) {
    const h = await this.helper(id);
    let why = '';
    // Right after it was started there is no app in front yet, and it says so.
    for (let i = 0; i < 8; i++) {
      const r = await h.ask('/ax/snapshot');
      if (r.ok) {
        const d = await r.json();
        return {
          screen: { w: d.screen.width, h: d.screen.height },
          nodes: d.nodes.map(n => ({
            ref: n.ref,
            role: n.role || n.type,
            label: n.label ?? '',
            value: n.value ?? '',
            name: n.id ?? '',
            off: n.enabled === false,
            x: n.frame.x,
            y: n.frame.y,
            w: n.frame.width ?? n.frame.w,
            h: n.frame.height ?? n.frame.h,
          })),
        };
      }
      why = (await r.json().catch(() => ({}))).message ?? '';
      await new Promise(o => setTimeout(o, 700));
    }
    throw new Error(`What is on the screen cannot be read right now. ${why}`.trim());
  }
  /** Presses something by its reference, and says what is different once the screen is still again. */
  async tap(id, ref, long) {
    const h = await this.helper(id),
      r = await h.ask('/ax/act', {
        body: { ref, action: long ? 'longpress' : 'tap', settle: true, timeoutMs: 5000 },
      }),
      d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.message ?? 'That could not be pressed. Look again.');
    return d.diff ?? null;
  }
  async settle(id) {
    const h = await this.helper(id);
    await h.ask('/ax/settle', { ms: 8000 }).catch(() => null);
  }

  /* ---------- apps ---------- */
  /** The app in front. Without `sure` it is only asked for where something shows the device already. */
  async front(id, sure) {
    const h = sure ? await this.helper(id) : this.helpers.get(id);
    if (!h?.url) return '';
    const r = await h.ask('/foreground', { ms: 4000 }).catch(() => null);
    return r?.ok ? ((await r.json()).bundleId ?? '') : '';
  }
  async apps(id) {
    const { stdout } = await this.ctl(['listapps', id]),
      { stdout: json } = await piped('/usr/bin/plutil', ['-convert', 'json', '-o', '-', '-'], stdout);
    return Object.values(JSON.parse(json))
      .map(a => ({
        app: a.CFBundleIdentifier,
        name: a.CFBundleDisplayName || a.CFBundleName,
        own: a.ApplicationType === 'User',
      }))
      .sort((a, b) => b.own - a.own || a.name.localeCompare(b.name));
  }
  outFile(id, what) {
    return path.join(this.data, 'out', `${id}-${app(what)}.txt`);
  }
  async open(id, what) {
    app(what);
    const file = this.outFile(id, what);
    await mkdir(path.dirname(file), { recursive: true });
    await rm(file, { force: true });
    // What the app prints and logs goes into a file, as it does into Xcode's window. That costs nothing until it is read.
    const { stdout } = await this.ctl(
      ['launch', '--terminate-running-process', `--stdout=${file}`, `--stderr=${file}`, id, what],
      {
        env: {
          ...process.env,
          SIMCTL_CHILD_NSUnbufferedIO: 'YES',
          SIMCTL_CHILD_OS_ACTIVITY_DT_MODE: 'enable',
          SIMCTL_CHILD_IDELogRedirectionPolicy: 'oslogToStdio',
        },
      },
    ).catch(e => {
      throw plain(e);
    });
    const pid = +(/:\s*(\d+)\s*$/.exec(stdout)?.[1] ?? 0);
    this.pids.set(file, pid);
    return pid;
  }
  /** The file an app writes to, unless it runs by now without it: somebody opened it by hand, or from a shell. */
  async written(id, what) {
    const file = this.outFile(id, what);
    if (!existsSync(file)) return '';
    const { stdout } = await run('/bin/ps', ['-axo', 'pid=,command='], { maxBuffer: 2 ** 26 });
    for (const p of running(stdout))
      if (p.id === id && p.pid !== this.pids.get(file) && (await infoOf(p.bundle)).id === what) return '';
    return file;
  }
  async install(id, file) {
    const at = await realpath(file).catch(() => null);
    if (!at || !/\.(app|ipa)$/i.test(at)) throw new Error('That is not an app for a simulator. It ends in .app.');
    await this.ctl(['install', id, at], { timeout: 180_000 }).catch(e => {
      throw plain(e);
    });
    return infoOf(at).then(i => i.id);
  }
  async close(id, what) {
    await this.ctl(['terminate', id, app(what)]).catch(() => {});
  }
  /** As if it had just been installed: what it kept is gone, the app stays. */
  async reset(id, what) {
    await this.close(id, what);
    const { stdout } = await this.ctl(['get_app_container', id, app(what), 'data']).catch(e => {
        throw plain(e);
      }),
      at = await realpath(stdout.trim()),
      inside = new RegExp(`/CoreSimulator/Devices/${id}/data/Containers/Data/Application/[0-9A-F-]{36}$`);
    if (!inside.test(at)) throw new Error('This app keeps its things somewhere else, so they were left alone.');
    for (const f of await readdir(at))
      if (!f.startsWith('.'))
        for (const x of await readdir(path.join(at, f)).catch(() => []))
          await rm(path.join(at, f, x), { recursive: true, force: true });
    await this.ctl(['privacy', id, 'reset', 'all', what]).catch(() => {});
  }

  /* ---------- how it is set ---------- */
  async state(id) {
    const ask = async (...a) => (await this.ctl(['ui', id, ...a]).catch(() => ({ stdout: '' }))).stdout.trim(),
      [look, text] = await Promise.all([ask('appearance'), ask('content_size')]);
    return { look, text, sizes: SIZES, turn: this.turns.get(id) ?? 'portrait' };
  }
  async set(id, what, v) {
    const go = (...a) =>
      this.ctl(a).catch(e => {
        throw plain(e);
      });
    if (what === 'look') return go('ui', id, 'appearance', v === 'dark' ? 'dark' : 'light');
    if (what === 'text') {
      if (!SIZES.includes(v)) throw new Error(`Text sizes: ${SIZES.join(', ')}.`);
      return go('ui', id, 'content_size', v);
    }
    if (what === 'turn') {
      const now = TURNS.indexOf(this.turns.get(id) ?? 'portrait'),
        turn = v === 'next' ? TURNS[[1, 0, 1, 0][now]] : v === 'landscape' ? 'landscape_left' : v;
      if (!TURNS.includes(turn)) throw new Error('Hold it portrait or landscape.');
      const h = await this.helper(id);
      await h.send(TAG.turn, { orientation: turn });
      this.turns.set(id, turn);
      return this.onScreen?.(id, { ...(h.screen ? this.screenOf(h.screen) : {}), turn });
    }
    if (what === 'place') return v ? go('location', id, 'set', `${v.lat},${v.lng}`) : go('location', id, 'clear');
    if (what === 'bar')
      return v
        ? go(
            ...['status_bar', id, 'override', '--time', '9:41', '--batteryState', 'charged', '--batteryLevel', '100'],
            ...['--wifiBars', '3', '--cellularMode', 'active', '--cellularBars', '4'],
          )
        : go('status_bar', id, 'clear');
    if (what === 'may') {
      if (!MAY.includes(v.what)) throw new Error(`Permissions: ${MAY.join(', ')}.`);
      const how = { yes: 'grant', no: 'revoke', ask: 'reset' }[v.how];
      if (!how) throw new Error('Say yes, no or ask.');
      return go('privacy', id, how, v.what, app(v.app));
    }
    if (what === 'memory') return (await this.helper(id)).send(TAG.memory, {});
    throw new Error('That cannot be set here.');
  }
  async link(id, url) {
    await this.ctl(['openurl', id, url]).catch(e => {
      throw plain(e);
    });
  }
  async push(id, what, note) {
    const file = path.join(this.data, `push-${Date.now()}.json`);
    await mkdir(this.data, { recursive: true });
    await writeFile(file, JSON.stringify(note));
    try {
      await this.ctl(['push', id, app(what), file]);
    } catch (e) {
      throw plain(e);
    } finally {
      await rm(file, { force: true });
    }
  }
  async record(id, on, token) {
    const h = await this.helper(id);
    if (on) {
      const r = await h.ask('/recording/start', { body: {} });
      if (!r.ok) throw new Error('It is not recording.');
      return (await r.json()).token;
    }
    const r = await h.ask('/recording/stop', { body: { token }, ms: 90_000 });
    if (!r.ok) throw new Error('The recording was lost.');
    return Buffer.from(await r.arrayBuffer());
  }

  /* ---------- what it says ---------- */
  /** What an app prints and logs, line by line, until `signal`. One Huddl opened writes it to a file; any other is listened to. */
  async logs(id, what, take, signal) {
    const file = await this.written(id, what);
    if (file) return tail(file, take, signal);
    const name = (await this.info(id, what)).run,
      c = start(this.tool, [
        ...['spawn', id, 'log', 'stream', '--style', 'compact', '--level', 'info'],
        ...['--predicate', `process == ${JSON.stringify(name)}`],
      ]);
    signal.addEventListener('abort', () => c.kill(), { once: true });
    lines(c.stdout, take);
    c.on('error', () => {});
  }
  async lately(id, what, most = 60) {
    const file = await this.written(id, what);
    if (file) return (await last(file)).split('\n').filter(Boolean).slice(-most);
    const name = (await this.info(id, what)).run,
      { stdout } = await this.ctl(
        [
          ...['spawn', id, 'log', 'show', '--last', '2m', '--style', 'compact', '--info'],
          ...['--predicate', `process == ${JSON.stringify(name)}`],
        ],
        { timeout: 40_000 },
      );
    return stdout.split('\n').slice(1).filter(Boolean).slice(-most);
  }
  async info(id, what) {
    const { stdout } = await this.ctl(['get_app_container', id, app(what), 'app']).catch(e => {
      throw plain(e);
    });
    return infoOf(stdout.trim());
  }
  /** The newest report of an app that went down in there, since `from`. */
  async crash(id, from) {
    const names = (await readdir(REPORTS).catch(() => [])).filter(f => f.endsWith('.ips'));
    for (const f of names.sort().reverse()) {
      const at = path.join(REPORTS, f),
        s = await stat(at).catch(() => null);
      if (!s || s.mtimeMs < from) continue;
      const got = crashIn(await readFile(at, 'utf8').catch(() => ''), id);
      if (got) return { ...got, at: s.mtimeMs };
    }
    return null;
  }
}

/** What a crash report says, in a few lines. Null when it is about something else on this Mac. */
export function crashIn(text, id) {
  const cut = text.indexOf('\n');
  try {
    const head = JSON.parse(text.slice(0, cut)),
      d = JSON.parse(text.slice(cut + 1));
    if (
      !String(d.procPath).includes(`${SETS}${id}${path.sep}`) &&
      d.coalitionName !== `com.apple.CoreSimulator.SimDevice.${id}`
    )
      return null;
    const th = d.threads?.[d.faultingThread ?? 0],
      own = (th?.frames ?? [])
        .filter(x => x.symbol && d.usedImages?.[x.imageIndex]?.name === d.procName)
        .slice(0, 4)
        .map(x => (x.sourceFile ? `${x.symbol} (${x.sourceFile}:${x.sourceLine})` : x.symbol)),
      asi = Object.values(d.asi ?? {})
        .flat()
        .join(' ')
        .replace(/\/\S+\/(?=[^/\s]+\.swift)/g, '');
    return {
      app: d.bundleInfo?.CFBundleIdentifier ?? head.bundleID ?? '',
      name: head.app_name ?? d.procName,
      why: [asi || [d.exception?.type, d.exception?.signal, d.termination?.indicator].filter(Boolean).join(', ')]
        .join('')
        .slice(0, 400),
      where: own,
    };
  } catch {
    return null;
  }
}
/** What an app says about itself. */
export async function infoOf(at) {
  const { stdout } = await run('/usr/bin/plutil', ['-convert', 'json', '-o', '-', path.join(at, 'Info.plist')]).catch(
      () => ({ stdout: '{}' }),
    ),
    i = JSON.parse(stdout);
  return {
    id: i.CFBundleIdentifier ?? '',
    name: i.CFBundleDisplayName || i.CFBundleName || path.basename(at, '.app'),
    run: i.CFBundleExecutable ?? path.basename(at, '.app'),
  };
}
const plain = e =>
  new Error(
    String(e.stderr || e.message)
      .split('\n')
      .map(l => l.trim())
      .filter(l => l && !/^(An error was encountered|Command failed|Underlying error|\(domain=)/i.test(l))
      .slice(0, 3)
      .join(' ')
      .slice(0, 400) || 'The simulator did not do that.',
  );
const piped = (cmd, args, text) =>
  new Promise((ok, no) => {
    const c = start(cmd, args, { stdio: 'pipe' }),
      out = [];
    c.stdout.on('data', d => out.push(d));
    c.on('error', no);
    c.on('close', code =>
      code ? no(new Error('That could not be read.')) : ok({ stdout: Buffer.concat(out).toString() }),
    );
    c.stdin.on('error', () => {});
    c.stdin.end(text);
  });
export function lines(stream, take) {
  let rest = '';
  stream.setEncoding?.('utf8');
  stream.on('data', d => {
    const l = (rest + d).split('\n');
    rest = l.pop().slice(-8000);
    for (const x of l) if (x.trim()) take(x.slice(0, 2000));
  });
}
const last = async (file, most = 200_000) => {
  const { size } = await stat(file),
    out = [];
  for await (const d of createReadStream(file, { start: Math.max(0, size - most) })) out.push(d);
  return Buffer.concat(out).toString();
};
async function tail(file, take, signal) {
  for (const l of (await last(file)).split('\n').slice(-200)) if (l.trim()) take(l.slice(0, 2000));
  let at = (await stat(file)).size,
    rest = '';
  const look = async () => {
    const s = await stat(file).catch(() => null);
    if (!s) return;
    if (s.size < at) at = 0; // opened again, so it begins again
    if (s.size === at) return;
    const out = [];
    for await (const d of createReadStream(file, { start: at, end: s.size - 1 })) out.push(d);
    at = s.size;
    const l = (rest + Buffer.concat(out).toString()).split('\n');
    rest = l.pop();
    for (const x of l.slice(-400)) if (x.trim()) take(x.slice(0, 2000));
  };
  let busy = false;
  const t = setInterval(async () => {
    if (busy) return;
    busy = true;
    await look().catch(() => {});
    busy = false;
  }, 400);
  signal.addEventListener('abort', () => clearInterval(t), { once: true });
}
/** The pictures in a stream of JPEGs, one by one. */
export function jpegs(take) {
  let rest = Buffer.alloc(0);
  return chunk => {
    rest = rest.length ? Buffer.concat([rest, chunk]) : Buffer.from(chunk.buffer, chunk.byteOffset, chunk.length);
    for (;;) {
      const head = rest.indexOf('\r\n\r\n');
      if (head < 0) return;
      const n = +(/content-length:\s*(\d+)/i.exec(rest.subarray(0, head).toString('latin1'))?.[1] ?? 0);
      if (!n || rest.length < head + 4 + n) return;
      take(rest.subarray(head + 4, head + 4 + n));
      rest = rest.subarray(head + 4 + n);
    }
  };
}
