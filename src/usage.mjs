// How much of each plan is used. Every number comes from the tool's own official door (Codex's app server, Claude's /usage, Kimi's local server, the usage page of Cursor's own terminal app, OpenCode's local server): no sign-in token is ever read, no message is spent.
import { readFile } from 'node:fs/promises';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import { HOME, WIN, start, run, end } from './platform.mjs';
import { load } from './shells.mjs';
const nap = ms => new Promise(r => setTimeout(r, ms)),
  pct = n => Math.max(0, Math.min(100, Math.round(n)));
export const spanName = m =>
  !m
    ? 'Limit'
    : m <= 60 * 24
      ? `${Math.round(m / 60)}-hour limit`
      : m >= 60 * 24 * 27
        ? 'This month'
        : m >= 60 * 24 * 6
          ? 'This week'
          : `${Math.round(m / 1440)}-day limit`;
export function fromCodex(d) {
  const all = Object.values(d?.rateLimitsByLimitId ?? {}),
    sets = all.length ? all : [d?.rateLimits].filter(Boolean),
    out = [];
  for (const s of sets)
    for (const w of [s.primary, s.secondary])
      if (w)
        out.push({
          label: `${spanName(w.windowDurationMins)}${s.limitName && s.limitId !== 'codex' ? `, ${s.limitName}` : ''}`,
          used: pct(w.usedPercent),
          ...(w.resetsAt ? { resets: new Date(w.resetsAt * 1000).toISOString() } : {}),
        });
  const plan = (d?.rateLimits ?? sets[0])?.planType;
  return {
    limits: out,
    ...(plan && plan !== 'unknown'
      ? { plan: `ChatGPT ${plan[0].toUpperCase()}${plan.slice(1).replaceAll('_', ' ')}` }
      : {}),
  };
}
export function fromClaude(text, now = new Date()) {
  const when = t => {
    const s = t
        .replace(/\s*\([^)]*\)\s*$/, '')
        .replace(/\bat\b/, '')
        .replace(/(\d)(am|pm)\b/i, '$1 $2')
        .replace(/(^|\s)(\d{1,2}) (am|pm)$/i, '$1$2:00 $3')
        .replace(/\s+/g, ' ')
        .trim(),
      d = new Date(
        /^\d/.test(s)
          ? `${now.toDateString()} ${s}`
          : /\b20\d\d\b/.test(s)
            ? s
            : s.replace(/^(\w+ \d+),?/, `$1, ${now.getFullYear()}`),
      );
    if (Number.isNaN(+d)) return null;
    if (d < now) /^\d/.test(s) ? d.setDate(d.getDate() + 1) : d.setFullYear(d.getFullYear() + 1);
    return d.toISOString();
  };
  const limits = [];
  for (const l of text.split('\n')) {
    const m = l.match(/^\s*(Current [^:]+):\s*(\d+(?:\.\d+)?)% used(?:.*?\bresets?\s+(.+))?$/i);
    if (!m) continue;
    const [, a, b] = m[1].match(/^Current (\w+)(?:\s*\((.+)\))?/i) ?? [],
      r = m[3] && when(m[3]);
    limits.push({
      label: `${/session/i.test(a) ? '5-hour limit' : /week/i.test(a) ? 'This week' : m[1].slice(8)}${b && !/all models/i.test(b) ? `, ${b}` : ''}`,
      used: pct(+m[2]),
      ...(r ? { resets: r } : {}),
    });
  }
  return { limits };
}
// Kimi still sends a limit from its older plans along, without saying for how long it is. Older versions of Kimi Code call it a week. It stood at 0% after a week of
// 1,700 answers while the month counted every one, and Kimi Code itself leaves it out since 2.x, so it is left out here too.
export function fromKimi(d) {
  if (d?.kind !== 'ok') throw new Error(d?.message || 'Kimi did not say');
  const u = d.quota.usages;
  return {
    limits: [
      ['limit5h', '5-hour limit'],
      ['limit7d', 'This week'],
      ['monthTotal', 'This month'],
    ]
      .filter(([k]) => u[k])
      .map(([k, label]) => ({
        label,
        used: pct(u[k].usedRatio * 100),
        ...(u[k].resetAt ? { resets: u[k].resetAt } : {}),
      })),
    ...(u.limit7d
      ? {}
      : { says: 'These two are what Kimi counts. Some of its apps still show a weekly limit, which stays at 0%.' }),
  };
}
// Cursor's page is a drawing for a person: rows of 'Included 42% used' under a line with the plan and the day it starts over.
export const plainText = t =>
  t.replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)|\x1b\[[0-9;?<>=]*[ -/]*[@-~]|\x1b./g, '').replace(/\r/g, '');
