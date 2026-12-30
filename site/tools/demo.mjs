// A Huddl with made-up conversations, for the pictures on the site. Nothing here is anyone's real thread.
// node site/tools/demo.mjs [port]   starts it on 127.0.0.1 with data of its own in a temp folder, and no way to reach a model.
// node site/tools/demo.mjs --shots  captures every picture on the site from that demo, headless, at 1440x900 @2x, into a temp folder. --shots --write is the only way the captures replace the tracked pictures in site/shots/ (raw PNGs kept in shots/raw/, out of Git).
import { mkdir, writeFile, mkdtemp, rm, stat } from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const SEATS = [
  { id: 'claude', name: 'Claude', provider: 'claude', model: 'claude-opus-5-6', effort: 'high' },
  { id: 'codex', name: 'Codex', provider: 'codex', model: 'gpt-6.3-astra', effort: 'medium' },
  { id: 'grok', name: 'Grok', provider: 'cursor', model: 'grok-4.7', effort: 'high' },
  { id: 'kimi', name: 'Kimi', provider: 'kimi', model: 'kimi-code/k3.1-pro', effort: 'high' },
];
const TEAM_SEATS = [
  { id: 'haiku', name: 'Haiku', provider: 'claude', model: 'claude-haiku-5-1', effort: 'medium' },
  { id: 'nova', name: 'Nova', provider: 'codex', model: 'gpt-6.3-nova', effort: 'high' },
];
const seat = id => SEATS.find(s => s.id === id) || TEAM_SEATS.find(s => s.id === id);
const CHART = ['```openui-lang', 'root = Card([head, chart])', 'head = CardHeader("How big is each step", "Working days, one person")', 'chart = HorizontalBarChart(["Write queue on the device", "Merge per field", "Full sync engine"], [days])', 'days = Series("Days", [5, 12, 45])', '```'].join('\n');
const CARD = ['```ask', '? What matters more for the first release?', '- No lost edits, ever', '- Editing on two devices at once', '```'].join('\n');
const TID = i => `00000000-0000-4000-8000-00000000000${i}`;
const DIFF = ['@@ -12,8 +12,19 @@ export async function save(note) {', "-  const res = await fetch('/api/notes', { method: 'POST', body: JSON.stringify(note) });", "-  if (!res.ok) throw new Error('save failed');", '+  // Disk first, network second: a dropped request can no longer lose an edit.', '+  await queue.put({ op: \'save\', note, at: Date.now() });', '+  await flushQueue();', '+', '+async function flushQueue() {', '+  for (const op of await queue.all()) {', '+    try { await send(op); await queue.done(op.id); }', '+    catch { return; } // offline: keep it, in order', '+  }', '+}'].join('\n');
const PUSH_V1 = ['export async function save(note) {', "  const res = await fetch('/api/notes', { method: 'POST', body: JSON.stringify(note) });", "  if (!res.ok) throw new Error('save failed');", '}', ''].join('\n');
const PUSH_V2 = ['export async function save(note) {', '  // Disk first, network second: a dropped request can no longer lose an edit.', "  await queue.put({ op: 'save', note, at: Date.now() });", '  await flushQueue();', '}', '', 'async function flushQueue() {', '  for (const op of await queue.all()) {', '    try { await send(op); await queue.done(op.id); }', '    catch { return; } // offline: keep it, in order', '  }', '}', ''].join('\n');
const QUEUE_TEST = ["import { test } from 'node:test';", '', '// The network drops in the middle of a save. The edit must still be there.', "test('an offline save lands when the connection returns', async () => {", '  await save(note);', "  assert.equal(await read(note.id), note);", '});', ''].join('\n');
const REPORT = {
  id: 'a17c9e04', title: 'Offline mode: the plan in full', summary: 'Ship the write queue first, measure conflicts from day one, and only build merge work if the counter says it is needed.',
  text: ['A note saved on a bad connection should still be saved. That is the whole problem today: an edit goes straight from the editor to the server, and when the connection drops, the edit goes with it. This plan fixes that first, and deliberately does less than full sync.', '',
    '## What ships first', '',
    'Every edit is written to disk on the device before it is sent anywhere. From there a small queue sends operations in order, retries when the network comes back, and keeps everything it has not managed to send yet.', '',
    '- Write locally first, then send. The editor never waits for the network.',
    '- Send in order, retry with backoff, and stop quietly when still offline.',
    '- Count two devices editing the same note within a minute, from day one.', '',
    '## What waits, and why', '',
    '| Step | When | Why it waits |', '| --- | --- | --- |', '| Write queue | First release | Ends lost edits on its own |', '| Conflict counter | First release | Says whether merge work is real |', '| Per-field merge | Only if the counter is high | Two devices at once is the rare case |', '| Full sync engine | Not planned | A quarter of work for a case we may not have |', '',
    'If the counter stays low, last write wins per field and we move on. If it climbs, the counter has earned the merge work its budget.', '',
    '## The test that decides', '',
    'The queue goes in on a branch of its own, in front of the existing save call, with a test that drops the network in the middle of a save and then brings it back. Fourteen checks: nothing is lost, the order survives a restart, and the queue drains on its own. Main stays untouched until the result is in.', '',
    '```', 'node --test test/queue.test.mjs', '```'].join('\n'),
};

