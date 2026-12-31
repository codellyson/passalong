/**
 * Projects, as people use the word: a job the team is doing, that somebody finishes (docs/APPS.md).
 * `job` here because `project` in this code is what people call an app.
 *
 * It holds work and what done means, and nothing else. Its progress, its people and its apps are read
 * from its work and never typed in. Imports no sibling, so test/jobs.test.mjs runs the real routes
 * against real SQLite.
 */
import { type Context, Hono } from "hono";

type Vars = { account: string; client?: string };
type E = { Bindings: { DB: D1Database }; Variables: Vars };
type C = Context<E>;
type Db = D1Database;

export type Job = {
  id: string;
  created_by: string;
  team_id: string;
  title: string;
  done_means: string;
  finished: string;
  finished_by: string;
  created: string;
  updated: string;
};
type App = { id: string; title: string; color: string };
export type Deps = {
  rand(n: number): string;
  /** The app each piece of work changes, by work id (needs.ts). */
  apps(c: C, work: string[]): Promise<Map<string, App>>;
  /** The board's cards for these pieces of work. */
  cards(c: C, work: string[]): Promise<unknown[]>;
  /** False once the team's plan has lapsed. */
  writable(c: C, job: { team_id: string }): Promise<boolean>;
  /** Whoever made it, or an owner of its team. */
  manages(c: C, job: Job): Promise<boolean>;
  /** An app this person can open, for an address from when apps were called projects. */
  isApp(c: C, id: string): Promise<boolean>;
};

const TITLE_MAX = 100;
const DONE_MAX = 4000;
/** Open and finished, for whoever made them. A list longer than this is no longer read. */
const JOBS_MAX = 100;
const GONE =
  "That project isn't available. It may have been deleted, or it belongs to another team.";
const LAPSED = "This team's plan has lapsed. Its projects can still be read, but not changed.";
const FINISHED = "This project is finished. Reopen it to add work.";

const now = () => new Date().toISOString();
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const say = (c: C, status: 400 | 402 | 403 | 404 | 409, message: string, more = {}) =>
  c.json({ message, ...more }, status);

/**
 * Work that counts as a project's: linked to it and still in its space. Work can be sent to another
 * team after it was added, and its title is then not this team's to read. Joins `job_work l`,
 * `work w` and `job j`.
 */
const IN_SPACE = `w.team_id = j.team_id AND (j.team_id <> '' OR w.account_id = j.created_by)`;

/** One person's own project is theirs alone; a team's is every current member's. */
export const findJob = (db: Db, account: string, id: string) =>
  db
    .prepare(
      `SELECT * FROM job WHERE id = ?1
          AND ((team_id = '' AND created_by = ?2)
            OR (team_id <> '' AND team_id IN (SELECT team_id FROM membership WHERE account_id = ?2)))`,
    )
    .bind(id, account)
    .first<Job>();

/** Put work in a project, out of any other. Whether it may go there is the caller's to check. */
export async function addToJob(db: Db, job: string, work: string, by: string, at: string) {
  await db
    .prepare(
      `INSERT INTO job_work (work_id, job_id, added_by, added) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT(work_id) DO UPDATE SET job_id = excluded.job_id, added_by = excluded.added_by,
         added = excluded.added`,
    )
    .bind(work, job, by, at)
    .run();
  await db.prepare("UPDATE job SET updated = ? WHERE id = ?").bind(at, job).run();
}

type Fact = {
  job_id: string;
  id: string;
  done: number;
  waiting: number;
  person: string;
  name: string;
};

