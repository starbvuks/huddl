# Huddl: distinctive features and comparison stats

For the download site. Every figure names its source. Leave out what this file leaves out. The short README keeps the opening line; the long product list lives in `docs/FEATURES.md`. Each quote below names the file that actually contains it.

## Lead with these

These are the things a single chat window cannot do. They are worth a section. Themes, search and a summary button are not.

1. **Each answers before reading the others.** README: "and then they talk to each other".
2. **The map.** FEATURES: "A line between two people is brighter the more they said to each other".
3. **One writes, another checks.** FEATURES: "one takes the lead". At the end two others look at the whole.
4. **Rooms for work.** FEATURES: "Rooms for work". The main chat stays free.
5. **Notes.** FEATURES: "writes down what was decided, wanted, made and learned".
6. **Asked once.** FEATURES: "The same question from two models needs one answer".
7. **The canvas.** FEATURES: "The canvas". Last six versions of each page or drawing.
8. **Private chats.** FEATURES: "private chat with you". The other models never see them.

Also distinctive, if a section is still free: **Helpers**, **Who does what**, **The board**, side chats, a branch per build, and the code view that shows every model's file as it is written.

## Comparison stats

Show these strongly, with the qualifier beside the number.

### Notes answered 44 of 60, a running summary answered 32

Figure: **44**. Against: **32**.

On 60 questions about a long made-up project chat, notes answered 44. A running summary answered 32.

Source, `docs/FEATURES.md` for the numbers themselves: "On 60 questions about a long made-up project chat". The same sentence continues: "answered 44 with about 1,700 characters a question, where the running summary answered 32 with 6,800".

There is no evaluation script in the repository. FEATURES.md says: "The scripts are not in the repository, so take them as a rough idea and not as a benchmark". Keep "made-up" next to 44. Do not turn this into a claim about every thread.

### About 1,700 characters a question, against 6,800

Figure: **1,700**. Against: **6,800**.

Same made-up evaluation. About a quarter of the text. Derived: about 75% fewer characters, calculated as `(6800 - 1700) / 6800`.

### A new Claude room: about 4,000 new tokens instead of 63,000

Figure: **4,000**. Against: **63,000**.

FEATURES.md estimates a new Claude room costs about 4,000 new tokens instead of 63,000. Source: "about 4,000 new tokens instead of 63,000".

This is an estimate for Claude's warm start, not a measurement across providers. **16 times** is derived: `63000 / 4000 = 15.75`, rounded. Keep "about" on the page. Do not say every model starts that much lighter.

### People in one room: the code allows 16

Figure: **16**. Against: a single chat window.

`public/tones.js` has `MOST_PEOPLE = 16`. The panel and the server enforce that. Rooms the models open themselves still cap at `PEOPLE = 8` in `src/rooms.mjs`.

FEATURES says "add up to sixteen". Print 16. Do not print 8 as the coded ceiling.

### Other coded counts that are safe

- **4** threads side by side. `public/tiles.js`: `MOST = 4`. FEATURES: "Up to four, each with its own feed".
- **3** helpers each can send, five at most. FEATURES: "up to three (five at most, your setting) quick helpers". Code: `src/hands.mjs` `MOST = 3`, `Math.min(5, ...)`.
- **300,000** characters word for word when a model starts fresh with no summary. FEATURES: "the newest 300,000 characters word for word". Code: `src/prompt.mjs` `WHOLE = 300_000` without a summary. With a summary it keeps `NEAR = 110_000` (110,000 characters), or everything since the summary if that is longer.
- **14** days of daily copies. `src/store.mjs`: `KEEP_BACKUPS = 14`. Attachments are not in those copies.
- **5** sign-ins: Claude, Codex, Cursor, Kimi and OpenCode. Other providers can join with a key.
- **10** drawn themes, beside the plain one. `public/themes.js` `THEMES` has ten entries. This is a look, not a reason to download.

## Still thin on the current page

The rebuilt page now shows the map, split work, asked-once cards, the code view, reports and charts. These distinctive pieces are still easy to miss, or only appear as a count:

- **Helpers**
- **Who does what**
- **The board**
- **Notes** as a way of remembering, not only as the 44
- **Private chats** beyond "they can write to you first"
- **The canvas**
- **Rooms for work** as a place, not only as split work

## Not worth a section

These are real, and they are not why someone downloads Huddl. A line in a list is enough. They are not worthy of a section of their own:

- Ten themes
- Catch me up
- Search
- Numbered messages, @Name, reactions
- Ways to talk

## Leave out

- No download totals, user counts or ratings: no source.
- No fully local claim: what you write goes to the providers you signed in to.
- No claim that Huddl beats another app on quality or speed. The two comparisons cannot support that.
- Do not sell eight models as the coded limit. The room allows sixteen.
- Do not print 16 times without "about", and without naming Claude.
- Do not promise 300,000 characters after every restart: that budget is the no-summary case.