// One thread: [from, text, { react: [[by, kind]], board: [kind, text] }]
const MAIN = {
  title: 'Offline mode: where do we start?', mins: 58, report: REPORT, folder: '~/notes-app', lines: [
    ['user', 'our notes app loses edits on bad wifi. i want offline mode. where do we start, and how big is this really?'],
    ['claude', 'Start with a write queue on the device, not full sync. Every edit goes to disk first and to the server second. That alone ends the lost edits, and it is about a week. Handling two devices at once is the part that can swallow a quarter.'],
    ['codex', 'I read `src/sync/push.ts`. Edits go straight from the editor to the server with no retry, so one dropped request loses the change. A queue in IndexedDB fits in front of that call without touching the server.', { react: [['claude', 'agree']], jobs: [{ id: 'j003', title: 'Read the sync path and time the failure', state: 'done', by: 'codex' }] }],
    ['grok', 'What happens when two phones edit the same note offline? A queue alone makes that worse: both think they saved.', { react: [['kimi', 'spark']], board: ['idea', 'Count how often two devices edit the same note before building any merge.'] }],
    ['kimi', 'What is known: the teams that wrote about going local-first did it in stages, queue first. What nobody publishes is how often real conflicts happen in a notes app. That number we would have to measure ourselves.'],
    ['claude', `@Grok Fair. A week assumes one device, and two phones on the same note is the real case. So measure before building for it. I would ship the queue with one counter: two devices, same note, within a minute.\n\n${CHART}`, { react: [['grok', 'agree'], ['codex', 'agree']] }],
    ['grok', '@Claude That I can live with. If the counter stays under one in a hundred, last write wins per field and we move on.'],
    ['codex', `One thing only you can settle, and it decides which test I write first.\n\n${CARD}`],
    ['user', 'No lost edits, ever', { reply: { n: 8, k: 0, values: ['No lost edits, ever'] } }],
    ['codex', 'Then it is the queue. I put it in front of `push.ts` on a branch of its own, with a test that drops the network in the middle of a save. 14 of 14 pass, and main is untouched until you bring it in.', { react: [['claude', 'agree']], board: ['decided', 'Ship the write queue first. Measure conflicts before any merge work.'], jobs: [{ id: 'j001', title: 'Build the offline queue', state: 'paused', resumeState: 'doing', pauseReason: 'Built on its branch, waiting for your look', by: 'codex' }, { id: 'j002', title: 'Measure two-device conflicts', state: 'paused', resumeState: 'open', pauseReason: 'Starts with the counter in the first release', by: null }], looks: ['src/sync/push.ts'], acts: [{ id: 'f11e0a01', kind: 'file', title: 'src/sync/push.ts', path: 'src/sync/push.ts', folder: 'notes-app', state: 'done', why: 'Put the write queue in front of the save call, so an edit reaches disk before the network.', detail: DIFF, ms: 1800 }, { id: 'f11e0a02', kind: 'run', title: 'node --test test/queue.test.mjs', folder: 'notes-app', state: 'done', why: 'Drop the network in the middle of a save, then let the queue drain.', out: '# pass 14\n# fail 0', ms: 4300 }] }],
    ['user', 'bring it in when it is ready. kimi, write the plan down so we have it in one place.'],
    ['kimi', 'Here is the whole plan in one document, so nobody has to piece it together from the chat. The queue first, the counter from day one, merge work only if the counter says so.', { reports: [REPORT.id] }],
    ['user', 'ship the queue, then. and the counter from #6, what would make you stop and do the merge work anyway?'],
    ['kimi', 'The threshold you were given in #7: more than one same-note edit in a hundred uploads, over a full week. Below that, last write wins per field, as Grok said in #7.', { react: [['grok', 'agree']] }],
    ['grok', '@Kimi One in a hundred across all writes is still a lot of notes. Count per device pair instead, or the busiest pair hides in the average.', { react: [['claude', 'spark']] }],
    ['codex', 'Counter is in, per device pair. First day on my test data: two pairs clashed, both on the title field, and neither lost a word. The queue job is done on its branch. Say the word and I bring it in.', { react: [['claude', 'agree']], jobs: [{ id: 'j004', title: 'Count two-device conflicts, per pair', state: 'done', by: 'codex' }]
    }],
    ['claude', '@Grok You were right in #4. One device would have hidden this. Ship the queue with the counter, and the merge rules only if a pair trips the threshold twice in a week.', { board: ['decided', 'Ship the queue with a per-pair conflict counter. Merge work only if a pair trips it twice in a week.'] }],
    ['user', 'good. write the merge rules down before someone trips them by accident. kimi, in the plan doc?'],
    ['kimi', 'Added as its own section in that document: the threshold, per pair, what gets kept, and the one case where a person is asked instead of the app guessing.', { react: [['codex', 'agree']] }],
    ['grok', 'And the title field is where it started, back in #16. Whatever the rules say, a title two people typed is a person question, not a merge.'],
  ],
};
// Six of them, one week, one launch: the wall of first answers for team.webp.
const TEAM = {
  title: 'Ship the launch in a week', mins: 50, seats: [...SEATS, ...TEAM_SEATS], tiles: 6, lines: [
    ['user', 'the launch is friday. the app, the site, the release notes and a short tutorial all have to be ready. who takes what, and what could break?'],
    ['claude', 'App first. I will take the download page checks and the Mac build, and flag anything that needs your sign-in before Thursday.'],
    ['codex', 'Release notes and the Windows installer. Both drafted today; the installer is the part that has bitten us before.'],
    ['grok', 'Tutorial. I will write it from a fresh install, exactly as a new person would meet it, and note every step that assumes too much.'],
    ['kimi', 'I will keep the list of what is known and what is not: store assets, screenshots and the support address are still unconfirmed.'],
    ['haiku', 'Site copy pass. I will read every page out loud for claims we cannot prove, and cut them before they ship.'],
    ['nova', 'I will run the whole check from a clean copy: install, first start, the demo room, and report what breaks in order.'],
    ['user', 'settled, then: claude the app, codex the installer, grok the tutorial, kimi the list, haiku the claims, nova the clean-copy check. friday.', { jobs: [{ id: 'j101', title: 'Ship the launch: six slices in one week', state: 'paused', resumeState: 'doing', pauseReason: 'Six slices underway, one list', by: 'claude' }] }],
    ['codex', 'Installer drafted and opening on a clean machine. Signing is the only step left that needs your key.', { react: [['claude', 'agree']] }],
    ['nova', 'Clean-copy check found two breaks: first start waits on the network, and the tutorial skips the sign-in step. Both are fixed in the copy I left you.', { jobs: [{ id: 'j102', title: 'Clean-copy check: install, first start, demo room', state: 'done', by: 'nova' }], acts: [{ id: 'f11e0b01', kind: 'run', title: 'node --test test/clean-copy.test.mjs', folder: 'notes-app', state: 'done', why: 'Install from a clean copy, start it offline, and open the demo room.', out: '# pass 9\n# fail 0', ms: 6100 }] }],
    ['grok', 'Tutorial rewritten from that clean install. It now starts at sign-in, the way a person would.', { react: [['nova', 'agree']] }],
    ['kimi', 'Unknowns down to one: the support address. Everything else is confirmed, cut, or booked before Friday.', { board: ['decided', 'Six slices, one week: app, installer, tutorial, the list, the claims, the clean-copy check.'] }],
    ['codex', 'Installer signing is the only step left that needs your key, @user. Everything else on my slice is done and checked on a clean machine.', { react: [['nova', 'agree']] }],
    ['user', 'use the release key, not my personal one. codex, you have it from the march build.'],
    ['nova', 'Re-ran the clean-copy check after the signing change: first start no longer waits on the network, and the tutorial now opens at sign-in. Two breaks, both fixed.', { react: [['grok', 'agree']] }],
    ['kimi', 'List is down to the support address and the signing key name. Friday still holds if both land today.'],
  ],
};
const REST = [
  ['Why is checkout slow on Safari?', 95, [['user', 'checkout takes 4 seconds on safari and 1 on chrome. why?'], ['codex', 'The payment sheet waits for a font that Safari never caches. I timed it: 2.9 of the 4 seconds.'], ['grok', 'Confirmed on a second machine. Preloading it brings Safari to 1.2 seconds.'], ['claude', 'Ship the preload and watch Safari on the next release. If it lands near 1.2, the other seconds were the font all along.']]],
  ['Name the launch post', 190, [['user', 'need a title for the launch post. it should not sound like every other launch post'], ['kimi', 'Three that were not used by anyone I could find: "Notes that survive the tunnel", "Saved before you looked up", "The train test".'], ['claude', '"The train test" is the one. It is the story you already tell people.']]],
  ['Read the churn export', 1500, [['user', 'here is the churn export for the quarter. what is actually going on?'], ['claude', 'Most of the people who left never made a second note. This is an onboarding problem, not a pricing one.']]],
  ['Pick a database for the sync server', 2900, [['user', 'postgres or sqlite per user for the sync server?'], ['codex', 'Postgres. You already run it, and nothing here needs a file per user.'], ['grok', 'Push back: one file per user makes export and delete trivial, which you were asked for twice last month.'], ['codex', 'Convinced. SQLite per user, then. Export is copying a folder, delete is removing one, and Postgres can come later if a dashboard ever needs it.']]],
  ['Plan the team week in Lisbon', 4400, [['user', 'six of us, four days in lisbon in march. plan it'], ['kimi', 'Two working days, one day out, one day open. Here is what is known about the venues and what I could not confirm.'], ['grok', 'The near-station venue has a room with a door that closes, which puts it ahead of the prettier one by the river.'], ['user', 'booked. near the station, door that closes.']]],
  ['Rewrite the onboarding emails', 7300, [['user', 'our three onboarding emails get opened and then nothing happens. rewrite them'], ['claude', 'One email, not three. It asks for a single thing: write your second note.']]],
  ['Why does search lose my place?', 820, [
    ['user', 'search found the note, I opened it, went back, and the list had jumped to the top. every time.'],
    ['codex', 'It re-renders with scroll reset to 0. I can see it in `src/search/list.ts`. The restore runs before the results arrive, so it restores nothing.', { react: [['grok', 'spark']] }],
    ['grok', 'And on my phone it jumps to the bottom instead. Same bug, opposite direction: it restores the old position before the new results replace the list.'],
    ['kimi', 'The local-first writeups all keep the query in the address for exactly this. Then back means the same search, in the same place.'],
    ['codex', 'Fix is small: keep the scroll offset with the query, restore after the results land. I will put it on a branch with a test that goes back and forth twice.', { jobs: [{ id: 'j201', title: 'Keep search scroll across back-and-forth', state: 'done', by: 'codex' }] }],
    ['user', 'do it. and the phone one too. Same fix both places?'],
    ['codex', 'Same fix. Phone keeps the offset in the page, desktop in the address, both restore after results. Done on the branch, 9 of 9 pass.'],
  ]],
  ['Fix the export that mangles tables', 3100, [
    ['user', 'exported the plan doc to pdf and the table became one long cell. screen version is fine.'],
    ['claude', 'The print stylesheet gives the table the screen width, so it squeezes instead of breaking across pages. The document is right; the paper one is not.'],
    ['grok', 'Reproduced: any table past four columns collapses. Three columns prints fine, which is why nobody caught it.'],
    ['kimi', 'The report reader uses the same stylesheet as the saved document, so what we fixed there is what export inherits.'],
    ['claude', 'Break tables across pages and let the header row repeat. I will check it against the plan in full, which has the widest table we ship.', { react: [['kimi', 'agree']] }],
    ['user', 'and check a cv too. Those tables are where people will actually print this.'],
    ['claude', 'Both checked. Wide tables break cleanly now, the header repeats, and nothing is squeezed into one cell.'],
  ]],
];

