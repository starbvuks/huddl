// New versions of Huddl for Windows. A release is a list signed with Huddl's own key, and an installer whose size and fingerprint are in that list. Nothing that does not match is ever started.
// The installer only replaces the program. Threads and settings live in a folder of their own, and are copied once more before every update.
const { createHash, verify } = require('node:crypto');
const fs = require('node:fs'),
  fsp = require('node:fs/promises'),
  path = require('node:path');

const FIRST = 15_000,
  EVERY = 4 * 3600_000,
  AGAIN = 10 * 60_000, // a download that broke off goes on after this long
  STALL = 60_000, // a download that says nothing for this long is dropped, and goes on from there next time
  KEEP = 3,
  MOST = 1e9,
  // Rebuilt or downloaded again by itself, or never touched by a version: not part of the copy.
  LEAVE = new Set([
    'attachments',
    'backups',
    'builds',
    'code',
    'cursor',
    'empty',
    'keys',
    'recall',
    'trail',
    'undo',
    'page.html',
  ]);

const parts = v => (/^\d+\.\d+\.\d+$/.test(v) ? v.split('.').map(Number) : null);
function newer(a, b) {
  const x = parts(a),
    y = parts(b);
  if (!x || !y) return false;
  const i = x.findIndex((n, j) => n !== y[j]);
  return i >= 0 && x[i] > y[i];
}
const safe = u => /^https:\/\//.test(u) || /^http:\/\/127\.0\.0\.1[:/]/.test(u);

// What a signed list says, or a plain reason why it is not believed.
function read(text, key) {
  const { signed, sig } = JSON.parse(text);
  if (typeof signed !== 'string' || typeof sig !== 'string') throw new Error('The list of versions is not signed.');
  const pem = `-----BEGIN PUBLIC KEY-----\n${key}\n-----END PUBLIC KEY-----\n`;
  if (!verify(null, Buffer.from(signed), pem, Buffer.from(sig, 'base64')))
    throw new Error('The list of versions is not from Huddl.');
  const r = JSON.parse(signed),
    f = r.windows;
  if (r.app !== 'huddl' || !parts(r.version)) throw new Error('The list of versions is of something else.');
  if (!f || !safe(f.url) || !(f.size > 0 && f.size < MOST) || !/^[0-9a-f]{128}$/.test(f.sha512))
    throw new Error('The list of versions names no installer.');
  return {
    version: r.version,
    notes: (Array.isArray(r.notes) ? r.notes : [])
      .filter(n => typeof n === 'string')
      .slice(0, 12)
      .map(n => n.slice(0, 300)),
    url: f.url,
    size: f.size,
    sha512: f.sha512,
  };
}
async function hash(file) {
  const h = createHash('sha512');
  for await (const c of fs.createReadStream(file)) h.update(c);
  return h.digest('hex');
}
const sizeOf = f =>
  fsp.stat(f).then(
    s => s.size,
    () => 0,
  );

// Runs after Huddl has closed, because a program cannot replace itself. Paths come in through the environment, so any letter in a name is fine.
// The new version leaves a mark as the first thing it does. No mark after three minutes, or no installation, and the old one comes back.
const SCRIPT = `@echo off
setlocal
set n=0
:closing
tasklist /fi "PID eq %HUDDL_PID%" /nh 2>nul | find " %HUDDL_PID% " >nul
if errorlevel 1 goto install
ping -n 2 127.0.0.1 >nul
set /a n+=1
if %n% lss 30 goto closing
:install
start "" /wait "%HUDDL_NEW%" --updated /S --force-run
if not "%errorlevel%"=="0" goto failed
set n=0
:opening
if exist opened exit /b 0
ping -n 2 127.0.0.1 >nul
set /a n+=1
if %n% lss 180 goto opening
echo silent>failed
goto back
:failed
echo install>failed
if exist "%HUDDL_EXE%" (
  start "" "%HUDDL_EXE%"
  exit /b 1
)
:back
if exist "%HUDDL_OLD%" start "" /wait "%HUDDL_OLD%" --updated /S --force-run
exit /b 1
`.replace(/\n/g, '\r\n');

