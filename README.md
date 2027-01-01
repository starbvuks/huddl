# Huddl

One room for several AI models. You say something once, all of them hear it at the same moment, each answers for itself, and then they talk to each other and work together, on your computer and with the accounts you already have.

<!-- Picture: the main window with a thread, the work card and the board. Put it in docs/ and link it here. -->

- **Your own accounts.** Huddl runs the command line tools of Claude, Codex, Cursor, Kimi and OpenCode with the sign-ins they already have. Eighteen more agents that speak ACP can be added in Settings, AI accounts: GitHub Copilot, Gemini CLI, Goose, Antigravity, Devin, Droid, Grok, Pi, Oh My Pi, Amp, Kilo, Auggie, Qwen Code, Cline, Mistral Vibe, Kiro, Qoder and Junie, or any other by the command that starts it. Other providers work with a key.
- **They work, you decide.** Models can run commands, edit files and use a browser. Every step shows in the thread, and how much goes ahead without asking is set per thread.
- **Everything stays here.** Conversations are plain files on your computer. Huddl has no server of its own; what you write goes to the providers of the models in the room, and nowhere else unless you connect an app, share a link (Huddl looks up its title) or invite somebody.

[Everything it can do](docs/FEATURES.md) · [How it is built](docs/ARCHITECTURE.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Changes](CHANGELOG.md)

## Download

- **Mac** (Apple silicon): [Huddl-Mac-arm64.zip](https://github.com/starbvuks/huddl/releases/latest/download/Huddl-Mac-arm64.zip)
- **Windows**: [Huddl-Windows.exe](https://github.com/starbvuks/huddl/releases/latest/download/Huddl-Windows.exe). It keeps itself up to date.

Neither is signed yet, so your computer warns once when you open it.

## Run it from source

You need [Node.js](https://nodejs.org) 24 or newer, Git, and at least one of the tools above, installed and signed in. Huddl can also install and connect them for you, in Settings, AI accounts.

```sh
npm install
npm run build   # the code view, terminal and charts of the page, into public/vendor/
npm start       # then open http://127.0.0.1:4749
```

The page needs nothing else: there is no build step for Huddl's own code, and no package is needed to run it once `npm run build` is through.

| Variable | What it sets | Without it |
| --- | --- | --- |
| `IDEA_ROOM_PORT` | the port | `4749` |
| `IDEA_ROOM_DATA` | the folder for conversations and everything else Huddl keeps | see below |
| `HUDDL_GUEST_PORT` | the port guests come in through, while you share a thread | the port + 11 |

## Install it as an app

- **macOS**: `mac/build.sh` builds Huddl.app into Applications (it needs Xcode's command line tools). The app is a window onto a background service, which `Open Huddl.command` starts, restarts (`--restart`) and stops (`--stop`).
- **Windows**: `zsh windows/icon.sh` on a Mac, then `npm install && npm run build` in `windows/`, makes an installer. It is not signed, so Windows warns once. The workflow `windows.yml` does the same on GitHub.
- **Linux**: from source, as above. There is no package yet.

## Where things are

| | macOS | Windows | Linux |
| --- | --- | --- | --- |
| Data | `~/Library/Application Support/idea-room/workspace` | `%APPDATA%\Huddl\room` | `~/.local/share/huddl/workspace` |

`threads/` has one append-only file for each conversation. Daily copies of the last 14 days are in `backups/`, what you added is in `attachments/`. "idea-room" is Huddl's first name; the package, the data folder on a Mac and some variables still carry it, so that nothing has to move.

## How it works

```mermaid
flowchart LR
  page["The page<br/>public/"] -- "requests" --> server["The server, only on 127.0.0.1<br/>src/http/"]
  server -- "events, as they happen" --> page
  server --> thread["A thread: who hears what, who speaks when<br/>src/thread.mjs"]
  thread --> file[("One file for each thread<br/>src/store.mjs")]
  thread -- "a turn" --> providers["The tools of the providers<br/>src/providers.mjs"]
  providers -- "may I run this?" --> desk["The desk: shows it, asks you or not<br/>src/desk.mjs"]
  desk --> thread
```

[ARCHITECTURE.md](docs/ARCHITECTURE.md) follows one message through all of it.

## Limits

- Every model in the room reads the conversation, so a message costs about as many turns as there are models. They use your plans or your keys; Huddl shows how much of each plan is used and can hold a model at a limit you set.
- Allowing a model to run commands lets it do what you can do. The warnings come from patterns and are a net, not a wall. Read [SECURITY.md](SECURITY.md) before you use the modes that ask less.
- macOS is where Huddl is used every day. Sharing a thread, controlling apps, iOS simulators and keeping the windows of a test off your screen work only there.
- Windows runs the same tests on every change. Its installer is not signed.
- Linux runs the same tests as well, but is new and has gaps: keys for providers and connected apps cannot be stored yet, Kimi does not start, documents cannot be saved as PDF, there is no terminal, and the text still says "Mac" in places.
- The interface is in English.

## Licence and credits

Huddl is open source under the [Apache License 2.0](LICENSE). What it takes from other projects, and under which terms, is in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
