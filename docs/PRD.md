# PRD: Passalong

**Author:** Lukman Isiaka  **Version:** 2.0  **Date:** December 2026

What the product is for and who pays for it. `docs/LOOP.md` is the direction, `docs/WORK.md` the
shape of work and `docs/REQUESTS.md` what happens to what customers ask for; this page keeps the
intent, the principles and the numbers they are measured by. Section numbers are cited from code and
other docs, so they stay put.

## 1. One-liner

**The mission: connect customer service, development and product management** (the author,
2026-12-28).

Passalong is one place for a small team's customer requests, bugs and plans. The people who hear from
customers, the people who decide what to build and the people who build it work from the same board,
and their agents do much of the work on it.

The mission says who is joined, not what to call the product. Public copy describes what Passalong
holds and does not call it project management, which leaves out customers (2026-12-22).

## 2. Problem

In a small team the same problem passes through three pairs of hands, usually in three tools. A
customer reports it in a chat. Somebody decides whether it is worth doing. Somebody, or their agent,
fixes it. At each step it is copied, retold or lost: the customer's words do not reach the person
fixing it, whoever decides cannot see how many asked, and nobody tells the customer it shipped.

Agents add a crossing of their own. Every session starts from zero, so what was tried, what was
decided and how it was checked stay in one transcript, where nobody finds them again.

## 3. Insight

With agents, work written down is executable. A piece of work an agent can read through MCP is
acted on at once, and what it learns can be written back where the next reader looks. So a customer's
request, once a person decides to build it, can go to an agent with the customer's own words still
attached, and the answer can come back the same way. The product is the place that work passes
through, and the project documents it leaves behind.

## 4. Who it is for

The small team (2 to 15 people) shipping a product, whose agents (Claude Code, Codex, ChatGPT,
Claude, Cursor) are part of the daily work. In a team this size one person often does two of these
jobs, so they are parts people play, not roles in the product:

- **Whoever talks to customers** hears a request once, answers it, follows it without asking a
  developer, and tells everyone who asked when it ships.
- **Whoever decides what gets built** sees who asked and how many, chooses Build this or Not now, and
  plans in drafts.
- **Whoever builds it** takes work with the customer's words and the project's documents attached, or
  has an agent take it.

Testers, designers and marketing people use the same board, and nobody needs a terminal. A person
working alone gets value on day one, but the team is what Passalong is sold to (§11).

## 5. Core loop

