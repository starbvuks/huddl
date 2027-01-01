// Brings a conversation the user had in Claude Code, Codex or T3 Code into a thread. The agent it was with goes on here with all it knows, in a copy: the original is only ever read.
// Everybody else gets what the user said there in their own words, how it stood and what was changed (brought.mjs).
import { constants } from 'node:fs';
import { copyFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { MOST_PEOPLE, nextTone } from '../public/tones.js';
import { fitting } from './brought.mjs';
import { full, shortPath } from './platform.mjs';
import { whereabouts } from './project.mjs';
import { clean, short, whole } from './text.mjs';

const WHO = { claude: 'Claude', codex: 'Codex' },
  FILES = 200,
  LAST = 6000,
  READS = 3_000_000; // letters of the old conversation kept to read
const BID = /^[0-9a-f]{12}$/;
const refuse = text => {
  throw Object.assign(new Error(text), { code: 409 });
};

export class Bringin {
  /**
   * @param {{ sessions: import('./sessions.mjs').Sessions, rooms: any, root: string, catalog: () => any[] | null, out: () => Record<string, boolean>, keep: (id: string, totals: any) => void }} o
   * root: where the attachments of a thread lie. What is kept of a conversation lies there too, so it goes wherever the thread goes.
   */
  constructor(o) {
    Object.assign(this, o);
    this.now = new Map(); // one at a time in a thread
  }
  at(t, bid, end = 'json') {
    return path.join(this.root, t.id, `brought-${bid}.${end}`);
  }
  // It belongs to the thread itself, never to a room or a private chat in it.
  dir(t) {
    if (!t.meta.folder) refuse('Pick the project first. Then its conversations are here.');
    return full(t.meta.folder);
  }
  async dirs(t) {
    const dir = this.dir(t),
      { trees } = await whereabouts(dir),
      root = t.meta.own?.root;
    return [dir, ...(root ? [full(root)] : []), ...trees.map(x => x.path)];
  }
  /** What there is to bring in, newest first. */
  async list(t) {
    const all = await this.sessions.list(await this.dirs(t));
    return all.map(({ file, size, ...s }) => {
      const m = t.messages.findLast(x => x.brought?.key === s.key);
      return {
        ...s,
        cwd: shortPath(s.cwd),
        name: this.nameOf(s),
        ...(m ? { here: { n: m.n, more: s.at > Date.parse(m.brought.to) } } : {}),
      };
    });
  }
  bring(t, key) {
    const go = (this.now.get(t.id) ?? Promise.resolve()).catch(() => {}).then(() => this.#bring(t, String(key)));
    this.now.set(t.id, go);
    return go.finally(() => {
      if (this.now.get(t.id) === go) this.now.delete(t.id);
    });
  }
  async #bring(t, key) {
    const s = (await this.sessions.list(await this.dirs(t))).find(x => x.key === key);
    if (!s) refuse('That conversation is not there any more.');
    const before = t.messages.filter(m => m.brought?.key === key),
      old = before.at(-1)?.brought,
      had = new Set((await Promise.all(before.map(m => this.kept(t, m.brought.id)))).flatMap(k => k?.keys ?? [])),
      bid = crypto.randomUUID().replaceAll('-', '').slice(0, 12);
    await mkdir(path.join(this.root, t.id), { recursive: true });
    const waits = before.findLast(m => m.brought.state === 'waiting'),
      joined = before.some(m => ['waiting', 'in'].includes(m.brought.state));
    let why = joined ? '' : this.cannot(s);
    // Read after it was copied: the others never know less than the agent will remember.
    const copied =
      !why && s.provider === 'claude' && (waits || !joined) && (await this.copy(t, waits?.brought.id ?? bid, s));
    if (copied === null) why = `${WHO.claude} could not be brought along, because its file could not be copied.`;
    const all = await this.sessions.read(s),
      turns = all.turns.filter(x => !had.has(x.key)),
      asks = turns.filter(x => !x.agent);
    if (old && (joined || why) && !turns.length && whole(all.last, LAST) === old.last)
      refuse('Nothing new was said there since you brought it in.');
    if (!all.turns.length) refuse('Nothing was said in that conversation.');
    if (copied && all.totals) this.keep(copied, all.totals);

    const from = (t.messages.at(-1)?.n ?? 0) + 1,
      text = fitting(asks.map(x => x.text || `(${x.shots > 1 ? `${x.shots} pictures` : 'a picture'})`)),
      seat = joined || why ? null : this.seatFor(t, s);
    if (!joined && !why && !seat) why = 'This thread is full, so nobody could join.';
    const brought = {
      id: bid,
      key,
      app: s.app,
      provider: s.provider,
      model: s.model,
      title: s.title,
      session: s.id,
      by: seat?.id ?? before.findLast(m => m.brought.by)?.brought.by ?? null,
      // waiting: the agent picks it up with its first words here. in: it has. text: only the words came along. more: what was said there since.
      state: seat ? 'waiting' : old ? 'more' : 'text',
      ...(why && !old ? { why } : {}),
      ...(s.busy ? { busy: true } : {}),
      ...(old ? { more: true } : {}),
      from: new Date(turns[0]?.at || s.began).toISOString(),
      to: new Date(Math.max(s.at, turns.at(-1)?.end ?? 0)).toISOString(),
      cwd: all.cwd || s.cwd,
      files: [...new Set(turns.flatMap(x => x.files))].slice(0, FILES),
      last: whole(all.last, LAST),
      asks: asks.map((x, i) => ({
        n: from + i,
        at: new Date(x.at || s.began).toISOString(),
        text: text[i],
        came: short(x.said.at(-1), 260),
        ...(x.files.length ? { files: x.files.slice(0, 12) } : {}),
      })),
    };
    await this.write(t, bid, brought, turns);
    const fresh = !t.messages.length && !t.meta.named;
    t.soft({
      ...(seat && !t.seat(seat.id) ? { seats: [...t.meta.seats, seat] } : {}),
      ...(fresh ? { title: short(s.title, 60), named: true } : {}),
      ...(fresh && seat ? { builder: `${t.id.slice(0, 8)}-${seat.id}` } : {}),
    });
    const m = {
      n: from + asks.length,
      from: 'user',
      text: `Brought in from ${s.app}: ${s.title}`,
      at: new Date().toISOString(),
      brought,
    };
    t.takeIn(m);
    return { n: m.n, seat: seat?.id ?? null, state: brought.state, ...(why ? { why } : {}) };
  }
  // Why the agent itself cannot come, in one sentence, or nothing.
  cannot(s) {
    const who = WHO[s.provider];
    if (this.out()[s.provider])
      return `${who} is not connected here, so what was said came along, but not ${who} itself.`;
    const p = this.catalog()?.find(x => x.id === s.provider);
    if (this.catalog() && (!p?.models?.length || p.error))
      return `${who} does not answer right now, so what was said came along, but not ${who} itself.`;
    return '';
  }
  // Copied next to the thread, in no time and without taking space where the disk can do that. Null when it did not work.
  async copy(t, bid, s) {
    const to = this.at(t, bid, 'jsonl');
    try {
      await copyFile(s.file, `${to}.new`, constants.COPYFILE_FICLONE);
      await rename(`${to}.new`, to);
      return to;
    } catch {
      await rm(`${to}.new`, { force: true }).catch(() => {});
      return null;
    }
  }
  nameOf(s) {
    return this.modelOf(s)?.name ?? s.model.replace(/^claude-/, '');
  }
  // The same model, or the one of its family that is here now, or whatever this provider has.
  modelOf(s) {
    const all = this.catalog()?.find(x => x.id === s.provider)?.models ?? [],
      id = s.model.replace(/\[.*\]$/, ''),
      kin = id.match(/opus|sonnet|haiku|fable/)?.[0];
    return all.find(m => m.id === id) ?? all.find(m => kin && m.id.includes(kin)) ?? all[0];
  }
  seatFor(t, s) {
    const m = this.modelOf(s),
      model = m?.id ?? s.model,
      free = x => !x.away && !x.ice && !t.messages.some(y => y.from === x.id) && t.run.get(x.id)?.agent.fresh,
      taken = t.messages.filter(y => y.brought?.state === 'waiting').map(y => y.brought.by),
      here = t.meta.seats.find(x => x.provider === s.provider && x.model === model && free(x) && !taken.includes(x.id));
    if (here && !t.messages.length) return here;
    if (t.meta.seats.length >= MOST_PEOPLE) return here ?? null;
    const base = clean(m?.name ?? WHO[s.provider], 20).replace(/[@#*`<>"]/g, ''),
      used = t.meta.seats.map(x => x.name.toLowerCase());
    let name = base;
    for (let i = 2; used.includes(name.toLowerCase()); i++) name = `${base} ${i}`;
    return {
      id: `s${crypto.randomUUID().slice(0, 7)}`,
      name,
      provider: s.provider,
      model,
      ...(m?.effort ? { effort: m.effort } : {}),
      color: nextTone(t.meta.seats, s.provider),
    };
  }

  /* ---------- what is kept of it ---------- */
  async write(t, bid, b, turns) {
    let room = READS;
    const said = [];
    // The newest first, for when it is too much.
    for (const x of turns.toReversed()) {
      const words = x.said.reduce((n, s) => n + s.length, x.text.length);
      if ((room -= words) < 0) break;
      said.unshift({
        at: x.at,
        text: x.text,
        shots: x.shots || undefined,
        agent: x.agent || undefined,
        said: x.said,
        files: x.files,
      });
    }
    const left = turns.length - said.length,
      stamp = at => (at ? new Date(at).toISOString().slice(0, 16).replace('T', ' ') : '');
    await writeFile(this.at(t, bid), JSON.stringify({ keys: turns.map(x => x.key), left, turns: said }), {
      mode: 0o600,
    });
    // The same for an agent who wants to look something up.
    await writeFile(
      this.at(t, bid, 'md'),
      `# ${b.title}\n\n${said
        .map(
          x =>
            `## ${x.agent ? 'Another agent' : 'The user'}, ${stamp(x.at)}\n\n${x.text || '(a picture)'}\n\n### ${WHO[b.provider]}\n\n${x.said.join('\n\n') || '(no answer)'}${x.files.length ? `\n\nChanged: ${x.files.join(', ')}` : ''}`,
        )
        .join('\n\n')}\n`,
      { mode: 0o600 },
    );
  }
  async kept(t, bid) {
    if (!BID.test(bid)) return null;
    return JSON.parse(await readFile(this.at(t, bid), 'utf8').catch(() => 'null'));
  }
  /** The old conversation, to read. */
  async read(t, bid) {
    const m = t.messages.find(x => x.brought?.id === bid),
      k = m && (await this.kept(t, bid));
    if (!k) return null;
    const { keys, ...rest } = k,
      { app, provider, model, title, from, to, files } = m.brought;
    return { app, provider, model, title, from, to, files, name: this.nameOf({ provider, model }), ...rest };
  }
  /** What the agent goes on from: a file for Claude, which finds it from any folder, and the number of the conversation for Codex. */
  fork(t, m) {
    const b = m.brought;
    return {
      fork: b.provider === 'claude' ? this.at(t, b.id, 'jsonl') : b.session,
      apart: `${clean(b.title, 80)} (in Huddl)`,
    };
  }
  file(t, m) {
    return this.at(t, m.brought.id, 'md');
  }
  /** It has its own conversation now, so the copy is not needed any more. */
  done(t, m) {
    return rm(this.at(t, m.brought.id, 'jsonl'), { force: true }).catch(() => {});
  }
}
