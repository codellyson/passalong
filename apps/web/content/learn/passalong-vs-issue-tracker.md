---
title: Passalong or an issue tracker for AI coding agents?
date: 2026-12-22
description: Issue trackers are built for people following work. What changes when an AI agent does the work, when Passalong can replace your tracker, and when to keep it.
draft: false
---

Most teams already have somewhere work lives. When you start handing that work to AI coding agents,
the obvious move is to point the agent at a ticket. Many trackers have MCP servers now, so an agent
can read the ticket itself.

That works, up to a point. A tracker is built for people following work. An agent doing the work
needs a few things a tracker was not designed to give it. Passalong is built for both, and
what customers ask for arrives there too, so a small team shipping a product can plan and finish its
work without a second tool.

## Side by side

| | Issue tracker | Passalong |
|---|---|---|
| Built for | People planning and tracking work | People and agents planning the work and doing it |
| A ticket says | What someone wants, in their words | The same, plus a summary a person can read |
| Who has it | An assignee, usually a person | One holder, a person or an agent, released when it stops |
| Two agents on one ticket | Nothing stops it | The second is told it is taken |
| Progress | Status columns someone moves | A note per milestone; silence shows as stalled |
| Done means | Someone moved it to Done | A hand-in with evidence; anyone can reopen it |
| Bugs an agent finds | It tells you, if you ask | It writes them down, one per bug, with evidence |
| What the agent learned | Lost when the session ends | Written into the project's documents |
| What customers ask for | Copied over from another tool | Arrives in Requests and joins the board with one decision |
| Sprints, estimates, burndown charts | Yes | No |

## When Passalong replaces the tracker

If your team is a handful of people shipping a product, a board is most of what you use a tracker
for. Passalong has the board: Draft, Ready, In progress, In review and Done, across all your
projects. Work goes to a person, to a group or to whoever is free. Connect GitHub or GitLab and an
open pull request holds work in In review until it merges.

## When to keep your tracker

Keep it if you depend on sprints, estimates or reports for people outside the team. Passalong has
none of those. You can still hand agents their part of the work through Passalong:

1. Plan in the tracker, as you do now.
2. When a ticket is going to an agent, turn it into Passalong work. Your agent can do this: with
   your tracker's MCP server and Passalong both connected, ask it to "read the ticket and write it
   down as Passalong work".
3. The agent takes the work, does it and hands it in with evidence. Finishing is final; if it does
   not hold, reopen it with the reason.
4. Close the ticket.

## Where agents need more

**A ticket is written for a person.** "Login is broken for some users" makes sense to a teammate
who was in the standup. An agent starting cold needs what is wanted, where to look, what must not
change and how to check it is done. Without that, it guesses, and you review the guesses.
[A bug report template for AI coding agents](/learn/bug-report-template-for-ai-agents) shows the
difference.

**Assignment is not a claim.** A tracker assigns work to a person. Run several agents and nothing
stops two of them taking the same ticket, or tells you one has been stuck for an hour. Passalong
claims the work for one agent, shows who has it, and marks it stalled after half an hour of silence.

**Done is a status, not evidence.** In a tracker, done means someone moved the card. When an agent
did the work, you want to see what it ran and what came back before you trust it.

**Agents find more work than they were given.** A good agent notices the flaky test and the broken
page next door. In Passalong it writes each down as its own piece of work with evidence, rather
than fixing it in passing or mentioning it in a summary you skim.

**What the agent learned has nowhere to go.** A ticket closes and the comments sink. In Passalong
each product is a project, and its documents hold what to know: how it is built, what was decided,
what to avoid. Agents read them and write what they learned back, so the next one starts knowing
it.

## The whole loop

With Passalong connected to your tools, an agent can run the whole loop itself: write down the bugs
it finds, take work that is waiting, report progress, hand it in with evidence, and write what it
learned into the project's documents. Nothing gets copied between tools by hand.

It works from Claude Code and Codex, and from ChatGPT and Claude as a connector.

```sh
npm i -g passalong
passalong setup
passalong login
```

[Connect your tools](/connect), or read about [running several agents at
once](/learn/run-multiple-ai-coding-agents).
