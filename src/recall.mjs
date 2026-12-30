// Looking things up for the models. The room runs the search and hands over what it finds, so every provider gets the
// same memory and none of them runs anything. Conversations: context-mode. Code projects: trail. Both only read, and
// keep their indexes in our own data folder. context-mode can also run code: only its index and search are ever called.
import { start, run, end } from './platform.mjs';
import { createInterface } from 'node:readline';
import { createHash } from 'node:crypto';
import { mkdir, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
const LIMIT = 14_000,
  clip = t => (t.length > LIMIT ? `${t.slice(0, LIMIT)}\n(more was found; search for something narrower)` : t);
const written = (m, name) =>
  `## #${m.n} ${m.from === 'user' ? (m.who ?? 'The user') : name(m.from)}, ${m.at?.slice(0, 16).replace('T', ' ') ?? ''}\n\n${[...(m.about ?? []).map(a => `(about: "${a.text}")`), m.text.replace(/^#+ /gm, '')].join('\n')}`;

// Works without context-mode too: the messages that share the most, and the rarest, words.
export function scan(messages, name, query) {
  const words = [...new Set(query.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])],
    low = messages.map(m => m.text.toLowerCase()),
    weight = words.map(w => Math.log(1 + messages.length / (1 + low.filter(t => t.includes(w)).length)));
  return messages
    .map((m, i) => ({ m, s: words.reduce((s, w, k) => s + (low[i].includes(w) ? weight[k] : 0), 0) }))
    .filter(x => x.s > 0)
    .sort((a, b) => b.s - a.s || b.m.n - a.m.n)
    .slice(0, 10)
    .sort((a, b) => a.m.n - b.m.n)
    .map(x => written(x.m, name))
    .join('\n\n');
}
// Both searches together, each message once.
export const merge = (deep, near) => {
  const n = t => t.match(/## #(\d+)/)?.[1],
    had = new Set([...deep.matchAll(/## #(\d+)/g)].map(m => m[1]));
  return [deep, ...near.split(/\n\n(?=## #\d)/).filter(t => t && !had.has(n(t)))].filter(Boolean).join('\n\n');
};
class ContextMode {
  constructor(data) {
    this.data = data;
    this.id = 0;
    this.pending = new Map();
    this.size = new Map();
  }
  start() {
    return (this.ready ??= (async () => {
      const home = path.join(this.data, 'recall'),
        cwd = path.join(home, 'room');
      await mkdir(cwd, { recursive: true });
      const child = start('context-mode', ['server', '--agent', 'claude-code'], {
        cwd,
        stdio: ['pipe', 'pipe', 'ignore'],
        env: { ...process.env, CONTEXT_MODE_DATA_DIR: home, CLAUDE_PROJECT_DIR: cwd, DO_NOT_TRACK: '1' },
      });
      this.child = child;
      const gone = () => {
        if (this.child !== child) return;
        this.child = this.ready = null;
        this.size.clear();
        for (const p of this.pending.values()) p.no(new Error('context-mode stopped'));
        this.pending.clear();
      };
      child.on('error', gone);
      child.on('close', gone);
      child.stdin.on('error', () => {});
      createInterface({ input: child.stdout }).on('line', l => {
        let m;
        try {
          m = JSON.parse(l);
        } catch {
          return;
        }
        const p = this.pending.get(m.id);
        if (!p || m.method) return;
        this.pending.delete(m.id);
        m.error || m.result?.isError
          ? p.no(new Error(m.error?.message ?? m.result.content?.[0]?.text))
          : p.ok(m.result);
      });
      await this.call('initialize', {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'idea-room', version: '1' },
      });
      child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
    })().catch(e => {
      this.ready = null;
      throw e;
    }));
  }
  call(method, params) {
    const id = ++this.id;
    return new Promise((ok, no) => {
      if (!this.child) return no(new Error('context-mode is not running'));
      const t = setTimeout(() => {
          this.pending.delete(id);
          no(new Error('context-mode took too long'));
        }, 8000),
        end = f => v => {
          clearTimeout(t);
          f(v);
        };
      this.pending.set(id, { ok: end(ok), no: end(no) });
      this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });
  }
  tool(name, args) {
    return this.call('tools/call', { name, arguments: args });
  }
  async search(source, messages, name, query) {
    await this.start();
    if (this.size.get(source) !== messages.length) {
      await this.tool('ctx_index', { content: messages.map(m => written(m, name)).join('\n\n'), source });
      this.size.set(source, messages.length);
    }
    return (
      (await this.tool('ctx_search', { queries: [query], source })).content
        ?.map(c => c.text)
        .join('\n')
        .replace(/^Query ".*":\n/, '')
        .replaceAll(`${source} #`, 'piece ') ?? ''
    );
  }
}
export class Recall {
  constructor(data) {
    this.data = data;
    this.ctx = new ContextMode(data);
  }
  kill() {
    end(this.ctx.child);
  }
  async room(label, thread, query) {
    const name = id => thread.name(id),
      all = thread.messages.length > 60 ? thread.messages.slice(0, -30) : thread.messages;
    if (!all.length) return '';
    // The last few messages are left out: everyone has just heard them, and they only repeat the question.
    const near = scan(all, name, query);
    let deep = '';
    try {
      deep = await this.ctx.search(thread.id, all, name, query);
    } catch (e) {
      if (!this.told) console.error('Searching without context-mode:', e.message);
      this.told = true;
    }
    return `${label}:\n${clip(merge(deep, near)) || 'Nothing found.'}`;
  }
  async project(dir, query) {
    const root = await projectRoot(dir),
      at = path.join(this.data, 'trail', createHash('sha1').update(root).digest('hex').slice(0, 12));
    await mkdir(at, { recursive: true });
    const trail = (...args) =>
      run('trail', ['--dir', at, ...args], {
        cwd: root,
        timeout: 45_000,
        maxBuffer: 8e6,
        env: { ...process.env, DO_NOT_TRACK: '1' },
      }).then(
        r => r.stdout,
        e => {
          if (e.stdout) return e.stdout;
          throw new Error(
            e.code === 'ENOENT'
              ? 'Searching a project needs the trail tool, which is not installed. Open the files instead'
              : 'trail could not read that project',
          );
        },
      );
    await trail('build', root);
    const out = await trail('ask', query, root, '--source', '--no-refresh');
    return `In ${root.replace(homedir(), '~')}, from trail:\n${
      clip(
        out
          .split('\n')
          .filter(l => !/^(⬆|\[trail\])/.test(l))
          .join('\n')
          .trim(),
      ) || 'Nothing found.'
    }`;
  }
}
// Only a real project inside the home folder, never a hidden folder such as .ssh.
export async function projectRoot(dir, home = homedir()) {
  const full = await realpath(path.resolve(home, dir.replace(/^~(?=[\\/]|$)/, home))).catch(() => {
      throw new Error('That folder does not exist.');
    }),
    inside = path.relative(await realpath(home), full);
  if (
    !inside ||
    inside.startsWith('..') ||
    path.isAbsolute(inside) ||
    inside.split(/[\\/]/).some(p => p.startsWith('.')) ||
    ['Library', 'AppData'].includes(inside.split(/[\\/]/)[0])
  )
    throw new Error('That is not a project the room may search.');
  for (
    let d = (await stat(full)).isDirectory() ? full : path.dirname(full);
    d.length > home.length;
    d = path.dirname(d)
  )
    if (await stat(path.join(d, '.git')).catch(() => null)) return d;
  throw new Error('That is not a code project (no Git repository there).');
}
export const askedFor = text => {
  const m = text.match(/^in\s+["'“]?((?:~|\/|[a-z]:[\\/])[^:"'”]*?)["'”]?\s*:\s*(.+)$/i);
  return m ? { dir: m[1].trim(), query: m[2].trim() } : { query: text.replace(/^["'“]|["'”]$/g, '').trim() };
};
