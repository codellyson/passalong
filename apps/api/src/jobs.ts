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
  /** The app it was until its owner said it is a project; '' for every other. */
  app_id: string;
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
  /** The hub's address, for a link an agent can give its person. */
  hub(c: C): string;
};

const TITLE_MAX = 100;
const DONE_MAX = 4000;
/** How much of what done means a list shows an agent, which reads the rest by id. */
const DONE_SHOWN = 200;
/** Pieces of work named to an agent reading one project, open ones first. */
const WORK_SHOWN = 100;
/** Pieces of work put in a project in one call: create_work writes twenty at most. */
const ADD_MAX = 50;
/** Open and finished, for whoever made them. A list longer than this is no longer read. */
const JOBS_MAX = 100;
const GONE =
  "That project isn't available. It may have been deleted, or it belongs to another team.";
const LAPSED = "This team's plan has lapsed. Its projects can still be read, but not changed.";
const FULL = `You have ${JOBS_MAX} projects already. Delete one you no longer need.`;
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

/** What an agent is told about the project its work is for. */
export type Part = {
  id: string;
  title: string;
  done_means: string;
  finished: string;
  work: number;
  done: number;
};

/** The project a piece of work is for, with how far it is, when this account can see both. */
export const partOf = (db: Db, account: string, work: string) =>
  db
    .prepare(
      `SELECT j.id, j.title, j.done_means, j.finished, COUNT(*) AS work,
              COALESCE(SUM(w.status = 'done'), 0) AS done
         FROM job_work mine JOIN work own ON own.id = mine.work_id JOIN job j ON j.id = mine.job_id
         JOIN job_work l ON l.job_id = j.id
         JOIN work w ON w.id = l.work_id AND w.outcome <> 'archived' AND ${IN_SPACE}
        WHERE mine.work_id = ?2 AND own.team_id = j.team_id
          AND ((j.team_id = '' AND j.created_by = ?1 AND own.account_id = ?1)
            OR (j.team_id <> '' AND j.team_id IN (SELECT team_id FROM membership WHERE account_id = ?1)))
        GROUP BY j.id`,
    )
    .bind(account, work)
    .first<Part>();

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
    const manage = await Promise.all(jobs.map((j) => deps.manages(c, j)));
    return jobs.map((j, i) => {
      const mine = results.filter((r) => r.job_id === j.id);
      // A piece of work comes back once for each person on it.
      const work = [...new Map(mine.map((r) => [r.id, r])).values()];
      const touched = work.map((w) => apps.get(w.id)).filter((a): a is App => a !== undefined);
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

  type View = Awaited<ReturnType<typeof views>>[number];
  const brief = (c: C) => c.req.query("brief") === "1";

  /** A project in the words and the size an agent needs. */
  const short = (c: C, j: View) => ({
    id: j.id,
    title: j.title,
    done_means: j.done_means,
    space: j.team ? `team ${j.team_name} (${j.team})` : "private",
    team: j.team,
    finished: j.finished,
    work: j.work,
    done: j.done,
    waiting_on_a_person: j.waiting,
    people: j.people.map((p) => p.name),
    apps: j.apps.map(({ id, title }) => ({ id, title })),
    url: `${deps.hub(c)}/projects/${j.id}`,
  });

  /** What was written while it was an app stays there, archived: that app, when it holds anything. */
  async function keptFor(c: C, id: string) {
    const kept = await c.env.DB.prepare(
      `SELECT p.id, (SELECT COUNT(*) FROM document d WHERE d.project_id = p.id) AS documents,
              (SELECT COUNT(*) FROM project_file x WHERE x.project_id = p.id) AS files
         FROM project p JOIN job j ON j.app_id = p.id AND j.team_id = p.team_id
        WHERE j.id = ? AND (j.team_id <> '' OR p.created_by = j.created_by)`,
    )
      .bind(id)
      .first<{ id: string; documents: number; files: number }>();
    return kept && kept.documents + kept.files ? kept : null;
  }

  /** One project for an agent: itself, and its work by name and state, open work first. */
  async function briefly(c: C, id: string) {
    const [job] = await views(c, await rows(c, "j.id = ?", id));
    const { results } = await c.env.DB.prepare(
      `SELECT w.id, w.title,
              CASE WHEN w.status = 'done' THEN 'done' WHEN w.status = 'draft' THEN 'draft'
                   WHEN k.state = 'review' THEN 'in review' WHEN k.work_id IS NOT NULL THEN 'in progress'
                   WHEN EXISTS (SELECT 1 FROM task_block b JOIN work x ON x.id = b.blocker_id
                                 WHERE b.work_id = w.id AND x.status <> 'done') THEN 'waiting for other work'
                   ELSE 'ready' END AS state,
              COALESCE(NULLIF(a.name, ''), NULLIF('@' || a.handle, '@'), '') AS held_by
         FROM job_work l JOIN job j ON j.id = l.job_id JOIN work w ON w.id = l.work_id
         LEFT JOIN claim k ON k.work_id = w.id AND w.status <> 'done'
         LEFT JOIN account a ON a.id = k.account_id
        WHERE l.job_id = ? AND ${IN_SPACE} AND w.outcome <> 'archived'
        ORDER BY w.status = 'done', w.created DESC LIMIT ${WORK_SHOWN}`,
    )
      .bind(id)
      .all<{ id: string; title: string; state: string; held_by: string }>();
    const apps = await deps.apps(
      c,
      results.map((r) => r.id),
    );
    const more = job!.work - results.length;
    const kept = await keptFor(c, id);
    return {
      project: { ...short(c, job!), ...(kept ? { documents_in_app: kept.id } : {}) },
      work: results.map(({ held_by, ...w }) => ({
        ...w,
        ...(held_by ? { held_by } : {}),
        app: apps.get(w.id)?.title ?? "",
      })),
      ...(more > 0 ? { more_work: more } : {}),
    };
  }

  async function whole(c: C, id: string) {
    if (brief(c)) return briefly(c, id);
    const [job] = await views(c, await rows(c, "j.id = ?", id));
    const { results } = await c.env.DB.prepare(
      `SELECT w.id FROM job_work l JOIN job j ON j.id = l.job_id JOIN work w ON w.id = l.work_id
        WHERE l.job_id = ? AND ${IN_SPACE} ORDER BY w.status = 'done', w.created DESC LIMIT 500`,
    )
      .bind(id)
      .all<{ id: string }>();
    return {
      project: { ...job!, kept: await keptFor(c, id) },
      cards: await deps.cards(
        c,
        results.map((r) => r.id),
      ),
    };
  }

  const full = async (c: C) => {
    const made = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM job WHERE created_by = ?")
      .bind(c.get("account"))
      .first<{ n: number }>();
    return (made?.n ?? 0) >= JOBS_MAX;
  };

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
    const shown = await views(c, all);
    if (!brief(c)) return c.json({ projects: shown });
    // To an agent a finished one is a name: it takes no work, and is opened by id.
    return c.json({
      projects: shown
        .filter((j) => !j.finished)
        .map((j) => {
          const s = short(c, j);
          const cut = s.done_means.length > DONE_SHOWN;
          return cut ? { ...s, done_means: `${s.done_means.slice(0, DONE_SHOWN)}…` } : s;
        }),
      finished: shown
        .filter((j) => j.finished)
        .map(({ id, title, finished }) => ({ id, title, finished })),
    });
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
    if (await full(c)) return say(c, 409, FULL);
    const id = deps.rand(12);
    const at = now();
    await c.env.DB.prepare(
      "INSERT INTO job (id, created_by, team_id, title, done_means, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(id, me, team, title, text(input?.done_means, DONE_MAX), at, at)
      .run();
    return c.json(await whole(c, id), 201);
  });

  // ---- is it an app or a project? (docs/APPS.md, step 3) ---------------------------------------------
  //
  // Until 2026-12-31 one item was both. One with a repo or anything customers use is an app and nobody is
  // asked. One without could be either, and only the people who may change it can say.

  /**
   * Items somebody still has to sort. One holding others is asked about once they have moved, because a
   * project holds no apps.
   */
  const UNSORTED = `p.kind_answered = '' AND p.archived = '' AND p.auto <> 'default' AND p.repo = ''
    AND NOT EXISTS (SELECT 1 FROM project s WHERE s.parent_id = p.id)
    ${[
      "project_repo",
      "product_key",
      "website_chat",
      "topic",
      "request",
      "product_app",
      "customer_email",
    ]
      .map((t) => `AND NOT EXISTS (SELECT 1 FROM ${t} x WHERE x.project_id = p.id)`)
      .join("\n    ")}`;
  /** Whoever made it and still sees it, or an owner of its team, as for deleting one. */
  const THEIRS = `((p.team_id = '' AND p.created_by = ?1) OR EXISTS (SELECT 1 FROM membership m
      WHERE m.team_id = p.team_id AND m.account_id = ?1 AND (m.role = 'owner' OR p.created_by = ?1)))`;

  routes.get("/questions", async (c) => {
    const { results } = await c.env.DB.prepare(
      `SELECT p.id, p.title, p.description, p.color, COALESCE(t.name, '') AS team_name,
              (SELECT COUNT(*) FROM document d WHERE d.project_id = p.id) AS documents,
              (SELECT COUNT(*) FROM project_work l JOIN work w ON w.id = l.work_id
                WHERE l.project_id = p.id AND w.outcome <> 'archived') AS work
         FROM project p LEFT JOIN team t ON t.id = p.team_id
        WHERE ${THEIRS} AND ${UNSORTED} ORDER BY p.title COLLATE NOCASE LIMIT ${JOBS_MAX}`,
    )
      .bind(c.get("account"))
      .all();
    return c.json({ questions: results });
  });

  /**
   * The answer, for good. "app" changes nothing else. "project" makes a project of the same name with its
   * work, and archives the item: its documents stay readable there, still reach agents who take that work,
   * and Unarchive brings it back.
   */
  routes.post("/questions", async (c) => {
    const me = c.get("account");
    const input = await c.req.json<{ items?: unknown; is?: unknown }>().catch(() => null);
    const items = (Array.isArray(input?.items) ? input.items : [])
      .filter((v): v is string => typeof v === "string")
      .slice(0, JOBS_MAX);
    if (!items.length || (input?.is !== "app" && input?.is !== "project"))
      return say(c, 400, "Say which item, and whether it is an app or a project.");
    if (input.is === "project" && items.length > 1)
      return say(c, 400, "Say which are projects one at a time.");
    const { results } = await c.env.DB.prepare(
      `SELECT p.id, p.title, p.team_id FROM project p
        WHERE p.id IN (SELECT value FROM json_each(?2)) AND ${THEIRS} AND ${UNSORTED}`,
    )
      .bind(me, JSON.stringify(items))
      .all<{ id: string; title: string; team_id: string }>();
    if (!results.length)
      return say(
        c,
        409,
        "That was answered already, or it now has something customers use, so it is an app.",
      );
    for (const item of results) if (!(await deps.writable(c, item))) return say(c, 402, LAPSED);
    const at = now();
    if (input.is === "app") {
      await c.env.DB.prepare(
        "UPDATE project SET kind_answered = ? WHERE kind_answered = '' AND id IN (SELECT value FROM json_each(?))",
      )
        .bind(at, JSON.stringify(results.map((r) => r.id)))
        .run();
      return c.json({ apps: results.map((r) => r.id) });
    }
    const item = results[0]!;
    if (await full(c)) return say(c, 409, FULL);
    const id = deps.rand(12);
    // All of it or none, and only the first of two answers: the project is made only while the item is
    // still unanswered, and its work follows only if it was made.
    await c.env.DB.batch([
      c.env.DB.prepare(
        `INSERT INTO job (id, created_by, team_id, title, app_id, created, updated)
         SELECT ?1, ?2, team_id, title, id, ?3, ?3 FROM project WHERE id = ?4 AND kind_answered = ''`,
      ).bind(id, me, at, item.id),
      // Work already in a project was put there on purpose, and stays in it.
      c.env.DB.prepare(
        `INSERT OR IGNORE INTO job_work (work_id, job_id, added_by, added)
         SELECT w.id, j.id, ?2, ?3 FROM job j JOIN project_work l ON l.project_id = j.app_id
           JOIN work w ON w.id = l.work_id WHERE j.id = ?1 AND ${IN_SPACE}`,
      ).bind(id, me, at),
      c.env.DB.prepare(
        `UPDATE project SET kind_answered = ?2, archived = ?2
          WHERE id = ?3 AND kind_answered = '' AND EXISTS (SELECT 1 FROM job WHERE id = ?1)`,
      ).bind(id, at, item.id),
    ]);
    if (!(await findJob(c.env.DB, me, id)))
      return say(c, 409, "Somebody answered that a moment ago.");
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
    const ids = [
      ...new Set((Array.isArray(input?.work) ? input.work : [input?.work]).map((w) => text(w, 32))),
    ];
    if (ids.length > ADD_MAX) return say(c, 400, `Add ${ADD_MAX} pieces of work at most at once.`);
    const me = c.get("account");
    const fits = await c.env.DB.prepare(
      `SELECT COUNT(*) AS n FROM work w JOIN job j ON j.id = ?2
        WHERE w.id IN (SELECT value FROM json_each(?1)) AND ${IN_SPACE}`,
    )
      .bind(JSON.stringify(ids), job.id)
      .first<{ n: number }>();
    if (!ids.length || fits?.n !== ids.length)
      return say(
        c,
        404,
        "That work can't go in this project. A team's project holds that team's work, and your own holds your private work.",
      );
    const at = now();
    for (const work of ids) await addToJob(c.env.DB, job.id, work, me, at);
    return c.json(await whole(c, job.id), 201);
  });

  /** Out of whichever project it is in, for an agent, which knows the work and not always that. */
  routes.delete("/work/:work", async (c) => {
    const work = c.req.param("work");
    const link = await c.env.DB.prepare("SELECT job_id FROM job_work WHERE work_id = ?")
      .bind(work)
      .first<{ job_id: string }>();
    const job = link && (await findJob(c.env.DB, c.get("account"), link.job_id));
    if (!job) return say(c, 404, "That work isn't in a project you can see.");
    if (!(await deps.writable(c, job))) return say(c, 402, LAPSED);
    await c.env.DB.prepare("DELETE FROM job_work WHERE job_id = ? AND work_id = ?")
      .bind(job.id, work)
      .run();
    return c.json({ removed: true, project: { id: job.id, title: job.title } });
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
        `${open} ${open === 1 ? "piece of work is" : "pieces of work are"} still open. ${
          brief(c)
            ? `The project was not finished. Tell the person: that work can be handed in or archived first, or they can finish the project anyway at ${deps.hub(c)}/projects/${job.id}`
            : "Finish the project anyway?"
        }`,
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
