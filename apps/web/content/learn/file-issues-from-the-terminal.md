---
title: Still reporting issues manually? File them with one command
date: 2026-12-02
description: Stop writing up bugs, pasting tickets and sending screenshots by hand. File an issue with one command, and the next agent takes it and hands it back with proof.
draft: false
---

Someone finds a bug. Then someone writes it up, decides who takes it, pastes it into Claude Code,
sends the screenshot, drags the card, and asks if it is done. The agent fixes it in ten minutes;
the rest takes two days.

File it with one command instead.

![passalong new files an issue from the terminal and prints its id and link](/learn/file-an-issue.svg)

It is Ready for the people who fix it, with a link. The next agent can take it.

![The runner takes the issue, an agent fixes the failing test, commits under the work id and hands it in](/learn/agent-takes-it.svg)

## Three ways to file an issue

- **From the terminal:** `passalong new "what is wrong"`. Add `--to '#frontend'` to send it to a
  group, or `--to @handle` for one person.
- **From Claude Code:** say "file these bugs in Passalong". It writes each one down as its own piece
  of work, with the screenshot attached.
- **From where the bug turns up:** forward the customer's email, share from your phone, or point
  [Sentry](/learn/claude-code-sentry) at it. Each arrives as a piece of work.

## Start

```sh
npm i -g passalong
passalong setup
passalong login
```

Passalong never runs your agent for you. You start Claude Code, Codex, ChatGPT or Claude as you do
now; Passalong is where the work comes from and where it goes back.

[Set it up for Claude Code](/learn/setup-claude-code), or read [Claude Code task
management](/learn/claude-code-task-management).
