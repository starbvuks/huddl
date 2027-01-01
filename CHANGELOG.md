# Changelog

What changed for the people who use Huddl, newest first. The form is [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). It was written afterwards from the Git history, which has one tag so far (`v0.4.0`), so everything before it is under that version.

## [Unreleased]

## [1.6.1] - 2027-01-01

### Added
- New project: on the start of a thread, in the command search and wherever you pick a folder. Give it a name, and Huddl makes the folder next to your other projects, starts its history with Git and works there at once. Search for something that is not there, and it offers to begin it.
- A project from GitHub, GitLab, Bitbucket or Codeberg: paste its link where you pick a project, and it is brought here.
- A thread without a project gets one as soon as something is built in it: a folder of its own with a short name, next to your other projects. The chat says where it is. Until now that work lay in a folder inside Huddl that nobody would look for.
- Settings, New threads: where new projects go.

### Changed
- Every agent carries about half as many instructions. Most of them were a manual for drawing charts, read again with every step; the blocks used most stay, and the rest is a file they open when they need it.

### Fixed
- The right-click menus open at the pointer again. In 1.6.0 they came up in the middle of the chat.
- A project folder that was moved, renamed or deleted is said to be gone when you send something, instead of an agent failing with an error about something else.
- Cursor's meter is read again. Huddl typed before Cursor's tool was ready to listen, so the meter stood still and kept calling a week a month.

## [1.6.0] - 2027-01-01

### Added
- Bring in a conversation. A conversation you had with Claude Code, Codex or T3 Code in the same project can go on in Huddl: on the start of a new thread, under "Add someone" and in the command search. The same agent goes on with everything it remembers, and the original stays as it is. The others get what you asked for there, in your own words, and it is listed under "Asked for". If an agent cannot go on, the conversation comes in as text. Bring it in again later, and only what is new is added.
- Many screens at once. When you ask for something with several screens, one agent writes down what they all share, everybody makes a share of it from that very moment, and one brings it together at the end.
- Several wishes in one message, one of them with many screens: that one gets most of the people, and for each of the others somebody stays, so all of it starts at once.
- You hear from whoever is making something: a first word in the chat within seconds, and what they say while they work on their card.
- Work you judge by eye shows a first picture early, and two or three directions when it is a whole new look.
- Eighteen more agents can sit in a room: GitHub Copilot, Gemini CLI, Goose, Antigravity, Devin, Droid, Grok's own app, Pi, Oh My Pi, Amp, Kilo, Auggie, Qwen Code, Cline, Mistral Vibe, Kiro, Qoder and Junie. Settings, AI accounts shows the ones already on this computer, and "Add an agent" finds the rest, installs them and opens their sign-in.
- "Another ACP agent" takes any program that speaks the Agent Client Protocol, by the command that starts it. It is tried before it is kept.
- Found on this computer: Settings, Apps shows the apps you already set up for Claude Code, Codex, Cursor, OpenCode, Kimi, Gemini, VS Code, Claude and T3 Code, once each. Connect one or all with a click. Nothing starts before that, and keys are kept sealed.
- OpenUI is among the apps to connect: screens of real products, for design work.
- For each connected app you choose who can use it: everyone, or only some of your AIs.
- The skills and apps inside your Claude Code and Codex plugins work for everyone in a thread. Hooks and commands of a plugin stay with the app it was made for.
- Every AI knows which of your apps and skills there are and what they are good for, and reaches for one by itself when it fits.

