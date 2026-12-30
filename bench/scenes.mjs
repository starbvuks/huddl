// What is measured: each scene is a state of the app a person would recognise. `ready` brings it about, `busy` is what happens while the meter runs.
import { LONG, QUIET, TEAM, WALL } from './seed.mjs';
import { wait } from './rig.mjs';

const say = s => s.post(`/api/threads/${TEAM}/say`, { text: '@everyone Say how you would make the page for the shop' }),
  tab = name => p => p.run(`window.room.command('${name}')`),
  // The user scrolls: a wheel turn every 16 ms, up through the talk. What the page shows late is counted by itself.
  watched = work => `
    const gaps = []; let last = performance.now(), on = true;
    const look = t => { gaps.push(t - last); last = t; if (on) requestAnimationFrame(look); };
    requestAnimationFrame(t => { last = t; requestAnimationFrame(look); });
    ${work}
    on = false;
    const s = gaps.slice(2).sort((a, b) => a - b), at = f => s[Math.min(s.length - 1, Math.floor(s.length * f))] ?? 0;
    return { frames: s.length, late: s.filter(g => g > 25).length, p95: at(.95), worst: s.at(-1) ?? 0 };`,
  scroll = watched(`
    const feed = document.getElementById('feed');
    for (let i = 0; i < 360; i++) { feed.scrollTop -= 90; await new Promise(r => setTimeout(r, 16)); }`),
  pan = watched(`
    const el = document.querySelector('.cv'), r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    for (let i = 0; i < 300; i++) {
      const zoom = i % 100 > 60;
      el.dispatchEvent(new WheelEvent('wheel', { deltaX: zoom ? 0 : 14 * Math.sin(i / 20), deltaY: zoom ? (i % 200 > 100 ? 9 : -9) : 14 * Math.cos(i / 20), ctrlKey: zoom, clientX: x, clientY: y, bubbles: true, cancelable: true }));
      await new Promise(r => setTimeout(r, 16));
    }`);
const map = kind => ({
  open: TEAM,
  store: { 'look:map': kind },
  async ready(p, s) {
    await tab('map')(p);
    await say(s);
  },
});
export const SCENES = {
  // Nothing happens.
  idle: { says: 'Idle, window in front', open: QUIET },
  hidden: { says: 'Idle, window closed', open: QUIET, seen: 'hidden' },
  covered: { says: 'Idle, behind another window', open: QUIET, seen: 'covered' },
  many: { says: 'Idle, 50 threads and the board', open: TEAM, ready: tab('board') },
  // Five of them write and take steps.
  stream: { says: 'Five at work', open: TEAM, ready: (_, s) => say(s) },
  away: { says: 'Five at work, window closed', open: TEAM, ready: (_, s) => say(s), seen: 'hidden' },
  other: { says: 'Five at work in another thread', open: QUIET, ready: (_, s) => say(s) },
  board: {
    says: 'Five at work, board open',
    open: TEAM,
    async ready(p, s) {
      await tab('board')(p);
      await say(s);
    },
  },
  floor: { says: 'Five at work, map as Floor', ...map('floor') },
  weave: { says: 'Five at work, map as Weave', ...map('weave') },
  engine: { says: 'Five at work, map as Engine', ...map('engine') },
  // The user does something.
  opening: {
    says: 'Opening 1,000 messages',
    open: QUIET,
    ms: 0,
    busy: p =>
      p.run(`
        const t = performance.now(), list = document.getElementById('list');
        window.room.open('${LONG}');
        while (!list.querySelector('.msg[data-n="1000"]')) await new Promise(r => setTimeout(r, 4));
        await new Promise(r => requestAnimationFrame(() => setTimeout(r)));
        return { took: performance.now() - t };`),
  },
  scroll: { says: 'Scrolling 1,000 messages', open: LONG, ms: 0, busy: p => p.run(scroll) },
  canvas: { says: 'Canvas with 60 pictures, at rest', open: WALL, ready: tab('canvas') },
  pan: { says: 'Moving about on that canvas', open: WALL, ready: tab('canvas'), ms: 0, busy: p => p.run(pan) },
};

// One scene, once. Everything is per second of the time the meter ran, except what is a size.
export async function measure(name, { serve, page, slow = 1, ms = 8000, shot = null, w = 1360, h = 860 }) {
  const c = SCENES[name],
    s = await serve(),
    p = await page();
  try {
    await p.size(w, h);
    await p.go(`${s.url}/app.css`); // an empty page of the same address, to leave the settings in
    await p
      .run(
        `for (const [k, v] of Object.entries(${JSON.stringify({ theme: 'dark', ...c.store })})) localStorage[k] = v;`,
      )
      .catch(() => {});
    await p.go(`${s.url}/#${c.open}`);
    // A page that does not work does no work, and would look light.
    let there = false;
    for (let i = 0; i < 400 && !there; i++) {
      await wait(25);
      there = await p.run("return !!document.querySelector('#list .msg')");
    }
    if (!there) throw new Error('The page did not come up');
    await p.run(
      `for (const [k, v] of Object.entries(${JSON.stringify(c.store ?? {})})) if (localStorage[k] !== v) { localStorage[k] = v; dispatchEvent(new StorageEvent('storage', { key: k })); }`,
    );
    await wait(1500);
    await c.ready?.(p, s);
    if (c.seen) await p.seen(c.seen);
    await wait(4000);
    if (shot) await p.shot(shot);
    if (slow > 1) await p.slow(slow);
    const sent0 = (await s.told()).sent,
      stop = await p.film?.(),
      n0 = await p.counts(),
      a = await p.use({ server: s.pid });
    const did = c.busy ? await c.busy(p, s) : null;
    if (c.ms !== 0) await wait(ms);
    const b = await p.use({ server: s.pid }),
      n1 = await p.counts(),
      film = await stop?.(),
      sent = (await s.told()).sent,
      sec = (b.at - a.at) / 1000,
      out = { sec, ...did };
    for (const who of ['page', 'graphics', 'server', 'shell']) {
      if (!a.use[who] || !b.use[who]) continue;
      const d = k => (b.use[who][k] - a.use[who][k]) / (c.ms === 0 ? 1 : sec);
      out[who] = {
        cpu: d('cpu') / (c.ms === 0 ? 1 : 10), // of one core in percent, or milliseconds for something that is done once
        instructions: d('instructions'),
        wakes: d('wakes'),
        gpu: d('gpu') / (c.ms === 0 ? 1 : 10),
        energy: d('energy'),
        memory: b.use[who].memory,
      };
    }
    if (film)
      Object.assign(out, {
        drawn: film.drawn / sec,
        dropped: film.dropped / sec,
        long: film.long,
        longest: film.longest,
        layouts: (n1.layouts - n0.layouts) / sec,
        styles: (n1.styles - n0.styles) / sec,
        nodes: n1.nodes,
      });
    const by = Object.fromEntries(
        Object.entries(sent)
          .map(([k, v]) => [k, { n: v.n - (sent0[k]?.n ?? 0), bytes: v.bytes - (sent0[k]?.bytes ?? 0) }])
          .filter(([, v]) => v.n),
      ),
      sum = k => Object.values(by).reduce((n, v) => n + v[k], 0);
    out.traffic = {
      bytes: sum('bytes') / sec,
      events: sum('n') / sec,
      each: sum('n') ? sum('bytes') / sum('n') : 0,
      by,
    };
    return out;
  } finally {
    await p.close();
    await s.close();
  }
}
