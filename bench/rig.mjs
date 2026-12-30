// What a measurement needs: a practice server with made-up threads, a page in one of the two engines, and a meter for processes.
import { pathToFileURL } from 'node:url';
import { execFileSync, spawn } from 'node:child_process';
import { constants, existsSync, readFileSync } from 'node:fs';
import { cp, mkdtemp, mkdir, rm, realpath } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { seed } from './seed.mjs';

export const wait = ms => new Promise(r => setTimeout(r, ms));
const here = import.meta.dirname,
  MAC = process.platform === 'darwin';
export const scratch = async () => realpath(await mkdtemp(path.join(os.tmpdir(), 'huddl-bench-')));

/* ---------- a process that answers in lines ---------- */
class Lines {
  constructor(file, args) {
    this.child = spawn(file, args, { stdio: ['pipe', 'pipe', 'ignore'] });
    this.n = 0;
    this.open = new Map();
    this.child.once('exit', () => {
      for (const o of this.open.values()) o.no(new Error('The window program ended'));
    });
    createInterface({ input: this.child.stdout }).on('line', l => {
      const m = JSON.parse(l),
        o = this.open.get(m.id);
      this.open.delete(m.id);
      m.error ? o?.no(new Error(m.error)) : o?.ok(m);
    });
  }
  do(what, more = {}) {
    const id = ++this.n;
    return new Promise((ok, no) => {
      const late = setTimeout(() => no(new Error(`No answer to ${what}`)), 12_000);
      const over = f => x => {
        clearTimeout(late);
        f(x);
      };
      this.open.set(id, { ok: over(ok), no: over(no) });
      this.child.stdin.write(`${JSON.stringify({ id, do: what, ...more })}\n`);
    });
  }
  close() {
    this.child.kill();
  }
}

/* ---------- the meter ---------- */
// The Mac's own window program doubles as the meter. It is built once for each version of its source.
let built;
const webkit = () =>
  (built ??= (async () => {
    const src = path.join(here, 'webkit.swift'),
      dir = path.join(os.tmpdir(), 'huddl-bench-bin'),
      { createHash } = await import('node:crypto'),
      to = path.join(dir, createHash('sha1').update(readFileSync(src)).digest('hex').slice(0, 12));
    await mkdir(dir, { recursive: true });
    if (!existsSync(to)) execFileSync('swiftc', ['-O', '-swift-version', '5', src, '-o', to], { stdio: 'inherit' });
    return to;
  })());
const fromProc = pid => {
  // utime and stime come after the name, which can hold spaces; a tick is 10 ms
  const s = readFileSync(`/proc/${pid}/stat`, 'utf8')
      .replace(/^.*\) /, '')
      .split(' '),
    status = readFileSync(`/proc/${pid}/status`, 'utf8'),
    n = k => +(status.match(new RegExp(`${k}:\\s+(\\d+)`))?.[1] ?? 0);
  return { cpu: (+s[11] + +s[12]) * 10, memory: n('VmRSS') / 1024, wakes: n('voluntary_ctxt_switches') };
};
export async function meter() {
  if (!MAC)
    return {
      read: async pids => ({
        at: performance.now(),
        use: Object.fromEntries(Object.entries(pids).map(([k, p]) => [k, fromProc(p)])),
      }),
      close() {},
    };
  const l = new Lines(await webkit(), ['meter']);
  return { read: pids => l.do('use', { pids }), close: () => l.close() };
}

/* ---------- the server ---------- */
let threads;
// The threads are made once and copied for every run, so each begins the same.
const made = () =>
  (threads ??= (async () => {
    const dir = await scratch();
    await seed(path.join(dir, 'data'));
    process.on('exit', () => {
      try {
        execFileSync('/bin/rm', ['-rf', dir]);
      } catch {}
    });
    return dir;
  })());
