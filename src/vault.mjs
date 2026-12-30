// Keys for the apps the user connects. They lie encrypted next to the chats, and the one key that opens them is kept by the computer itself:
// in the Keychain on a Mac, and on Windows sealed for this user by Windows. Nothing in here is ever shown, logged or sent to a page.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { WIN } from './platform.mjs';

const NAME = 'com.idea-room.links';
// What is secret goes in through the program's input, never as an argument: arguments are visible to every other program.
const run = (cmd, args, input = '', env = process.env) =>
  new Promise((resolve, reject) => {
    const c = spawn(cmd, args, { env, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    let out = '';
    c.stdout.on('data', d => {
      out += d;
    });
    c.on('error', reject);
    c.on('close', code =>
      code
        ? reject(Object.assign(new Error('The computer did not open its key store.'), { code }))
        : resolve(out.trim()),
    );
    c.stdin.on('error', () => {});
    c.stdin.end(input);
  });
const mac = service => ({
  async get() {
    try {
      return await run('/usr/bin/security', ['find-generic-password', '-s', service, '-a', 'huddl', '-w']);
    } catch (e) {
      if (e.code === 44) return '';
      throw e;
    }
  }, // 44: there is none yet
  put: key =>
    run(
      '/usr/bin/security',
      ['-i'],
      `add-generic-password -U -s ${service} -a huddl -l "Huddl connections" -w ${key}\n`,
    ),
});
// Started from PowerShell 7, Windows' own PowerShell would look for its modules in the wrong place and find none.
const plainEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^psmodulepath$/i.test(k)));
const ps = (script, input) =>
  run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], input, plainEnv());
const windows = file => ({
  async get() {
    const sealed = await readFile(file, 'utf8').catch(() => '');
    return sealed
      ? ps(
          '$s = [Console]::In.ReadToEnd().Trim() | ConvertTo-SecureString; [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))',
          sealed,
        )
      : '';
  },
  put: async key =>
    writeFile(
      file,
      await ps(
        '[Console]::In.ReadToEnd().Trim() | ConvertTo-SecureString -AsPlainText -Force | ConvertFrom-SecureString',
        key,
      ),
      { mode: 0o600 },
    ),
});

export class Vault {
  constructor({ data, service = NAME, store }) {
    this.file = path.join(data, 'links.sealed');
    this.store = store ?? (WIN ? windows(path.join(data, 'links.key')) : mac(service));
    this.last = Promise.resolve();
  }
  open() {
    return (this.all ??= (async () => {
      const raw = await readFile(this.file).catch(e => {
          if (e.code === 'ENOENT') return null;
          throw e;
        }),
        kept = await this.store.get();
      if (!raw) {
        this.key = kept ? Buffer.from(kept, 'hex') : null;
        return {};
      }
      this.key = Buffer.from(kept, 'hex');
      this.lost = this.key.length !== 32;
      if (this.lost)
        throw new Error('The key for your connections is gone from this computer. Remove them and add them again.');
      const d = createDecipheriv('aes-256-gcm', this.key, raw.subarray(0, 12));
      d.setAuthTag(raw.subarray(12, 28));
      return JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8'));
    })().catch(e => {
      this.all = null;
      throw e;
    }));
  }
  async get(id) {
    return structuredClone((await this.open())[id] ?? {});
  }
  // One write at a time, so two sign-ins finishing together both stay.
  set(id, patch) {
    const next = this.last
      .catch(() => {})
      .then(async () => {
        const all = await this.open();
        if (patch) all[id] = { ...all[id], ...patch };
        else delete all[id];
        if (this.key?.length !== 32) {
          const key = randomBytes(32);
          await this.store.put(key.toString('hex'));
          this.key = key;
        }
        const iv = randomBytes(12),
          c = createCipheriv('aes-256-gcm', this.key, iv),
          body = Buffer.concat([c.update(JSON.stringify(all), 'utf8'), c.final()]);
        await mkdir(path.dirname(this.file), { recursive: true });
        await writeFile(`${this.file}.new`, Buffer.concat([iv, c.getAuthTag(), body]), { mode: 0o600 });
        await rename(`${this.file}.new`, this.file);
      });
    this.last = next;
    return next;
  }
  // Without the computer's key nothing in the file can ever be read again, so removing a connection may then start it afresh.
  drop(id) {
    return this.set(id, null).catch(async e => {
      if (!this.lost) throw e;
      await rm(this.file, { force: true });
      this.lost = false;
    });
  }
}