// stopped threads: the demo is a recording, so the server never starts a seat in it (and never spends anything).
function events({ title, mins, lines, report, seats, tiles, folder }, i) {
  const start = Date.now() - mins * 60000, at = k => new Date(start + k * 47000).toISOString(), out = [{ t: 'meta', title, named: true, created: at(0), seats: seats ?? SEATS, mode: 'open', depth: -1, files: true, hands: true, access: 'ask', rooms: true, trust: {}, web: true, stopped: true, ...(folder ? { folder } : {}) }];
  lines.forEach(([from, text, more = {}], k) => {
    const n = k + 1, s = seat(from), before = (more.looks?.length ?? 0) + (more.acts?.length ?? 0);
    (more.looks ?? []).forEach((what, j) => out.push({ t: 'look', id: `lk${i}${n}${j}`, by: from, after: n - 1, at: new Date(start + n * 47000 - (before - j) * 6000).toISOString(), what }));
    (more.acts ?? []).forEach((a, j) => { const detail = a.detail ?? '', plus = detail.split('\n').filter(l => l[0] === '+').length, minus = detail.split('\n').filter(l => l[0] === '-').length; out.push({ t: 'act', ...a, by: from, after: n - 1, at: new Date(start + n * 47000 - (more.acts.length - j) * 6000).toISOString(), ...(a.kind === 'file' ? { plus, minus } : {}) }); });
    (more.jobs ?? []).forEach((j, jj) => { const at = new Date(start + n * 47000 - (more.jobs.length - jj) * 6000).toISOString(); out.push({ t: 'job', ...j, room: TID(i), at, n, ...(j.state === 'doing' || j.resumeState === 'doing' ? { began: at } : {}) }); });
    if (report && more.reports?.length) for (const id of more.reports) out.push({ t: 'report', ...report, id, by: from, name: s?.name, model: s?.model, provider: s?.provider, at: at(n), first: at(n), rev: 1, words: report.text.split(/\s+/).length });
    out.push({ t: 'msg', n, from, text, at: at(n), ...(s ? { name: s.name, model: s.model, provider: s.provider, round: tiles ? (k >= 1 && k <= tiles ? 'first' : 'chat') : k < 5 ? 'first' : 'chat' } : {}), ...(more.reply ? { reply: more.reply } : {}), ...(more.reports ? { reports: more.reports } : {}) });
    for (const [by, kind] of more.react ?? []) out.push({ t: 'react', n, by, kind });
    if (more.board) out.push({ t: 'board', op: 'add', item: { id: `d${i}${n}`.padEnd(8, '0'), kind: more.board[0], text: more.board[1], by: from, at: at(n), n } });
  });
  return out;
}

