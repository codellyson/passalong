// Projects as people use the word (jobs.ts, docs/APPS.md): the real routes against a real SQLite
// with every migration. `cards` is the one stand-in; which app work changes is the real reading.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { addToJob, findJob, jobRoutes, partOf } from "../src/jobs.ts";
import { marksOf, projectsOf } from "../src/needs.ts";

const MIGRATIONS = new URL("../migrations/", import.meta.url);
const AT = "2026-12-31T09:00:00.000Z";

function world({ lapsed = false } = {}) {
  const sql = new DatabaseSync(":memory:");
  for (const f of readdirSync(MIGRATIONS).sort())
    sql.exec(readFileSync(new URL(f, MIGRATIONS), "utf8"));
  sql.exec("PRAGMA foreign_keys = ON");
  const db = {
    raw: sql,
    async batch(all) {
      const out = [];
      for (const s of all) out.push(await s.run());
      return out;
    },
    prepare(q) {
      const bound = (args) => ({
        first: async () => sql.prepare(q).get(...args) ?? null,
        all: async () => ({ results: sql.prepare(q).all(...args) }),
        run: async () => ({ meta: { changes: Number(sql.prepare(q).run(...args).changes) } }),
      });
      return { ...bound([]), bind: (...args) => bound(args) };
    },
  };
  sql.exec(`
    INSERT INTO account (id, token_hash, created, name, handle) VALUES
      ('ada', 'h1', '${AT}', 'Ada', 'ada'), ('ben', 'h2', '${AT}', '', 'ben'), ('eve', 'h3', '${AT}', 'Eve', 'eve');
    INSERT INTO team (id, slug, name, created_by, created) VALUES
      ('t', 'northwind', 'Northwind', 'ada', '${AT}'), ('u', 'other', 'Other', 'ada', '${AT}');
    INSERT INTO membership (team_id, account_id, joined, role) VALUES
      ('t', 'ada', '${AT}', 'owner'), ('t', 'ben', '${AT}', 'member'), ('u', 'ada', '${AT}', 'owner');
    INSERT INTO project (id, created_by, team_id, title, color, created, updated) VALUES
      ('web', 'ada', 't', 'Web app', 'blue', '${AT}', '${AT}');`);
  const work = (id, { by = "ada", team = "t", status = "ready", to = "", outcome = "" } = {}) =>
    sql
      .prepare(
        `INSERT INTO work (id, account_id, share_key, title, status, outcome, markdown, created, updated, team_id, to_account_id)
         VALUES (?, ?, 'k', ?, ?, ?, '', ?, ?, ?, ?)`,
      )
      .run(id, by, `Work ${id}`, status, outcome, AT, AT, team, to);
  const hold = (id, who, state = "claimed") =>
    sql
      .prepare(
        `INSERT INTO claim (work_id, account_id, agent_id, state, claimed_at, lease_until, updated)
         VALUES (?, ?, 'a1', ?, ?, '2099-01-01', ?)`,
      )
      .run(id, who, state, AT, AT);
  let n = 0;
  let me = "ada";
  const routes = jobRoutes({
    rand: (len) => `j${++n}`.padEnd(len, "x"),
    apps: (c, ids) => projectsOf(c.env.DB, c.get("account"), ids),
    cards: async (_c, ids) => ids.map((id) => ({ id })),
    writable: async () => !lapsed,
    manages: async (c, j) => j.created_by === c.get("account"),
    isApp: async (_c, id) => id === "web",
    hub: () => "https://passalong.dev/hub",
  });
  const outer = new routes.constructor();
  outer.use("*", async (c, next) => {
    c.set("account", me);
    await next();
  });
  outer.route("/v1/jobs", routes);
  const call = async (method, path, body) => {
    const res = await outer.request(
      `/v1/jobs${path}`,
      { method, body: body && JSON.stringify(body) },
      { DB: db },
    );
    return { status: res.status, body: await res.json() };
  };
  return {
    db,
    sql,
    work,
    hold,
    call,
    as: (who) => {
      me = who;
    },
    async make(title = "Launch invoicing", team = "northwind") {
      const r = await call("POST", "", { title, team, done_means: "Customers can pay." });
      assert.equal(r.status, 201);
      return r.body.project;
    },
  };
}

