# Third-party notices

Huddl contains work from the projects below. This file names each one, says what was taken and where it is, and carries the notice its licence asks for. The texts of the MIT and ISC licences stand once, at the end.

## In this repository

### Synara

The look of the app is adapted from Synara: sizes, spacing, lines and neutral colours, above all in `public/app.css`.

- Source: <https://github.com/Emanuele-web04/synara>
- Licence: MIT
- Copyright (c) 2026 T3 Tools Inc.
- Copyright (c) 2026 Emanuele Di Pietro

Synara itself builds on T3 Code (<https://github.com/pingdotgg/t3code>, MIT), which is where the first copyright line comes from.

### Lucide and Feather

The interface icons in `public/icons.js` are from Lucide. Some of them began in Feather. `public/deck.js` and `public/device.js` have a few drawn in the same manner.

- Source: <https://github.com/lucide-icons/lucide>
- Licence: ISC, and MIT for the parts from Feather
- Copyright (c) 2026 Lucide Icons and Contributors
- Copyright (c) 2013-present Cole Bemis (Feather)

### LobeHub icons

The marks of the AI providers in `public/icons.js`.

- Source: <https://github.com/lobehub/lobe-icons>
- Licence: MIT
- Copyright (c) 2023 LobeHub

The licence covers the drawings. The marks themselves are trademarks of the companies they stand for. Huddl uses them only to show which model is speaking and is not connected with those companies.

### Symbols

The pictures for kinds of files in `public/filetypes.js`, drawn smaller. The full notice is in that file as well.

- Source: <https://github.com/miguelsolorio/vscode-symbols>
- Licence: MIT
- Copyright (c) 2020-22 Miguel Solorio

### Geist

The typeface of the website, `site/fonts/geist.woff2` and `site/fonts/geist-mono.woff2`. It is not part of the app.

- Source: <https://github.com/vercel/geist-font>
- Licence: SIL Open Font License 1.1, in full in `site/fonts/GEIST-LICENSE.txt`
- Copyright (c) 2023 Vercel, in collaboration with basement.studio

### Contributor Covenant

`CODE_OF_CONDUCT.md` is the Contributor Covenant, version 2.1, under CC BY 4.0. Its source is named at its end.

## Added by `npm run build`

The build puts code from npm packages into `public/vendor/`, which is not in Git. It also writes `public/vendor/LICENSES.txt` with the licence text of every package whose code is in there, about 250 of them, so that file has to travel with any copy of the built app. The ones Huddl uses by name:

| Package | For | Licence |
| --- | --- | --- |
| [OpenUI](https://github.com/thesysdev/openui) and [React](https://react.dev) | drawings and charts in messages | MIT |
| [xterm.js](https://xtermjs.org) and [node-pty](https://github.com/microsoft/node-pty) | the terminal | MIT |
| [CodeMirror](https://codemirror.net) | the code view | MIT |
| [codemirror-minimap](https://github.com/replit/codemirror-minimap) and [codemirror-indentation-markers](https://github.com/replit/codemirror-indentation-markers) by Replit | the code view | MIT, see below |
| [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) | connected apps | MIT |

All the others are under MIT, ISC, BSD-2-Clause, BSD-3-Clause or 0BSD. None is under a copyleft licence.

Four of the packages do not bring their licence text:

- `remark-math` and `rehype-katex`: MIT, Copyright (c) Junyoung Choi, as their repository says.
- `format`: MIT, Copyright 2010 - 2026 Sami Samhuri, as its README says.
- `@replit/codemirror-minimap`: its `package.json` says MIT, but neither the package nor its repository has a licence text or a copyright line. **This is unclear** until Replit adds one.

## Added by the Windows installer

- [Electron](https://github.com/electron/electron), MIT, Copyright (c) Electron contributors, Copyright (c) 2013-2020 GitHub Inc. It contains Chromium and Node.js, which have notices of their own.
- [Inter](https://github.com/rsms/inter), SIL Open Font License 1.1. Its licence lies beside it as `public/vendor/inter.LICENSE.txt`.

## Fetched when a simulator is first opened

Not in this repository and not in the installers. On a Mac with Xcode, Huddl gets these from the npm registry the first time somebody opens a simulator, checks them against a fixed sum (`src/devices/parts.mjs`) and keeps them in its own data folder.

### serve-sim

Reads the picture of a simulator and puts touches, keys and buttons into it.

- Source: <https://github.com/EvanBacon/serve-sim>
- Licence: Apache-2.0, <https://www.apache.org/licenses/LICENSE-2.0>

### ws

- Source: <https://github.com/websockets/ws>
- Licence: MIT
- Copyright (c) 2011 Einar Otto Stangvik and contributors

The device view was made with T3 Code's in mind (MIT, Copyright (c) 2026 T3 Tools Inc., see Synara above), which shows simulators through serve-sim as well.

## Looked at, not used

`docs/COMFORT.md` and `site/REFERENCES.md` name other programs whose features or pages were compared with Huddl: among them T3 Code, Paseo (<https://github.com/getpaseo/paseo>, Apache-2.0), Zed, opencode, MonoCode and VS Code. No code was knowingly taken from them. In December 2026 the source was compared with Synara, T3 Code and Paseo for shared passages; apart from import lines, protocol messages and licence texts, only single lines of CSS matched.

## Licence texts

### MIT

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

### ISC

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
