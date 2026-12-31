// Conversations are append-only files: one line per event, flushed to disk in the order things happened. A line is
// on its way to the disk, not necessarily there yet, when the page shows it. Nothing is ever deleted.
import { mkdir, readdir, readFile, appendFile, cp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { patient, swap } from './platform.mjs';
const KEEP_BACKUPS = 14;
export class Store {
  constructor(root) {
    this.root = root;
    this.threads = path.join(root, 'threads');
    this.backups = path.join(root, 'backups');
    this.queues = new Map();
    this.onError = () => {};
  }
  file(id) {
    return path.join(this.threads, `${id}.jsonl`);
  }
  async load() {
    return Array.fromAsync(this.each());
  }
  // One thread after the other, so what was read of the last one is gone before the next one comes.
  async *each() {
    await mkdir(this.threads, { recursive: true });
    await mkdir(this.backups, { recursive: true });
    for (const f of (await readdir(this.threads)).filter(f => f.endsWith('.jsonl'))) {
      const raw = await readFile(path.join(this.threads, f), 'utf8'),
        events = [];
      if (raw && !raw.endsWith('\n')) await appendFile(path.join(this.threads, f), '\n'); // finish a line cut short by a crash
      for (const l of raw.split('\n'))
        if (l)
          try {
            events.push(JSON.parse(l));
          } catch {
            console.error(`Skipped one damaged line in ${f}`);
          }
      yield { id: f.slice(0, -6), events };
    }
  }
  append(id, event) {
    const q = (this.queues.get(id) ?? Promise.resolve())
      .then(() => patient(() => appendFile(this.file(id), `${JSON.stringify(event)}\n`, { flush: true })))
      .catch(e => this.onError(e));
    this.queues.set(id, q);
    return q;
  }
  flush() {
    return Promise.all(this.queues.values());
  }
  async backup() {
    await this.flush();
    const day = new Date().toISOString().slice(0, 10),
      to = path.join(this.backups, day);
    await cp(this.threads, to, { recursive: true, force: true });
    for (const old of (await readdir(this.backups))
      .filter(d => /^\d{4}-\d\d-\d\d$/.test(d))
      .sort()
      .slice(0, -KEEP_BACKUPS))
      await rm(path.join(this.backups, old), { recursive: true });
  }
  async settings(value) {
    const f = path.join(this.root, 'settings.json');
    if (!value) return JSON.parse(await readFile(f, 'utf8').catch(() => 'null'));
    await writeFile(`${f}.new`, JSON.stringify(value, null, 2), { flush: true });
    await swap(`${f}.new`, f);
  }
}
// Conversations from the first room (one file per topic). Read only: the originals stay where they are.
export async function readFirstRoom(dir) {
  const out = [];
  for (const f of (await readdir(dir).catch(() => [])).filter(f => /^transcript.*\.jsonl$/.test(f))) {
    const msgs = (await readFile(path.join(dir, f), 'utf8'))
      .split('\n')
      .filter(Boolean)
      .flatMap(l => {
        try {
          return [JSON.parse(l)];
        } catch {
          return [];
        }
      });
    if (msgs.length) out.push({ file: f, key: `${msgs[0].at}`, messages: msgs });
  }
  return out;
}
