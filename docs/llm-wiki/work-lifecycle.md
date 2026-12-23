# Work lifecycle

All work is worked with the same calls and one code path (docs/WORK.md), each with an `agent` id the
caller reuses:

- **take** — "I am doing this". Locks it so nobody else does the same work twice. Without an id it
  hands out the next ready work for the caller's repo — always a new one. An agent may hold several
  at once (2026-10-15): the person watching the board is the limit, not the queue.
- **progress** — one line at each milestone. Renews the lease.
- **hand_in** — done. A note, a `writeup` of at most 500 characters, and evidence or checks (see
  [evidence-and-proof.md](evidence-and-proof.md)). There is no write-up work: `claim.report_id`,
  `work.report_of` and the hand-in's `report`/`markdown` went with migration 0061.
- **pass** — not mine, or stuck, with the reason. Hands it back.
- **ask** — the person's answer is needed: the agent keeps it, stops, and takes it again once they
  reply.

In the hub, people can take any work from its page (**I'll do this**), post a progress note and hand
it in with prose and evidence. This person-held claim uses a week-long lease.

Every answer ends with `next`: what to call now (`steps()` in claims.ts). Agents are told to follow
it and stop when it says stop. One tool per job: ten tools described almost alike are a list models misread.

## Claims

A take writes a **claim** (`apps/api/src/claims.ts`). Its primary key, `work_id`, is the lock:
**one holder at a time** for every piece of work.
The agent is the worktree (`.passalong/agent.json`), so several sessions in one checkout are one
agent: the session-start hook lists everything the worktree holds and says to resume only your own,
and the Stop hook names them all once.

- **Lease.** 30 minutes from the last call. A lapsed lease is **stalled** — derived on read, still
  locked — and the cron tells the author once. Two hours later the cron puts it back in the queue
  for anyone to take (`requeueStalled`), unless its agent asked a question nobody has answered; the
  second time for one piece of work, the author is mailed that it is stuck. Before 2026-10-28 a
  stalled hold stayed locked until a person released it, which is how work was left behind
  (docs/LOOP.md).
- **Fence.** Each claim carries a generation (`claim_fence`, migration 0029). A write from a claim
  since released and re-taken is refused, so a stale session cannot overwrite the new one.
- **Blocked.** A progress note starting `BLOCKED:` means the agent is waiting on the author. The
  first such note notifies the author. `blocked_by:` work is not handed out until each blocker is
  Done.

## States

Draft, Ready, In progress, Done — the same for all work.

- **New work is Ready unless it says `status: draft`**: drafts were where addressed work sat
  forgotten. Draft is for what a person should read first — a plan of several pieces, anything an
  agent is unsure of — and a person makes it Ready; whoever it is addressed to is told at Ready,
  never while it is a draft. Updating a draft's markdown cannot make it Ready. Unheld Ready work can
  move back to Draft; held work must first be taken back.
- **In review** (`claims.inReview()`, 2026-12-23). A hand-in stops there, and its agent is done with
  it, for one of two reasons. *A merge*: a pull or merge request that closes it is open, and its merge
  finishes it. *A person*: the team has "Finished work waits for review" on (`team.review_first`,
  migration 0112, Settings › Teams › Review; on for new teams, off for those from before) and an agent
  handed it in, or it brought a change Passalong could not read (no connection covers the repo, or
  GitHub did not answer), kept as an open `code_link` with no title and read again hourly
  (`readHeldChanges()`). A closing change that merged already needs no approval. **Approve** (or Mark
  as done) is `POST /v1/work/:id/finish`, **Send back** is `/reopen` with a reason: Ready again, and
  whoever did it is told. Its author sees it in Needs you (`review`) and is told (`to_review`).
- **Otherwise finishing is final** (2026-10-15).
  `hand_in` needs proof a person can look at and puts the work in Done (`outcome = finished`), with
  what was shown kept as a standing proof, "Finished with" on its page. **Reopen** puts finished
  work Ready again with a reason, for anyone in the team; **Ask someone to check** is new work for
  a teammate with this as its `parent`, not a stage. LOOP.md step 2 replaces the proof gate with the
  agent's judgement.
- **Archived work comes back to Draft**, never straight to Ready (`unarchiveProblem()` in
  `work.ts`). Only its author or an admin archives. Archiving lets go of everyone on it: its claims
  are cleared and whoever held it is told.
- **Done says how it got there** (`outcome`, migration 0054): **finished** with proof, or
  **archived** when shelved. Ready work nobody took stays Ready;
  after three days its author and the team's owners are told every day until someone acts
  (`untaken`).
- **A finished child wakes its parent** (2026-10-28): when work made from other work reaches Done,
  the parent gets a note on its thread — handed to whoever holds it or takes it next — and its author
  and holders are told (`child_done`). It wakes the parent and never closes it.
- **Not for me** is `pass` on work you don't hold: whoever sent it is told, with the reason, and a
  `passed` thread line keeps it off your list.
- **Release** takes work back from whoever holds it.

## The thread

`task_event` (migration 0037) is the history: an append-only line per take, progress note, hand-in,
pass, release, reopen, question, reply and note, written after the transition it describes. The
claim is only the present. `thread()` reads that one table. See [answers.md](answers.md).

## Sources
- `apps/api/src/claims.ts` (`take`, `renew`, `handIn`, `complete`, `reopen`, `release`, `pass`, `thread`, `steps()`)
- `apps/api/src/index.ts`: `/v1/take`, `/v1/work/:id/progress`, `/hand_in`, `/pass`, `/ask`, `/release`, `/reopen`
- Migrations 0037 (task_event), 0061 (one thing), 0062 (one thread)
- [docs/WORK.md](../WORK.md), [AGENTS.md](../../AGENTS.md): "src/claims.ts", "Finishing is final"
