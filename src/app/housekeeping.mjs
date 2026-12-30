// What Huddl does by itself while it runs: looks after what nobody uses, carries on with what was under way, and stops cleanly.
import { Going } from '../going.mjs';
import { below } from '../platform.mjs';
import { set, spell, unused } from '../tidy.mjs';
import { importFirstRoom } from './threads.mjs';

const HOUR = 3600_000,
  DAY = 24 * HOUR;

/** @typedef {import('./create.mjs').App} App */

/**
 * @param {App} app
 * @param {string} goingFile where it is written down which builds are under way
 */
export function startHousekeeping(app, goingFile) {
  const { budgets, ice, later, live, outbox, pins, threads } = app,
    born = Date.now();
  if (app.firstRoom) {
    const sync = () => importFirstRoom(app, app.firstRoom).catch(e => console.error('Import failed:', e.message));
    sync();
    setInterval(sync, 15_000).unref();
  }
  setInterval(() => {
    outbox.ping();
    live.ping();
  }, 20_000).unref();
  for (const t of threads.values()) if (t.meta.room && t.guest()) t.syncSeats();
  app.guests.load().catch(e => console.error('Could not open the door for guests:', e.message));

  setTimeout(() => tidyUp(app), 60_000).unref();
  setInterval(() => {
    tidyUp(app);
    closeIdleRooms(app, born);
  }, HOUR).unref();

  const going = new Going({ file: goingFile, threads, tell: m => process.send?.(m) });
  setTimeout(() => {
    const on = going.back();
    if (on.length) console.log(`Carrying on with ${on.length} unfinished ${on.length > 1 ? 'builds' : 'build'}`);
    for (const x of [going, later, pins, ice, budgets]) x.start();
  }, 2500).unref();
  quitCleanly(app, going);
}

/**
 * Threads nobody used for as long as the user said go to the archive, the same way as by hand.
 * @param {App} app
 */
export function tidyUp({ rooms, settings, threads, work }) {
  const all = [...threads.values()].map(t => ({
    t,
    meta: t.meta,
    summary: t.summary(),
    planned: t.planned().length,
    working: rooms.family(t).some(r => r.active() || work.live(r).length),
  }));
  for (const { t } of unused(all, set(settings.now, 'tidy'))) {
    t.edit({ archived: true });
    for (const r of rooms.family(t)) if (r !== t) rooms.close(r);
  }
}

// A room nobody has used for as long as the user said is put away, with a word about it. Nothing in it is lost, and it
// opens again from the list. Counted from when Huddl started, so nothing vanishes at once after a quiet week.
function closeIdleRooms({ rooms, settings, threads, work }, born) {
  const days = set(settings.now, 'roomDays');
  if (!days) return;
  const used = r => Math.max(born, +new Date(r.messages.at(-1)?.at ?? r.meta.created)),
    idle = r =>
      r.meta.room &&
      !r.meta.room.pair &&
      !r.meta.archived &&
      !r.active() &&
      Date.now() - used(r) > days * DAY &&
      !work.live(r).some(j => j.room === r.id);
  for (const r of [...threads.values()].filter(idle)) {
    const top = rooms.top(r),
      nobody = `for ${spell(days)}`;
    rooms.log(top, top.meta.seats[0].id, `Nobody used the room ${r.meta.title} ${nobody}, so it was put away`, {
      room: r.id,
      was: 'Huddl',
    });
    rooms.close(r, { name: 'Huddl', why: `nobody used it ${nobody}` });
  }
}

function quitCleanly(app, going) {
  let quitting = false;
  const quit = async () => {
    if (quitting) return;
    quitting = true;
    going.close();
    app.minds.close();
    const left = below(process.pid); // before the providers go, while it still shows who started what
    for (const t of app.threads.values()) t.halt();
    for (const x of [app.providers, app.recall, app.desk]) x.kill();
    app.links.end();
    app.shells.kill();
    app.devices.close();
    app.quiet.stop();
    app.guests.close();
    for (const pid of left)
      try {
        process.kill(pid);
      } catch {} // already gone
    await app.store.flush();
    process.exit(0);
  };
  process.on('SIGINT', quit);
  process.on('SIGTERM', quit);
  // The Windows app starts this server and ends it.
  if (process.send) {
    process.on('disconnect', quit);
    process.on('message', m => m === 'quit' && quit());
  }
}
