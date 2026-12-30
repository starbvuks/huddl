# Huddl site facts

Every public number needs evidence. Use the suggested copy with its `data-proof` attribute unchanged; the attribute is a verbatim substring of the quoted evidence from README.md or docs/FEATURES.md. Derived counts and calculations are labelled, not presented as extra measurements.

The strongest hero candidates are **5 provider connections**, **up to 16 AI participants**, **up to 4 simultaneous threads**, and the **44/60 versus 32/60 notes evaluation**. The last must keep its made-up-project qualification beside the number.

## Product facts

### Five provider connections
Suggested copy: **Use Claude, Codex, Cursor, Kimi and OpenCode through your existing sign-ins.** If displayed as a statistic, “5 provider connections” is a count of the five names in this sentence.

`data-proof="Claude, Codex, Cursor, Kimi and OpenCode"`

README.md:
> Huddl runs the command line tools of Claude, Codex, Cursor, Kimi and OpenCode with the sign-ins they already have.

### Up to sixteen AI participants
Suggested copy: **Bring up to 16 AI participants into one room.**

`data-proof="add up to sixteen"`

docs/FEATURES.md:
> - **People** can be anyone your sign-ins reach. Click one in the Room panel to change provider, model, reasoning or speed; add up to sixteen.

### Up to four simultaneous threads
Suggested copy: **Keep up to 4 threads on screen, each with its own feed, draft and place.**

`data-proof="Up to four, each with its own feed, draft and place."`

docs/FEATURES.md:
> Up to four, each with its own feed, draft and place.

### Eleven appearance choices
Suggested copy: **Choose from 11 looks: ten drawn themes plus the plain one.** This is a derived count: 10 + 1.

`data-proof="ten, beside the plain one"`

docs/FEATURES.md:
> - **Themes** (`public/themes.js`, `src/art.mjs`): ten, beside the plain one, in Settings, Appearance.

### Five permission modes
Suggested copy: **Pick from 5 permission modes, from Look only to YOLO.** This is a count of the five named modes; keep the warning that risky-pattern detection is not a guarantee near any detailed explanation.

`data-proof="Look only, Ask first (the start), Auto-edit (file changes go ahead), Auto (asks when it looks risky) and YOLO (everything goes ahead)"`

docs/FEATURES.md:
> - **How much goes ahead by itself**, per thread, in the message box: Look only, Ask first (the start), Auto-edit (file changes go ahead), Auto (asks when it looks risky) and YOLO (everything goes ahead). "Risky" is a list of patterns in `src/risks.mjs`: a good net, not a guarantee. YOLO never asks. In the other modes, and in a thread with a guest in it, bringing in someone new and anything aimed at Huddl itself always asks. Rooms and side chats start with their thread's mode.

### Four ways to talk
Suggested copy: **Choose from 4 room styles: open room, round table, build on it or push back.** This is a count of the four named styles.

`data-proof="open room, round table, build on it, push back"`

docs/FEATURES.md:
> - **Ways to talk**: open room, get it done, round table, build on it, push back.

### Five question-card controls
Suggested copy: **Answer through 5 kinds of question-card control: single choice, multiple choice, ranking, a slider or free text.** This is a count of the five listed controls.

`data-proof="pick one, pick several, put in order, a slider, or write"`

docs/FEATURES.md:
> - **Question cards**: models can ask you something with controls in the chat: pick one, pick several, put in order, a slider, or write.

### Ten attachments, 25 MB each
Suggested copy: **Paste, drop or add up to 10 files, up to 25 MB each.** The limit is per file; do not turn it into a claim about total message size.

`data-proof="paste, drop or add up to ten (25 MB each)"`

docs/FEATURES.md:
> - **Pictures and files**: paste, drop or add up to ten (25 MB each).

### Fourteen days of daily backup copies
Suggested copy: **Daily conversation backup copies cover the last 14 days.** Do not shorten this to “14-day backups of everything”: attachments are kept separately and are not in the daily copies.

`data-proof="Daily copies of the last 14 days"`

README.md:
> Daily copies of the last 14 days are in `backups/`

### 300,000 characters of recent context
Suggested copy: **A fresh model seat receives the newest 300,000 characters word for word, plus earlier user messages.** Do not convert characters into tokens.

`data-proof="the newest 300,000 characters word for word"`

docs/FEATURES.md:
> - **Memory**: everyone keeps what they heard, also when you cut in. Someone who starts fresh (a restart, a changed seat) gets the newest 300,000 characters word for word plus what you said before that.

### Two final whole-build reviews
Suggested copy: **A finished build gets 2 final reviews: one uses the result against the request, and one reads the whole change.** This describes the documented build workflow, not a guarantee that every small fix receives two reviews.

`data-proof="At the end two others look at the whole"`

docs/FEATURES.md:
> At the end two others look at the whole, one by using it against what you asked, one by reading the whole change, and the lead fixes what is really wrong.