test("a project's progress, people, apps and what waits are read from its work", async () => {
  const w = world();
  const p = await w.make();
  assert.deepEqual([p.work, p.done, p.waiting, p.people, p.apps], [0, 0, 0, [], []]);
  w.work("a", { status: "done", outcome: "finished", to: "ben" });
  w.work("b", { to: "ben" });
  w.work("c");
  w.work("d");
  w.work("gone", { status: "done", outcome: "archived" });
  w.hold("b", "ada");
  w.hold("c", "ada", "review");
  w.sql.exec(`INSERT INTO project_work (project_id, work_id, added_by, added) VALUES
    ('web', 'b', 'ada', '${AT}'), ('web', 'c', 'ada', '${AT}')`);
  for (const id of ["a", "b", "c", "d", "gone"])
    assert.equal((await w.call("POST", `/${p.id}/work`, { work: id })).status, 201);

  const { projects } = (await w.call("GET", "")).body;
  assert.equal(projects.length, 1);
  const got = projects[0];
  // Archived work was dropped, not done, so it counts towards neither.
  assert.deepEqual([got.work, got.done, got.waiting], [4, 1, 1]);
  assert.deepEqual(got.people.map((x) => x.name).sort(), ["@ben", "Ada"]);
  assert.deepEqual(got.apps, [{ id: "web", title: "Web app", color: "blue" }]);
  assert.equal(got.team, "northwind");
});

test("work kept in General changes no app", async () => {
  const w = world();
  const p = await w.make();
  w.work("a");
  w.sql.exec(`INSERT INTO project (id, created_by, team_id, title, auto, created, updated)
      VALUES ('gen', 'ada', 't', 'General', 'default', '${AT}', '${AT}');
    INSERT INTO project_work (project_id, work_id, added_by, added) VALUES ('gen', 'a', 'ada', '${AT}')`);
  const got = await w.call("POST", `/${p.id}/work`, { work: "a" });
  assert.deepEqual(got.body.project.apps, []);
});

test("an agent's question waits on a person until somebody answers it", async () => {
  const w = world();
  const p = await w.make();
  w.work("a");
  w.hold("a", "ada");
  await w.call("POST", `/${p.id}/work`, { work: "a" });
  const event = (kind, at) =>
    w.sql
      .prepare(
        "INSERT INTO task_event (work_id, account_id, kind, at, body) VALUES ('a', 'ada', ?, ?, '')",
      )
      .run(kind, at);
  const waiting = async () => (await w.call("GET", `/${p.id}`)).body.project.waiting;
  assert.equal(await waiting(), 0);
  event("asked", "2026-12-31T10:00:00.000Z");
  assert.equal(await waiting(), 1);
  event("replied", "2026-12-31T11:00:00.000Z");
  assert.equal(await waiting(), 0);
});

test("only its team sees a team's project, and only you see your own", async () => {
  const w = world();
  const team = await w.make();
  const own = await w.make("Learn piano", "");
  w.as("ben");
  assert.deepEqual(
    (await w.call("GET", "")).body.projects.map((p) => p.id),
    [team.id],
  );
  assert.equal((await w.call("GET", `/${own.id}`)).status, 404);
  w.as("eve");
  assert.deepEqual((await w.call("GET", "")).body.projects, []);
  for (const [method, path] of [
    ["GET", ""],
    ["PATCH", ""],
    ["POST", "/finish"],
    ["POST", "/reopen"],
    ["POST", "/work"],
    ["DELETE", "/work/a"],
    ["DELETE", ""],
  ])
    assert.equal((await w.call(method, `/${team.id}${path}`)).status, 404, `${method} ${path}`);
  assert.equal((await w.call("POST", "", { title: "x", team: "northwind" })).status, 404);
});

