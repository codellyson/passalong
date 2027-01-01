/**
 * Which passalong CLI is calling, and whether it is too old to be served.
 *
 * The server's rules deploy the minute they merge; the text that tells an agent how to follow them
 * ships inside the CLI and reaches a machine only when somebody reinstalls it. For two weeks that
 * gap was the product: a hand-in was refused with a rule, the stdio MCP on 0.9.0 still told agents
 * the opposite, and the agents did what the older text said — published a second work to carry
 * their evidence. The update notice existed and could not help, because `passalong mcp` never
 * prints one and an agent never reads stderr.
 *
 * So the server says it, as a refusal on the call the agent just made, which is the one text an
 * agent is sure to read. It refuses the CLI only: the hub, the hosted MCP and anybody's script are
 * not an installed package and have nothing to update. A CLI is what states its version. 0.11.0 and
 * older stated none, and are served: they look exactly like any script on Node's own fetch.
 *
 * Imports no sibling, so `test/clients.test.mjs` can load it under Node's type stripping.
 */

/** Sent by every CLI from 0.12.0 on, holding its package version. */
export const CLIENT_HEADER = "x-passalong-version";

/**
 * The oldest CLI this server serves. **Raise it only once that version is `latest` on npm**: this
 * deploys on merge, and a floor above what npm hands out refuses every agent with nothing it can
 * install to get past it.
 *
 * 1.9.0, since it went `latest` on 2027-01-01. What customers use is an app now and a project is a
 * job the team finishes (docs/APPS.md), and an older CLI tells its agent the opposite: it calls an
 * app a project, has no tool that reads or starts a project, and does not pass on which project the
 * work it took is for. 1.9.0 has `read_project` and `write_project`, and names both as the hub does.
 *
 * Before that, 1.8.0, since it went `latest` on 2026-12-02. Older CLIs and their stdio MCP send an agent's whole
 * story as its question, with no `context` field; the server splits that, but only 1.8.0 tells the
 * agent to keep the question to one sentence and put the rest in `context`.
 *
 * Before that, 1.2.0, since it went `latest` on 2026-11-06. A 1.1.0 runner works in one repo per terminal, takes
 * only work whose target is exactly its repo, says nothing of what its agent is doing, reports its
 * give-back as "stopped without finishing (exit 0)" with the last line it printed, and tells an agent
 * on a GitLab checkout to open a pull request with `gh`, which cannot work there. 1.2.0 serves a
 * whole folder of checkouts, sends each agent's steps to the hub as it works, leads a give-back with
 * what the agent said, leaves alone work it no longer holds, and opens a GitLab merge request.
 *
 * Before that, 1.1.0, since it went `latest` on 2026-11-06. The runner changed under it: an older `work --watch`
 * runs every agent in the checkout itself, one at a time, and leaves work it did not finish held
 * there without giving it back, so its Safe to run alone tick stays on and the same runner takes it
 * again once the sweep puts it back. 1.1.0 gives each piece a worktree and branch, finishes as a
 * pull request, passes unfinished work back to its author with the tick cleared, waits on a
 * question rather than giving up, and its MCP server's `ask` offers choices.
 *
 * Before that, 1.0.0, since it went `latest` on 2026-11-02. Work is one thing now: no kinds, no sections, no
 * templates, and an older CLI tells its agent the opposite — it files under a kind the server no
 * longer has, pads a short note out to a template, and calls `approve`, `reject`, `done`, `share`
 * and `task`, which went. 1.0.0 is `new`, `board` and the 17 tools over work, project, document
 * and file.
 *
 * Before that, 0.20.0, since it went `latest` on 2026-10-16. An agent may hold several things now, and older
 * CLIs tell it the opposite: their session-start hook steers a new session onto whatever the
 * worktree holds, their Stop hook blocks it over another session's work, and their instructions
 * say to check what you hold with a no-id take, which now claims new work. 0.20.0 lists every hold,
 * says to settle only your own, and checks with board.
 *
 * Before that, 0.19.0, since it went `latest` on 2026-10-16. There is no review stage now: a hand-in is final
 * and needs proof, and older CLIs tell their agents a hand-in waits for review, describe the write-up
 * work a task no longer needs, and have no `reopen`. 0.19.0 says finishing is final and shows proof.
 *
 * Before that, 0.18.0, since it went `latest` on 2026-10-14. Every piece of work is now a draft until a person marks
 * it Ready, and an older CLI shares work as Ready, which the server refuses with a 409
 * an agent cannot get past. Older CLIs also answer `take` and `pass` without holding the work. 0.18.0 shares every kind as a draft and takes every kind with a claim.
 *
 * Before that, 0.16.0: agent-first projects, and the installed MCP and capture instructions. An
 * older stdio server has no project tools, and a cached instruction can lead an agent to the old
 * work rules.
 *
 * Before that, 0.15.0 since it went `latest` on 2026-10-08. Older CLIs file a bug or task for nobody when no
 * `--to` is given, so a member of a team records issues the team never sees; 0.15.0 sends them to
 * the current team.
 *
 * Before that, 0.13.1 since 0.14.0 went `latest` on 2026-10-08. 0.13.0 and older cannot file a bug against this
 * server: they write no `summary:`, a new work without one is refused, and `file_bugs` has no field
 * to give one — agents on them were publishing a bug by hand to get past it. 0.13.1 is the first
 * that says it. 0.14.0 adds nothing the server depends on, so it is not forced.
 *
 * Before that, 0.12.0 since it went `latest` on 2026-09-25: the first release that sends its
 * version, and the first whose follow-up note stopped telling agents to publish what they found as
 * a new work.
 */
