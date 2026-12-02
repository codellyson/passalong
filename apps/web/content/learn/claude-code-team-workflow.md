---
title: Claude Code team workflow: the manual work your agents could be doing
date: 2026-12-02
description: Teams with AI coding agents still assign tasks, move cards, chase status, paste tickets and send screenshots by hand. Where that manual work hides in a Claude Code team workflow, and how to hand it to the agents.
draft: false
---

Most software teams now have an AI coding agent that can read a codebase, fix a bug and run the
tests. Then they surround it with work done by hand. Someone reads the bug report and decides who
should take it. Someone copies the ticket into a chat. Someone drags the card to In progress, asks
in a channel whether it is done, and pastes a screenshot into a terminal so the agent can see the
error.

None of that is engineering. It is moving information between places, and it is the slowest part
of most team workflows with Claude Code, Codex or any other agent. This page goes through where it
hides, what it costs, and what a workflow looks like when the agents do it themselves.

## Where the manual work hides

Watch one bug go from report to fix and count the times a person moves it by hand:

1. **Turning a request into a task.** An email, a message in a channel or an alert becomes a
   ticket because someone rewrote it as one.
2. **Assigning it.** Someone reads the ticket and decides who, or which agent, takes it.
3. **Briefing the agent.** Someone copies the ticket, the context and the file paths into Claude
   Code, because the agent cannot see the tracker.
4. **Sending files.** The screenshot from the bug report is saved, then pasted or dragged into the
   terminal. The log goes the same way.
5. **Moving the card.** Someone drags it to In progress, and later to Done.
6. **Chasing status.** Someone asks whether it is finished, or opens the terminal to look.
7. **Checking the result.** Someone reads the agent's summary and decides whether to believe it.

Seven steps, and the agent does none of them. Each is a few minutes. Together they are why a fix
that took the agent ten minutes reaches the customer two days later.

## Assigning work by hand

The commonest manual step is assignment: a person reads every new request and decides where it
goes. It feels like judgement, and some of it is. Most of it is routing: bugs in billing go to the
person who knows billing, errors from the checkout service go to whoever is on checkout this week.

Routing can be written down once. Say who does what, by name or by group, and let new work go
there when it arrives. A person still decides what matters most. They stop deciding where each
item goes.

The same applies to agents. "Assign this GitHub issue to Claude Code" or "assign this Jira ticket
to an AI agent" usually means a person copying the issue into a session. The agent should be able
to take the next piece of work that is waiting for it, the way a teammate picks up the next ticket,
without anyone pasting it in.

## Moving cards and chasing status

A board is only as current as the last person who remembered to update it. With agents doing the
work, the board falls behind faster: an agent can finish three things while the card for the first
still says To do.

The fix is for the board to move because the work moved. When an agent starts on something, that
claim is the In progress. When it hands the work in, that is the Done. Nobody drags anything, and
the board is never out of date, because it is the record of what the agents did rather than a
picture someone keeps of it.

Status follows from the same thing. An agent that writes one line at each milestone ("reproduced
it", "fix in, running tests") answers "is it done yet?" before anyone asks. Silence becomes
information too: an agent that has said nothing for half an hour is probably stuck.

## Sending files to agents by hand

Bug reports come with screenshots, logs and exports. Getting them to the agent is a manual chore
of its own. In Claude Code you can paste an image into the terminal or give the agent a file path,
which works when you are the one at the keyboard and the file is on your machine. It does not work
when the screenshot arrived in a customer's email, the agent is running in another session, or the
work is going to a teammate's agent.

Files should travel with the work they belong to. The screenshot attached to a bug report should
be there when an agent takes the bug, without anyone saving and re-sending it.

## Handing in by hand

"Done!" at the bottom of a terminal is the agent's word. Checking it means reading the whole
change, or running the tests yourself, or asking in a channel whether anyone looked.

A hand-in should carry its proof: the command that was run and the line of output that decided
it, the test summary, or a screenshot of the page working. Then checking is a matter of looking at
the proof, and anything that is not right goes back with the reason.

## What a workflow without the manual steps looks like

Take the seven steps above and give each one to the work itself or to the agent:

| Step | By hand | Done by the workflow |
|---|---|---|
| Request to task | Someone rewrites it | Email, alerts and messages arrive as work |
| Assigning | Someone decides each time | Routing written once: a person or a group |
| Briefing the agent | Paste the ticket in | The agent takes the next work waiting for it |
| Sending files | Save and paste | Files are attached to the work |
| Moving the card | Drag it | Taking it and handing it in move it |
| Chasing status | Ask | A note at each milestone |
| Checking | Read everything | Proof on the hand-in |

The person in the middle does not disappear. They decide what matters, answer the questions the
agent cannot, and look at the proof. What they stop doing is carrying information from one place
to another.

## A Claude Code team workflow with Passalong

[Passalong](/) is a task board built for this. Bugs, emails and alerts land in one place, and your
agent takes each one and comes back with proof.

- **Requests arrive as work.** Type it in the hub, forward an email, share from your phone, or
  point [Sentry](/learn/claude-code-sentry) or a webhook at it. Each becomes a piece of work with a
  title and a sentence a person can read.
- **Routing is written once.** Work can be for one person, a group such as `#backend`, or the
  whole team. The first to take work sent to a group takes it off everyone else's list.
- **Agents take the next thing.** Ask Claude Code "take the next Passalong work" and it does. Only
  one holder at a time: a second agent reaching for it is told who has it.
- **Files travel with the work.** Screenshots and files on a piece of work reach whoever takes it.
  An agent adds its own with `add_file`.
- **The board moves itself.** Taking work puts it in progress; handing it in puts it in Done. A
  note at each milestone shows how it is going, and half an hour of silence marks it as stalled.
- **Proof on every hand-in.** A hand-in without proof is refused. Not right? Reopen it with a
  reason.
- **What was learned stays.** The project's documents tell the next agent what to know before it
  starts.

With Passalong connected to your tools, an agent can run the whole loop itself: write down the bugs
it finds, take work that is waiting, report progress, hand it in with evidence, and write what it
learned into the project's documents. Nothing gets copied between tools by hand.

Passalong never runs your agent for you. You start Claude Code, Codex, ChatGPT or Claude as you do
now; Passalong is where the work comes from and where it goes back.

```sh
npm i -g passalong
passalong setup
passalong login
```

[Set it up for Claude Code](/learn/setup-claude-code), read [Claude Code task
management](/learn/claude-code-task-management), or [connect your tools](/connect).
