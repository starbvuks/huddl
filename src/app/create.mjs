// Puts Huddl together: makes every part once and gives each the others it needs. Start reading here to find your way.
// Parts that need each other get a function (`() => app.work`), so the order they are made in matters as little as possible.
import { Ahead } from '../ahead.mjs';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { shortGuide } from '../drawing.mjs';
import { Air } from '../air.mjs';
import { Bringin } from '../bringin.mjs';
import { Budgets } from '../budgets.mjs';
import { Build } from '../build.mjs';
import { Canvas } from '../canvas.mjs';
import { totalsOfClaude } from '../counts.mjs';
import { Copies } from '../copies.mjs';
import { Crews } from '../crews.mjs';
import { Desk } from '../desk.mjs';
import { SECRET } from '../redact.mjs';
import { Devices } from '../devices.mjs';
import { Drive } from '../drive.mjs';
import { faces } from '../face.mjs';
import { Files } from '../files.mjs';
import { Frames } from '../frames.mjs';
import { Further } from '../further.mjs';
import { Guests } from '../guests.mjs';
import { Hands } from '../hands.mjs';
import { Ice } from '../ice.mjs';
import { Ide } from '../ide.mjs';
import { Intake } from '../intake.mjs';
import { Keys } from '../keys.mjs';
import { Later } from '../later.mjs';
import { Lines } from '../lines.mjs';
import { Links } from '../links.mjs';
import { Found } from '../found.mjs';
import { rootOf } from '../plugins.mjs';
import { Live, stretch } from '../live.mjs';
import { Made } from '../made.mjs';
import { Me } from '../me.mjs';
import { Memory } from '../memory.mjs';
import { Minds } from '../minds.mjs';
import { Notes } from '../notes.mjs';
import { Pdf } from '../pdf.mjs';
import { Quiet } from '../quiet.mjs';
import { Pins } from '../pins.mjs';
import { browse, has, refresh } from '../platform.mjs';
import * as project from '../project.mjs';
import { Mirrors } from '../mirror.mjs';
import { Providers, keepBook, onPaid, steady } from '../providers.mjs';
import { Queue } from '../queue.mjs';
import { Recall } from '../recall.mjs';
import { Rooms, soul } from '../rooms.mjs';
import { Agents, toolOf } from '../agents.mjs';
import { Sessions } from '../sessions.mjs';
import { Setup } from '../setup.mjs';
import { Shelf } from '../shelf.mjs';
import { Shells } from '../shells.mjs';
import { Skills } from '../skills.mjs';
import { Spend, placeOf } from '../spend.mjs';
import { Store } from '../store.mjs';
import { Story } from '../story.mjs';
import { Usage } from '../usage.mjs';
import { Vault } from '../vault.mjs';
import { Wisdom } from '../wisdom.mjs';
import { Work } from '../work.mjs';
import { Answers } from './answers.mjs';
import { visitors } from './visitors.mjs';
import { tidyUp } from './housekeeping.mjs';
import { Finder } from './finder.mjs';
import { Places } from './places.mjs';
import { Settings } from './settings.mjs';
import { say } from './talk.mjs';
import { createThread, nameRoom, openThread, reseat } from './threads.mjs';

const QUICK = 'claude-haiku-5-5',
  GOOD = 'claude-sonnet-5-6';
const PROVIDER_NAMES = { claude: 'Claude', codex: 'Codex', cursor: 'Cursor', kimi: 'Kimi', opencode: 'OpenCode' };

