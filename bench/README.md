# How light Huddl is, and how to find out

Everything here runs on made-up threads with stand-ins for the models (`cast.mjs`), on 127.0.0.1, in a folder of its own that goes away again.

- `node bench/run.mjs` measures the scenes in `scenes.mjs`. With `--root A --root B` it takes two versions by turns, so whatever else the computer does hits both. `--engine webkit` is the engine of the Mac app, `--engine chromium` that of Windows and Linux (say where one is with `BENCH_CHROME`). `--slow 4` stands for a slow laptop.
- `node bench/profile.mjs stream` says where a page's time goes. `node bench/what-if.mjs webkit stream 'no shadow=*{box-shadow:none!important}'` says what one rule of the style sheet costs.
- `test/light.test.mjs` holds the budgets and fails when they are passed.

Read the instructions (Minstr, millions a second) before the percent: on a busy computer the percent moves by a third from one run to the next, the instructions by a twentieth. With `--slow`, Chromium keeps the processor busy to make the page wait, so only late frames, long tasks and time taken count.

## What cost most, and what became of it

- **Each event carried the whole text so far.** Now only what is new (`src/lines.mjs`, `public/line.js`).
- **A page nobody saw did everything a visible one does.** Now the server holds its words back and sends the newest state once when somebody looks. Messages and questions still go through, so notifications and the number on the icon stay right.
- **WebKit does not compile patterns that look behind, it interprets them.** The one for bold, links and names ran over the whole text for every few letters. Now it reads only the sentence that grows.
- **Dates were formatted with a new formatter each time**, for every row of the list.
- **The map was drawn anew for each few letters**, though it shows none of them.
- **Entrances with `both` never end**, so each message that came in kept a layer of its own, which had to be put together again for every frame. `backwards` looks the same.
- **On Windows `backgroundThrottling: false`** made the page count as visible for good. Closed to the tray it still drew 120 frames a second.
- **The server kept 50 MB for short-lived things** it does not have (`src/lean.mjs`).

Looked at, and not worth a change: blur (only in menus), shadows, the fading edge of the chat, spinners outside the view, and leaving something behind when moving between threads.

## What the systems do by themselves

- macOS: a window that is closed or covered makes the page `hidden`, and WebKit stops its frames. The shell needs no code for it, and must not begin an [activity](https://developer.apple.com/documentation/foundation/processinfo/beginactivity(options:reason:)), which would keep App Nap away. [`inactiveSchedulingPolicy`](https://developer.apple.com/documentation/webkit/wkpreferences/inactiveschedulingpolicy-swift.property) is for web views without a window and does not apply.
- Electron: with [`backgroundThrottling`](https://github.com/electron/electron/blob/main/docs/api/structures/web-preferences.md) left on, a hidden page is told so, and Chromium [lowers the priority](https://github.com/electron/electron/blob/main/docs/api/command-line-switches.md) of its process.
- "Reduce motion" and "Reduce transparency" are followed already (`calm` in `public/core.js`, `public/skin.js`).

There is no "Light effects" setting: at a quarter of the speed the page dropped between 0.5 and 3 of 120 frames a second, five at work, scrolling and moving about on the canvas alike, so there was little for it to repair. That was measured with a slower processor, not with a weak graphics chip.

## How others do it

Read for their ideas; no code was taken. [Ghostty](https://github.com/ghostty-org/ghostty/blob/main/src/renderer/Thread.zig) (MIT) stops drawing for a covered window and lowers the class of its thread. [VS Code](https://github.com/microsoft/vscode/blob/main/src/vs/workbench/contrib/chat/browser/widget/chatListRenderer.ts) (MIT) draws an answer every 50 ms at most, whatever comes in. [T3 Code](https://github.com/pingdotgg/t3code/blob/main/apps/web/src/lib/visibleAnimation.ts) (MIT) lets animations run only in view, keeps only the rows in view, and lets Electron throttle a hidden page.
