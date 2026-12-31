// Builds the installer, on a Mac or a PC: node build.mjs. Everything it makes goes to windows/out, which Git ignores.
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { build, Platform, Arch } from 'electron-builder';
import * as ResEdit from 'resedit';
const here = import.meta.dirname,
  root = path.join(here, '..'),
  out = path.join(here, 'out'),
  pack = path.join(out, 'room'),
  // Another number can be given to try updating out: windows/check.mjs.
  version = process.env.HUDDL_VERSION || JSON.parse(await readFile(path.join(here, 'package.json'), 'utf8')).version;
await rm(pack, { recursive: true, force: true });
await mkdir(pack, { recursive: true });

// Only what is in Git goes in, so nothing private or left over can travel along. The two built files are named by hand.
const files = execFileSync(
  'git',
  ['ls-files', 'server.mjs', 'package.json', 'THIRD_PARTY_NOTICES.md', 'src', 'public'],
  { cwd: root },
)
  .toString()
  .split('\n')
  .filter(Boolean);
for (const f of files) await cp(path.join(root, f), path.join(pack, f), { recursive: true });
const vendor = path.join(pack, 'public/vendor');
await mkdir(vendor, { recursive: true });
for (const f of [
  'visual.js',
  'visual.css',
  'visual.js.LEGAL.txt',
  'prompt.txt',
  'term.js',
  'term.css',
  'term.js.LEGAL.txt',
  'editor.js',
  'editor.js.LEGAL.txt',
  'mcp.mjs',
  'mcp.mjs.LEGAL.txt',
  'LICENSES.txt',
])
  await cp(path.join(root, 'public/vendor', f), path.join(vendor, f)).catch(e => {
    if (!f.endsWith('LEGAL.txt')) throw e;
  });
await cp(path.join(root, 'public/vendor/node-pty'), path.join(vendor, 'node-pty'), {
  recursive: true,
  filter: p => !p.includes('darwin'),
}); // the terminal
await cp(
  path.join(here, 'node_modules/@fontsource-variable/inter/files/inter-latin-opsz-normal.woff2'),
  path.join(vendor, 'inter.woff2'),
);
await cp(path.join(here, 'node_modules/@fontsource-variable/inter/LICENSE'), path.join(vendor, 'inter.LICENSE.txt'));

// Nothing goes out half: a file that is not in Git yet, or that something asks for and is not there, stops the build.
const loose = execFileSync(
  'git',
  ['ls-files', '--others', '--exclude-standard', 'server.mjs', 'package.json', 'src', 'public'],
  { cwd: root },
)
  .toString()
  .trim();
if (loose) throw new Error(`Not in Git yet, so it would be missing from the installer:\n${loose}`);
const gone = [];
for (const f of files.filter(f => /\.m?js$/.test(f))) {
  const text = await readFile(path.join(pack, f), 'utf8');
  for (const [, to] of text.matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+|\/[\w./-]+\.js)['"]/g))
    await stat(to[0] === '/' ? path.join(pack, 'public', to) : path.resolve(pack, path.dirname(f), to)).catch(() =>
      gone.push(`${f} needs ${to}`),
    );
}
const front = await readFile(path.join(pack, 'public/index.html'), 'utf8');
for (const [, to] of front.matchAll(/(?:src|href)="\/([\w./-]+\.(?:js|css|woff2))"/g))
  await stat(path.join(pack, 'public', to)).catch(() => gone.push(`the page needs ${to}`));
if (gone.length) throw new Error(`Missing from the installer:\n${gone.join('\n')}`);

// Where it looks for new versions, and the key they are signed with. Another place and key can be given to try updating out.
const { HUDDL_FEED, HUDDL_KEY } = process.env;
if (!HUDDL_FEED !== !HUDDL_KEY) throw new Error('A feed to try out needs its own key.');
await writeFile(
  path.join(out, 'update.json'),
  HUDDL_FEED
    ? JSON.stringify({ feeds: [HUDDL_FEED], key: HUDDL_KEY })
    : await readFile(path.join(here, 'update.json'), 'utf8'),
);

const icon = path.join(here, 'icon.ico');
const paint = async ({ appOutDir }) => {
  // the icon and name on Huddl.exe, without needing Windows
  const file = path.join(appOutDir, 'Huddl.exe'),
    exe = ResEdit.NtExecutable.from(await readFile(file), { ignoreCert: true }),
    res = ResEdit.NtExecutableResource.from(exe),
    ico = ResEdit.Data.IconFile.from(await readFile(icon));
  const group = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries)[0];
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    group.id,
    group.lang,
    ico.icons.map(i => i.data),
  );
  const v = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0],
    lang = v.getAllLanguagesForStringValues()[0],
    n = version.split('.').map(Number);
  v.setFileVersion(n[0], n[1], n[2], 0);
  v.setProductVersion(n[0], n[1], n[2], 0);
  v.setStringValues(lang, {
    ProductName: 'Huddl',
    FileDescription: 'Huddl',
    InternalName: 'Huddl',
    OriginalFilename: 'Huddl.exe',
    CompanyName: 'Huddl',
    LegalCopyright: 'Huddl',
  });
  v.outputToResourceEntries(res.entries);
  res.outputResource(exe);
  await writeFile(file, Buffer.from(exe.generate()));
};
await build({
  projectDir: here,
  publish: 'never',
  targets: Platform.WINDOWS.createTarget(process.argv.includes('--dir') ? 'dir' : 'nsis', Arch.x64),
  config: {
    appId: 'com.huddl.app',
    productName: 'Huddl',
    extraMetadata: { version },
    asar: false,
    npmRebuild: false,
    electronLanguages: ['en-US'],
    directories: { output: path.join(out, 'app') },
    files: [
      'main.cjs',
      'update.cjs',
      'see.cjs',
      { from: 'out', filter: ['update.json'] },
      'shared.cjs',
      'habits.cjs',
      'preload.cjs',
      'icon.png',
      'package.json',
      '!node_modules',
    ],
    extraResources: [{ from: pack, to: 'room' }],
    afterPack: paint,
    win: { signAndEditExecutable: false, icon },
    nsis: {
      oneClick: true,
      perMachine: false,
      runAfterFinish: true,
      createDesktopShortcut: true,
      installerIcon: icon,
      uninstallerIcon: icon,
      // biome-ignore lint/suspicious/noTemplateCurlyInString: electron-builder fills it in
      artifactName: 'Huddl-Setup-${version}.${ext}',
      deleteAppDataOnUninstall: false,
    },
  },
});
for (const f of await readdir(path.join(out, 'app')))
  if (f.endsWith('.exe'))
    console.log(path.join(out, 'app', f), `${Math.round((await stat(path.join(out, 'app', f))).size / 1e6)} MB`);