/**
 * Every part of Huddl, by name.
 * @typedef {object} App
 *
 * What it stands on:
 * @property {Store} store the threads and settings on disk
 * @property {Files} files what was attached to messages
 * @property {Settings} settings what the user set, in `settings.now`
 * @property {Lines} outbox the pages that are open
 * @property {(type: string, data: any) => void} emit tells every open page, and the parts that listen, what happened
 * @property {Vault} vault where secrets lie, sealed
 * @property {Me} me the user's own picture
 *
 * The models:
 * @property {Providers} providers starts Claude, Codex, Cursor, Kimi and OpenCode and talks to them
 * @property {Setup} setup which of those are installed and signed in
 * @property {Agents} agents the agents that speak ACP, as far as this person has added them
 * @property {Keys} keys providers the user added with an API key
 * @property {any} catalog the models each provider has, or null while that is being asked
 * @property {() => Promise<any>} loadCatalog
 * @property {string} [hand] the ids of who a new thread starts with now
 * @property {(seat: any, brief: string) => any} agentFor the model behind one seat, ready to be asked
 * @property {Usage} usage how much of each plan is used
 * @property {Budgets} budgets where the user said to stop
 * @property {Spend} spend what every turn used
 * @property {Answers} answers how many answers each provider gave
 * @property {() => any} meters what the page shows of all that
 * @property {(force?: boolean) => Promise<any>} measure
 * @property {(provider: string) => number} spare how much of a plan is left, from 0 to 1
 * @property {string} visualGuide how a model draws something in the chat
 * @property {string} visualWhole the same with every block there is, for one that cannot open files
 *
 * The talk:
 * @property {Map<string, any>} threads every thread and room that is there, by id
 * @property {Rooms} rooms how threads, their rooms and private chats belong together
 * @property {Intake} intake what a message asks for, before anybody answers
 * @property {Bringin} bringin conversations from Claude Code, Codex and T3 Code that go on here
 * @property {Queue} queue what the user lined up to say next
 * @property {Later} later what somebody comes back to by themselves
 * @property {Pins} pins
 * @property {Ice} ice who is put aside for a while
 * @property {Guests} guests people the user shares a thread with
 *
 * The work:
 * @property {Work} work jobs: who does what, who checks it
 * @property {Crews} crews rooms that were opened for one piece of work
 * @property {Hands} hands one model doing several jobs at once
 * @property {Drive} driver keeps going until what was asked for is there
 * @property {Desk} desk the tools the models have, and what they may do with them
 * @property {Build} build whether the project holds together
 * @property {Copies} copies a branch and folder of its own for everyone who builds
 *
 * What they know:
 * @property {Notes} notes what was settled in a thread
 * @property {Memory} memory what the user wants remembered everywhere
 * @property {Recall} recall search in threads and projects
 * @property {Story} story a thread so far, in short
 * @property {Skills} skills
 * @property {Links} links the apps the user connected
 * @property {Found} found those they set up for other tools
 *
 * What they make:
 * @property {Canvas} canvas
 * @property {Frames} frames pages of the project, up on the canvas by themselves
 * @property {Made} made everything made or linked in a thread
 * @property {Pdf} pdf
 * @property {Quiet} quiet
 * @property {Places} places folders, branches and previews
 * @property {project.Showing} showing serves pages that lie in a project
 * @property {Mirrors} mirrors shows an app that runs here, with the tools of the preview in it
 * @property {{ shot: (id: string) => Promise<any>, list: () => any, on?: any } | undefined} [devices] phones and simulators, where there are any
 * @property {Live} live what is being written right now
 * @property {Ide} ide the code view
 * @property {Shells} shells the user's own terminals
 * @property {Devices} devices simulators, emulators and phones, seen and used from here
 *
 * @property {() => void} tidyUp puts away threads nobody uses
 * @property {string} firstRoom where the threads of the very first version lie
 * @property {boolean} [importing]
 */

/**
 * @param {{ data: string, port: number, host: string, firstRoom: string, guestPort: number, guestHost?: string }} where
 * @returns {Promise<App>}
 */
export async function createApp(where) {
  const app = /** @type {App} */ ({ threads: new Map(), outbox: new Lines(), firstRoom: where.firstRoom });
  app.emit = (type, data) => tellAll(app, type, data);
  app.tidyUp = () => tidyUp(app);
  await makeGround(app, where);
  await makeKnowledge(app, where);
  makeWork(app, where);
  makeTalk(app);
  await loadThreads(app);
  app.minds = new Minds({ file: path.join(where.data, 'minds.json'), threads: app.threads });
  const awake = app.minds.restore();
  if (awake) console.log(`${awake} go on in the conversation they were in`);
  app.minds.start();
  makeMeters(app, where);
  await backUp(app);
  setInterval(() => backUp(app), 6 * 3600_000).unref();
  app.loadCatalog().catch(() => {});
  makeCodeViews(app, where);
  app.guests = new Guests({
    file: path.join(where.data, 'guests.json'),
    port: where.guestPort,
    threads: app.threads,
    tell: () => app.emit('guests', {}),
    ...(where.guestHost ? { where: () => where.guestHost } : {}),
    ...visitors(app),
  });
  return app;
}

