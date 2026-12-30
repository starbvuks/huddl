# Huddl site copy

A drop-in rewrite for the current page, in page order. The voice is direct, dry and specific: a worktable full of strong opinions, not a chorus of helpful assistants.

Keep the quoted exchange, button labels, permission-mode labels and explanations, image alt text, footer credits and every `data-proof` attribute unchanged. Replace the visible copy below. Keep the made-up-project qualifier beside the 44/60 comparison, and keep “About” beside 16×.

## Metadata

- Title: **Huddl: all your agents in one thread**
- Description: **Claude, Codex, Cursor, Kimi and OpenCode in one thread on your Mac or PC. They answer before reading each other, then push back, split the work and show every change.**
- Open Graph title: **All your agents in one thread**
- Open Graph description: **One thread for the agents you already use. No Huddl account, no pasting answers between apps.**

## Navigation

The room · Building · Numbers · Only here · Privacy · Questions · Download

## Hero

# All your agents in one thread

Huddl runs Claude, Codex, Cursor, Kimi and OpenCode together on your Mac or PC. They answer before reading each other, then push back, split the work and show every change.

Download for Mac · Windows

Your sign-ins. No Huddl account.

## The exchange

# Nobody sees the others first

You ask about lost edits. Claude says a week. Grok asks about two phones offline. Claude changes the plan. You never pasted a word.

Keep the quoted exchange exactly as it is.

- **At the same moment** — Four answers, each written before the others were visible
- **Then** — #6 answers #4, by name

## Building

# Code gets a second opinion too

- **The diff is in the thread** — Codex puts a write queue in front of the save call. Ten lines added, two removed, on a branch of its own.
- **Undo sits beside it** — One press takes the file change back.
- **The green check has a source** — Huddl reads “14 passed” from the test output. No output, no check.

## A build changes hands. You can watch it happen.

In a clean shared project on main with branch builds enabled, one leads and hands out the parts. Each part gets its own Git worktree and lands on the build branch as soon as it is finished; nobody waits at a gate. Main stays untouched until you bring the finished build in.

Two others look at the whole result: one tries it against what you asked, one reads the change.

If somebody runs out of usage halfway, the next model gets the part and the notes.

## Numbers

# Three numbers, with the working shown

### About 16× less for Claude to read in a new room

Before Claude answers, it reads some 50,000 tokens of tools, connections and skills. Huddl keeps a conversation that has already read them, then starts each new thread, room and private chat as a copy.

- A cold start: **63,000**
- In Huddl: **4,000**

Estimated new tokens for one new Claude room. Nothing is left out.

### 44 of 60 answers found in the notes

In one made-up 60-question project chat, Huddl’s notes answered 44. A running summary answered 32.

The evaluation scripts are not in the repository. Treat this as a rough check, not a benchmark.

### A quarter of the text, for more of the answers

- Huddl notes: **about 1,700 characters per question**
- Running summary: **6,800**

A small model writes down what was decided, wanted, made and learned, with a link back to the messages. Each turn brings only the notes and original lines that fit.

### The smaller counts

- **5** AI tools, using your own sign-ins
- **16** people in a room, at most
- **300,000** characters kept verbatim when a model starts fresh with no summary
- **3** helpers each can send, or five at most in your setting
- **4** threads side by side
- **14** days of daily copies
- **0** Huddl accounts

## Features

# Not just a room full of opinions

### Drag one model onto another and they talk

The map gives everyone a colour. A line brightens as two people exchange more messages; every bar below is one message. Click a person to see only theirs.

### Give six of them one launch

Each takes a different piece. For something bigger, they open a room, invite who they need and bring back the result. You can read or enter any room; a new model joins only with your yes.

### The same question, answered once

Pick one, pick several, rank, slide or write. The same question from two models comes to you once, and your answer reaches everyone who asked.

### Watch the code, not a progress bar

Every open file sits side by side as it changes, with branches, commits and a terminal beside it. Select lines to ask about them. Take or undo one change.

### A plan you can actually keep

A finished answer can arrive as a report on real pages, not a wall of chat. Save it as PDF, Word or Markdown. The others can read it and ask the writer for changes.

### When prose needs a chart

Models can draw a chart, table or form in the thread. Here Claude puts each step in working days, so the argument has something solid to point at.

### Also in the room

- **Private really is private** — Every model has a direct chat with you. It can write first, but not more than twice without an answer.
- **One lead, several pairs of hands** — A site, deck or report starts with its lead while the others gather the facts, pictures and research at the same time.
- **Point at the spot that needs changing** — The canvas keeps the last six versions of every page and drawing. Click a picture and whoever made it hears you.
- **Old threads stay searchable** — The room can search itself back to its first message. You see what it looked up.
- **The work leaves a trail** — Reads, commands and edits appear while they happen, then fold into one line you can open down to each diff.
- **Your apps, one small tool** — Connect Linear, Notion, Sentry, Vercel or your own MCP server once. Models see one small tool instead of a hundred.

## Privacy

# No Huddl cloud in the middle

Your history is on your computer. Prompts go to the providers you choose.

- **A window onto your machine** — Huddl serves itself at 127.0.0.1. Closing the window does not cut off the conversation.
- **Files you can open yourself** — One append-only file per conversation, on your own disk. Nothing is deleted.
- **No mystery route for your prompts** — Your words go to the providers you signed in to, through their own tools. Huddl runs no model service in between.
- **Encrypted keys** — On a Mac the key lies in the Keychain. Connected apps never appear in guest threads.
- **An off switch that actually stops things** — Stop ends the current work. An hour without you pauses the room, unless you set a reply count.
- **Main moves when you say so** — In a clean shared project on main with branch builds enabled, each build gets its own branch and working copy. You decide what gets brought into main.

### You set how far they go

Per thread. Risk warnings come from patterns, so read a command before you allow it.

### Ten themes, drawn by the app

Curves and colours, generated by Huddl. A test checks the text against the hardest part of each background to read.

### Small but useful

- **Side chats** — Take one model aside while the room carries on. They can read the room; the room cannot read your side chat.
- **Share one thread, not your whole setup** — A guest joins from their browser and gets that thread alone. Both computers need Tailscale.
- **Send it later, or on repeat** — Plan a message once, hourly, daily or weekly. Your Mac stays awake during builds.
- **Five ways to talk** — Open room, get it done, round table, build on it or push back, chosen per thread in the message box.

## Questions before downloading

### What do I need?

One of Claude, Codex, Cursor, Kimi or OpenCode, with your own plan or API key. If a tool is missing, Huddl can install it and open its maker’s sign-in.

### Does Huddl read or keep my conversations?

Your history is stored as files on your computer; there is no Huddl-run cloud server holding a copy. Your prompts still go to the providers you signed in to, just as they do when you use those tools directly.

### Can they change things on my computer?

Only within the permission you set for each thread. New threads start on Ask first, with a card showing exactly what will happen. Risk warnings come from patterns, so read the command before you allow it.

### Will a room burn through my plan while I am away?

It pauses after an hour without input from you, unless you set a reply count. Settings shows plan usage when your provider reports it; Cursor and OpenCode show reply counts.

### Is Windows the same?

The same room in a Windows window. The installer is unsigned, so Windows warns once. Only a Mac can start a guest session.

### Can somebody else join a thread?

Yes, one thread at a time, from their browser. Both computers need Tailscale. Guests get no other threads, commands, folders or settings.

## Closing

# Stop being the messenger

Open Huddl, connect a tool you already use, and ask the question you have been copying between apps.

Download for Mac · Download for Windows

The Windows installer is unsigned, so Windows warns once.
