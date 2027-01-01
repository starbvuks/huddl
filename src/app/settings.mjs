// What the user set for all of Huddl, and what of a request may become a setting of it or of one thread.
import { MOST_PEOPLE, tone } from '../../public/tones.js';
import { ACCESS } from '../desk.mjs';
import { MODES } from '../prompt.mjs';
import { extra } from '../tidy.mjs';

/** Who is in the first room, until setup has seen which of them are there. */
export const LINEUP = [
  { id: 'claude', name: 'Claude', provider: 'claude', model: 'claude-opus-5-6', effort: 'high' },
  { id: 'codex', name: 'Codex', provider: 'codex', model: 'gpt-6.3-astra', effort: 'medium' },
  { id: 'grok', name: 'Grok', provider: 'cursor', model: 'grok-4.7', effort: 'high', fast: true },
  { id: 'kimi', name: 'Kimi', provider: 'kimi', model: 'kimi-code/k3.1-pro-highspeed', effort: 'high' },
];
const FRESH = {
  lineup: LINEUP,
  mode: 'open',
  depth: 0,
  visuals: true,
  files: true,
  hands: true,
  access: 'ask',
  rooms: true,
  web: true,
  memory: true,
  voices: 0,
  skillsOff: [],
  length: 'medium',
  rules: '',
};
const BUILT_IN = ['claude', 'codex', 'cursor', 'kimi', 'opencode'];

export class Settings {
  /** @param {{ store: any, keys: any, agents?: any, emit: (type: string, data: any) => void }} parts */
  constructor({ store, keys, agents, emit }) {
    this.store = store;
    this.keys = keys;
    this.agents = agents;
    this.emit = emit;
    this.now = FRESH;
  }
  async load() {
    this.now = { ...FRESH, ...(await this.store.settings()) };
    return this;
  }
  async change(patch, { tell = true } = {}) {
    this.now = { ...this.now, ...patch };
    await this.store.settings(this.now);
    if (tell) this.emit('settings', { settings: this.now });
  }

  #seatOk(s) {
    return (
      s &&
      ['id', 'name', 'provider', 'model'].every(k => typeof s[k] === 'string' && s[k] && s[k].length < 120) &&
      /^[\w-]+$/.test(s.id) &&
      (BUILT_IN.includes(s.provider) || this.keys.has(s.provider) || !!this.agents?.has(s.provider)) &&
      !s.model.startsWith('-') &&
      !/[@\n]/.test(s.name)
    );
  }
  /** A line-up as the page sent it, with nothing in it but what a seat may have. Throws when it cannot be used. */
  seats(list) {
    if (!Array.isArray(list) || !list.length || list.length > MOST_PEOPLE || !list.every(s => this.#seatOk(s)))
      throw new Error('That line-up is not valid.');
    if (new Set(list.map(s => s.name.toLowerCase())).size !== list.length)
      throw new Error('Two people in the room have the same name.');
    return list.map(({ id, name, provider, model, effort, fast, muted, ice, role, color }) => ({
      id,
      name: name.trim(),
      provider,
      model,
      effort: String(effort ?? ''),
      fast: !!fast,
      ...(muted && (!ice || ice.was) ? { muted: true } : {}),
      ...(role?.trim?.() ? { role: role.trim().slice(0, 400) } : {}),
      ...(tone(color) === undefined ? {} : { color: tone(color) }),
    }));
  }
  /** What of a request may be written into the meta of a thread. Everything else in it is left out. */
  forThread(b) {
    const p = {};
    if (typeof b.title === 'string' && b.title.trim())
      Object.assign(p, { title: b.title.trim().slice(0, 80), named: true });
    for (const k of [
      'pinned',
      'archived',
      'files',
      'web',
      'hands',
      'rooms',
      'split',
      'pair',
      'further',
      'full',
      'memory',
    ])
      if (typeof b[k] === 'boolean') p[k] = b[k];
    for (const k of ['builder', 'designer']) if (typeof b[k] === 'string' && b[k].length < 80) p[k] = b[k];
    if (Number.isInteger(b.voices) && b.voices >= 0 && b.voices <= 3) p.voices = b.voices;
    if (ACCESS.includes(b.access)) p.access = b.access;
    if (MODES[b.mode]) p.mode = b.mode;
    if (Number.isInteger(b.depth) && b.depth >= -1 && b.depth <= 8) p.depth = b.depth;
    if (b.seats) p.seats = this.seats(b.seats);
    return p;
  }
  /** What of a request may become a setting of Huddl itself. */
  forAll(b) {
    const p = this.forThread(b),
      kept = ['mode', 'depth', 'files', 'web', 'hands', 'access', 'rooms', 'memory', 'voices'];
    return {
      ...Object.fromEntries(kept.filter(k => k in p).map(k => [k, p[k]])),
      ...(p.seats ? { lineup: p.seats } : {}),
      ...(typeof b.visuals === 'boolean' ? { visuals: b.visuals } : {}),
      ...(typeof b.own === 'boolean' ? { own: b.own } : {}),
      ...(['short', 'medium', 'long'].includes(b.length) ? { length: b.length } : {}),
      ...(typeof b.rules === 'string' ? { rules: b.rules.trim().slice(0, 2000) } : {}),
      ...extra(b),
    };
  }
}