### Changed
- Agents lose far less time to their own memory. Whoever had worked for an hour was handed every single step of everybody else, in one real project 700,000 characters at once, and had to sum itself up just to take it in. Now they hear what touches their own files and jobs, and the rest in one line for each person.
- Claude sums up a full conversation in a fraction of the words, because the room keeps the messages, decisions and jobs anyway. It writes its own jobs first, with the limits you set word for word.
- Codex works far longer before it sums up. It started over almost at the line where it has to sum up again, in one session 21 times within an hour, half a minute each. Huddl now sets a line of its own, and your Codex settings stay as they are.
- Kimi's meter says why it shows a month and no week, and a budget you set stays when a meter gets its right name.
- Somebody who starts fresh in a long thread reads the record of it and the last 50,000 characters word for word, instead of 110,000.
- One person designs. Whatever you judge by looking at it goes to the same one, as one piece of work with everything you said about the look, instead of being handed out screen by screen. They begin with real examples, change what is shared, and compare their pictures with the examples before they are done. The others build what is behind it. Huddl picks who has the best eye; you can choose in Settings, for all threads or for one.
- What you asked for goes before what they thought of themselves. Huddl used to look for your unfinished wishes only once the list was empty, and they kept it full with checks and extras of their own. In a long project, only trying something is no job of its own any more.
- Nobody can run a command that would close everything you have open, not even in YOLO. Huddl looks first whom a command would hit. Stopping one program works as before.
- At the end of a big job with many screens everybody tries another way through it at the same moment. Until now one went over all of it alone while the rest waited.
- Agents who make something read far less before they start.
- Settings, Apps says in plain words how each app stands (works, needs you to sign in, needs a key, does not answer and why), with the button that mends it. An app that stops is started again by itself.
- Long answers of an app come in parts, so nothing is cut away.

### Fixed
- Cursor's plan that starts over every seven days says "This week". Its own page calls it monthly, and Huddl went on with that word once it had used it.
- An OpenCode agent whose free use is up goes on ice until it is back, like every other agent. It used to show an error and keep its work.
- When Cursor's servers stumble, the agent tries again by itself and still knows the conversation. Its error used to stand in the chat as if it were the answer, and the agent sat still.
- Finished work always gets in. A merge that was cut off left a note in the project folder, and Git refused everything after it until somebody cleared it by hand. Huddl now puts back what the note points to, or keeps it in the stash, and goes on. It waits when somebody else holds the folder for a moment, and leaves uncommitted changes where they are unless both touch the same file.
- Agents no longer stand in line for a test while the computer has nothing to do. Huddl went by a number that is high on any Mac with many small programs; now it looks at how much of the processor and the memory is really in use.
- After an update, every agent hears how Huddl works now before its next step. One that sat still through two updates in a row was taken to know already.
- What one agent makes for the others, like the texts of a menu, is always connected. When it came in just after the shared ground was done, nobody heard of it.
- The version you open is a server? Huddl starts it anew after each change. It used to wait for that server to end, held back every later check, and collided with it at the next change.
- Finished screens no longer wait for a busy agent to sign off the ground they stand on.
- Finding a project: most of them were lost on the way, so Huddl often knew a handful out of hundreds. All of them are there now.
- "Bring in a conversation" opens in the middle of the chat. After picking a project it could land in the corner, under the buttons of the window.
- The start of a new thread is one tidy list: your projects, another one, or a conversation to bring in.
- When several make one product, the one who designs begins with the screen people see first at the same moment as somebody else lays the technical ground. Before, that screen went to whoever was free first.
- Pictures and texts made on the side have a limit too, so nobody draws while whole screens wait for somebody.
- The last pass over the look has a limit: the three things that strike first, then it is done. What could be nicer beyond that comes after.
- Trying a finished part begins as soon as that part is there. It used to wait for the slowest part of all, with several agents looking on.
- A server an agent left running no longer keeps them from starting the next job, or your message from reaching them. In a measured run that cost five minutes.
- Whoever saved their part and waits for what everybody builds on keeps it, and makes the next part meanwhile. It used to be taken away as stuck and made a second time by somebody else.
- OpenCode starts on a computer that never had it.
- Whoever had left a test server running got no more work until it ended. Now they get the next job right away.
- As long as something is still to be made, nobody is taken off to read what others finished.
- When nobody has answered you after twenty seconds, somebody else does.
- A plan that starts over every week is called a week, not a month.
- One job that waits for a certain agent no longer keeps everybody else from getting work.
- Programs installed with nvm, mise, volta, fnm, asdf, bun, pnpm, scoop or winget are found, also when Huddl was opened from the Dock or the Start menu.
- Behind a proxy, the AIs reach the tools of the room.
- OpenCode starts on a new Mac on which nothing has made its folders yet.
- When an AI is signed out in the middle of a thread, its message has a button to sign in.
- "Everybody busy" also works in threads set to "Get it done". There, whoever was free had been left standing around.
- A project that came to rest is checked once more against everything you asked for, also right after an update, and what is missing is handed out.
- Pictures from an app are seen as pictures, also when the app hides them in text or behind a link, and when it took long to answer.
- Grok's own app can use the tools of the room.
- Keys that were part of an app's command or address are kept sealed too, and no longer show in Settings.