export function fromCursor(text, now = new Date()) {
  const at = text.lastIndexOf('Usage •'),
    t = at < 0 ? '' : text.slice(at),
    n = k => t.match(new RegExp(`^\\s*${k}\\s+(\\d+(?:\\.\\d+)?)% used`, 'm'))?.[1];
  if (n('Included') === undefined) throw new Error('Cursor did not say');
  const day = t.match(/Resets (\w{3} \d{1,2})/)?.[1],
    d = day && new Date(`${day} ${now.getFullYear()}`);
  if (d && now - d > 864e5) d.setFullYear(d.getFullYear() + 1);
  const resets = d && !Number.isNaN(+d) ? { resets: d.toISOString() } : {};
  // Its page says 'Monthly plan' over a plan that starts over every seven days, so the day counts and not that word.
  const whole = d && d - now <= 8 * 864e5 ? 'This week' : 'This month';
  const plan = t.match(/Usage •\s*(\S[^\n]*?)(?:\s{2,}|\n)/)?.[1],
    parts = [
      ['Auto', 'Cursor’s own pool'],
      ['API', 'Named models'],
    ]
      .filter(([k]) => n(k) !== undefined && +n(k) !== +n('Included'))
      .map(([k, label]) => ({ label, used: pct(+n(k)), ...resets }));
  return {
    limits: [{ label: whole, used: pct(+n('Included')), ...resets }, ...parts],
    ...(plan ? { plan: `Cursor ${plan}` } : {}),
  };
}
const LONG = 8 * 864e5;
/** The last days of a month are not a week: what was seen to have more than eight days to go is a month until that very end. Only that counts, never what it was called before. */
export const steady = (limits = [], before = [], at = Date.now(), now = Date.now()) =>
  limits.map(l => {
    const days = l.resets && /^This (?:week|month)$/.test(l.label) ? Date.parse(l.resets) : 0;
    if (!days) return l;
    const long =
      days - now > LONG || before.some(b => b.resets === l.resets && (b.long || days - Date.parse(at) > LONG));
    return long ? { ...l, label: 'This month', long } : l;
  });
