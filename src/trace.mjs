// What someone did on the way to a result, kept as a trace: the files they opened, the commands they ran, what they changed. Only what happened, never what they thought.
// One group is one person at one piece of work. It ends with the message that says what came of it, when the user cuts in, or when they turn to another job.
// It is built from what is saved anyway (acts, looks, messages), step by step as it happens, and a summary is all the page gets until somebody opens it.
import { SOCIAL, kindOfLook, wordsOfLook } from '../public/steps.js';
import { checkOf, commitOf } from './proof.mjs';
const GAP_MS = 30 * 60_000,
  LAST = 4,
  MOST = 400,
  FILES = 8,
  SHOWN = 4; // the pictures and pages the story shows of one part
const going = a => a.state === 'running' || a.state === 'waiting',
  ends = a => +new Date(a.began ?? a.at) + (a.ms ?? 0);
export const PAGE = 200;

export class Trace {
  constructor() {
    this.groups = [];
    this.open = new Map();
    this.where = new Map();
  }
  into(by, after, at, job) {
    let g = this.open.get(by);
    if (
      g &&
      ((job && g.job && g.job !== job) || (+new Date(at) - g.to > GAP_MS && !g.steps.some(s => s.a && going(s.a))))
    ) {
      this.close(g);
      g = null;
    }
    if (!g) {
      g = {
        by,
        after,
        start: after,
        m: null,
        job: job ?? null,
        from: +new Date(at),
        to: +new Date(at),
        open: true,
        steps: [],
      };
      this.groups.push(g);
      this.open.set(by, g);
    }
    g.job ??= job ?? null;
    g.after = after;
    return g;
  }
  put(g, s) {
    g.id ??= s.id;
    g.steps.push(s);
    this.where.set(s.id, g);
    g.sum = null;
    return g;
  }
  close(g) {
    g.open = false;
    g.sum = null;
    if (this.open.get(g.by) === g) this.open.delete(g.by);
  }
  // Each returns the group that changed, or nothing.
  act(a) {
    if (SOCIAL.includes(a.kind)) return null;
    let g = this.where.get(a.id);
    if (g) {
      g.steps[g.steps.findLastIndex(s => s.id === a.id)].a = a;
      g.sum = null;
    } else g = this.put(this.into(a.by, a.after ?? 0, a.at, a.job), { id: a.id, a });
    g.to = Math.max(g.to, ends(a) || 0);
    return g;
  }
  look(l) {
    const g = this.put(this.into(l.by, l.after, l.at, l.job), { id: l.id, l });
    g.to = Math.max(g.to, +new Date(l.at));
    return g;
  }
  // Threads from before looks were kept have them on the message only.
  message(m) {
    const out = [];
    if (m.from === 'user') {
      for (const g of [...this.open.values()]) {
        this.close(g);
        out.push(g);
      }
      return out;
    }
    let g = this.open.get(m.from);
    if (m.opened?.length && !g?.steps.some(s => s.l)) {
      const at = m.at,
        l = m.opened.map((what, i) => ({ id: `o${m.n}-${i}`, l: { id: `o${m.n}-${i}`, by: m.from, at, what } }));
      if (!g) g = this.into(m.from, m.n - 1, at);
      g.steps.unshift(...l);
      g.id ??= l[0].id;
      g.sum = null;
      for (const s of l) this.where.set(s.id, g);
    }
    if (g) {
      g.m = m.n;
      g.after = m.n - 1;
      this.close(g);
      out.push(g);
    }
    return out;
  }
  // The user took message n back. What was changed on disk stays in sight, like in the list of acts.
  cut(n) {
    for (const g of this.groups) {
      if (g.m >= n) g.m = null;
      if (g.after < n) continue;
      const stay = g.steps.filter(s =>
        s.a
          ? (s.a.after ?? 0) < n || (s.a.kind === 'file' && s.a.state === 'done' && !s.a.undone)
          : (s.l.after ?? 0) < n && !String(s.id).startsWith('o'),
      );
      for (const s of g.steps) if (!stay.includes(s)) this.where.delete(s.id);
      Object.assign(g, { steps: stay, after: n - 1, start: Math.min(g.start ?? n - 1, n - 1), sum: null });
      if (g.open) this.close(g);
    }
    this.groups = this.groups.filter(g => g.steps.length);
  }
  of(id) {
    return this.where.get(id) ?? null;
  }
  view(g) {
    if (g.sum) return g.sum;
    const sum = {},
      files = {
        file: new Set(),
        read: new Set(),
        see: new Set(),
        page: new Set(),
        canvas: new Set(),
        skill: new Set(),
      },
      changed = new Map(),
      checks = new Map(),
      commits = [],
      pics = new Map(),
      pages = new Set();
    let plus = 0,
      minus = 0,
      bad = 0,
      on = 0,
      why = '';
    for (const { a, l } of g.steps) {
      const k = a ? a.kind : kindOfLook(l.what);
      if (a && (a.undone || a.state === 'denied')) continue;
      if (a && a.kind === 'file' && a.state !== 'done' && !going(a)) {
        bad++;
        continue;
      }
      if (k === 'see') {
        const p = a ? (a.path ?? a.title) : l.what;
        pics.delete(p);
        pics.set(p, { p });
      }
      if (k === 'page' && l) {
        pages.delete(l.what);
        pages.add(l.what);
      }
      if (a?.kind === 'picture' && a.file?.id) pics.set(a.file.id, { f: a.file.id });
      if (a?.kind === 'file' && a.state === 'done' && kindOfLook(a.path ?? a.title) === 'see')
        pics.set(a.path ?? a.title, { p: a.path ?? a.title });
      if (a?.why && a.kind === 'run') why = cut(a.why, 160);
      if (a?.kind === 'file' && a.state === 'done') {
        const p = a.path ?? a.title,
          f = changed.get(p);
        changed.delete(p);
        changed.set(p, {
          id: a.id,
          t: cut(a.title, 160),
          plus: (f?.plus ?? 0) + (a.plus ?? 0),
          minus: (f?.minus ?? 0) + (a.minus ?? 0),
          fresh: f?.fresh ?? !!a.fresh,
        });
      }
      const c = a && checkOf(a),
        made = a && commitOf(a);
      if (made) commits.push({ id: a.id, ...made });
      if (c) {
        checks.delete(c.key);
        checks.set(c.key, { id: a.id, ...c, key: undefined });
        if (a.state === 'failed') bad++;
        continue;
      }
      if (files[k]) files[k].add(a ? (a.path ?? a.title) : l.what);
      else sum[k] = (sum[k] ?? 0) + 1;
      if (a) {
        plus += a.kind === 'file' && a.state === 'done' ? (a.plus ?? 0) : 0;
        minus += a.kind === 'file' && a.state === 'done' ? (a.minus ?? 0) : 0;
        if (a.state === 'failed') bad++;
        if (going(a)) on++;
      }
    }
    for (const [k, s] of Object.entries(files)) if (s.size) sum[k] = s.size;
    if (checks.size) sum.check = Math.max(...[...checks.values()].map(c => c.pass + c.fail));
    return (g.sum = {
      id: g.id,
      by: g.by,
      after: g.after,
      start: g.start ?? g.after,
      m: g.m,
      job: g.job,
      from: g.from,
      to: g.to,
      open: g.open,
      n: g.steps.length,
      sum,
      plus,
      minus,
      bad,
      on,
      last: g.open || on ? g.steps.slice(-LAST).map(slim) : [],
      ...(changed.size ? { files: [...changed.values()].slice(-FILES) } : {}),
      ...(checks.size ? { checks: [...checks.values()].slice(-3) } : {}),
      ...(commits.length && !g.open ? { commits: commits.slice(-3) } : {}),
      ...(pics.size ? { pics: [...pics.values()].slice(-SHOWN) } : {}),
      ...(pages.size ? { pages: [...pages].slice(-SHOWN) } : {}),
      ...(why ? { why } : {}),
    });
  }
  views() {
    return this.groups.slice(-MOST).map(g => this.view(g));
  }
  // Everything in one line: what a room of work did so far.
  total() {
    if (!this.groups.length) return null;
    const sum = {};
    let plus = 0,
      minus = 0,
      bad = 0,
      on = 0,
      n = 0;
    const files = new Set(),
      now = [];
    for (const g of this.groups) {
      const v = this.view(g);
      for (const [k, x] of Object.entries(v.sum))
        if (k !== 'file') sum[k] = k === 'check' ? Math.max(sum[k] ?? 0, x) : (sum[k] ?? 0) + x;
      plus += v.plus;
      minus += v.minus;
      bad += v.bad;
      on += v.on;
      n += v.n;
      if (v.open) {
        const s = g.steps.at(-1);
        now.push({ by: g.by, ...slim(s) });
      }
      for (const { a } of v.sum.file ? g.steps : [])
        if (a?.kind === 'file' && !a.undone && ['done', 'running', 'waiting'].includes(a.state))
          files.add(a.path ?? a.title);
    }
    if (files.size) sum.file = files.size;
    return {
      n,
      sum,
      plus,
      minus,
      bad,
      on,
      groups: this.groups.length,
      from: this.groups[0].from,
      to: Math.max(...this.groups.map(g => g.to)),
      last: now.sort((a, b) => String(a.at).localeCompare(String(b.at))).slice(-3),
    };
  }
  // A piece of a long group, newest last. Without a place to start: the end of it.
  page(id, from) {
    const g = this.groups.find(g => g.id === id) ?? this.of(id);
    if (!g) return null;
    const at = Number.isInteger(from)
      ? Math.max(0, Math.min(from, g.steps.length))
      : Math.max(0, g.steps.length - PAGE);
    return { id: g.id, from: at, all: g.steps.length, steps: g.steps.slice(at, at + PAGE).map(slim) };
  }
  step(id) {
    return this.of(id)?.steps.find(s => s.id === id) ?? null;
  }
}
const cut = (s, n) => {
  s = String(s ?? '').trim();
  return s.length > n ? `${s.slice(0, n)}…` : s;
};
// What one line needs. The rest (the diff, what came out) is fetched when the line is opened.
export function slim({ id, a, l }) {
  if (l) return { id, k: kindOfLook(l.what), t: cut(wordsOfLook(l.what), 160), at: l.at };
  const c = checkOf(a);
  return {
    id,
    k: a.kind,
    t: cut(a.title, 240),
    s: a.state,
    at: a.began ?? a.at,
    ...(a.why ? { why: cut(a.why, 160) } : {}),
    ...(a.ms ? { ms: a.ms } : {}),
    ...(a.plus ? { plus: a.plus } : {}),
    ...(a.minus ? { minus: a.minus } : {}),
    ...(a.fresh ? { fresh: true } : {}),
    ...(a.undone ? { undone: true } : {}),
    ...(a.queued ? { queued: true } : {}),
    ...(c ? { c: { pass: c.pass, fail: c.fail } } : {}),
  };
}
