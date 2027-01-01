// Everything the user asked for in a project, and what became of it. Nobody keeps this list: it is their own messages, next to
// the work that came of each, the checks that still hold for it, and what it changed.
import { asksOf, requestOf } from '../public/parts.js';
import { withOld } from './brought.mjs';
import { goesOn, nods } from './floor.mjs';
import { clean } from './text.mjs';
import { changed } from './why.mjs';

const LONG = 600,
  time = v => Date.parse(v ?? '') || 0,
  // What only serves the work itself: somebody who looks at the whole, one who writes the tests, a second try at the same thing.
  own = j => !j.look && !j.beside && !j.bet && !['dropped', 'offered'].includes(j.state);

/**
 * @param {{ messages: any[], jobs: any[], here: string, proofs?: any[] }} o proofs: what was shown to work, and whether it still does
 * talk: no work came of it, it was only answered. before: from a conversation that was brought in, and not looked at here yet
 * @returns {{ n: number, text: string, at: string, state: 'there' | 'broken' | 'doing' | 'waiting' | 'leaving' | 'gone' | 'before' | 'talk', when: string, jobs: any[] }[]} the newest first
 */
export function asked({ messages, jobs, here, proofs = [] }) {
  const asks = asksOf(withOld(messages)),
    by = new Map(asks.map(m => [m.n, []]));
  for (const j of jobs.filter(own)) {
    // A piece nobody had thought of can rest on several things they said.
    const picked = j.added && /^#(\d+): /.exec(j.words ?? '')?.[1]; // they had this made out of something they had said
    for (const n of picked
      ? [+picked]
      : [...(j.ahead?.said ?? [requestOf(j, { messages: asks, jobs, here })]), ...(j.also ?? [])])
      by.get(n)?.push(j);
  }
  // What they asked to have taken out again: the words of that work say which message it was about.
  const back = new Map(
    jobs
      .filter(j => j.added && own(j))
      .map(j => [
        +(/^The user does not want this any more\. They had asked for it in #(\d+):/.exec(j.words ?? '')?.[1] ?? 0),
        j.state,
      ]),
  );
  const off = new Map(proofs.filter(p => p.state === 'broken').map(p => [p.id, p.breaks?.at(-1)?.title ?? '']));
  return asks
    .filter(m => by.get(m.n).length || (m.text?.trim() && !nods(m.text) && !goesOn(m.text)))
    .map(m => {
      const l = by.get(m.n).sort((a, b) => time(a.made) - time(b.made)),
        is = f => l.some(f);
      return {
        n: m.n,
        text: clean(m.text, LONG),
        at: m.at,
        // Said before it was brought in here: where, and what came of it there.
        ...(m.old ? { old: { ...m.old, came: m.came, files: m.files?.length ?? 0 } } : {}),
        state: back.has(m.n)
          ? back.get(m.n) === 'done'
            ? 'gone'
            : 'leaving'
          : is(j => off.has(j.id))
            ? 'broken'
            : is(j => ['doing', 'check'].includes(j.state))
              ? 'doing'
              : is(j => j.state !== 'done')
                ? 'waiting'
                : l.length
                  ? 'there'
                  : m.old
                    ? 'before'
                    : 'talk',
        when: l.reduce((a, j) => (time(j.landed) > time(a) ? j.landed : a), ''),
        jobs: l.map(j => ({
          id: j.id,
          title: j.title,
          state: off.has(j.id) ? 'broken' : j.state,
          by: j.by ?? j.for ?? null,
          ...(j.landed ? { at: j.landed } : {}),
          ...(j.commit ? { commit: j.commit } : {}),
          ...(off.get(j.id) ? { since: off.get(j.id) } : {}),
          ...(proofs.some(p => p.id === j.id && p.state === 'works') ? { holds: true } : {}),
          ...(j.ahead?.missing ? { missing: j.ahead.missing } : {}),
        })),
      };
    })
    .reverse();
}
/** The files one piece of work changed. */
export function filesOf(git, jobs, id) {
  const j = jobs.find(x => x.id === id);
  if (!j?.commit) return Promise.resolve([]);
  // Work from before Huddl kept where the project was: what came in right before this.
  const before = jobs
    .filter(x => x.commit && x.commit !== j.commit && x.home === j.home && time(x.landed) < time(j.landed))
    .sort((a, b) => time(b.landed) - time(a.landed))[0];
  return changed(git, j, before?.commit);
}
/** What somebody is told who takes a thing out again that the user had asked for. */
export function takeBack({ n, text, jobs }) {
  const in_ = jobs.filter(j => j.commit);
  return `The user does not want this any more. They had asked for it in #${n}: ${clean(text, 300)}
What came of it: ${jobs.map(j => `"${j.title}"${j.commit ? ` (commit ${j.commit})` : ''}`).join(', ')}.
Take exactly that out of the project, so that it is as if it had never been asked for${in_.length ? '. git show on these commits says what it was, and what came in with a merge is not all of this' : ''}. Whatever was built since stays and keeps working: where it uses something of this, keep that part. No history is rewritten, this is a change like any other. Say in one line what is gone, and what you had to keep because something else needs it.`;
}
