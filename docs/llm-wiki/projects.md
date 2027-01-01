# Apps (projects in the code)

> **People and agents say "app"** (2026-12-31): something the team's customers use. This page, the code, the
> database and the routes say project for the same thing. The hub's pages are `/hub/apps` and `/hub/apps/:id`;
> an old `/hub/projects/:id` address still opens its app with its query (`GET /v1/jobs/:id`), and `/hub/projects` is now the
> team's projects, which are a different thing ([hub.md](hub.md)). The tools are `find_apps` and
> `save_app` with an `app` parameter; the hosted server turns calls under the old names into today's
> (`todaysCall`, mcp-http.ts). On `take` and `update_work`, `project` is a project's id or an app's, and the id says which.

> **Direction since 2026-10-29** ([LOOP.md §0](../LOOP.md)): projects become **projects**, one per
> product or repo, and all work lives in one (build step 4). Agents already call them projects: the
> tools are `find_projects`, `save_project`, `read_document`, `save_document`, `delete_document`,
> `add_file`, `read_file`, `delete_file` (docs/WORK.md).

> **General is not an app** since 2026-12-31 ([APPS.md](../APPS.md), step 3). Passalong makes none any more, and work with
> no repo is in no app. An old one is out of every list (`NOT_GENERAL`, needs.ts) unless it holds something besides work;
> one with documents still takes its team's work with no repo, so agents still get them (claims.fileWork).

