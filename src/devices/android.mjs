// Android emulators and phones, through the two tools of Google's own SDK: adb and emulator. Nothing is fetched, and where there is no SDK nothing is offered. A command for the device is read by a shell in there, so every word of it is quoted.
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { HOME, WIN, end, run, start } from '../platform.mjs';
import { piece } from './helper.mjs';
import { lines } from './ios.mjs';

const EXE = WIN ? '.exe' : '',
  APP = /^[A-Za-z][\w]*(\.[A-Za-z_][\w]*)+$/,
  SIZES = { small: 0.85, large: 1, 'extra-extra-large': 1.3, 'accessibility-large': 2 },
  BUTTONS = {
    home: 3,
    back: 4,
    lock: 26,
    up: 24,
    down: 25,
    apps: 187,
    enter: 66,
    delete: 67,
    escape: 111,
    tab: 61,
    dpadup: 19,
    dpaddown: 20,
    dpadleft: 21,
    dpadright: 22,
    select: 23,
  },
  // The same numbers a page sends for a simulator, as Android calls those keys.
  USAGE = { 40: 66, 41: 111, 42: 67, 43: 61, 44: 62, 79: 22, 80: 21, 81: 20, 82: 19 },
  MAY = {
    camera: ['CAMERA'],
    microphone: ['RECORD_AUDIO'],
    location: ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION'],
    contacts: ['READ_CONTACTS', 'WRITE_CONTACTS'],
    calendar: ['READ_CALENDAR', 'WRITE_CALENDAR'],
    photos: ['READ_MEDIA_IMAGES', 'READ_MEDIA_VIDEO'],
    notifications: ['POST_NOTIFICATIONS'],
  };