test("a project holds only work in its own space, and one piece of work has one project", async () => {
  const w = world();
  const p = await w.make();
  const q = await w.make("Hiring");
  const own = await w.make("Learn piano", "");
  w.work("a");
  w.work("mine", { team: "" });
  w.work("theirs", { team: "", by: "eve" });
  w.work("far", { team: "u" });
  for (const id of ["mine", "theirs", "far", "nothing", ""])
    assert.equal((await w.call("POST", `/${p.id}/work`, { work: id })).status, 404, id);
  assert.equal((await w.call("POST", `/${own.id}/work`, { work: "theirs" })).status, 404);
  assert.equal((await w.call("POST", `/${own.id}/work`, { work: "mine" })).status, 201);

  await w.call("POST", `/${p.id}/work`, { work: "a" });
  await w.call("POST", `/${q.id}/work`, { work: "a" });
  assert.deepEqual((await w.call("GET", `/${p.id}`)).body.cards, []);
  assert.deepEqual((await w.call("GET", `/${q.id}`)).body.cards, [{ id: "a" }]);
  // Removing it from a project it has left changes nothing.
  await w.call("DELETE", `/${p.id}/work/a`);
  assert.equal((await w.call("GET", `/${q.id}`)).body.project.work, 1);
  await w.call("DELETE", `/${q.id}/work/a`);
  assert.equal((await w.call("GET", `/${q.id}`)).body.project.work, 0);
});

test("work sent to another team leaves the project it was in, everywhere it shows", async () => {
  const w = world();
  const p = await w.make();
  w.work("a");
  await w.call("POST", `/${p.id}/work`, { work: "a" });
  assert.equal((await marksOf(w.db, "ben", ["a"])).get("a").job.title, "Launch invoicing");
  assert.equal((await marksOf(w.db, "eve", ["a"])).get("a").job, null);
  w.sql.exec("UPDATE work SET team_id = 'u' WHERE id = 'a'");
  const got = (await w.call("GET", `/${p.id}`)).body;
  assert.deepEqual([got.project.work, got.cards], [0, []]);
  assert.equal((await marksOf(w.db, "ada", ["a"])).get("a").job, null);
});

test("finishing asks first while work is open, and never touches the work", async () => {
  const w = world();
  const p = await w.make();
  w.work("a");
  await w.call("POST", `/${p.id}/work`, { work: "a" });
  const asked = await w.call("POST", `/${p.id}/finish`);
  assert.equal(asked.status, 409);
  assert.equal(asked.body.open, 1);
  assert.match(asked.body.message, /^1 piece of work is still open/);
  const done = await w.call("POST", `/${p.id}/finish`, { anyway: true });
  assert.ok(done.body.project.finished);
  assert.equal(w.sql.prepare("SELECT status FROM work WHERE id = 'a'").get().status, "ready");

  w.work("b");
  assert.equal((await w.call("POST", `/${p.id}/work`, { work: "b" })).status, 409);
  const open = await w.call("POST", `/${p.id}/reopen`);
  assert.equal(open.body.project.finished, "");
  assert.equal((await w.call("POST", `/${p.id}/work`, { work: "b" })).status, 201);
});

test("open projects come first by name, finished ones after, newest first", async () => {
  const w = world();
  for (const t of ["zebra", "Apple", "old", "older"]) await w.make(t);
  const id = (t) => w.sql.prepare("SELECT id FROM job WHERE title = ?").get(t).id;
  const end = (t, at) => w.sql.prepare("UPDATE job SET finished = ? WHERE id = ?").run(at, id(t));
  end("older", "2026-01-01");
  end("old", "2026-06-01");
  assert.deepEqual(
    (await w.call("GET", "")).body.projects.map((p) => p.title),
    ["Apple", "zebra", "old", "older"],
  );
});

test("its name and what done means can change; it can't lose its name", async () => {
  const w = world();
  const p = await w.make();
  w.as("ben");
  const got = await w.call("PATCH", `/${p.id}`, { done_means: "  Ten teams pay.  " });
  assert.deepEqual(
    [got.body.project.title, got.body.project.done_means],
    ["Launch invoicing", "Ten teams pay."],
  );
  assert.equal((await w.call("PATCH", `/${p.id}`, { title: "  " })).status, 400);
  assert.equal((await w.call("POST", "", {})).status, 400);
});