**A project is a place; its documents are what to know; work is what to do.** That is the one rule
for sorting what goes in. Anything someone still has to act on — an open defect, work not yet done, a
check nobody ran — is work, because work has an owner, a state and an answer. A document has none of
those and notifies nobody: an agent that filed an incident's open defects as documents left them with
nobody on them. Overviews, decisions, and findings already resolved are documents. Both MCP servers
lead their instructions with this rule, `save_document` repeats it ("anything someone must still act
on is work (create_work)"), and `packages/passalong/test/project-rule.test.js` holds both servers and
`llms.txt` to it. Where a project lives comes back as `space` from `find_projects` and `save_project`
("private …" or "team …"), and agents are told to report that — an agent once told a person a project
was in the team space when it had made it private.

A project carries the repo it is built from (`repo`, migration 0067, '' for none — a marketing project
has none), set by `save_project` and the hub's Edit and setup forms through POST/PATCH `/v1/projects`,
and returned by `find_projects`; an agent writing or checking its documents reads that repo.

What an agent learns goes into a project's documents, not into a piece of work for one person: the
capture skill and the server instructions say to read the README and the page for that area, update
the page that already covers it, and add a line to its Log.

A project holds the material for a project that outlives one piece of work: a README, a page per
area, a Log, a tutorial's brief, script, screenshots and reference files. Linking work to the project
gives it that context without copying the files into its markdown. Projects can nest at multiple levels within one private or team space.
Each project may carry a grouping color; an uncolored child inherits its parent's color in the hub.
The hub list shows top-level projects and opens each level with a chevron, so depth costs nothing
until somebody opens it; each level steps in once beside a thin rail rather than slanting further.
People can select several projects to recolor, move or delete them; a project's checkbox stands in
for its icon on hover. "Move to…" offers only legal destinations and marks the one a project is
already in. Moving a parent keeps its subtree together, and the API refuses cycles and moves across
spaces whatever a client offers: those rules live in `project-tree.ts`, which imports no sibling so
`test/project-tree.test.mjs` runs them against real SQLite.

Each project is private to its creator or shared with one team. Team membership grants reading and
writing; only its creator or a team owner can delete the whole project. Files are owned by the
project, not by linked work. They remain private downloads with byte-checked types and an R2
key under `projects/`; removing work does not remove its project material.
When a team's plan lapses, its projects remain readable but cannot be changed.

Documents are Markdown that a person can read and edit in the hub and an agent can read and edit
through either MCP server. Agents can also read project images and small text files directly.
The hub's project page has Work, Documents and History tabs. Its own actions are one row — Shared
(the link, Copy and Stop sharing in a menu; Share when it has none), Edit, and More (Archive,
Delete…) — rather than the share link sitting open above the tabs (2026-11-22). Documents is laid
out as the shared page is: a side list of what the project holds (README first, its other pages,
the projects inside it, its files, New document and Add a file) and one thing open beside it — the
README unless `?doc=` or `?file=` names another. A file opens as its name, size, a large preview
when it is a picture, Download and Delete. A document opens with its name in the serif (the README
under the project's own name instead), its version line with Versions, Edit, and More (Rename,
Move to…, Delete…). On a phone the side list follows what is open. The README comes with the
project's own answer and is not read a second time.

Documents render as sanitized GitHub-flavored Markdown, including tables, task lists, footnotes and
GitHub's `> [!NOTE]` alerts, through the same remark pipeline the share pages use, and are drawn by
the same `article.prose` rule (the serif at 18px, ruled sans tables): until 2026-11-22 the hub drew
them in a `div` with a scoped copy of that rule, so its tables, alerts and third-level headings
looked unlike the share page's. Markdown images appear as links so opening a private document does
not silently fetch a third-party image. Editing is TipTap, kept as Markdown on the server.
Each save sends the version that was opened; a newer save is refused,
so one editor cannot silently overwrite the other. Revision snapshots let a person bring earlier
text back into the editor and save it as a new version.

The MCP server instructions tell an agent to call `find_projects` before `save_project`, infer the
name and first document from a short request, pass a team slug only for an explicitly shared project,
then use the returned id with the document and file tools. `save_document` writes, renames and moves a
document (to another project in the same space, by changing its `project_id`, so its id and history go
with it — never a copy and a delete, and never across spaces, since that would share it), and refuses
a stale version so nobody's writing is lost. `read_document` with `history` lists and returns earlier
versions, so a bad edit can be saved back over. A local agent adds a file by path; a hosted one passes
a client file input or asks `add_file` for a one-time upload link for a file in its sandbox.
`read_file` brings an image or small text file into the agent's context. `delete_document` and
`delete_file` remove one document or file for good — marked destructive, and told to act only on a
person's request. No tool deletes a whole project: one mistaken call would take every sub-project and
file, so that stays a person's act in the hub.

In the hub a project is a project (`/hub/projects/:id`): its linked work is the Work tab's register,
each row opening its work page, and its documents and finished work are one History
(`GET /v1/projects/:id/project`, `project.ts`). Linking is `POST`/`DELETE
/v1/projects/:project/work` ("Add existing work"); with `move: true` the POST also takes the work out
of every other project, which is how work moves: **Move to project…** under More on the work page, and
`update_work`'s `project` for agents (2026-11-08). "New work" opens the box pre-set to the project, which links what it files.
An agent can work through a project's ready work: `take` with `project` and no id (both MCP servers,
`passalong take --project <id>`, `POST /v1/take`) hands out the next ready, untaken, unblocked piece
filed in that project or one inside it, for the caller, whatever its repo — naming the project
replaces the repo rule (`claims.next`, 2026-11-27). The Work tab says how many pieces that would
hand the reader's agent (`takeable` in the project's view) and offers **Copy for your agent**, the
sentence to paste (`projectWorkAsk` in `utils/asks.ts`).
Each saved version records what saved it (`document_revision.client`, migration 0063): `hub`
is a person, `mcp` and `cli@…` an agent, `api` and '' unknown — never guessed. Who has seen which
version is `document_seen` (migration 0064): opening a document in the hub writes the row, a
save writes it for the saver, and a version someone else saved after it marks the document changed
for that account. A work page lists its
projects under "Tied to".

A project can be shared the way work is: a secret link, `/p/<id>/<key>` (migration 0048,
`project.share_key`), that anyone holding can read with no account. It opens that project and every
project inside it, never anything above or beside it, and never its linked work, which has
links of its own. Unlike work, a project is not shared until someone asks — "Share link" in the
hub; agents have no tool for it — because it holds private files; "Stop sharing" clears the key so
every copy of the old link stops working, and sharing again makes a different one. The page runs no
script and is never indexed, like a share page; files are downloads, never shown inline. It opens on
the README, listed first, under the project's name rather than repeating it; any other document is
named above its text, and links between a project's pages open them within the share
(`?in=…&doc=…`), as they do in the hub.

## Sources

- migrations 0046 and 0047, `apps/api/src/projects.ts`, `apps/api/src/project-tree.ts`
- `apps/api/migrations/0063_document_client.sql`, `apps/api/migrations/0064_document_seen.sql`, `apps/api/src/project.ts`
- `apps/web/app/pages/hub/projects/`, `apps/web/app/components/hub/ProjectDocument.vue`, `apps/web/app/components/hub/Shell.vue`
- `apps/api/src/mcp-http.ts`, `packages/passalong/src/mcp.js`