let port = 20_000 + (process.pid % 20_000);
export async function serve(root, { env = {}, args = [] } = {}) {
  const dir = await scratch(),
    at = port;
  port += 13;
  await cp(path.join(await made(), 'data'), path.join(dir, 'data'), {
    recursive: true,
    mode: constants.COPYFILE_FICLONE,
  });
  const began = performance.now(),
    child = spawn(
      process.execPath,
      [...args, '--import', pathToFileURL(path.join(here, 'cast.mjs')).href, 'server.mjs'],
      {
        cwd: root,
        stdio: ['ignore', 'pipe', process.env.BENCH_LOUD ? 'inherit' : 'ignore', 'ipc'],
        env: {
          ...(process.platform === 'win32' ? process.env : {}), // nothing starts there without it
          HOME: dir,
          PATH: '/usr/bin:/bin',
          IDEA_ROOM_PORT: at,
          HUDDL_GUEST_PORT: at + 1,
          IDEA_ROOM_DATA: path.join(dir, 'data'),
          IDEA_ROOM_FIRST: path.join(dir, 'none'),
          IDEA_ROOM_QUIET: '1',
          ...env,
        },
      },
    );
  await new Promise((ok, no) => {
    child.stdout.once('data', ok);
    child.once('exit', c => no(new Error(`The server ended with ${c}`)));
  });
  const started = performance.now() - began,
    url = `http://127.0.0.1:${at}`;
  return {
    url,
    dir,
    started,
    pid: child.pid,
    get: p => fetch(url + p, { headers: { 'sec-fetch-site': 'same-origin' } }),
    post: (p, b = {}) =>
      fetch(url + p, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: url },
        body: JSON.stringify(b),
      }),
    // What went out to the pages so far, by kind, as the server wrote it, and what the server used.
    told: () =>
      new Promise(r => {
        child.once('message', r);
        child.send('tell');
      }),
    async close() {
      const over = new Promise(r => child.once('close', r));
      child.kill();
      await Promise.race([over, wait(5000).then(() => child.kill('SIGKILL'))]);
      await rm(dir, { recursive: true, force: true, maxRetries: 5 });
    },
  };
}

