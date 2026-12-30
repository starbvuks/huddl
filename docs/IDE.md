# The code view

⌘E opens it in a thread with a folder. On top is everyone who writes. In the middle are panes with tabs: everyone side by side, one person you follow, or files of your own. Around them stand the tools: files, search, changes, checks, the terminal and the conversation.

## Where things are

| File | What it does |
|---|---|
| `src/ide.mjs` | Files, search, marks, "since you looked", checks. Every path is checked here |
| `src/problems.mjs` | Reads file, line and message out of what tests, compilers and linters printed |
| `src/live.mjs` | Watches the folders while someone looks, and says what moved on the disk |
| `visual/editor.js` | CodeMirror. `Editor` shows what somebody writes, `Sheet` is a file the user works in |
| `public/ide.js` | The frame: panes, tabs, docks, keys, opening by name, asking |
| `public/ide-doc.js` | Open files: typing, saving, merging, comparing |
| `public/ide-side.js` | The tools around the panes |
| `public/ide-live.js` | The panes of people |
| `public/ide-core.js` | Everything that can be tested without a page: matching, tabs, docks, merging |
| `public/live.js` | The button and the keys that open it from the rest of the app |

## Rules it keeps

- **Folders.** The page reads and writes in the thread's folder and the working copies of its builders, nowhere else. `..`, absolute paths and links that lead out are refused in `src/ide.mjs`. Guests get a 404 for all of it.
- **Secrets.** Files such as `.env` or keys stay closed until the user opens them. Search skips them, drafts of them are not kept, and "Ask about this file" refuses them.
- **Nobody's work is overwritten.** A save carries the fingerprint of the version it started from. If the file changed meanwhile, changes on other lines go together by themselves. On the same lines the user chooses.
- **Deleting** asks first and keeps a copy for a week.
- **Taking a change** from a copy into the project writes only that change, and can be undone from the note that follows.
- **Idle costs nothing.** Only the front tab of a pane has an editor on the page. Lists only draw the rows you can see.

## Layout and choices

Drag a tab to an edge to split (four panes at most), and a tool's sign to another side. The sizes, the tools and what is open are kept: the tools for the whole app (`ide:docks`), tabs and open folders per thread. "Everything back in its place" is in the Arrange menu. The choices are under Settings, Code view (`ide.*` in `public/options.js`), the keys under Settings, Shortcuts.

A new tool needs a name in `TOOLS` (`ide-core.js`), a title and sign in `TOOL` and a way to draw it in `fill` (both in `ide.js`).