test("deleting a project keeps its work, and only its maker or an owner may", async () => {
  const w = world();
  const p = await w.make();
  w.work("a");
  await w.call("POST", `/${p.id}/work`, { work: "a" });
  w.as("ben");
  assert.equal((await w.call("DELETE", `/${p.id}`)).status, 403);
  w.as("ada");
  assert.equal((await w.call("DELETE", `/${p.id}`)).status, 200);
  assert.equal(w.sql.prepare("SELECT COUNT(*) AS n FROM job_work").get().n, 0);
  assert.equal(w.sql.prepare("SELECT COUNT(*) AS n FROM work").get().n, 1);
});

test("a lapsed team reads its projects and changes none", async () => {
  const w = world({ lapsed: true });
  w.sql.exec(`INSERT INTO job (id, created_by, team_id, title, created, updated)
    VALUES ('j', 'ada', 't', 'Launch', '${AT}', '${AT}')`);
  assert.equal((await w.call("GET", "/j")).status, 200);
  for (const [method, path] of [
    ["PATCH", "/j"],
    ["POST", "/j/finish"],
    ["POST", "/j/work"],
    ["DELETE", "/j"],
  ])
    assert.equal((await w.call(method, path, {})).status, 402, `${method} ${path}`);
  assert.equal((await w.call("POST", "", { title: "New", team: "northwind" })).status, 402);
});

test("an address from when apps were called projects says it is an app", async () => {
  const w = world();
  assert.deepEqual((await w.call("GET", "/web")).body, { app: "web" });
});

test("more projects and work than one statement may bind", async () => {
  const w = world();
  for (let i = 0; i < 60; i++)
    w.sql
      .prepare(
        "INSERT INTO job (id, created_by, team_id, title, created, updated) VALUES (?, 'ada', 't', ?, ?, ?)",
      )
      .run(`j${i}`, `Job ${i}`, AT, AT);
  for (let i = 0; i < 250; i++) {
    w.work(`w${i}`);
    await addToJob(w.db, `j${i % 60}`, `w${i}`, "ada", AT);
  }
  const { projects } = (await w.call("GET", "")).body;
  assert.equal(
    projects.reduce((n, p) => n + p.work, 0),
    250,
  );
  assert.equal((await findJob(w.db, "eve", "j1")) ?? null, null);
});

/** Older items: what is in each, and who may be asked about it. */
function older(w) {
  const add = (id, o = {}) =>
    w.sql
      .prepare(
        `INSERT INTO project (id, created_by, team_id, title, repo, auto, parent_id, archived, kind_answered, created, updated)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '${AT}', '${AT}')`,
      )
      .run(
        id,
        o.by ?? "ada",
        o.team ?? "t",
        o.title ?? id,
        o.repo ?? "",
        o.auto ?? "",
        o.parent ?? "",
        o.archived ?? "",
        o.answered ?? "",
      );
  const put = (app, ...work) => {
    for (const id of work)
      w.sql.exec(
        `INSERT INTO project_work (project_id, work_id, added_by, added) VALUES ('${app}', '${id}', 'ada', '${AT}')`,
      );
  };
  const page = (app) =>
    w.sql.exec(`INSERT INTO document (id, project_id, name, body, updated_by, created, updated)
      VALUES ('d-${app}', '${app}', 'README', 'Words', 'ada', '${AT}', '${AT}')`);
  const asked = async () =>
    (await w.call("GET", "/questions")).body.questions.map((q) => q.id).sort();
  return { add, put, page, asked };
}