export const word = s => `'${String(s).replaceAll("'", `'\\''`)}'`;
const app = id => {
  if (!APP.test(String(id ?? ''))) throw new Error('That is not the name of an app.');
  return String(id);
};
/** Where the SDK lies, in the order Google's own tools look for it. */
export function sdk(env = process.env, there = existsSync) {
  return (
    [
      env.ANDROID_HOME,
      env.ANDROID_SDK_ROOT,
      path.join(HOME, 'Library/Android/sdk'),
      path.join(HOME, 'Android/Sdk'),
      env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Android/Sdk'),
    ].find(d => d && there(path.join(d, 'platform-tools', `adb${EXE}`))) ?? null
  );
}
// adb would start a service of its own just to answer. Unless it runs already, there is no phone to be seen.
const awake = () =>
  new Promise(ok => {
    const s = net.connect({ port: 5037, host: '127.0.0.1' }),
      say = v => {
        s.destroy();
        ok(v);
      };
    s.once('connect', () => say(true));
    s.once('error', () => say(false));
    s.setTimeout(400, () => say(false));
  });
const ini = text => Object.fromEntries([...text.matchAll(/^([\w.]+)\s*=\s*(.*)$/gm)].map(m => [m[1], m[2].trim()]));

/** The pieces of H.264 as a phone sends them, put together as pictures: 5 is one that stands by itself, 6 builds on the last. */
export function pictures(take, calm = 40) {
  let rest = Buffer.alloc(0),
    head = [],
    late = null;
  const START = Buffer.from([0, 0, 1]);
  const out = unit => {
    const kind = unit[unit[2] === 1 ? 3 : 4] & 31;
    if (kind === 7 || kind === 8) {
      if (kind === 7) head = [];
      head.push(unit);
    } else if (kind === 5) take(5, piece(5, Buffer.concat([...head, unit])));
    else if (kind === 1) take(6, piece(6, unit));
  };
  const cut = all => {
    for (;;) {
      const next = rest.indexOf(START, 4);
      if (next < 0) break;
      const at = rest[next - 1] === 0 ? next - 1 : next;
      out(rest.subarray(0, at));
      rest = rest.subarray(at);
    }
    if (all && rest.length > 5) {
      out(rest);
      rest = Buffer.alloc(0);
    }
  };
  const eat = chunk => {
    clearTimeout(late);
    rest = Buffer.concat([rest, chunk]);
    cut(false);
    late = setTimeout(cut, calm, true); // the last picture before nothing moves is not kept back
  };
  eat.stop = () => clearTimeout(late);
  return eat;
}
/** What is on the screen, out of what uiautomator writes. */
export function readTree(xml, known = new Map()) {
  const nodes = [],
    text = s =>
      (s ?? '')
        .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&');
  let screen = { w: 0, h: 0 };
  const seen = new Map();
  for (const [, body] of xml.matchAll(/<node\s([^>]*?)\/?>/g)) {
    const a = Object.fromEntries([...body.matchAll(/([\w-]+)="([^"]*)"/g)].map(m => [m[1], m[2]])),
      [x, y, r, b] = (a.bounds ?? '').match(/-?\d+/g)?.map(Number) ?? [];
    if (r === undefined) continue;
    screen = { w: Math.max(screen.w, r), h: Math.max(screen.h, b) };
    const role = (a.class ?? '')
        .split('.')
        .at(-1)
        .replace(/^(Image)?Button$/, 'button')
        .replace(/^EditText$/, 'field')
        .replace(/^TextView$/, 'text')
        .replace(
          /^(ViewGroup|View|FrameLayout|LinearLayout|RelativeLayout)$/,
          a.clickable === 'true' ? 'button' : 'group',
        )
        .toLowerCase(),
      label = text(a['content-desc'] || a.text),
      name = (a['resource-id'] ?? '').split('/').at(-1);
    if (!label && !name && a.clickable !== 'true') continue;
    if (r <= x || b <= y) continue;
    const base = `${role}|${label}|${name}`,
      n = (seen.get(base) ?? 0) + 1,
      key = `${base}|${n}`;
    seen.set(base, n);
    if (!known.has(key)) known.set(key, `@e${known.size + 1}`);
    nodes.push({
      ref: known.get(key),
      role,
      label,
      value: a['content-desc'] && a.text && a.text !== a['content-desc'] ? text(a.text) : '',
      name,
      off: a.enabled === 'false',
      x,
      y,
      w: r - x,
      h: b - y,
    });
  }
  return { screen, nodes };
}

export class Android {
  constructor({ data, tool, adb, homes }) {
    this.data = data;
    this.tool = tool; // the SDK's folder
    this.adbAt = path.join(tool, 'platform-tools', `adb${EXE}`);
    this.adb = adb ?? ((args, o) => run(this.adbAt, args, { maxBuffer: 2 ** 27, timeout: 30_000, ...o }));
    this.homes = homes ?? [process.env.ANDROID_AVD_HOME, path.join(HOME, '.android/avd')].filter(Boolean);
    this.serials = new Map(); // id: how adb calls it while it runs
    this.shells = new Map();
    this.refs = new Map();
    this.streams = new Map();
    this.sizes = new Map();
    this.wake = awake;
  }
  async list() {
    const out = [];
    for (const home of this.homes)
      for (const f of await readdir(home).catch(() => [])) {
        const name = /^([\w.-]+)\.ini$/.exec(f)?.[1];
        if (!name || out.some(d => d.id === `avd:${name}`)) continue;
        const at =
            ini(await readFile(path.join(home, f), 'utf8').catch(() => '')).path ?? path.join(home, `${name}.avd`),
          c = ini(await readFile(path.join(at, 'config.ini'), 'utf8').catch(() => ''));
        if (!c['hw.lcd.width']) continue;
        const tv = /tv/.test(c['tag.id'] ?? ''),
          [w, h] = [+c['hw.lcd.width'], +c['hw.lcd.height']],
          wide = Math.min(w, h) / ((+c['hw.lcd.density'] || 420) / 160);
        if (/wear|automotive/.test(c['tag.id'] ?? '')) continue;
        out.push({
          id: `avd:${name}`,
          kind: 'android',
          name: (c['avd.ini.displayname'] || name).replaceAll('_', ' '),
          model: c['hw.device.name'] ?? '',
          type: tv ? 'tv' : wide >= 600 ? 'tablet' : 'phone',
          os: `Android ${/android-([\d.]+)/.exec(c['image.sysdir.1'] ?? '')?.[1] ?? ''}`.trim(),
          state: 'off',
          since: '',
        });
      }
    this.serials.clear();
    if (!(await this.wake())) return out;
    const { stdout } = await this.adb(['devices', '-l']).catch(() => ({ stdout: '' }));
    for (const [, serial, state, more] of stdout.matchAll(/^(\S+)\s+(device|offline|unauthorized)\b(.*)$/gm)) {
      if (/^emulator-\d+$/.test(serial)) {
        const name = (await this.adb(['-s', serial, 'emu', 'avd', 'name']).catch(() => ({ stdout: '' }))).stdout
            .split(/\r?\n/)[0]
            .trim(),
          d = out.find(d => d.id === `avd:${name}`);
        if (!d) continue;
        d.state = state === 'device' ? 'on' : 'starting';
        d.since = serial;
        this.serials.set(d.id, serial);
      } else if (state === 'device') {
        const model = /model:(\S+)/.exec(more)?.[1]?.replaceAll('_', ' ') ?? 'Android phone';
        out.push({
          id: serial,
          kind: 'android',
          name: model,
          model,
          type: 'phone',
          os: 'Android',
          state: 'on',
          since: '',
          real: true,
        });
        this.serials.set(serial, serial);
      }
    }
    return out;
  }
  at(id) {
    const s = this.serials.get(id);
    if (!s) throw new Error('That device is not on.');
    return s;
  }
  sh(id, ...words) {
    return this.adb(['-s', this.at(id), 'shell', words.map(word).join(' ')]).then(
      r => r.stdout,
      e => {
        throw new Error(
          String(e.stderr || e.message)
            .trim()
            .slice(0, 300),
        );
      },
    );
  }
  async boot(id) {
    if (!id.startsWith('avd:')) return;
    const c = start(
      path.join(this.tool, 'emulator', `emulator${EXE}`),
      ['-avd', id.slice(4), '-no-window', '-no-audio', '-no-boot-anim'],
      { stdio: 'ignore', detached: !WIN },
    );
    let gone = '';
    c.once('error', e => {
      gone = e.message;
    });
    c.once('exit', () => {
      gone ||= 'it stopped again';
    });
    c.unref();
    await this.adb(['start-server']).catch(() => {});
    for (let i = 0; i < 180; i++) {
      if (gone) throw new Error(`The emulator did not start: ${gone}.`);
      await new Promise(o => setTimeout(o, 1000));
      await this.list();
      if (!this.serials.has(id)) continue;
      const up = await this.sh(id, 'getprop', 'sys.boot_completed').catch(() => '');
      if (up.trim() === '1') return;
    }
    throw new Error('The emulator takes too long to start.');
  }
  async off(id) {
    this.drop(id);
    if (id.startsWith('avd:')) await this.adb(['-s', this.at(id), 'emu', 'kill']).catch(() => {});
  }
  drop(id) {
    end(this.shells.get(id)?.child);
    this.shells.delete(id);
    for (const c of this.streams.get(id) ?? []) end(c);
    this.streams.delete(id);
    this.refs.delete(id);
  }
  live(id) {
    return this.shells.has(id) || !!this.streams.get(id)?.size;
  }
  async size(id) {
    const got = await this.sh(id, 'dumpsys', 'window', 'displays').catch(() => ''),
      m = /\bcur=(\d+)x(\d+)/.exec(got) ?? /(\d+)x(\d+)/.exec(await this.sh(id, 'wm', 'size'));
    if (!m) throw new Error('The size of the screen is not known.');
    const s = { w: +m[1], h: +m[2], turn: 'portrait' }; // it draws itself turned, so nothing has to turn it again
    this.sizes.set(id, s);
    return s;
  }
  async stream(id, { take, signal }) {
    this.onScreen?.(id, await this.size(id));
    const all = this.streams.get(id) ?? new Set();
    this.streams.set(id, all);
    // It records three minutes at most, so it is started again until nobody looks any more.
    let short = 0;
    while (!signal.aborted) {
      const began = Date.now(),
        c = start(this.adbAt, [
          ...['-s', this.at(id), 'exec-out', 'screenrecord'],
          ...['--output-format=h264', '--bit-rate', '6000000', '--time-limit', '180', '-'],
        ]),
        eat = pictures(take),
        stop = () => end(c);
      all.add(c);
      signal.addEventListener('abort', stop, { once: true });
      c.stdout.on('data', eat);
      await new Promise(ok => {
        c.once('close', ok);
        c.once('error', ok);
      });
      eat.stop();
      all.delete(c);
      signal.removeEventListener('abort', stop);
      short = Date.now() - began < 1500 ? short + 1 : 0;
      if (!signal.aborted && short > 2) throw new Error('This device shows no moving picture.');
    }
  }
  async shot(id) {
    const { stdout } = await this.adb(['-s', this.at(id), 'exec-out', 'screencap', '-p'], { encoding: 'buffer' });
    if (stdout[0] !== 0x89) throw new Error('No picture came.');
    return stdout;
  }
  // One shell stays open for touches: starting one for each would make every drag stutter.
  async say(id, line) {
    let s = this.shells.get(id);
    if (!s) {
      const child = start(this.adbAt, ['-s', this.at(id), 'shell'], { stdio: ['pipe', 'pipe', 'ignore'] });
      s = { child, wait: [] };
      this.shells.set(id, s);
      lines(child.stdout, l => l.trim() === 'ok.' && s.wait.shift()?.(true));
      const over = () => {
        if (this.shells.get(id) === s) this.shells.delete(id);
        for (const f of s.wait.splice(0)) f(false);
      };
      child.on('close', over);
      child.on('error', over);
      child.stdin.on('error', () => {});
    }
    return new Promise(ok => {
      s.wait.push(ok);
      s.child.stdin.write(`${line}; echo ok.\n`);
    });
  }
  async touch(id, e) {
    const { w, h } = this.sizes.get(id) ?? (await this.size(id)),
      px = (x, y) => `${Math.round(x * w)} ${Math.round(y * h)}`;
    if (e.x2 !== undefined) return false; // two fingers are more than adb can do
    if (e.type === 'scroll') {
      const to = [Math.min(0.95, Math.max(0.05, e.x - e.dx)), Math.min(0.95, Math.max(0.05, e.y - e.dy))];
      return this.say(id, `input swipe ${px(e.x, e.y)} ${px(...to)} 120`);
    }
    return this.say(id, `input motionevent ${{ begin: 'DOWN', move: 'MOVE', end: 'UP' }[e.type]} ${px(e.x, e.y)}`);
  }
  async key(id, e) {
    if (e.type !== 'down') return true;
    if (e.text) return this.type(id, e.text);
    return USAGE[e.usage] ? this.say(id, `input keyevent ${USAGE[e.usage]}`) : false;
  }
  async press(id, name) {
    if (!Object.hasOwn(BUTTONS, name)) throw new Error(`Buttons: ${Object.keys(BUTTONS).join(', ')}.`);
    return this.say(id, `input keyevent ${BUTTONS[name]}`);
  }
  async type(id, text) {
    if (/[^\x20-\x7e\n]/.test(text)) throw new Error('Android takes only plain letters this way.');
    for (const [i, part] of text.split('\n').entries()) {
      if (i) await this.press(id, 'enter');
      if (part) await this.say(id, `input text ${word(part.replaceAll('%', '\\%').replaceAll(' ', '%s'))}`);
    }
  }
  async tree(id) {
    const known = this.refs.get(id) ?? new Map();
    this.refs.set(id, known);
    for (let i = 0; i < 4; i++) {
      const { stdout } = await this.adb(['-s', this.at(id), 'exec-out', 'uiautomator', 'dump', '/dev/tty']).catch(
        () => ({ stdout: '' }),
      );
      if (stdout.includes('<node')) return readTree(stdout, known);
      await new Promise(o => setTimeout(o, 600));
    }
    throw new Error('What is on the screen cannot be read while it moves. Try again.');
  }
  async tap(id, ref, long) {
    const { nodes } = await this.tree(id),
      n = nodes.find(n => n.ref === ref);
    if (!n) throw new Error('That is not on the screen any more. Look again.');
    const at = `${Math.round(n.x + n.w / 2)} ${Math.round(n.y + n.h / 2)}`;
    await this.say(id, long ? `input swipe ${at} ${at} 700` : `input tap ${at}`);
    await this.settle(id);
    const now = (await this.tree(id)).nodes,
      had = new Set(nodes.map(n => n.ref)),
      has = new Set(now.map(n => n.ref));
    return { added: now.filter(n => !had.has(n.ref)), removed: nodes.filter(n => !has.has(n.ref)), changed: [] };
  }
  settle() {
    return new Promise(o => setTimeout(o, 700));
  }
  async front(id) {
    const s = await this.sh(id, 'dumpsys', 'activity', 'activities').catch(() => '');
    return /(?:topResumedActivity|mResumedActivity|ResumedActivity)\S*[=:].*?\s([\w.]+)\/\S+/.exec(s)?.[1] ?? '';
  }
  async apps(id) {
    const list = async (...a) =>
        [...(await this.sh(id, 'pm', 'list', 'packages', ...a)).matchAll(/^package:(\S+)/gm)].map(m => m[1]),
      own = await list('-3');
    return own
      .map(a => ({ app: a, name: a.split('.').at(-1), own: true }))
      .concat(
        ['com.android.settings', 'com.android.chrome'].map(a => ({ app: a, name: a.split('.').at(-1), own: false })),
      );
  }
  async open(id, what) {
    await this.sh(id, 'am', 'force-stop', app(what));
    const said = await this.sh(id, 'monkey', '-p', what, '-c', 'android.intent.category.LAUNCHER', '1');
    if (/No activities found/.test(said)) throw new Error('That app is not on this device.');
    return +(await this.sh(id, 'pidof', what).catch(() => '')).trim() || 0;
  }
  async install(id, file) {
    if (!/\.apk$/i.test(file) || !existsSync(file)) throw new Error('That is not an app for Android. It ends in .apk.');
    const before = new Set((await this.apps(id)).map(a => a.app));
    await this.adb(['-s', this.at(id), 'install', '-r', '-t', file], { timeout: 180_000 }).catch(e => {
      throw new Error(
        String(e.stderr || e.message)
          .trim()
          .slice(-300),
      );
    });
    return (await this.apps(id)).find(a => !before.has(a.app))?.app ?? '';
  }
  async close(id, what) {
    await this.sh(id, 'am', 'force-stop', app(what));
  }
  async reset(id, what) {
    await this.sh(id, 'pm', 'clear', app(what));
  }
  async state(id) {
    const [night, scale] = await Promise.all([
      this.sh(id, 'cmd', 'uimode', 'night').catch(() => ''),
      this.sh(id, 'settings', 'get', 'system', 'font_scale').catch(() => ''),
    ]);
    return {
      look: /yes/.test(night) ? 'dark' : 'light',
      text: Object.entries(SIZES).find(([, v]) => Math.abs(v - (+scale || 1)) < 0.05)?.[0] ?? '',
      sizes: Object.keys(SIZES),
      turn: 'portrait',
    };
  }
  async set(id, what, v) {
    if (what === 'look') return this.sh(id, 'cmd', 'uimode', 'night', v === 'dark' ? 'yes' : 'no');
    if (what === 'text') {
      if (!Object.hasOwn(SIZES, v)) throw new Error(`Text sizes: ${Object.keys(SIZES).join(', ')}.`);
      return this.sh(id, 'settings', 'put', 'system', 'font_scale', SIZES[v]);
    }
    if (what === 'turn') {
      const { w, h } = await this.size(id),
        flat = v === 'next' ? h > w : v !== 'portrait';
      await this.sh(id, 'settings', 'put', 'system', 'accelerometer_rotation', '0');
      await this.sh(id, 'settings', 'put', 'system', 'user_rotation', flat ? '1' : '0');
      await this.settle(id);
      this.onScreen?.(id, await this.size(id));
      for (const c of this.streams.get(id) ?? []) end(c); // its picture has another shape now, so it begins again
      return;
    }
    if (what === 'place') {
      if (!v) throw new Error('An emulator keeps the last place it was given.');
      return this.adb(['-s', this.at(id), 'emu', 'geo', 'fix', String(v.lng), String(v.lat)]);
    }
    if (what === 'bar') {
      const demo = (...a) => this.sh(id, 'am', 'broadcast', '-a', 'com.android.systemui.demo', '-e', 'command', ...a);
      await this.sh(id, 'settings', 'put', 'global', 'sysui_demo_allowed', '1');
      if (!v) return demo('exit');
      await demo('enter');
      await demo('clock', '-e', 'hhmm', '0941');
      await demo('battery', '-e', 'level', '100', '-e', 'plugged', 'false');
      return demo('notifications', '-e', 'visible', 'false');
    }
    if (what === 'may') {
      const names = Object.hasOwn(MAY, v.what) && MAY[v.what];
      if (!names) throw new Error(`Permissions: ${Object.keys(MAY).join(', ')}.`);
      for (const n of names)
        await this.sh(id, 'pm', v.how === 'yes' ? 'grant' : 'revoke', app(v.app), `android.permission.${n}`);
      return;
    }
    if (what === 'memory') return this.sh(id, 'am', 'send-trim-memory', app(await this.front(id)), 'RUNNING_CRITICAL');
    throw new Error('That cannot be set here.');
  }
  async link(id, url) {
    const said = await this.sh(id, 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', url);
    if (/Error|unable to resolve/i.test(said)) throw new Error('No app on this device opens that link.');
  }
  push() {
    throw new Error('Android gets its notifications from the app itself, so none can be sent from here.');
  }
  async logs(id, what, take, signal) {
    const pid = (await this.sh(id, 'pidof', app(what)).catch(() => '')).trim().split(/\s+/)[0],
      c = start(this.adbAt, ['-s', this.at(id), 'logcat', '-v', 'brief', '-T', '100', ...(pid ? ['--pid', pid] : [])]);
    signal.addEventListener('abort', () => end(c), { once: true });
    lines(c.stdout, take);
    c.on('error', () => {});
  }
  async lately(id, what, most = 60) {
    const pid = (await this.sh(id, 'pidof', app(what)).catch(() => '')).trim().split(/\s+/)[0];
    if (!pid) return []; // it does not run, and the rest of the phone is not asked about
    const args = ['-s', this.at(id), 'logcat', '-d', '-v', 'brief', '-t', String(most), '--pid', pid];
    return (await this.adb(args)).stdout.split('\n').filter(Boolean).slice(-most);
  }
  async crash(id, from) {
    const { stdout } = await this.adb([
        '-s',
        this.at(id),
        'logcat',
        '-b',
        'crash',
        '-d',
        '-v',
        'epoch',
        '-t',
        '80',
      ]).catch(() => ({ stdout: '' })),
      l = stdout.split('\n').filter(x => +x.trim().split('.')[0] * 1000 > from),
      at = l.findLastIndex(x => x.includes('FATAL EXCEPTION'));
    if (at < 0) return null;
    const said = l.slice(at + 1).map(x => x.replace(/^.*?:\s/, '').trim());
    return {
      app: /Process: ([\w.]+)/.exec(said.join('\n'))?.[1] ?? '',
      name: '',
      why: said.find(x => x && !x.startsWith('Process:')) ?? '',
      where: said
        .filter(x => x.startsWith('at '))
        .slice(0, 4)
        .map(x => x.slice(3)),
      at: Date.now(),
    };
  }
  async record() {
    throw new Error('Only a simulator can be recorded from here so far.');
  }
}
