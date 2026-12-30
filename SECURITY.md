# Security

## Reporting a problem

Please do not open a public issue for it. Use **Report a vulnerability** in the Security tab of this repository; only the maintainers can read it. Say what somebody could do with it, how to repeat it, and which version and system you used.

There are no numbered support periods. Fixes go into the newest version.

## What Huddl protects, and how

**The server is for this computer only.** It listens on `127.0.0.1` and nowhere else. It answers only when it is addressed as `127.0.0.1` or `localhost`, takes changes only from its own page (`Origin`), and gives conversations only to its own page (`Sec-Fetch-Site`), so other websites in your browser cannot use it ([src/http/serve.mjs](src/http/serve.mjs)). It does not have a password: other programs that run as you can reach it, as they can reach your files.

**What a model wants to do goes through one gate**, [src/desk.mjs](src/desk.mjs). Each model gets a secret address of its own, so a request always carries the right name. How much goes ahead by itself is set for each thread:

| Mode | What happens |
| --- | --- |
| Look only | Models can read and search. Nothing they have writes or runs anything. |
| Ask first (the start) | You are asked before every step, except for looking, making a picture, and what you answered with Always. |
| Auto-edit | File changes go ahead. |
| Auto | Everything goes ahead that has no warning. |
| YOLO | Everything goes ahead. |

In every mode but YOLO, bringing in somebody new and anything aimed at Huddl itself asks each time. With a guest in the thread, that holds in YOLO as well.

**What a model draws cannot reach out.** Pages, charts and pictures made by models run in a frame without internet, storage or access to the room ([src/http/reply.mjs](src/http/reply.mjs)).

**Keys** for providers and connected apps lie encrypted in the data folder. The key that opens them is in the Keychain on a Mac and sealed by Windows on a PC. They are taken out of what models read and of what is kept ([src/redact.mjs](src/redact.mjs)), as far as they can be recognised.

**Guests** come in through a second server on the Tailscale address of your Mac, which listens only while somebody is invited. It shows one thread and answers a short list of requests ([src/guests.mjs](src/guests.mjs)).

## What it does not protect against

- **Warnings are patterns** ([src/risks.mjs](src/risks.mjs)). They catch what is common, not everything a command can do. A step without a warning is not a safe step.
- **An allowed command is not locked in.** It runs as you, in no sandbox.
- **What models read can mislead them.** A web page, a file or a mail can contain instructions. Huddl tells the models that such text is material, which helps and guarantees nothing.
- **The extra walls are on macOS only.** There, `sandbox-exec` also keeps some of the tools away from saved conversations and, in Look only, from your home folder. On Windows and Linux, Look only rests on the settings of each provider's own tool.
- **Providers read the conversation.** What is said in a thread goes to the provider of every model in it, under their terms.
- **Conversations are not encrypted** on your disk.