class Updates {
  /**
   * @param {object} o
   * @param {string} o.version the one that is running
   * @param {{ feeds: string[], key: string }} o.from where lists are, and the key they are signed with
   * @param {string} o.home the folder of this person's Huddl
   * @param {string} o.exe the program
   * @param {string} o.stored where the installer leaves a copy of itself
   * @param {typeof fetch} o.fetch
   * @param {(script: string, cwd: string, env: Record<string, string>) => Promise<void>} o.launch settles once the script runs on its own
   * @param {() => void} o.changed
   */
  constructor(o) {
    Object.assign(this, o);
    this.dir = path.join(o.home, 'updates');
    this.file = path.join(this.dir, 'state.json');
    this.state = {};
    try {
      this.state = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch {}
    this.at = 'idle'; // idle, looking, loading, ready, waiting, installing
    this.next = null;
    this.got = 0;
    this.trouble = '';
    this.checked = 0;
  }
  get on() {
    return !!(this.from?.key && this.from.feeds?.length);
  }
  // What the page shows.
  view() {
    const { next } = this;
    return {
      on: this.on,
      version: this.version,
      at: this.at,
      next: next && { version: next.version, notes: next.notes, size: next.size },
      got: next ? Math.min(1, this.got / next.size) : 0,
      trouble: this.trouble,
      checked: this.checked,
      busy: this.busy ?? 0,
      // Said once, after an update.
      news: this.news ?? null,
    };
  }
  set(at, trouble = '') {
    this.at = at;
    this.trouble = trouble;
    this.changed();
  }
  save(more) {
    Object.assign(this.state, more);
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(`${this.file}.new`, JSON.stringify(this.state, null, 2), { flush: true });
    fs.renameSync(`${this.file}.new`, this.file);
  }

  // The first thing a version does when it starts: the mark the script waits for.
  opened() {
    const { going } = this.state;
    if (!going) return;
    if (this.version === going.to)
      try {
        fs.writeFileSync(path.join(this.dir, 'opened'), '');
      } catch {}
  }
  // The room is up. An update has worked once this is reached, and only then.
  worked() {
    const { going } = this.state;
    if (going) {
      if (this.version === going.to) this.news = { version: this.version, notes: going.notes ?? [] };
      else {
        this.news = { failed: going.to };
        // It ran and would not open: not offered again by itself. If only putting it in failed, it is worth another try.
        if (this.fell() !== 'install') this.shun(going.to);
      }
      this.save({ going: null, last: { from: going.from, to: going.to, at: Date.now() } });
    }
    this.tidy().catch(() => {});
  }
  fell() {
    try {
      return fs.readFileSync(path.join(this.dir, 'failed'), 'utf8').trim();
    } catch {
      return '';
    }
  }
  shun(v) {
    this.save({ bad: [...new Set([...(this.state.bad ?? []), v])].slice(-20) });
  }
  // The version before, when this one was just put in and will not start.
  before() {
    const { going } = this.state;
    if (!going || this.version !== going.to || !fs.existsSync(going.old)) return null;
    return { version: going.from, file: going.old };
  }
  async back() {
    const b = this.before();
    if (!b) return false;
    // "going" stays, so the version before knows what happened and does not offer this one again.
    return this.run(b.file, '').then(() => true);
  }

  start() {
    if (!this.on) return;
    const look = () => this.check().catch(() => {});
    this.timers = [setTimeout(look, FIRST), setInterval(look, EVERY)];
    for (const t of this.timers) t.unref?.();
  }
  stop() {
    for (const t of [...(this.timers ?? []), this.retry]) clearInterval(t);
    this.timers = null;
  }
  // Looks for a new version and downloads it. Asked for by hand, it says what went wrong. By itself it stays quiet and tries again later.
  check(asked = false) {
    if (!this.on || ['waiting', 'installing'].includes(this.at)) return Promise.resolve();
    this.loud ||= asked;
    if (this.loud && this.at === 'idle') this.set('looking');
    this.looking ??= this.look()
      .catch(e => {
        this.why = e;
        this.set(this.at === 'ready' ? 'ready' : 'idle', this.loud ? this.plain(e) : '');
        if (this.timers) {
          clearTimeout(this.retry);
          this.retry = setTimeout(() => this.check(), AGAIN);
          this.retry.unref?.();
        }
      })
      .finally(() => {
        this.looking = null;
        this.loud = false;
      });
    return this.looking;
  }
  plain(e) {
    if (e.code === 'ENOSPC') return 'There is not enough free space for the new version.';
    if (e.unbelieved) return e.message;
    if (this.at === 'installing') return 'The update could not be put in. Nothing was changed.';
    return 'Huddl could not reach its downloads. It tries again by itself.';
  }
  async list() {
    let last;
    for (const feed of this.from.feeds)
      try {
        if (!safe(feed)) continue;
        const r = await this.fetch(feed, { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
        if (!r.ok) throw new Error(`answered ${r.status}`);
        const text = await r.text();
        try {
          return read(text, this.from.key);
        } catch (e) {
          throw Object.assign(e, { unbelieved: true });
        }
      } catch (e) {
        last = last?.unbelieved ? last : e;
      }
    throw last ?? new Error('nowhere to look');
  }
  async look() {
    const l = await this.list();
    this.checked = Date.now();
    if (!newer(l.version, this.version) || (!this.loud && (this.state.bad ?? []).includes(l.version))) {
      this.next = null;
      return this.set('idle');
    }
    if (this.at === 'ready' && this.next?.sha512 === l.sha512) return this.changed();
    this.next = l;
    this.got = 0;
    this.set('loading');
    this.next.file = await this.load(l);
    this.set('ready');
  }
  async load({ url, size, sha512, version }) {
    await fsp.mkdir(this.dir, { recursive: true });
    const file = path.join(this.dir, `Huddl-${version}.exe`),
      half = `${file}.${sha512.slice(0, 12)}.part`;
    if ((await sizeOf(file)) === size && (await hash(file)) === sha512) return file;
    let have = await sizeOf(half);
    if (have > size) {
      await fsp.rm(half, { force: true });
      have = 0;
    }
    if (have < size) {
      const quiet = new AbortController();
      let bell = setTimeout(() => quiet.abort(), STALL);
      const out = await fsp.open(half, 'a');
      try {
        const r = await this.fetch(url, {
          cache: 'no-store',
          signal: quiet.signal,
          headers: have ? { range: `bytes=${have}-` } : {},
        });
        if (!r.ok || !r.body) throw new Error(`answered ${r.status}`);
        if (have && r.status !== 206) {
          await out.truncate(0);
          have = 0;
        }
        this.got = have;
        let said = Date.now();
        for await (const c of r.body) {
          clearTimeout(bell);
          bell = setTimeout(() => quiet.abort(), STALL);
          this.got += c.length;
          if (this.got > size) throw new Error('more than it said');
          await out.write(c);
          if (Date.now() - said > 500) {
            said = Date.now();
            this.changed();
          }
        }
        await out.sync();
      } finally {
        clearTimeout(bell);
        await out.close();
      }
    }
    if ((await sizeOf(half)) < size) throw new Error('it stopped halfway');
    if ((await sizeOf(half)) !== size || (await hash(half)) !== sha512) {
      await fsp.rm(half, { force: true });
      throw Object.assign(new Error('The download was damaged. Huddl gets it again by itself.'), { unbelieved: true });
    }
    await fsp.rename(half, file);
    return file;
  }

  // Puts the new version in. `close` ends the room and `leave` ends the program. Until the very last step everything can still go on as it was.
  // The reasons given here are for the person to read.
  async install({ close, leave, hidden = false }) {
    const { next } = this;
    if (this.at !== 'ready' && this.at !== 'waiting') return;
    this.set('installing');
    if ((await sizeOf(next.file)) !== next.size || (await hash(next.file)) !== next.sha512) {
      await fsp.rm(next.file, { force: true });
      this.next = null;
      throw Object.assign(new Error('The download was damaged. Huddl gets it again by itself.'), { unbelieved: true });
    }
    const room = path.join(this.home, 'room'),
      s = await fsp.statfs(this.home).catch(() => null);
    // The unpacked program is about four times its installer, and the old one stays until the new one is in.
    if (s && s.bavail * s.bsize < next.size * 6) throw Object.assign(new Error('no room'), { code: 'ENOSPC' });
    await close();
    await this.copy(room);
    const old = path.join(this.dir, `Huddl-${this.version}.exe`);
    if (!fs.existsSync(old)) await fsp.copyFile(this.stored, old).catch(() => {});
    for (const f of ['opened', 'failed']) await fsp.rm(path.join(this.dir, f), { force: true });
    this.save({ going: { from: this.version, to: next.version, old, notes: next.notes, hidden, at: Date.now() } });
    try {
      await this.run(next.file, old);
    } catch (e) {
      this.save({ going: null });
      throw e;
    }
    leave();
  }
  async run(file, old) {
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(path.join(this.dir, 'update.cmd'), SCRIPT);
    await this.launch('update.cmd', this.dir, {
      HUDDL_PID: String(process.pid),
      HUDDL_NEW: file,
      HUDDL_OLD: old,
      HUDDL_EXE: this.exe,
    });
  }
  // A copy of every thread and setting, made while nothing writes to them.
  async copy(room) {
    const all = path.join(this.home, 'before-updates'),
      to = path.join(all, `${this.version}-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}`),
      half = path.join(all, '.new');
    await fsp.rm(half, { recursive: true, force: true });
    await fsp.mkdir(half, { recursive: true });
    for (const f of await fsp.readdir(room).catch(() => []))
      if (!LEAVE.has(f) && !f.endsWith('.new'))
        await fsp.cp(path.join(room, f), path.join(half, f), {
          recursive: true,
          // Making a link needs special rights on Windows, and a link holds nothing of its own.
          filter: async f => {
            const s = await fsp.lstat(f);
            return s.isFile() || s.isDirectory();
          },
        });
    await fsp.rename(half, to);
    const old = (await fsp.readdir(all)).filter(f => f !== '.new');
    const at = new Map(await Promise.all(old.map(async f => [f, (await fsp.stat(path.join(all, f))).birthtimeMs])));
    for (const f of old.sort((a, b) => at.get(a) - at.get(b)).slice(0, -KEEP))
      await fsp.rm(path.join(all, f), { recursive: true, force: true });
    return to;
  }
  // Only this version's installer stays, to go back to after the next update, and the one before it.
  async tidy() {
    const keep = new Set([this.version, this.state.last?.from, this.next?.version].map(v => `Huddl-${v}.exe`));
    for (const f of await fsp.readdir(this.dir).catch(() => []))
      if (/^Huddl-.*\.exe$/.test(f) && !keep.has(f)) await fsp.rm(path.join(this.dir, f), { force: true });
      else if (f.endsWith('.part')) {
        const old = Date.now() - (await fsp.stat(path.join(this.dir, f))).mtimeMs > 7 * 24 * 3600_000;
        if (old) await fsp.rm(path.join(this.dir, f), { force: true });
      }
  }
}
module.exports = { Updates, read, newer, SCRIPT };
