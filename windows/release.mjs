// Makes a release out of the installers that were built: node windows/release.mjs [folder with Huddl-Mac-arm64.zip]
// It writes windows/out/release: the installers under the names the site links to, and huddl.json, the signed list that installed copies read.
// It publishes nothing. Add --publish to put them on GitHub, which every installed copy then offers to its owner.
// The key is in the Keychain of whoever releases, as "huddl-release-key". `--new-key` makes one and prints the public half for update.json.
import { execFileSync } from 'node:child_process';
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto';
import { copyFile, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

const here = import.meta.dirname,
  KEY = 'huddl-release-key',
  REPO = 'starbvuks/huddl';
const { read } = createRequire(import.meta.url)('./update.cjs');
const half = k => createPublicKey(k).export({ type: 'spki', format: 'der' }).toString('base64');

/** The bullets under this version in the changelog, as one line each. */
export function notesOf(changelog, version) {
  const from = changelog.split(/^## /m).find(s => s.replace(/^\[/, '').startsWith(version));
  if (!from) return [];
  return [...from.matchAll(/^- (.+(?:\n {2,}\S.*)*)/gm)].map(m =>
    m[1]
      .replace(/\s*\n\s*/g, ' ')
      .replace(/\*\*|`/g, '')
      .trim(),
  );
}
export function list({ version, notes, url, file, key }) {
  const signed = JSON.stringify({
    app: 'huddl',
    version,
    notes,
    windows: { url, size: file.length, sha512: createHash('sha512').update(file).digest('hex') },
  });
  return JSON.stringify({ signed, sig: sign(null, Buffer.from(signed), key).toString('base64') }, null, 2);
}

function kept() {
  const s = execFileSync('/usr/bin/security', ['find-generic-password', '-s', KEY, '-w'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  return createPrivateKey({ key: Buffer.from(s.trim(), 'base64'), format: 'der', type: 'pkcs8' });
}
function newKey() {
  try {
    kept();
  } catch {
    const { privateKey } = generateKeyPairSync('ed25519'),
      der = privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64');
    // Through its input, so the key is never part of a command others can see.
    execFileSync('/usr/bin/security', ['-i'], {
      input: `add-generic-password -a huddl -s ${KEY} -D "signing key" -w "${der}"\n`,
      stdio: ['pipe', 'ignore', 'inherit'],
    });
    return console.log(half(kept()));
  }
  throw new Error('There is a key already. Installed copies only believe that one, so it is never replaced.');
}

async function main() {
  if (process.argv.includes('--new-key')) return newKey();
  const publish = process.argv.includes('--publish'),
    mac = process.argv.slice(2).find(a => !a.startsWith('--')),
    { version } = JSON.parse(await readFile(path.join(here, 'package.json'), 'utf8')),
    out = path.join(here, 'out/release'),
    exe = path.join(here, 'out/app', `Huddl-Setup-${version}.exe`),
    notes = notesOf(await readFile(path.join(here, '../CHANGELOG.md'), 'utf8'), version),
    ours = JSON.parse(await readFile(path.join(here, 'update.json'), 'utf8')),
    inside = JSON.parse(await readFile(path.join(here, 'out/update.json'), 'utf8')),
    key = kept();
  if (!notes.length)
    throw new Error(`The changelog says nothing about ${version}, and people read it before they update.`);
  if (half(key) !== ours.key) throw new Error('The key in the Keychain is not the one installed copies believe.');
  if (inside.key !== ours.key) throw new Error('This installer was built to try updating out. Build it again.');
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  await copyFile(exe, path.join(out, 'Huddl-Windows.exe'));
  const text = list({
    version,
    notes,
    url: `https://github.com/${REPO}/releases/download/v${version}/Huddl-Windows.exe`,
    file: await readFile(exe),
    key,
  });
  read(text, ours.key); // the way an installed copy will
  await writeFile(path.join(out, 'huddl.json'), text);
  if (mac) await copyFile(path.join(mac, 'Huddl-Mac-arm64.zip'), path.join(out, 'Huddl-Mac-arm64.zip'));
  console.log(`Version ${version} is in ${out}`);
  if (!publish) return;
  // The site always links to the newest release, so one without the Mac download would break that button.
  await stat(path.join(out, 'Huddl-Mac-arm64.zip')).catch(() => {
    throw new Error('Name the folder with Huddl-Mac-arm64.zip too: the site links to both.');
  });
  await writeFile(path.join(out, 'notes.md'), notes.map(n => `- ${n}`).join('\n'));
  const files = ['Huddl-Windows.exe', 'Huddl-Mac-arm64.zip', 'huddl.json'].map(f => path.join(out, f));
  execFileSync(
    'gh',
    [
      'release',
      'create',
      `v${version}`,
      ...files,
      '-R',
      REPO,
      '-t',
      `Huddl ${version}`,
      '-F',
      path.join(out, 'notes.md'),
    ],
    { stdio: 'inherit' },
  );
}
if (import.meta.filename === process.argv[1]) await main();
