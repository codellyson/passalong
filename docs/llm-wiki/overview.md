# Overview

**The mission: connect customer service, development and product management** ([PRD §1](../PRD.md)).
Whoever hears from customers, whoever decides what to build and whoever builds it share one board.

**Passalong keeps a team's work and what it knows, for people and their agents.** Four nouns:
**work** (what someone must still do), **projects** (today's projects, one per product or repo),
their **documents** (what to know about it) and **files**. A piece of work is markdown with
frontmatter — a title, a one-line summary for a person, and whatever the next reader needs — that an
agent can act on directly.

> **Direction since 2026-10-29** ([LOOP.md §0](../LOOP.md)): build step 1, **one thing: work**, is
> built — no kinds, sections or write-up work, 17 agent tools over the four nouns
> ([docs/WORK.md](../WORK.md)). Next: the agent tidies the board (closing finished work, judging
> hand-ins), then onboarding, then projects as the home of all work.

## The problem it answers

Every AI coding session starts from zero, and a mixed team drops work: the agent in one repo does not
know what another found out yesterday, and when an agent
says "done", its author mostly takes its word for it. What people actually use today is Slack
messages, notes to self, pasted snippets and re-prompting from scratch (PRD §9). Usage moved from
passing documents between contexts to tracking work: 162 of 200 pieces of work were really tasks and bugs.

A customer's request, the decision on it and the fix stay one thread (PRD §9). It does not run a support
team, and it is not a ticket tracker or a knowledge base (PRD §9, "Not for").

## The loop

1. A customer's request waits off the board until a person chooses to build it
   ([REQUESTS.md](../REQUESTS.md)). Other work comes in directly: written by a person or an agent (`create_work`, `passalong new`, the hub's box),
   mailed to `key+new@`, or posted by a webhook. The reader names it and picks the
   group.
2. It is addressed: to a person, a group, a team, or the queue.
3. Whoever picks it up **takes** it, reports **progress**, **asks** when it needs a person, and
   **hands in** with evidence — or **passes** with a reason.
4. A hand-in goes to Done with what was shown, or waits In review for an open pull request or a
   person's **Approve**. **Reopen** puts it back with why, and **Shipped** tells the customers who asked.
   What was learned goes into the project's documents, not into a second piece of work.

Everything else in the repo exists to make that loop cheap: the CLI and MCP server so an agent can
do it without a human, the hub and share links so a person can, teams so it can be addressed,
projects so a project supplies its documents to every piece of work in it, and notifications so
nobody has to go and look.

## Who it is for

A small team shipping a product: whoever talks to customers, whoever decides and whoever builds
(PRD §4). The buyer is the person between customers and the people who build, usually a founder
or whoever runs the product, starting with one other person (PRD §11). Agent-native by rule: every feature must answer *can an agent
do this without a human clicking through a UI?* (PRD §10).

## What it is not

A general wiki or note-taking app, or a host for agents — teams bring their own (PRD §9, LOOP.md §0).
A project's documents are about that product; work stays plain markdown, exportable with
`passalong export` — no lock-in (PRD §10).

## Sources
- [docs/PRD.md](../PRD.md) §1–§11
- [AGENTS.md](../../AGENTS.md), opening section
- [docs/LOOP.md](../LOOP.md) §0, [docs/WORK.md](../WORK.md)
- [docs/wiki/README.md](../wiki/README.md)
