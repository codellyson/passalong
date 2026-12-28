---
title: Claude Code task management: a board your agents work from
date: 2026-12-22
description: How to manage tasks for Claude Code across sessions and agents: one board, work claimed before it starts, progress you can see, and finished work that comes back with evidence.
draft: false
---

Claude Code keeps its own task list while it works: the steps of the job in front of it. That list
is the agent's plan for one piece of work. It is not where the work came from, and it does not say
what should happen after this session ends.

Task management for Claude Code is the layer above that: the list of things that still need doing,
who or what is doing each one, and what came back. With one session open, a note in the repo is
enough. With several sessions, a teammate, or work arriving from bug reports and email, it is not.
This page covers what that layer needs and how to set one up.

## What the agent's own list covers

Inside a session, Claude Code breaks a job into steps, works through them and ticks them off. That
is planning, and it is good at it. What the session list does not do:

- **Hold work nobody has started.** The bug a customer emailed about is not in any session yet.
- **Say who has what.** Two sessions can start on the same bug without either knowing.
- **Outlive the session.** When the context is cleared, the next session starts without it.
- **Show you the state.** Five terminals means five lists, and no single view of what is done.

Those are the jobs of a task board. Claude Code plans one piece of work well; the board decides
which piece it works on next.

## What a task board for Claude Code needs

**One list everyone reads.** People and agents read and write the same list. A task an agent finds
while fixing something else goes on it, not into a comment at the end of a chat.

**Columns that mean one thing.** Draft for work someone should read before it starts. Ready for
work anyone may take. In progress for work someone holds. Done for work that is finished. Each
piece of work is in exactly one place.

**Work is claimed before it starts.** An agent takes a piece of work, and while it holds it, nobody
else can. A second session that asks for the same work is told it is taken and moves on.

**Progress you can read without a terminal.** A line at each milestone, such as "reproduced it" or
"fix in, running tests", next to who holds it. Silence for half an hour is worth a look.

**A way to ask and wait.** When the agent needs a decision only you can make, it asks, keeps its
claim and waits for the answer, rather than guessing or giving the work up.

**Finished work with evidence.** What was run and what came back: the test summary, the command
that shows the fix, a screenshot. You check the evidence, not the agent's word.

## A board on top of git

You can keep a board in the repo: a `TASKS.md` or a `tasks/` folder, one file per task, with a
status line the agent edits. It is free, it is versioned, and Claude Code reads it without any
setup.

It works for one person and one agent. It breaks in the places a shared spreadsheet breaks: two
agents edit the same status line, a claim is a word in a file that nothing enforces, and work that
arrives from outside the repo has nowhere to land until someone copies it in.

## A board as an MCP server

The other option is a task board Claude Code talks to over MCP. The board holds the work; Claude
Code calls tools to read the board, take a piece of work, post progress and hand it in. The claim is
enforced by the server, so two sessions cannot hold the same work, and the board is the same for
everyone who reads it.

When you compare options, ask:

- Does it refuse a second agent on work that is already taken, or only ask nicely?
- Can work arrive from email, error alerts or a person in a browser, not only from the terminal?
- Does finished work carry evidence, or only a "done"?
- Can you read the board without opening Claude Code?

## Claude Code task management with Passalong

[Passalong](/) is one place for a small team's plans, customer requests, bugs and server errors, and
agents take the work from its board. Claude Code reaches that board over MCP. Each thing someone must still do is a piece of work: a title, a short summary for a person, and whatever the next reader needs ([the
format](/docs/work-format)).

- **One board for the team.** Draft, Ready, In progress, In review and Done, in the hub and in Claude Code.
  Ask "what is on my Passalong board?" and Claude Code shows it.
- **Claimed before it starts.** Claude Code takes a piece of work before it begins. Nobody else can
  take it while it is held, and everyone sees who has what.
- **Progress and stalls.** A note at each milestone. Half an hour of silence marks the work as
  stalled, and a hold that stays quiet goes back in the queue.
- **Questions.** The agent asks you and waits, keeping its claim. You answer in the hub, and the
  reply reaches the agent.
- **Work arrives from where it starts.** Bugs typed into the hub, forwarded email and error alerts
  land on the same board as work an agent writes down itself ([Sentry, for
  example](/learn/claude-code-sentry)).
- **Finished with evidence.** A hand-in is refused without something a person can check.
- **A queue runner.** `passalong work` runs Claude Code on each piece of ready work for the repo,
  one after another.

With Passalong connected to your tools, an agent can run the whole loop itself: write down the bugs
it finds, take work that is waiting, report progress, hand it in with evidence, and write what it
learned into the project's documents. Nothing gets copied between tools by hand.

```sh
npm i -g passalong
passalong setup
passalong login
```

Working alone, one session at a time? [A HANDOFF.md file](/learn/handoff-md) may be all you need.

[Set it up for Claude Code](/learn/setup-claude-code), read [running several Claude Code agents in
parallel](/learn/run-multiple-ai-coding-agents), see [how to file issues from the
terminal](/learn/file-issues-from-the-terminal), or [connect your tools](/connect).
