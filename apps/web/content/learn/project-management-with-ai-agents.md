---
title: "Project management with AI agents: a guide for small teams"
date: 2026-12-22
description: How a small team plans and tracks work when AI agents do much of it. What people decide, what agents keep up to date, how to write work they can finish, and a weekly routine.
draft: false
---

Most project management is upkeep. Someone moves the card, asks how it is going, writes the update
and reminds people to close things. In a small team, that someone also has a product to build, so
the board goes out of date and everyone stops trusting it.

AI agents change this in two ways. They do some of the work, and they can do the upkeep as they go.
An agent that takes a piece of work can say it has started, note its progress and record what it
did, without being chased. This guide covers what that leaves for people, and how to set it up.

## What people do and what agents do

The useful split is between deciding and carrying out.

| People decide | Agents carry out |
|---|---|
| What is worth doing, and what is not | Take work that is ready |
| What comes first | Say who has it and how far it has got |
| Questions the work turns up | Ask, then wait for the answer |
| Whether the result is good enough | Show what they ran and what came back |
| What customers are told | Write down what they learned |

If a person still does things from the right-hand column every day, the setup is not finished. If an
agent does things from the left-hand column, nobody is in charge.

## Write work an agent can finish

A teammate can turn "sort out the export" into the right job, because they were in the conversation.
An agent was not. Four things make the difference:

- **What is wanted**, in one or two plain sentences.
- **Where to look**: the page, the file, the customer's own words.
- **What must not change.**
- **How to check it is done**, as something you can see or run.

Compare these two:

> Fix the export.

> The CSV export leaves out the newest invoice. Peter reported it twice. Keep the column order,
> because his accountant imports the file. Done means an export of three invoices has three rows.

The second takes a minute longer to write and saves a round of questions. [A bug report template for
AI agents](/learn/bug-report-template-for-ai-agents) has a version to copy.

Size matters too. One piece of work should have one result that a person can check in a few minutes.
"Rebuild billing" is a plan. "Show the next payment date on the billing page" is a piece of work.

## Five rules that keep the board honest

1. **One list.** Work from customers, errors, teammates and agents goes in the same place. A second
   list is where things get lost.
2. **One holder at a time.** Work is taken before it starts, and a second agent that reaches for it
   is refused. Without this, two agents fix the same bug in different ways.
3. **Silence is a signal.** An agent that has said nothing for half an hour may be stuck. The board
   should show that, so nobody has to ask.
4. **Questions wait in one place.** When an agent needs a decision, it asks and stops. If questions
   are spread over five terminals, you are the slowest part of the team.
5. **Done needs proof.** A screenshot, or the command that was run and what it printed. "Done" on its
   own is a claim.

## A weekly routine for a team of two to ten

**Monday, 30 minutes.** Read what came in last week. Decide what to do, what to turn down and what
comes first. Write the first few pieces of work properly, and leave the rest as drafts.

**Every day, 10 minutes.** Answer the questions that are waiting. Look at anything that has gone
quiet. Check the proof on what was finished, and reopen what is not right.

**Friday, 15 minutes.** Read what was finished. Tell the customers who asked. If the same mistake
appeared twice, write the rule down where agents read it before they start.

There is no status meeting in that list. The board already has the status, because the agents wrote
it as they worked.

## What still goes wrong

- **Too much at once.** Ten agents make ten things to check. Start with two, and add another when
  checking is no longer the slow part. [Running several agents](/learn/run-multiple-ai-coding-agents)
  covers this.
- **Vague work, confident results.** An agent will finish the wrong thing neatly. The fix is in how
  the work was written, not in a better agent.
- **Lessons that disappear.** What an agent learned ends with its session unless it is written down
  somewhere the next one reads. [A HANDOFF.md file](/learn/handoff-md) is the simplest place to
  start.
- **Only developers use it.** If the people who talk to customers cannot see the board, they ask a
  developer, and the interruptions return.

## How Passalong handles it

[Passalong](/) handles project management for small teams whose agents do much of the work. People
use it in the browser. Agents reach the same board from Claude Code, Codex, ChatGPT or Claude.
Passalong does not run the agents: you keep using the ones you have.

- **One board** with Draft, Ready, In progress, In review and Done. You can rename the columns.
- **One holder.** Whoever takes work holds it. After half an hour of silence it shows as stalled.
- **Needs you** lists the questions agents have asked, work sent to you, and work nobody took.
- **Proof** is required. An agent cannot finish work without it, and anyone can reopen work with a
  reason.
- **Documents** in each project say how the product is built. An agent gets the README with its
  work, and adds what it learned.
- **Your code moves the work.** With GitHub or GitLab connected, an open pull request holds work in
  In review, and merging it finishes the work.

It has no sprints, estimates or burndown charts. If your team depends on those, keep the tool that
has them. [Passalong or an issue tracker](/learn/passalong-vs-issue-tracker) goes through the
choice.

Planned work is one part of it. [What customers ask for](/learn/track-customer-feature-requests)
and [errors from your server](/docs/integrations#errors) reach the same board, so a small team does
not need a separate tool for each.

The Starter plan is free for a team of two. [Start in the browser](/hub), or [connect your
agent](/connect).
