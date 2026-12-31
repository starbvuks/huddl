// What carries over from one thread to the next: a short list the user can read, change and empty. Everything else a thread knows stays in that thread.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { alike } from '../public/asks.js';
import { swap } from './platform.mjs';
import { redact } from './redact.mjs';
const MAX = 60,
  SHOWN = 8000;
// Private life never travels between threads on a model's word. The user can still write anything here themselves.
export const PRIVATE =
  /\b(suicid\w*|self.?harm\w*|depress\w*|anxi(ety|ous)|therap(y|ist)\w*|panic|diagnos\w*|medicat\w*|illness|pregnan\w*|breakup|broke up|divorc\w*|girlfriend|boyfriend|ex.?(wife|husband)|affair|debts?|bankrupt\w*|salary|addict\w*|lonel\w*|grie(f|v\w+)|sexual\w*|religio\w*|passwords?|ssn|social security)\b/i;
export class Memory {
  constructor(data) {
    this.file = path.join(data, 'memory.json');
    this.items = [];
    this.writing = Promise.resolve();
  }
  async load() {
    this.items = JSON.parse(await readFile(this.file, 'utf8').catch(() => '[]'));
    return this;
  }
  save() {
    this.told?.();
    const text = JSON.stringify(this.items, null, 1);
    return (this.writing = this.writing
      .catch(() => {})
      .then(async () => {
        await writeFile(`${this.file}.new`, text, { flush: true });
        await swap(`${this.file}.new`, this.file);
      }));
  }
  async add(text, { by = 'user', name = '', thread = '' } = {}) {
    text = redact(String(text ?? ''))
      .replace(/\s+/g, ' ')
      .trim();
    if (text.length < 4) throw new Error('Write what to remember.');
    if (text.length > 300) throw new Error('Keep it to one fact, under 300 characters.');
    if (by !== 'user' && PRIVATE.test(text)) throw new Error('That is private and stays in this thread.');
    const old = this.items.find(i => i.text === text || (by !== 'user' && alike(i.text, text)));
    if (old) {
      if (by === 'user' || old.by === 'user') return old;
      Object.assign(old, { text, at: new Date().toISOString() });
      await this.save();
      return old;
    }
    if (by !== 'user' && this.items.length >= MAX) {
      const i = this.items.findIndex(x => x.by !== 'user');
      if (i < 0) throw new Error('The list is full, and all of it was written by the user.');
      this.items.splice(i, 1);
    }
    const item = { id: crypto.randomUUID().slice(0, 8), text, by, name, thread, at: new Date().toISOString() };
    this.items.push(item);
    await this.save();
    return item;
  }
  async edit(id, text) {
    const i = this.items.find(x => x.id === id);
    if (!i) throw new Error('That is not there any more.');
    text = String(text).replace(/\s+/g, ' ').trim().slice(0, 300);
    if (!text) return this.drop(id);
    Object.assign(i, { text, by: 'user', at: new Date().toISOString() });
    await this.save();
  }
  async drop(id) {
    this.items = id === 'all' ? [] : this.items.filter(x => x.id !== id);
    await this.save();
  }
  // The newest that fit, oldest first.
  text() {
    let room = SHOWN;
    const out = [];
    for (const i of this.items.toReversed()) if ((room -= i.text.length + 3) >= 0) out.unshift(`- ${i.text}`);
    return out.join('\n');
  }
}
