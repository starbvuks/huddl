// One request, many screens, and everybody at it at the same moment.
// Seven screens by one person are seven times as long, however good they are, and handing them out blind gives seven looks and seven ideas of what an order is. So one lays the ground first, in code and within minutes: how things are kept, what the server answers, the look, an empty page for every screen. From then on every screen is somebody's, all at once, and whoever laid the ground makes it one thing again at the end.
import { clean } from './text.mjs';

export const LEAST = 4, // parts, from which on the ground is worth its minutes
  PEOPLE = 3,
  GROUND_MIN = 5,
  SHARE_MIN = 5,
  FRONT_MIN = 7,
  WHOLE_MIN = 5,
  WALK_MIN = 4,
  SIDE_MIN = 4, // pictures, texts and the like for all of it: whole screens wait for whoever makes them
  WALKS = 3;

/** Whether this is made faster and just as well by all of them. Features of one server or one screen stay with one person, who has them all in mind. */
export const splits = (x, people) =>
  !!x?.apart && !x.of && !x.said && !x.small && (x.pieces?.length ?? 0) >= LEAST && people >= PEOPLE;

/** Each part is a job of its own, and whoever is through takes the next: then the quick ones make more and nobody waits for the slowest. Only when there are very many do neighbours go together. */
export function share(parts, people) {
  const n = Math.min(parts.length, Math.max(people * 3, 8)),
    out = [];
  for (let i = 0, at = 0; i < n; i++) {
    const size = Math.ceil((parts.length - at) / (n - i));
    out.push(parts.slice(at, at + size));
    at += size;
  }
  return out;
}

// Parts that lie next to each other, in as many groups as there are people for them.
const groups = (parts, n) =>
  Array.from({ length: n }, (_, i) =>
    parts.slice(Math.round((i * parts.length) / n), Math.round(((i + 1) * parts.length) / n)),
  ).filter(g => g.length);

/** The one thing as jobs: the ground, a share for everybody on top of it, and the whole at the end. `lead` brings it together. `layer`: who lays the ground, when that is somebody else because the lead designs and begins with the first screen at the same moment. */
export function score(x, people, lead, layer = lead) {
  const shares = share(x.pieces, people),
    walks = groups(x.pieces, Math.min(people - 1, WALKS)),
    all = x.pieces.join('; '),
    base = { words: x.words, of: '', eye: !!x.eye },
    beside = x.beside?.filter(b => b.kind !== 'look'); // by the time somebody has looked around, everybody has begun
  return [
    {
      ...base,
      eye: false,
      title: clean(`The ground everybody builds on: ${x.title}`, 160),
      role: 'ground',
      all,
      after: [],
      for: layer,
      ...(layer !== lead ? { bare: true } : {}),
      minutes: GROUND_MIN,
      ...(beside?.length ? { beside } : {}),
    },
    ...shares.map((s, i) => ({
      ...base,
      ...(layer !== lead && i ? { plain: true } : {}),
      title: clean(s.join('; '), 160),
      role: 'share',
      all,
      after: [1],
      minutes: SHARE_MIN * s.length,
      // What people see first decides what they think of all of it. It waits for the one with the eye for it, while the others make the rest.
      ...(i === 0 && x.eye
        ? {
            front: true,
            ...(layer !== lead ? { early: true } : {}),
            for: lead,
            minutes: Math.max(FRONT_MIN, SHARE_MIN * s.length),
          }
        : {}),
    })),
    {
      ...base,
      title: clean(`All of it as one: ${x.title}`, 160),
      role: 'whole',
      all,
      after: shares.map((_, i) => i + 2),
      for: lead,
      minutes: WHOLE_MIN,
    },
    // The end is everybody's as well: one alone going over all of it took as long as making it, and the rest looked on.
    ...walks.map(w => ({
      ...base,
      eye: false,
      title: clean(`Tried like a user: ${w.join('; ')}`, 160),
      role: 'walk',
      all,
      // Begins as soon as what it goes through is there, not when the slowest part of all is.
      after: shares.flatMap((s, i) => (s.some(p => w.includes(p)) ? [i + 2] : [])),
      minutes: WALK_MIN,
    })),
  ];
}

const FRONT = `This is what people see first, and it was kept for you because you decide how all of it looks. A tidy page made of the shared parts is not enough here: give it one strong idea that only this product could have, out of what it is about, and let it carry the top of the page, with drawings, type and words made for it. Somebody who opens it should know in a second whose it is and want to go on, and find what they came for without scrolling far. Drawings others made are material: keep those that hold up next to yours, and draw the others again in one hand. Commit a whole first version early, look at a picture of it on the phone and on the desk, and make the weakest thing better until you would show it as your own work. `;

