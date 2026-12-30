// A build that somebody left running. Their own tool put it in the background and gave the word back at once. Without this Huddl would ask them to go on, and all they could do is look again and again whether it is through.
import { open } from 'node:fs/promises';
import { heavy } from './turns.mjs';
const MOST_MS = 45 * 60_000, // longer than any build: then they look for themselves
  TAIL = 2400;
// What the answer of a command says about it, or nothing. A server that is meant to stay is not waited for.
export function left(a, now = Date.now()) {
  if (a.kind !== 'run' || a.state !== 'done' || !/moved to the background|running in the background/i.test(a.out ?? ''))
    return null;
  const what = a.command ?? a.detail ?? a.title ?? '',
    pid = +(/\bPID:\s*(\d+)/i.exec(a.out)?.[1] ?? 0),
    file = /streaming to:\s*(.+?)\s*(?:\n|$)/i.exec(a.out)?.[1] ?? '';
  return pid > 1 && heavy(what) ? { id: a.id, what, why: a.why ?? '', pid, file, at: now } : null;
}
export const runs = (w, now = Date.now()) => {
  if (now - w.at > MOST_MS) return false;
  try {
    process.kill(w.pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
};
export async function outcome(w) {
  let f;
  try {
    f = await open(w.file);
    const { size } = await f.stat(),
      n = Math.min(size, TAIL),
      b = Buffer.alloc(n);
    await f.read(b, 0, n, size - n);
    return b
      .toString('utf8')
      .replace(/^\uFFFD+/, '')
      .trim();
  } catch {
    return '';
  } finally {
    await f?.close();
  }
}
export const word = (w, out) =>
  `What you left running is through, after ${Math.max(1, Math.round((Date.now() - w.at) / 60_000))} min: ${w.what.slice(0, 300)}\n${out ? `The end of what it said:\n<<<\n${out}\n>>>` : `What it said is in ${w.file || 'its own output'}.`}\nGo on from there.`;
