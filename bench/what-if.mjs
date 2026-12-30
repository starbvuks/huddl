// What one rule of the style sheet costs: the same running page with and without it, by turns. node bench/what-if.mjs webkit stream [root] 'name=css' ...
import path from 'node:path';
import { page, serve, wait } from './rig.mjs';
import { SCENES } from './scenes.mjs';

const [engine, name, ...rest] = process.argv.slice(2),
  root = rest[0]?.includes('=') ? path.join(import.meta.dirname, '..') : rest.shift(),
  tries = [['as it is', ''], ...rest.map(x => [x.slice(0, x.indexOf('=')), x.slice(x.indexOf('=') + 1)])],
  c = SCENES[name],
  s = await serve(path.resolve(root)),
  p = await page(engine),
  got = tries.map(() => []);
try {
  await p.size(1360, 860);
  await p.go(`${s.url}/app.css`);
  await p.go(`${s.url}/#${c.open}`);
  await wait(1500);
  for (const [k, v] of Object.entries(c.store ?? {}))
    await p.run(`localStorage['${k}'] = '${v}'; dispatchEvent(new StorageEvent('storage', { key: '${k}' }));`);
  await c.ready?.(p, s);
  await p.run(
    'window._try = new CSSStyleSheet(); document.adoptedStyleSheets = [...document.adoptedStyleSheets, window._try];',
  );
  await wait(2500);
  for (let i = 0; i < 3; i++)
    for (const [k, [, css]] of tries.entries()) {
      await p.run(`window._try.replaceSync(${JSON.stringify(css)});`);
      await wait(400);
      const a = await p.use({});
      await wait(2200);
      const b = await p.use({}),
        sec = (b.at - a.at) / 1000,
        d = (who, x) => (b.use[who][x] - a.use[who][x]) / sec;
      got[k].push([
        d('page', 'cpu') / 10,
        d('page', 'instructions'),
        d('graphics', 'cpu') / 10,
        d('graphics', 'instructions'),
        d('graphics', 'gpu') / 10,
        d('shell', 'instructions'),
      ]);
    }
  console.log(
    `${''.padEnd(22)}${['page %', 'Minstr', 'graphics %', 'Minstr', 'chip %', 'shell Minstr'].map(x => x.padStart(13)).join('')}`,
  );
  for (const [k, [says]] of tries.entries()) {
    const mid = i => got[k].map(x => x[i]).sort((a, b) => a - b)[1];
    console.log(
      `${says.padEnd(22)}${[0, 1, 2, 3, 4, 5]
        .map(i =>
          mid(i)
            .toFixed(i % 2 && i < 4 ? 0 : 2)
            .padStart(13),
        )
        .join('')}`,
    );
  }
} finally {
  await p.close();
  await s.close();
}
process.exit(0);