export function fromOpenCode(d) {
  const go = d?.data?.go;
  return {
    limits: go
      ? [
          ['rolling', '5-hour limit'],
          ['weekly', 'This week'],
          ['monthly', 'This month'],
        ]
          .filter(([k]) => go[k])
          .map(([k, label]) => ({
            label,
            used: pct(go[k].percent),
            ...(go[k].resetsAt ? { resets: new Date(go[k].resetsAt).toISOString() } : {}),
          }))
      : [],
    ...(go ? { plan: 'OpenCode Go' } : {}),
  };
}
// Opens Cursor's terminal app out of sight, in Huddl's own empty folder, asks for its usage page the way a person would, and closes it.
async function cursorPage(cwd) {
  const { spawn } = await load(),
    env = { ...process.env, TERM: 'xterm-256color' },
    p = WIN
      ? spawn('cmd.exe', ['/c', 'cursor-agent'], { cols: 120, rows: 50, cwd, env })
      : spawn('/bin/sh', ['-c', 'exec cursor-agent'], { cols: 120, rows: 50, cwd, env });
  let out = '',
    last = Date.now(),
    gone = false;
  p.onData(d => {
    out += d;
    last = Date.now();
  });
  p.onExit(() => {
    gone = true;
  });
  const quiet = async (ms, max) => {
    const t = Date.now();
    while (!gone && Date.now() - t < max && Date.now() - last < ms) await nap(100);
  };
  // Silence before its first word is not being ready: started by the system and not from a terminal, it takes seconds to draw anything.
  const shows = async (what, max) => {
    for (const t = Date.now(); !gone && Date.now() - t < max; await nap(100))
      if (what.test(plainText(out))) return true;
    return false;
  };
  try {
    await shows(/Trust this workspace|→/, 25_000);
    await quiet(700, 12_000);
    if (/Trust this workspace/.test(plainText(out))) {
      out = '';
      p.write('a');
      await shows(/→/, 12_000);
      await quiet(700, 12_000);
    }
    out = '';
    p.write('/usage');
    await shows(/→ \/usage\s+\S/, 8000); // the command in its menu, and not only the letters just typed
    await quiet(300, 3000);
    p.write('\r');
    await shows(/Included\s+[\d.]+% used[\s\S]*(On-Demand|Esc to close)/, 20_000);
    return fromCursor(plainText(out));
  } finally {
    try {
      p.kill();
    } catch {}
  }
}
const freePort = () =>
  new Promise((ok, no) => {
    const s = createServer()
      .on('error', no)
      .listen(0, '127.0.0.1', () => {
        const { port } = s.address();
        s.close(() => ok(port));
      });
  });
