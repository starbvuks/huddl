# Comfort: settings and everyday features

What other agent apps offer, what Huddl has, and how to add a setting. Read in December 2026 from public repositories and docs. No code was copied. Zeron, Orca and most opencode pages were seen as file and key names only, so their rows may be incomplete.

## What the others have

| Option or feature | Who has it | Huddl | Why, or why not |
|---|---|---|---|
| Search in the settings | Synara, VS Code, Zed | New | 100 settings need it. Also in the command palette |
| Shortcuts you can see and change, with "already used by" | Synara, MonoCode, opencode, Paseo | New | The Mac menu follows them |
| Theme, accent, own colour, contrast, tone | T3 Code, MonoCode, Synara | New (theme was there) | An own colour is moved until it can be read |
| Text size, reading font, line spacing, chat width, line length | T3 Code, Synara, Zed, VS Code | New (size was there) | Read all day |
| Code font, size, wrapping, colour-blind changes | T3 Code, MonoCode, Zed | New | |
| Density, less motion | Synara, Zed, T3 Code | New | |
| Swap sides, panel width, which tabs show and their order | Zed, opencode, Synara | New | "How you want your layout to be" |
| Hide buttons and parts of a message | Synara, T3 Code, VS Code | New | |
| Sort and group threads, what needs you first | T3 Code, Synara, opencode | New (grouping was there) | |
| Send with Enter or Cmd+Enter, add or interrupt | T3 Code, MonoCode, VS Code | New | |
| What notifies, quiet hours, pause, sound, private text, badge | T3 Code, MonoCode, VS Code | New | Was one switch |
| Defaults for new threads: people, model, effort, mode, permission | T3 Code, Zed, VS Code | New screen | Each thread can differ, in This thread |
| Archive unused threads after some days | T3 Code, VS Code | New, off | Never pinned, busy or waiting ones. Nothing is deleted |
| Undo after archiving | Synara asks first | New | Undo is quicker than a question |
| Find in thread, next and previous, next that needs you | Synara | New | |
| Open a thread at the end, at what is new, or at your last message | T3 Code, MonoCode | New | |
| Export, import, reset one, a page or all | VS Code, Zed (files) | New | An import never changes what agents may do |
| Keep the Mac awake while they work | T3 Code, VS Code | Had it | Always on while someone works |
| Drafts, themes, zoom, side chats, scheduled messages | several | Had it | |
| Confirm before quitting, closing or deleting | T3 Code, Synara, Zed | No | Work goes on in the background, archiving can be undone |
| App icon choices | Synara | No | Does not help anyone work |
| Two-step shortcuts (chords), leader key | opencode, Paseo | No | Harder to learn, and there are enough free keys |
| Language | T3 Code | Not yet | The words are in the code, that is a project of its own |
| Voice | Orca, Paseo | Not yet | A feature, not a setting |
| Vim keys, window tabs, worktree clean-up rules | Zed, T3 Code | No | Huddl tidies its own copies |

## Where settings live

- **This window** (looks, layout, sending, notifications): `localStorage`, read with `get` and `look`, written with `put` or `set`.
- **Huddl itself** (`at: 'server'`): `settings.json`, through `/api/settings`.
- **One thread** (`at: 'thread'`, key `t.<name>`): the thread, through its normal patch. New threads start with the setting of the same name.

## Adding a setting: one way

1. Add one line to a group in `public/options.js`. That gives you the row, search, palette, reset, export and the check:

   ```js
   yes('trace.steps', 'Show each step', 'What they read, ran and changed', { hide: 'steps' })
   pick('split.max', 'Side by side at most', '', '3', [['2', 'Two'], ['3', 'Three']])
   ```

2. Make it do something. Either CSS on `html[data-hide~=steps]`, or read `look('trace.steps')` when drawing. `document` fires `dress` after every change.

No step 3: do not write a row by hand. `sub` says what it does in a few plain words. If nothing reads the setting, leave it out.

| Field | Means |
|---|---|
| `at: 'server'` | Kept by Huddl, not by this window |
| `plain: true` | The server checks and saves it by itself. Without it, handle it in `server.mjs` |
| `keep: true` | Never exported, imported or put back by "every setting". **Use it for anything agents may do** |
| `hide: 'x'` | Off puts `x` in `html[data-hide]` |
| `needs: 'k'` | Greyed out until `k` is on |
| `app: true` / `'mac'` | Only in the Mac and Windows app / only on the Mac |
| `words` | More words for the search |
| `check: v => …` | A test of its own, for a kind `clean()` does not know |

Another kind of control: `CONTROL.mykind = o => html` from `public/prefs.js`. Another shortcut: a line in `COMMANDS` in `public/keymap.js` and what it does in `CMD` in `public/app.js`.

### Where the controls of split view, work steps, pins, ice and accounts are

| What | Where | Read by |
|---|---|---|
| Side a thread opens on, open them again after a restart | Layout, `Threads side by side` (`split.side`, `split.back`) | `public/deck.js` |
| How much of the work shows, steps while they work | Messages, `Work in the chat` (`steps`, `steps.live`) | `public/trace.js`, `public/comfort.css` |
| Names of what is pinned, how long a pin of yours stays | Messages, `Pins` (`pins`, `pins.for`) | `public/pins.js`, `public/comfort.css` |
| How long a break lasts | Messages, `On ice` (`ice`) | `public/ice.js` |
| Name and picture, sign-ins | The pages You and AI accounts | `public/you.js`, `public/settings.js` |

Their shortcuts are in `public/keymap.js` like all others (`pinlast`, and the group `Side by side`). A key pressed inside a pane goes up to the window, which does it. `next` and `prev` are ⇧⌘] and ⇧⌘[, because ⌥⌘ with an arrow moves between panes.

An empty group stays a place that is not drawn until it has a line.

To have one of them per thread as well, add it to `here([...])` on the page This thread, and to `patchOf` in `server.mjs`.

## Sizes and zoom: what to watch for

WebKit, which the Mac app uses, has two traps with Cmd + and -:

- **`@container` rules in `px` do not follow the zoom.** At 160 % a box of 263 px counts as 420. Write them in `rem`.
- **The hint in an empty text field keeps a wrong width after a zoom.** `max-width: 100%` on `::placeholder` holds it.

And `overflow-y: auto` alone also lets the box scroll sideways by a rounded pixel: add `overflow-x: hidden`.
