// How a product looks is one person's, like in a good studio. Handed out screen by screen it gets as many looks as there are people,
// each of them fine and the whole of it weak. So whatever the user judges by looking goes to the same one, as one piece of work, and the others build what is behind it.
import { soul } from './rooms.mjs';

// Who has the best eye when the user has not said who designs.
/** @type {[RegExp, number][]} */
const EYES = [
  [/claude\S*fable/i, 1],
  [/claude\S*opus/i, 0.9],
  [/claude/i, 0.8],
  [/gemini/i, 0.6],
  [/kimi/i, 0.55],
  [/gpt|codex/i, 0.5],
  [/grok/i, 0.4],
];
const eye = s => EYES.find(([r]) => r.test(`${s.provider}-${s.model}`))?.[1] ?? 0.2;

/** The seat that designs here, or null when there is nobody to choose between. `top` is the main chat, where the user chose. */
export function designer(t, top = t) {
  const all = t.meta.seats.filter(s => !s.muted && !s.ice && s.away !== 'left'),
    here = all.filter(s => t.run?.get(s.id)?.state !== 'error');
  if (all.length < 2 || !here.length) return null;
  return (
    here.find(s => top.meta.designer && soul(t, s) === top.meta.designer) ?? here.toSorted((a, b) => eye(b) - eye(a))[0]
  );
}

/** What several wishes about the look are called once they are one job. */
export const together = titles =>
  titles.length < 2 ? (titles[0] ?? '') : `${titles[0]}, and ${titles.length - 1} more for the look`;

/** What the one who designs is told with a piece of it. */
export const LOOK = `
How this product looks is yours, all of it, so do it the way a designer does and not as a round of touch-ups:
- First see it as it is, every screen this touches, in the running app. Then look at the real thing: what the user named or sent as examples, and screens of the best products for the same task (the tool apps, when a library of screens like OpenUI is connected; otherwise the web). Pick the two or three closest and look at the pictures themselves, not at descriptions of them. Take over how they are built, never their colours or name.
- Decide for the whole: type, spacing, colours, the few parts everything is made of. Change them where they are shared, so every screen gets better at once, and take out what each screen had of its own.
- Then the screen the user opens first, until it is really good, then the others from the same parts. Real content, real lengths, and what is seen when there is nothing yet.
- Before you call it done, put your picture next to the examples at the same size and name what is still weaker in yours. Go on until you would show it as your own work.`;

/** What everybody else is told when their piece has a screen. */
export const leave = name =>
  ` How it looks is ${name}'s, for the whole product. Where yours has a screen, build it from the shared parts that are there and restyle nothing; that is settled, so no word about it in the chat.`;
