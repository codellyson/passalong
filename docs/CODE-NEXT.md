# Code connection: what comes next

**Status:** Scope, written 2026-12-10, after GitHub and GitLab connections were tested end to end on
staging. Every item is now Built; see the section on what was built differently. Each item says what exists today, what changes, what GitHub and
GitLab need, the decisions still open, and when it is done. Linear's behaviour is the reference
(docs/LOOP.md), unless an item says why Passalong goes further.

## What exists today

- A pull or merge request links to work by its branch (`pl-<id>-…`) or by a word in its title or
  description: Fixes, Closes or Resolves close the work; Part of, Refs or Related to only link it
  (apps/api/src/code.ts). "Passalong <id>", the work's link and its share link only link it too
  (2026-12-15).
- A change that only mentions work moves it to In progress when it is opened and never finishes it.
  When the change's author is linked to nobody here, the work goes to whoever it was sent to
  (2026-12-15).
- Handing in while a closing change is open puts the work In review. The merge moves it to Done.
  Closing the change without merging puts it back In progress (claims.ts, `code_link`).
- The change a hand-in sends as `pr` is linked as the one that closes the work, when it is open and a
  connection covers its repo, whatever its branch and words say (2026-12-22). A change opened as no
  draft puts a person's work In review at once.
- A run or pipeline that fails on the default branch becomes work. Repeat failures add to the same
  piece of work (inbound.ts `fromGithub`, `fromGitlab`).
- The work page's More menu has **Copy branch name**.
- Connections: a GitHub App (events `pull_request` and `workflow_run`; permissions `actions`,
  `metadata` and `pull_requests`, all read-only), gitlab.com by OAuth, and self-managed GitLab by a
  pasted token. Each watched GitLab project has one webhook (merge request and pipeline events).
  Repos with no connection can use a pasted webhook URL ("Your own code").
- The GitHub App has a private key but Passalong does not store it. Passalong therefore cannot act
  as the app, so it cannot read logs or write comments on GitHub.

## Shared work several items depend on

**A. Acting as the GitHub App.** *Built 2026-12-10.* Items 3 and 5 need an installation token from GitHub. Getting one
means signing a JWT with the app's private key: RS256 with WebCrypto in the Worker. GitHub issues
PKCS#1 PEM keys, and WebCrypto wants PKCS#8, so the key must be converted once before it is stored.
Steps:
- Add a `GITHUB_PRIVATE_KEY` secret on staging and on production.
- Generate a key for the production app.
- Cache installation tokens for under an hour.

**B. Who did it: linked accounts (decided 2026-12-10).** *Built 2026-12-10.* A GitHub login or GitLab username is not a
Passalong account. People link their own GitHub and GitLab identities in Settings → Account, as in
Linear. An event is credited to the Passalong account linked to its author.

- **Linking GitHub:** sign in through the Passalong GitHub App's own sign-in (`githubSignInUrl`,
  same client id). The callback reads `GET /user` and stores the numeric id and the login. The id is
  the key, because logins can be renamed.
- **Linking gitlab.com:** sign in with the existing OAuth application, scope `read_user`. Store the
  user id and username, keyed by host and id.
- **Linking self-managed GitLab:** there is no OAuth application to sign in with. The person types
  their username. Passalong checks the username exists through their team's connection for that
  host, and stores it as unverified. It is linked at once, with no team owner confirming it
  (decided 2026-12-10). A false claim only misplaces credit inside the person's own teams. It shows
  on every thread it touches, and unlinking undoes it. An approval queue would cost every newcomer a
  wait, and owners approve without checking anyway.
- **Agents:** an agent's PR is opened with its person's git credentials, so it maps to that person.
  No separate agent identity is needed.
- **Data:** a table `account_identity` with columns `account_id`, `provider`, `host`, `external_id`,
  `login` and `linked`. It is unique on (`provider`, `host`, `external_id`): one identity belongs to
  one account. Re-linking an identity to a different account moves it, after a confirm in the page,
  never a browser popup.
