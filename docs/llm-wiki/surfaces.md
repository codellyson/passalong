# Surfaces

Every answer exists in all three of the hub, the MCP tools and the CLI — take, progress, hand in,
pass, reopen, Ready and Draft, archive — because a signal in only two is one a third of users cannot
send.

## CLI — `packages/passalong`

Published to npm as `passalong` (1.0.0 speaks work). Plain ESM, few flags on purpose. Work lives on
the server and the CLI keeps no copy unless asked: `take --save` writes `.passalong/<id>.md`, and
`export` walks `GET /v1/export`. Writing work needs an account. `tidy()` clears copies older CLIs
left, once per machine. Prints the id on stdout and everything else on stderr, so
`ID=$(passalong new draft.md)` works.

- `new` (a sentence or a file), `board`, `list`, `open`, `take`, `progress`, `hand-in`, `pass`,
  `ask`, `reply`, `assign`, `release`, `reopen`, `ready`, `archive`, `rm`, `attach`, `work`, `hub`,
  `export`… `share`, `task`, `pull`, `start`, `inbox`, `activity`, `log`, `tasks`, `recall`,
  `approve`, `reject` and `done` are gone.
- `passalong setup` installs the Claude Code capture skill, the MCP server and hooks. The skill writes
  what a session learned into the app's documents, with a line on its Log — never a document for one person.
- **Too old is refused, not warned.** Every call carries `x-passalong-version`; below `MIN_CLIENT`
  (1.9.0 since 2027-01-01, the first that knows apps from projects; each is raised only once it is
  `latest` on npm) the API answers 426 with the install command. An agent never reads stderr, so the refusal is the one text it is sure to see. The
  package release is staged by CI and requires a maintainer's npm approval.

## MCP — one set of tools, served two ways

- **stdio**: `passalong mcp` (`packages/passalong/src/mcp.js`), for anything that runs a process.
- **HTTP**: `POST /v1/mcp` (`apps/api/src/mcp-http.ts`), for assistants that add remote servers.
  It owns no logic: every tool dispatches back through the app's own routes with the caller's token,
  so each rule lives in one route. Stateless.
- **19 tools over five nouns** (docs/WORK.md). Work: `take`, `progress`, `hand_in`, `pass`, `ask`,
  `create_work` (one or many; `draft: true` for a plan), `find_work` (an id reads it, words search,
  nothing is the board), `update_work`. Apps: `find_apps`, `save_app`, `read_document`,
  `save_document`, `delete_document`. Projects: `read_project`, `write_project`. Files: `add_file` (a path over stdio; a file input or a
  one-time upload link over HTTP), `read_file`, `delete_file`. Account: `accounts`, stdio only —
  over HTTP the bearer token is the account, so it has 18. About 45 older tools went: one tool per job.
  Tool names, descriptions and instructions use only the five nouns. `find_work` with nothing is still drawn as a
  board in hosts with MCP Apps, where each Ready row has Take: it sends the agent "Take <id>" through
  `ui/message`, so the agent calls `take` and gets the work and its rules. The same page draws one piece of work when `take` or `find_work` with an id answers, and a search's matches. The Claude desktop app puts that message in the box for the person to send; it refuses a page's tool calls and its fetches to 127.0.0.1, so nothing on the page can start the agent there. In coding agents
  (Claude Code, VS Code, Cursor) the stdio `find_work` offers Ready work as a click-to-pick list (MCP
  elicitation) when the worktree holds nothing, and tells the agent to take the choice; it and `passalong board` show Ready work by lane as the hub's board
  groups it (You, each teammate, each group, Anyone), read from `/v1/tasks`, which lists all open
  work before any finished work.
- **`project` can be either.** On `take` and `update_work` it is a project's id or, from an older note or client, an
  app's. `/v1/take` and `GET /v1/jobs/:id` tell which, since no id is both. The other tools read it as `app`.
- **What `take` hands over**, in order: replies left on it, the work it came out of, the project it is part of
  (`part_of`: what done means and how far it is, `partOf` in jobs.ts), what to know
  first (each app it is filed in: the head of its README and its other documents by name), the
  rules (read before you change anything, search the whole tree, shoot the running thing, keep your
  evidence), the work as written, and where what it learns goes.

## API — `/v1/*`

Hono on D1, mounted inside the web Worker. Bearer token (CLI, MCP) or session cookie (hub) through one
middleware. Full list in [docs/wiki/api.md](../wiki/api.md).

**`/docs/api`** (2026-12-16) is the part customers build on, written for whoever builds their app:
get a product key, send a request, what each status means, tell the customer, errors and limits. It
shows only `PUBLIC_CALLS` (`apps/web/app/utils/api-calls.ts`, the four `/v1/requests` calls), in words
read from `openapi.ts`. Adding one is a promise not to change it. Each has **Try it** (`ApiTry.vue`):
the real call from the page with a pasted product key, kept in the page's memory only. The rest of
`openapi.ts` is for agents without MCP, and can change.

## Share links

`/w/:id/:key` — the id is an address, the **key is the secret**. Renders the work plainly, with no
script, for anyone holding it; `.md` gives the raw markdown to an agent. `?embed=1` is the document alone, for the
hub to frame.

## Unfurl cards

`/w/:id/:key/og.png`, drawn with satori/resvg. Each card is drawn once and kept in the edge cache,
keyed by a hash of its markup — a retitled piece of work is a new key, never a stale picture, and the share
key never reaches the cache. The site's own card, `/og.png`, is a file made from `apps/web/og/site.html`. The edge cache works only on the custom domains, not `workers.dev`.

## Sources
- `packages/passalong/bin/passalong`, `src/passalong.js`, `src/mcp.js`, `src/api.js`
- `apps/api/src/mcp-http.ts`, `apps/api/src/clients.ts`, `apps/api/src/og.ts` (`cached`)
- [AGENTS.md](../../AGENTS.md): "The MCP server is served two ways…", "A CLI too old…", "Every answer exists in all three places…"
- `apps/web/public/llms.txt` — the public version for agents using it