const EARLY = `Begin at this moment, before anything is agreed: somebody else writes down how things are kept and called, and you hear it within minutes. Until then make what needs none of that: the idea, the drawings, the type, the colours, the page with a few real entries in it, in files of your own. Then fit it to what is written down. The file with the shared styles is laid plain for you: the moment it is in your copy, give it your colours, type, spacing and forms under the names that are there. The others build with those names, so all of it takes on your look the moment yours comes in. Aim to have the whole page standing within six or seven minutes and call it done then: at the end you get all screens for one more pass, and that is the time for the last refinements. `;

/** What each of them is told instead of "yours from beginning to end". */
export function told(j) {
  const wish = `What the user wants, all of it:\n<<<\n${j.words}\n>>>\n`;
  if (j.role === 'ground')
    return ` ${wish}Several people make this at the same moment: ${j.all}. They stand and wait for you, so this goes in two steps.
First, within a minute or two and before any code, write down what they meet at and hand it over with work, action "share": which file each part goes into, the shape of everything that is kept, with one example each, every address the server answers with what goes in and what comes out, also what comes by itself (live), what the shared code offers by name, the names of the shared styles and colours with their values, how it is started. Exact and short: they begin with their parts at that very moment and build by it, so decide, and leave nothing for them to guess.
Then lay it in code, exactly as you wrote it. It is about minutes, not about being complete: a few hundred lines in all, since whoever makes a part writes what only that part needs. Commit only this:
- how things are kept and one place for each rule that more than one part needs (a price, a state, an opening hour), working, not a stub
- everything the server answers, with real answers, also what comes by itself (live), so nobody has to guess a name or a shape
${
  j.bare
    ? `- the shared styles by name (header, button, field, card, sheet, empty state, the names for colours, type and spacing), plain and in one file of their own. Somebody else decides how all of it looks, is at it right now and fills that file: give it no taste of your own, and do not touch it again once it is in`
    : `- the look: colours, type, spacing, and the few things every screen is made of (header, button, field, card, sheet, empty state) as shared styles, decided with taste and for this product alone, on the phone and on the desk. It is what all of it will look like, so this is the one thing to think about`
}
- for every part a file of its own, already linked and opening, with the shared frame and one line in it, so no two people ever touch the same file
Make none of the parts themselves. Write it all in as few steps as you can, start it once to see that it runs, and call it done: the proof is one command that starts it and gets an answer, no more tests than that. What is only not beautiful yet waits: nobody can try their part before yours is in${j.bare ? '' : ', and you go over all of it at the end'}.`;
  if (j.role === 'share')
    return ` ${wish}Several people make this at the same moment, each their part: ${j.all}. Yours: ${j.title}. ${j.front ? FRONT : ''}${j.early ? EARLY : ''}${j.shared ? 'What all of you meet at is written down below. The code of it is either here already, so read it first, or is being laid at this moment: then begin with your own file by what is written, call the shared things by their names there, and make none of them yourself. It comes into your folder by itself as soon as it is there, and you try your part on it then.' : 'The ground is laid: read it first, it says how things are kept, what the server answers and how it looks.'} Use what is there and do not make a second one of anything. Yours goes into the file that is there for it. When something shared is missing or wrong, change it there in the smallest way and tell the others in one line. ${j.plain ? 'The shared styles are plain for now: somebody is giving them their look at this moment, under the same names. So build with those names and put no colours or type of your own in their place. ' : ''}Make your part so good that it could be shown by itself: every state it can be in, on the phone and on the desk. Write it all first, then walk through it in the browser in one go, with one script that does what the user would do, on the phone and on the desk; put right what that shows, run it once more, commit and call it done. No rounds of polishing: at the end somebody goes over all of it, and there are more parts waiting for whoever is through. When you call it done, what you write as result is what the user reads in the chat at that moment: one or two plain sentences on what they can do now and where (the address inside the site), nothing about code, tests or commits.`;
  if (j.role === 'walk')
    return ` ${wish}Several people make this: ${j.all}. What is made is tried at once, each time another way through it. Yours: ${j.title.replace(/^[^:]*: /, '')}. That is there now. If something it leads to is still being made, go as far as it goes and leave that alone. Hold it against the words of the user first: everything they name for it is there and does something, and what is missing you put in. Then do there what the people who use it would do, from where they come in to where they are done, with one script in the browser, on the phone and on the desk, also with wrong entries and with nothing in it yet. Put right what does not work or does not meet, in the smallest way, wherever it lies. How it looks is somebody else's at this moment: leave it. Once more through, commit, call it done.`;
  return ` ${wish}Everything has been made, by several people at the same moment: ${j.all}. Now it becomes one thing. The others are trying the ways through it at this moment and put right what does not work, so leave that to them. Yours is that it looks as if one person had made it: take a picture of every screen, on the phone and on the desk, in one go, and look at them next to each other. Put right what differs without a reason, best where it is shared, and then the weakest screen. You have ${WHOLE_MIN} minutes for it, and the user has all of it in their hands already: write down the three things that would strike them first, do those in that order with a commit after each, and call it done. What you see beyond that goes into result, one line each, and comes after. Take nothing out that works and begin nothing new. Leave one test that goes through the whole way.`;
}
