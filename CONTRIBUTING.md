# Contributing

Thank you for looking into Huddl. Small fixes can come straight as a pull request. For anything that changes how Huddl behaves, please open an issue first, so nobody works for nothing.

## Set up

```sh
npm install
npm run build
IDEA_ROOM_PORT=4800 IDEA_ROOM_DATA=/tmp/huddl IDEA_ROOM_FIRST=/nowhere npm start
```

The port and the data folder of its own keep your work apart from a Huddl you use. The models in it are real: they use your plans.

## Before you send it

```sh
npm run check   # lint, types and tests, the same as on GitHub
```

- `npm run format` lays the code out. Nobody has to think about it.
- One test file: `node --test test/desk.test.mjs`. The tests start no models; they bring made-up ones. A few need the files from `npm run build`.
- Tests run on macOS, Windows and Linux. `path.join`, not `/`, and no fixed temporary folder.
- A change in behaviour comes with a test that fails without it.

## How the code is written

- Plain ES modules, no framework, no build step for our own code, and **no runtime dependencies**. What the page needs from npm is built into `public/vendor/`. A new dependency needs a good reason and a licence that allows it; add it to `THIRD_PARTY_NOTICES.md`.
- A file starts with a comment that says what it is for. Comments say why, not what.
- Functions do one thing, and names are words. One letter is fine for something that lives two lines.
- Tools that models use are tables with one function for each action (`src/work-actions.mjs`). What they read is part of the behaviour: change words there as carefully as code.
- What differs between systems goes in `src/platform.mjs`.
- New files in `src/` get JSDoc types where they are used from outside. `npm run types` checks the core and all it imports.
- Words people see are short, plain sentences.
- A setting or shortcut: [docs/COMFORT.md](docs/COMFORT.md). The code view: [docs/IDE.md](docs/IDE.md).

## Commits and pull requests

Commits are small and do one thing. The subject is an instruction of at most 72 letters ("Keep the draft when a thread is closed"); the body says why, if that is not clear.

A pull request says what changes for the person using Huddl, and how you saw that it works. For anything visible, add a picture in light and dark.

By taking part you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).
