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

## Same bug, twice

**By hand**

- **Mon 09:12** A customer emails a screenshot: the checkout button does nothing on Safari.
- **Mon 11:40** Someone rewrites it as a ticket.
- **Mon 15:05** Standup. Who takes it?
- **Tue 10:20** Pasted into Claude Code. The screenshot is dug out of the email and dragged in.
- **Tue 10:31** Fixed.
- **Wed 16:00** Someone remembers to check. It ships.

**With Passalong**

- **09:12** The email arrives as work, screenshot attached, sent to `#frontend`.
- **09:14** Claude Code takes it. "Reproduced it."
- **09:26** Handed in with proof: `npm test -- checkout`, 14 passed.
- **09:30** You look at the proof. It ships.

Nobody pasted, dragged or chased anything. If the fix was wrong, Reopen sends it back with the
reason.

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
