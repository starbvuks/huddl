// Who has which part of what was asked, what they do right now and how far they are. All of it is worked out from the jobs and the steps that are there anyway: nobody is ever asked to write a status for it.
import { brief, time } from './steps.js';
export const LIVE = ['open', 'doing', 'check', 'paused'];
const NAMES = l => (l.length < 3 ? l.join(' and ') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`),
  whose = n => (/s$/i.test(n) ? `${n}'` : `${n}'s`),
  flat = s =>
    String(s ?? '')
      .replace(/\s+/g, ' ')
      .trim(),
  stop = s => flat(s).replace(/[.\s]+$/, '');
const cut = (s, n) => (s.length > n ? `${s.slice(0, n).replace(/\s+\S*$/, '')}…` : s),
  at = v => (v ? +new Date(v) || 0 : 0);

/* ---------- which message a job belongs to ---------- */
// Seen from one thread: the number of the user's message that started the job, or null when it has none there. A card the user wrote on the board stands for itself.
export function requestOf(j, { messages, jobs, here }, seen = []) {
  if (j.added) return null;
  const mine = !j.room || j.room === here,
    asks = asksOf(messages);
  const gone = j.room && !mine && asks.findLast(m => m.room === j.room);
  if (gone) return gone.n;
  if (mine && j.n) return j.n;
  if (mine && j.look && j.asked) return j.asked;
  const on = jobs.find(x => x.id === (j.of ?? j.late));
  if (on && !seen.includes(on.id)) return requestOf(on, { messages, jobs, here }, [...seen, j.id]);
  return asks.findLast(m => at(m.at) <= at(j.made))?.n ?? null;
}
// All requests that became work, in order: the number of the message, and its jobs. Inside a room only what is made there counts.
// What they brought in from elsewhere is no request by itself (m.brought, src/brought.mjs).
export const asksOf = messages => messages.filter(m => m.from === 'user' && !m.reply?.values && !m.brought); // looked through once for all jobs, not once for each
export function requests({ messages, jobs, here, inside }) {
  const out = new Map();
  messages = asksOf(messages);
  for (const j of jobs) {
    if (inside && j.room !== here) continue;
    const n = requestOf(j, { messages, jobs, here });
    if (n === null) continue;
    if (!out.has(n)) out.set(n, []);
    out.get(n).push(j);
  }
  return out;
}

/* ---------- in plain words ---------- */
const SHELL = [
  [/\b(test|tests|pytest|vitest|jest|xctest|playwright)\b/i, 'Running the tests'],
  [/\bgit\b[^|;&]*\bcommit\b/, 'Saving the work'],
  [/\bgit\b[^|;&]*\b(merge|rebase|cherry-pick|pull)\b/, 'Bringing it together with the rest'],
  [/\bgit\b[^|;&]*\b(push|fetch)\b/, 'Syncing the work'],
  [/^\s*git\b/, 'Looking at what changed'],
  [/\b(install|npm(\.cmd)? ci|pod install)\b/, 'Installing what it needs'],
  [/\b(build|make|xcodebuild|msbuild|tsc|webpack|vite build|cargo)\b/, 'Building it'],
  [/^\s*(curl|wget|http|iwr|irm|Invoke-WebRequest|Invoke-RestMethod|Test-NetConnection)\b/i, 'Trying the address'],
  [/\b(npm(\.cmd)? (run )?(start|dev)|serve|vite)\b|^\s*Start-Process\b/, 'Starting it'],
  [/^\s*(rg|grep|find|ls|cat|sed|head|tail|wc|awk|tree|pwd|stat|du)\b/, 'Looking through the files'],
  [
    /^\s*(Get-(ChildItem|Content|Item|Location|FileHash)|Select-String|Test-Path|Resolve-Path|gci|gc|sls|dir|type|findstr)\b/i,
    'Looking through the files',
  ],
  [/^\s*(for|while|until|sleep|Start-Sleep|timeout \/t)\b/i, 'Waiting for something to finish'],
];
const RUNS =
  /^\s*(?:(?:node|python3?|py|ruby|bash|sh|zsh|deno|bun|swift)(?:\.exe)?\s+(?:-\S+\s+)*|(?:powershell|pwsh)(?:\.exe)?\s.*?-File\s+|&\s+|(?=\.\\))["']?([\w.:\\/@-]+\.\w+)/i;
// What a command does, for somebody who does not read commands. Their own reason comes first.
export function command(title, why) {
  const own = stop(why);
  if (own && own.length <= 110) return own;
  const c = brief(title),
    hit = SHELL.find(([r]) => r.test(c));
  return hit ? hit[1] : RUNS.test(c) ? `Running ${c.match(RUNS)[1].split(/[\\/]/).pop()}` : 'Running a command';
}
const last = t => flat(t).split(/[\\/]/).pop() || flat(t),
  NOW = {
    read: t => `Reading ${last(t)}`,
    see: t => `Looking at ${last(t)}`,
    page: t => `Reading ${flat(t).split(/[/?#]/)[0]}`,
    search: t => `Looking up ${flat(t)}`,
    skill: t => `Using the skill ${flat(t)}`,
    canvas: t => `Working on ${flat(t)}`,
    picture: () => 'Making a picture',
    mac: () => 'Using your Mac',
    device: t => flat(t) || 'Using a device',
    tool: t => `Using ${last(t)}`,
    past: () => 'Looking through past chats',
    browser: () => 'Trying it in the browser',
  };
export const HOME = /^(localhost|127\.0\.0\.1|\[::1\])(?=[:/]|$)/i;
// A step of the trace, as something that is going on.
export function doing(s) {
  if (!s) return '';
  if (s.k === 'file') return `${s.fresh ? 'Writing' : 'Changing'} ${last(s.t)}`;
  if (s.k === 'run') return command(s.t, s.why);
  if (s.k === 'page' && HOME.test(s.t)) return 'Looking at the running page';
  return cut(NOW[s.k]?.(s.t) ?? 'Working', 120);
}
// v: { busy, state, held, error, step } as the page knows it at this moment.
export function now(v, stopped) {
  if (v?.held) return 'Waits for your OK';
  if (v?.error) return 'Ran into a problem';
  if (v?.waits) return command(v.waits.what, v.waits.why);
  if (!v?.busy) return stopped ? 'Stopped' : 'Not on it right now';
  if (v.state === 'writing') return 'Writing';
  if (v.step?.queued) return 'Waits until the computer is free for it';
  return doing(v.step) || (v.state === 'reading' ? 'Reading' : 'Thinking');
}

/* ---------- time ---------- */
const mins = ms => Math.max(1, Math.round(ms / 60_000)),
  long = m => time(m * 60_000);
// How far, held against what they said themselves. Without that there is only how long it has been.
export function far(ms, said) {
  if (!(ms >= 0)) return { text: '' };
  const m = mins(ms);
  if (!said) return { text: ms < 60_000 ? 'just begun' : long(m) };
  return m > said
    ? { text: `${long(m)}, said ${said < 60 ? said : long(said)}`, part: 1, over: true }
    : { text: `${m < 60 && said < 60 ? m : long(m)} of ${long(said)}`, part: Math.min(1, ms / 60_000 / said) };
}
export const first = (text, most = 220) => {
  const t = flat(
      String(text ?? '')
        .replace(/```[\s\S]*?(```|$)/g, ' ')
        .replace(/^#+\s+/gm, '')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/\*\*|`/g, ''),
    ),
    end = t.match(/^.+?[.!?…](?=\s+(?:["“(]?[\p{Lu}\d@#-])|$)/u)?.[0] ?? t;
  return cut(end, most);
};

/* ---------- one part ---------- */
// What Huddl itself is at before a part goes in, so that these minutes are not a silence.
const went = ms => (ms < 60_000 ? 'just now' : `for ${long(mins(ms))}`),
  tries = t =>
    !t
      ? 'Huddl tries it before it goes in'
      : !t.runs
        ? 'Waits for another build to finish, then Huddl tries it'
        : t.title
          ? `Huddl makes sure “${cut(flat(t.title), 60)}” still works`
          : 'Finished. Huddl runs its test, then it goes in';
const SIDE = {
  tests: w => `The tests for ${whose(w)} part`,
  pair: w => `Thinks ahead for ${w}`,
  near: w => `Tries ${whose(w)} part while it is made`,
  ask: () => 'Tries the whole against what you asked',
  seams: () => 'Reads the whole for what could break',
};
export const title = j =>
  j.look
    ? (SIDE[j.tests ? 'tests' : j.pair ? 'pair' : j.look] ?? (() => j.title))(j.whose ?? 'the others')
    : flat(j.title);
export const waitsFor = (j, jobs) =>
  [j.after ?? []]
    .flat()
    .map(id => jobs.find(x => x.id === id))
    .filter(x => x && LIVE.includes(x.state));
// whyTo: whom the reason is about; for anybody else it says nothing. c: { jobs, name(soul), now(soul, job), T, stopped }. What a row says: whose it is, what, what happens now, why it is theirs, how far.
export function rowOf(j, c) {
  const who = j.by ?? (j.for && c.name(j.for) ? j.for : null),
    eye = j.state === 'check' && !j.proving ? j.checker : null,
    base = {
      id: j.id,
      who,
      eye,
      name: who ? (c.name(who) ?? 'Someone') : '',
      title: title(j),
      why: j.whyTo && j.whyTo !== who ? '' : stop(j.why),
      did: '',
      time: '',
      part: null,
      over: false,
    },
    spent = j.began ? c.T - at(j.began) : NaN;
  if (j.state === 'done')
    return {
      ...base,
      kind: 'done',
      says: first(j.result, 160),
      time: at(j.landed) && at(j.began) ? long(mins(at(j.landed) - at(j.began))) : '',
    };
  if (j.state === 'paused' || (j.state === 'open' && j.paused))
    return { ...base, kind: 'paused', says: j.pauseReason ? `On hold: ${stop(j.pauseReason)}` : 'On hold' };
  if (j.state === 'open') {
    const l = waitsFor(j, c.jobs),
      names = [...new Set(l.map(x => x.by && c.name(x.by)))];
    if (l.length)
      return {
        ...base,
        kind: 'next',
        waits: l.map(x => x.id),
        says:
          names.every(Boolean) && names.length < 4
            ? `Waits for ${NAMES(names)}`
            : l.length > 1
              ? `Waits for ${l.length} others`
              : `Waits for “${cut(title(l[0]), 60)}”`,
      };
    return { ...base, kind: 'next', says: who ? 'Up next' : 'Whoever is free' };
  }
  const t = far(spent, j.minutes),
    v = c.now(who, j);
  if (j.state === 'check') {
    const e = eye && c.now(eye, j),
      sees = e?.busy && !e.held ? now(e) : '';
    return {
      ...base,
      kind: 'check',
      says: j.proving
        ? tries(j.trying)
        : `${c.name(eye) ?? 'Someone'} checks it${sees && !['Thinking', 'Writing', 'Reading'].includes(sees) ? `: ${sees[0].toLowerCase()}${sees.slice(1)}` : ''}`,
      did: c.did?.(j) ?? '',
      time: at(j.trying?.at) ? went(c.T - at(j.trying.at)) : '',
    };
  }
  return {
    ...base,
    did: c.did?.(j) ?? '',
    voice: j.voice?.at(-1)?.text ?? '',
    kind: v?.held ? 'you' : 'doing',
    busy: !!v?.busy,
    says: `${now(v, c.stopped)}${j.rounds ? ', second round' : ''}`,
    time: t.text,
    part: t.part ?? null,
    over: !!t.over,
  };
}

/* ---------- the card ---------- */
const FEW = 3,
  COMES = 4,
  order = (a, b) => (a.rank ?? 1e6) - (b.rank ?? 1e6) || at(a.made) - at(b.made);
// Everything one request became. Finished parts first, then what is being made, then what comes: a part moves once, when it is through.
export function cardOf(list, c) {
  const parts = list.filter(j => !j.look && !['dropped', 'offered'].includes(j.state)),
    side = list.filter(j => j.look && j.state === 'doing');
  if (!parts.length) return null;
  const of = k => parts.filter(j => k.includes(j.state)),
    row = j => rowOf(j, c);
  const done = of(['done']).sort((a, b) => at(a.landed ?? a.at) - at(b.landed ?? b.at)),
    on = [...of(['doing', 'check']), ...side].sort((a, b) => at(a.began) - at(b.began)),
    next = [...of(['paused']), ...of(['open']).sort(order)],
    n = parts.length,
    all = done.length === n,
    last = all && c.closing && !side.length,
    over = all && !side.length && !last;
  // What only waits is on the board in full; here the first few say enough.
  const soon = next.length > COMES + 1 ? next.slice(0, COMES) : next,
    rows = [
      ...on.map(row),
      ...(last
        ? [
            {
              id: 'closing',
              kind: 'closing',
              who: c.closing,
              name: c.name(c.closing) ?? '',
              title: 'Puts it together and tells you',
              says: now(c.now(c.closing)),
              why: '',
              time: '',
              part: null,
            },
          ]
        : []),
      ...soon.map(row),
    ],
    people = [
      ...new Set(
        rows.flatMap(r => (r.busy || r.kind === 'closing' ? [r.who] : r.kind === 'check' && r.eye ? [r.eye] : [])),
      ),
    ].filter(Boolean);
  const begun = Math.min(...parts.map(j => at(j.began) || Infinity)),
    ended = Math.max(...done.map(j => at(j.landed ?? j.at)), 0),
    took = over && begun < ended ? long(mins(ended - begun)) : '',
    makers = [...new Set(done.map(j => j.by))].filter(Boolean);
  const head = over
    ? n > 1
      ? n > 2
        ? `All ${n} parts are in`
        : 'Both parts are in'
      : `${c.name(makers[0]) ?? 'Someone'} did this`
    : [
        c.stopped ? 'Stopped' : people.length ? `${people.length} at work` : '',
        n > 1 ? `${done.length} of ${n} parts in` : '',
      ]
        .filter(Boolean)
        .join(', ');
  return {
    over,
    n,
    inn: done.length,
    head: head && head[0].toUpperCase() + head.slice(1),
    took,
    rows,
    later: next.length - soon.length,
    done: done.map(row),
    folded: done.length > FEW,
    going: !over && !c.stopped && rows.some(r => ['doing', 'check', 'closing', 'you'].includes(r.kind)),
    makers,
    people,
    ids: parts.map(j => j.id),
  };
}

// The message that tells the user what came of it: the first one that stands in full after the last part was in, from whoever led if they said something, or else from anyone.
export function resultOf({ messages, n, landed, lead, real }) {
  const i = messages.findIndex(m => m.n === n),
    rest = messages.slice(i + 1),
    end = rest.findIndex(m => m.from === 'user' && !m.reply?.values),
    l = (end < 0 ? rest : rest.slice(0, end)).filter(m => m.from !== 'user' && at(m.at) >= landed && real(m));
  return (l.find(m => m.from === lead) ?? l[0])?.n ?? null;
}