## [1.5.0] - 2026-12-31

### Added
- Picking a project is new. Everything on the computer is found wherever it lies: on the desktop, in OneDrive, on another drive, with or without Git. Typing forgives mistakes, spaces and dashes, and also finds a project by its repository, its threads, or what it is. Each one says what it is made with and when it was last worked on.
- The folders of the computer can be looked through right there, from Home, Desktop, Documents or any drive, and a new one can be made. A path can be pasted, also one in quotes or of a file.
- A new thread shows the projects worked on last. When the message names a project, that one is offered instead.
- "Asked for" on the board: everything you asked for in a project, in your words, with what came of it, which files that changed, whether it is done, being made, waiting or broken, and whether it still works. From there you change it or take it back. What was only talked about has its own place, and one click has it made. Nobody has to keep the list, it is put together from the messages, the work, Git and the checks.
- In the code view the line at the bottom says for which words of yours the line under the cursor was written, who wrote it and where that was said.
- Whoever takes what you said writes a sentence before their first step: what they know already, or how they take it. It is there within seconds. Without a word for five minutes they are asked for one, and later ever less often.
- Everybody busy. While some are at work and others have nothing to do, everything you ever said in the thread is read again next to what was made of it, and everyone who is free gets a piece of what is missing, all at the same moment and each in another place. Every piece names the messages it comes from. When nothing is missing, nothing is handed out. It can be switched off for a thread or for all of them.

### Changed
- Somebody asked by name answers alone. The others hear it, and come in when they are spoken to.
- A question is over with its answer. Nobody goes "one step further" on it, puts it on the list of work or writes a report about it.
- Far fewer tests run. When something comes in, only the checks it can have to do with are tried right away. The rest is tried once nothing new came in for eight minutes, or after 45 minutes at the latest. Checks that name the same test files are one run, a file is run once, and what held as part of a bigger run on the same code is not run again.
- Claude sums up a long conversation at about 190,000 tokens instead of 365,000. Over two days of real work that comes to 23% less use, with the same steps.

### Fixed
- When the safety check of a model's maker stops a message, it is said in plain words at once instead of after three tries.
- Finding a project on Windows no longer goes through the folders where programs keep their data, and one made while it was looking is found too.
- What a Codex model did in the browser or with another tool stayed "running" until its whole turn was over, and what came of it was lost. Each step now ends when it ends and shows its result.
- On Windows, names of files and folders were shown with their whole path in several places, and commands with the whole path of PowerShell.
- On Windows, a command that failed in PowerShell could count as done, saving failed while another program held the file, and a tool installed after Huddl was only found after a restart.
- On Windows, risky PowerShell and cmd commands are asked about like the ones on a Mac, editing keeps the line ends of a file, the Preview finds the servers of a project, and folders with spaces open in File Explorer.
- The Windows window: a click on a notification opens it from the tray, files and folders can be dropped in, the taskbar says how many threads wait, F11, F5 and Ctrl+Alt+H work, the right click has copy link and save picture, and copy and paste work in the terminal.