test("only an item with no repo and nothing customers use is asked about", async () => {
  const w = world();
  const { add, asked } = older(w);
  w.sql.exec("UPDATE project SET repo = 'github.com/acme/web' WHERE id = 'web'");
  add("campaign");
  add("general", { auto: "default" });
  add("away", { archived: AT });
  add("new", { answered: AT });
  add("holder");
  add("inside", { parent: "holder" });
  add("second-repo");
  add("keyed");
  add("chatty");
  add("asked");
  add("mailed");
  w.sql.exec(`
    INSERT INTO project_repo (project_id, repo, added_by, added) VALUES ('second-repo', 'acme/x', 'ada', '${AT}');
    INSERT INTO product_key (id, project_id, hash, made_by, created) VALUES ('k', 'keyed', 'h', 'ada', '${AT}');
    INSERT INTO website_chat (public_id, project_id, name, greeting, site, color, created) VALUES ('c', 'chatty', '', '', '', '', '${AT}');
    INSERT INTO topic (id, project_id, title, created) VALUES ('q', 'asked', 'Q', '${AT}');
    INSERT INTO customer_email (project_id, address, domain, created) VALUES ('mailed', 'hi@acme.test', 'acme.test', '${AT}');`);
  assert.deepEqual(await asked(), ["campaign", "inside"]);
});

test("an owner or whoever made it is asked, and nobody else can answer", async () => {
  const w = world();
  const { add, asked } = older(w);
  w.sql.exec("DELETE FROM project WHERE id = 'web'");
  add("bens", { by: "ben" });
  add("adas");
  add("mine", { team: "" });
  add("left", { by: "eve" });
  assert.deepEqual(await asked(), ["adas", "bens", "left", "mine"]);
  w.as("ben");
  assert.deepEqual(await asked(), ["bens"]);
  assert.equal(
    (await w.call("POST", "/questions", { items: ["adas"], is: "project" })).status,
    409,
  );
  w.as("eve");
  assert.deepEqual(await asked(), [], "somebody who left the team is not asked about it");
  assert.equal(w.sql.prepare("SELECT COUNT(*) AS n FROM job").get().n, 0);
});

test("an app stays as it is and is not asked about again", async () => {
  const w = world();
  const { add, asked } = older(w);
  w.sql.exec("DELETE FROM project WHERE id = 'web'");
  add("a");
  add("b");
  const said = await w.call("POST", "/questions", { items: ["a", "b"], is: "app" });
  assert.deepEqual(said.body.apps.sort(), ["a", "b"]);
  assert.deepEqual(await asked(), []);
  assert.deepEqual(
    w.sql
      .prepare("SELECT archived, title FROM project ORDER BY id")
      .all()
      .map((r) => ({ ...r })),
    [
      { archived: "", title: "a" },
      { archived: "", title: "b" },
    ],
  );
  assert.equal((await w.call("POST", "/questions", { items: ["a"], is: "project" })).status, 409);
});

test("a project gets the item's name and work, and its documents stay where they were", async () => {
  const w = world();
  const { add, put, page, asked } = older(w);
  add("camp", { title: "Spring campaign" });
  page("camp");
  const other = await w.make("Other");
  w.work("a");
  w.work("b", { status: "done", outcome: "finished" });
  w.work("elsewhere", { team: "u" });
  w.work("taken");
  put("camp", "a", "b", "elsewhere", "taken");
  put("web", "a");
  await addToJob(w.db, other.id, "taken", "ada", AT);

  const { status, body } = await w.call("POST", "/questions", { items: ["camp"], is: "project" });
  assert.equal(status, 201);
  const p = body.project;
  assert.deepEqual([p.title, p.team, p.work, p.done], ["Spring campaign", "northwind", 2, 1]);
  assert.deepEqual(
    p.apps.map((x) => x.id),
    ["web"],
    "it is not one of its own apps",
  );
  assert.deepEqual({ ...p.kept }, { id: "camp", documents: 1, files: 0 });
  assert.deepEqual(body.cards.map((x) => x.id).sort(), ["a", "b"]);
  assert.equal((await findJob(w.db, "ada", other.id)).id, other.id);
  assert.equal(
    w.sql.prepare("SELECT job_id FROM job_work WHERE work_id = 'taken'").get().job_id,
    other.id,
  );

  // Put away, never deleted: its document and its links to work are all still there.
  assert.notEqual(
    w.sql.prepare("SELECT archived FROM project WHERE id = 'camp'").get().archived,
    "",
  );
  assert.equal(
    w.sql.prepare("SELECT COUNT(*) AS n FROM project_work WHERE project_id = 'camp'").get().n,
    4,
  );
  assert.equal(
    w.sql.prepare("SELECT COUNT(*) AS n FROM document WHERE project_id = 'camp'").get().n,
    1,
  );
  assert.deepEqual(await asked(), ["web"]);

  // Work is in its real app, or in none; bringing the item back makes it an app again.
  let marks = await marksOf(w.db, "ada", ["a", "b"]);
  assert.equal(marks.get("a").project.id, "web");
  assert.equal(marks.get("b").project, null);
  assert.equal(marks.get("b").job.title, "Spring campaign");
  w.sql.exec("UPDATE project SET archived = '' WHERE id = 'camp'");
  marks = await marksOf(w.db, "ada", ["b"]);
  assert.equal(marks.get("b").project.id, "camp");
  assert.deepEqual(await asked(), ["web"], "and it is not asked about twice");
});