function tellAll(app, type, data) {
  const t = data.thread && app.threads.get(data.thread);
  app.guests?.pass(type, data);
  if (data.thread && ['act', 'message', 'report', 'thread', 'job', 'trace'].includes(type))
    app.frames?.saw(type, t, data);
  if (t && type === 'act') app.devices?.saw(t, data.act).catch(() => {});
  if (t && type === 'act' && data.act?.kind === 'file') {
    app.live.acted(t, data.act);
    app.places?.stray(t, data.act);
  }
  app.outbox.send(type, data);
}
const backUp = ({ store }) => store.backup().catch(e => console.error('Backup failed:', e.message));

// Files, settings, and the way to each provider.
async function makeGround(app, { data }) {
  const { emit } = app,
    cwd = path.join(data, 'empty'); // where a model works that was given no folder
  await mkdir(cwd, { recursive: true });
  app.me = new Me(data);
  await refresh();
  app.files = new Files(data);
  app.store = new Store(data);
  app.store.onError = e => {
    console.error('SAVE FAILED', e.message);
    emit('problem', { text: `Could not save to disk: ${e.message}` });
  };
  const providers = new Providers(cwd);
  app.providers = providers;
  app.recall = new Recall(data);
  const guide = new URL('../../public/vendor/prompt.txt', import.meta.url);
  app.visualWhole = await readFile(guide, 'utf8').catch(() => '');
  app.visualGuide = shortGuide(app.visualWhole, fileURLToPath(guide));
  providers.warm.guide = app.visualGuide;
  app.vault = new Vault({ data });
  app.catalog = null;
  app.setup = new Setup(data, () => app.catalog);
  app.keys = await new Keys({
    data,
    vault: app.vault,
    make: (id, env) => providers.key(id, env),
    drop: id => providers.unkey(id),
    probe: id => providers.probe(id),
    engine: () => app.setup.need('opencode'),
  }).load();
  // The agents this person has added stand in the setup next to the tools Huddl knows from the start.
  app.agents = new Agents({
    data,
    put: (id, agent) => {
      providers.put(id, agent, app.agents.models(id));
      app.setup.add(id, toolOf(id, agent, providers), app.agents.was(id));
    },
    drop: id => {
      app.setup.drop(id);
      providers.drop(id);
    },
  });
  app.agents.load();
  providers.onLost = id => {
    app.agents.keep(id, { ok: false });
    app.loadCatalog(true).catch(() => {});
  };
  providers.onModels = () => app.loadCatalog(true).catch(() => {});
  app.settings = await new Settings({ store: app.store, keys: app.keys, agents: app.agents, emit }).load();

  // Only what this person has connected. A tool that is merely installed would show models nobody here can use.
  // afresh: one that is on its way may have begun before somebody signed in.
  let loading = null;
  app.loadCatalog = afresh =>
    afresh && loading
      ? loading.then(
          () => app.loadCatalog(),
          () => app.loadCatalog(),
        )
      : (loading ??= app.setup
          .connected()
          .then(on => {
            app.usage?.only(on);
            if (app.usage) emit('usage', { usage: app.meters() });
            return providers.catalog(app.keys.list, on);
          })
          .then(catalog => {
            app.catalog = catalog;
            for (const p of catalog) if (!p.error) app.agents.keep(p.id, { ok: true, models: p.models });
            reseat(app);
            emit('catalog', { catalog });
            return catalog;
          })
          .finally(() => {
            loading = null;
          }));
  app.agentFor = (seat, brief) => agentFor(app, seat, brief);
  // When several could do something, the one with room in their plan does.
  app.spare = id => app.budgets?.room(id) ?? 0.7;
}

