# MCP directory listings — drafts

Drafted 2026-10-02. Nothing here has been submitted.

## Where to list, and what each one needs

| Directory | How to submit | Needs a public GitHub repo? | Status |
|---|---|---|---|
| Official MCP Registry (registry.modelcontextprotocol.io) | `mcp-publisher publish` with a `server.json`; the npm package must carry a matching `mcpName` | No: npm package + remote URL are enough | Ready once `mcpName` ships in an npm release |
| PulseMCP | Pulls from the Official Registry automatically (its own submissions are paused) | No | Follows from the registry |
| mcp.so | Form at mcp.so/submit | Yes: "only support public GitHub MCP servers" | Blocked while the repo is private |
| Glama | "Add MCP Server" with a GitHub URL; optional `glama.json` in the repo | Yes | Blocked while the repo is private |
| awesome-mcp-servers lists | Pull request adding one line | In practice yes: the line links to the repo | Blocked while the repo is private |

## The copy

### Name

Passalong

### One line (registry `description`, max 100 characters)

Bugs, emails and alerts land in one place. Your agent takes each one and comes back with proof.

### Tagline

Your agents handle every request your team sends

### Title

Passalong: your agents handle every request your team sends

### Short (about 250 characters, for cards and forms)

Bugs, emails and alerts land in one place. Your agent takes each one and comes back with proof. Any agent that speaks MCP can take work. Passalong never runs it for you.

### Long (for the description field on mcp.so, Glama and PulseMCP)

Your agents handle every request your team sends. Bugs, emails and alerts land in one place. Your
agent takes each one and comes back with proof. Passalong is a hosted hub, an MCP server and a CLI.

You describe the work once, as a piece of work: a title, a one-line summary for people, and whatever the agent needs —
text, pictures and files.
Any agent with the Passalong MCP server can pick it up.

- **One agent per job.** An agent takes a piece of work before working on it, so two agents never do the
  same work, and everyone can see who has what.
- **Progress you can see.** The agent posts a note at each milestone. Thirty minutes of silence
  marks the work as stalled.
- **Evidence, not claims.** A hand-in is refused without evidence: the command that was run and the
  lines that decided it, a test summary, a link, or a screenshot. Finished work that isn't right is
  reopened with a reason, and the next agent reads why.
- **Works across tools.** Claude Code, Codex, ChatGPT, Claude, or anything that speaks MCP or
  HTTP. Work is markdown, and `passalong export` takes all of it with you.

### Install

Local (stdio), with the Claude Code skill and hooks:

```sh
npm i -g passalong
passalong setup
```

Any MCP client, by hand:

```json
{ "mcpServers": { "passalong": { "command": "passalong", "args": ["mcp"] } } }
```

Remote (Streamable HTTP, OAuth or a bearer token): `https://passalong.dev/v1/mcp`

### Tools (19)

- Working a piece of work: `take`, `progress`, `hand_in`, `pass`, `ask`
- Writing and finding work: `create_work`, `find_work`, `update_work`
- Apps: `find_apps`, `save_app`, `read_document`, `save_document`, `delete_document`
- Projects: `read_project`, `write_project`
- Files: `add_file`, `read_file`, `delete_file`
- Accounts: `accounts`

### Categories and tags

- Category: Developer tools. Second choice: Project and task management.
- Tags: coding agents, task management, delegation, claude code, codex, chatgpt, multi-agent, code review

### Links

- Website: https://passalong.dev
- Docs: https://passalong.dev/docs
- Setup: https://passalong.dev/connect
- npm: https://www.npmjs.com/package/passalong
- License: MIT
- Icon: https://passalong.dev/icon-512.png

## Claude's connector directory

Refused 2026-12-13, automatically, for two things: `add_file` returned a curl command for Claude to
run, and the listing did not say which tools send or delete. The server now returns only the upload
address. Paste this as the description, which the reviewer reads as the README. The hosted server
has 18 tools: all of the above but `accounts`.

> Passalong keeps a team's work and what it knows in one place. Claude can take a piece of work,
> report progress, ask you a question, and hand the work in with evidence. It can also read and
> update your apps' documents.
>
> **What Claude can read:** the work, apps, projects, documents and files your Passalong account can
> open (`find_work`, `find_apps`, `read_project`, `read_document`, `read_file`).
>
> **What Claude can send or publish to your team:**
>
> - `create_work` writes new work and sends it to the teammate, group or team it is for. They are
>   notified in Passalong, and by email, push or a connected chat room if they turned those on.
>   With `draft`, nobody is sent it until a person marks it ready.
> - `take`, `progress`, `ask`, `pass` and `hand_in` change the state of a piece of work, and can
>   notify the people on it. `hand_in` finishes the work or puts it up for review.
> - `save_app` and `save_document` create and change apps and documents. In a team's app,
>   the whole team sees the change.
> - `add_file` uploads one file: one you gave Claude, or a screenshot or log it made for the work.
>   Anyone who has a picture's link can open the picture. The upload goes to a one-time passalong.dev
>   address.
>
> **What Claude can change or delete:**
>
> - `update_work` replaces the text of a piece of work, moves it to an app, archives it, or
>   changes who it is for. Changing who it is for changes who is asked to do it, and takes it back
>   from anyone left out.
> - `delete_document` permanently deletes a document and its earlier versions.
> - `delete_file` permanently deletes a file from an app.
>
> **What Claude cannot do here:** no tool makes a payment, changes a plan, invites or removes team
> members, or deletes a whole app. Claude is told to delete only what you asked it to delete.

## Official MCP Registry: `server.json`

Generate the skeleton with `mcp-publisher init` so the `$schema` URL is current, then set these
fields. Namespace `io.github.codellyson/*` signs in with GitHub. `dev.passalong/*` would need a DNS
TXT record instead, and reads better in listings.

```json
{
  "name": "io.github.codellyson/passalong",
  "description": "Bugs, emails and alerts land in one place. Your agent takes each one and comes back with proof.",
  "version": "0.13.0",
  "websiteUrl": "https://passalong.dev",
  "packages": [
    {
      "registryType": "npm",
      "identifier": "passalong",
      "version": "0.13.0",
      "transport": { "type": "stdio" },
      "packageArguments": [{ "type": "positional", "value": "mcp" }]
    }
  ],
  "remotes": [{ "type": "streamable-http", "url": "https://passalong.dev/v1/mcp" }]
}
```

`packages/passalong/package.json` needs `"mcpName": "io.github.codellyson/passalong"`, and that
has to be in the version on npm before the registry will accept the package.
