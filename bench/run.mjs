// Measures the scenes, several times, and one version against another by turns, so what else this computer is doing hits both alike.
// node bench/run.mjs [--engine webkit|chromium] [--root folder]... [--scenes idle,stream] [--times 5] [--slow 4] [--dots 2] [--out file.json] [--shots folder]
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { meter, page, serve, wait } from './rig.mjs';
import { SCENES, measure } from './scenes.mjs';

const { values: o } = parseArgs({
  options: {
    engine: { type: 'string', default: process.platform === 'darwin' ? 'webkit' : 'chromium' },
    root: { type: 'string', multiple: true, default: [path.join(import.meta.dirname, '..')] },
    scenes: { type: 'string', default: Object.keys(SCENES).join(',') },
    times: { type: 'string', default: '3' },
    slow: { type: 'string', default: '1' },
    dots: { type: 'string', default: '1' },
    ms: { type: 'string', default: '8000' },
    out: { type: 'string' },
    shots: { type: 'string' },
  },
});
const roots = o.root.map(r => path.resolve(r)),
  got = {};
// Starting the server, and what it uses with nobody looking.
async function server(root) {
  const m = await meter(),
    s = await serve(root);
  try {
    const up = await m.read({ server: s.pid });
    await wait(6000);
    const a = await m.read({ server: s.pid });
    await wait(+o.ms);
    const b = await m.read({ server: s.pid }),
      sec = (b.at - a.at) / 1000,
      d = k => (b.use.server[k] - a.use.server[k]) / sec;
    return {
      took: s.started,
      starting: { cpu: up.use.server.cpu, instructions: up.use.server.instructions },
      server: {
        cpu: d('cpu') / 10,
        instructions: d('instructions'),
        wakes: d('wakes'),
        memory: b.use.server.memory,
      },
    };
  } finally {
    m.close();
    await s.close();
  }
}
const save = async () => {
  if (o.out)
    await writeFile(
      o.out,
      JSON.stringify(
        { engine: o.engine, slow: +o.slow, dots: +o.dots, roots, cpu: os.cpus()[0].model, load: os.loadavg(), got },
        null,
        1,
      ),
    );
};
if (o.shots) await mkdir(o.shots, { recursive: true });
for (const name of o.scenes.split(',')) {
  got[name] = roots.map(() => []);
  for (let i = 0; i < +o.times; i++) {
    const turn = roots.map((_, k) => k);
    if (i % 2) turn.reverse(); // whoever went first goes second next time
    for (const k of turn) {
      const once = () =>
        name === 'server'
          ? server(roots[k])
          : measure(name, {
              serve: () => serve(roots[k]),
              page: () => page(o.engine, { dots: +o.dots }),
              slow: +o.slow,
              ms: +o.ms,
              shot: o.shots && !i ? path.resolve(o.shots, `${name}-${k}.png`) : null,
            });
      try {
        got[name][k].push(await once());
      } catch (e) {
        console.error(`${name}: ${e.message}. Once more.`);
        got[name][k].push(await once());
      }
      await save();
    }
  }
  report(name);
}

// The middle one, and how far the others lie from it.
function report(name) {
  const at = (x, p) => p.split('.').reduce((v, k) => v?.[k], x),
    rows = [
      ['page %', 'page.cpu'],
      ['page Minstr', 'page.instructions'],
      ['page wakes', 'page.wakes'],
      ['page MB', 'page.memory'],
      ['graphics %', 'graphics.cpu'],
      ['graphics Minstr', 'graphics.instructions'],
      ['graphics chip %', 'graphics.gpu'],
      ['graphics MB', 'graphics.memory'],
      ['shell Minstr', 'shell.instructions'],
      ['server %', 'server.cpu'],
      ['server Minstr', 'server.instructions'],
      ['server wakes', 'server.wakes'],
      ['server MB', 'server.memory'],
      ['start ms', name === 'server' ? 'took' : 'none'],
      ['start Minstr', 'starting.instructions'],
      ['took ms', name === 'opening' ? 'took' : 'none'],
      ['late frames', 'late'],
      ['95% of frames ms', 'p95'],
      ['drawn /s', 'drawn'],
      ['dropped /s', 'dropped'],
      ['tasks over 50 ms', 'long'],
      ['longest task ms', 'longest'],
      ['styles /s', 'styles'],
      ['layouts /s', 'layouts'],
      ['nodes', 'nodes'],
      ['sent KB/s', 'traffic.bytes'],
      ['events /s', 'traffic.events'],
      ['bytes per event', 'traffic.each'],
    ];
  console.log(
    `\n${name}: ${SCENES[name]?.says ?? 'The server alone'} (${o.engine}${+o.slow > 1 ? `, ${o.slow}x slower` : ''})`,
  );
  for (const [says, key] of rows) {
    // Chromium makes a page slower by keeping the processor busy, so its share says nothing then.
    if (+o.slow > 1 && /^page\.(cpu|instructions|wakes)$/.test(key)) continue;
    const cells = got[name].map(l => {
      const v = l
        .map(x => at(x, key))
        .filter(Number.isFinite)
        .map(x => (key === 'traffic.bytes' ? x / 1024 : x))
        .sort((a, b) => a - b);
      if (!v.length) return null;
      const f = x => (Math.abs(x) >= 100 ? x.toFixed(0) : x.toFixed(2));
      return `${f(v[v.length >> 1])} (${f(v[0])} to ${f(v.at(-1))})`;
    });
    if (cells.some(Boolean)) console.log(`  ${says.padEnd(18)}${cells.map(c => String(c ?? '').padEnd(34)).join('')}`);
  }
}
await wait(200);
process.exit(0);