// What they can look up and what they were told to keep.
async function makeKnowledge(app, { data, port }) {
  const { files, providers, threads } = app;
  app.pdf = new Pdf();
  app.shelf = new Shelf({ files, data });
  app.skills = new Skills({ own: path.join(data, 'skills'), off: () => app.settings.now.skillsOff ?? [] });
  app.skills.list().catch(() => {}); // the first turn already goes by it
  app.memory = await new Memory(data).load();
  app.memory.told = () => app.emit('memory', { items: app.memory.items });
  app.links = await new Links({ data, vault: app.vault, port, emit: app.emit, out: openPage, rootOf }).load();
  app.found = new Found({
    links: app.links,
    port,
    folders: () => [...threads.values()].map(t => t.meta.folder).filter(Boolean),
  });
  app.story = new Story({ ask: (how, text, seat) => providers.ask(GOOD, how, text, seat) });
  app.intake = new Intake({
    ask: (how, text, seat) => providers.ask(GOOD, how, text, seat),
    warm: how => providers.soon(GOOD, how),
  });
  app.notes = new Notes({
    ask: (_, how, text, t) => providers.ask(QUICK, how, text, t.any()),
    family: t => (app.rooms.top(t).meta.guest ? [t] : app.rooms.family(t)),
    // Other threads of the same project. What someone else had a hand in stays in that thread, and nothing of the others
    // gets into it.
    kin: t => {
      const top = app.rooms.top(t),
        folder = top.home();
      if (!folder || top.meta.shared) return [];
      return [...threads.values()].filter(r => {
        const other = app.rooms.top(r);
        return other.home() === folder && !other.meta.shared;
      });
    },
  });
}

// Rooms, jobs, and the tools everyone works with.
function makeWork(app, { data, port }) {
  const { files, links, memory, pdf, shelf, skills, spare, threads } = app;
  app.rooms = new Rooms({
    threads,
    create: extra => createThread(app, extra),
    catalog: () => app.catalog,
    work: () => app.work,
    face: (t, a) => face(t, a),
  });
  const { rooms } = app,
    face = faces({ files, shelf, rooms, secret: SECRET });
  app.copies = new Copies();
  const { copies } = app;
  app.build = new Build({
    dir: path.join(data, 'builds'),
    run: (t, by, q) => app.desk.prove(t, by, q),
    peek: (root, commit) => copies.peek(root, commit),
    calm: 8 * 60_000,
  });
  app.build.told = b => buildStands(app, b);
  app.work = new Work({
    rooms,
    spare,
    copies,
    build: app.build,
    wisdom: new Wisdom({ dir: path.join(data, 'wisdom'), build: app.build, threads: () => threads.values() }),
    settle: (t, folder, text) => app.places.settleIn(t, folder, text),
    begin: (t, o) => app.places.begin(t, o),
  });
  const { work } = app;
  work.air = new Air({ rooms, work });
  work.further = new Further({ work });
  work.ahead = new Ahead({ work, ask: (how, text, seat) => app.providers.ask(GOOD, how, text, seat) });
  app.canvas = new Canvas({
    rooms,
    files,
    shot: pdf.make && (job => pdf.shot(job)),
    page: pdf.sees && (job => pdf.page(job)),
    gather: 6000,
  });
  app.later = new Later({ threads });
  app.pins = new Pins({ threads, work });
  app.made = new Made({ threads, rooms, mine: data });
  app.pins.made = app.made;
  app.hands = new Hands({
    work,
    copies,
    agentFor: (seat, brief) => app.agentFor(seat, brief),
    prefs: () => app.settings.now,
    left: id => app.spare(id),
    spent: (id, seat) => app.providers.spent(id, seat),
  });
  app.desk = new Desk({
    data,
    port,
    later: app.later,
    pins: app.pins,
    hands: app.hands,
    thread: id => threads.get(id),
    rooms,
    work,
    skills,
    memory,
    shelf,
    files,
    links,
    canvas: app.canvas,
    draws: () => has('codex'),
  });
  app.desk.pdf = pdf;
  app.quiet = new Quiet({ on: () => process.platform === 'darwin' && app.settings.now.offscreen !== false });
  app.desk.quiet = app.quiet;
  app.quiet.look();
  app.ice = new Ice({
    rooms,
    work,
    hands: app.hands,
    quit: (t, id) => app.desk.stop(t, id),
    refuse: (t, id) => app.desk.deny(t, id, 'They put you on ice for now, so leave it.'),
  });
  rooms.ice = app.ice;
  app.driver = new Drive({ work, further: work.further, ahead: work.ahead });
  app.crews = new Crews({
    rooms,
    work,
    place: (t, text) => app.places.branchFor(t, text),
    name: (r, text) => nameRoom(app, r, text),
  });
}