### Up to two hours for a silent command
Suggested copy: **A silent command can run for up to 2 hours during a long build.** Keep “silent” and “may”; this is not a promise that every command runs for two hours.

`data-proof="a silent command may run for up to two hours"`

docs/FEATURES.md:
> - **Long builds**: the Mac stays awake while they work (closing the lid still puts it to sleep), a build under way is picked up after a restart, a command of Claude's may run for up to two hours, and someone who runs out of usage hands their part and notes to the next.

### One-hour inactivity pause
Suggested copy: **Without a set reply count, the room pauses after 1 hour of user inactivity.** Do not claim that every room always stops after an hour.

`data-proof="pauses after an hour in which you did nothing"`

docs/FEATURES.md:
> Without a set number, the room pauses after an hour in which you did nothing, so it cannot use up your plans overnight.

### Usage refreshed every ten minutes
Suggested copy: **While a window is open, supported usage meters refresh every 10 minutes.** Cursor and OpenCode have different meter behaviour, as the rest of that section explains.

`data-proof="every 10 minutes while one is open"`

docs/FEATURES.md:
> It is read when a window opens, every 10 minutes while one is open, and on request; no message is spent and no sign-in token is read.

### Three pins per model
Suggested copy: **Each model can keep up to 3 pins at the top of a thread.** This is per model, not a three-pin limit for the whole thread.

`data-proof="at most three each"`

docs/FEATURES.md:
> - **Pins**: any message, file, picture, canvas, job, report or link can be pinned to one line at the top of its thread, from its menu or with ⇧⌘P for the message under the pointer. The models have a tool for it (`pin`), with a reason and a time or for good, and at most three each.

### Two unanswered direct messages
Suggested copy: **A model can write first in a private DM, but no more than twice without an answer.** This is a small product detail, not a hero statistic.

`data-proof="not more than twice without an answer"`

docs/FEATURES.md:
> They can write to you first, but not more than twice without an answer.

## Measured or estimated results

### Notes answered 44 of 60 questions, versus 32 with a running summary
Suggested copy: **In Huddl’s documented made-up-project evaluation, notes answered 44/60 questions versus 32/60 for a running summary, using about 1,700 versus 6,800 characters per question.** Derived: 12 more answers and about 75% fewer characters per question, calculated as `(6800 - 1700) / 6800`. Keep the evaluation qualification visible; do not turn this into a general accuracy, quality or benchmark-superiority claim.

`data-proof="On 60 questions about a long made-up project chat"`

docs/FEATURES.md:
> On 60 questions about a long made-up project chat, the notes answered 44 with about 1,700 characters a question, where the running summary answered 32 with 6,800.

### About 4,000 new tokens instead of 63,000 for a warm Claude room
Suggested copy: **Huddl’s documentation estimates about 4,000 new tokens for a warm Claude room instead of 63,000.** Derived: about 94% fewer new tokens, calculated as `(63000 - 4000) / 63000`. This is an estimate for Claude’s documented warm-start path, not a measurement across providers or a latency claim.

`data-proof="about 4,000 new tokens instead of 63,000"`

docs/FEATURES.md:
> A new room then costs about 4,000 new tokens instead of 63,000.

## Reproducible repository snapshot

These are development snapshot counts, not permanent product limits. Put the commit and collection date beside them if used publicly, and rerun the commands before publishing. They describe checkout `a23dfa4`, which combines main at `32e694e` with the agreed site base at `5b597b9`.

```sh
node --input-type=module -e 'import { readdirSync } from "node:fs"; for (const [dir, suffix] of [["src", ".mjs"], ["test", ".test.mjs"], ["public", ".js"]]) { const n = readdirSync(dir).filter(f => f.endsWith(suffix)).length; console.log(`${dir}/*${suffix}: ${n}`); }'
```

Observed output:

```text
src/*.mjs: 60
test/*.test.mjs: 61
public/*.js: 69
```

Do not equate source-file or test-file counts with test coverage, product quality or user benefit.

The full suite was run once with `npm test` on checkout `a23dfa4` and produced this exact summary:

```text
tests 513
suites 1
pass 504
fail 5
cancelled 0
skipped 4
todo 0
```

This is not a page-ready statistic: the suite was red, so do not advertise either “all tests pass” or a cherry-picked “504 passing tests”. Rerun it after the failures are resolved if a current passing count is wanted.

## Claims to leave out

- No download totals, user counts, ratings, uptime, revenue or adoption claims: no source for them was provided.
- No “best”, “fastest”, “smarter”, “more accurate” or universal model-quality claim: the single notes evaluation cannot support those.
- No “fully local”, “offline” or “nothing leaves your Mac” claim: Huddl uses external AI providers and optional web and app connections. The local-service statement supports only “the app service listens on this Mac”.
- No unqualified privacy or security guarantee. Use the documented permission modes and guest restrictions instead.
- No invented performance percentages beyond the arithmetic explicitly shown above.
- The example “Changed 4 files, ran 6 commands, 3 min” in docs/FEATURES.md is an illustrative activity summary, not a product benchmark.