export class Usage {
  constructor({ codex, cwd, file, counts = () => ({}), tell = () => {} }) {
    this.cwd = cwd;
    this.file = file;
    this.counts = counts;
    this.tell = tell;
    this.now = {};
    this.going = {};
    this.tried = {};
    this.missed = {};
    this.dark = {};
    this.away = new Set();
    if (file)
      try {
        this.now = JSON.parse(readFileSync(file, 'utf8'));
        for (const l of this.now.cursor?.limits ?? []) // saved by a version that believed its page, which calls every plan a month
          if (l.label === 'This month' && !l.long && Date.parse(l.resets) - Date.parse(this.now.cursor.at) <= LONG)
            l.label = 'This week';
      } catch {} // the last numbers survive a restart
    this.ask = {
      codex: async () => fromCodex(await codex()),
      claude: async () => {
        const { stdout } = await run(
            'claude',
            [
              '-p',
              '/usage',
              '--output-format',
              'json',
              '--no-session-persistence',
              '--setting-sources',
              '',
              '--strict-mcp-config',
              '--model',
              'claude-haiku-5-5',
            ],
            { cwd, timeout: 30_000 },
          ),
          d = JSON.parse(stdout),
          r = Array.isArray(d) ? d.at(-1) : d;
        return fromClaude(String(r.result ?? ''));
      },
      kimi: async () => {
        const port = await freePort(),
          c = start('kimi', ['web', '--port', String(port), '--no-open'], { cwd, stdio: 'ignore' });
        let gone = false;
        c.on('error', () => {
          gone = true;
        });
        c.on('close', () => {
          gone = true;
        });
        try {
          for (let i = 0; i < 60 && !gone; i++) {
            await nap(250);
            const key = (
              await readFile(
                path.join(process.env.KIMI_CODE_HOME || path.join(HOME, '.kimi-code'), 'server.token'),
                'utf8',
              ).catch(() => '')
            ).trim();
            if (!key) continue;
            const r = await fetch(`http://127.0.0.1:${port}/api/v1/oauth/usage`, {
              headers: { authorization: `Bearer ${key}` },
              signal: AbortSignal.timeout(12_000),
            }).catch(() => null);
            if (r?.ok) return fromKimi((await r.json()).data);
          }
          throw new Error('Kimi did not say');
        } finally {
          end(c);
        }
      },
      cursor: async () => {
        const page = await cursorPage(cwd).catch(() => null);
        if (page) return page;
        const d = JSON.parse(
          (await run('cursor-agent', ['about', '--format', 'json'], { cwd, timeout: 20_000 })).stdout,
        );
        return {
          limits: [],
          ...(d.subscriptionTier ? { plan: `Cursor ${d.subscriptionTier}` } : {}),
          page: 'https://cursor.com/dashboard?tab=usage',
        };
      },
      opencode: async () =>
        fromOpenCode(
          JSON.parse(
            (
              await run('opencode', ['--standalone', 'api', 'get', '/api/experimental/usage/limits'], {
                cwd,
                timeout: 20_000,
              })
            ).stdout,
          ),
        ),
    };
  }
  view() {
    const n = this.counts();
    return Object.fromEntries(
      Object.entries(this.now)
        .filter(([id]) => !this.away.has(id))
        .map(([id, u]) => [
          id,
          {
            ...u,
            limits: (u.limits ?? []).map(l =>
              l.resets && new Date(l.resets) < Date.now() ? { label: l.label, used: 0 } : l,
            ),
            here: n[id] ?? { day: 0, week: 0 },
          },
        ]),
    );
  }
  // Each one shows up as soon as it is known; one that does not answer keeps its last numbers. A new one is asked at once, the others at most every five minutes (Cursor every fifteen: its whole app has to open), or every 15 seconds when someone asks for it.
  /** Only these are connected. The meters of the others go out of sight at once. */
  only(ready) {
    this.away = new Set(Object.keys(this.now).filter(id => !ready.includes(id)));
  }
  async read(ready, force = false) {
    this.only(ready);
    for (const id of this.away) delete this.tried[id]; // signed out, or a check that did not answer: out of sight, its numbers wait
    await Promise.all(
      ready.map(id =>
        this.one(
          id,
          force
            ? 15_000
            : this.missed[id]
              ? Math.min(5 * 60_000, 30_000 * 2 ** (this.missed[id] - 1))
              : id === 'cursor'
                ? 15 * 60_000
                : 5 * 60_000,
        ),
      ),
    );
  }
  // Ask one again, unless that was done less than so many ms ago.
  async one(id, ms) {
    if (!this.ask[id] || this.away.has(id)) return;
    if (this.going[id]) return this.going[id];
    if (Date.now() - (this.tried[id] ?? 0) < ms) return;
    this.tried[id] = Date.now();
    return (this.going[id] = this.ask[id]()
      .then(u => {
        if (!u.limits?.length && this.now[id]?.limits?.length) throw new Error('No numbers this time');
        this.now[id] = {
          ...u,
          limits: id === 'cursor' ? steady(u.limits, this.now[id]?.limits, this.now[id]?.at) : u.limits,
          at: new Date().toISOString(),
        };
        delete this.dark[id];
        this.missed[id] = u.limits?.length || !u.page ? 0 : (this.missed[id] ?? 0) + 1;
        this.keep();
      })
      .catch(() => {
        this.dark[id] ??= Date.now();
        this.missed[id] = (this.missed[id] ?? 0) + 1;
        this.now[id] = { limits: [], ...this.now[id], quiet: true };
      })
      .finally(() => {
        delete this.going[id];
        this.tell(this.view());
      }));
  }
  keep() {
    if (this.file)
      try {
        writeFileSync(`${this.file}.new`, JSON.stringify(this.now));
        renameSync(`${this.file}.new`, this.file);
      } catch {}
  }
  heard(d) {
    if (!d?.rateLimits || !this.now.codex) return;
    const next = fromCodex(d);
    if (next.limits.length !== this.now.codex.limits.length) return;
    this.now.codex = { ...this.now.codex, ...next, at: new Date().toISOString() };
    this.keep();
    this.tell(this.view());
  } // Codex says so by itself after each answer
}
