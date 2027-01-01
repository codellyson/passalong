# Hub

The signed-in web app at `/hub`, and one of only three pages allowed to run script (with `/join` and
`/reset`). It covers everything a browser-only person needs. The box at `/hub/new` writes work from
a person's own words, which the reader shapes ([notifications.md](notifications.md)); project
documents have a Markdown editor for corrections. Everything a person reads says work, project,
document or file, never work.

## Home

`/hub` is Home (2026-12-17), for the person doing the work, not a lead watching the team. Top to
bottom: the notes that ask something of you (name, repo questions, setup, push); **Next**, the
server's first row of `GET /v1/needs` said in full with its act and **Start**, which opens
`/hub/next`, one item at a time in the same rank (j/k, Previous/Next, "1 of 12"; each its summary and
thread), or "Nothing waits on you" with the invite paste for someone in no team; three counts that
each open their page — Need you (`/hub/needs`), yours in the In progress column (`/hub/work?mine=1`,
work you hold; the column's name is the team's own) and Requests to decide — kept at zero, greyed,
so the line never moves; up to five projects that changed since you looked, each with what changed
(the rail's dot, said); and **Done lately**, work finished this week with **Reopen** (which asks
why). No greeting, charts, due dates or anything about the team. It is not the old Home below: that
one was tiles and a feed to read, this one is links into pages that already hold the rest.

## Needs you