export function jobRoutes(deps: Deps) {
  const routes = new Hono<E>();

  /** The projects as the hub shows them, with what their work says about each. */
  async function views(c: C, jobs: (Job & { team_name: string; team_slug: string })[]) {
    const me = c.get("account");
    // Every project this person can see, rather than one bound value for each: D1 refuses a hundred.
    const only = jobs.length === 1 ? "AND j.id = ?2" : "";
    const { results } = jobs.length
      ? await c.env.DB.prepare(
          `SELECT l.job_id, w.id, w.status = 'done' AS done,
                  w.status <> 'done' AND EXISTS (SELECT 1 FROM claim k WHERE k.work_id = w.id AND
                    (k.state = 'review' OR EXISTS (SELECT 1 FROM task_event e
                       WHERE e.work_id = k.work_id AND e.kind = 'asked' AND e.at >= k.claimed_at
                         AND NOT EXISTS (SELECT 1 FROM task_event r WHERE r.work_id = e.work_id
                                          AND r.kind = 'replied' AND r.id > e.id)))) AS waiting,
                  COALESCE(a.id, '') AS person,
                  COALESCE(NULLIF(a.name, ''), NULLIF('@' || a.handle, '@'), 'Someone') AS name
             FROM job_work l JOIN job j ON j.id = l.job_id JOIN work w ON w.id = l.work_id
             LEFT JOIN account a ON w.status <> 'done' AND (a.id = w.to_account_id
                OR a.id IN (SELECT k.account_id FROM claim k WHERE k.work_id = w.id))
            WHERE ((j.team_id = '' AND j.created_by = ?1) OR (j.team_id <> '' AND j.team_id IN
                    (SELECT team_id FROM membership WHERE account_id = ?1)))
              AND ${IN_SPACE} AND w.outcome <> 'archived' ${only}`,
        )
          .bind(...(only ? [me, jobs[0]!.id] : [me]))
          .all<Fact>()
      : { results: [] as Fact[] };
    const apps = await deps.apps(c, [...new Set(results.map((r) => r.id))]);
    // A team's General holds work that changes no app, so it is not one a project can touch.
    const { results: general } = await c.env.DB.prepare(
      "SELECT id FROM project WHERE auto = 'default' AND id IN (SELECT value FROM json_each(?))",
    )
      .bind(JSON.stringify([...new Set([...apps.values()].map((a) => a.id))]))
      .all<{ id: string }>();
    const none = new Set(general.map((g) => g.id));
    const manage = await Promise.all(jobs.map((j) => deps.manages(c, j)));
    return jobs.map((j, i) => {
      const mine = results.filter((r) => r.job_id === j.id);
      // A piece of work comes back once for each person on it.
      const work = [...new Map(mine.map((r) => [r.id, r])).values()];
      const touched = work
        .map((w) => apps.get(w.id))
        .filter((a): a is App => a !== undefined && !none.has(a.id));
      return {
        id: j.id,
        title: j.title,
        done_means: j.done_means,
        team: j.team_slug,
        team_name: j.team_name,
        finished: j.finished,
        created: j.created,
        updated: j.updated,
        manage: manage[i]!,
        work: work.length,
        done: work.filter((w) => w.done).length,
        /** Finished and to be looked at, or an agent's question: a person has to act. */
        waiting: work.filter((w) => w.waiting).length,
        people: [...new Map(mine.filter((r) => r.person).map((r) => [r.person, r.name]))].map(
          ([id, name]) => ({ id, name }),
        ),
        apps: [...new Map(touched.map((a) => [a.id, a])).values()],
      };
    });
  }

  const rows = (c: C, where: string, ...binds: unknown[]) =>
    c.env.DB.prepare(
      `SELECT j.*, COALESCE(t.name, '') AS team_name, COALESCE(t.slug, '') AS team_slug
         FROM job j LEFT JOIN team t ON t.id = j.team_id WHERE ${where}
        ORDER BY j.finished <> '', CASE WHEN j.finished = '' THEN j.title END COLLATE NOCASE,
                 j.finished DESC`,
    )
      .bind(...binds)
      .all<Job & { team_name: string; team_slug: string }>()
      .then((r) => r.results);

  async function whole(c: C, id: string) {
    const [job] = await views(c, await rows(c, "j.id = ?", id));
    const { results } = await c.env.DB.prepare(
      `SELECT w.id FROM job_work l JOIN job j ON j.id = l.job_id JOIN work w ON w.id = l.work_id
        WHERE l.job_id = ? AND ${IN_SPACE} ORDER BY w.status = 'done', w.created DESC LIMIT 500`,
    )
      .bind(id)
      .all<{ id: string }>();
    return {
      project: job,
      cards: await deps.cards(
        c,
        results.map((r) => r.id),
      ),
    };
  }

  /** The project a change is for, or why it can't be made. */
  async function changing(c: C): Promise<Job | Response> {
    const job = await findJob(c.env.DB, c.get("account"), c.req.param("job") || "");
    if (!job) return say(c, 404, GONE);
    if (!(await deps.writable(c, job))) return say(c, 402, LAPSED);
    return job;
  }

  routes.get("/", async (c) => {
    const me = c.get("account");
    const all = await rows(
      c,
      `(j.team_id = '' AND j.created_by = ?1) OR (j.team_id <> '' AND j.team_id IN
         (SELECT team_id FROM membership WHERE account_id = ?1))`,
      me,
    );
    return c.json({ projects: await views(c, all) });
  });

  routes.post("/", async (c) => {
    const input = await c.req.json<Record<string, unknown>>().catch(() => null);
    const title = text(input?.title, TITLE_MAX);
    if (!title) return say(c, 400, "Give the project a name.");
    const me = c.get("account");
    const slug = text(input?.team, 40);
    let team = "";
    if (slug) {
      const row = await c.env.DB.prepare(
        "SELECT t.id FROM team t JOIN membership m ON m.team_id = t.id WHERE t.slug = ? AND m.account_id = ?",
      )
        .bind(slug, me)
        .first<{ id: string }>();
      if (!row) return say(c, 404, "That team isn't available to you.");
      team = row.id;
    }
    if (!(await deps.writable(c, { team_id: team }))) return say(c, 402, LAPSED);
    const made = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM job WHERE created_by = ?")
      .bind(me)
      .first<{ n: number }>();
    if ((made?.n ?? 0) >= JOBS_MAX)
      return say(c, 409, `You have ${JOBS_MAX} projects already. Delete one you no longer need.`);
    const id = deps.rand(12);
    const at = now();
    await c.env.DB.prepare(
      "INSERT INTO job (id, created_by, team_id, title, done_means, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(id, me, team, title, text(input?.done_means, DONE_MAX), at, at)
      .run();
    return c.json(await whole(c, id), 201);
  });

  routes.get("/:job", async (c) => {
    const id = c.req.param("job");
    const job = await findJob(c.env.DB, c.get("account"), id);
    if (job) return c.json(await whole(c, job.id));
    // Until 2026-12-31 an app's page was /hub/projects/<id>, and links to one are in old emails.
    if (await deps.isApp(c, id)) return c.json({ app: id });
    return say(c, 404, GONE);
  });

  routes.patch("/:job", async (c) => {
    const job = await changing(c);
    if (job instanceof Response) return job;
    const input = (await c.req.json<Record<string, unknown>>().catch(() => null)) ?? {};
    const title = Object.hasOwn(input, "title") ? text(input.title, TITLE_MAX) : job.title;
    if (!title) return say(c, 400, "Give the project a name.");
    const means = Object.hasOwn(input, "done_means")
      ? text(input.done_means, DONE_MAX)
      : job.done_means;
    await c.env.DB.prepare("UPDATE job SET title = ?, done_means = ?, updated = ? WHERE id = ?")
      .bind(title, means, now(), job.id)
      .run();
    return c.json(await whole(c, job.id));
  });

  routes.post("/:job/work", async (c) => {
    const job = await changing(c);
    if (job instanceof Response) return job;
    if (job.finished) return say(c, 409, FINISHED);
    const input = await c.req.json<{ work?: unknown }>().catch(() => null);
    const work = text(input?.work, 32);
    const me = c.get("account");
    const fits = await c.env.DB.prepare(
      `SELECT 1 FROM work w JOIN job j ON j.id = ?2 WHERE w.id = ?1 AND ${IN_SPACE}`,
    )
      .bind(work, job.id)
      .first();
    if (!fits)
      return say(
        c,
        404,
        "That work can't go in this project. A team's project holds that team's work, and your own holds your private work.",
      );
    await addToJob(c.env.DB, job.id, work, me, now());
    return c.json(await whole(c, job.id), 201);
  });

  routes.delete("/:job/work/:work", async (c) => {
    const job = await changing(c);
    if (job instanceof Response) return job;
    await c.env.DB.prepare("DELETE FROM job_work WHERE job_id = ? AND work_id = ?")
      .bind(job.id, c.req.param("work"))
      .run();
    return c.json(await whole(c, job.id));
  });

  // Finishing with work still open is allowed once somebody has been told how much. That work stays on
  // the board: finishing a project never finishes, archives or hides what is in it.
  routes.post("/:job/finish", async (c) => {
    const job = await changing(c);
    if (job instanceof Response) return job;
    const input = await c.req.json<{ anyway?: unknown }>().catch(() => null);
    const [view] = await views(c, await rows(c, "j.id = ?", job.id));
    const open = view!.work - view!.done;
    if (open && input?.anyway !== true)
      return say(
        c,
        409,
        `${open} ${open === 1 ? "piece of work is" : "pieces of work are"} still open. Finish the project anyway?`,
        { open },
      );
    const at = now();
    await c.env.DB.prepare(
      "UPDATE job SET finished = ?1, finished_by = ?2, updated = ?1 WHERE id = ?3 AND finished = ''",
    )
      .bind(at, c.get("account"), job.id)
      .run();
    return c.json(await whole(c, job.id));
  });

  routes.post("/:job/reopen", async (c) => {
    const job = await changing(c);
    if (job instanceof Response) return job;
    await c.env.DB.prepare(
      "UPDATE job SET finished = '', finished_by = '', updated = ? WHERE id = ?",
    )
      .bind(now(), job.id)
      .run();
    return c.json(await whole(c, job.id));
  });

  // Its work stays where it is: only the project goes.
  routes.delete("/:job", async (c) => {
    const job = await changing(c);
    if (job instanceof Response) return job;
    if (!(await deps.manages(c, job)))
      return say(c, 403, "Only the person who made this project or a team owner can delete it.");
    await c.env.DB.prepare("DELETE FROM job WHERE id = ?").bind(job.id).run();
    return c.json({ removed: true });
  });

  return routes;
}
