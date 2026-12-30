// Real product pictures from the made-up room in demo.mjs. Nothing here is anyone's thread.
// node site/tools/use-shots.mjs --out DIR
// Writes window, talk, build, phone and six as webp, plus index.json. No window, no Chrome.
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, writeFile, mkdtemp, rm, stat, copyFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { start } from './demo.mjs';

const ROOT = path.join(import.meta.dirname, '../..');
const sleep = ms => new Promise(yes => setTimeout(yes, ms));
const freePort = async () => {
  for (;;) {
    const port = await new Promise(yes => {
      const s = net.createServer().listen(0, '127.0.0.1', () => {
        const { port } = s.address();
        s.close(() => yes(port));
      });
    });
    if (port < 64000) return port;
  }
};

function argOut() {
  const i = process.argv.indexOf('--out');
  if (i < 0 || !process.argv[i + 1]) throw new Error('usage: node site/tools/use-shots.mjs --out DIR');
  return path.resolve(process.argv[i + 1]);
}

class Shooter {
  constructor(bin) {
    this.child = spawn(bin, [], { stdio: ['pipe', 'pipe', 'pipe'] });
    this.buf = '';
    this.waiters = [];
    this.child.stdout.on('data', d => {
      this.buf += d;
      let n;
      while ((n = this.buf.indexOf('\n')) >= 0) {
        const line = this.buf.slice(0, n);
        this.buf = this.buf.slice(n + 1);
        const w = this.waiters.shift();
        if (w) w(line);
        else this.held = (this.held || []).concat(line);
      }
    });
    this.err = '';
    this.child.stderr.on('data', d => { this.err += d; });
  }
  line() {
    if (this.held?.length) return Promise.resolve(this.held.shift());
    return new Promise((yes, no) => {
      const t = setTimeout(() => no(new Error(`capture helper timed out: ${this.err}`)), 40000);
      this.waiters.push(line => { clearTimeout(t); yes(line); });
    });
  }
  async send(cmd) {
    this.child.stdin.write(cmd + '\n');
    const line = await this.line();
    if (line.startsWith('ERR')) throw new Error(`${cmd.slice(0, 80)}: ${line}`);
    return line;
  }
  async ready() {
    const line = await this.line();
    if (line !== 'READY') throw new Error(`helper did not start: ${line} ${this.err}`);
  }
  async eval(js) {
    const line = await this.send('EVAL ' + js.replace(/\n/g, ' '));
    if (!line.startsWith('VAL ')) throw new Error(`eval gave ${line}`);
    return JSON.parse(line.slice(4));
  }
  stop() {
    try { this.child.stdin.write('QUIT\n'); } catch {}
    this.child.kill('SIGKILL');
  }
}

const out = argOut();
await mkdir(out, { recursive: true });
const raw = await mkdtemp(path.join(os.tmpdir(), 'huddl-use-raw-'));
const binDir = await mkdtemp(path.join(os.tmpdir(), 'huddl-use-bin-'));
const bin = path.join(binDir, 'use-shot');

if (!existsSync(path.join(ROOT, 'public', 'vendor', 'visual.js'))) {
  const built = spawnSync(process.execPath, [path.join(ROOT, 'visual', 'build.mjs')], { cwd: ROOT, encoding: 'utf8' });
  if (built.status !== 0) throw new Error(`visual build failed: ${built.stderr || built.stdout}`);
}

const compiled = spawnSync('swiftc', ['-O', '-o', bin, path.join(import.meta.dirname, 'use-shot.swift'), '-framework', 'WebKit', '-framework', 'AppKit'], { encoding: 'utf8' });
if (compiled.status !== 0) throw new Error(`swiftc failed: ${compiled.stderr || compiled.stdout}`);

const port = await freePort();
const { child: server, dir, url } = await start(port);
const shot = new Shooter(bin);
const seen = [];

const note = async () => {
  const text = await shot.eval(`(document.body && document.body.innerText || '').slice(0, 4000)`);
  if (text) seen.push(text);
};