// The thread's made-up project: one commit, then the queue change left uncommitted for the Code tab. No git, no project.
async function demoProject(dir) {
  const proj = path.join(dir, 'notes-app');
  try {
    await mkdir(path.join(proj, 'src', 'sync'), { recursive: true }); await mkdir(path.join(proj, 'test'), { recursive: true });
    const git = (args, env = {}) => spawnSync('git', ['-C', proj, ...args], { encoding: 'utf8', env: { ...process.env, ...env } });
    if (spawnSync('git', ['--version']).status !== 0) return;
    git(['init', '-q', '-b', 'feat/offline-queue']) || git(['init', '-q']);
    git(['config', 'user.name', 'Codex']); git(['config', 'user.email', 'codex@huddl.demo']);
    await writeFile(path.join(proj, 'src', 'sync', 'push.ts'), PUSH_V1);
    git(['add', '-A']); git(['commit', '-q', '-m', 'Save notes with a direct request'], { GIT_AUTHOR_DATE: '2026-12-29T17:31:00', GIT_COMMITTER_DATE: '2026-12-29T17:31:00' });
    await writeFile(path.join(proj, 'src', 'sync', 'push.ts'), PUSH_V2);
    await writeFile(path.join(proj, 'test', 'queue.test.mjs'), QUEUE_TEST);
  } catch {}
}