/* ---------- the page ---------- */
async function inWebkit() {
  const l = new Lines(await webkit(), []);
  return {
    engine: 'webkit',
    go: url => l.do('load', { url }),
    run: js => l.do('eval', { js }).then(m => m.value),
    seen: how => l.do('seen', { how }),
    size: (w, h) => l.do('size', { w, h }),
    shot: to => l.do('shot', { to }),
    use: pids => l.do('use', { pids }),
    pids: () => l.do('use').then(m => m.pids),
    counts: async () => ({}),
    slow: async () => {},
    close: async () => l.close(),
  };
}
const CHROME = () =>
  process.env.BENCH_CHROME ??
  [
    path.join(
      os.homedir(),
      'Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
    ),
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].find(existsSync);
async function inChromium({ w = 1360, h = 860, dots = 1 } = {}) {
  const file = CHROME();
  if (!file) throw new Error('There is no Chromium here. Say where one is with BENCH_CHROME.');
  const dir = await scratch(),
    child = spawn(
      file,
      [
        '--headless=new',
        '--remote-debugging-port=0',
        `--user-data-dir=${dir}`,
        `--window-size=${w},${h}`,
        `--force-device-scale-factor=${dots}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-extensions',
        '--disable-component-update',
        '--disable-background-networking',
        '--disable-sync',
        '--mute-audio',
        ...(MAC ? ['--enable-gpu', '--use-angle=metal'] : ['--no-sandbox']),
        'about:blank',
      ],
      { stdio: 'ignore' },
    );
  const door = path.join(dir, 'DevToolsActivePort');
  for (let i = 0; i < 300 && !existsSync(door); i++) await wait(50);
  await wait(50);
  const [at, way] = readFileSync(door, 'utf8').split('\n'),
    ws = new WebSocket(`ws://127.0.0.1:${at}${way}`),
    open = new Map(),
    heard = new Map();
  await new Promise((ok, no) => {
    ws.onopen = ok;
    ws.onerror = no;
  });
  let n = 0;
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id) {
      const o = open.get(m.id);
      open.delete(m.id);
      m.error ? o?.no(new Error(m.error.message)) : o?.ok(m.result);
    } else for (const f of heard.get(m.method) ?? []) f(m.params);
  };
  const call = (method, params = {}, sessionId) =>
      new Promise((ok, no) => {
        open.set(++n, { ok, no });
        ws.send(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) }));
      }),
    on = (k, f) => heard.set(k, [...(heard.get(k) ?? []), f]);
  const tab = async () => {
    const { targetId } = await call('Target.createTarget', { url: 'about:blank' });
    return { targetId, id: (await call('Target.attachToTarget', { targetId, flatten: true })).sessionId };
  };
  const t = await tab(),
    s = (m, p) => call(m, p, t.id);
  let other = null;
  await s('Page.enable');
  await s('Runtime.enable');
  await s('Performance.enable', { timeDomain: 'threadTicks' });
  let filmed = 0,
    frames = { drawn: 0, dropped: 0, long: 0, longest: 0 };
  on('Tracing.dataCollected', d => {
    for (const e of d.value) {
      if (e.name === 'DrawFrame') frames.drawn++;
      if (e.name === 'DroppedFrame') frames.dropped++;
      // Work that holds the page up for more than 50 ms is felt. Only the page's own, and not the time it stood waiting for a free processor.
      if (e.name === 'RunTask' && e.pid === filmed) {
        const ms = (e.tdur ?? 0) / 1000;
        if (ms > 50) frames.long++;
        frames.longest = Math.max(frames.longest, ms);
      }
    }
  });
  const pids = async () => {
    const { processInfo } = await call('SystemInfo.getProcessInfo'),
      out = { shell: child.pid, graphics: processInfo.find(p => p.type === 'GPU')?.id };
    // The page is the renderer that did the most so far; the blank tabs did nothing.
    out.page = processInfo.filter(p => p.type === 'renderer').sort((a, b) => b.cpuTime - a.cpuTime)[0]?.id;
    return Object.fromEntries(Object.entries(out).filter(([, p]) => p));
  };
  const m = await meter();
  return {
    engine: 'chromium',
    async go(url) {
      const there = new Promise(r => on('Page.loadEventFired', r));
      await s('Page.navigate', { url });
      await there;
    },
    async run(js) {
      const r = await s('Runtime.evaluate', {
        expression: `(async () => { ${js} })()`,
        awaitPromise: true,
        returnByValue: true,
      });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    },
    // Another tab in front is what a closed or covered window is in the app: the page is told that nobody sees it.
    async seen(how) {
      if (how === 'front') return call('Target.activateTarget', { targetId: t.targetId });
      other ??= await tab();
      await call('Target.activateTarget', { targetId: other.targetId });
    },
    size: (width, height) =>
      s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dots, mobile: false }),
    async shot(to) {
      const { data } = await s('Page.captureScreenshot', { format: 'png' });
      await (await import('node:fs/promises')).writeFile(to, Buffer.from(data, 'base64'));
    },
    use: async more => m.read({ ...(await pids()), ...more }),
    async counts() {
      const { metrics } = await s('Performance.getMetrics'),
        v = Object.fromEntries(metrics.map(x => [x.name, x.value]));
      return { layouts: v.LayoutCount, styles: v.RecalcStyleCount, task: v.TaskDuration * 1000, nodes: v.Nodes };
    },
    // Frames are counted by the engine itself: asking for them from inside the page would make some.
    async film(more = []) {
      filmed = (await pids()).page;
      frames = { drawn: 0, dropped: 0, long: 0, longest: 0 };
      await call('Tracing.start', {
        transferMode: 'ReportEvents',
        traceConfig: {
          includedCategories: [
            'disabled-by-default-devtools.timeline.frame',
            'disabled-by-default-devtools.timeline',
            ...more,
          ],
        },
      });
      return async () => {
        const over = new Promise(r => on('Tracing.tracingComplete', r));
        await call('Tracing.end');
        await over;
        return frames;
      };
    },
    slow: rate => s('Emulation.setCPUThrottlingRate', { rate }),
    s,
    on,
    async close() {
      const over = new Promise(r => child.once('close', r));
      m.close();
      await call('Browser.close').catch(() => {});
      await Promise.race([over, wait(4000).then(() => child.kill('SIGKILL'))]);
      await rm(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 });
    },
  };
}
export const page = (engine, o) => (engine === 'webkit' ? inWebkit() : inChromium(o));