function makeTalk(app) {
  app.bringin = new Bringin({
    sessions: new Sessions(),
    root: app.files.root,
    catalog: () => app.catalog,
    out: () => app.setup.out,
    keep: (id, { cost, models }) => app.spend?.keep(id, totalsOfClaude({ modelUsage: models, total_cost_usd: cost })),
  });
  app.queue = new Queue({ rooms: { threads: app.threads }, say: (t, b) => say(app, t, b) });
}
async function loadThreads(app) {
  const { build, store, threads } = app;
  for await (const { id, events } of store.each()) if (events.length) openThread(app, id, events);
  for (const key of new Set([...threads.values()].map(t => t.meta.build).filter(Boolean)))
    buildStands(app, build.get(key));
}
// How the project a thread builds stands right now: every room of that thread sees the same line.
function buildStands({ build, rooms, threads }, b) {
  const view = build.view(b);
  for (const t of threads.values())
    if (t.meta.build === b.key && !t.meta.guest) {
      t.build = view;
      for (const r of rooms.family(t)) r.send('build', { build: view });
    }
}

// How much of each plan is used, and where to stop.
function makeMeters(app, { data }) {
  const { emit, keys, providers, setup } = app,
    tell = () => emit('usage', { usage: app.meters() });
  app.answers = new Answers(app.threads);
  app.usage = new Usage({
    cwd: path.join(data, 'empty'),
    file: path.join(data, 'usage.json'),
    counts: () => app.answers.count(),
    tell,
    codex: () =>
      steady(async () => {
        await providers.rpc.codex.ensure();
        return providers.rpc.codex.call('account/rateLimits/read', null);
      }),
  });
  const { usage } = app;
  providers.rpc.codex.onLimits = d => usage.heard(d);
  app.budgets = new Budgets({
    file: path.join(data, 'budgets.json'),
    meters: () => usage.view(),
    blind: id => usage.dark[id] ?? 0,
    keyed: id => keys.has(id),
    again: (id, ms) => usage.one(id, ms),
    rooms: app.rooms,
    ice: app.ice,
    name: id => keys.view().have.find(x => x.id === id)?.name ?? PROVIDER_NAMES[id] ?? app.setup.tools[id]?.name ?? id,
    tell,
  });
  const { budgets } = app;
  app.meters = () => budgets.view(usage.view());
  app.ice.budgets = budgets;
  onPaid((...x) => budgets.paid(...x));
  const heard = new WeakMap();
  app.spend = new Spend({
    dir: path.join(data, 'spend'),
    place: seat => placeOf(seat, app, heard),
    thread: id => app.threads.get(id),
  });
  keepBook(app.spend);
  providers.spent = (id, seat) => !!budgets.full(id, seat);
  app.measure = async force => {
    const ready = await setup.connected(),
      shown = (app.catalog ?? []).map(p => p.id).filter(id => id in setup.tools);
    // Somebody signed in or out somewhere else, in a terminal for example.
    // One that did not start is tried again too: it may have been updated since.
    if (app.catalog && (ready.join() !== shown.join() || app.catalog.some(p => p.error)))
      app.loadCatalog(true).catch(() => {});
    return usage.read(ready, force);
  };
  setInterval(() => {
    if (app.outbox.size) app.measure().catch(() => {});
  }, 10 * 60_000).unref();
}