1. **Something comes in.** A customer writes in the website chat or through the team's own app; a
   teammate writes in the hub's box; an email, a server error, a webhook or an agent's `create_work`
   arrives. The reader (Passalong's own model call) names it and sorts it.
2. **Somebody decides.** What a customer asks for waits off the board until a person chooses to build
   it. Repeats are pointed out for a person to join, so the team sees how many asked.
3. **Someone takes it.** A person ("I'll do this") or an agent (`take`). One holder at a time, and
   everyone sees who has it.
4. **It moves.** Progress notes as it goes; `ask` when the holder needs the person, who replies. With
   GitHub or GitLab connected, an open pull request holds it In review.
5. **It finishes.** A hand-in carries proof a person can look at. Where the team has what agents
   finish wait for a review (on for new teams), a person presses Approve or Send back. Reopen brings
   it back with the reason.
6. **The customer hears.** A person presses Shipped, and everyone who asked is told. Done is not
   Shipped: finished work may not have reached customers yet.
7. **What was learned is kept.** The agent writes it into the project's documents, where everyone
   finds it.

Passalong runs no agent of its own on a team's work: teams bring their own.

## 6. The artifact

Work is plain markdown with frontmatter: a `title`, a `summary` a person can read (400 characters at
most) and whatever body the next reader needs. No kinds, sections or templates. `status` is
`draft`, `ready` or `done`; `tags`, `parent:` and `blocked_by:` are optional. Pictures and files
travel with it. Project documents are markdown too, versioned so a person's and an agent's edits
cannot silently replace each other.

## 7. Product surface

- **The hub** (`/hub`): Needs you, the team board (Draft, Ready, In progress, In review, Done; a team
  can rename the columns), Requests, projects with their documents, files, work and history, and the
  box for writing work.
- **Website chat**: a chat for the team's own site, or a link to share. A project can have several.
- **The requests API** (`/v1/requests`, `/docs/api`): the team's app sends in what its customers ask
  for and hears what was decided.
- **MCP**, stdio (`passalong mcp`) and hosted (`/v1/mcp`): tools over work, projects, documents and
  files.
- **The CLI** (`passalong`): the same acts from a terminal, and `passalong work` to run an agent on
  ready work.
- **Share links** (`/w/:id/:key`, `/p/:id/:key`): a read-only page for anyone holding the link,
  running no script.

## 8. Teams

A team sees one board and anyone on it moves the work. Work is addressed to a person (`@handle`),
a group (`#group`) or the whole team, and whoever it is for is told: in the hub, by push, by mail.
Out of scope: analytics dashboards, comment threads (only the people work is for steer whoever holds
it; the rest of its team may talk to each other on it while it is held, and the agent is not told),
and permissions beyond team membership and ownership.

## 9. Positioning

**What sets it apart:** the customer's request, the decision and the fix are one thread. For a small
team shipping a product it can stand in for the tracker, the support tool and the feature list.

**What Passalong is not:** a wiki, a docs site, a replacement for `docs/` in a repo, a note-taking
app, a Trello for agents, or a host for agents.

**Not for:**

- **Running a support team.** Passalong connects customer service to the people who decide and build;
  it does not manage it. A feature that moves a customer closer to an answer or a fix is in. Shared
  inboxes, phone lines, SLA timers, agent reports and customer records are out, however often they are
  asked for (`docs/REQUESTS.md` §0). A first attempt at support was removed on 2026-11-09 because it
  did not fit; Requests (2026-12-16) and the website chat (2026-12-22) replaced it, built around the
  work.
- **A ticket tracker.** A tracker keeps tickets for people to triage and read; Passalong keeps work
  an agent takes and finishes with proof, and no rule ever turns on a tag.
- **A knowledge base.** Documents exist only to give whoever takes work the product knowledge to do
  it, and, where somebody chooses, to answer a customer in the chat; reference for its own sake belongs
  in a wiki or a repo's `docs/`.

**What it competes with in practice:** a tracker, a support tool and a feature list that somebody
copies between; chat messages to teammates; and re-prompting agents from scratch.

**Why not just git or an issue tracker?** Git is one repo and has no way into an agent's context
across tools. A tracker holds tickets for people to read; Passalong holds work an agent takes and
finishes with proof, and the documents it learned from.

## 10. Principles

- **No lock-in.** Work and documents are plain markdown. `passalong export` dumps everything.
  Deleting your account leaves you with all your content.
- **Server-first, nothing left behind.** Work lives on the server; nothing is kept on the machine
  unless somebody asks (`take --save`, `export`).
- **Zero-friction start.** Install, `passalong login` (approved in the browser), write work.
  Invites are accepted in the browser, so a teammate needs no terminal.
- **Agent-native.** Every feature must answer: can an agent do this without a human clicking
  through a UI?

## 11. Monetization

- **Starter:** free for a team of two, for 100 pieces of work ever made in it, with every feature.
  Every password sign-up starts in one (2026-12-17); somebody invited joins that team instead. Work
  outside any team counts against a one-piece try (`FREE_SYNC_LIMIT`), counted as made, so neither
  archiving nor deleting makes room.
- **Premium:** $20 a month, or $200 a year, for up to ten people, with no limit on work. The price is
  per team and never per support seat. (Solo, one person's plan, stopped being sold on 2026-12-22.)
- **Target buyer:** the person in a small product team who stands between customers and the people who
  build: usually a founder, or whoever runs the product. They answer customers, decide what gets
  built and chase it until it ships, and they are tired of carrying each request from one tool to the
  next. (Until 2026-12-28 this was the lead tired of re-explaining to agents. That pain is still real,
  but it is one part of the crossing, not the reason to buy.)
- **How it grows:** they start on Starter with one other person, the one who builds. The team moves to
  Premium when a third person joins, whether they talk to customers, decide or build.

A lapsed plan is read-only, not dark: new work stops flowing in, but work in flight still closes
and everything stays readable and exportable, because withholding a team's own work to collect a
debt is what §10 forbids. Payments go through Bachs, a merchant of record; plans can be given for a
time by whoever runs Passalong, and every gift ends. AGENTS.md holds the rules.

## 12. Risks and open questions

- **Platform absorption.** Agent vendors are building adjacent queues and memories. Defensible
  ground: cross-tool, cross-person, and work that closes with proof.
- **"Why not just paste it?"** For small crossings, pasting wins. Passalong has to win on
  addressability, proof, and what is kept for the next person.
- **Drifting into a helpdesk.** If asks start coming from people who run support teams rather than the
  people who build, the product is drifting (docs/REQUESTS.md §0).
- **Nothing measures the mission yet.** §14 counts work crossing between people, not how long a
  customer waits between asking and hearing that it shipped.
- **The loop's open steps** are in docs/LOOP.md §7.

## 13. Milestones

- **Built:** the CLI, MCP over stdio and HTTP, the hub, teams, projects, intake by box, mail, share
  sheet and webhook, GitHub and GitLab, customer requests with their API, website chat, paid plans.
- **1.0, shipped:** one model and one set of words (docs/WORK.md).
- **Next:** docs/LOOP.md's build order.

## 14. Success metrics

- **Activation:** an account's first piece of work taken in a different context within 7 days.
- **Core health:** crossings per active person per week (work written and taken by somebody).
- **Quality proxy:** the share of work taken by somebody else that finished with proof and was not
  reopened.
- **Crossing people:** the share of crossings from one person to another, rather than to yourself.

All four are computed by `pnpm metrics --dev` (or `--remote`), which reads D1 directly and prints
beside each number what it cannot say. None can come from Aptabase: the per-account figures need
sequences joined on who did what, and `analytics.ts` never sends an id, on purpose.
