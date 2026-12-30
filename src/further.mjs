// What was asked for is finished. Now somebody who did not build it takes it one step further than anybody would have asked for, and really makes it.
// It stays in a copy of its own. The user sees it working and says take it or leave it, so a daring idea costs them one look and can break nothing.
import { soul } from './rooms.mjs';
import { clean } from './text.mjs';
const MINUTES = 15,
  WORTH_MS = 6 * 60_000,
  PARTS = 3,
  DAY_MS = 24 * 3600_000;
const took = j => Math.max(0, Date.parse(j.landed) - Date.parse(j.began ?? j.made)) || 0;
export class Further {
  constructor({ work, minutes = MINUTES, worthMs = WORTH_MS }) {
    this.work = work;
    this.minutes = minutes;
    this.worthMs = worthMs;
  }
  // Only after real work on real code, once for each thing they asked for, and never on top of one they have not looked at yet.
  worth(t) {
    if (t.meta.further === false || t.meta.room || t.guest()) return null;
    const from = Date.parse(t.messages.findLast(m => m.from === 'user')?.at ?? 0),
      jobs = this.work.jobs(t);
    if (
      jobs.some(
        j =>
          j.bet && (Date.parse(j.made) >= from || (j.state === 'offered' && Date.now() - Date.parse(j.made) < DAY_MS)),
      )
    )
      return null;
    const made = jobs.filter(j => j.landed && j.commit && !j.look && !j.fix && Date.parse(j.landed) >= from);
    return made.length && (made.length >= PARTS || made.reduce((n, j) => n + took(j), 0) >= this.worthMs) ? made : null;
  }
  // The one who knows it least from the inside looks at it most like the user does.
  who(t, made) {
    const n = id => made.filter(j => j.by === soul(t, t.seat(id))).length;
    return (
      t
        .heard()
        .filter(id => this.work.idle(t, t.seat(id)))
        .sort((a, b) => n(a) - n(b))[0] ?? null
    );
  }
  go(t, asks) {
    const made = this.worth(t),
      id = made && this.who(t, made);
    if (!id) return false;
    const big = made.toSorted((a, b) => took(b) - took(a))[0];
    this.work.save(t, {
      id: crypto.randomUUID().slice(0, 4),
      title: `One step further: ${clean(big.title, 120)}`,
      state: 'open',
      by: null,
      for: soul(t, t.seat(id)),
      named: true,
      from: null,
      room: t.id,
      rounds: 0,
      bet: true,
      minutes: this.minutes,
      brief: this.brief(asks, made),
      made: new Date().toISOString(),
    });
    this.work.deal(t);
    return true;
  }
  brief(asks, made) {
    return [
      `What they asked for is finished and in their hands. This one is different: nobody asked for it, and it is allowed to be daring.`,
      asks.length && `What they asked for:\n${asks.map(m => `- ${clean(m.text, 500)}`).join('\n')}`,
      `What was made:\n${made
        .slice(-8)
        .map(j => `- ${clean(j.title, 160)}`)
        .join('\n')}`,
      `First use it, the way they will. Then ask yourself what somebody would build who had never seen how such things are done today: which step does not have to exist at all, what could it already know or do before they ask, what would they show to a friend. Write down three ideas in a line each and drop every one you have seen somewhere before, and every one that is only polish, a setting or one more item on a list.`,
      `Make the best one real, in your copy, small enough to work completely in ${MINUTES} minutes: one idea that works beats three that are hinted at. Keep to the rules of the project and to what the user has decided. Nothing that costs money, leaves this computer or cannot be undone.`,
      `Call it done like any other job, with a proof. It does not go into the project: the user decides. If you honestly find nothing that is worth a minute of their time, drop it and say so in why.`,
    ]
      .filter(Boolean)
      .join('\n\n');
  }
  // It works. Now they only have to look.
  offer(t, j, result) {
    this.work.save(t, {
      ...j,
      state: 'offered',
      result,
      proving: null,
      checker: null,
      offered: new Date().toISOString(),
    });
    return `It holds, and it is not in the project: it waits in ${j.copy?.path}, on ${j.copy?.branch}. Now show it to the user, in one short message: what they can do now that they could not before, in one sentence and without praise, and how it looks or behaves (a picture with share if there is anything to see, else one real example of what goes in and what comes out). End it with exactly this card:\n\`\`\`ask\n? Take this one step further?\n- Take it\n- Leave it\n\`\`\`\nIf they take it, use the tool work, action take, id ${j.id}: Huddl tries it with what came in meanwhile and brings it in. If they leave it, action drop, id ${j.id}.`;
  }
  // The two answers do what they say, at once and without anybody else being woken. Whatever else they write is a message like any other.
  answer(t, n, values) {
    const m = t.messages.find(m => m.n === n),
      said = [values].flat(3).map(String).join(' ').trim(),
      take = said === 'Take it';
    if (!m || (!take && said !== 'Leave it') || !this.theirs(t, m)) return null;
    const j = this.work.jobs(t).findLast(j => j.state === 'offered' && j.by === soul(t, t.seat(m.from))),
      go = async () => {
        if (!take) return this.work.tool(t, m.from, { action: 'drop', id: j.id, why: 'The user left it.' });
        try {
          const text = await this.work.tool(t, m.from, { action: 'take', id: j.id });
          t.whisper(
            m.from,
            `The user took "${j.title}", and Huddl took it up for you: ${text}\nTell them in one sentence where they have it now, once it is in. If it is still being tried or read, reply PASS.`,
          );
        } catch (e) {
          t.whisper(
            m.from,
            `The user took "${j.title}". It does not go in as it is, so it is your job again: ${e.message}`,
          );
        }
      };
    return { text: said, done: go().catch(e => console.error('One step further:', e.message)) };
  }
  // The card of an offer is no question the others have to get on without.
  theirs(t, m) {
    return this.work
      .jobs(t)
      .some(
        j =>
          j.state === 'offered' &&
          soul(t, t.seat(m.from)) === j.by &&
          Date.parse(m.at) >= Date.parse(j.offered) - 1000 &&
          /```ask\s*\?\s*Take this one step further/.test(m.text),
      );
  }
}
