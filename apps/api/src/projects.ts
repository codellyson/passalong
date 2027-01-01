/** Small projects: readable Markdown, their files, and links to actionable work. */
import { Hono, type Context as HonoContext } from "hono";
import { ATTACH_MAX, safeName, sniffAttachment } from "./attachments.js";
import { gatherRepoWork, repoKey, reposOf } from "./claims.js";
import { mintOrigin } from "./hosts.js";
import { changeWords, NOT_GENERAL } from "./needs.js";
import { type PostHogEnv, reportStep } from "./posthog.js";
import { docChange, projectView, SAVER, seeDocument } from "./project.js";
import { findVisible, moveProblem, type Project, repoOf } from "./project-tree.js";
import { planNow } from "./quota.js";
import { tagList } from "./work.js";

type Env = PostHogEnv & { DB: D1Database; SHOTS?: R2Bucket; PUBLIC_ORIGIN?: string };
type Vars = { account: string; client?: string };
type Context = { Bindings: Env; Variables: Vars };
type Document = {
  id: string;
  project_id: string;
  name: string;
  body: string;
  version: number;
  updated_by: string;
  created: string;
  updated: string;
};
type StoredFile = {
  id: string;
  project_id: string;
  name: string;
  type: string;
  bytes: number;
  uploaded_by: string;
  created: string;
};

const routes = new Hono<Context>();
const id = () => {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return [...bytes].map((b) => alphabet[b % alphabet.length]).join("");
};
const now = () => new Date().toISOString();
const message = (
  c: { json: (v: unknown, status: number) => Response },
  status: number,
  text: string,
) => c.json({ message: text }, status);
const titleOf = (value: unknown, limit = 100) =>
  typeof value === "string" ? value.trim().slice(0, limit) : "";
const COLORS = new Set(["", "coral", "amber", "green", "blue", "violet", "teal", "stone"]);
const REPO_PROBLEM =
  "Write the repo as one address, like github.com/acme/billing, in 200 characters or fewer.";

/** At most this many repos to a project (migration 0081). */
const REPOS_MAX = 10;
const REPOS_PROBLEM = `Give up to ${REPOS_MAX} repos, each one address like github.com/acme/billing.`;

/**
 * A `repos` list as given: each one checked as `repo` is, empties dropped, the same repo written
 * two ways kept once, the main one first. Null when one is not a repo or there are too many.
 */
function reposList(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const out: string[] = [];
  for (const v of value) {
    const r = repoOf(v);
    if (r === null) return null;
    if (r && !out.some((o) => repoKey(o) === repoKey(r))) out.push(r);
  }
  return out.length > REPOS_MAX ? null : out;
}

/**
 * Set a project's repos to `repos`, the first as its main one: the others replace what
 * project_repo held. Open work for a repo it did not have before joins it (gatherRepoWork).
 */
async function setRepos(
  c: { env: Env; get: (key: "account") => string },
  project: Project,
  repos: string[],
  at: string,
): Promise<void> {
  const before = new Set((await reposOf(c.env.DB, project)).map(repoKey));
  const [main = "", ...rest] = repos;
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE project SET repo = ?, updated = ? WHERE id = ?").bind(
      main,
      at,
      project.id,
    ),
    c.env.DB.prepare("DELETE FROM project_repo WHERE project_id = ?").bind(project.id),
    ...rest.map((r) =>
      c.env.DB.prepare(
        "INSERT OR IGNORE INTO project_repo (project_id, repo, added_by, added) VALUES (?, ?, ?, ?)",
      ).bind(project.id, r, c.get("account"), at),
    ),
  ]);
  for (const r of repos) {
    if (before.has(repoKey(r))) continue;
    // A project Passalong made for this repo, in this space and still its own, joins this one: a
    // person just said which product the repo belongs to.
    const { results: made } = await c.env.DB.prepare(
      `SELECT * FROM project WHERE auto = 'repo' AND id <> ? AND archived = ''
         AND ${project.team_id ? "team_id = ?" : "team_id = '' AND created_by = ?"}`,
    )
      .bind(project.id, project.team_id || project.created_by)
      .all<Project>();
    for (const m of made)
      if ((await reposOf(c.env.DB, m)).some((x) => repoKey(x) === repoKey(r)))
        await mergeInto(c, m, project, at);
    await gatherRepoWork(c.env.DB, { ...project, repo: r }, { by: c.get("account"), at });
  }
}
const colorOf = (value: unknown) => (typeof value === "string" && COLORS.has(value) ? value : null);
export const fileKey = (project: string, file: string) => `projects/${project}/${file}`;

export async function visible(c: { env: Env; get: (key: "account") => string }, projectId: string) {
  return findVisible(c.env.DB, c.get("account"), projectId);
}

async function documentIn(c: { env: Env }, project: string, document: string) {
  return c.env.DB.prepare("SELECT * FROM document WHERE project_id = ? AND id = ?")
    .bind(project, document)
    .first<Document>();
}

/**
 * One project into another in its space: its repos join the other's, and its work, documents and
 * files move there; then it is removed. For a project Passalong made for a repo, when the repo turns
 * out to be part of a product. Returns the repos it brought.
 */
async function mergeInto(
  c: { env: Env; get: (key: "account") => string },
  from: Project,
  into: Project,
  at: string,
): Promise<string[]> {
  const db = c.env.DB;
  const repos = await reposOf(db, from);
  const have = new Set((await reposOf(db, into)).map(repoKey));
  await db.batch([
    ...repos
      .filter((r) => !have.has(repoKey(r)))
      .map((r) =>
        db
          .prepare(
            "INSERT OR IGNORE INTO project_repo (project_id, repo, added_by, added) VALUES (?, ?, ?, ?)",
          )
          .bind(into.id, r, c.get("account"), at),
      ),
    db
      .prepare(
        `INSERT OR IGNORE INTO project_work (project_id, work_id, added_by, added)
         SELECT ?, work_id, added_by, added FROM project_work WHERE project_id = ?`,
      )
      .bind(into.id, from.id),
    db
      .prepare(
        "DELETE FROM chat_guide WHERE document_id IN (SELECT id FROM document WHERE project_id = ?)",
      )
      .bind(from.id),
    db.prepare("UPDATE document SET project_id = ? WHERE project_id = ?").bind(into.id, from.id),
    db
      .prepare("UPDATE project_file SET project_id = ? WHERE project_id = ?")
      .bind(into.id, from.id),
    // One app to a project: when both had one, the kept project's stays and the other goes with it.
    ...["product_key", "topic", "request", "product_app"].map((t) =>
      db
        .prepare(`UPDATE OR IGNORE ${t} SET project_id = ? WHERE project_id = ?`)
        .bind(into.id, from.id),
    ),
    db.prepare("DELETE FROM project WHERE id = ?").bind(from.id),
    db.prepare("UPDATE project SET updated = ? WHERE id = ?").bind(at, into.id),
  ]);
  return repos;
}

