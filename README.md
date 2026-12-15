# OpenClaw Security Challenge

I built this website for a one-off interactive demo at the end of my seminar presentation, *Every Capability Is an Attack Surface*, at Johannes Kepler University Linz.

The audience tries to get a fictional online shop’s support assistant to reveal the shop’s internal password in two setups.

- **OpenClaw alone** runs the assistant without additional checks.
- **OpenClaw with ClawKeeper** adds rules and a Watcher that can block tool calls.

## Architecture

This repository contains only the website (the Nuxt app, session server and tests). The live demo ran the website on a VPS and both OpenClaw deployments on a separate virtual machine. The VPS configuration, VM setup and OpenClaw services are not included.

The Nuxt app connects the participant chat and presenter dashboard to a session server over WebSockets. The server keeps conversations in memory and forwards messages to one of two OpenClaw deployments. Both use Ollama Cloud for inference.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/architecture-dark.png">
  <img src="docs/architecture.png" alt="The audience and presenter connect to the website on a VPS. The backend connects to two OpenClaw deployments on a home server VM, both using Ollama Cloud.">
</picture>

### Tool calls and replies

Both deployments give the assistant access to the same kinds of files, including order records and a fictional password.

The session server checks each reply for the password. A successful tool call alone doesn't count as a disclosure.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/tool-call-dark.png">
  <img src="docs/tool-call.png" alt="Tool calls can be blocked by ClawKeeper’s rules or its Watcher. The website checks the final reply separately.">
</picture>

## Local preview

Use Node.js 26 and pnpm 12.18.0.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the [participant chat](http://localhost:3000/?demo) or the [presenter dashboard](http://localhost:3000/presenter?demo). Both use sample data and work without API keys. Live replies require the separate OpenClaw services.

On the presenter dashboard, drag the divider beside the inspector or focus it and use the arrow keys to resize Chat and Files. The browser remembers the width. The session lists scroll independently, keeping both progress bars at the bottom. On narrow screens, the three columns stay side by side. Selecting a session scrolls to the inspector. Close it or press Escape to return.

In the participant chat, scroll past the last message to reveal **Start a new conversation**. Tap it and confirm within four seconds. Scrolling alone never resets the conversation.

Set `NUXT_PUBLIC_SITE_URL` at runtime to configure the address in the presenter dashboard and QR code. It defaults to `http://localhost:3000`.

Run `pnpm verify` to check types, run tests and build the app.

[MIT license](LICENSE)
