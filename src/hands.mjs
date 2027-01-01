// One of them becomes several. Whoever already understands a job splits into copies of itself: each knows everything it knows, has its own copy of the code as it is at that moment, and does one part. Then they are one again.
// No brief to write and none to misread, which is what makes handing out work slow. Whose app cannot copy a conversation gets a helper of the same kind that starts from what is written down.
import { randomBytes } from 'node:crypto';
import { pulse } from './pulse.mjs';
import { clean } from './text.mjs';
const MOST = 3, // at once for one of them, if the user sets nothing else
  ALL = 8, // on the whole computer
  LOG = 160,
  LOW = 0.3, // less usage left than this, and what can go elsewhere goes elsewhere
  WAIT_MS = 100_000,
  KNOWS = new Set(['claude', 'codex']);
// An app may wrap what its helper said in words for the one who called it.
const bare = said =>
  String(said ?? '')
    .replace(/<([\w-]+)>[^<]*<\/\1>/g, '')
    .replace(/\[Subagent hand-back\][^\n]*\n+/, '')
    .replace(/^(agentId|usage|total_tokens|tool_uses|duration_ms):.*$/gm, '');
export class Hands {
  constructor({
    work,
    copies,
    agentFor,
    now = pulse,
    waitMs = WAIT_MS,
    prefs = () => ({}),
    left = () => 0.7,
    spent = () => false,
  }) {
    Object.assign(this, { work, copies, agentFor, now, waitMs, prefs, left, spent, on: new Map(), out: new Map() });
  }
  key(t, id) {
    return `${t.id} ${id}`;
  }
  of(t, id) {
    return this.on.get(this.key(t, id)) ?? [];
  }
  can(t) {
    return t.meta.split !== false && this.most() > 0 && !!t.meta.hands && !!t.meta.files && !t.guest();
  }
  most() {
    const n = this.prefs().helpers;
    return Number.isInteger(n) ? Math.min(5, Math.max(0, n)) : MOST;
  }
  busy(t, id) {
    return [...this.of(t, id), ...(this.out.get(this.key(t, id)) ?? [])].filter(h => h.state === 'doing');
  }
  // As many as the computer has room for: more at once than it can run makes everybody slower.
  room(own = 0) {
    const now = [...this.on.values(), ...this.out.values()].flat().filter(h => h.state === 'doing').length,
      busy = this.now.busy(),
      tight = this.now.tight(),
      most = this.most() - own;
    return Math.max(0, Math.min(most, ALL - now, tight > 1 || busy > 0.95 ? 1 : busy > 0.85 ? 2 : most));
  }
  // Which model a helper runs on. One that has to know what its owner knows is a copy of its owner. Anything else can go to whoever here has
  // the most usage left: always, if the user wants that, and otherwise once the owner's own runs low.
  who(t, seat, { copy = false } = {}) {
    const mode = this.prefs().helpersOn ?? 'auto',
      own = this.spent(seat.provider, seat) ? 0 : this.left(seat.provider);
    if (mode === 'same' || (copy && mode !== 'spare') || (mode === 'auto' && own > LOW)) return seat;
    const best = t.meta.seats
      .filter(s => s.provider !== seat.provider && !this.spent(s.provider, s))
      .map(s => ({ s, left: this.left(s.provider) }))
      .sort((a, b) => b.left - a.left)[0];
    return best && best.left > own + 0.1 ? best.s : seat;
  }
  // Seen by the user as one step of its owner, from the first moment to what it came back with.
  show(t, id, h, kind) {
    Object.assign(h, { id: `help-${randomBytes(5).toString('hex')}`, by: id, log: [], at: h.at ?? Date.now() });
    const tell = state =>
      t.act?.({
        id: h.id,
        by: id,
        kind: 'helper',
        state,
        at: new Date(h.at).toISOString(),
        title: h.title,
        detail: h.what || '',
        helper: { kind, model: h.model, provider: h.provider },
        ...(state === 'running' ? {} : { out: h.said || '', took: Date.now() - h.at }),
      });
    let soon = null;
    h.note = line => {
      line = clean(line, 200);
      if (!line || h.log.at(-1) === line) return;
      h.last = clean(line, 80);
      h.log.push(line);
      if (h.log.length > LOG) h.log.shift();
      soon ??= setTimeout(() => {
        soon = null;
        if (h.state === 'doing') t.flow?.(h.id, h.log.slice(-40).join('\n'));
      }, 300);
    };
    h.end = () => {
      clearTimeout(soon);
      tell(h.state === 'failed' ? (h.cut ? 'stopped' : 'failed') : 'done');
    };
    tell('running');
  }
  find(t, act) {
    return [...this.on, ...this.out]
      .filter(([k]) => k.startsWith(`${t.id} `))
      .flatMap(([, l]) => l)
      .find(h => h.id === act);
  }
  // What the user does to one of them.
  cut(t, act) {
    const h = this.find(t, act);
    if (h?.state !== 'doing' || !h.agent) throw new Error('It is not at work any more.');
    h.cut = true;
    h.agent.abort();
  }
  async say(t, act, text) {
    const h = this.find(t, act);
    text = String(text ?? '')
      .trim()
      .slice(0, 4000);
    if (h?.state !== 'doing' || !h.agent) throw new Error('It is not at work any more.');
    if (!text) throw new Error('There is nothing in it.');
    if (!(await h.agent.tell?.(`The user says to you: ${text}`)))
      throw new Error('It cannot hear you at this very moment. Try again in a few seconds.');
    h.note(`You said: ${text}`);
  }
  // Helpers that look, read, try to answer: they change nothing, so they need no job and no copy, and their owner goes on meanwhile.
  send(t, id, parts) {
    const seat = t.seat(id),
      own = t.run.get(id).agent,
      list = this.parts(parts),
      room = this.room(this.busy(t, id).length);
    if (!room) throw new Error('No room for another helper right now. Do it yourself, or wait until one is back.');
    if (list.length > room)
      throw new Error(`There is room for ${room} right now. Put the questions together into ${room}.`);
    const key = this.key(t, id),
      all = this.out.get(key) ?? [],
      on = this.who(t, seat);
    this.out.set(key, all);
    for (const p of list) {
      const { fork: _f, permit: _p, over: _o, typing: _t, running: _r, load: _l, ...plain } = own.seat,
        h = { ...p, state: 'doing', said: '', model: on.model, provider: on.provider };
      this.show(t, id, h, 'send');
      all.push(h);
      h.agent = this.agentFor(
        {
          ...plain,
          provider: on.provider,
          model: on.model,
          effort: on.effort,
          fast: on.fast,
          thread: t.id,
          scout: true,
          full: false,
          hands: false,
          files: true,
          web: true,
          rooms: false,
        },
        `You help ${seat.name}, who is at work on something larger and gave you one part of it to find out. You can read files and the web. You change nothing and talk to nobody else. Look properly, and at the thing itself rather than at what is said about it. Then answer in one message, at most 400 words: the answer first, then what it rests on (files with lines, addresses, exact numbers), then what you could not find out or are not sure of.`,
      );
      h.done = h.agent
        .turn(
          `${t.meta.folder ? `The project is in the folder ${t.meta.folder}. Look there, with full paths.\n\n` : ''}${p.title}\n\n${p.what}`.trim(),
          () => {},
          o => h.note(o),
        )
        .then(
          x => {
            h.state = 'ready';
            h.said = String(x).trim().slice(0, 6000);
          },
          e => {
            h.state = 'failed';
            h.said = h.cut ? 'The user stopped it.' : clean(e.message, 200);
          },
        )
        .finally(() => {
          h.agent.close?.();
          h.end();
          const l = this.out.get(key);
          if (!l?.includes(h)) return;
          l.splice(l.indexOf(h), 1);
          if (!l.length) this.out.delete(key);
          t.whisper(
            id,
            `Your helper is back from "${h.title}"${h.state === 'failed' ? ` without an answer: ${h.said}` : `:\n<<<\n${h.said}\n>>>`}`,
          );
        });
    }
    return `${list.length === 1 ? 'One helper is' : `${list.length} helpers are`} on it. Go on with your own part: what they find comes to you by itself. Do not wait for it and do not look for the same thing.`;
  }
  // What a provider's own helpers do is shown the same way. They are run by their app, so here they can only be watched.
  native(t, id, key, { title, last, said, state } = {}) {
    const k = `${t.id} ${id} ${key}`;
    this.kin ??= new Map();
    let h = this.kin.get(k);
    if (!h) {
      if (state && state !== 'doing') return;
      const s = t.seat(id);
      h = {
        title: clean(title, 120) || 'A helper',
        what: '',
        state: 'doing',
        said: '',
        model: s?.model,
        provider: s?.provider,
      };
      this.kin.set(k, h);
      this.show(t, id, h, 'own');
    }
    if (last) h.note(last);
    if (!state || state === 'doing') return;
    h.state = state;
    h.said = bare(said).trim().slice(0, 6000);
    h.end();
    this.kin.delete(k);
  }
  over(t, id) {
    if (!t) return;
    for (const k of this.kin?.keys() ?? [])
      if (k.startsWith(`${t.id} ${id} `)) this.native(t, id, k.slice(`${t.id} ${id} `.length), { state: 'ready' });
  }
  parts(parts) {
    const list = (Array.isArray(parts) ? parts : [])
      .map(p => ({
        title: clean(p?.title, 120),
        what: String(p?.what ?? '')
          .trim()
          .slice(0, 4000),
      }))
      .filter(p => p.title);
    if (!list.length) throw new Error('Name the parts, each with title and what.');
    return list;
  }
  async tool(t, id, a) {
    if (!this.can(t)) throw new Error('Splitting up is turned off in this thread.');
    if (a.action === 'split') return this.split(t, id, a.parts);
    if (a.action === 'send') return this.send(t, id, a.parts);
    if (a.action === 'join') return this.join(t, id);
    if (a.action === 'look') return this.list(t, id);
    throw new Error('Say split, send, look or join.');
  }
  list(t, id) {
    const l = [...this.of(t, id), ...(this.out.get(this.key(t, id)) ?? [])];
    return l.length
      ? l
          .map(
            h =>
              `- ${h.title}: ${h.state === 'doing' ? `at it for ${Math.max(1, Math.round((Date.now() - h.at) / 60_000))} min${h.last ? `, now ${h.last}` : ''}` : h.state === 'failed' ? `stopped: ${h.said}` : 'ready'}`,
          )
          .join('\n')
      : 'You are one.';
  }
  async split(t, id, parts) {
    const j = this.work.mine(t, id).find(j => j.state === 'doing' && !j.look),
      r = t.run.get(id),
      seat = t.seat(id);
    if (!j?.copy)
      throw new Error('Only inside a job that has its own copy of the code. Take the job first (the tool work).');
    if (this.of(t, id).length)
      throw new Error(`You are split already:\n${this.list(t, id)}\nBring them together with join first.`);
    const list = (Array.isArray(parts) ? parts : [])
      .map(p => ({
        title: clean(p?.title, 120),
        what: String(p?.what ?? '')
          .trim()
          .slice(0, 4000),
      }))
      .filter(p => p.title);
    if (!list.length)
      throw new Error(
        'Name the parts the others of you take, each with title and what. You keep a part yourself, so do not list that one.',
      );
    const room = this.room(this.busy(t, id).length),
      on = this.who(t, seat, { copy: true });
    if (!room) throw new Error('The computer is busy enough right now. Do it yourself, one part after the other.');
    if (list.length > room)
      throw new Error(`There is room for ${room} more of you right now. Put the parts together into ${room}.`);
    const base = await this.copies.settle(j.copy, `${j.title}: before splitting up`),
      hands = [],
      fork = (on === seat && KNOWS.has(seat.provider) && r.agent.session) || null;
    this.on.set(this.key(t, id), hands);
    for (const [i, p] of list.entries()) {
      const copy = await this.copies.make(j.copy.path, p.title, `${j.id}${i + 2}`, base),
        h = { ...p, copy, state: 'doing', at: Date.now(), said: '', model: on.model, provider: on.provider };
      hands.push(h);
      this.show(t, id, h, 'split');
      const { brief } = r.agent;
      h.agent = this.agentFor(
        {
          ...r.agent.seat,
          provider: on.provider,
          model: on.model,
          effort: on.effort,
          fast: on.fast,
          thread: t.id,
          hand: i + 2,
          ...(fork ? { fork } : {}),
        },
        brief,
      );
      const others = [...list.filter(x => x !== p).map(x => x.title), 'the rest of the job'];
      h.done = h.agent
        .turn(
          `${fork ? 'You have just split up: you are one of several of you now, and everything up to here is your own memory. The command you see last was the splitting; do not split again and do not go on with what the first of you was doing.' : `You help ${seat.name} with one part of a job, and they know the rest. The job: ${j.title}\n${(j.log ?? []).join('\n')}`}\nYour part, and only this: ${p.title}${p.what ? `\n${p.what}` : ''}\nThe others of you do: ${others.join('; ')}. Leave that to them, also where it would be quick.\nWork only in ${copy.path}. It is a copy of your own with everything as it is now. ${j.shared ? `What all parts agreed on:\n${j.shared}\n` : ''}Do not use the tool work and write no messages to anybody: the first of you does. When your part works, tried with its own test, commit it there and answer with three things in a few lines: what is there, what you learned that the others of you must know, and what is not certain.`,
          () => {},
          o => h.note(o),
        )
        .then(
          s => {
            h.state = 'ready';
            h.said = String(s).trim().slice(0, 2500);
          },
          e => {
            h.state = 'failed';
            h.said = h.cut ? 'The user stopped it.' : clean(e.message, 200);
          },
        )
        .finally(() => {
          h.agent.close?.();
          h.end();
          if (this.on.get(this.key(t, id)) === hands && hands.every(x => x.state !== 'doing') && !h.asked)
            t.whisper(
              id,
              `All the others of you are ready (${hands.map(x => x.title).join(', ')}). Bring them together with the tool hands, action join.`,
            );
        });
    }
    return `${list.length === 1 ? 'One more of you is' : `${list.length} more of you are`} at work, ${fork ? 'with everything you know' : 'from your notes'}: ${list.map(p => p.title).join('; ')}.\nWhat you had so far is saved in your copy as a commit. Do your own part now, and keep out of the files theirs is about. When you are through, call join.`;
  }
  // Waits for the others and puts everything into the copy of the job. What two of them changed in the same place is left for the first one to settle: it knows what both meant.
  async join(t, id) {
    const hands = this.of(t, id);
    if (!hands.length) return 'You are one already.';
    const j = this.work.mine(t, id).find(j => j.copy);
    for (const h of hands) h.asked = true;
    let timer;
    await Promise.race([
      Promise.all(hands.map(h => h.done)),
      new Promise(r => {
        timer = setTimeout(r, this.waitMs);
      }),
    ]);
    clearTimeout(timer);
    if (hands.some(h => h.state === 'doing'))
      return `Not all are ready yet:\n${this.list(t, id)}\nCall join again; it waits for them. If you have something left yourself, do that first.`;
    const out = [];
    let open = false;
    if (!j) {
      this.stop(t, id);
      return 'That job is over, so their parts were left out.';
    }
    await this.copies.settle(j.copy, j.title);
    for (let h; !open && (h = hands.shift()); ) {
      const clash =
        h.state === 'failed' ? null : await this.copies.blend(j.copy, h.copy, h.title).catch(e => [e.message]);
      out.push(
        `${h.title}: ${h.state === 'failed' ? `stopped (${h.said}). What was there is in ${h.copy.path}; do this part yourself` : clash.length ? `in, but both of you changed ${clash.join(', ')}. Settle that now in your copy and commit` : 'in'}.${h.state === 'ready' ? `\n${h.said}` : ''}`,
      );
      open = !!clash?.length;
    }
    if (hands.length) return `${out.join('\n\n')}\n\nThen call join again for: ${hands.map(h => h.title).join(', ')}.`;
    this.on.delete(this.key(t, id));
    return `${out.join('\n\n')}\n\nYou are one again, and all of it is in your copy${open ? '' : ', committed'}. Try it as a whole.`;
  }
  stop(t, id) {
    for (const [k, l] of this.on)
      if (k.startsWith(`${t.id} `) && (!id || k === this.key(t, id))) {
        this.on.delete(k);
        for (const h of l)
          if (h.state === 'doing') {
            h.cut = true;
            h.agent.abort();
          }
      }
    for (const [k, l] of this.out)
      if (k.startsWith(`${t.id} `) && (!id || k === this.key(t, id))) {
        this.out.delete(k);
        for (const h of l) {
          h.cut = true;
          h.agent.abort();
        }
      }
  }
}
