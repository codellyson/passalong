---
title: Codex MCP server setup: add Passalong with codex mcp add
date: 2026-10-03
description: Add Passalong to Codex as an MCP server with codex mcp add, local or hosted, check it with codex mcp list, and let Codex take work and hand it in.
draft: false
---

Codex adds MCP servers with `codex mcp add`, either as a local command or as a hosted server at a
URL. Passalong works both ways. The local server is the one to use on your own machine: it knows
which repo you are in and can read files by path. Either way Codex gets every Passalong tool:
taking work, reporting progress, handing in with evidence, writing work down, and reading and
updating your projects' documents.

## Install

```sh
npm i -g passalong
codex mcp add passalong -- passalong mcp
passalong login
```

The second command adds this to your Codex config (`~/.codex/config.toml`):

```toml
[mcp_servers.passalong]
command = "passalong"
args = ["mcp"]
```

`passalong login` opens a page in your browser to approve; no password is typed in the terminal.
Work and documents live on the server, so the tools need you signed in before they can read or
write anything. Start a new Codex session to pick it all up.

## Or add the hosted server

Where you cannot install anything, add the hosted server by its URL instead:

```sh
codex mcp add passalong --url https://passalong.dev/v1/mcp
```

Codex opens a Passalong page in your browser to approve, and keeps the sign-in itself. If it ever
asks again, run `codex mcp login passalong`. The config entry is a URL rather than a command:

```toml
[mcp_servers.passalong]
url = "https://passalong.dev/v1/mcp"
```

The hosted server has the same tools, but it cannot see your repo or read a file by its path.

## Check it worked

```sh
codex mcp list
```

`passalong` should be listed as enabled. The local server shows `passalong mcp` as its command; the
hosted one shows its URL with `OAuth` as its auth. `codex mcp get passalong` prints one entry in
full. Then, in a session, ask:

> What is on my Passalong board?

## Make every session check first

Claude Code gets hooks from `passalong setup` that tell each session what it is holding. Codex does
not have those, so add a line to your `AGENTS.md` instead, which Codex reads at the start of every
session:

```markdown
At the start of a session, check Passalong for work you
are holding. Before ending, hand it in or pass it back,
and write what you learned into the project's documents.
```

## What to try first

- **Do the work.** "Take the next Passalong work and do it." Codex claims it, reports as it goes,
  and hands it in with evidence.
- **Write work down.** "Write this down as Passalong work: make sign-out work from the settings
  page, and say what done looks like."
- **Write down what it found.** "Write down the bugs you noticed but did not fix, one each."
- **Keep what you learned.** "Update this project's Passalong documents with what we learned this
  session, and add a line to its Log."

With Passalong connected, the agent can run the whole loop itself: write down the bugs it finds,
take work that is waiting, report progress, hand it in with evidence, and write what it learned into
the project's documents. Finishing is final; if something is not right, anyone on the team can
reopen it with the reason.

## Screenshots

Give Codex the image's file path. It adds the picture with `add_file` to the work or the hand-in it
belongs to.

## If something is off

- **`passalong` is not in `codex mcp list`.** Run the `codex mcp add` command again, and check
  that `passalong` is on your `PATH` (`which passalong`).
- **You added both.** Two entries with the same tools confuse a session. Keep one and remove the
  other with `codex mcp remove <name>`.
- **Codex does not use the tools.** Start a new session: servers are loaded when a session starts.
- **The tools say you are not signed in.** Run `passalong login`, then start a new session.

Carrying one piece of work from session to session by hand? See [the HANDOFF.md
pattern](/learn/handoff-md).

Setting up a different client? See [Claude Code](/learn/setup-claude-code),
[ChatGPT](/learn/setup-chatgpt) or [Claude](/learn/setup-claude), or [connect your
tools](/connect) for all of them.