## [1.4.2] - 2026-12-31

### Changed
- A picture, a page on the canvas or a document opens in a window over the app that takes the shape of the picture, instead of filling the middle of the app. Arrows go to the next one, the comments open beside it when there are any, and Escape or a click beside it closes it.
- Tests on a simulator go one after another, also those inside a script of the project and in different projects, so two of them no longer fill the memory. A simulator that a test turned on is turned off again once nobody needs it.
- On Windows, minimise, maximise and close have a strip of their own at the top. Nothing in Huddl lies under them any more, and Settings begins higher up.

### Added
- When an AI is signed in but does not start, its card says so and why, with a button that gets the newest version. The same is behind the dots of every account.

### Fixed
- Codex starts again next to an older version, plugins and tools with a dot or a space in their name. Before, it said "its process stopped", and had no models and no usage.
- Codex installs on Windows computers where its own installer ends with "The property 'OSArchitecture' cannot be found".
- Right after signing in, the models show up at once. Before, the list could come back empty until the next look.
- One AI that never answers no longer holds up the list of models of all the others.
- All nine tabs of the panel fit in a small window.

## [1.4.1] - 2026-12-30

The first version that anybody can download. Huddl is open source from here on, under the Apache License 2.0.

### Added
- Somebody whose plan has nothing left goes on ice by themselves, with the reason and the time next to their name, and comes back when there is usage again. Try again now is there for when you bought more.

### Changed
- What you ask for goes before what the models came up with themselves.
- When you say something again, because what was made did not settle it, it becomes one piece of work with all your words, goes first and to somebody else than before, and is held against them sentence by sentence before it counts as done.
- Being let down by how something looks or how slowly it comes along is understood as work, also when you do not say what to do.
- What is judged by eye is looked at while it is made and handed in with a picture, instead of with a test. Nothing is installed in your project for a proof.
- Models plan further ahead, start on what is only being tried, and lend a part to whoever is free, so fewer of them wait.

### Fixed
- A new thread starts with the models you have connected, also in a copy that had threads before. Without any, it says so and takes you to connecting one.
- Two OpenCode models in one folder no longer answer in each other's name or lose their tools.
- A check that says nothing was changed is not kept for later work, and an old check can be taken away.
- Pictures in a message stay for good, instead of leaving empty frames once the page had changed often enough.
- Before and after stand next to each other, and the other pictures share one row of the same height, with plain names.
- An answer that a model hands in twice is shown once.

## [1.4.0] - 2026-12-29

### Added
- While they work, a card at the end of the chat says who is at what, what is done so far, what Huddl is trying and for how long.
- The Preview tab shows a simulator or a phone live: use it, comment on it, read its log. Models can open and use an app on one.
- Files begins with the project: where the code is, its branch and repository, every copy somebody works in, and everything that runs from it, with its address.
- Huddl for Windows updates itself. A new version is downloaded in the background, a button in the sidebar says what is new, and one click puts it in. Threads and settings are copied first, and a version that does not start is undone.
- Usage, in Settings: tokens, cost, turns and time over any period, by provider, model, person, thread, project and purpose, with the biggest turns, the last hour and where each plan is heading. Also for one thread with all its rooms. Counting begins with this version.
- Huddl runs on Linux from source. The README says what is missing there.
- Tests, types and lint on macOS, Windows and Linux for every change.
- Documents for contributors: how it is built, how to take part, how to report a security problem.
- The chat says who moved to which room, with their faces and the way there.
- Models can put each other on ice and bring each other back when the user asks for it.
- The map shows the helpers somebody has at work.
- Whoever changes something you can see shows it: the message carries a picture of the screen before and after, and the line of somebody at work a small one. When there is no picture, it says why.
- The Preview tab is a toolkit for the web: an address bar, sizes of real devices alone or side by side in step, light and dark, console, network and checks, an element you point at with its styles and its file, values to try out, and a page next to the last commit. Everything in it can be handed to the models with one press.
- Models can look at any page that runs on this computer, at any size, without a browser or a window, and are told what went wrong in it.
- Codex can be signed in with a code, for computers where its page cannot come back to Huddl. It happens by itself when the usual way fails or says nothing.

