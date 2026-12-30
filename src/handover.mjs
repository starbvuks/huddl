// Someone stays who they are and gets another model. What was said is in the chat, and what they did is in the records;
// what they had worked out and told nobody is only in the old model's memory. So it writes that down for the one who comes.
const NOTE_MS = 75_000,
  WARM_MS = 5 * 60_000,
  LONG = 6000;
export const ASK =
  words => `This comes from Huddl, not from the user, and how you were told to answer in the chat does not count for it. You are handing your seat to another model now. It keeps your name, your role, your jobs and your copy of the code, and it reads the chat itself. It cannot see anything you read, ran, tried or worked out unless you wrote it in the chat. What you do not write down now is lost. Use no tools. Nobody but the one who follows you reads this.
- What you are in the middle of, how far it is, and the very next step.
- Everything you found out that is not in the chat: how things hang together, exact files, commands, names and numbers, what looks wrong but is right.
- What you tried that did not work, and why.
- What you promised someone, and what the user wants from you in particular.
Leave out what the chat says already. Say so where you are not sure. At most ${words} words, plain text.`;
const AGAIN =
    'That was too short to go on from. The one who follows you starts with only the chat. Write down what you know from your work here that the chat does not say: files, commands, causes, open ends. If you truly did nothing here but talk, write: Nothing.',
  THIN = 25; // words
const cut = (s, n) => {
  s = String(s ?? '').trim();
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
};
// From what Huddl has seen itself. It costs nothing and is always there, also when the old model has nothing left to say it with.
export function records(t, id, jobs = []) {
  const mine = t.acts.filter(a => a.by === id && ['run', 'file'].includes(a.kind)),
    files = [...new Set(mine.filter(a => a.kind === 'file' && a.state === 'done').map(a => a.title))].slice(-25),
    ran = mine
      .filter(a => a.kind === 'run')
      .slice(-15)
      .map(
        a =>
          `- ${cut(a.title, 160)}${a.state === 'failed' ? ` (failed${a.result ? `: ${cut(a.result, 160)}` : ''})` : ''}`,
      );
  return [
    jobs.length &&
      `Your jobs: ${jobs.map(j => `"${j.title}"${j.copy?.path ? `, in the copy ${j.copy.path}` : ''}`).join('; ')}.`,
    files.length && `Files you changed last: ${files.join(', ')}.`,
    ran.length && `What you ran last:\n${ran.join('\n')}`,
  ]
    .filter(Boolean)
    .join('\n');
}
// Asked only where it is worth it: in the middle of something, or so soon after that it still has everything in front of it.
export const worth = ({ agent, busy, jobs, spent, quiet }) =>
  !agent.fresh && !spent && (busy || jobs.length > 0 || quiet < WARM_MS);
export async function written(agent, { ms = NOTE_MS, words = 500 } = {}) {
  let timer, late;
  const end = new Promise(r => {
      timer = setTimeout(() => {
        late = true;
        agent.abort();
        r('');
      }, ms);
    }),
    ask = q => Promise.race([agent.turn(q, () => {}).catch(() => ''), end]),
    size = t => t.trim().split(/\s+/).length;
  let said = (await ask(ASK(words))) ?? '';
  if (!late && !agent.fresh && size(said) < THIN) {
    const more = (await ask(AGAIN)) ?? '';
    if (size(more) > size(said)) said = more;
  }
  clearTimeout(timer);
  const text = cut(said, LONG);
  return size(text) < 4 ? '' : text;
}
export const letter = (was, note, seen, back) =>
  [
    back
      ? `You are back in your seat. ${was} had it in the meantime, under your name: what it said and did counts as yours. You remember what happened before that, so go on from where it left off, and look at a file again before you rely on what you remember of it.`
      : `You have just taken this seat over from ${was}. To everyone here you are the same person: same name, same role, same jobs. What stands under your name before now, you said. Go on from there, and do not start over or introduce yourself.`,
    note && `What ${was} left for you (its own words; check what you build on):\n<<<\n${note}\n>>>`,
    seen,
  ]
    .filter(Boolean)
    .join('\n\n');
