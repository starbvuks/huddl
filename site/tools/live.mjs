// Makes site/app/: the app as it is in public/, answering from site/live/ instead of a server, so the site can show it running.
//   node site/tools/live.mjs        needs `npm run build` once, for public/vendor/
// Every address in it is relative, so the site works from any folder of any web host.
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { picture } from '../../src/art.mjs';
import { THEMES } from '../../public/themes.js';

const ROOT = path.join(import.meta.dirname, '../..'), APP = path.join(ROOT, 'public'), LIVE = path.join(ROOT, 'site/live'), OUT = path.join(ROOT, 'site/app');
const near = s => s.replace(/(["'`(])\/(?=(?:art|vendor)\/|[a-z-]+\.(?:js|css)\b)/g, '$1./');
const must = (s, a, b, where) => { if (!s.includes(a)) throw new Error(`${where} has changed: "${a.slice(0, 60)}" is not there`); return s.replace(a, b); };

await rm(OUT, { recursive: true, force: true }); await mkdir(path.join(OUT, 'vendor'), { recursive: true }); await mkdir(path.join(OUT, 'art')); await mkdir(path.join(OUT, 'sheets'));
for (const f of await readdir(APP)) if (/\.(js|css)$/.test(f)) {
  let s = near(await readFile(path.join(APP, f), 'utf8'));
  // pictures of the canvas come from files here, and an empty list of them is no reason to look for more
  if (f === 'preview.js') s = must(s, "on.what.path && !nowAt() ? on.what.path : nowAt() || '/'", "'/tromso'", f); // what the made-up project would show there
  if (f === 'canvas.js') s = must(s, "`/api/threads/${top()}/canvas/${s.id}/${rev}${small ? '/s' : ''}`", '`./sheets/${s.id}-${rev}.png`', f);
  await writeFile(path.join(OUT, f), s);
}
for (const f of ['editor.js', 'visual.js', 'visual.css', 'term.js', 'term.css', 'inter.woff2']) await cp(path.join(APP, 'vendor', f), path.join(OUT, 'vendor', f));
await cp(path.join(LIVE, 'sheets'), path.join(OUT, 'sheets'), { recursive: true });
for (const [a, b] of [['lowsun.html', 'tromso.html'], ['tromso.png', 'tromso.png'], ['../fonts/geist.woff2', 'geist.woff2'], ['live.css', 'story-feed.css']]) await cp(path.join(LIVE, a), path.join(OUT, b));
for (const t of THEMES) for (const far of ['', '-far']) { const n = `${t.id}-${t.dark ? 'dark' : 'light'}${far}`, b = await picture(n); if (b) await writeFile(path.join(OUT, 'art', `${n}.png`), b); }
await writeFile(path.join(OUT, 'art/grain.png'), await picture('grain'));

const parts = await Promise.all(['clock.js', 'times.js', 'story.js', 'code.js', 'screens.js', 'acts.js'].map(f => readFile(path.join(LIVE, f), 'utf8')));
await writeFile(path.join(OUT, 'story-feed.js'), `window.LOOK = { world: 'early' }; window.BASE = ${await readFile(path.join(LIVE, 'world.json'), 'utf8')};\n${parts.join('\n')}`);
const html = near(await readFile(path.join(APP, 'index.html'), 'utf8'));
await writeFile(path.join(OUT, 'index.html'), must(html, '<meta charset="utf-8">', '<meta charset="utf-8"><meta name="robots" content="noindex"><script src="./story-feed.js"></script><link rel="stylesheet" href="./story-feed.css">', 'index.html'));
console.log('site/app/ is ready');