// The folder a thread works in, as the user sees it: code, previews, terminals, and pages on the canvas.
function makeCodeViews(app, { data, port, host }) {
  const { canvas, copies, emit, files, pdf, rooms, settings, threads } = app,
    // The ports Huddl itself answers on, this copy of it and the usual one. They are never shown as the user's own.
    beside = port + (port > 64_000 ? -1000 : 1000),
    ports = [port, beside, 4749, 5749];
  app.showing = new project.Showing(beside, host);
  app.shells = new Shells({ emit, quiet: app.quiet });
  // A page may ask the other servers of its own project, as it would without the preview.
  app.mirrors = new Mirrors({
    ports,
    may: async (port, dirs) => {
      const at = (await project.serving()).get(port);
      return !!at && dirs.some(d => at === d || at.startsWith(d + path.sep));
    },
  });
  app.finder = new Finder({ data, threads, settings });
  app.places = new Places({
    scratch: path.join(data, 'empty'),
    threads,
    finder: app.finder,
    rooms,
    copies,
    settings,
    showing: app.showing,
    mirrors: app.mirrors,
    ports,
  });
  const { places } = app;
  app.devices = new Devices({
    data,
    folder: t => {
      try {
        return places.of(t);
      } catch {
        return ''; // no folder yet
      }
    },
  });
  app.desk.devices = app.devices;
  app.devices.on('ran', d => app.frames?.look(app.frames.ran(d)));
  app.made.taken = t => app.devices.taken(t);
  app.live = new Live({
    rooms,
    changes: project.changes,
    places: t => [
      ...(rooms.top(t).meta.folder ? [{ dir: places.of(t), since: stretch(rooms.top(t).jobs) }] : []),
      ...places.copiesOf(t).map(j => ({ dir: j.copy.path, base: j.copy.base, by: j.by, title: j.title })),
    ],
  });
  app.ide = new Ide({
    data: path.join(data, 'code'),
    work: () => app.work,
    places: t => [
      { id: '', dir: places.of(t) },
      ...places.copiesOf(t).map(({ id, by, title, copy }) => ({
        id,
        dir: copy.path,
        base: copy.base,
        by,
        title,
        branch: copy.branch,
      })),
    ],
    acts: t =>
      rooms
        .family(rooms.top(t))
        .flatMap(r =>
          r.acts.slice(-400).map(a => ({ a, by: soul(r, r.seat(a.by) ?? { id: a.by }), name: r.name(a.by) })),
        ),
    saved: (p, text) => app.live.hands(p, text),
    // What the user changes there is told to whoever works in it.
    told: (t, p, text) => {
      const top = rooms.top(t);
      for (const s of top.meta.seats) if (!p.by || soul(top, s) === p.by) top.jot(s.id, text);
    },
  });
  app.frames = new Frames({
    data,
    rooms,
    files,
    page: pdf.sees ? job => pdf.page(job) : null,
    shot: canvas.shot,
    cover: d => pdf.cover(d),
    places: t => [...(t.meta.folder ? [places.of(t)] : []), ...places.copiesOf(t).map(j => j.copy.path)],
    serving: t => places.servers(t),
    webAt: project.webAt,
    at: (dir, rev) => app.showing.at(dir, rev),
    ports,
    // Phones and simulators, where this copy of Huddl has them.
    screen: id => app.devices?.shot(id) ?? null,
  });
  canvas.frames = app.frames;
  canvas.made = app.made;
  app.frames.sweep(threads).catch(() => {});
  for (const t of threads.values()) if (app.rooms.top(t) === t) canvas.wake(t);
}

// A seat as its provider needs it: where its tools are, and whom to ask before it does something.
// The threads are opened before every part is made, so `live` is looked up when it is needed.
function agentFor(app, seat, brief) {
  const { desk, hands, providers, threads } = app;
  const thread = () => threads.get(seat.thread);
  return providers.agent(
    {
      ...seat,
      door: seat.scout ? '' : desk.door(seat.thread, seat.id),
      helper: (key, x) => {
        const t = thread();
        if (t && !seat.scout) hands.native(t, seat.id, key, x);
      },
      permit: q => desk.permit(seat.thread, seat.id, q),
      over: (key, result) => {
        if (seat.hand || seat.scout) {
          if (!key) return;
        } else if (!key) hands.over(thread(), seat.id);
        const t = key && thread();
        if (t) app.live.typed(t, seat.id, key);
        return desk.over(seat.thread, seat.id, key, result);
      },
      typing: (key, name, json) => {
        const t = thread();
        if (t) app.live.typing(t, seat.id, key, name, json);
      },
      // Whether a command of theirs still runs. One that never said it was over is forgotten after two hours.
      running: () =>
        !!thread()?.acts.some(
          a =>
            a.by === seat.id &&
            a.kind === 'run' &&
            a.state === 'running' &&
            Date.now() - +new Date(a.began ?? a.at) < 2 * 3600_000,
        ),
    },
    brief,
  );
}

// The sign-in page of an app the user connects opens in their own browser. Tests set IDEA_ROOM_QUIET, so nothing opens there.
async function openPage(address) {
  const url = new URL(address);
  if (!/^https?:$/.test(url.protocol)) throw new Error('That is not a web address.');
  if (process.env.IDEA_ROOM_QUIET) return;
  await browse(url.href).catch(() => {
    throw new Error('Your browser did not open.');
  });
}