test("a second answer, a lapsed team and a vague one change nothing", async () => {
  const w = world();
  const { add } = older(w);
  add("camp");
  const say = (body) => w.call("POST", "/questions", body);
  assert.equal((await say({ items: ["camp"], is: "maybe" })).status, 400);
  assert.equal((await say({ items: [], is: "app" })).status, 400);
  assert.equal((await say({ items: ["camp", "web"], is: "project" })).status, 400);
  assert.equal((await say({ items: ["camp"], is: "project" })).status, 201);
  assert.equal((await say({ items: ["camp"], is: "project" })).status, 409);
  assert.equal(w.sql.prepare("SELECT COUNT(*) AS n FROM job").get().n, 1);
  const l = world({ lapsed: true });
  older(l).add("camp");
  assert.equal(
    (await l.call("POST", "/questions", { items: ["camp"], is: "project" })).status,
    402,
  );
  assert.equal(l.sql.prepare("SELECT COUNT(*) AS n FROM job").get().n, 0);
});

test("General is no app while it holds only work, and is one once a team wrote in it", async () => {
  const w = world();
  const { add, put, page } = older(w);
  add("gen", { title: "General", auto: "default" });
  w.work("a");
  put("gen", "a");
  assert.equal((await projectsOf(w.db, "ada", ["a"])).size, 0);
  page("gen");
  assert.equal((await projectsOf(w.db, "ada", ["a"])).get("a").title, "General");
});

// ---- what an agent is answered (`brief`), and what it is told on take ------------------------------

test("an agent lists what is being done now, and opens one with each piece's state", async () => {
  const w = world();
  const p = await w.make();
  const long = await w.make("Move office");
  await w.call("PATCH", `/${long.id}`, { done_means: "x".repeat(300) });
  const over = await w.make("Hire a designer");
  await w.call("POST", `/${over.id}/finish`, {});
  w.work("a", { status: "done", outcome: "finished" });
  for (const id of ["b", "c", "d"]) w.work(id);
  w.work("e", { status: "draft" });
  w.work("gone", { status: "done", outcome: "archived" });
  w.hold("b", "ben");
  w.hold("c", "ada", "review");
  w.sql.exec(`INSERT INTO task_block (work_id, blocker_id) VALUES ('d', 'b');
    INSERT INTO project_work (project_id, work_id, added_by, added) VALUES ('web', 'b', 'ada', '${AT}')`);
  const all = ["a", "b", "c", "d", "e", "gone"];
  assert.equal((await w.call("POST", `/${p.id}/work`, { work: all })).status, 201);

  const list = (await w.call("GET", "?brief=1")).body;
  assert.deepEqual(
    list.projects.map((x) => x.title),
    ["Launch invoicing", "Move office"],
  );
  assert.deepEqual(
    list.finished.map((x) => x.title),
    ["Hire a designer"],
  );
  assert.equal(list.projects[1].done_means, `${"x".repeat(200)}…`, "cut short, and it says so");

  const one = (await w.call("GET", `/${p.id}?brief=1`)).body;
  assert.equal(one.project.space, "team Northwind (northwind)");
  assert.equal(one.project.url, `https://passalong.dev/hub/projects/${p.id}`);
  assert.deepEqual(
    [one.project.work, one.project.done, one.project.waiting_on_a_person],
    [5, 1, 1],
  );
  const states = Object.fromEntries(one.work.map((x) => [x.id, x.state]));
  assert.deepEqual(states, {
    a: "done",
    b: "in progress",
    c: "in review",
    d: "waiting for other work",
    e: "draft",
  });
  assert.equal(one.work.at(-1).id, "a", "what is done comes last");
  const held = one.work.find((x) => x.id === "b");
  assert.deepEqual([held.held_by, held.app], ["@ben", "Web app"]);
  assert.equal("cards" in one, false);
});

