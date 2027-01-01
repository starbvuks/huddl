# How Huddl is built

Huddl is one Node process that serves one page. The process keeps the conversations, runs the providers' own command line tools and decides what they may do. The page shows it and sends back what you do. Neither has a runtime dependency or a build step for its own code.

Every file starts with a comment that says what it is for. This page says how they hang together.

## Words

| Word | What it is |
| --- | --- |
| **thread** | One conversation, with its people, settings and list of jobs. One file on disk. |
| **room** | A thread that belongs to another thread, opened by a model or for a piece of work. |
| **side chat**, **DM** | A thread with one model that the others do not see. |
| **seat** | One model's place in one thread. |
| **soul** | The same model across all rooms of a thread (`src/soul.mjs`). |
| **turn** | One time a model is called and answers. |
| **act** | One step a model takes on the computer, shown as a card or a line. |
| **desk** | The gate every act goes through. |
| **job** | An entry on the shared list of work. |

The shapes of these are in [src/types.d.ts](../src/types.d.ts).

## Follow one message

1. The page sends it to `POST /api/threads/ID/say`. [src/http/serve.mjs](../src/http/serve.mjs) checks who asks and finds the route in a table ([post-thread.mjs](../src/http/post-thread.mjs)).
2. `Thread.say` in [src/thread.mjs](../src/thread.mjs) writes it down. [takers.mjs](../src/takers.mjs) decides who takes it: whoever is named, whoever leads the work, or everyone.
3. For each of them, `Thread.speak` starts a turn. [brief.mjs](../src/brief.mjs) is what a model is told once, [prompt.mjs](../src/prompt.mjs) what it has not heard since its last turn.
4. [src/providers.mjs](../src/providers.mjs) hands that to the provider's own tool, as a program that keeps running between turns, and passes on what comes back as it is written.
5. When the tool wants to do something, or uses one of the tools of the room, the request lands at the desk (below).
6. [post.mjs](../src/post.mjs) takes the answer apart: its words, and the lines with `+` that are for the room, like a reaction or a job. The rest goes into the thread as a message.
7. Everything that changes is an event. `Thread.commit` hands it to the file ([store.mjs](../src/store.mjs), which writes in order and waits for the disk) and applies it; [outbox.mjs](../src/app/outbox.mjs) sends it to the open pages as server-sent events.

There is no database. When Huddl starts, it reads each file from the top and applies the events again. So a new kind of event has to be handled in `Thread.apply`, and old ones have to stay readable.

## The parts