### Changed

- Documents, pictures and canvas sheets open in the middle, with the lists still beside them, instead of over the whole window. The buttons that made a panel larger are gone; the panel goes as wide as it is dragged.
- Only the providers somebody has connected are offered. One that is installed but not signed in no longer shows its models.
- The second model of the same maker has a name of its own, and both wear the maker's colour.
- The code is in smaller files with one job each. What Huddl does is the same.
- Everything is formatted and checked with Biome.
- One quiet sign says that something is loading, in the middle of where it will be.
- Answers of several people to one message stand side by side, also when they were already at work. A setting puts them one after another.
- How they talk, for how long and who answers first are in one menu.
- The code view names everyone once: people on top, files below.
- Hints and short notes look like the menus, in every theme.
- On the map whoever works together hangs on one line, however many they are, and one room in a narrow panel is a row for each person.
- Going through the time on the map shows what was said in full.

### Fixed
- A finished part no longer waits for full builds of older parts, and nobody is asked again and again whether a build is through.

- Slow questions, like the state of Git, no longer hold up what somebody clicks. Threads, pictures and documents open at once.
- What is opened never appears late over something else.
- A picture that does not arrive is asked for again, and says so when it is gone.
- Closing one of two threads side by side no longer shows both on top of each other for a moment.
- The map says what somebody did in plain words, once, and the name stays whole.
- Windows that a model's tests and tools open on a Mac stay off the screen.
- A menu starts at what is chosen, not at its first line.
- The headings in the list of roles no longer carry the handle of a budget.
- Steps and pins move less in wide windows too, when the system asks for less motion.
- Keys can be stored on Windows when Huddl was started from PowerShell 7.
- A letter outside ASCII is no longer damaged when a request arrives in two pieces.

## [0.4.0] - 2026-12-29

The first tagged version. It began on 2026-12-26 as "Idea Room" and has been called Huddl since 2026-12-27.

### Added

- **The room**: several models hear one message at once, answer for themselves and talk to each other. Question cards, reactions, a shared board, side chats and direct messages.
- **Doing things**: models run commands, edit files and use a browser, with a say-so for each thread from Look only to YOLO. Commands that only look go ahead, file changes can be undone, Stop ends everything.
- **Work**: one leads, jobs have one owner, rooms for bigger work, a Git worktree for each part, one living version of a project, branches and pull requests, things planned for later, putting somebody on ice.
- **What they make**: reports, CVs and letters as Word or PDF, drawings, and a canvas that fills itself.
- **Code**: changes, branches and a terminal, any project file in tabs, and a view of what everyone writes while they write it.
- **Memory**: notes, a summary, search back to the first message, and what a team learned from a project.
- **The window**: up to four threads side by side, a map of who does what, ten themes, settings with search, shortcuts that can be changed.
- **Accounts**: sign in to each provider from Huddl, see how much of each plan is used, use providers with a key, connect apps once for all models.
- **Sharing**: let somebody else into one thread, over Tailscale.
- **Windows**: an app with an installer, tested on Windows on GitHub.

[Unreleased]: https://github.com/starbvuks/huddl/commits/main
[1.6.1]: https://github.com/starbvuks/huddl/releases/tag/v1.6.1
[1.6.0]: https://github.com/starbvuks/huddl/releases/tag/v1.6.0
[1.5.0]: https://github.com/starbvuks/huddl/releases/tag/v1.5.0
[1.4.2]: https://github.com/starbvuks/huddl/releases/tag/v1.4.2
[1.4.1]: https://github.com/starbvuks/huddl/releases/tag/v1.4.1
