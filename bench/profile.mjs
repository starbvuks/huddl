// Where the time of one scene goes, in Chromium: node bench/profile.mjs stream [root]. The functions of the page, and what the engine does by itself.
import path from 'node:path';
import { page, serve, wait } from './rig.mjs';
import { SCENES } from './scenes.mjs';

const [name = 'stream', root = path.join(import.meta.dirname, '..')] = process.argv.slice(2),
  c = SCENES[name],
  s = await serve(path.resolve(root)),
  p = await page('chromium');
try {
  await p.go(`${s.url}/frame`);
  await p.go(`${s.url}/#${c.open}`);
  await wait(1500);
  for (const [k, v] of Object.entries(c.store ?? {}))
    await p.run(`localStorage['${k}'] = '${v}'; dispatchEvent(new StorageEvent('storage', { key: '${k}' }));`);
  await c.ready?.(p, s);
  if (c.seen) await p.seen(c.seen);
  await wait(3000);
  const kinds = {};
  p.on('Tracing.dataCollected', d => {
    for (const e of d.value)
      if (e.ph === 'X' && e.cat.includes('devtools.timeline')) {
        kinds[e.name] ??= { n: 0, ms: 0 };
        kinds[e.name].n++;
        kinds[e.name].ms += (e.tdur ?? e.dur ?? 0) / 1000;
      }
  });
  await p.s('Profiler.enable');
  await p.s('Profiler.setSamplingInterval', { interval: 250 });
  await p.s('Profiler.start');
  if (c.busy) await c.busy(p, s);
  else await wait(6000);
  const { profile } = await p.s('Profiler.stop');
  const stop = await p.film(['devtools.timeline']);
  if (c.busy) await c.busy(p, s);
  else await wait(4000);
  const frames = await stop(),
    self = new Map(),
    all = new Map(),
    by = new Map(profile.nodes.map(n => [n.id, n])),
    up = new Map();
  for (const n of profile.nodes) for (const k of n.children ?? []) up.set(k, n.id);
  const called = n =>
    `${n.callFrame.functionName || '(nameless)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber + 1}`;
  for (const [i, id] of profile.samples.entries()) {
    const ms = profile.timeDeltas[i] / 1000,
      had = new Set();
    self.set(called(by.get(id)), (self.get(called(by.get(id))) ?? 0) + ms);
    for (let x = id; x; x = up.get(x)) {
      const k = called(by.get(x));
      if (!had.has(k)) all.set(k, (all.get(k) ?? 0) + ms);
      had.add(k);
    }
  }
  const show = (m, n) =>
    [...m]
      .filter(([k]) => !/^\((idle|program|root)/.test(k))
      .sort((a, b) => b[1] - a[1])
      .slice(0, n)
      .map(([k, v]) => `  ${v.toFixed(0).padStart(5)} ms  ${k}`)
      .join('\n');
  console.log(`Alone\n${show(self, 16)}\nWith what it calls\n${show(all, 26)}\nThe engine`);
  for (const [k, v] of Object.entries(kinds)
    .sort((a, b) => b[1].ms - a[1].ms)
    .slice(0, 14))
    console.log(`  ${v.ms.toFixed(0).padStart(5)} ms  ${k} (${v.n})`);
  console.log(`Frames drawn: ${frames.drawn}`);
} finally {
  await p.close();
  await s.close();
}
process.exit(0);
