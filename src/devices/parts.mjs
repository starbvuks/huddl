// The one thing Huddl does not bring along for a simulator: serve-sim (Apache-2.0), which reads its picture and puts touches and keys into it. It is 2.6 MB, for a Mac with Xcode only, so it is fetched the first time somebody opens a simulator: this version, checked against this sum, into Huddl's own folder.
import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { run } from '../platform.mjs';

export const PARTS = [
  {
    name: 'serve-sim',
    version: '0.1.51',
    sum: 'txQInDwO/vqqeU00BTcPPH7XsKbVobjqEJPQaoMoezedpPFjM6SCHc1XPbx2wUcKVeP+hQHGgfbSMCUN8h74NQ==',
    into: '.',
  },
  {
    name: 'ws',
    version: '8.21.0',
    sum: 'Vsp28b7DRcimFQvrqu2Wek3z1iYxDCWqHYB8Qsnk/S4RfaCQzPGPyBNuVjJV3cd6UiKtUtp6sNM77gWvzcCH+g==',
    into: 'node_modules/ws',
  },
];
const from = p => `https://registry.npmjs.org/${p.name}/-/${p.name}-${p.version}.tgz`,
  own = `serve-sim-${PARTS[0].version}`;
const load = async url => {
  const r = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!r.ok) throw new Error(`it answered ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
};

let going = null;
/** Where it lies, fetched if it is not there yet. Two who ask at once wait for the same one. */
export function fetched(root, { get = load, tar = run } = {}) {
  const at = path.join(root, own),
    main = path.join(at, 'dist/serve-sim.js');
  if (existsSync(main)) return Promise.resolve(main);
  going ??= (async () => {
    const tmp = path.join(root, `new-${randomUUID().slice(0, 8)}`);
    try {
      for (const p of PARTS) {
        const bytes = await get(from(p));
        if (createHash('sha512').update(bytes).digest('base64') !== p.sum)
          throw new Error(`${p.name} is not the file it should be`);
        const to = path.join(tmp, p.into),
          file = `${tmp}-${p.name}.tgz`;
        await mkdir(to, { recursive: true });
        await writeFile(file, bytes);
        await tar('/usr/bin/tar', ['-xzf', file, '-C', to, '--strip-components', '1']).finally(() =>
          rm(file, { force: true }),
        );
      }
      await rename(tmp, at);
      for (const old of await readdir(root))
        if (/^serve-sim-/.test(old) && old !== own) await rm(path.join(root, old), { recursive: true, force: true });
      return main;
    } catch (e) {
      await rm(tmp, { recursive: true, force: true });
      if (existsSync(main)) return main; // somebody else was faster
      throw new Error(`The part that shows a simulator could not be fetched: ${e.message}.`);
    }
  })().finally(() => {
    going = null;
  });
  return going;
}
