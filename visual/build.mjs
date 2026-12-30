import { build } from 'esbuild';
import { chmod, cp, mkdir, readdir, readFile, writeFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { foldersIn, licences } from './licences.mjs';
const at = p => fileURLToPath(new URL(p, import.meta.url)),
  out = at('../public/vendor/'),
  root = at('..'),
  packages = new Set(['node_modules/node-pty']); // copied below, not bundled
async function bundle(options) {
  const { metafile } = await build({
    absWorkingDir: root,
    bundle: true,
    metafile: true,
    logLevel: 'error',
    ...options,
  });
  for (const folder of foldersIn(metafile)) packages.add(folder);
}
await bundle({
  entryPoints: [at('visual.jsx')],
  minify: true,
  format: 'esm',
  jsx: 'automatic',
  outdir: out,
  define: { 'process.env.NODE_ENV': '"production"' },
  loader: { '.woff2': 'dataurl', '.woff': 'dataurl' },
  legalComments: 'linked',
});
const tmp = `${out}prompt.cjs`;
await bundle({
  entryPoints: [at('prompt.mjs')],
  platform: 'node',
  format: 'cjs',
  outfile: tmp,
  loader: { '.css': 'empty' },
});
await writeFile(`${out}prompt.txt`, createRequire(import.meta.url)(tmp).default);
await rm(tmp);
console.log('Visuals ready');
// The terminal: what draws it in the page, and the small program that runs the shell, for a Mac and for Windows.
await bundle({
  entryPoints: [at('term.js')],
  minify: true,
  format: 'esm',
  outdir: out,
  legalComments: 'linked',
});
// The official client for the apps the user connects. It runs in Huddl itself, not in the page.
await bundle({
  entryPoints: [at('mcp.mjs')],
  minify: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  outfile: `${out}mcp.mjs`,
  legalComments: 'linked',
  banner: { js: "import { createRequire as _req } from 'node:module'; const require = _req(import.meta.url);" },
});
// The code view: CodeMirror (MIT) with the languages people use most.
await bundle({
  entryPoints: [at('editor.js')],
  minify: true,
  format: 'esm',
  outdir: out,
  legalComments: 'none',
});
const inside = Object.keys(
  JSON.parse(await readFile(at('../node_modules/.package-lock.json'), 'utf8')).packages,
).filter(p =>
  /^node_modules\/(@codemirror\/|@lezer\/|@marijn\/|@replit\/|codemirror$|crelt$|style-mod$|w3c-keyname$)/.test(p),
);
await writeFile(
  `${out}editor.js.LEGAL.txt`,
  (
    await Promise.all(
      inside.map(async p => `${p.slice(13)}\n${await readFile(at(`../${p}/LICENSE`), 'utf8').catch(() => 'MIT')}`),
    )
  ).join('\n\n'),
);
console.log('Code view ready');
const from = at('../node_modules/node-pty/'),
  to = at('../public/vendor/node-pty/');
await rm(to, { recursive: true, force: true });
await mkdir(to, { recursive: true });
for (const f of ['package.json', 'LICENSE', 'lib'])
  await cp(from + f, to + f, { recursive: true, filter: p => !/\.test\.js|\.map$/.test(p) });
for (const d of ['darwin-arm64', 'darwin-x64', 'win32-x64'])
  await cp(`${from}prebuilds/${d}`, `${to}prebuilds/${d}`, { recursive: true, filter: p => !p.endsWith('.pdb') });
for (const d of ['darwin-arm64', 'darwin-x64'])
  if ((await readdir(`${to}prebuilds/${d}`)).includes('spawn-helper'))
    await chmod(`${to}prebuilds/${d}/spawn-helper`, 0o755);
console.log('Terminal ready');
await writeFile(`${out}LICENSES.txt`, await licences([...packages].map(folder => path.join(root, folder))));
console.log('Licences ready');