/** Whoever made it, or an owner of its team: who may change what it is. */
export async function manages(
  c: { env: Env; get: (key: "account") => string },
  project: Project,
): Promise<boolean> {
  if (project.created_by === c.get("account")) return true;
  if (!project.team_id) return false;
  const owner = await c.env.DB.prepare(
    "SELECT 1 FROM membership WHERE team_id = ? AND account_id = ? AND role = 'owner'",
  )
    .bind(project.team_id, c.get("account"))
    .first();
  return Boolean(owner);
}

export async function writable(c: { env: Env }, project: Project): Promise<boolean> {
  if (!project.team_id) return true;
  const team = await c.env.DB.prepare("SELECT plan, plan_until FROM team WHERE id = ?")
    .bind(project.team_id)
    .first<{ plan: string; plan_until: string }>();
  return Boolean(team && planNow(team.plan, team.plan_until, now()) !== "lapsed");
}

routes.get("/", async (c) => {
  const scope = c.req.query("scope") || "all";
  const me = c.get("account");
  let where =
    "(f.team_id = '' AND f.created_by = ?) OR EXISTS (SELECT 1 FROM membership m WHERE m.team_id = f.team_id AND m.account_id = ?)";
  let values: string[] = [me, me];
  if (scope === "mine") {
    where = "f.team_id = '' AND f.created_by = ?";
    values = [me];
  } else if (scope !== "all") {
    const team = await c.env.DB.prepare(
      "SELECT t.id FROM team t JOIN membership m ON m.team_id = t.id WHERE t.slug = ? AND m.account_id = ?",
    )
      .bind(scope, me)
      .first<{ id: string }>();
    if (!team) return message(c, 404, "That team isn't available to you.");
    where = "f.team_id = ?";
    values = [team.id];
  }
  // Archived projects are put away: out of every list unless asked for, `archived=1` adding them.
  if (c.req.query("archived") !== "1") where = `(${where}) AND f.archived = ''`;
  // General is not an app, so no list of apps has it (docs/APPS.md).
  where = `(${where}) AND ${NOT_GENERAL("f")}`;
  // Two filters an agent needs to find its way back: the projects a piece of work sits in, and the
  // projects whose name or description, or any document's name or text, mention some words.
  const work = c.req.query("work") || "";
  if (work) {
    where = `(${where}) AND EXISTS (SELECT 1 FROM project_work fg WHERE fg.project_id = f.id AND fg.work_id = ?)`;
    values.push(work);
  }
  const words = (c.req.query("q") || "").trim().slice(0, 100);
  const like = `%${words.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
  if (words) {
    where = `(${where}) AND (f.title LIKE ? ESCAPE '\\' OR f.description LIKE ? ESCAPE '\\' OR EXISTS (
      SELECT 1 FROM document d WHERE d.project_id = f.id AND (d.name LIKE ? ESCAPE '\\' OR d.body LIKE ? ESCAPE '\\')))`;
    values.push(like, like, like, like);
  }
  const { results } = await c.env.DB.prepare(
    `SELECT f.id, f.title, f.description, f.parent_id, f.color, f.repo, f.team_id, f.created_by, f.created, f.updated, f.archived,
            COALESCE(t.name, '') AS team_name, COALESCE(t.slug, '') AS team_slug,
            CASE WHEN f.created_by = ? OR EXISTS (
              SELECT 1 FROM membership owner WHERE owner.team_id = f.team_id AND owner.account_id = ? AND owner.role = 'owner'
            ) THEN 1 ELSE 0 END AS manage,
            (SELECT COUNT(*) FROM document d WHERE d.project_id = f.id) AS documents,
            (SELECT COUNT(*) FROM project_file a WHERE a.project_id = f.id) AS files,
            (SELECT COUNT(*) FROM project_work g WHERE g.project_id = f.id) AS work,
            (SELECT COUNT(*) FROM project_work l JOIN work w ON w.id = l.work_id
              WHERE l.project_id = f.id AND w.status <> 'done') AS open,
            (SELECT json_group_array(r.repo) FROM project_repo r WHERE r.project_id = f.id) AS more_repos,
            -- Changed since you last looked: unread news on its work, or a document someone else
            -- saved after you last opened it (project.ts, docChange). What changed is named.
            (EXISTS (SELECT 1 FROM project_work l JOIN notification n ON n.work_id = l.work_id
              WHERE l.project_id = f.id AND n.account_id = ? AND n.read_at = '')
             OR EXISTS (SELECT 1 FROM document d WHERE d.project_id = f.id AND ${docChange("?")} <> '')) AS changed,
            COALESCE((SELECT d.name FROM document d WHERE d.project_id = f.id AND ${docChange("?")} <> ''
                       ORDER BY d.updated DESC LIMIT 1),
                     (SELECT w.title FROM project_work l JOIN work w ON w.id = l.work_id
                        JOIN notification n ON n.work_id = w.id
                       WHERE l.project_id = f.id AND n.account_id = ? AND n.read_at = ''
                       ORDER BY n.at DESC LIMIT 1), '') AS changed_what,
            -- The last document version saved in it, by whom: the list's "Last change".
            COALESCE((SELECT json_object('name', d.name, 'by', ${SAVER}, 'at', r.saved_at)
                FROM document_revision r JOIN document d ON d.id = r.document_id
                LEFT JOIN account a ON a.id = r.saved_by
               WHERE d.project_id = f.id ORDER BY r.saved_at DESC LIMIT 1), '') AS last_change${
                 words
                   ? `,
            (SELECT json_group_array(json_object('id', d.id, 'name', d.name)) FROM document d
              WHERE d.project_id = f.id AND (d.name LIKE ? ESCAPE '\\' OR d.body LIKE ? ESCAPE '\\')) AS matches`
                   : ""
}
       FROM project f LEFT JOIN team t ON t.id = f.team_id
      WHERE ${where}
      ORDER BY f.updated DESC`,
  )
    .bind(...Array(8).fill(me), ...(words ? [like, like] : []), ...values)
    .all<
      Project & {
        team_name: string;
        team_slug: string;
        documents: number;
        files: number;
        work: number;
        open: number;
        changed: number;
        changed_what: string;
        last_change: string;
        matches?: string;
        more_repos: string;
      }
    >();
  // With words, each project also names the documents that matched, so the next call can open one.
  const full = results.map(({ more_repos, ...f }) => ({
    ...f,
    // Its repos, the main one first (migration 0081). `repo` stays the main one.
    repos: [f.repo, ...(JSON.parse(more_repos || "[]") as string[])].filter(Boolean),
    last_change: f.last_change ? JSON.parse(f.last_change) : null,
    ...(words ? { matches: JSON.parse(f.matches || "[]") } : {}),
  }));
  // `brief=1`: what an agent listing every project needs to pick one (2026-11-07). The full rows
  // for sixty projects were most of a context window; the rest is one find_projects id away.
  if (c.req.query("brief") === "1")
    return c.json({
      projects: full.map((f) => ({
        id: f.id,
        title: f.title,
        description: f.description,
        parent_id: f.parent_id,
        space: f.team_name ? `team ${f.team_name} (${f.team_slug})` : "private",
        repos: f.repos,
        documents: f.documents,
        open: f.open,
      })),
    });
  return c.json({ projects: full });
});

/**
 * Projects Passalong made for a new repo whose question is still open: "is this repo part of an
 * existing product?" (claims.fileWork). Asked of whoever may change the project, and only while its
 * space has another project with a repo to join it to. Each names those projects.
 */
routes.get("/questions", async (c) => {
  const me = c.get("account");
  const { results } = await c.env.DB.prepare(
    `SELECT f.id, f.title, f.repo, f.team_id, COALESCE(t.name, '') AS team_name FROM project f
       LEFT JOIN team t ON t.id = f.team_id
      WHERE f.auto = 'repo' AND f.join_answered = '' AND f.archived = ''
        AND (f.created_by = ?1 OR EXISTS (SELECT 1 FROM membership m WHERE m.team_id = f.team_id
              AND m.account_id = ?1 AND m.role = 'owner'))
        AND (f.team_id = '' AND f.created_by = ?1 OR EXISTS (SELECT 1 FROM membership m2
              WHERE m2.team_id = f.team_id AND m2.account_id = ?1))
      ORDER BY f.created DESC LIMIT 10`,
  )
    .bind(me)
    .all<{ id: string; title: string; repo: string; team_id: string; team_name: string }>();
  const questions = [];
  for (const q of results) {
    const { results: into } = await c.env.DB.prepare(
      `SELECT p.id, p.title FROM project p
        WHERE p.id <> ?1 AND p.archived = '' AND p.auto <> 'default' AND p.parent_id = ''
          AND ${q.team_id ? "p.team_id = ?2" : "p.team_id = '' AND p.created_by = ?2"}
          AND (p.repo <> '' OR EXISTS (SELECT 1 FROM project_repo r WHERE r.project_id = p.id))
        ORDER BY p.updated DESC LIMIT 8`,
    )
      .bind(q.id, q.team_id || me)
      .all<{ id: string; title: string }>();
    if (into.length) questions.push({ ...q, into });
  }
  return c.json({ questions });
});

routes.post("/", async (c) => {
  const input = await c.req
    .json<{
      title?: unknown;
      description?: unknown;
      team?: unknown;
      parent?: unknown;
      color?: unknown;
      repo?: unknown;
      repos?: unknown;
    }>()
    .catch(() => null);
  const title = titleOf(input?.title);
  if (!title) return message(c, 400, "Give the app a name.");
  if (input && Object.hasOwn(input, "parent") && typeof input.parent !== "string")
    return message(c, 400, "Choose the app it goes inside by id.");
  const description = titleOf(input?.description, 400);
  const count = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM project WHERE created_by = ?")
    .bind(c.get("account"))
    .first<{ n: number }>();
  if ((count?.n || 0) >= 100)
    return message(c, 409, "You have 100 apps already. Use one of those for this.");
  const parentId = titleOf(input?.parent, 32);
  const teamSlug = titleOf(input?.team, 40);
  let teamId = "";
  let parent: Project | null = null;
  if (parentId) {
    parent = await visible(c, parentId);
    if (!parent) return message(c, 404, "The app it goes inside isn't available to you.");
    if (!(await writable(c, parent)))
      return message(c, 402, "This app can't be changed right now.");
    teamId = parent.team_id;
  }
  if (teamSlug) {
    const team = await c.env.DB.prepare(
      "SELECT t.id, t.plan, t.plan_until FROM team t JOIN membership m ON m.team_id = t.id WHERE t.slug = ? AND m.account_id = ?",
    )
      .bind(teamSlug, c.get("account"))
      .first<{ id: string; plan: string; plan_until: string }>();
    if (!team) return message(c, 404, "That team isn't available to you.");
    if (planNow(team.plan, team.plan_until, now()) === "lapsed")
      return message(
        c,
        402,
        "This team's plan has lapsed. Its apps can still be read, but not changed.",
      );
    if (parent && team.id !== parent.team_id)
      return message(c, 409, "An app inside another must stay in its team.");
    teamId = team.id;
  }
  const color = input && Object.hasOwn(input, "color") ? colorOf(input.color) : "";
  if (color === null) return message(c, 400, "Choose a supported app colour.");
  // `repos`, the main one first, or the one `repo`.
  const repos =
    input && Object.hasOwn(input, "repos") ? reposList(input.repos) : [repoOf(input?.repo)];
  if (repos === null || repos.includes(null as never)) return message(c, 400, REPOS_PROBLEM);
  const repo = (repos as string[])[0] ?? "";
  const project: Project = {
    id: id(),
    created_by: c.get("account"),
    team_id: teamId,
    title,
    description,
    parent_id: parentId,
    color,
    repo,
    share_key: "",
    archived: "",
    created: now(),
    updated: now(),
  };
  await c.env.DB.prepare(
    "INSERT INTO project (id, created_by, team_id, title, description, parent_id, color, repo, created, updated, kind_answered) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(
      project.id,
      project.created_by,
      project.team_id,
      title,
      description,
      parentId,
      color,
      repo,
      project.created,
      project.updated,
      // Added as an app, so nobody is asked whether it is one (jobs.ts).
      project.created,
    )
    .run();
  // Its other repos, then the open work already written in any of them (claims.gatherRepoWork).
  const all = (repos as string[]).filter(Boolean);
  if (all.length > 1) await setRepos(c, project, all, project.updated);
  else if (repo)
    await gatherRepoWork(c.env.DB, project, { by: c.get("account"), at: project.updated });
  reportStep(c, "app_added", c.get("account"), {
    by: c.get("client") === "hub" ? "person" : "agent",
  });
  return c.json(
    { project: { ...project, repos: all, space: await spaceOf(c, project.team_id) } },
    201,
  );
});

routes.patch("/:project", async (c) => {
  const project = await visible(c, c.req.param("project"));
  if (!project) return message(c, 404, "That app isn't available to you.");
  if (!(await writable(c, project))) return message(c, 402, "This app can't be changed right now.");
  const input = await c.req.json<Record<string, unknown>>().catch(() => null);
  if (
    !input ||
    !Object.keys(input).some((key) =>
      ["title", "description", "parent", "color", "repo", "repos"].includes(key),
    )
  )
    return message(c, 400, "Choose an app change.");
  if (Object.hasOwn(input, "parent") && typeof input.parent !== "string")
    return message(c, 400, "Choose the app it goes inside by id.");
  const title = Object.hasOwn(input, "title") ? titleOf(input.title) : project.title;
  if (!title) return message(c, 400, "Give the app a name.");
  const description = Object.hasOwn(input, "description")
    ? titleOf(input.description, 400)
    : project.description;
  const color = Object.hasOwn(input, "color") ? colorOf(input.color) : project.color;
  if (color === null) return message(c, 400, "Choose a supported app colour.");
  // `repos` replaces them all, the main one first; `repo` alone changes only the main one.
  const repos = Object.hasOwn(input, "repos") ? reposList(input.repos) : undefined;
  if (repos === null) return message(c, 400, REPOS_PROBLEM);
  const repo = repos
    ? (repos[0] ?? "")
    : Object.hasOwn(input, "repo")
      ? repoOf(input.repo)
      : project.repo;
  if (repo === null) return message(c, 400, REPO_PROBLEM);
  const parentId = Object.hasOwn(input, "parent") ? titleOf(input.parent, 32) : project.parent_id;
  const problem = await moveProblem(c.env.DB, c.get("account"), project, parentId);
  if (problem) return message(c, problem.status, problem.message);
  const updated = now();
  await c.env.DB.prepare(
    "UPDATE project SET title = ?, description = ?, parent_id = ?, color = ?, repo = ?, updated = ? WHERE id = ?",
  )
    .bind(title, description, parentId, color, repo, updated, project.id)
    .run();
  if (repos) await setRepos(c, { ...project, repo: project.repo }, repos, updated);
  else if (repo && repo !== project.repo)
    await gatherRepoWork(c.env.DB, { ...project, repo }, { by: c.get("account"), at: updated });
  return c.json({
    project: {
      ...project,
      title,
      description,
      parent_id: parentId,
      color,
      repo,
      repos: await reposOf(c.env.DB, { id: project.id, repo }),
      updated,
    },
  });
});

/**
 * Archive a project, or bring it back. Archiving puts it away without deleting anything: it leaves
 * the lists people and agents see, and everything in it stays. It is for whoever may delete it,
 * the person who made it or a team owner, and it takes the projects inside it along, as deleting
 * does; bringing it back brings them back.
 */
async function setArchived(c: HonoContext<Context>, on: boolean) {
  const project = await visible(c, c.req.param("project") ?? "");
  if (!project) return message(c, 404, "That app isn't available to you.");
  if (project.created_by !== c.get("account")) {
    const owner = await c.env.DB.prepare(
      "SELECT 1 FROM membership WHERE team_id = ? AND account_id = ? AND role = 'owner'",
    )
      .bind(project.team_id, c.get("account"))
      .first();
    if (!owner)
      return message(
        c,
        403,
        `Only the person who made this app or a team owner can ${on ? "archive" : "unarchive"} it.`,
      );
  }
  const at = on ? now() : "";
  await c.env.DB.prepare(
    `WITH RECURSIVE subtree(id) AS (
       SELECT id FROM project WHERE id = ?
       UNION ALL SELECT f.id FROM project f JOIN subtree p ON f.parent_id = p.id
     ) UPDATE project SET archived = ? WHERE id IN (SELECT id FROM subtree)`,
  )
    .bind(project.id, at)
    .run();
  return c.json({ project: { ...project, archived: at } });
}

routes.post("/:project/archive", (c) => setArchived(c, true));
routes.delete("/:project/archive", (c) => setArchived(c, false));

/**
 * Where a project lives, in words an agent can repeat to a person: "private", or the team's name and
 * slug. It is on every answer that makes or reads one project, because an agent that is not told
 * reports what it assumed — one said "in the team space" about a project it had made private.
 */
async function spaceOf(c: { env: Env }, teamId: string) {
  if (!teamId) return "private (only you can see it)";
  const team = await c.env.DB.prepare("SELECT name, slug FROM team WHERE id = ?")
    .bind(teamId)
    .first<{ name: string; slug: string }>();
  return team ? `team ${team.name || team.slug} (${team.slug}), every member can see it` : "team";
}

// A project's share link, the way work.s does: /p/:id/:key, readable by whoever holds it with no
// account. Anyone who may change the project may share it or stop sharing it — the same people who
// could copy its files out anyway. Stopping clears the key, so every copy of the old link dies; a
// later share mints a new one rather than bringing the old one back.
const shareUrl = (
  c: { env: Env; req: { url: string } },
  project: { id: string; share_key: string },
) =>
  project.share_key
    ? `${mintOrigin(c.env.PUBLIC_ORIGIN, c.req.url)}/p/${project.id}/${project.share_key}`
    : "";

routes.post("/:project/share", async (c) => {
  const project = await visible(c, c.req.param("project"));
  if (!project) return message(c, 404, "That app isn't available to you.");
  if (!(await writable(c, project)))
    return message(
      c,
      402,
      "This team's plan has lapsed. Its apps can still be read, but not changed.",
    );
  const share_key = project.share_key || `${id()}${id()}`.slice(0, 22);
  if (!project.share_key)
    await c.env.DB.prepare("UPDATE project SET share_key = ? WHERE id = ?")
      .bind(share_key, project.id)
      .run();
  return c.json({ url: shareUrl(c, { id: project.id, share_key }) });
});

routes.delete("/:project/share", async (c) => {
  const project = await visible(c, c.req.param("project"));
  if (!project) return message(c, 404, "That app isn't available to you.");
  if (!(await writable(c, project)))
    return message(
      c,
      402,
      "This team's plan has lapsed. Its apps can still be read, but not changed.",
    );
  await c.env.DB.prepare("UPDATE project SET share_key = '' WHERE id = ?").bind(project.id).run();
  return c.json({ url: "" });
});

routes.get("/:project", async (c) => {
  const project = await visible(c, c.req.param("project"));
  if (!project) return message(c, 404, "That app isn't available to you.");
  // Asked at once: one after another they were a dozen round trips before the page could draw.
  const [ownership, team, repos, space, readme, documents, files, work, children, ancestors, job] =
    await Promise.all([
      project.team_id
        ? c.env.DB.prepare("SELECT role FROM membership WHERE team_id = ? AND account_id = ?")
            .bind(project.team_id, c.get("account"))
            .first<{ role: string }>()
        : null,
      project.team_id
        ? c.env.DB.prepare("SELECT slug FROM team WHERE id = ?")
            .bind(project.team_id)
            .first<{ slug: string }>()
        : null,
      reposOf(c.env.DB, project),
      spaceOf(c, project.team_id),
      // The README with its body, so the page draws it with the project rather than asking again.
      // Named as the hub and the agent's take name it (project-tree.ts contextFor).
      c.env.DB.prepare(
        `SELECT * FROM document WHERE project_id = ? AND lower(trim(name)) IN ('readme', 'readme.md')
        ORDER BY updated DESC LIMIT 1`,
      )
        .bind(project.id)
        .first<Document>(),
      c.env.DB.prepare(
        // With who last saved each and whether that was a person in the hub or an agent.
        `SELECT d.id, d.name, d.version, d.updated_by, d.created, d.updated,
              COALESCE(NULLIF(a.name, ''), CASE WHEN a.handle <> '' THEN '@' || a.handle END, '') AS editor,
              COALESCE((SELECT r.client FROM document_revision r WHERE r.document_id = d.id
                         ORDER BY r.version DESC LIMIT 1), '') AS client,
              ${docChange("?2")} AS changed,
              COALESCE(g.version, 0) AS shown, COALESCE(g.title, '') AS shown_as
         FROM document d LEFT JOIN account a ON a.id = d.updated_by
              LEFT JOIN chat_guide g ON g.document_id = d.id
        WHERE d.project_id = ?1 ORDER BY d.updated DESC`,
      )
        .bind(project.id, c.get("account"))
        .all(),
      c.env.DB.prepare("SELECT * FROM project_file WHERE project_id = ? ORDER BY created DESC")
        .bind(project.id)
        .all<StoredFile>(),
      c.env.DB.prepare(
        "SELECT g.id, g.title, g.summary, g.status, g.tags FROM project_work fg JOIN work g ON g.id = fg.work_id WHERE fg.project_id = ? ORDER BY fg.added DESC",
      )
        .bind(project.id)
        .all<{ id: string; title: string; summary: string; status: string; tags: string }>(),
      c.env.DB.prepare(
        // With what each holds, so a project that only groups others can show what is in them.
        `SELECT f.id, f.title, f.description, f.parent_id, f.color,
              (SELECT COUNT(*) FROM document d WHERE d.project_id = f.id) AS documents,
              (SELECT COUNT(*) FROM project_file a WHERE a.project_id = f.id) AS files,
              (SELECT COUNT(*) FROM project_work g WHERE g.project_id = f.id) AS work,
              (SELECT COUNT(*) FROM project s WHERE s.parent_id = f.id) AS subprojects
         FROM project f WHERE f.parent_id = ? ORDER BY f.title COLLATE NOCASE`,
      )
        .bind(project.id)
        .all(),
      c.env.DB.prepare(
        `WITH RECURSIVE chain(id, title, parent_id, color, depth) AS (
         SELECT id, title, parent_id, color, 0 FROM project WHERE id = ?
         UNION ALL SELECT f.id, f.title, f.parent_id, f.color, chain.depth + 1
         FROM project f JOIN chain ON f.id = chain.parent_id
       ) SELECT id, title, color FROM chain ORDER BY depth DESC`,
      )
        .bind(project.id)
        .all(),
      // The project it turned out to be, whose documents these are (jobs.ts).
      project.archived
        ? c.env.DB.prepare(
            "SELECT id, title FROM job WHERE app_id = ? AND team_id = ? ORDER BY created DESC LIMIT 1",
          )
            .bind(project.id, project.team_id)
            .first<{ id: string; title: string }>()
        : null,
    ]);
  return c.json({
    project: {
      ...project,
      job,
      repos,
      team_slug: team?.slug || "",
      manage: project.created_by === c.get("account") || ownership?.role === "owner",
      share_url: shareUrl(c, project),
      space,
    },
    readme,
    documents: documents.results,
    files: files.results,
    // The label its agent gave each piece of work, normalised as summaries() does.
    work: work.results.map((g) => ({ ...g, tags: tagList(JSON.parse(g.tags || "[]")) })),
    children: children.results,
    breadcrumbs: ancestors.results,
  });
});

// A project's work as register rows and its history, in one read (project.ts).
routes.get("/:project/project", async (c) => {
  const project = await visible(c, c.req.param("project"));
  if (!project) return message(c, 404, "That app isn't available to you.");
  const view = await projectView(c.env.DB, c.get("account"), project.id, now());
  const words = <T extends { changed: string }>(r: T) => ({
    ...r,
    changed: changeWords(r.changed),
  });
  return c.json({
    open: view.open.map(words),
    done: view.done.map(words),
    // A document's change is already in words; finished work's is a notification kind.
    history: view.history.map((h) => (h.kind === "finished" ? words(h) : h)),
    takeable: view.takeable,
    shipped: view.shipped,
  });
});

routes.post("/:project/documents", async (c) => {
  const project = await visible(c, c.req.param("project"));
  if (!project) return message(c, 404, "That app isn't available to you.");
  if (!(await writable(c, project)))
    return message(
      c,
      402,
      "This team's plan has lapsed. Its apps can still be read, but not changed.",
    );
  const input = await c.req.json<{ name?: unknown; body?: unknown }>().catch(() => null);
  const name = titleOf(input?.name, 120);
  if (!name || name.includes("/") || name.includes("\\"))
    return message(c, 400, "Give the document a name without a path.");
  const body = typeof input?.body === "string" ? input.body : "";
  if (body.length > 256 * 1024) return message(c, 413, "That document is too large for an app.");
  const count = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM document WHERE project_id = ?")
    .bind(project.id)
    .first<{ n: number }>();
  if ((count?.n || 0) >= 100) return message(c, 409, "This app has 100 documents already.");
  const doc: Document = {
    id: id(),
    project_id: project.id,
    name,
    body,
    version: 1,
    updated_by: c.get("account"),
    created: now(),
    updated: now(),
  };
  try {
    await c.env.DB.batch([
      c.env.DB.prepare(
        "INSERT INTO document (id, project_id, name, body, version, updated_by, created, updated) VALUES (?, ?, ?, ?, 1, ?, ?, ?)",
      ).bind(doc.id, project.id, name, body, doc.updated_by, doc.created, doc.updated),
      c.env.DB.prepare(
        "INSERT INTO document_revision (document_id, version, body, saved_by, saved_at, client) VALUES (?, 1, ?, ?, ?, ?)",
      ).bind(doc.id, body, doc.updated_by, doc.updated, c.get("client") || ""),
      c.env.DB.prepare("UPDATE project SET updated = ? WHERE id = ?").bind(doc.updated, project.id),
    ]);
  } catch {
    return message(c, 409, "A document with that name is already in this app.");
  }
  return c.json({ document: doc }, 201);
});

routes.get("/:project/documents/:document", async (c) => {
  const project = await visible(c, c.req.param("project"));
  if (!project) return message(c, 404, "That app isn't available to you.");
  const document = await documentIn(c, project.id, c.req.param("document"));
  return document ? c.json({ document }) : message(c, 404, "That document isn't in this app.");
});

// The hub opening a document: its change mark clears for this account. A route of its own rather
// than a side effect of reading, because an agent reading the page is not the person looking at it.
routes.put("/:project/documents/:document/seen", async (c) => {
  const project = await visible(c, c.req.param("project"));
  if (!project) return message(c, 404, "That app isn't available to you.");
  const document = await documentIn(c, project.id, c.req.param("document"));
  if (!document) return message(c, 404, "That document isn't in this app.");
  await seeDocument(c.env.DB, c.get("account"), document.id, now());
  return c.json({ seen: true });
});

routes.put("/:project/documents/:document", async (c) => {
  const project = await visible(c, c.req.param("project"));
  if (!project) return message(c, 404, "That app isn't available to you.");
  if (!(await writable(c, project)))
    return message(
      c,
      402,
      "This team's plan has lapsed. Its apps can still be read, but not changed.",
    );
  const input = await c.req.json<{ body?: unknown; version?: unknown }>().catch(() => null);
  if (
    typeof input?.body !== "string" ||
    !Number.isInteger(input.version) ||
    Number(input.version) < 1
  )
    return message(c, 400, "Send the document text and the version you opened.");
  if (input.body.length > 256 * 1024)
    return message(c, 413, "That document is too large for an app.");
  const at = now();
  const documentId = c.req.param("document");
  // Both statements share one D1 transaction: a saved version never exists without its revision.
  const [updated] = await c.env.DB.batch([
    c.env.DB.prepare(
      "UPDATE document SET body = ?, version = version + 1, updated_by = ?, updated = ? WHERE id = ? AND project_id = ? AND version = ?",
    ).bind(input.body, c.get("account"), at, documentId, project.id, input.version),
    c.env.DB.prepare(
      "INSERT OR IGNORE INTO document_revision (document_id, version, body, saved_by, saved_at, client) SELECT id, version, body, updated_by, updated, ? FROM document WHERE id = ? AND project_id = ? AND version = ?",
    ).bind(c.get("client") || "", documentId, project.id, Number(input.version) + 1),
  ]);
  if (!updated?.meta.changes) {
    const exists = await documentIn(c, project.id, c.req.param("document"));
    return message(
      c,
      exists ? 409 : 404,
      exists
        ? "Someone saved a newer version. Reopen the document before saving."
        : "That document isn't in this app.",
    );
  }
  const result = await documentIn(c, project.id, documentId);
  await c.env.DB.prepare("UPDATE project SET updated = ? WHERE id = ?").bind(at, project.id).run();
  // Whoever saved it has seen it: the version they just wrote is not news to them.
  await seeDocument(c.env.DB, c.get("account"), documentId, at);
  return c.json({ document: result });
});

// Renaming and moving are not edits: neither takes a version, because neither can overwrite
// anybody's text, and both keep the document's id — so its history, keyed by that id, goes with it.
// A move stays within one space, as a project's does: putting a private document into a team project
// would share it, and that is a decision for a person, not a side effect of tidying.
routes.patch("/:project/documents/:document", async (c) => {
  const project = await visible(c, c.req.param("project"));
  if (!project) return message(c, 404, "That app isn't available to you.");
  if (!(await writable(c, project)))
    return message(
      c,
      402,
      "This team's plan has lapsed. Its apps can still be read, but not changed.",
    );
  const input = await c.req.json<{ name?: unknown; project?: unknown }>().catch(() => null);
  const document = await documentIn(c, project.id, c.req.param("document"));
  if (!document) return message(c, 404, "That document isn't in this app.");
  if (!input || (input.name === undefined && input.project === undefined))
    return message(c, 400, "Send a new name, an app to move it to, or both.");
  const name = input.name === undefined ? document.name : titleOf(input.name, 120);
  if (!name || name.includes("/") || name.includes("\\"))
    return message(c, 400, "Give the document a name without a path.");
  let target = project;
  if (input.project !== undefined) {
    if (typeof input.project !== "string" || !input.project)
      return message(c, 400, "Choose the app to move it to by id.");
    const found = await visible(c, input.project);
    if (!found || found.team_id !== project.team_id)
      return message(c, 404, "That app isn't available in this space.");
    if (!(await writable(c, found)))
      return message(
        c,
        402,
        "This team's plan has lapsed. Its apps can still be read, but not changed.",
      );
    target = found;
  }
  if (target.id !== project.id) {
    const count = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM document WHERE project_id = ?")
      .bind(target.id)
      .first<{ n: number }>();
    if ((count?.n || 0) >= 100) return message(c, 409, "That app has 100 documents already.");
  }
  const at = now();
  try {
    await c.env.DB.batch([
      c.env.DB.prepare(
        "UPDATE document SET name = ?, project_id = ?, updated = ? WHERE id = ? AND project_id = ?",
      ).bind(name, target.id, at, document.id, project.id),
      c.env.DB.prepare("UPDATE project SET updated = ? WHERE id IN (?, ?)").bind(
        at,
        project.id,
        target.id,
      ),
      // Another project's customers were never meant to read it.
      ...(target.id === project.id
        ? []
        : [c.env.DB.prepare("DELETE FROM chat_guide WHERE document_id = ?").bind(document.id)]),
    ]);
  } catch {
    return message(
      c,
      409,
      target.id === project.id
        ? "A document with that name is already in this app."
        : "A document with that name is already in the app you are moving it to.",
    );
  }
  return c.json({ document: await documentIn(c, target.id, document.id), project: target.id });
});

routes.get("/:project/documents/:document/revisions", async (c) => {
  const project = await visible(c, c.req.param("project"));
  if (!project) return message(c, 404, "That app isn't available to you.");
  const document = await documentIn(c, project.id, c.req.param("document"));
  if (!document) return message(c, 404, "That document isn't in this app.");
  const { results } = await c.env.DB.prepare(
    "SELECT version, saved_by, saved_at FROM document_revision WHERE document_id = ? ORDER BY version DESC LIMIT 50",
  )
    .bind(document.id)
    .all();
  return c.json({ revisions: results });
});

routes.get("/:project/documents/:document/revisions/:version", async (c) => {
  const project = await visible(c, c.req.param("project"));
  if (!project) return message(c, 404, "That app isn't available to you.");
  const document = await documentIn(c, project.id, c.req.param("document"));
  if (!document) return message(c, 404, "That document isn't in this app.");
  const revision = await c.env.DB.prepare(
    "SELECT version, body, saved_by, saved_at FROM document_revision WHERE document_id = ? AND version = ?",
  )
    .bind(document.id, c.req.param("version"))
    .first();
  return revision ? c.json({ revision }) : message(c, 404, "That version isn't available.");
});

routes.delete("/:project/documents/:document", async (c) => {
  const project = await visible(c, c.req.param("project"));
  if (!project) return message(c, 404, "That app isn't available to you.");
  if (!(await writable(c, project)))
    return message(
      c,
      402,
      "This team's plan has lapsed. Its apps can still be read, but not changed.",
    );
  const result = await c.env.DB.prepare("DELETE FROM document WHERE project_id = ? AND id = ?")
    .bind(project.id, c.req.param("document"))
    .run();
  if (!result.meta.changes) return message(c, 404, "That document isn't in this app.");
  await c.env.DB.prepare("UPDATE project SET updated = ? WHERE id = ?")
    .bind(now(), project.id)
    .run();
  return c.json({ removed: true });
});

/** Images are checked by their signatures, not the name or sender's Content-Type. */
function imageType(bytes: Uint8Array): string | null {
  const starts = (...signature: number[]) => signature.every((b, i) => bytes[i] === b);
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (starts(0x47, 0x49, 0x46, 0x38) && (bytes[4] === 0x37 || bytes[4] === 0x39))
    return "image/gif";
  if (starts(0x52, 0x49, 0x46, 0x46) && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP")
    return "image/webp";
  return null;
}

export function projectFileType(bytes: Uint8Array, declared: string, name: string): string | null {
  return imageType(bytes) || sniffAttachment(bytes, declared, name);
}

/** Store validated bytes for a project, whether a signed-in client or a one-time link sent them. */
export async function storeProjectFile(
  env: Env,
  project: string,
  account: string,
  raw: ArrayBuffer,
  requested: string,
  type: string,
): Promise<{ file?: StoredFile; error?: string; status?: number }> {
  if (!env.SHOTS) return { error: "File storage isn't available right now.", status: 501 };
  const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM project_file WHERE project_id = ?")
    .bind(project)
    .first<{ n: number }>();
  if ((count?.n || 0) >= 100)
    return { error: "This app has 100 files already. Delete one to add another.", status: 409 };
  const file: StoredFile = {
    id: id(),
    project_id: project,
    name: safeName(requested, type),
    type,
    bytes: raw.byteLength,
    uploaded_by: account,
    created: now(),
  };
  await env.SHOTS.put(fileKey(project, file.id), raw, { httpMetadata: { contentType: type } });
  try {
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO project_file (id, project_id, name, type, bytes, uploaded_by, created) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).bind(file.id, project, file.name, type, file.bytes, account, file.created),
      env.DB.prepare("UPDATE project SET updated = ? WHERE id = ?").bind(file.created, project),
    ]);
  } catch (error) {
    await env.SHOTS.delete(fileKey(project, file.id));
    throw error;
  }
  return { file };
}

routes.post("/:project/files", async (c) => {
  const project = await visible(c, c.req.param("project"));
  if (!project) return message(c, 404, "That app isn't available to you.");
  if (!(await writable(c, project)))
    return message(
      c,
      402,
      "This team's plan has lapsed. Its apps can still be read, but not changed.",
    );
  const raw = await c.req.arrayBuffer();
  if (!raw.byteLength) return message(c, 400, "Choose a file that isn't empty.");
  if (raw.byteLength > ATTACH_MAX) return message(c, 413, "That file is over 10 MB.");
  const requested = c.req.header("x-file-name") || "";
  const type = projectFileType(new Uint8Array(raw), c.req.header("content-type") || "", requested);
  if (!type) return message(c, 415, "Use an image, PDF, ZIP or text file.");
  const stored = await storeProjectFile(c.env, project.id, c.get("account"), raw, requested, type);
  return stored.error
    ? message(c, stored.status || 500, stored.error)
    : c.json({ file: stored.file }, 201);
});

routes.get("/:project/files/:file", async (c) => {
  const project = await visible(c, c.req.param("project"));
  if (!project) return message(c, 404, "That app isn't available to you.");
  const file = await c.env.DB.prepare("SELECT * FROM project_file WHERE project_id = ? AND id = ?")
    .bind(project.id, c.req.param("file"))
    .first<StoredFile>();
  if (!file || !c.env.SHOTS) return message(c, 404, "That file isn't in this app.");
  const object = await c.env.SHOTS.get(fileKey(project.id, file.id));
  if (!object) return message(c, 404, "That file isn't available right now.");
  return new Response(object.body, {
    headers: {
      "content-type": file.type,
      "content-disposition": `attachment; filename="${safeName(file.name, file.type)}"`,
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox",
      "cache-control": "private, no-store",
    },
  });
});

/** A bounded representation an MCP tool can hand to an agent as an image or text block. */
routes.get("/:project/files/:file/agent", async (c) => {
  const project = await visible(c, c.req.param("project"));
  if (!project) return message(c, 404, "That app isn't available to you.");
  const file = await c.env.DB.prepare("SELECT * FROM project_file WHERE project_id = ? AND id = ?")
    .bind(project.id, c.req.param("file"))
    .first<StoredFile>();
  if (!file || !c.env.SHOTS) return message(c, 404, "That file isn't in this app.");
  const image = file.type.startsWith("image/");
  const readable = file.type.startsWith("text/") || file.type === "application/json";
  if (!image && !readable)
    return message(
      c,
      415,
      "This file can be downloaded with a Passalong token, but isn't an image or text an agent can read here.",
    );
  if (file.bytes > (image ? 5 * 1024 * 1024 : 256 * 1024))
    return message(
      c,
      413,
      "This file is too large to put in an agent's context. Download it instead.",
    );
  const object = await c.env.SHOTS.get(fileKey(project.id, file.id));
  if (!object) return message(c, 404, "That file isn't available right now.");
  if (!image)
    return c.json({ id: file.id, name: file.name, type: file.type, text: await object.text() });
  const bytes = new Uint8Array(await object.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return c.json({ id: file.id, name: file.name, type: file.type, data: btoa(binary) });
});

routes.delete("/:project/files/:file", async (c) => {
  const project = await visible(c, c.req.param("project"));
  if (!project) return message(c, 404, "That app isn't available to you.");
  if (!(await writable(c, project)))
    return message(
      c,
      402,
      "This team's plan has lapsed. Its apps can still be read, but not changed.",
    );
  const file = await c.env.DB.prepare("SELECT id FROM project_file WHERE project_id = ? AND id = ?")
    .bind(project.id, c.req.param("file"))
    .first<{ id: string }>();
  if (!file) return message(c, 404, "That file isn't in this app.");
  if (!c.env.SHOTS) return message(c, 501, "File storage isn't available right now.");
  await c.env.SHOTS.delete(fileKey(project.id, file.id));
  await c.env.DB.prepare("DELETE FROM project_file WHERE id = ?").bind(file.id).run();
  await c.env.DB.prepare("UPDATE project SET updated = ? WHERE id = ?")
    .bind(now(), project.id)
    .run();
  return c.json({ removed: true });
});

routes.post("/:project/work", async (c) => {
  const project = await visible(c, c.req.param("project"));
  if (!project) return message(c, 404, "That app isn't available to you.");
  if (!(await writable(c, project)))
    return message(
      c,
      402,
      "This team's plan has lapsed. Its apps can still be read, but not changed.",
    );
  const input = await c.req.json<{ work?: unknown; move?: unknown }>().catch(() => null);
  const workId = titleOf(input?.work, 16);
  const work = await c.env.DB.prepare("SELECT id, account_id, team_id FROM work WHERE id = ?")
    .bind(workId)
    .first<{ id: string; account_id: string; team_id: string }>();
  if (
    !work ||
    (project.team_id
      ? work.team_id !== project.team_id
      : work.account_id !== c.get("account") || Boolean(work.team_id))
  )
    return message(
      c,
      404,
      "That work can't be added to this app. Work goes only into an app in its own space: a team's work into that team's apps, your private work into your private ones.",
    );
  await c.env.DB.prepare(
    "INSERT OR IGNORE INTO project_work (project_id, work_id, added_by, added) VALUES (?, ?, ?, ?)",
  )
    .bind(project.id, workId, c.get("account"), now())
    .run();
  // Moved, not added: out of every other project it is in. The work's space is this project's (the
  // check above), so those are projects in the same space, which whoever may link here may change.
  if (input?.move === true)
    await c.env.DB.prepare("DELETE FROM project_work WHERE work_id = ? AND project_id <> ?")
      .bind(workId, project.id)
      .run();
  // General holds work until it belongs somewhere (claims.fileWork): here is somewhere.
  else if (project.auto !== "default")
    await c.env.DB.prepare(
      `DELETE FROM project_work WHERE work_id = ? AND project_id IN
         (SELECT id FROM project WHERE auto = 'default')`,
    )
      .bind(workId)
      .run();
  await c.env.DB.prepare("UPDATE project SET updated = ? WHERE id = ?")
    .bind(now(), project.id)
    .run();
  return c.json({ work: workId }, 201);
});

routes.delete("/:project/work/:work", async (c) => {
  const project = await visible(c, c.req.param("project"));
  if (!project) return message(c, 404, "That app isn't available to you.");
  if (!(await writable(c, project)))
    return message(
      c,
      402,
      "This team's plan has lapsed. Its apps can still be read, but not changed.",
    );
  await c.env.DB.prepare("DELETE FROM project_work WHERE project_id = ? AND work_id = ?")
    .bind(project.id, c.req.param("work"))
    .run();
  return c.json({ removed: true });
});

/**
 * Answer the question for a project Passalong made for a repo: `into` another project in its space
 * moves the repo, its work, documents and files there and removes this one; `into` "" keeps it as a
 * product of its own. Asked once: either way it is not asked again.
 */
routes.post("/:project/join", async (c) => {
  const project = await visible(c, c.req.param("project"));
  if (!project) return message(c, 404, "That app isn't available to you.");
  if (!(await manages(c, project)))
    return message(c, 403, "Only whoever made it, or the team's owner, can decide this.");
  const input = await c.req.json<{ into?: unknown }>().catch(() => null);
  const into = typeof input?.into === "string" ? input.into.trim() : "";
  const at = now();
  if (!into) {
    await c.env.DB.prepare("UPDATE project SET join_answered = ?, updated = ? WHERE id = ?")
      .bind(at, at, project.id)
      .run();
    return c.json({ project: { ...project, join_answered: at } });
  }
  const target = await visible(c, into);
  if (!target || target.id === project.id || target.team_id !== project.team_id || target.archived)
    return message(c, 404, "Choose an app in the same space to join it to.");
  if (!(await writable(c, target))) return message(c, 402, "This app can't be changed right now.");
  const repos = await mergeInto(c, project, target, at);
  return c.json({ joined: target.id, repos });
});

routes.delete("/:project", async (c) => {
  const project = await visible(c, c.req.param("project"));
  if (!project) return message(c, 404, "That app isn't available to you.");
  if (!(await writable(c, project)))
    return message(
      c,
      402,
      "This team's plan has lapsed. Its apps can still be read, but not changed.",
    );
  if (project.created_by !== c.get("account")) {
    const owner = await c.env.DB.prepare(
      "SELECT 1 FROM membership WHERE team_id = ? AND account_id = ? AND role = 'owner'",
    )
      .bind(project.team_id, c.get("account"))
      .first();
    if (!owner)
      return message(c, 403, "Only the person who made this app or a team owner can delete it.");
  }
  if (project.team_id) {
    const otherOwner = await c.env.DB.prepare(
      `WITH RECURSIVE subtree(id) AS (
         SELECT id FROM project WHERE id = ?
         UNION ALL SELECT f.id FROM project f JOIN subtree p ON f.parent_id = p.id
       ) SELECT 1 FROM project f JOIN subtree s ON f.id = s.id
       WHERE f.created_by <> ? LIMIT 1`,
    )
      .bind(project.id, c.get("account"))
      .first();
    if (otherOwner) {
      const owner = await c.env.DB.prepare(
        "SELECT 1 FROM membership WHERE team_id = ? AND account_id = ? AND role = 'owner'",
      )
        .bind(project.team_id, c.get("account"))
        .first();
      if (!owner)
        return message(c, 403, "Only a team owner can delete an app holding teammates' apps.");
    }
  }
  const { results } = await c.env.DB.prepare(
    `WITH RECURSIVE subtree(id) AS (
       SELECT id FROM project WHERE id = ?
       UNION ALL SELECT f.id FROM project f JOIN subtree p ON f.parent_id = p.id
     ) SELECT a.project_id, a.id FROM project_file a JOIN subtree s ON a.project_id = s.id`,
  )
    .bind(project.id)
    .all<{ project_id: string; id: string }>();
  if (results.length && !c.env.SHOTS)
    return message(c, 501, "File storage isn't available right now.");
  for (let start = 0; start < results.length; start += 500) {
    await c.env.SHOTS?.delete(
      results.slice(start, start + 500).map((a) => fileKey(a.project_id, a.id)),
    );
  }
  await c.env.DB.prepare(
    `WITH RECURSIVE subtree(id, depth) AS (
       SELECT id, 0 FROM project WHERE id = ?
       UNION ALL SELECT f.id, p.depth + 1 FROM project f JOIN subtree p ON f.parent_id = p.id
     ) DELETE FROM project WHERE id IN (SELECT id FROM subtree)`,
  )
    .bind(project.id)
    .run();
  return c.json({ removed: true });
});

export default routes;