- **Unlinked authors:**
  - The event still links the change and still finishes work on merge, as today.
  - It cannot move work that nobody holds, because a claim needs an account.
  - The thread says "octocat opened a pull request (not linked to anyone here)". Inside the team, a
    "Link your GitHub" prompt goes to whoever has not linked.
  - Linear moves the status anyway. Passalong cannot, because In progress comes from the claim.
- **Unlinking:** from the same page. Past credit stays as written; only later events are affected.
- **Done when:** after linking, opening a PR from a work branch credits the right person in the
  thread, and the same PR from an unlinked author says so plainly.
- **Size:** medium. It blocks items 2 and 4 only.

**C. Updating existing GitLab webhooks.** *Built 2026-12-10.* New events (items 4 and 9) must be switched on for hooks
that already exist. Update them in place with `PUT /projects/:id/hooks/:hook_id`, on the next save or
in a one-off pass. Do not wait for people to re-pick their projects.

**D. GitHub App event and permission changes.**
- Events under a permission the app already holds can be added freely: `pull_request_review` and
  `pull_request_review_comment` fall under `pull_requests`.
- A new or raised permission, such as `pull_requests: write` for item 5 or `contents: read` for item
  9, has to be approved by every installer on GitHub. Until they approve, the new parts silently do
  nothing for them.

Change the staging app first, then production, and record both in docs/DEPLOY.md.

## The items

### 1. A linked change counts as proof at Finish

**Built 2026-12-10.** What follows is the scope it was built from.
- **Today:** `proofProblem` (claims.ts) accepts only a screenshot or a command with its output. On
  staging, Finish refused "Merge request !1". AGENTS.md keeps this gate until LOOP.md step 2
  replaces it with the agent's judgement. This item is a narrow exception, not that step: a linked
  change is proof a person can look at.
- **Change:** if the work has a closing `code_link`, Finish accepts a hand-in without other proof. An
  open link waits In review, so the merge is the proof. A merged link is the proof itself. Say so
  under the evidence box: "Its pull request is proof; add a screenshot if it helps."
- **Applies to:** the hub Finish form, `hand_in` over MCP, the CLI, and the `steps()` text agents
  read.
- **Done when:** handing in with only an open closing PR goes In review, and with a merged PR goes
  Done.
- **Size:** small. Nothing needed from GitHub or GitLab.

### 2. Opening a change moves the work, as Linear does

**Built 2026-12-10.** What follows is the scope it was built from.

- **Today:** opening a PR only adds a line to the thread. The work stays Ready until someone takes
  it.
- **Change:**
  - Opening a PR on a Ready piece of work moves it to In progress, for the person from B.
  - A draft PR, or a GitLab MR marked Draft, means In progress.
  - Marking it ready for review means In review, even with no hand-in.
  - Merging means Done, as today.
- **Decided 2026-12-10:** ready for review only moves the column, as Linear does. The hand-in stays
  the person's or agent's own act.
- **Needs:** B. GitHub: the `ready_for_review` and `converted_to_draft` actions, which are already in
  `pull_request`. GitLab: `draft` and `work_in_progress` in the merge request hook.
- **Done when:** branch, PR, ready and merge move Ready to In progress to In review to Done with no
  click in Passalong.
- **Size:** medium, mostly B.

### 3. A failed run carries its log

**Built 2026-12-10.** What follows is the scope it was built from.
- **Today:** the work has the workflow, commit and link, and nothing about what failed.
- **Change:**
  - Attach the failing job's name, the failing step, and the last ~150 lines of its log, as a file
    on the work so it does not bloat the description.
  - Repeat failures replace the file rather than piling up copies.