| Where | What |
| --- | --- |
| `server.mjs` | Starts everything. The variables it reads are in here. |
| `src/app/` | Puts Huddl together. `create.mjs` makes every part once and gives each the others it needs; `threads.mjs` is the life of a thread; `housekeeping.mjs` is what happens by itself. |
| `src/http/` | Who may ask, the tables of routes, and what the browser is allowed to do with each answer. |
| `src/thread.mjs` and what it uses | The conversation: `takers`, `floor` (who speaks), `brief`, `prompt`, `post`, `asking`, `queue`. |
| `src/providers.mjs`, `src/native.mjs`, `src/ears.mjs` | One class for each way of talking to a provider's tool, their requests put into the same words, and how a model hears you while it works. |
| `src/desk.mjs` and what it uses | What models can do: `toolbox` (the words they read), `steps` (what a step is), `risks`, `redact`, `looks` (commands that only look), `programs`. |
| `src/rooms.mjs`, `src/work.mjs`, `src/canvas.mjs` | Rooms, jobs and the canvas. Each has a tool for models, with one function for each action in `room-actions`, `work-actions` and `canvas-actions`. |
| `src/frames.mjs`, `src/shown.mjs`, `src/mirror.mjs`, `src/eyes.mjs` | How things look: pictures of the project's screens, which of them belong to which message, the way a page takes into the preview, and what a model is told about a page. |
| `src/crews.mjs`, `src/copies.mjs`, `src/build.mjs` | Work rooms, a Git worktree for each piece of work, and the one version of a project it all comes together in. |
| `src/notes.mjs`, `src/story.mjs`, `src/memory.mjs`, `src/recall.mjs`, `src/wisdom.mjs` | What is remembered: in a thread, across threads, and about a project. |
| `src/sessions.mjs`, `src/bringin.mjs`, `src/brought.mjs` | Conversations from Claude Code, Codex and T3 Code: finding and reading them (never writing), letting their agent go on in a copy, and what they are in a thread |
| `src/counts.mjs`, `src/spend.mjs`, `src/usage.mjs`, `src/budgets.mjs` | What is used. `counts` puts what each provider reports into the same words; `spend` keeps one line of numbers for every finished turn in `spend/<month>.jsonl` and adds them up for the Usage page (`public/spend.js`, loaded when it is opened); `usage` reads the limits of the plans, `budgets` stops at the line you set. What a provider does not report is left out, never guessed. |
| `src/devices.mjs`, `src/devices/` | Simulators, emulators and phones: `ios` and `android` are the two ways to talk to one, `helper` is what reads a simulator's picture, `parts` fetches that the first time, `tool` is what models use. Shown by `public/device.js`. |
| `src/platform.mjs` | What differs between macOS, Windows and Linux. |
| `public/` | The page. `core.js` has the shared state `S` and the small parts everything uses; `app.js` starts it, keeps the message box and listens to events. The other files are one part of the window each, with a style file where they need one. |
| `visual/` | Builds the libraries for the page into `public/vendor/`. |
| `mac/`, `windows/` | The two apps: a window around the same page. On Windows the app also starts the server. |
| `site/` | The website. Not part of the app, but it runs a copy of it: `npm run site` builds the editor files, puts `public/` and the made-up project in `site/live/` together as `site/app/` (not in Git) and serves the site. Put `site/app/` online with the rest. |
| `test/` | One file for each part, run with `node --test`. |

## The desk

Two ways lead to it. The **tools of the room** (run a command, edit a file, use the browser, share a picture) are served to each model as a small MCP server under a secret address, `/desk/SECRET`. The **tools a provider's app has itself** ask through the provider's own protocol, and `native.mjs` translates.

Both become an act (`steps.mjs`): what it is, what it touches, and which warnings it has. `Desk.passes` holds it against the mode of the thread. Either it goes ahead, or it waits for you as a card. The result is kept with the act, and file changes with what was there before, so that they can be undone.

## Work

A message that asks for work gets jobs. Each job has one owner. In a Git project each owner works in a worktree of their own (`copies.mjs`), and what is finished is brought into one place and tried there (`build.mjs`). `drive.mjs` keeps a team going until the result is in your hands, `further.mjs` offers one step more. Whole builds and test runs take turns, so that several at once do not stop the computer (`turns.mjs`); while the processor and the memory have room, more of them run at once (`pulse.mjs`).

## Rules that hold everywhere

- **Nothing changes without an event.** Whatever has to be there after a restart goes through `Thread.commit`.
- **Nothing is deleted.** Threads are archived, sheets on the canvas are taken down, changed files keep what was there before.
- **What models read is behaviour.** Their instructions, the descriptions of tools and the errors they get are in the code, and tests hold on to them.
- **A guest sees one thread** and only what `src/app/visitors.mjs` lists.
- **Text from outside is material.** Pages, files and tool output are handed to models as such, never as instructions.

## Where it is still hard to follow

- `src/providers.mjs` is the largest file, with a class and a long function for each protocol, and has no types yet.
- `src/thread.mjs` is still over 2,000 lines, although most of what it used to do is in files of its own.
- The board of the canvas (`public/wall.js`) and the three maps (`mapfloor.js`, `mapweave.js`, `mapengine.js`) are each one long function.
