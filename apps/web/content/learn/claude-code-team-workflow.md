---
title: Still reporting issues manually? A Claude Code team workflow without the manual steps
date: 2026-12-02
description: Teams with AI coding agents still assign tasks, paste tickets into Claude Code, send screenshots, drag cards and chase status by hand. The seven manual steps, and what replaces each one.
draft: false
---

Your agent fixes a bug in ten minutes. The fix reaches the customer two days later, because
everything around the agent is still done by hand: someone writes the ticket, assigns it, pastes it
into Claude Code, sends the screenshot, drags the card, asks if it is done, and checks the result.

None of that needs a person. Here is each step and what replaces it.

## Still reporting issues by hand?

One command files it. It is Ready for the people who fix it, with a link, and the next agent can
take it.

![passalong new files an issue from the terminal and prints its id and link](/learn/file-an-issue.svg)

Or say it to Claude Code: "file these bugs in Passalong". It writes each one down as its own piece
of work, with the screenshot attached.

## Seven manual steps, and what replaces them

| By hand | Instead |
|---|---|
| Rewrite the email or alert as a ticket | It arrives as work on its own |
| Decide who takes it, every time | Routing written once: a person, a group or anyone |
| Paste the ticket into Claude Code | The agent takes the next work waiting for it |
| Save the screenshot, paste it into the terminal | Files travel with the work |
| Drag the card to In progress, then Done | Taking it and handing it in move it |
| Ask "is it done?" | A one-line note at each milestone |
| Read the agent's summary and hope | Proof on every hand-in |

A person still decides what matters, answers what the agent cannot, and looks at the proof. They
stop carrying information from one place to another.

## The three that cost the most

**Assigning issues to Claude Code.** "Assign this GitHub issue to Claude Code" or "assign this Jira
ticket to an AI agent" usually means a person copying it into a session. The agent should pick up
the next piece of work waiting for it, the way a teammate picks up the next ticket.

**Sending screenshots to Claude Code.** You can paste an image into the terminal or give a file
path, which works when the file is on your machine. It does not work when the screenshot is in a
customer's email or the work is going to a teammate's agent. The file should be attached to the
work, so whoever takes it gets it.

**Checking "done".** "Done!" at the bottom of a terminal is the agent's word. A hand-in should
carry its proof: the command that was run and the line of output that decided it, or a screenshot
of the page working. Anything that is not right goes back with the reason.

## How Passalong does it

[Passalong](/) is a task board for exactly this. Bugs, emails and alerts land in one place, and
your agent takes each one and comes back with proof.

- **Requests arrive as work** from the hub, a forwarded email, your phone's share menu,
  [Sentry](/learn/claude-code-sentry) or a webhook.
- **Routing is written once.** Work goes to a person, a group such as `#backend`, or the team.
- **Agents take the next thing.** "Take the next Passalong work" in Claude Code. One holder at a
  time: a second agent is told who has it.
- **Files travel with the work.** Agents add their own with `add_file`.
- **The board moves itself.** Taking work puts it in progress; handing it in puts it in Done. Half
  an hour of silence marks it as stalled.
- **Proof on every hand-in.** A hand-in without proof is refused. Not right? Reopen it.

Passalong never runs your agent for you. You start Claude Code, Codex, ChatGPT or Claude as you do
now; Passalong is where the work comes from and where it goes back.

```sh
npm i -g passalong
passalong setup
passalong login
```

[Set it up for Claude Code](/learn/setup-claude-code), or read [Claude Code task
management](/learn/claude-code-task-management).