- **Needs:**
  - GitHub: A, plus `GET /repos/{o}/{r}/actions/runs/{id}/jobs` and `/actions/jobs/{id}/logs`.
    `actions: read` is already granted.
  - GitLab: the stored token, plus `GET /projects/:id/pipelines/:id/jobs?scope=failed` and
    `/jobs/:id/trace`.
  - Pasted-webhook repos have no token, so they keep today's work without a log.
- **Watch:** logs can contain secrets that the CI provider failed to mask. Keep them private to the
  team like any other file on the work, and say where they came from.
- **Done when:** an agent taking a red build can read why it failed without opening GitHub or
  GitLab.
- **Size:** medium, half of it A.

### 4. Review feedback goes back to whoever has the work

**Built 2026-12-10.** What follows is the scope it was built from.

- **Today:** reviews are not received.
- **Change:**
  - **Changes requested** (GitHub), or an unresolved review thread on GitLab, while the work is In
    review: the claim goes back to `claimed`, the work goes to In progress, and the review body and
    each line comment (file:line and text) are posted on the thread. The agent that holds the work
    reads them on its next step.
  - An approval adds one line to the thread and moves nothing.
- **Decided 2026-12-10:** plain comments do not go on the thread, as in Linear. Only changes
  requested, with its line comments, and one line per approval.
- **Needs:** D (subscribe to `pull_request_review` and `pull_request_review_comment`) and C (GitLab
  `note_events`; merge request hook actions `approved` and `unapproved`). B, to name the reviewer.
- **Done when:** a reviewer's "changes requested" reaches the agent holding the work within a
  minute, with every comment.
- **Size:** medium.

### 5. Passalong comments on the change

**Built 2026-12-10.** What follows is the scope it was built from.
- **Today:** the change does not know about the work.
- **Change:** on the first link, one comment on the PR or MR: the work's title and link, edited in
  place as the work moves. Never more than one comment per change.
- **Needs:**
  - GitHub: A and D (`pull_requests: write`, which every installer must approve).
  - GitLab: the token already allows it. The comment appears as the person who connected, not a bot.
    A group or project access token would read as a bot; say so in the self-managed form.
- **Decided 2026-12-10:** on by default, with an off switch per connection, as Linear does.
- **Done when:** a reviewer can see from the PR which piece of work it is and where it stands.
- **Size:** small once A is in place.

### 6. A green run closes the failure it fixed

**Built 2026-12-10.** What follows is the scope it was built from.
- **Today:** work made from a red build stays open after the build goes green.
- **Change:**
  - A run that succeeds on the default branch, for the same workflow and branch key (`run:…|branch`,
    `pipeline:…|branch`), finishes the open work, with the run's link as proof.
- **Built as:** if anybody holds the work, it is not closed under them. The thread gets "ci passed on
  master: <link>. If that was the fix, finish it.", which their agent reads on its next step. This is
  the same rule as a person's Finish, which waits while somebody is on it.
- **Needs:** nothing new. The events already arrive and are dropped as "not news".
- **Done when:** fixing master closes its "failed on master" work with no click.
- **Size:** small.

### 7. What shipped, on the project

**Built 2026-12-10.** What follows is the scope it was built from.

- **Today:** merged changes are only on each piece of work.
- **Change:**
  - The project page lists merged changes, newest first: title, repo, who, and the work each closed.
  - Each merge also adds one line to the project's Log document, so agents reading the project see
    it (LOOP.md §0, Documents).
- **Decided 2026-12-10:** written automatically only when no agent handed the work in, since agents
  already write the Log at hand-in.
- **Needs:** nothing from GitHub or GitLab. A `code_link` to work to project query.
- **Done when:** a person can see what a project shipped this week without opening GitHub.
- **Size:** small to medium.

### 8. The change's checks on the work page

**Built 2026-12-10.** What follows is the scope it was built from.

- **Today:** the Code panel shows open, merged or closed only.
- **Change:** show a PR's checks as passing, failing or running beside its state, as Linear does.
  Failing checks on a PR the agent holds go on the thread once.
