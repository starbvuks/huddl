// The user's own hands on a project's files: open any of them, change it, save it. Only what is inside the project, and never over someone else's newer version.
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { mkdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { patient } from './platform.mjs';

const MOST = 2e6,
  hash = b => createHash('sha256').update(b).digest('hex').slice(0, 24),
  err = (m, code = 400) => Object.assign(new Error(m), { code });
// Links are followed before looking, so one that points out of the project does not lead there.
export async function at(dir, p, fresh = false) {
  p = String(p ?? '');
  if (!p.trim() || p.includes('\0') || p.length > 1000) throw err('Say which file.');
  const root = await realpath(dir),
    file = path.resolve(root, p),
    within = f => {
      const r = path.relative(root, f);
      return r && !r.startsWith('..') && !path.isAbsolute(r) && r.split(path.sep)[0].toLowerCase() !== '.git';
    };
  if (!within(file)) throw err('That is not in this project.');
  let up = file,
    real;
  for (;;) {
    real = await realpath(up).catch(() => null);
    if (real || !fresh) break;
    up = path.dirname(up);
  }
  if (!real) throw err('This file is gone.', 404);
  if ((real !== root && !within(real)) || (real === root && !fresh)) throw err('That leads out of this project.');
  return file;
}
const before = (dir, p, ref = 'HEAD') =>
  new Promise(r =>
    execFile(
      'git',
      ['show', `${ref}:./${p.split(path.sep).join('/')}`],
      { cwd: dir, maxBuffer: MOST * 2, windowsHide: true },
      (e, out) => r(e ? '' : out.replaceAll('\r\n', '\n')),
    ),
  );
export async function read(dir, p, was, ref) {
  const file = await at(dir, p),
    s = await stat(file);
  if (!s.isFile()) throw err('That is a folder.');
  if (s.size > MOST) throw err('This file is too large to open here.');
  const b = await readFile(file),
    h = hash(b);
  if (was === h) return null;
  const text = b.toString('utf8');
  if (b.subarray(0, 8000).includes(0) || !Buffer.from(text).equals(b)) throw err('This file is not text.');
  return {
    path: path
      .relative(await realpath(dir), file)
      .split(path.sep)
      .join('/'),
    text: text.replaceAll('\r\n', '\n'),
    crlf: (text.match(/\r\n/g)?.length ?? 0) * 2 > (text.match(/\n/g)?.length ?? 0),
    hash: h,
    base: await before(dir, p, ref),
  };
}
// was: what the user started from. Empty for a new file.
export async function write(dir, { path: p, text, was = '', crlf = false }) {
  if (typeof text !== 'string' || text.length > MOST) throw err('This is too long to save here.');
  const file = await at(dir, p, true),
    now = await readFile(file).catch(e => {
      if (e.code === 'ENOENT') return null;
      if (e.code === 'EISDIR') throw err('There is a folder with that name.');
      throw e;
    });
  if (now === null && was) throw err('Someone removed this file meanwhile.', 409);
  if (now !== null && hash(now) !== was)
    throw err(was ? 'Someone changed this file meanwhile.' : 'There is a file with that name already.', 409);
  const b = Buffer.from(crlf ? text.replace(/\r?\n/g, '\r\n') : text);
  if (now === null) await mkdir(path.dirname(file), { recursive: true });
  await patient(() => writeFile(file, b, now === null ? { flag: 'wx' } : {}));
  return { hash: hash(b) };
}