try {
  for (let i = 0; i < 40; i++) {
    try { if ((await fetch(url + '/')).ok) break; } catch {}
    await sleep(300);
  }
  await shot.ready();
  await shot.send('SIZE 1440 900');
  await shot.send('LOAD ' + url + '/');
  await shot.send(`WAIT document.readyState === 'complete'`);
  await shot.eval(`localStorage.theme = 'dark'; localStorage.setItem('look:art', 'crosslight'); localStorage.setItem('look:panes', 'on'); localStorage.setItem('look:strength', '100'); true`);
  await shot.send('LOAD ' + url + '/');
  await shot.send(`WAIT document.querySelectorAll('#list .msg').length > 5 && document.documentElement.dataset.art === 'crosslight'`);
  await sleep(700);

  const openThread = async frag => {
    const hit = await shot.eval(`(() => { const b = [...document.querySelectorAll('#threads button')].find(b => b.textContent.includes(${JSON.stringify(frag)})); if (b) b.click(); return !!b; })()`);
    if (!hit) throw new Error('thread not found: ' + frag);
    await sleep(800);
  };
  const setSide = async on => {
    const now = !!(await shot.eval(`document.getElementById('side').getBoundingClientRect().width > 10`));
    if (now !== on) { await shot.eval(`document.querySelector('[data-do="side"]')?.click(); true`); await sleep(450); }
  };
  const setPanel = async on => {
    const now = !!(await shot.eval(`document.getElementById('room').getBoundingClientRect().width > 10`));
    if (now !== on) { await shot.eval(`document.getElementById('panelBtn').click(); true`); await sleep(450); }
  };

  await openThread('Offline mode');
  await shot.send(`WAIT (document.body.innerText || '').includes('Offline mode: where do we start?') && document.querySelectorAll('#list .msg').length > 16`);
  await setSide(true);
  await setPanel(true);
  await shot.eval(`document.querySelector('[data-v="map"]')?.click(); true`);
  let sum = '';
  for (let i = 0; i < 40 && !/of \d+ done/.test(sum); i++) {
    await sleep(250);
    sum = await shot.eval(`document.querySelector('.mp-sum')?.textContent || ''`);
  }
  if (!/of \d+ done/.test(sum)) {
    const dump = await shot.eval(`JSON.stringify({hidden: document.hidden, mapHidden: document.getElementById('map')?.hidden, html: (document.getElementById('map')?.innerHTML || '').slice(0, 180), text: (document.getElementById('map')?.innerText || '').slice(0, 180)})`);
    throw new Error('map summary was ' + JSON.stringify(sum) + ' ' + dump);
  }
  await shot.eval(`document.getElementById('feed').scrollTop = 0; true`);
  await sleep(600);
  await note();
  await shot.send('SNAP ' + path.join(raw, 'window.png'));

  // The talk picture: sidebar and panel away, on the later messages that answer earlier ones by number.
  await setSide(false);
  await setPanel(false);
  await shot.eval(`document.querySelector('.msg[data-n="13"]')?.scrollIntoView({ block: 'start' }); true`);
  await sleep(500);
  await note();
  await shot.send('SNAP ' + path.join(raw, 'talk.png'));

  // The build picture: panel closed so the diff is wide, with the file header, Undo, and the test that passed.
  await setSide(true);
  await setPanel(false);
  await shot.send(`WAIT [...document.querySelectorAll('.tr-head')].some(b => /changed/i.test(b.textContent))`);
  await shot.eval(`(() => { const b = [...document.querySelectorAll('.tr-head')].find(b => /changed/i.test(b.textContent)); b.scrollIntoView({ block: 'center' }); b.click(); return true; })()`);
  await shot.send(`WAIT !!document.querySelector('[data-act="f11e0a01"]')`);
  await shot.eval(`document.querySelector('[data-act="f11e0a01"] summary')?.click(); true`);
  await shot.send(`WAIT document.querySelectorAll('[data-act="f11e0a01"] .diff .l-in').length >= 5`);
  await shot.eval(`(() => {
    const pass = document.querySelector('[data-act="f11e0a02"]');
    const feed = document.getElementById('feed');
    pass?.scrollIntoView({ block: 'end' });
    if (pass && feed) {
      const box = pass.getBoundingClientRect();
      const view = feed.getBoundingClientRect();
      if (box.bottom > view.bottom - 12) feed.scrollTop += box.bottom - view.bottom + 28;
    }
    return true;
  })()`);
  await sleep(500);
  await note();
  await shot.send('SNAP ' + path.join(raw, 'build.png'));

  await shot.send('SIZE 390 844');
  await sleep(400);
  await setSide(false);
  await setPanel(false);
  await shot.eval(`document.getElementById('feed').scrollTop = 0; true`);
  await sleep(500);
  await note();
  await shot.send('SNAP ' + path.join(raw, 'phone.png'));

  await shot.send('SIZE 1440 900');
  await sleep(400);
  await setSide(true);
  await openThread('Ship the launch');
  await shot.send(`WAIT document.querySelectorAll('.takes .msg').length >= 6`);
  await setSide(false);
  await shot.eval(`document.getElementById('feed').scrollTop = 0; true`);
  await sleep(500);
  await note();
  await shot.send('SNAP ' + path.join(raw, 'six.png'));

  const look = await shot.eval(`document.documentElement.dataset.art || ''`);
  const room = await shot.eval(`document.title || ''`);
  // Message count from the main thread, reopened so the index is about that room.
  await setSide(true);
  await openThread('Offline mode');
  await shot.send(`WAIT document.querySelectorAll('#list .msg').length > 5`);
  const messages = await shot.eval(`document.querySelectorAll('#list .msg').length`);
  const mainTitle = await shot.eval(`(document.querySelector('#title')?.innerText || document.title || '').trim().split('\\n')[0]`);

  const cwebp = ['/opt/homebrew/bin/cwebp', '/usr/local/bin/cwebp'].find(c => existsSync(c));
  if (!cwebp) throw new Error('cwebp is missing');
  const pictures = [
    ['window', 'The whole window: sidebar, the long thread, and the map with work on it.'],
    ['talk', 'The thread close, where later messages answer earlier ones by number.'],
    ['build', 'A file change opened: the diff, and the test run that passed.'],
    ['phone', 'The same room at phone width.'],
    ['six', 'Six models answering the same question at the same moment.'],
  ];
  for (const [name] of pictures) {
    const png = path.join(raw, name + '.png');
    const webp = path.join(out, name + '.webp');
    const conv = spawnSync(cwebp, ['-quiet', '-q', '82', png, '-o', webp], { encoding: 'utf8' });
    if (conv.status !== 0) throw new Error(`${name}: ${conv.stderr}`);
    const size = (await stat(webp)).size;
    if (size <= 40000) throw new Error(`${name}.webp is only ${size} bytes`);
    console.log(`${name}.webp ${size} bytes`);
  }

  const index = {
    look: look || 'crosslight',
    room: /Offline mode/.test(mainTitle) ? mainTitle : 'Offline mode: where do we start?',
    messages,
    seen: seen.join('\n'),
    pictures: pictures.map(([file, shows]) => ({ file: file + '.webp', shows })),
  };
  if (index.look !== 'crosslight') throw new Error('capture ended on ' + index.look + ', not crosslight');
  await writeFile(path.join(out, 'index.json'), JSON.stringify(index, null, 2) + '\n');
  // Keep a copy of the raw frames next to the output only when asked; the webps are the deliverable.
  if (process.argv.includes('--raw')) {
    const rawOut = path.join(out, 'raw');
    await mkdir(rawOut, { recursive: true });
    for (const [name] of pictures) await copyFile(path.join(raw, name + '.png'), path.join(rawOut, name + '.png'));
  }
  console.log('use shots done', room);
} finally {
  shot.stop();
  server.kill('SIGKILL');
  await sleep(200);
  for (const d of [raw, binDir, dir]) {
    try { await rm(d, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 }); } catch {}
  }
}