export const MIN_CLIENT = "1.9.0";

/** Is `a` before `b`? Numeric parts only; anything unreadable is never called old. */
export function older(a: string, b: string): boolean {
  const parts = (v: string) =>
    (String(v).split("-")[0] ?? "").split(".").map((n) => Number.parseInt(n, 10));
  const x = parts(a);
  const y = parts(b);
  if (x.length !== 3 || y.length !== 3 || [...x, ...y].some(Number.isNaN)) return false;
  for (let i = 0; i < 3; i++) {
    const p = x[i] ?? 0;
    const q = y[i] ?? 0;
    if (p !== q) return p < q;
  }
  return false;
}

/**
 * The refusal for a CLI below the floor, or "" to serve it.
 *
 * Written to the agent as much as the person, because the agent is the one reading it: it can run
 * the install itself, and it cannot restart the server it is talking through — that step is the
 * person's, so it is told to say so rather than carry on with the old tools.
 */
export function tooOld(header: string | null | undefined, floor = MIN_CLIENT): string {
  const version = String(header ?? "").trim();
  if (!version || !older(version, floor)) return "";
  return (
    `This is passalong ${version}, and passalong.dev needs ${floor} or later: the rules changed and this ` +
    "build tells agents the old ones. Update it: npm i -g passalong@latest. Then restart " +
    "whatever runs `passalong mcp` (in Claude Code: /mcp, then reconnect passalong, or start a " +
    "new session): a running server keeps the old code until it restarts. Agents: run the " +
    "update yourself, then tell the person the restart is needed, and stop until it is done."
  );
}

/**
 * What wrote a piece of work, in one string: `cli@<version>`, `mcp`, `hub` or `api`.
 *
 * Stored on the work row at every publish (migration 0035), so a malformed work can be traced to
 * the release that produced it. The surface is known from the credential, which the server checked
 * itself; the version is what the CLI said, and it is diagnostic, not a permission — nothing is
 * decided by it that `tooOld` does not already decide.
 */
export function writtenBy(via: "internal" | "session" | "token", header?: string | null): string {
  if (via === "internal") return "mcp";
  if (via === "session") return "hub";
  const version = String(header ?? "").trim();
  return version ? `cli@${version.slice(0, 32)}` : "api";
}