test("several pieces of work go in together, or none of them does", async () => {
  const w = world();
  const p = await w.make();
  w.work("a");
  w.work("b");
  w.work("mine", { team: "" });
  const mixed = await w.call("POST", `/${p.id}/work`, { work: ["a", "mine"] });
  assert.equal(mixed.status, 404);
  assert.equal((await w.call("GET", `/${p.id}?brief=1`)).body.work.length, 0);
  assert.equal((await w.call("POST", `/${p.id}/work`, { work: [] })).status, 404);
  await w.call("POST", `/${p.id}/work`, { work: ["a", "b", "a"] });
  assert.equal((await w.call("GET", `/${p.id}?brief=1`)).body.work.length, 2);
});

test("work leaves whichever project it is in, and only for somebody who can see that project", async () => {
  const w = world();
  const p = await w.make();
  w.work("a");
  await w.call("POST", `/${p.id}/work`, { work: "a" });
  w.as("eve");
  assert.equal((await w.call("DELETE", "/work/a")).status, 404);
  w.as("ben");
  const r = await w.call("DELETE", "/work/a");
  assert.deepEqual(r.body, { removed: true, project: { id: p.id, title: "Launch invoicing" } });
  assert.equal((await w.call("DELETE", "/work/a")).status, 404, "it is in none now");
});

test("an agent can't finish a project over open work, and is told who can", async () => {
  const w = world();
  const p = await w.make();
  w.work("a");
  await w.call("POST", `/${p.id}/work`, { work: "a" });
  const r = await w.call("POST", `/${p.id}/finish?brief=1`, {});
  assert.equal(r.status, 409);
  assert.match(r.body.message, /^1 piece of work is still open\. The project was not finished\./);
  assert.match(r.body.message, new RegExp(`/hub/projects/${p.id}$`));
  assert.equal((await findJob(w.db, "ada", p.id)).finished, "");
});

test("whoever takes work is told the project it is part of, if they can see it", async () => {
  const w = world();
  const p = await w.make();
  for (const [id, more] of [
    ["a", { status: "done", outcome: "finished" }],
    ["b", {}],
    ["c", {}],
    ["gone", { status: "done", outcome: "archived" }],
    ["alone", {}],
  ])
    w.work(id, more);
  await w.call("POST", `/${p.id}/work`, { work: ["a", "b", "c", "gone"] });
  assert.deepEqual(
    { ...(await partOf(w.db, "ben", "b")) },
    {
      id: p.id,
      title: "Launch invoicing",
      done_means: "Customers can pay.",
      finished: "",
      work: 3,
      done: 1,
    },
  );
  assert.equal(await partOf(w.db, "ben", "alone"), null);
  assert.equal(await partOf(w.db, "eve", "b"), null, "not in the team");
  w.sql.exec("UPDATE work SET team_id = 'u' WHERE id = 'b'");
  assert.equal(await partOf(w.db, "ada", "b"), null, "sent to another team, it left the project");

  const own = await w.make("My move", "");
  w.work("mine", { team: "" });
  await w.call("POST", `/${own.id}/work`, { work: "mine" });
  assert.equal((await partOf(w.db, "ada", "mine")).title, "My move");
  assert.equal(await partOf(w.db, "ben", "mine"), null);
});