- **Needs:** GitHub: the `check_suite` event (`checks: read`, a new permission, so D). GitLab:
  pipeline events already arrive; match them to the MR by `merge_request.iid`.
- **Built as:** GitHub reads the `workflow_run` events the app already gets (its `pull_requests`),
  so no new permission. Checks from other CI apps (`check_suite`) are not shown yet.
- **Done when:** the work page says whether its change is green without opening the PR.
- **Size:** medium.

### 9. Commits without a pull request

**Built 2026-12-10.** What follows is the scope it was built from.
- **Today:** only PRs and MRs link. A team that pushes straight to main never links anything.
- **Change:** a push to the default branch whose commit message says "Fixes `<id>`" finishes the
  work. "Refs" links it. This is Linear's commit linking.
- **Needs:** GitHub: the `push` event (`contents: read`, a new permission, so D). GitLab: C
  (`push_events: true`, which is false today).
- **Done when:** `git commit -m "Fixes abc123"` pushed to main moves the work to Done.
- **Size:** small once events arrive. Code.ts already reads the words.

## Built differently from the scope (2026-12-10)

- A proven identity (signed in on GitHub or gitlab.com) moves from another Passalong account
  without a confirm page; the Settings page says it moved. A typed self-managed username never
  takes one already linked.
- There is no "Link your GitHub" prompt on the work page yet; linking is in Settings → Account.
- A review sending work back writes the thread line; it sends no separate notification.

## Fixed and added after staging tests (2026-12-10)

- **#315:** a GitLab pipeline on a branch (no `merge_request` in the hook) counts as the checks of
  every open merge request from that branch.
- **#316:** a run's id is kept per check (`#name` in `code_link.checks`), so an older run that
  finishes late never replaces a newer run's state.
- **#317:** a failing check is told on the thread once (`!` in `code_link.checks`) until every
  check passes again; a workflow on both push and pull_request no longer says it twice.
- **#318:** hovering a linked pull or merge request shows a card like GitHub's: repo and number,
  title, author, checks, lines added and removed, files, the work it closes, and its state.
  GitHub's event carries the size; GitLab's is read from the merge request's diffs (first 100
  files). Changes linked before #318 show no size until their next event.
- **Two connections watching one project** (two people who each connected GitLab and picked it):
  tested locally. Opened, failed pipeline and merge lines were written once; review lines were
  written twice. `reviewChange` now skips a line identical to the work's last one (#319).
- **3-day review nudge** (`reviewsWaiting`): tested on staging. A real pull request marked ready
  put the work In review; its claim's `updated` was set back three days, and the next hourly run
  (19:17 UTC) wrote one `review_waiting` notice to the work's author, naming the pull request.

## Left over from testing (2026-12-10)

- **Reviews on GitHub** are untested on staging: one account cannot review its own pull request.
  A second GitHub account is needed.
- **Passalong's comment and run logs on GitHub** need `GITHUB_PRIVATE_KEY` on staging.
- **Disconnect on GitHub** leaves the app installed by design. The page links to the uninstall
  page; consider saying this before the click, not after.
- **Production:**
  - The production GitHub App and GitLab application need the same events, the callback URL, and
    (for items 3 and 5) the private key.
  - Release PRs #309, #310 and #311 to production first.

## Not doing

- **Syncing GitHub or GitLab issues.** Passalong is the tracker, and two-way issue sync is a second
  system to keep true. Revisit only if a team asks to import.
- **Hosting CI or running agents on events.** LOOP.md §0: Passalong carries and remembers, it never
  hosts the agent.

## Suggested order

1. Item 1, 6 and 9 (GitLab side) first. They are small, need no new permissions, and close loops
   already live.
2. A, then 3 and 5. One secret unlocks both.
3. B (linked accounts), then 2 and 4, which are the agent loop.
4. Item 7, then 8.
