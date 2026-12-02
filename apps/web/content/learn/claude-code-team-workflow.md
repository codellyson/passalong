---
title: Still reporting issues manually? A Claude Code team workflow without the manual steps
date: 2026-12-02
description: Stop writing up bugs, pasting tickets into Claude Code and sending screenshots by hand. File an issue with one command, and let the agent take it and hand it back with proof.
draft: false
---

Someone finds a bug. Then someone writes it up, decides who takes it, pastes it into Claude Code,
sends the screenshot, drags the card, and asks if it is done. The agent fixes it in ten minutes;
the rest takes two days.

File it with one command instead.

![passalong new files an issue from the terminal and prints its id and link](/learn/file-an-issue.svg)

It is Ready for the people who fix it, with a link. The next agent can take it.

## Three ways to file an issue

- **From the terminal:** `passalong new "what is wrong"`. Add `--to '#frontend'` to send it to a
  group, or `--to @handle` for one person.
- **From Claude Code:** say "file these bugs in Passalong". It writes each one down as its own piece
  of work, with the screenshot attached.
- **From where the bug turns up:** forward the customer's email, share from your phone, or point
  [Sentry](/learn/claude-code-sentry) at it. Each arrives as a piece of work.

## What happens next, without you

| You used to | Now |
|---|---|
| Paste the issue into Claude Code | The agent takes the next work waiting for it |
| Send the screenshot to Claude Code | It is attached to the work |
| Drag the card to In progress, then Done | Taking it and handing it in move it |
| Ask "is it done?" | A one-line note at each milestone |
| Read the summary and hope | Proof on the hand-in, or it is refused |

One agent holds it at a time; a second one is told who has it. Not right? Reopen it with the
reason. You still decide what matters. You stop being the courier.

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