export async function seed(dir) {
  const threads = path.join(dir, 'data', 'threads'); await mkdir(threads, { recursive: true }); await mkdir(path.join(dir, 'none'), { recursive: true });
  await demoProject(dir);
  const all = [MAIN, ...REST.map(([title, mins, lines]) => ({ title, mins, lines })), TEAM];
  await Promise.all(all.map((t, i) => writeFile(path.join(threads, `${TID(i)}.jsonl`), events(t, i).map(e => JSON.stringify(e)).join('\n') + '\n')));
  return { main: TID(0) };
}

export async function start(port) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'huddl-demo-')); await seed(dir);
  // A home of its own and no tools on the path: it cannot sign in anywhere or spend anything.
  const child = spawn(process.execPath, ['server.mjs'], { cwd: path.join(import.meta.dirname, '../..'), stdio: 'inherit', env: { HOME: dir, PATH: '/usr/bin:/bin', IDEA_ROOM_PORT: String(port), IDEA_ROOM_DATA: path.join(dir, 'data'), IDEA_ROOM_FIRST: path.join(dir, 'none'), IDEA_ROOM_QUIET: '1' } });
  return { child, dir, url: `http://127.0.0.1:${port}` };
}

/* ---------- pictures for the site: hero, room, team, chart, card, code, build, build-narrow (the build diff at phone width), report, map, panes, people, themes, ember. Headless Chrome over CDP, no new dependency. ---------- */
const sleep = ms => new Promise(yes => setTimeout(yes, ms));
// Under 64000: the server also listens on port+1000 for project previews, and a random high port can overflow that.
const freePort = async () => { for (;;) { const port = await new Promise(yes => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => yes(port)); }); }); if (port < 64000) return port; } }
const run = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: 'utf8' }); if (r.error || r.status !== 0) throw new Error(`${cmd} failed: ${r.stderr || r.error}`); };
function chromeCandidates() {
  const out = [process.env.CHROME_BIN, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', 'google-chrome', 'chromium'].filter(Boolean);
  const walk = (d, depth) => { if (depth > 5) return; let ents = []; try { ents = readdirSync(d, { withFileTypes: true }); } catch { return; } for (const e of ents) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p, depth + 1); else if (['Google Chrome for Testing', 'chrome-headless-shell', 'Chromium'].includes(e.name)) out.push(p); } };
  walk(path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright'), 0);
  return [...new Set(out)];
}
async function launchChrome(profile) {
  for (const bin of chromeCandidates()) {
    const child = spawn(bin, [...(bin.includes('headless') ? [] : ['--headless=new']), '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1440,900', 'about:blank'], { stdio: ['ignore', 'pipe', 'pipe'] });
    try {
      const wsUrl = await new Promise((yes, no) => { const t = setTimeout(() => no(new Error('no DevTools line')), 9000); child.stderr.on('data', d => { const m = String(d).match(/DevTools listening on (ws:\/\/\S+)/); if (m) { clearTimeout(t); yes(m[1]); } }); child.once('error', e => { clearTimeout(t); no(e); }); child.once('exit', () => { clearTimeout(t); no(new Error('browser exited')); }); });
      return { child, wsUrl };
    } catch { child.kill('SIGKILL'); }
  }
  throw new Error('no headless Chrome found (set CHROME_BIN)');
}
async function cdpConnect(url) {
  const ws = new WebSocket(url);
  await new Promise((yes, no) => { ws.addEventListener('open', yes, { once: true }); ws.addEventListener('error', no, { once: true }); });
  let seq = 0; const pending = new Map();
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.no(new Error(m.error.message)) : p.yes(m.result); } else if (m.method === 'Runtime.exceptionThrown') console.error('page:', m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text); });
  const send = (method, params = {}, sessionId) => new Promise((yes, no) => { const id = ++seq; pending.set(id, { yes, no }); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  return { ws, send };
}
export async function shots(write = false) {
  const root = path.join(import.meta.dirname, '../..');
  if (!existsSync(path.join(root, 'public', 'vendor', 'visual.js'))) { console.log('building the visuals the pictures need'); run(process.execPath, [path.join(root, 'visual', 'build.mjs')]); }
  const port = await freePort(), { child: server, dir, url } = await start(port);
  // A proof run must prove the captures, never rewrite the tracked pictures from whatever copy it happens to run in.
  const SHOTS = write ? path.join(import.meta.dirname, '..', 'shots') : await mkdtemp(path.join(os.tmpdir(), 'huddl-shots-')), RAW = path.join(SHOTS, 'raw');
  console.log(`captures go to ${SHOTS}${write ? '' : ' (temp; --shots --write replaces site/shots)'}`);
  await mkdir(RAW, { recursive: true });
  const profile = await mkdtemp(path.join(os.tmpdir(), 'huddl-chrome-'));
  let chrome = null, ws = null, graceful = null;
  try {
    for (let i = 0; i < 40; i++) { try { if ((await fetch(`${url}/`)).ok) break; } catch {} await sleep(300); }
    const up = await launchChrome(profile); chrome = up.child;
    const { send, ws: socket } = await cdpConnect(up.wsUrl); ws = socket;
    graceful = () => send('Browser.close');
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const S = (m, p) => send(m, p, sessionId);
    await S('Page.enable'); await S('Runtime.enable');
    await S('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false });
    await S('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
    const ev = async expr => { const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
    const wait = async (expr, label, ms = 25000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await ev(expr)) return; } catch {} await sleep(300); } throw new Error(`timed out waiting for ${label}`); };
    const nav = async () => { await S('Page.navigate', { url: `${url}/` }); await wait(`document.readyState === 'complete'`, 'page load'); };
    const snap = async name => { const r = await S('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); await writeFile(path.join(RAW, name), Buffer.from(r.data, 'base64')); };
    const msgs = `document.querySelectorAll('#list .msg').length > 5`;
    const setSide = async on => { const now = await ev(`document.getElementById('side').getBoundingClientRect().width > 10`); if (now !== on) { await ev(`document.querySelector('[data-do="side"]')?.click()`); await sleep(500); } };
    const setPanel = async on => { const now = await ev(`document.getElementById('room').getBoundingClientRect().width > 10`); if (now !== on) { await ev(`document.getElementById('panelBtn').click()`); await sleep(500); } };
    const setTab = async v => { await ev(`document.querySelector('[data-v="${v}"]')?.click()`); await sleep(600); };
    const feedTop = async () => { await ev(`document.getElementById('feed').scrollTop = 0`); await sleep(400); };
    const openThread = async frag => { const hit = await ev(`(() => { const b = [...document.querySelectorAll('#threads button')].find(b => b.textContent.includes('${frag}')); if (b) b.click(); return !!b; })()`); if (!hit) throw new Error(`thread row not found: ${frag}`); await sleep(900); };
    await nav(); await wait(msgs, 'main thread messages');
    await ev(`localStorage.theme = 'dark'; localStorage.setItem('look:art', 'crosslight'); localStorage.setItem('look:panes', 'on'); localStorage.setItem('look:strength', '100')`);
    await nav(); await wait(msgs, 'main thread in the dark');
    await wait(`document.documentElement.dataset.art === 'crosslight'`, 'crosslight artwork applied');
    await sleep(900);
    await openThread('Offline mode');
    await wait(msgs, 'main thread opened'); await sleep(500);
    // hero and room: crosslight artwork, frosted panes, the map where the board used to be
    await setPanel(true); await setTab('map');
    await wait(`document.querySelector('#map svg') || document.querySelector('#map canvas')`, 'map panel');
    await sleep(1100);
    await wait(`document.querySelector('.mp-sum')?.textContent.includes('of 4 done')`, 'map shows the work, not nobody at work');
    await setSide(false); await feedTop();
    await wait(`document.querySelectorAll('.takes .msg').length >= 4`, 'first-answer tiles');
    await snap('hero.png');
    await setSide(true); await feedTop(); await sleep(300);
    await snap('room.png');
    // chart: Claude's answer with the bars, given a little more time to draw
    await ev(`document.querySelector('.msg[data-n="6"]')?.scrollIntoView({ block: 'start' })`);
    await sleep(1600);
    const rects = await ev(`document.querySelectorAll('.msg[data-n="6"] svg rect').length`);
    const drawn = await ev(`document.querySelector('.msg[data-n="6"]')?.textContent.includes('How big is each step') && !document.querySelector('.msg[data-n="6"]')?.textContent.includes('could not be shown')`);
    console.log('chart rects', rects);
    if (!drawn || !(rects >= 3)) throw new Error(`chart did not draw (rects ${rects})`);
    await snap('chart.png');
    // card: the question only the user could settle
    await ev(`document.querySelector('.msg[data-n="8"]')?.scrollIntoView({ block: 'center' })`);
    await sleep(700);
    if (!await ev(`document.querySelector('.msg[data-n="8"]')?.textContent.includes('What matters more')`)) throw new Error('question card missing');
    await snap('card.png');
    // build: the trace story under Codex's message, opened to the file change and its diff
    await wait(`[...document.querySelectorAll('.tr-head')].some(b => /changed/i.test(b.textContent))`, 'build trace head');
    await ev(`(() => { const b = [...document.querySelectorAll('.tr-head')].find(b => /changed/i.test(b.textContent)); b.scrollIntoView({ block: 'center' }); b.click(); return true; })()`);
    await wait(`document.querySelector('[data-act="f11e0a01"]')`, 'build steps');
    await ev(`document.querySelector('[data-act="f11e0a01"] summary').click()`);
    await wait(`document.querySelectorAll('[data-act="f11e0a01"] .diff .l-in').length >= 5 && document.querySelectorAll('[data-act="f11e0a01"] .diff .l-out').length >= 2`, 'expanded diff');
    if (!await ev(`!!document.querySelector('[data-act="f11e0a02"]')`)) throw new Error('the test run step is missing');
    await ev(`document.querySelector('[data-act="f11e0a01"]')?.closest('.trace')?.querySelector('.tr-head')?.scrollIntoView({ block: 'start' })`);
    // The steps box caps its height and folds the test row away; open it for this picture so header, diff, Undo and 14 passed are in one frame.
    await ev(`document.querySelectorAll('.tr-steps').forEach(s => { s.style.maxHeight = 'none'; s.style.overflow = 'visible'; })`);
    await wait(`(() => { const t = document.querySelector('[data-act="f11e0a02"]'), s = t?.closest('.tr-steps'); if (!t || !s) return false; const a = t.getBoundingClientRect(), b = s.getBoundingClientRect(); return t.textContent.includes('14 passed') && a.bottom <= b.bottom + 2 && a.top >= b.top; })()`, 'test step inside the steps box');
    await sleep(700); await snap('build.png');
    await ev(`document.querySelectorAll('.tr-steps').forEach(s => { s.style.maxHeight = ''; s.style.overflow = ''; })`);
    // build-narrow: the same diff with the thread one phone wide, so its lines wrap inside the picture instead of being shrunk into it
    await S('Emulation.setDeviceMetricsOverride', { width: 400, height: 900, deviceScaleFactor: 2, mobile: false });
    await setSide(false); await setPanel(false); await sleep(500);
    await ev(`document.querySelector('[data-act="f11e0a01"]')?.closest('.trace')?.querySelector('.tr-head')?.scrollIntoView({ block: 'start' })`);
    await wait(`document.querySelectorAll('[data-act="f11e0a01"] .diff .l-in').length >= 5 && document.querySelector('[data-act="f11e0a01"] .diff')?.scrollWidth <= document.querySelector('[data-act="f11e0a01"] .diff')?.clientWidth + 2`, 'expanded diff wrapped at phone width');
    // The steps box caps its height and folds the test row away; open it for this picture so the Changed row stays at the top and 14 passed stays in frame.
    await ev(`document.querySelectorAll('.tr-steps').forEach(s => { s.style.maxHeight = 'none'; s.style.overflow = 'visible'; })`);
    await wait(`(() => { const t = document.querySelector('[data-act="f11e0a02"]'), s = t?.closest('.tr-steps'); if (!t || !s) return false; const a = t.getBoundingClientRect(), b = s.getBoundingClientRect(); return t.textContent.includes('14 passed') && a.bottom <= b.bottom + 2 && a.top >= b.top; })()`, 'test step inside the steps box at phone width');
    console.log('build-narrow test step:', await ev(`document.querySelector('[data-act="f11e0a02"]')?.textContent.trim().slice(0, 120)`));
    await sleep(700); await snap('build-narrow.png');
    await S('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false });
    await sleep(600);
    // team: six first answers, the wall of them, sidebar and panel out of the way
    await setPanel(false); await setSide(true);
    await openThread('Ship the launch');
    await wait(`document.querySelectorAll('.takes .msg').length >= 6`, 'six team tiles');
    await setSide(false); await feedTop(); await sleep(500);
    if (await ev(`(/could not answer|process stopped|ENOENT/).test(document.querySelector('#list')?.textContent ?? '')`)) throw new Error('a provider run was started in the team demo and failed into the feed');
    await snap('team.png');
    await setSide(true); await openThread('Offline mode');
    await wait(msgs, 'back to the main thread'); await setPanel(true);
    // code: the folder's own view, changes first and the diff review over it if it opens
    await setTab('code');
    await wait(`document.querySelectorAll('.chg').length >= 1`, 'code changes', 15000);
    await sleep(600); await snap('code.png');
    try {
      await ev(`document.querySelector('.chg button[data-do="review"][data-f="src/sync/push.ts"]')?.click()`);
      await wait(`document.getElementById('review').open && document.querySelector('#review .diffs')?.textContent.includes('queue.put')`, 'code review diff', 9000);
      await sleep(700); await snap('code.png');
    } catch (e) { console.log('code review kept the tab view:', e.message); }
    await ev(`document.getElementById('review').close()`).catch(() => {});
    await sleep(400);
    // report: the card Kimi handed over, opened as its own document
    await ev(`document.querySelector('.report button[data-do="report"]')?.click()`);
    await wait(`!document.getElementById('reader').hidden && document.querySelector('#reader article h1')?.textContent.includes('plan in full')`, 'report reader');
    const rows = await ev(`document.querySelectorAll('#reader article table tbody tr').length`);
    if (!(rows >= 3)) throw new Error(`report table missing (${rows} rows)`);
    await sleep(800); await snap('report.png');
    // panes: the same four threads saved side by side in the window, restored after a reload.
    // (localStorage.split is the app's own saved layout; the reload is what restore() reads.)
    await ev(`document.querySelector('[data-do="reportClose"]')?.click()`); await sleep(400);
    await setPanel(true); await setTab('map');
    const tree = { dir: 'col', kids: [{ dir: 'row', kids: [{ id: TID(0) }, { id: TID(1) }], size: [.5, .5] }, { dir: 'row', kids: [{ id: TID(4) }, { id: TID(5) }], size: [.5, .5] }], size: [.5, .5] };
    await ev(`localStorage.setItem('split', JSON.stringify({ tree: ${JSON.stringify(tree)}, focus: '${TID(0)}', full: false }))`);
    await nav();
    const panesUp = `(() => { const d = document.getElementById('deck'), f = [...document.querySelectorAll('#deck iframe')]; return d?.classList.contains('up') && f.length >= 4 && f.every(x => { try { return x.contentDocument.querySelectorAll('.msg').length >= 2; } catch { return false; } }); })()`;
    try { await wait(panesUp, 'four panes'); }
    catch (e) {
      // Under load one iframe can stay empty, so the deck never comes up. Reload only those, then wait again.
      const counts = await ev(`[...document.querySelectorAll('#deck iframe')].map(x => { try { return x.contentDocument.querySelectorAll('.msg').length; } catch { return -1; } })`).catch(() => []);
      console.log('four panes', counts);
      await ev(`[...document.querySelectorAll('#deck iframe')].forEach(x => { try { if ((x.contentDocument?.querySelectorAll('.msg').length ?? 0) < 2) x.contentWindow.location.reload(); } catch { x.src = x.src; } })`);
      await wait(panesUp, 'four panes');
    }
    await sleep(1200);
    await ev(`[...document.querySelectorAll('#deck iframe')].forEach(x => { try { const d = x.contentDocument, feed = d.getElementById('feed'); if (!feed) return; const top = feed.getBoundingClientRect().top; const m = [...d.querySelectorAll('#list .msg')].find(e => e.getBoundingClientRect().bottom > top + 4); if (m) { m.scrollIntoView({ block: 'start' }); feed.scrollTop -= 10; } } catch {} })`);
    await sleep(500);
    if (await ev(`(() => { const bad = /could not answer|process stopped|ENOENT/; const lists = [document.querySelector('#list'), ...[...document.querySelectorAll('#deck iframe')].map(x => { try { return x.contentDocument.querySelector('#list'); } catch { return null; } })]; return lists.some(el => bad.test(el?.textContent ?? '')); })()`)) throw new Error('a provider run was started in the demo and failed into a pane');
    await snap('panes.png');
    // map, people, themes and ember: the panels and the picker, in the same clothes
    await ev(`localStorage.removeItem('split')`);
    await nav(); await wait(msgs, 'main thread after the deck'); await sleep(600);
    await setSide(true); await setPanel(true); await setTab('map');
    await wait(`document.querySelector('#map svg') || document.querySelector('#map canvas')`, 'map panel again');
    await sleep(1100);
    if (await ev(`(/could not answer|process stopped|ENOENT/).test(document.querySelector('#list')?.textContent ?? '')`)) throw new Error('a provider run was started in the demo and failed into the feed');
    await snap('map.png');
    // Under load a redrawn tab bar can swallow the first click, so re-click the tab until the panel draws.
    for (let attempt = 0; ; attempt++) {
      await setTab('people');
      try { await wait(`(() => { const t = document.querySelector('#people')?.textContent ?? ''; return t.includes('GPT-6.3 Astra') || t.includes('gpt-6.3-astra'); })()`, 'people panel', 10000); break; }
      catch (e) { if (attempt >= 2) throw e; await sleep(1000); }
    }
    await sleep(500); await snap('people.png');
    await ev(`document.querySelector('[data-do="settings"]')?.click()`);
    await wait(`!document.getElementById('settings').hidden`, 'settings open');
    console.log('settings buttons:', await ev(`[...document.querySelectorAll('#settings button')].map(b => b.textContent.trim()).filter(Boolean).join(' | ').slice(0, 300)`));
    await ev(`[...document.querySelectorAll('#settings button')].find(b => b.textContent.trim() === 'Appearance')?.click()`);
    await sleep(1000);
    if (!await ev(`document.getElementById('settings').textContent.includes('Undertow')`)) throw new Error('appearance page (theme tiles) not shown');
    await snap('themes.png');
    await ev(`document.getElementById('settings').hidden = true`);
    await ev(`localStorage.setItem('look:art', 'ember')`);
    await nav(); await wait(msgs, 'main thread in ember');
    await wait(`document.documentElement.dataset.art === 'ember'`, 'ember artwork applied');
    await sleep(800);
    await setPanel(true); await setTab('map'); await feedTop(); await snap('ember.png');
  } finally {
    // Close the browser properly first: killing it mid-write leaves helper processes holding the profile, and rm then loses the race (ENOTEMPTY). Cleanup must never fail a good capture.
    try { await graceful?.(); } catch {}
    await sleep(600);
    try { ws?.close(); } catch {}
    chrome?.kill('SIGKILL'); server.kill('SIGKILL');
    if (chrome) await Promise.race([new Promise(yes => chrome.once('exit', yes)), sleep(3000)]);
    for (const d of [profile, dir]) { try { await rm(d, { recursive: true, force: true, maxRetries: 6, retryDelay: 300 }); } catch (e) { console.log(`cleanup left ${d}: ${e.code || e.message}`); } }
  }
  const cwebp = ['/opt/homebrew/bin/cwebp', 'cwebp', '/usr/local/bin/cwebp'].find(c => c.startsWith('/') ? existsSync(c) : true);
  for (const name of ['hero', 'room', 'team', 'chart', 'card', 'code', 'build', 'build-narrow', 'report', 'map', 'panes', 'people', 'themes', 'ember']) {
    const png = path.join(RAW, `${name}.png`), webp = path.join(SHOTS, `${name}.webp`);
    try { run(cwebp, ['-quiet', '-q', '82', png, '-o', webp]); } catch (e) { console.error(`${name}: ${e.message}`); run('ffmpeg', ['-y', '-v', 'error', '-i', png, '-c:v', 'libwebp', '-quality', '82', webp]); }
    const size = (await stat(webp)).size;
    if (size <= 40000) throw new Error(`${name}.webp is only ${size} bytes`);
    console.log(`${name}.webp ${size} bytes`);
  }
  if (!write) { try { await rm(SHOTS, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 }); } catch (e) { console.log(`cleanup left ${SHOTS}: ${e.code || e.message}`); } }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv[2] === '--shots') { try { await shots(process.argv.includes('--write')); console.log('shots done'); process.exit(0); } catch (e) { console.error(e); process.exit(1); } }
  else { const { url, dir } = await start(+(process.argv[2] || 4791)); console.log(`Demo Huddl at ${url} (data in ${dir})`); }
}