`/hub/needs` is Needs you (it was `/hub` until Home, 2026-12-17): the whole queue of what waits on the
signed-in person, ranked by the server (`GET /v1/needs`,
`apps/api/src/needs.ts`) — an agent's question, finished work whose customers have not been told it
shipped (2026-12-23), a hold gone quiet, work
sent to you or your group that nobody took, your work that came back. Its first row leads on Home
as **Next**; here **Start** beside the heading goes through them all. The rows are grouped by
reason (Agents asking, Waiting for review, Finished, not shipped, Went quiet, Nobody took it, Came back to you), the oldest
three each, with "Show all N". The rows are a register: columns
(Work, Project, With, Waiting) labelled once above unboxed rows; a row has its title with
"Changed · what" after it, a line under it (the question asked, or
the state where the action does not already say it), and one action on the title's line, done
where the row is (2026-11-10): **Reply** opens a box in place on an agent's question (`HubNeedReply`),
**I'll do this** takes work nobody took and opens it, and a hold gone quiet or work that came back
opens the work, since both need reading first. On a phone the whole row opens the work. Beside
it, **Next steps** (2026-11-11): one card per reason below Next, saying how many wait and carrying
the same act for the oldest of them (Reply, its options, I'll do this, or Open), so what to do now
reads without the rows (wide screens only: below 1280px it would land under the list, repeating the
rows just above it). Finished work is on Home, as Done lately.
An ink bar marks work with an unread notification on it; opening the work
(`markSeen`) clears it. There is no Mark all seen (removed 2026-11-08: it cleared only the marks,
never a row, so pressing it looked like nothing happened). Empty, it says nothing needs you. Someone with
no team who never started setup is sent to `/hub/start` first (below), and while setup has steps
left and is not put away a quiet "Finish setting up" line leads Home (`HubSetupNote`). The old
Home (counter tiles, "How Passalong works", the activity feed) and the Activities page are gone.
`/hub` used to be the Work page: a link to it carrying `?tab=`, `?q=`, `?follows=` or `?done=` goes
on to `/hub/work` with its query.

## Notifications

`/hub/notifications` (2026-12-16) lists what was said to you, newest first, so a missed toast can be
read later. Needs you is what waits on you; this is what happened, in the server's own sentence
taken apart by `newsParts()` (`utils/news.ts`) so the work's title stands out and a question is quoted
under it. Lines are grouped by day; each leads with who did it and the mark of what they did
(`markOf()`), or the mark alone when nobody did, then the project and the next step. Unread is an ink
dot and ink words. The rail shows how many are unread; on a phone a bell in the top bar does, rows run edge to edge, the
day stays in view as you scroll, and only a line with no page to open has the tick. A line about
work opens it, which marks its news read; pointing at an unread line turns its age into a tick that
reads it. A line about a customer's request opens it on Requests, or that product's list when it counts
several, and being there marks it read. **Mark all read** clears every unread line and the "Changed" marks that came from them.

## Setup

`/hub/start` (`pages/hub/start.vue`, 2026-10-30, docs/LOOP.md §0 step 3) is the first-run setup,
run once by whoever starts the team. Since 2026-12-17 its list is three steps (`CHECKLIST` in
utils/setup.ts): **Connect your agent**, **Bring your team** (name the Starter team sign-up made, then
a second screen, "Bring your team in", with the invite link and emails and the plan, its way out
"Just me for now") and **Add what you work on**. Seven equal steps read as homework and people left.
The other four keep their sections below and are reached by `?step=` from where they matter; after
one of them Continue goes back to Home. The sections: **Your team** (team name, your name and @name; the invite paste
for someone meant to join instead), **Who's on it** (copy an invite link, or invite by email —
`POST /v1/teams/:slug/invites` mails when the server has a mailer and says "Not emailed" with the
person's own link when it does not), **Who does what** (Developers, Support and Marketing as
editable starters, with who is in each as toggle chips), **What you work on** (up to five projects:
name, one line, repo — `project.repo`, migration 0067 — each row's line mark showing as soon as it is
named, in the colour it is made with), **What to know** (per project: with a repo the sentence to
paste into the person's own agent, `readmeAsk()` naming the repo; without, three questions or pasted
docs, all written as READMEs by Continue in the person's own words, `draftBody()`; Skip with words
typed asks first), **Where work comes in** (the inbound email address from
`/v1/inbound`, breaking only between its parts, with the phone tip) and **Connect your agents**
(`HubConnectors`, opened on Claude Code; the last button says "Finish without an agent" when nothing
can act as the person, which leaves that step left). A page of its own rather than a state of Needs
you, so every device and the "Finish setting up" link land on the same step (`?step=`). Each step is
a heading, one line of why, its controls, **Continue** (offered only when there is something to act
on) and **Skip**. Where the person got to is `account.setup` (migration 0066,
`apps/api/src/setup.ts`, `PUT /v1/me/setup`, read on `/v1/me`): steps done and skipped and whether
it was put away; accounts already in a team when 0066 ran start with it put away, and an invited
member is never offered it. `/hub`'s route middleware sends an account that never touched setup and owns
every team it is in (none, or the Starter team sign-up made) there before Home renders (on the server with the session cookie on a first load; a
redirect made during hydration left a blank page). On Home, setup is a checklist card
(`HubSetupNote`): a ring with "2 of 3 done", the current step open with what it gets you, about how
long and Start, the others one line each, Dismiss in the "…" menu. A step ticks itself when the thing
exists (an agent signed in or a CLI token, a project in the team) and is then saved as done, so the
setup page agrees; a tick on screen pops its check and plays the card sound. The last says "You're
set up." once, with New, and the card is gone on the next visit. **Where work comes in** is a tip
on Home (`HubInboxTip`) once work has arrived and the checklist is done or dismissed, offering the
person's own app (`/hub/channels?connect=1`), Sentry, PostHog and a webhook
(`/hub/settings/integrations?source=…` opens that source); email forwarding is left out, as it
easily turns into noise, and stays in Settings; What to know is
the project page's own "No README yet"; who's on it and groups are in Settings, Teams. The reader does not polish the three answers yet. `FirstRun` ("Get
started") and the `ASKS`/`CONNECT`/`teamAsk` sentences it used are gone.

## The rail

Every signed-in page sits beside a 240px solid ink rail (`HubSidebar`): the mark, **Go to id**,
Home, Needs you with its count, Projects (each top-level project, with its line colour, its open work and a
light dot when something in it changed; somebody with projects in more than one place picks one team,
**Only me** or **All teams** beside the heading, kept in a cookie, and the open project always stays), Work, Support, **New** (the box at `/hub/new`), and
Settings and the account menu at the foot. On a phone the places are docked along the bottom as
in a phone app (`HubDock`, 2026-10-30, the author's call): Home with the Needs you count, Projects, New,
Work and Inbox on a 56px ink bar that clears the home indicator (`viewport-fit=cover` on hub pages
only); the current one is coral with a 2px coral bar along its top. The rest of the rail — Go to id,
Requests, each project, Settings, you — is a drawer that slides in from the right, behind the menu at the top bar's right; the mark is at its left. Anything fixed
or sticky at the foot (toasts, the bulk bar, a conversation's composer) stands `--dock` clear of it,
which is 0 from 768px up.

## Work

Every page draws its own rail, so it puts itself back after each one (`useRailPlace`, 2027-01-01): the
row that was pressed stays under the pointer even when a list above it folds, and otherwise the scroll is
kept.

**Go to id** on the rail (`HubGoTo`, ⌘K or Ctrl+K) opens work by the id an agent named it by — a bare id, one in backticks, or a share or hub link (`workIdFrom()` in `utils/goto.ts`). On a phone it is in the drawer, with no shortcut hint. A work page is under Work on the rail, and opens with a ← Work link back to the board.

`/hub/work` is the team board (`HubBoard`): **four columns, people inside** (2026-10-30). Draft,
Ready, In progress and Done always fit the page — Draft and Done narrower — and never scroll
sideways; below a 60rem board they stack as sections, and on a phone one shows at a time under a
row of tabs. From md up the board stops at the window's bottom edge (2026-11-11): the page is the
window's height (`fill` in Shell.vue), each column's cards scroll inside it under its name, and By
person's sideways scroller sits on that edge; a phone still scrolls the page. Everyone in the team
sees the same board. The column is the server's — `stage` on
every row, from its status and its claims (`boardPlace()` in board.ts) — so a card moves when the
work moves and never because of who is looking. Inside Ready, work is grouped under who it is for
(the server's `lanes`): you first, then each teammate, each group, then **Anyone**; work sent to
several named people shows under each of them, as one card. The page picks the viewer's team when
they have only one; across all teams the groups are named from the cards themselves.

A card (`HubBoardCard`) has the register's anatomy: its title (the link covers the card), "Changed ·
<what>" in ink with the ink bar at its left edge when something changed since you last
looked (`changed` on every row, from unread notifications, worded as Needs you words it), then the
project as a chip tinted in its colour (`HubProjectChip`; `project` on every row, the top project it
is linked into), its label (`HubWorkTag`) and its age in tabular figures; In progress shows the
holder's face (`HubFace`). In progress adds one muted line: "Went quiet" or "Waiting on you" when
the hold needs somebody, who holds it ("Brian's agent", or a person plainly) and their last
progress note (`held_by[].note`). Done is quiet and shows the latest twenty by finish time, with
**See all** (`?done=all`). Above the board: a **project** filter (`?project=`, or "Not in a
project") and **Only mine** (`?mine=1`, and an old `?tab=needs` link) — cards about you: yours,
sent to you or your group, or held by you — and a search. Neither moves a card. An empty board says
"Nothing on the board" with **New work**; a filter that leaves nothing says what it was ("Nothing in
Billing app") with **Clear filter**.

Resting the pointer on a card, or tabbing to its title, floats the card in full beside it
(`HubCardDetail`, 2026-12-28): where it stands, the whole title and summary, who it is from, for and
held by, the last note or what it was finished with, and the full request, framed as on the work page
(`/w/:id?embed=card`, which leaves out what the card has just said). One for the whole board, placed
by `detailPlace()` in `utils/card-detail.ts`; it scrolls, and closes on a press, a scroll of the
board, Escape, a drag, a menu or picking. It records no pull and leaves "Changed" as it was: looking
is not opening. A touch screen has none.

Each card has one control, its menu button (`HubCardMenu`, also on right-click): Open, Ready, Move
to Draft, Give to…, Stop this agent, Reopen… (a reason asked inside the menu), copy its hub link
or the command for an agent, Archive or Unarchive to Draft, Delete (asked in place) — the work page's acts
under its rules. Dragging does the same acts: Draft to Ready marks it Ready (keeping the repo it names),
Ready to Draft, In progress to Ready stops the agent (asked above the board), into Done archives,
finished work back to Ready reopens (its reason asked above the board), out of Done to Draft
unarchives; between Ready's groups gives it to that person or group (`POST
/v1/work/:id/assign`), and while a Ready card is dragged every teammate and group shows as a
place to drop it. Nothing is dropped into In progress: taking is "I'll do this" on the work page.
Dragging is by pointer (2026-11-11), not the browser's own drag: the card lifts and follows,
where it would land opens to its height, a column or the board scrolls near its edge, and a touch
screen drags after a long press. Dropped, the card is in its new place at once (the hub's optimistic
patch), faded until the server answers and put back if refused; every card slides to wherever the
refetch puts it. A polite live region says what happened. Four columns hold from a 1024px window, and
each column's head stays at the top while Ready scrolls. A card with no project says "Not in a
project", the phrase Needs you uses too. A quiet tick on each card (shown on hover, focus, touch,
or once any card is ticked; not on Done) selects it for the **bulk bar**: Give to…, Move to… (Ready
or Draft, with how many each applies to) and Archive…, each confirmed in place, said in the live
region, then reloaded (`onBulk`, the single acts' routes four at a time).

It replaced four tabs (Needs you, Being worked on, Open, Done) worked out per viewer, which put the
same work in different places for different teammates and counted it differently.

**Who may do what on team work:** anyone in the team moves it between Draft and Ready, stops an
agent, gives it to someone else (**Give to…** on every card that is not done), and reopens finished
work with a reason (**Reopen**, on the work page, the card menu, or dragging it out of Done).
Finishing is final, so there is no review: a work page leads finished work with what it was
**Finished with**, and **Ask someone to check** sends a teammate new work, with this as its parent,
to look at it.
Archiving and deleting stay with its author or a team admin.

A browser-only person can take work from its page, post progress and hand it in there. These holds
use the person's account identity and a week-long lease; their hand-in carries prose and evidence,
like an agent's.

The title's scope picker applies to every work list and work being held. Team
membership is checked at the API boundary, and each list narrows in SQL before its row limit. A
failed list shows an error and retry instead of an empty board. Marking activity read only marks the selected scope.
List rows show a compact image card when the work carries a stored Passalong screenshot. The API
chooses the first image named in its document, then the oldest image in its evidence, and
only from shots it still claims. The hub loads it from its own origin.
Team admins can select, archive, unarchive and delete teammates' work in the same lists as the
author.

## Column names

A team names its own board's columns (2026-12-16): an admin clicks a heading on the board, or sets all
five in Settings → Teams → Board columns, which is also the way on a phone and for Ready, shown as
Anyone while By person is on. 24 characters, no two alike, empty for the original name. Stored as
`team.columns` (`apps/api/src/columns.ts`, `PATCH /v1/teams/:slug/columns`). Somebody in no team names
their own the same way (`account.columns`, `PATCH /v1/me/columns`, Settings → Account); after joining
one, those names stay on their work outside it. Across all teams the board has the original names. Only words change: `stage`,
and what agents, mail and the API say, stay as they were. Anything in the hub that names a column asks
`useColumnNames()`, never a literal.

## Customers — `/hub/inbox`, `/hub/requests`, `/hub/channels`

Three places on the rail, by what a person does there (2026-12-31). **Inbox** (`GET /v1/inbox`) is every
conversation, from a website chat or an app: **Waiting for a reply**, longest first, then all of them. A
question stays there and has no Build this; changing its label to feature or bug moves it to Requests.
**Channels** is where chats (`?setup=chat`) and connected apps (`?connect=1`) are set up. Links from when
these were parts of Requests still open the right page (the middleware in `pages/hub/requests.vue`).

**Requests** is what the team's own customers want built or fixed, never requests about Passalong. Off
the board until a person decides: **Build this** puts work in Ready, **Same as another** joins it with
one already here (Undo, or **Not the same** on one customer's words, takes it out again), **Not now**
needs a reason the app can show. Done tells customers nothing; a person presses **Shipped**.
The reader labels each one (`askSorted()`), names it when the app did not, and says which open one it
**Looks like**, with **Join them**; it decides nothing. Junk waits in its own list. A person's label wins
over the app's, and the app's over the reader's.
**Draft a reply**, while the customer wrote last, fills the reply box from the project's documents
(`askDraft()`), names the ones it used and says what they don't cover. A person sends it.
**API**, under Channels, lists the apps the team's own code is connected to. A row opens that connection's
page (`&app=`), with a tab each for its API key, its webhook (**Send test event**, and the last failure in
words) and its emails (`&part=`). **New API key** (`?connect=new`) chooses the app first. **Change app**
moves the key, the webhook and the requests sent to another app in the same space. See [docs/REQUESTS.md](../REQUESTS.md).

## The work page — `/hub/w/:id`

- **The title** is its own field (`HubTitleEdit`, 2026-12-16): a click on it, or the pencil beside it,
  edits it where it stands at its own size; Rename in a card's menu does the same on the card. Enter or
  leaving it saves, Escape or the × beside it puts it back. On a touch screen only the pencil opens it. Anyone in the team may, as they may move it
  (`PATCH /v1/work/:id/title`). The conversation keeps the old title as a quiet line.
- **Acts** lead the header: one for the work's state (Ready, I'll do this, Give to…, Stop this agent,
  Reopen, Unarchive to Draft) and at most one beside it (Give to… or Archive). Everything else is under
  **More**: Not for me, Move to Draft, Make it private again (the author's recall), Ask someone to
  check, Copy link (its hub page), Make a public link — or, once there is one, Copy public link, Open
  public page and Stop sharing — Copy the command for an agent, Let an always-on agent take this on
  its own (`work.alone`), and Delete, asked in place.
- **The document** is the signed-in read `/w/:id?embed=1` (session cookie, no key) in a sandboxed
  same-origin frame with no scripts. Work is private until shared, so most work has no public page. The
  hub never renders a stranger's markdown as its own HTML (see [security-model.md](security-model.md)).
- **Progress** leads the sidebar: what happened, in order — sent, opened, taken and where, what they
  said, what they handed in and showed, work made from it — ending on a coral *Now* line. Built from
  `GET /v1/work/:id/context`, which records no pull.
- **The thread** (`HubThread`, `GET /v1/work/:id/thread`) is the conversation: every
  `task_event` line as chat, and a reply box to whoever holds it.
- **Faces and chips.** A person is two letters in their own colour (`HubFace`, `.avatar`, the hue
  from their name; "You" is drawn as you) on cards, the header, Progress, the conversation and the
  work hover card. Where work stands is a tinted chip (`HubStage`: Draft and Archived stone, Ready
  blue, In progress coral, Done green), leading the header and the hover card, beside the project's
  chip. Tints are `.tint[data-tone]` in styles.css: the colour at 14% under text pulled toward ink.
- **Who has it** and **Tied to** (its parent, work made from it, blockers, projects) follow.
- **Links in what people wrote** — the summary, progress notes, the hand-in's words and the
  conversation — go through `AppLinked`: any http(s) URL is a link (`linkParts()`, evidence's rule).
  A link to work here (`/hub/w/:id`, or a share link, from any host we serve) says the work's title
  and shows a card on hover or focus — where it stands, title, summary, who sent and holds it — from
  the same cached `/context` read (`HubLinkCard`); work the reader cannot see stays a plain link.
  The hub's own links to other work (Progress's "made more work", Tied to, Ask someone to check) use
  the same card, and every card has an arrow pointing at its link. A
  GitHub pull request, issue, commit or run reads `repo #2800` beside GitHub's mark, from the URL
  alone (`linkKind()` in shared/link-kind.ts): nothing is fetched from GitHub, so there is no title
  or merged state. A GitHub App would add them; not built. Inside the document's frame, URLs in
  code blocks are links too (`linked()` in work-html.ts), and a GitHub link written as its URL is
  the same chip, drawn on the server (`forgeRef()` in shared/link-kind.ts, `a.forge-ref` in styles.css)
  so it holds with no script; a link someone worded keeps their words. Project documents, in the
  hub and on their share pages, draw it too (`renderProjectMarkdown`, after the sanitiser).
  Work a document names — a bare id like `p64kbrdt` or a link to its page — is a link with its card
  (stage, title, summary), shown under it on hover or focus by the stylesheet alone (`workRef()`
  and `linkIds()` in work-html.ts, `.ref` in styles.css). The share route looks the ids up first
  (`idsIn()`), to the reach of parent and children: same room, never a draft, and its card says
  Ready or Done and never who holds it, as the share page says nothing about who answered. In a code block it is
  the link without the card, which the block's scroll would clip.
- **Everywhere text shows a link.** Titles and text not inside a link use `AppLinked` (the work
  page and Next titles, summaries, what people said, toasts, the drawer, the box page); a bare work
  id there is a link with the card once the work loads (`HubLinkCard` `bare`). Inside a link (a
  board card, a Needs you row, a linked-work row) `AppLinked inert` draws the same chip as a span
  and any other URL shortened, since a link cannot hold another.
- **Link previews.** Any other link, and a GitHub chip, shows what its page says about itself on
  hover: title, description and site from its Open Graph tags (`HubUrlCard`, `GET /v1/unfurl`).
  The server fetches, so the reader's browser asks nobody but us and the hub's policy stays
  same-origin; `unfurl.ts` fences the fetch (http(s), default ports, no private or own hosts,
  every redirect re-checked, 4s, the first 256 KB of HTML) and the edge cache keeps an answer a
  day. No images. A private GitHub repo's page says nothing, so its chip's card says what the URL
  does. One card is open at a time (`hover-card` state). Documents draw the same cards with no
  script: a share page uses previews already in the cache (`cachedPreview`, the key `/v1/unfurl`
  writes) and reads up to five missing ones after answering (`previewOf` in `waitUntil`), so the
  next view has them and no page waits on another site. GitHub and GitLab links are chips
  (`linkKind()` reads GitLab's `group/…/project/-/merge_requests/7038` as `project !7038`) and have
  a card saying what the URL says even with no preview. In the hub's frame, a card that would pass
  the frame's bottom opens above its link (`.ref.up`, set by the work page's `fit()`), since the
  frame is exactly as tall as the document. No work card there: that needs
  script. `linkKind()` lives in `shared/link-kind.ts` for both halves.
- **Loading.** The page asks for its context and its thread together, as soon as the hub starts
  loading rather than after `/v1/me` answers, through `reads` in `useHub` so the page, `HubThread`
  and a prefetch share one cache entry. Pointing at or focusing any link to `/hub/w/:id` or
  `/hub/apps/:id` starts reading that page (`prefetch`, one listener in `HubShell`). On the
  server, `/context` and `summaries()` ask their lookups at once instead of one after another.
  The hub-wide lists (`/v1/work`, `/v1/board`, `/v1/tasks`, `/v1/tokens`) are not read here: each
  loads only once a page that shows it asks (`need` in useHub), and stays loaded for the visit.

## Projects — `/hub/projects`

A project is a job the team is doing, that somebody finishes ([docs/APPS.md](../APPS.md)). It is a `job` in the
code (`/v1/jobs`, `apps/api/src/jobs.ts`, migration 0121), because `project` there is an app. It holds work and what
done means. How much is done, who is on it, what waits on a person and which apps it changes are read from
its work every time and stored nowhere. General is not one of them.
- The list has one row each and folds finished ones under it. `/hub/projects/:id` has what done means, the work,
  Add existing work, New work and **Finish**, which asks first while work is open and never changes that work.
- One piece of work is for one project at most (`job_work`), in its own space. It is chosen on Build this ("No
  project" to begin with), from More on the work's page (`HubJobPicker`), or by opening New work from a project.
- Agents read and change projects through the same routes with `?brief=1`, which answers in an agent's words and
  size: `read_project`, `write_project`, and `project` on `create_work`, `update_work` and `take` (2027-01-01).
- Work filters by app (`?app=`) and by project (`?project=`). Until 2026-12-31 `?project=` and `/hub/projects/:id`
  were an app's: the board changes the first to `?app=`, and `GET /v1/jobs/:id` answers `{ app }` for the second, so the
  page goes to the app.
- **Is it an app or a project?** Older items that could be either are asked about once (`HubJobSort`, on Apps, with one
  line on Home; `GET` and `POST /v1/jobs/questions`, migration 0122). "Project" makes one with the item's work and
  archives the item, which keeps its documents (`job.app_id`); the two pages link to each other.

Under the form to start one is the same thing as a prompt to copy to an agent (`startProjectAsk`, utils/asks.ts, 2027-01-01). It follows what is typed and who sees it, has the agent ask for what is missing, and asks for the work as drafts, so a person checks it before anyone takes it.

## Apps — `/hub/apps`

An app is a `project` in the code (docs/LOOP.md §0); the hub never calls one a project to a person, and
`HubAppNote` says what an app is on the list, in the form, when there are none and in setup. The
page shows
each top-level project as a folder (`HubProjectFolder`, 2026-12-31): its back in the project's colour,
its documents as the papers in it (three at most, none when there are none, the last one saved in front
by name), and on its front the description, open work, documents and last change, rolled up over the
projects inside it (`projectsFrom()`). "Changed · …" leads the front when something in it changed since
you last looked. Pointing at a folder, or reaching it by keyboard, tips it open and lifts the papers to
show who saved the last one; on a phone a tap opens the project. The whole folder is the link. The title
and New project share a line with the summary under them, over a plain create form and the agent's ask.
`/hub/apps/:id` has three tabs at their own addresses (`?tab=documents|work|history`):
**Documents** leads with the README rendered in full, then the other documents (last editor, person
or agent, and when), projects inside it listed quietly, and files; a document opens in place
(`?doc=`, `HubProjectDocument`), is edited as rich text (`HubDocEditor`, Markdown on the server), saves a new version with the version it opened and refuses a stale
one, and an earlier version is read-only at `?doc=…&v=…` with "Put this version back". Whoever manages
the project can **Show to customers** a document: the chat's customers read that version until a newer
one is shown ([docs/REQUESTS.md](../REQUESTS.md) §4c). **Work** is
the project's register (Work · With · State · Age · one action) for open work. Under it, Done
recently is closed by default (a reveal with its count); opened, it is a log by day (Today,
Yesterday, This week, Last week): each row the hand-in's own words, who finished it and what was
shown (screenshots, checks), or "Closed without a hand-in" for archived work (2026-11-27, option A of
three mocked; the summary of what was asked swamped the old rows). "New work"
opens the box with `?app=`, which files into that app's team and links it here.
The page draws whatever was read for it before (an earlier visit, or a hover) at once and refreshes
behind it; `GET /v1/projects/:id` carries the README's body, so it opens in one request, not two.

## The box

`/hub/new` is a writing surface: one tall editor (`HubWriter`, `class="box"`) under "What do you
need?", with Attachment (a picture is drawn inline; a PDF, zip or text file is kept as an attachment the work claims), @ Person and # Group inside it and **File it** (or ⌘/Ctrl+Enter, caught
before the editor turns it into a line break). Starter lines sit under it as quiet text while it is
empty; a team picker shows only for someone in several teams. Beside it (under it on a phone) is
the agent's reading, refreshed as you write from `POST /v1/compose/preview`: Work (title and tag),
Project (mark or "Not in a project"), For (group or everyone, with the reason), Worth checking when
unsure, what is kept as it came, and Looks like (work already on the board, each with its project,
holder or state and age); on a phone the editor's foot repeats the reading in one line. Filing turns
the page into "Filed: <title>" with Project, For and Why, and Open it, Write another, Move… (project
and who it is for, in place) and, set apart, Undo: it deletes the work, which takes its unread feed
lines with it (`forgetWork()` in notify.ts, from `DELETE /v1/work/:id`, which answers `told`), and
says how many people may already have been told by mail or push, which cannot be recalled. The last
five filings are a register below. An empty preview answering 501 means there is no reader, and the
page says "Writing it down here isn't set up" before anyone writes. `?shared=1` (a phone's Share)
lands with the shared words and pictures already in the editor.
**History** merges work finished (who, person or agent, and what was shown) and document versions,
newest first, with no counts. Work and History come from one read, `GET /v1/projects/:id/project`
(`apps/api/src/project.ts`), which owns no table.

The change mark on a project, a document or a History line is the server's answer, said one way, "Changed ·
<what>": unread news on its work, or a document version someone else saved after you last opened
that document (`document_seen`, migration 0064, `docChange()` in project.ts). Opening the
document clears it (`PUT /v1/projects/:id/documents/:doc/seen`). Nothing is kept in the browser. Deleting a project or a file asks in place at the foot
of Edit or on the file's row, naming what goes. There is no `/hub/apps`:
nothing outside the hub linked to it. See [projects.md](projects.md).

## Live

The hub keeps itself current while open (`useLive`, `GET /v1/events`): an event refreshes what it
touches, and anything that needs you arrives as a toast. See [notifications.md](notifications.md).

## Settings

Five pages, one topic each, at `/hub/settings/[[tab]]`:
- **Account** (`/hub/settings`): profile, sign-in, notifications (push, per device).
  Needs you, the work board and the filed screen also ask for push once (`HubPushNote`), with why;
  "Not now" is kept per device.
- **Plan**: your own plan, as facts (plan, work used, ends on, billing), sandbox badge when the key
  is a sandbox one.
- **Teams**: each team under its name — members as a register with remove/leave asked in place,
  invite link, groups and channels (owners), and the team's plan; checkout owner only, everyone
  else told who can.
- **Agents** (`/connections`, the address it had before the split): connected apps and API tokens,
  what acts as you.
- **Integrations** (`/integrations`): email, Sentry, PostHog and webhooks, what sends work to you.

It was one scroll of ten sections, and people found it overwhelming. Since 2026-10-30 the pages
are the hub's tabs (each its own address, an ink bar, a status dot on a tab with something broken)
under a heading and a one-line summary of facts, and each page opens with only the "Needs you"
items that belong to it. Every block is `HubSettingsSection` (a title over one ink rule, a line
saying what it is for) holding `HubSettingRow`s (label left, control right; stacked on a phone) or a
register; every destructive act asks in place and names what breaks. An old
`/hub/settings#anchor` link is forwarded to the page holding that anchor (`tabOf()`); a
`#token=` fragment is not an anchor. There is no Clean-up section: proof clean-up is a fixed rule
(work.md).

## Sources
- `apps/web/app/pages/hub/index.vue` (Home), `pages/hub/needs.vue` (Needs you), `utils/needs.ts`, `components/hub/Sidebar.vue`, `utils/projects.ts`, `apps/api/src/needs.ts`, `pages/hub/work.vue`, `composables/useWorkLists.ts`, `pages/hub/w/[id].vue`, `pages/hub/apps/`, `pages/hub/projects/`, `apps/api/src/jobs.ts`, `components/hub/ProjectDocument.vue`, `apps/api/src/project.ts`, `pages/hub/settings/[[tab]].vue`
- `apps/web/app/components/hub/Board.vue`, `BoardCard.vue`, `BulkBar.vue`, `CardMenu.vue`, `app/composables/useWorkLists.ts`, `app/utils/progress.ts`, `app/composables/useHub.ts`, `useLive.ts`
- [AGENTS.md](../../AGENTS.md): "A team's board is one board", "The hub shows a piece of work by framing it…", "The hub is live…"
