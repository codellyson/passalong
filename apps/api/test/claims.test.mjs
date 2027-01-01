// The task queue against a real SQLite, with every migration applied in order.
//
// The claim is only as good as the SQL that takes it, so this runs that SQL rather than a stand-in:
// `node:sqlite` behind a few lines that answer the way D1's prepare/bind/first/all/run do.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  ANSWERED_ELSEWHERE,
  ASK_LEASE_MS,
  answeredBinds,
  ask,
  blockOn,
  changeLink,
  checksProblem,
  complete,
  connectionsFor,
  DAY_MS,
  DRAFT_NUDGE_MS,
  deliver,
  dropOutside,
  evidenceProblem,
  fileByRepo,
  fileUnfiled,
  fileWork,
  finish,
  flatten,
  follow,
  gatherRepoWork,
  handIn,
  heldChanges,
  involved,
  keepChange,
  LEASE_MS,
  leaf,
  linkChange,
  linkPast,
  list,
  markMailed,
  mayWrite,
  next,
  PERSON_LEASE_MS,
  pass,
  projectForRepo,
  proofProblem,
  proofText,
  REQUEUE_AFTER_MS,
  REQUEUED,
  REVIEW_NUDGE_MS,
  release,
  renew,
  reopen,
  reply,
  repoKey,
  reposOf,
  requeueStalled,
  reviewChange,
  reviewsWaiting,
  setChecks,
  staleDrafts,
  stalled,
  stateOf,
  steps,
  take,
  thread,
  UNTAKEN_MAIL_HOUR,
  UNTAKEN_MS,
  untaken,
  untakenToMail,
  inReview as waitsOnChange,
  wakeParent,
  working,
  workPeople,
} from "../src/claims.ts";
import {
  cleanNotifyOff,
  feed,
  line,
  markRead,
  notify,
  notifyCells,
  unreadCount,
} from "../src/notify.ts";
import { parseMeta, retiredFields } from "../src/work.ts";

const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), "..", "migrations");

/** An empty database with the schema production has, shaped like a D1 binding. */
function d1() {
  const sql = new DatabaseSync(":memory:");
  for (const f of readdirSync(MIGRATIONS).sort())
    sql.exec(readFileSync(join(MIGRATIONS, f), "utf8"));
  const db = {
    raw: sql,
    prepare(q) {
      const stmt = sql.prepare(q);
      const bound = (args) => ({
        first: async () => stmt.get(...args) ?? null,
        all: async () => ({ results: stmt.all(...args) }),
        run: async () => ({ meta: { changes: Number(stmt.run(...args).changes) } }),
      });
      return { ...bound([]), bind: (...args) => bound(args) };
    },
    // D1 runs a batch as one transaction: all of it lands or none of it does.
    async batch(stmts) {
      sql.exec("BEGIN");
      try {
        const out = [];
        for (const st of stmts) out.push(await st.run());
        sql.exec("COMMIT");
        return out;
      } catch (e) {
        sql.exec("ROLLBACK");
        throw e;
      }
    },
  };
  return db;
}

/** A database with every migration before the one named, for testing that one on the rows it met. */
function before(prefix) {
  const sql = new DatabaseSync(":memory:");
  const files = readdirSync(MIGRATIONS).sort();
  for (const f of files.slice(
    0,
    files.findIndex((f) => f.startsWith(prefix)),
  ))
    sql.exec(readFileSync(join(MIGRATIONS, f), "utf8"));
  return sql;
}

/** Run one migration, by its number. */
const migrate = (sql, prefix) =>
  sql.exec(
    readFileSync(
      join(
        MIGRATIONS,
        readdirSync(MIGRATIONS).find((f) => f.startsWith(prefix)),
      ),
      "utf8",
    ),
  );

const T0 = "2026-09-21T10:00:00.000Z";
const later = (ms) => new Date(Date.parse(T0) + ms).toISOString();

function seed(db) {
  const acct = db.raw.prepare("INSERT INTO account (id, token_hash, created) VALUES (?, ?, ?)");
  for (const id of ["me", "other"]) acct.run(id, `hash-${id}`, T0);
  return (id, { status = "ready", target = "o/r", account = "me", created = T0 } = {}) =>
    db.raw
      .prepare(
        `INSERT INTO work (id, account_id, share_key, title, status, source_context, tags, stack,
                            markdown, created, updated, target)
         VALUES (?, ?, 'k', ?, ?, '', '[]', '[]', '', ?, ?, ?)`,
      )
      .run(id, account, `task ${id}`, status, created, created, target);
}

/** What a hand-in has to bring: the run, not the agent's word for it. */
const PROOF = "npm test -w apps/api → 41 pass, 0 fail";
const A = { account: "me", agent: "agent-a", repo: "o/r" };
const B = { account: "me", agent: "agent-b", repo: "o/r" };

// 2026-11-10: a team with 192 finished pieces of work showed its agent only the eight oldest open
// ones. The list took the 200 oldest rows, finished included, so new Ready work never made the cut.
test("finished work never pushes open work off the list", async () => {
  const db = d1();
  const work = seed(db);
  for (let i = 0; i < 250; i++)
    work(`done-${String(i).padStart(3, "0")}`, { status: "done", created: later(i) });
  work("new-todo", { created: later(1_000_000) });
  work("new-draft", { status: "draft", created: later(1_000_001) });
  const ids = (await list(db, "me", T0)).map((r) => r.task.id);
  assert.ok(ids.includes("new-todo"), "ready work newer than 200 finished ones is listed");
  assert.ok(ids.includes("new-draft"));
  // Still oldest first, as every reader expects.
  assert.equal(ids.at(-1), "new-draft");
});

test("hub scope filters work, holds and activity before counting", async () => {
  const db = d1();
  const work = seed(db);
  db.raw.exec(`INSERT INTO team (id, slug, name, created_by, created) VALUES
    ('ta', 'alpha', 'Alpha', 'me', '${T0}'), ('tb', 'beta', 'Beta', 'me', '${T0}');
    INSERT INTO membership (team_id, account_id, joined) VALUES
    ('ta', 'me', '${T0}'), ('tb', 'me', '${T0}');`);
  for (const id of ["personal", "alpha-task", "beta-task"]) work(id);
  db.raw.exec(`UPDATE work SET team_id = 'ta' WHERE id LIKE 'alpha-%';
    UPDATE work SET team_id = 'tb' WHERE id LIKE 'beta-%';`);
  const claim = db.raw.prepare(`INSERT INTO claim
    (work_id, account_id, agent_id, state, claimed_at, lease_until, updated)
    VALUES (?, 'other', ?, ?, ?, ?, ?)`);
  for (const team of ["alpha", "beta"])
    claim.run(`${team}-task`, `${team}-agent`, "claimed", T0, later(LEASE_MS), T0);
  const alpha = { kind: "team", id: "ta" };
  const beta = { kind: "team", id: "tb" };
  assert.deepEqual(
    (await list(db, "me", T0, alpha)).map((r) => r.task.id),
    ["alpha-task"],
  );
  assert.deepEqual(
    (await list(db, "me", T0, beta)).map((r) => r.task.id),
    ["beta-task"],
  );
  assert.deepEqual(
    (await list(db, "me", T0, { kind: "mine" })).map((r) => r.task.id),
    ["alpha-task", "beta-task", "personal"],
  );
  assert.deepEqual(
    (await working(db, "me", T0, alpha)).map((r) => r.work.id),
    ["alpha-task"],
  );

  const notice = db.raw.prepare(`INSERT INTO notification
    (account_id, kind, work_id, team_id, at) VALUES ('me', 'shared', ?, ?, ?)`);
  notice.run("alpha-task", "ta", T0);
  notice.run("beta-task", "tb", later(1));
  const env = { DB: db };
  assert.deepEqual(
    (await feed(env, "me", { scope: alpha })).map((r) => r.work_id),
    ["alpha-task"],
  );
  assert.equal(await unreadCount(env, "me", alpha), 1);
  await markRead(env, "me", undefined, alpha);
  assert.equal(await unreadCount(env, "me", alpha), 0);
  assert.equal(await unreadCount(env, "me", beta), 1, "reading Alpha leaves Beta unread");
});

test("two agents asking at once never get the same task", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  // SQLite here answers synchronously, so two calls cannot interleave on their own. Force the
  // worst ordering instead: B reads the queue, then A claims, then B tries to insert what it read.
  let raced = false;
  const racing = {
    prepare(q) {
      const p = db.prepare(q);
      if (!/NOT EXISTS \(SELECT 1 FROM claim/.test(q)) return p;
      return {
        bind: (...args) => ({
          all: async () => {
            const read = await p.bind(...args).all();
            if (!raced) {
              raced = true;
              assert.equal((await next(db, A, { at: T0 })).task.id, "t1");
            }
            return read;
          },
        }),
      };
    },
  };
  assert.equal(
    await next(racing, B, { at: T0 }),
    null,
    "B read t1 as free, and still did not get it",
  );
  assert.equal(raced, true);
  const [row] = await list(db, "me", T0);
  assert.equal(row.claim.agent_id, "agent-a");
});

test("the loser of a race moves on to the next task", async () => {
  const db = d1();
  const work = seed(db);
  work("t1", { created: T0 });
  work("t2", { created: later(1) });
  const a = await next(db, A, { at: T0 });
  const b = await next(db, B, { at: T0 });
  assert.equal(a.task.id, "t1");
  assert.equal(b.task.id, "t2");
});

test("an agent goes wide: asking again hands it the next task, never one it holds", async () => {
  // Several sessions in one worktree are one agent to the queue. Handing back what it holds gave
  // the second session the first one's task.
  const db = d1();
  const work = seed(db);
  work("t1", { created: T0 });
  work("t2", { created: later(1) });
  const first = await next(db, A, { at: T0 });
  const second = await next(db, A, { at: later(60_000) });
  assert.deepEqual([first.task.id, second.task.id], ["t1", "t2"]);
  assert.equal(second.resumed, false);
  assert.equal(await next(db, A, { at: later(60_001) }), null, "nothing left to hand out");
  const back = await take(db, "t1", A, { at: later(60_000) });
  assert.equal(back.resumed, true, "its work comes back by id");
  assert.equal(
    back.claim.lease_until,
    later(60_000 + LEASE_MS),
    "taking it again renews the lease",
  );
});

test("a lapsed lease stalls the task and keeps it locked", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  await next(db, A, { at: T0 });
  const after = later(LEASE_MS + 1);
  const [row] = await list(db, "me", after);
  assert.equal(row.state, "stalled");
  assert.equal(await next(db, B, { at: after }), null, "nobody else gets a stalled task");
  // The agent that took it can still pick it back up.
  const back = await take(db, "t1", A, { at: after });
  assert.equal(back.task.id, "t1");
  assert.equal(stateOf({ status: "ready" }, back.claim, after), "claimed");
});

test("routing follows the repo, and a task for no repo stays out of every checkout", async () => {
  const db = d1();
  const work = seed(db);
  work("here", { target: "o/r" });
  work("elsewhere", { target: "o/other" });
  work("nowhere", { target: "" });
  assert.equal((await next(db, A, { at: T0 })).task.id, "here");
  assert.equal(await next(db, B, { at: T0 }), null, "o/other and no-repo tasks are not for o/r");
  const loose = { account: "me", agent: "loose", repo: "" };
  assert.equal((await next(db, loose, { at: T0 })).task.id, "nowhere");
  const anyone = { account: "me", agent: "any", repo: "o/r" };
  assert.equal((await next(db, anyone, { at: T0, any: true })).task.id, "elsewhere");
});

test("take with a project hands out only that project's work, whatever its repo", async () => {
  const db = d1();
  const work = seed(db);
  db.raw.exec(`INSERT INTO project (id, created_by, title, created, updated) VALUES
      ('p', 'me', 'Billing', '${T0}', '${T0}'), ('sub', 'me', 'Invoices', '${T0}', '${T0}'),
      ('x', 'me', 'Site', '${T0}', '${T0}');
    UPDATE project SET parent_id = 'p' WHERE id = 'sub';`);
  const file = (id, project) =>
    db.raw
      .prepare(
        "INSERT INTO project_work (project_id, work_id, added_by, added) VALUES (?, ?, 'me', ?)",
      )
      .run(project, id, T0);
  work("outside", { target: "o/r" });
  work("other-repo", { target: "o/other", created: later(1) });
  file("other-repo", "sub");
  work("site", { target: "o/r" });
  file("site", "x");
  assert.equal((await next(db, A, { at: T0, project: "p" })).task.id, "other-repo");
  assert.equal(await next(db, A, { at: T0, project: "p" }), null, "nothing else is filed there");
});

test("take with a job hands out its work for this repo, and any repo's only when asked", async () => {
  const db = d1();
  const work = seed(db);
  db.raw.exec(`INSERT INTO job (id, created_by, title, created, updated) VALUES
    ('j', 'me', 'Launch invoicing', '${T0}', '${T0}')`);
  const add = (id) =>
    db.raw
      .prepare("INSERT INTO job_work (work_id, job_id, added_by, added) VALUES (?, 'j', 'me', ?)")
      .run(id, T0);
  work("outside", { target: "o/r" });
  work("other-repo", { target: "o/other", created: later(1) });
  work("here", { target: "o/r", created: later(2) });
  add("other-repo");
  add("here");
  assert.equal((await next(db, A, { at: T0, job: "j" })).task.id, "here");
  assert.equal(await next(db, A, { at: T0, job: "j" }), null, "the rest is another repo's");
  assert.equal((await next(db, A, { at: T0, job: "j", any: true })).task.id, "other-repo");
});

test("progress renews the lease only for the agent holding the task", async () => {
  const db = d1();
  seed(db)("t1");
  await next(db, A, { at: T0 });
  const r = await renew(db, "t1", A, { at: later(5_000), note: "migrating schema, 2/5" });
  assert.equal(r.note, "migrating schema, 2/5");
  assert.equal(r.lease_until, later(5_000 + LEASE_MS));
  assert.equal(await renew(db, "t1", B, { at: later(5_000), note: "mine now" }), null);
  // A progress call with no note keeps the last line rather than blanking it.
  assert.equal(
    (await renew(db, "t1", A, { at: later(6_000), note: null })).note,
    "migrating schema, 2/5",
  );
});

test("a task can hand in evidence against each line it was asked for", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  await next(db, A, { at: T0 });
  const done = await handIn(db, "t1", A, {
    at: T0,
    note: "done",
    evidence: "",
    checks: [
      {
        check: "the sixth is refused with 429",
        ran: "$ for i in 1..6 → 200 200 200 200 200 429",
        cmd: "./scripts/burst.sh",
        exit: 0,
        ok: true,
      },
      {
        check: "the refusal says when to try again",
        ran: "$ curl -si … → Retry-After: 60",
        cmd: "curl -si localhost:3001/v1/accounts",
        exit: 0,
        ok: true,
      },
    ],
  });
  assert.equal(done.error, undefined);
  // A run's output is not kept (2026-11-07): the run decided the check, and nobody read its output
  // after it. Its line and whether it held are.
  assert.deepEqual(JSON.parse(done.claim.checks), [
    {
      check: "the sixth is refused with 429",
      ran: "",
      cmd: "./scripts/burst.sh",
      exit: 0,
      ok: true,
    },
    {
      check: "the refusal says when to try again",
      ran: "",
      cmd: "curl -si localhost:3001/v1/accounts",
      exit: 0,
      ok: true,
    },
  ]);
  // `evidence` is filled from them, so every surface that reads the block of text — the CLI, the
  // handed-in row — keeps working without knowing this column exists.
  assert.match(done.claim.evidence, /✓ the sixth is refused with 429\./);
  assert.match(done.claim.evidence, /✓ the refusal says when to try again\./);
});

test("a check with nothing behind it is not evidence either", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  await next(db, A, { at: T0 });
  const fin = (checks) => handIn(db, "t1", A, { at: T0, note: "done", evidence: "", checks });
  assert.match((await fin([{ check: "it works", ran: "" }])).error, /what you ran/i);
  assert.match(
    (await fin([{ check: "", ran: "npm test → 285 pass, 0 fail" }])).error,
    /needs `check`/i,
  );
  assert.match((await fin([{ check: "it works", ran: "yes" }])).error, /what you ran/i);
  assert.equal(await stateIn(db, "t1"), "claimed", "a refused hand-in leaves it held");
});

test("a check a runner executed answers for itself, however short its output", async () => {
  // The length rule exists to catch a sentence standing in for output. `test -f` prints nothing at
  // all and is the strongest evidence on offer, so a run that happened is exempt from it.
  //
  // A command the agent PASTED is not a run that happened. These two are the same string and prove
  // completely different things, and only `cmd` tells them apart, so the pasted one is refused and
  // told to say so properly.
  assert.match(
    checksProblem([{ check: "it builds", ran: "$ test -f dist/app.js" }]) || "",
    /Run it or show it/,
    "pasting a command is still the agent typing",
  );
  assert.match(
    checksProblem([{ check: "it builds", ran: "ok" }]) || "",
    /what you ran and what came back/,
    "prose still has to look like evidence",
  );
  assert.equal(
    checksProblem([
      {
        check: "it builds",
        ran: "$ test -f dist/app.js\n(no output; exited 0)",
        cmd: "test -f dist/app.js",
        exit: 0,
        ok: true,
      },
    ]),
    null,
  );

  // A command that never ran carries exit: null, and is still a check that does not hold.
  assert.match(
    checksProblem([
      { check: "tests pass", ran: "timed out", cmd: "npm test", exit: null, ok: false },
    ]) || "",
    /did not hold/,
  );
  assert.match(
    checksProblem([
      { check: "tests pass", ran: "$ npm test\n1 failing", cmd: "npm test", exit: 1, ok: false },
    ]) || "",
    /a check that failed is not a check that passed/,
  );
});

test("a hand-in records whether each check held, in plain words, and keeps no terminal output", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  await next(db, A, { at: T0 });
  const checks = [
    {
      check: "the suite is green",
      ran: "$ npm test\n42 passing",
      cmd: "npm test",
      exit: 0,
      ok: true,
    },
    {
      check: "the badge reads 3",
      ran: "opened the hub by hand, it reads 3 — http://localhost/v1/shots/ab12cd34",
    },
  ];
  const done = await handIn(db, "t1", A, { at: T0, note: "done", evidence: "", checks });
  assert.equal("error" in done, false, done.error);

  const kept = JSON.parse(done.claim.checks);
  assert.equal(kept[0].cmd, "npm test");
  assert.equal(kept[0].exit, 0);
  assert.equal(kept[0].ok, true);
  // The one nobody ran keeps its shape: no command, so nothing to say about a run.
  assert.equal("cmd" in kept[1], false);

  assert.equal(kept[0].ran, "", "what npm printed is not kept");
  // The flattened block is what people read: a tick and the line, never the command or its output.
  assert.equal(done.claim.evidence.split("\n\n")[0], "✓ the suite is green.");
  assert.doesNotMatch(done.claim.evidence, /npm test|42 passing|exited/);
  // A picture is the evidence a person opens, so a shown check keeps its line.
  assert.match(flatten(checks), /the badge reads 3\.\nopened the hub by hand/);
  assert.equal(
    flatten([{ check: "x", ran: "", cmd: "false", exit: 1, ok: false, says: "It failed." }]),
    "✗ x. It failed.",
  );
  assert.equal(proofText(done.claim.checks), done.claim.evidence, "rebuilt the same from storage");
  assert.equal(proofText(""), "");
  assert.equal(proofText("not json"), "");
});

test("a hand-in kept as a proof says whether an agent made it, so the hub never says You", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  work("t2", { target: "" });
  const ran = [{ check: "it builds", ran: "", cmd: "npm run build", exit: 0, ok: true }];
  await take(db, "t1", A, { at: T0 });
  await handIn(db, "t1", A, { at: T0, note: "built", evidence: "", checks: ran });
  await complete(db, "t1", { account: "me", at: T0 });
  // A hold taken in the browser is a person's, and stays one.
  const me = { account: "me", agent: "person-me", repo: "" };
  await take(db, "t2", me, { at: T0 });
  await handIn(db, "t2", me, {
    at: T0,
    note: "checked by hand",
    evidence: "looked at it: http://localhost/v1/shots/ab12cd34",
    person: true,
  });
  await complete(db, "t2", { account: "me", at: T0 });
  const agent = (id) => db.raw.prepare("SELECT agent FROM proof WHERE work_id = ?").get(id)?.agent;
  assert.equal(agent("t1"), 1);
  assert.equal(agent("t2"), 0);
});

test("a finished hand-in keeps the link to its change, and only a link a person can open is shown", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  const ran = [{ check: "it builds", ran: "", cmd: "npm run build", exit: 0, ok: true }];
  const pr = "https://github.com/acme/shop/pull/12";
  await take(db, "t1", A, { at: T0 });
  await handIn(db, "t1", A, { at: T0, note: "built", evidence: "", checks: ran, pr });
  await complete(db, "t1", { account: "me", at: T0 });
  // The claim that carried it is gone; the proof keeps it.
  assert.equal(db.raw.prepare("SELECT pr FROM proof WHERE work_id = 't1'").get().pr, pr);
  assert.equal(changeLink(pr), pr);
  assert.equal(changeLink("3f9a2c1d"), "", "a bare hash is nothing to click");
  assert.equal(changeLink("javascript:alert(1)"), "");
  assert.equal(changeLink(""), "");
});

test("work goes into its repo's app or a new one, and work with no repo into none (0082)", async () => {
  const db = d1();
  const work = seed(db);
  db.raw.exec(`INSERT INTO team (id, slug, name, created_by, created) VALUES ('tg', 'tg', 'T', 'me', '${T0}');
    INSERT INTO membership (team_id, account_id, joined) VALUES ('tg', 'me', '${T0}');
    INSERT INTO project (id, created_by, team_id, title, created, updated, repo)
      VALUES ('shop', 'me', 'tg', 'Shop', '${T0}', '${T0}', 'github.com/acme/shop');`);
  const project = (id) => db.raw.prepare("SELECT * FROM project WHERE id = ?").get(id);
  const file = (id, target, team = "tg") => {
    work(id, { target });
    db.raw.prepare("UPDATE work SET team_id = ? WHERE id = ?").run(team, id);
    return fileWork(db, { id, team_id: team, account_id: "me", target }, { by: "me", at: T0 });
  };

  assert.equal(await file("w1", "acme/shop"), "shop", "a repo a project lists goes there");
  const made = await file("w2", "acme/ios");
  const ios = project(made);
  assert.equal(ios.auto, "repo", "a repo nobody lists gets a project, marked as made by Passalong");
  assert.equal(ios.title, "ios");
  assert.equal(ios.repo, "acme/ios");
  assert.equal(await file("w3", "acme/ios"), made, "and the next piece from it joins that project");

  assert.equal(await file("w4", ""), "", "work with no repo is in no app, and no General is made");
  db.raw.exec(`INSERT INTO project (id, created_by, team_id, title, auto, created, updated)
    VALUES ('gen', 'me', 'tg', 'General', 'default', '${T0}', '${T0}');`);
  assert.equal(await file("w5", ""), "", "nor does an empty General take it");
  db.raw.exec(`INSERT INTO document (id, project_id, name, body, updated_by, created, updated)
    VALUES ('gd', 'gen', 'README', 'How we work', 'me', '${T0}', '${T0}');`);
  assert.equal(await file("w8", ""), "gen", "one with documents does, so agents still get them");
  assert.equal(await file("w6", "", ""), "", "a person's own work with no repo stays out");
  assert.equal(
    await fileWork(
      db,
      { id: "w1", team_id: "tg", account_id: "me", target: "acme/web" },
      { by: "me", at: T0 },
    ),
    "",
    "work already in a project is left",
  );

  db.raw.exec(`INSERT INTO project (id, created_by, team_id, title, created, updated, repo)
    VALUES ('dup', 'me', 'tg', 'Dup', '${T0}', '${T0}', 'acme/ios');`);
  assert.equal(await file("w7", "acme/ios"), "", "a repo two projects list is a person's call");
});

test("the minute check files open work that is in no project, and leaves done work", async () => {
  const db = d1();
  const work = seed(db);
  db.raw.exec(
    `INSERT INTO team (id, slug, name, created_by, created) VALUES ('tf', 'tf', 'T', 'me', '${T0}');`,
  );
  work("o1", { target: "acme/web" });
  work("o2", { target: "" });
  db.raw.exec("UPDATE work SET team_id = 'tf' WHERE id IN ('o1', 'o2')");
  work("d1", { target: "acme/web" });
  db.raw.exec("UPDATE work SET status = 'done', outcome = 'finished' WHERE id = 'd1'");
  work("dr", { target: "acme/web" });
  db.raw.exec("UPDATE work SET team_id = 'tf', status = 'draft' WHERE id = 'dr'");
  assert.equal(await fileUnfiled(db, T0), 1);
  const where = (id) =>
    db.raw
      .prepare(
        "SELECT p.title FROM project_work pw JOIN project p ON p.id = pw.project_id WHERE pw.work_id = ?",
      )
      .get(id)?.title;
  assert.equal(where("o1"), "web");
  assert.equal(where("o2"), undefined, "no repo, so no app");
  assert.equal(where("d1"), undefined, "finished work is history: not filed");
  assert.equal(where("dr"), undefined, "a draft reaches nobody, so no project lists it yet");
  assert.equal(await fileUnfiled(db, T0), 0, "and nothing twice");
});

test("a project built from several repos takes work from any of them (0081)", async () => {
  const db = d1();
  const work = seed(db);
  db.raw.exec(`INSERT INTO team (id, slug, name, created_by, created) VALUES ('tr', 'tr', 'T', 'me', '${T0}');
    INSERT INTO membership (team_id, account_id, joined) VALUES ('tr', 'me', '${T0}');
    INSERT INTO project (id, created_by, team_id, title, created, updated, repo)
      VALUES ('app', 'me', 'tr', 'Acme app', '${T0}', '${T0}', 'github.com/acme/web');
    INSERT INTO project_repo (project_id, repo, added_by, added)
      VALUES ('app', 'github.com/acme/api', 'me', '${T0}'), ('app', 'acme/ios', 'me', '${T0}');`);
  assert.deepEqual(await reposOf(db, { id: "app", repo: "github.com/acme/web" }), [
    "github.com/acme/web",
    "github.com/acme/api",
    "acme/ios",
  ]);
  for (const [id, target] of [
    ["w1", "acme/web"],
    ["w2", "acme/api"],
    ["w3", "acme/ios"],
  ]) {
    work(id, { target });
    db.raw.prepare("UPDATE work SET team_id = 'tr' WHERE id = ?").run(id);
    assert.equal(
      await fileByRepo(db, { id, team_id: "tr", account_id: "me", target }, { by: "me", at: T0 }),
      "app",
      target,
    );
  }
  // A repo two projects list is a person's call: neither takes it.
  db.raw.exec(`INSERT INTO project (id, created_by, team_id, title, created, updated, repo)
    VALUES ('other', 'me', 'tr', 'Other', '${T0}', '${T0}', 'acme/api');`);
  assert.equal(await projectForRepo(db, { team: "tr", account: "me", repo: "acme/api" }), "");
});

test("a repo's work goes into the one project with that repo, in the same space", async () => {
  assert.equal(repoKey("github.com/acme/billing"), "acme/billing", "setup's example form");
  assert.equal(repoKey("https://github.com/acme/billing.git"), "acme/billing");
  assert.equal(repoKey("acme/billing"), "acme/billing");
  const db = d1();
  const work = seed(db);
  db.raw.exec(`INSERT INTO team (id, slug, name, created_by, created) VALUES ('tw', 'tw', 'T', 'me', '${T0}');
    INSERT INTO membership (team_id, account_id, joined) VALUES ('tw', 'me', '${T0}');
    INSERT INTO project (id, created_by, team_id, title, created, updated, repo)
      VALUES ('shop', 'me', 'tw', 'Shop', '${T0}', '${T0}', 'github.com/acme/shop'),
             ('other', 'me', 'tw', 'Other', '${T0}', '${T0}', 'acme/other'),
             ('mine', 'me', '', 'Mine', '${T0}', '${T0}', 'acme/shop');`);
  const inProject = (id) =>
    db.raw.prepare("SELECT project_id FROM project_work WHERE work_id = ?").get(id)?.project_id;

  // Written in the shop's repo, in the team: filed in the team's Shop, never the personal one.
  work("w1", { target: "acme/shop" });
  db.raw.prepare("UPDATE work SET team_id = 'tw' WHERE id = 'w1'").run();
  const w1 = { id: "w1", team_id: "tw", account_id: "me", target: "acme/shop" };
  assert.equal(await fileByRepo(db, w1, { by: "me", at: T0 }), "shop");
  assert.equal(inProject("w1"), "shop");
  // Personal work goes in the personal project with that repo.
  work("w2", { target: "acme/shop" });
  const w2 = { id: "w2", team_id: "", account_id: "me", target: "acme/shop" };
  assert.equal(await fileByRepo(db, w2, { by: "me", at: T0 }), "mine");
  // No repo, or a repo no project has: left alone.
  work("w3", { target: "" });
  assert.equal(await fileByRepo(db, { ...w1, id: "w3", target: "" }, { by: "me", at: T0 }), "");

  // A project somebody chose is kept.
  work("w4", { target: "acme/shop" });
  db.raw.prepare("UPDATE work SET team_id = 'tw' WHERE id = 'w4'").run();
  db.raw
    .prepare(
      "INSERT INTO project_work (project_id, work_id, added_by, added) VALUES ('other', 'w4', 'me', ?)",
    )
    .run(T0);
  assert.equal(await fileByRepo(db, { ...w1, id: "w4" }, { by: "me", at: T0 }), "");
  assert.equal(inProject("w4"), "other");

  // Two projects with the same repo: which one is a person's call.
  db.raw.exec(`INSERT INTO project (id, created_by, team_id, title, created, updated, repo)
    VALUES ('shop2', 'me', 'tw', 'Shop again', '${T0}', '${T0}', 'acme/shop')`);
  assert.equal(await projectForRepo(db, { team: "tw", account: "me", repo: "acme/shop" }), "");
});

test("setting a project's repo gathers the open work already written there", async () => {
  const db = d1();
  const work = seed(db);
  db.raw.exec(`INSERT INTO team (id, slug, name, created_by, created) VALUES ('tw', 'tw', 'T', 'me', '${T0}');
    INSERT INTO membership (team_id, account_id, joined) VALUES ('tw', 'me', '${T0}');
    INSERT INTO project (id, created_by, team_id, title, created, updated, repo)
      VALUES ('shop', 'me', 'tw', 'Shop', '${T0}', '${T0}', 'github.com/acme/shop');`);
  work("open", { target: "acme/shop" });
  work("closed", { target: "acme/shop", status: "done" });
  work("elsewhere", { target: "acme/blog" });
  db.raw.exec("UPDATE work SET team_id = 'tw'");
  const project = { id: "shop", team_id: "tw", created_by: "me", repo: "github.com/acme/shop" };
  assert.equal(await gatherRepoWork(db, project, { by: "me", at: T0 }), 1);
  const ids = db.raw.prepare("SELECT work_id FROM project_work WHERE project_id = 'shop'").all();
  assert.deepEqual(
    ids.map((r) => r.work_id),
    ["open"],
    "not finished work, not another repo's",
  );
  assert.equal(await gatherRepoWork(db, project, { by: "me", at: T0 }), 0, "twice adds nothing");
});

test("a stale agent cannot hand in over the card it used to hold", async () => {
  // ABA. `agent_id` is minted per worktree and deliberately stable, so it cannot tell the claim
  // before a release from the claim after one: the same agent takes a task, a person releases it,
  // the same agent takes it again, and a hand-in still in flight from the first claim satisfies
  // the old guard on the second. The generation number is what tells them apart.
  const db = d1();
  const work = seed(db);
  work("t1");

  const first = await next(db, A, { at: T0 });
  const was = first.claim.fence;
  assert.ok(was >= 1, "a fresh claim carries a generation");

  await release(db, "t1", { account: "me", at: T0 });
  const again = await next(db, A, { at: T0 });
  assert.equal(again.claim.work_id, "t1", "the same agent takes it again");
  assert.ok(again.claim.fence > was, `${again.claim.fence} should be past ${was}`);

  // The hand-in the first claim would have sent. Same agent, same account, same task.
  const stale = await handIn(db, "t1", A, {
    at: T0,
    note: "done",
    evidence: PROOF,
    fence: was,
  });
  assert.equal(stale.status, 409);
  assert.match(stale.error, /released and taken again/);
  assert.equal(await stateIn(db, "t1"), "claimed", "the live claim is untouched");

  // The number it holds now works.
  const good = await handIn(db, "t1", A, {
    at: T0,
    note: "done",
    evidence: PROOF,
    fence: again.claim.fence,
  });
  assert.equal("error" in good, false, good.error);
  assert.equal(good.claim.state, "review", "handed in, for complete() to finish");
});

test("the counter outlives the claim, and only ever counts up", async () => {
  // It lives in its own table for this reason: the claim row is deleted on release, on pass and on
  // approve, and a number that went back to zero with it would not be a fence at all.
  const db = d1();
  const work = seed(db);
  work("t1");
  const seen = [];
  for (let i = 0; i < 3; i++) {
    const got = await next(db, A, { at: T0 });
    seen.push(got.claim.fence);
    await release(db, "t1", { account: "me", at: T0 });
  }
  assert.deepEqual(
    seen,
    [...seen].sort((x, y) => x - y),
    "the generations come back in order",
  );
  assert.equal(new Set(seen).size, seen.length, "no generation is handed out twice");
});

test("resuming a claim keeps its generation, and progress renews with it", async () => {
  // A restarted session in the same worktree takes its card back. That is the same claim, so its
  // number must not move — the worktree still holds what it was given.
  const db = d1();
  const work = seed(db);
  work("t1");
  const first = await next(db, A, { at: T0 });
  const resumed = await take(db, "t1", A, { at: T0 });
  assert.equal(resumed.resumed, true);
  assert.equal(resumed.claim.fence, first.claim.fence);

  assert.ok(await renew(db, "t1", A, { at: T0, note: "still here", fence: first.claim.fence }));
  assert.equal(
    await renew(db, "t1", A, { at: T0, note: "stale", fence: first.claim.fence + 1 }),
    null,
    "a number that is not the current one renews nothing",
  );
});

test("a client too old to send a generation still works", async () => {
  // An agent on a CLI from before the migration has no number to send. Refusing it would break
  // every session mid-task on the day this shipped, so it is checked when present and not before.
  const db = d1();
  const work = seed(db);
  work("t1");
  await next(db, A, { at: T0 });
  assert.ok(await renew(db, "t1", A, { at: T0, note: "no number" }));
  const done = await handIn(db, "t1", A, { at: T0, note: "done", evidence: PROOF });
  assert.equal("error" in done, false, done.error);
});

test("a stale agent cannot pass back work somebody else is doing", async () => {
  const db = d1();
  const work = seed(db);
  work("h1", { target: "" });
  // Work sent to someone is not released by its author the way a task is — it is passed back. Same shape:
  // the claim goes away and the same agent can take it again, which is where ABA lives.
  const first = await take(db, "h1", B, { at: T0 });
  await pass(db, "h1", B, { at: T0, why: "wrong repo", fence: first.claim.fence });
  const second = await take(db, "h1", B, { at: T0 });
  assert.equal(second.resumed, false, "the claim went away, so this is a new one");
  assert.ok(second.claim.fence > first.claim.fence);

  const stale = await pass(db, "h1", B, { at: T0, why: "not mine", fence: first.claim.fence });
  assert.equal(stale.status, 409);
  assert.match(stale.error, /released and taken again/);
  const live = await db.prepare("SELECT agent_id FROM claim WHERE work_id = ?").bind("h1").first();
  assert.equal(live?.agent_id, "agent-b", "the live claim is still there");
});

test("work that has gone quiet can be found without a person looking at it", async () => {
  // `stalled` is derived on read and never stored, so until this existed nothing could tell
  // anybody: the state came into being when someone opened the hub, and a card sat held until its
  // author happened to look. This is the read that happens on a clock instead.
  const db = d1();
  const work = seed(db);
  work("t1");
  work("t2");

  const first = await next(db, A, { at: T0 });
  assert.equal(first.task.id, "t1");
  const after = later(LEASE_MS + 1);

  assert.deepEqual(await stalled(db, T0), [], "a live lease is not quiet");
  const quiet = await stalled(db, after);
  assert.equal(quiet.length, 1);
  assert.equal(quiet[0].work_id, "t1");
  assert.equal(quiet[0].author, "me", "the author is who can release it");
  assert.equal(quiet[0].title, "task t1");

  // The last thing it said travels with it: that is what somebody deciding whether to release it
  // actually wants in front of them.
  await renew(db, "t1", A, { at: T0, note: "migrating schema, 2 of 5" });
  const said = await stalled(db, later(LEASE_MS * 2));
  assert.equal(said[0].note, "migrating schema, 2 of 5");

  // A hand-in is waiting on a person, not gone quiet. Its lease lapsing means nothing.
  await handIn(db, "t1", A, { at: T0, note: "done", evidence: PROOF });
  assert.deepEqual(await stalled(db, later(LEASE_MS * 3)), [], "review is not silence");
});

test("a card that has gone quiet is announced once, not on every tick", async () => {
  // Without the window every run returns everything still quiet, and notify() refreshes a repeat's
  // timestamp — so on an hourly cron a card nobody had got to would climb back up the feed every
  // hour, which is how somebody learns to ignore the feed.
  const db = d1();
  const work = seed(db);
  work("t1");
  const held = await next(db, A, { at: T0 });
  const lapsed = Date.parse(held.claim.lease_until);
  const hour = 60 * 60 * 1000;
  const stamp = (ms) => new Date(ms).toISOString();
  const window = (now) => stalled(db, stamp(now), stamp(now - 90 * 60 * 1000));

  // The tick it goes quiet in.
  assert.equal(
    (await window(lapsed + 60_000)).length,
    1,
    "the run it crosses into silence says so",
  );

  // That tick not running — a deploy, an outage — is what the overlap is for: the next one still
  // finds it, because the window reaches back further than the gap between runs.
  assert.equal((await window(lapsed + hour)).length, 1, "a missed tick is covered by the next");

  // After that it is old news, and saying it again is what makes a feed worth ignoring.
  for (const n of [2, 3, 24])
    assert.deepEqual(
      await window(lapsed + n * hour),
      [],
      `still quiet ${n} hours later, and already said once`,
    );

  // Coming back and going quiet again is a second thing happening, and worth a second line.
  const back = stamp(lapsed + 24 * hour);
  assert.ok(await renew(db, "t1", A, { at: back, note: "picked it up again" }));
  const quietAgain = Date.parse(back) + LEASE_MS;
  const again = await window(quietAgain + 60_000);
  assert.equal(again.length, 1, "it went quiet a second time");
  assert.equal(again[0].note, "picked it up again");
  assert.deepEqual(await window(quietAgain + 2 * hour), [], "and is old news again after that");
});

test("only the author takes it back, and only what somebody is holding", async () => {
  const db = d1();
  const work = seed(db);
  work("h1", { target: "" });

  assert.equal((await release(db, "h1", { account: "me", at: T0 })).status, 409, "nobody holds it");
  const mark = { account: "me", agent: "agent-mark", repo: "o/one" };
  await take(db, "h1", mark, { at: T0 });
  assert.equal(
    (await release(db, "h1", { account: "someone-else", at: T0 })).status,
    404,
    "not yours to take back",
  );
  assert.equal((await release(db, "h1", { account: "me", at: T0 })).claimant, "me");
});

// The PR template's Risk: the one part of it a hand-in had no place for. Kept on the claim for the
// reviewer, one line, and optional — never invented when it was not sent.
test("a hand-in can say what it could break", async () => {
  const db = d1();
  const work = seed(db);
  work("h1", { target: "" });
  work("t1");
  const mark = { account: "me", agent: "agent-mark", repo: "o/one" };
  await take(db, "h1", mark, { at: T0 });
  const risky = "changes the shared date helper every report uses";
  const h = await handIn(db, "h1", mark, { at: T0, note: "", evidence: PROOF, risk: risky });
  assert.equal(h.claim.risk, risky);

  await next(db, A, { at: T0 });
  const t = await handIn(db, "t1", A, { at: T0, note: "done", evidence: PROOF });
  assert.equal(t.claim.risk, "", "not sent is empty, not a default");
  assert.equal((await db.prepare("SELECT risk FROM claim WHERE work_id = 't1'").first()).risk, "");
});

test("releasing work writes where it was left", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  const C = { account: "me", agent: "agent-c", repo: "o/r", host: "laptop", worktree: "/src/app" };
  await next(db, C, { at: T0 });
  await renew(db, "t1", C, { at: T0, note: "schema done, routes next" });
  const back = await release(db, "t1", { account: "me", at: T0 });
  assert.equal(back.claimant, "me");
  const md = (await db.prepare("SELECT markdown FROM work WHERE id = ?").bind("t1").first())
    .markdown;
  for (const part of [/Review notes/, /schema done, routes next/]) assert.match(md, part);
  // Never whose machine it was on: the document travels further than the team.
  assert.doesNotMatch(md, /laptop/);
});

test("a hand-in answers line by line, each check with what was run for it", async () => {
  // A task has had this since migration 0028. Work sent to someone answered
  // with a boolean and a paragraph, so the expectation was a list and the response was prose. An
  // agent that had read a piece of work and done the work had no shape to fill and no way to tell when it
  // was finished, and improvised: a second published work titled "Hand-in evidence: …", or `pass`
  // with a note. Same field, same column, same rule.
  const db = d1();
  const work = seed(db);
  work("h1", { target: "" });
  const mark = { account: "me", agent: "agent-mark", repo: "o/r" };
  await take(db, "h1", mark, { at: T0 });

  const checks = [
    {
      check: "the sixth request is refused with 429",
      ran: "$ curl -si … → HTTP/1.1 429",
      cmd: "./scripts/burst.sh",
      exit: 0,
      ok: true,
    },
    {
      check: "the retry header names a wait",
      ran: "$ curl -sI … | grep -i retry-after\nRetry-After: 60",
      cmd: "curl -sI localhost:3001/v1/accounts",
      exit: 0,
      ok: true,
    },
  ];
  const done = await handIn(db, "h1", mark, { at: T0, note: "both hold", evidence: "", checks });
  assert.equal("error" in done, false, done.error);

  const kept = JSON.parse(done.claim.checks);
  assert.equal(kept.length, 2);
  assert.equal(kept[0].check, "the sixth request is refused with 429");
  assert.equal(kept[1].cmd, "curl -sI localhost:3001/v1/accounts", "a run check keeps its command");
  assert.equal(kept[1].exit, 0);

  // The flattened block people read is filled from them, in plain words.
  assert.match(done.claim.evidence, /✓ the sixth request is refused with 429\./);
  assert.match(done.claim.evidence, /✓ the retry header names a wait\./);
  assert.doesNotMatch(done.claim.evidence, /curl|Retry-After: 60/);
});

test("checks on any piece of work are held to the same rule", async () => {
  const db = d1();
  const work = seed(db);
  work("h1", { target: "" });
  const mark = { account: "me", agent: "agent-mark", repo: "o/r" };
  await take(db, "h1", mark, { at: T0 });

  // "it works" under a Verification line is the same claim it always was, filed more neatly.
  const weak = await handIn(db, "h1", mark, {
    at: T0,
    note: "done",
    evidence: "",
    checks: [{ check: "the badge reads 3", ran: "it works" }],
  });
  assert.equal(weak.status, 400);
  assert.match(weak.error, /what you ran and what came back/);
  // The claim's own column, not stateIn(): that reads a task's board position from the work's
  // status, and sent work has no such column.
  const still = await db.prepare("SELECT state FROM claim WHERE work_id = ?").bind("h1").first();
  assert.equal(still.state, "claimed", "a refused hand-in leaves it held");

  // And a check whose command did not hold is not a check that passed.
  const failed = await handIn(db, "h1", mark, {
    at: T0,
    note: "done",
    evidence: "",
    checks: [
      { check: "tests pass", ran: "$ npm test\n1 failing", cmd: "npm test", exit: 1, ok: false },
    ],
  });
  assert.equal(failed.status, 400);
  assert.match(failed.error, /did not hold/);
});

test("a piece of work left in Draft a day is returned once, in the run it crosses", async () => {
  const db = d1();
  const work = seed(db);
  const day = new Date(Date.parse(T0) - DRAFT_NUDGE_MS);
  const at = (ms) => new Date(day.getTime() + ms).toISOString();
  work("forgot", { status: "draft", created: at(-60_000) });
  work("ready", { created: at(-60_000) });
  work("note", { status: "draft", created: at(-60_000) });
  work("shared", { created: at(-60_000) });
  work("fresh", { status: "draft", created: at(60_000) });
  work("older", { status: "draft", created: at(-3 * 60 * 60 * 1000) });

  const window = await staleDrafts(db, day.toISOString(), at(-90 * 60 * 1000));
  assert.deepEqual(
    window.map((g) => g.id),
    ["forgot", "note"],
    "only drafts, of any kind, that crossed a day inside the window",
  );
});

test("a sent work nothing happened to is found each day by the clock; one in play is not", async () => {
  // It stays Ready and a person is told. It used to go back to Draft, where it reached nobody.
  const db = d1();
  const work = seed(db);
  const old = new Date(Date.parse(T0) - UNTAKEN_MS - 60_000).toISOString();
  const sent = (id, over = {}) => {
    work(id, { target: "", created: old, ...over });
    db.raw
      .prepare("UPDATE work SET updated = ?, to_account_id = ? WHERE id = ?")
      .run(old, "other", id);
  };

  sent("untouched");
  sent("pulled");
  sent("passed");
  sent("held");
  sent("judged");
  sent("nobodys"); // addressed to no one at all
  db.raw.prepare("UPDATE work SET to_account_id = '' WHERE id = 'nobodys'").run();
  sent("backlog"); // for the whole team: a backlog, not something sent to anyone
  db.raw.prepare("UPDATE work SET to_account_id = '', team_id = 't' WHERE id = 'backlog'").run();

  db.raw
    .prepare("INSERT INTO pull (work_id, account_id, via, at) VALUES (?, ?, 'cli', ?)")
    .run("pulled", "other", T0);
  db.raw
    .prepare(
      "INSERT INTO task_event (work_id, kind, account_id, body, at) VALUES (?, 'passed', ?, 'not mine', ?)",
    )
    .run("passed", "other", T0);
  db.raw
    .prepare(
      `INSERT INTO claim (work_id, account_id, agent_id, state, claimed_at, lease_until, updated)
       VALUES (?, 'other', 'agent-other', 'claimed', ?, ?, ?)`,
    )
    .run("held", T0, T0, T0);
  db.raw
    .prepare("INSERT INTO proof (work_id, account_id, ok, note, at) VALUES (?, ?, 1, '', ?)")
    .run("judged", "other", T0);

  const HOUR = 60 * 60 * 1000;
  const left = await untaken(db, T0, HOUR);
  assert.deepEqual(
    left.map((g) => g.id).sort(),
    ["untouched"],
    "only the one nobody pulled, passed, took or judged — the rest are conversations in progress",
  );
  assert.equal(left[0].to, "other", "and it knows who it was for");
  assert.equal(left[0].title, "task untouched", "and what it is called, for the mail");

  // Again the next day at the same hour, and not in between: a daily reminder, not an hourly one.
  const day = (n, extra = 0) => new Date(Date.parse(T0) + n * DAY_MS + extra).toISOString();
  assert.deepEqual(
    (await untaken(db, day(1), HOUR)).map((g) => g.id),
    ["untouched"],
    "next day",
  );
  assert.deepEqual(await untaken(db, day(0, 2 * HOUR), HOUR), [], "not two hours later");
  assert.deepEqual(await untaken(db, day(5), HOUR), await untaken(db, day(1), HOUR), "every day");
  const status = db.raw.prepare("SELECT status FROM work WHERE id = 'untouched'").get();
  assert.equal(status.status, "ready", "and it is still Ready, not shelved");
});

test("work nobody took is mailed once a day, all of it together, and only what is still left", async () => {
  // It used to be mailed piece by piece from whichever hourly run found it, so four pieces were
  // four mails at four hours of the night. Now the notices pile up unmailed and one mail lists them.
  const db = d1();
  const work = seed(db);
  db.raw.prepare("UPDATE account SET email = ? WHERE id = 'me'").run("me@example.test");
  const old = new Date(Date.parse(T0) - UNTAKEN_MS - 60_000).toISOString();
  const sent = (id) => {
    work(id, { target: "", created: old });
    db.raw
      .prepare("UPDATE work SET updated = ?, to_account_id = 'other' WHERE id = ?")
      .run(old, id);
  };
  const told = (to, id, emailed = "") =>
    db.raw
      .prepare(
        `INSERT INTO notification (account_id, kind, work_id, actor_id, team_id, at, emailed_at)
         VALUES (?, 'untaken', ?, '', '', ?, ?)`,
      )
      .run(to, id, T0, emailed);

  for (const id of ["first", "second", "moved", "mailed", "noaddress"]) sent(id);
  told("me", "first");
  told("me", "second");
  told("me", "moved");
  told("me", "mailed", T0); // mailed before this change, or yesterday
  told("other", "noaddress"); // 'other' has no email
  db.raw
    .prepare(
      `INSERT INTO claim (work_id, account_id, agent_id, state, claimed_at, lease_until, updated)
       VALUES ('moved', 'other', 'agent-other', 'claimed', ?, ?, ?)`,
    )
    .run(T0, T0, T0);

  const due = await untakenToMail(db);
  assert.equal(
    due.length,
    1,
    "one mail, for the one person with an address and something unmailed",
  );
  assert.equal(due[0].email, "me@example.test");
  assert.deepEqual(
    due[0].work.map((w) => w.id).sort(),
    ["first", "second"],
    "every unmailed piece still left behind; not the one somebody took since, nor one already mailed",
  );
  assert.equal(due[0].work[0].title.startsWith("task "), true, "by name, for the mail");

  await markMailed(
    db,
    due[0].work.map((w) => w.notification),
    T0,
  );
  assert.deepEqual(await untakenToMail(db), [], "and once mailed, not again the next morning");
  const moved = db.raw.prepare("SELECT emailed_at FROM notification WHERE work_id = 'moved'").get();
  assert.equal(moved.emailed_at, "", "work that moved is left unmailed, never mailed late");
});

test("the hourly run no longer mails each piece nobody took; one morning run mails them together", () => {
  const sweep = readFileSync(new URL("../../web/server/plugins/sweep.ts", import.meta.url), "utf8");
  const alerts = readFileSync(new URL("../src/alerts.ts", import.meta.url), "utf8");
  const notice = sweep.slice(sweep.indexOf("const left = await untaken("));
  const block = notice.slice(0, notice.indexOf('console.error("untaken notice failed"'));
  assert.doesNotMatch(
    block,
    /alertPeople|Nobody has taken this/,
    "no mail from the run that finds a piece",
  );
  assert.match(block, /notifyAll\(/, "the feed and the phone still hear each piece");
  assert.match(
    sweep,
    /getUTCHours\(\) === UNTAKEN_MAIL_HOUR\) \{\s*const mailed = await mailUntaken\(/,
    "mailed once a day",
  );
  assert.ok(
    sweep.indexOf("mailUntaken(env") > sweep.indexOf("const left = await untaken("),
    "after this run's notices are written, so a piece found this hour is in today's mail",
  );
  assert.ok(UNTAKEN_MAIL_HOUR >= 0 && UNTAKEN_MAIL_HOUR < 24);
  assert.match(
    alerts,
    /n === 1 \? "Nobody has taken this" : `Nobody has taken \$\{n\} pieces of work`/,
  );
  assert.match(
    alerts,
    /if \(await sendMail\([^)]*\)\) \{\s*await markMailed\(/,
    "marked only once sent",
  );
});

test("the hub offers the reply box exactly where reply() would accept it", async () => {
  const db = d1();
  const work = seed(db);
  db.raw
    .prepare("INSERT INTO account (id, token_hash, created) VALUES ('stranger', 'h-s', ?)")
    .run(T0);
  // Sent to a person, so in a team they share, as work sent to someone always is.
  db.raw.exec(`INSERT INTO team (id, slug, name, created_by, created) VALUES ('tw', 'tw', 'T', 'me', '${T0}');
    INSERT INTO membership (team_id, account_id, joined) VALUES ('tw', 'me', '${T0}'), ('tw', 'other', '${T0}');`);
  work("w", { target: "" });
  db.raw.prepare("UPDATE work SET to_account_id = 'other', team_id = 'tw' WHERE id = 'w'").run();

  // Nobody holds it: its author and whoever it was sent to may leave a note; nobody else.
  assert.equal(await mayWrite(db, "w", "me"), "note");
  assert.equal(await mayWrite(db, "w", "other"), "note");
  assert.equal(await mayWrite(db, "w", "stranger"), "");

  // Held: a message to whoever holds it, from the same people.
  const took = await take(db, "w", { account: "other", agent: "agent-o", repo: "" }, { at: T0 });
  assert.ok(!("error" in took), `took it: ${JSON.stringify(took).slice(0, 160)}`);
  assert.equal(await mayWrite(db, "w", "me"), "message");
  assert.equal(await mayWrite(db, "w", "other"), "message");
  assert.equal(await mayWrite(db, "w", "stranger"), "");
  const said = await reply(db, "w", { account: "me", at: T0, body: "Use Termii." });
  assert.ok("holders" in said && said.holders.includes("other"), "and reply() takes it");

  // Done with nobody on it: nobody to leave a note for, so no box.
  work("d", { target: "", status: "done" });
  assert.equal(await mayWrite(db, "d", "me"), "");
  assert.equal(await mayWrite(db, "missing", "me"), "", "no such work, no box");
});

test("a teammate talks to the team on held work, and the agent is never handed it", async () => {
  const db = d1();
  const work = seed(db);
  db.raw
    .prepare("INSERT INTO account (id, token_hash, created) VALUES (?, ?, ?), (?, ?, ?)")
    .run("bo", "h-bo", T0, "stranger", "h-s", T0);
  db.raw.exec(`INSERT INTO team (id, slug, name, created_by, created) VALUES ('tw', 'tw', 'T', 'me', '${T0}');
    INSERT INTO membership (team_id, account_id, joined) VALUES
      ('tw', 'me', '${T0}'), ('tw', 'other', '${T0}'), ('tw', 'bo', '${T0}');`);
  work("w", { target: "" });
  db.raw.prepare("UPDATE work SET to_account_id = 'other', team_id = 'tw' WHERE id = 'w'").run();

  // Nobody on it: nothing going on to talk about, so no box for Bo.
  assert.equal(await mayWrite(db, "w", "bo"), "");
  const early = await reply(db, "w", { account: "bo", at: T0, body: "thoughts?" });
  assert.equal(early.status, 409);

  const agent = { account: "other", agent: "agent-o", repo: "" };
  await take(db, "w", agent, { at: T0 });
  assert.equal(await mayWrite(db, "w", "bo"), "talk", "a teammate talks");
  assert.equal(await mayWrite(db, "w", "stranger"), "", "someone outside the team does not");
  assert.equal((await reply(db, "w", { account: "stranger", at: T0, body: "hi" })).status, 403);

  const talked = await reply(db, "w", {
    account: "bo",
    at: later(1000),
    body: "We hit this in March: it was the VAT path.",
  });
  assert.equal(talked.said, true);
  assert.deepEqual(talked.tell.sort(), ["me", "other"], "the people the agent answers to are told");
  await reply(db, "w", { account: "me", at: later(2000), body: "Look at the VAT path first." });

  // The agent hears the author, not the teammate.
  const heard = (await deliver(db, "w", agent)).map((r) => r.body);
  assert.deepEqual(heard, ["Look at the VAT path first."]);
  const t = await thread(db, "w", "me");
  const bo = t.find((i) => i.kind === "said");
  assert.equal(bo.body, "We hit this in March: it was the VAT path.");
  assert.equal(bo.read, undefined, "team talk has no read mark: it is not for the agent");
});

test("a hold that stayed quiet goes back in the queue; a second time says it needs a person", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  await take(db, "t1", A, { at: T0 });
  await renew(db, "t1", A, { at: T0, note: "halfway" });

  const lapsed = later(LEASE_MS + 1);
  assert.deepEqual(
    await requeueStalled(db, lapsed, new Date(Date.parse(lapsed) - REQUEUE_AFTER_MS).toISOString()),
    [],
    "a lease only just out is left alone: the agent may still come back",
  );

  const at1 = later(LEASE_MS + REQUEUE_AFTER_MS + 1);
  const first = await requeueStalled(
    db,
    at1,
    new Date(Date.parse(at1) - REQUEUE_AFTER_MS).toISOString(),
  );
  assert.equal(first.length, 1);
  assert.equal(first[0].author, "me");
  assert.equal(first[0].times, 1);
  assert.equal(
    db.raw.prepare("SELECT COUNT(*) AS n FROM claim WHERE work_id = 't1'").get().n,
    0,
    "the hold is gone, so anyone may take it",
  );
  const doc = db.raw.prepare("SELECT markdown FROM work WHERE id = 't1'").get().markdown;
  assert.match(doc, /went quiet; last progress: "halfway"; back in the queue/);
  assert.equal(
    db.raw.prepare("SELECT body FROM task_event WHERE work_id = 't1' AND kind = 'released'").get()
      .body,
    REQUEUED,
    "the thread says the clock did it",
  );

  // Somebody else takes it and goes quiet too.
  const B = { account: "me", agent: "agent-b", repo: "o/r" };
  const T1 = later(LEASE_MS + REQUEUE_AFTER_MS + 2);
  await take(db, "t1", B, { at: T1 });
  const at2 = new Date(Date.parse(T1) + LEASE_MS + REQUEUE_AFTER_MS + 1).toISOString();
  const second = await requeueStalled(
    db,
    at2,
    new Date(Date.parse(at2) - REQUEUE_AFTER_MS).toISOString(),
  );
  assert.equal(second[0].times, 2, "the second time is the one a person is mailed about");
});

test("a hold waiting on a person's answer is not put back in the queue", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  await take(db, "t1", A, { at: T0 });
  await ask(db, "t1", A, { at: later(1000), question: "Settings or the header?" });
  const at = later(ASK_LEASE_MS + REQUEUE_AFTER_MS + 2000);
  assert.deepEqual(
    await requeueStalled(db, at, new Date(Date.parse(at) - REQUEUE_AFTER_MS).toISOString()),
    [],
    "the question would go to a stranger",
  );
  assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM claim WHERE work_id = 't1'").get().n, 1);
  // Instead, a day unanswered is said again, with the question and whose agent asked it.
  const left = await stalled(db, later(ASK_LEASE_MS + 2000));
  assert.equal(left.length, 1);
  assert.equal(left[0].asking, "Settings or the header?");
  assert.equal(left[0].holder, "me");
});

test("quiet work goes back half an hour after its hold ran out, not two hours", async () => {
  assert.equal(REQUEUE_AFTER_MS, 30 * 60 * 1000);
  const db = d1();
  const work = seed(db);
  work("t1");
  await take(db, "t1", A, { at: T0 });
  // An hour after the agent's last word: the hold ran out at 30 minutes, and 30 more have passed.
  const at = later(LEASE_MS + REQUEUE_AFTER_MS + 1);
  const back = await requeueStalled(
    db,
    at,
    new Date(Date.parse(at) - REQUEUE_AFTER_MS).toISOString(),
  );
  assert.equal(back.length, 1);
  // A plain quiet hold is not a question, so nothing reminds anyone about it: it is put back.
  assert.equal(
    (await stalled(db, later(LEASE_MS + 1))).length,
    0,
    "and no hold is left to be quiet",
  );
});

test("nothing is handed in without evidence, and a claim is not evidence", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  await next(db, A, { at: T0 });
  for (const bad of ["", "   ", "done", "it works", "all good"])
    assert.match(
      evidenceProblem(bad) || "",
      /what you ran and what came back/,
      `"${bad}" is a claim, not evidence`,
    );
  assert.equal(evidenceProblem(PROOF), null);
  assert.equal(evidenceProblem("https://github.com/o/r/pull/12"), null, "a link to the change");

  const missing = await handIn(db, "t1", A, { at: T0, note: "done", evidence: "done" });
  assert.equal(missing.status, 400);
  assert.match(missing.error, /what you ran and what came back/);
  assert.equal(await stateIn(db, "t1"), "claimed", "a refused hand-in leaves it held");

  work("h1", { target: "" });
  await take(db, "h1", B, { at: T0 });
  assert.equal((await handIn(db, "h1", B, { at: T0, note: "worked", evidence: "" })).status, 400);
  const done = await handIn(db, "h1", B, { at: T0, note: "worked", evidence: PROOF });
  assert.equal(done.claim.evidence, PROOF);
});

test("a repo is one name however it was written", () => {
  for (const raw of [
    "git@github.com:Owner/Repo.git",
    "https://github.com/owner/repo",
    "https://github.com/owner/repo.git/",
    "ssh://git@github.com/owner/repo",
    "owner/repo",
  ])
    assert.equal(repoKey(raw), "owner/repo", raw);
  assert.equal(repoKey("passalong"), "passalong");
  assert.equal(repoKey(""), "");
});

/** Work t1 that agent A took and handed in. */
async function inReview() {
  const db = d1();
  const work = seed(db);
  work("t1");
  await next(db, A, { at: T0 });
  await handIn(db, "t1", A, { at: T0, note: "done", evidence: PROOF });
  return db;
}

const stateIn = async (db, id, at = T0) =>
  (await list(db, "me", at)).find((r) => r.task.id === id)?.state;

test("releasing a stalled task puts it back, pointing at the work left behind", async () => {
  const db = d1();
  seed(db)("t1");
  const C = {
    account: "me",
    agent: "agent-c",
    repo: "o/r",
    host: "laptop",
    worktree: "/src/shop-dark",
  };
  await next(db, C, { at: T0 });
  await renew(db, "t1", C, { at: T0, note: "theme tokens done, toggle next" });
  const after = later(LEASE_MS + 1);
  assert.equal(await stateIn(db, "t1", after), "stalled");

  const r = await release(db, "t1", { account: "me", at: after });
  assert.equal(r.error, undefined);
  assert.equal(await stateIn(db, "t1", after), "ready");
  const taken = await next(db, B, { at: after });
  assert.equal(taken.task.id, "t1");
  // How far it got, never whose machine or folder: the document goes further than the team.
  assert.match(taken.task.markdown, /theme tokens done, toggle next/);
  for (const part of [/laptop/, /\/src\/shop-dark/]) assert.doesNotMatch(taken.task.markdown, part);
});

test("a live claim can be released too, but not a task nobody holds", async () => {
  const db = d1();
  seed(db)("t1");
  assert.equal(
    (await release(db, "t1", { account: "me", at: T0 })).status,
    409,
    "ready: nobody holds it",
  );
  await next(db, A, { at: T0 });
  assert.equal((await release(db, "t1", { account: "other", at: T0 })).status, 404);
  assert.equal((await release(db, "t1", { account: "me", at: T0 })).error, undefined);
  assert.equal(await stateIn(db, "t1"), "ready");
});

test("an agent whose work was released is told to stop", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  await next(db, A, { at: T0 });
  await release(db, "t1", { account: "me", at: T0 });
  assert.equal(await renew(db, "t1", A, { at: T0, note: "still going" }), null);
  assert.equal((await handIn(db, "t1", A, { at: T0, note: "done", evidence: PROOF })).status, 409);

  // Taken by someone else since: the first agent cannot finish over the second.
  await next(db, B, { at: T0 });
  assert.equal(await renew(db, "t1", A, { at: T0, note: null }), null);
  assert.equal((await handIn(db, "t1", A, { at: T0, note: "done", evidence: PROOF })).status, 409);
});

test("work waits for the work it is blocked by, until that is Done", async () => {
  const db = d1();
  const work = seed(db);
  work("schema", { created: T0 });
  work("api", { created: later(1) });
  await blockOn(db, "api", ["schema"], { account: "me" });
  assert.equal(await stateIn(db, "api"), "blocked");

  // The only unblocked task goes first, and the blocked one is not handed out behind it.
  assert.equal((await next(db, A, { at: T0 })).task.id, "schema");
  assert.equal(await next(db, B, { at: T0 }), null);

  // Handed in is not yet Done: complete() is what ends it, and only then does it unblock.
  await handIn(db, "schema", A, { at: T0, note: "done", evidence: PROOF });
  assert.equal(await next(db, B, { at: T0 }), null);
  assert.equal(await stateIn(db, "api"), "blocked");

  await complete(db, "schema", { account: "me", at: T0 });
  assert.equal(await stateIn(db, "api"), "ready");
  assert.equal((await next(db, B, { at: T0 })).task.id, "api");
});

test("a task can only be blocked by tasks its author can see, and never by itself", async () => {
  const db = d1();
  const work = seed(db);
  work("mine");
  work("theirs", { account: "other" });
  const kept = await blockOn(db, "mine", ["theirs", "mine", "nosuch"], { account: "me" });
  assert.deepEqual(kept, []);
  assert.equal(await stateIn(db, "mine"), "ready");
});

test("a reason over several lines stays one note in the work", async () => {
  const db = await inReview();
  await complete(db, "t1", { account: "me", at: T0 });
  await reopen(db, "t1", {
    account: "me",
    at: T0,
    why: "Not met: one row per work\nNot met: titles are escaped",
  });
  const back = await next(db, B, { at: T0 });
  const notes = back.task.markdown.split("## Review notes")[1];
  // Every line of it belongs to the one bullet: a line that fell out of the list would read as
  // loose text after it, and the next note would start a second list.
  assert.match(
    notes,
    /\n- 2026-09-21 reopened: Not met: one row per work\n  Not met: titles are escaped\n/,
  );
});

test("a claimed task names the person whose agent has it", async () => {
  const db = d1();
  const work = seed(db);
  db.raw
    .prepare("UPDATE account SET handle = 'mark', name = 'Mark Taylor' WHERE id = 'other'")
    .run();
  // A teammate's agent can take your task only through a team you share.
  db.raw.exec(`INSERT INTO team (id, slug, name, created_by, created) VALUES ('tm', 'tm', 'T', 'me', '${T0}');
               INSERT INTO membership (team_id, account_id, joined) VALUES ('tm', 'me', '${T0}'), ('tm', 'other', '${T0}');`);
  work("t1");
  work("t2", { created: later(1) });
  db.raw.exec("UPDATE work SET team_id = 'tm'");
  await next(db, { ...A, account: "other" }, { at: T0 });
  const rows = await list(db, "me", T0);
  const t1 = rows.find((r) => r.task.id === "t1");
  assert.deepEqual(t1.by, { handle: "mark", name: "Mark Taylor", you: false });
  assert.equal(rows.find((r) => r.task.id === "t2").by, null, "nobody has an unclaimed task");
  await next(db, B, { at: T0 });
  const mine = (await list(db, "me", T0)).find((r) => r.task.id === "t2");
  assert.equal(mine.by.you, true);
});

// ---- one claim model for all work ----------------------------------------------

const C = { account: "me", agent: "agent-c", repo: "o/other" };

test("a task has one taker whatever repo the agent is in", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  assert.equal((await take(db, "t1", A, { at: T0 })).claim.agent_id, "agent-a");
  const elsewhere = await take(db, "t1", { ...C, any: true }, { at: T0 });
  assert.equal(elsewhere.status, 409);
  assert.equal(await next(db, C, { at: T0, any: true }), null);
});

test("work taken by id from the wrong repo is refused, and says which repo", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  const wrong = await take(db, "t1", C, { at: T0 });
  assert.equal(wrong.status, 400);
  assert.match(wrong.error, /o\/r/);
  // Work that names no repo is taken by id from anywhere: asking for it by name is deliberate.
  work("loose", { target: "" });
  assert.equal((await take(db, "loose", C, { at: T0 })).claim.repo, "o/other");
  // And it has one holder, wherever the next agent is.
  const second = await take(db, "loose", A, { at: T0 });
  assert.equal(second.status, 409);
  assert.equal(second.holder.agent_id, "agent-c");
});

test("an agent may hold several things, and taking one again resumes it", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  work("h1", { target: "" });
  await take(db, "t1", A, { at: T0 });
  const again = await take(db, "t1", A, { at: later(1) });
  assert.equal(again.resumed, true);
  const other = await take(db, "h1", A, { at: later(2) });
  assert.equal(other.claim.work_id, "h1", "a second thing beside the first");
  assert.equal((await take(db, "t1", A, { at: later(3) })).resumed, true, "the first is still its");
});

test("a draft cannot be taken, and neither can a blocked task", async () => {
  const db = d1();
  const work = seed(db);
  work("d1", { status: "draft" });
  work("t1");
  work("t2", { created: later(1) });
  await blockOn(db, "t2", ["t1"], { account: "me" });
  assert.equal((await take(db, "d1", A, { at: T0 })).status, 409);
  assert.equal((await take(db, "t2", A, { at: T0 })).status, 409);
});

test("working names everything someone holds, with who holds it", async () => {
  const db = d1();
  const work = seed(db);
  db.raw.prepare("UPDATE account SET handle = 'me-h' WHERE id = 'me'").run();
  work("t1");
  work("h1", { target: "" });
  work("b1", { target: "" });
  await take(db, "t1", A, { at: T0 });
  await take(db, "h1", C, { at: T0 });
  const rows = await working(db, "me", later(LEASE_MS + 1));
  assert.deepEqual(rows.map((r) => [r.work.id, r.state]).sort(), [
    ["h1", "stalled"],
    ["t1", "stalled"],
  ]);
  assert.equal(rows[0].by.handle, "me-h");
  assert.equal(rows[0].by.you, true);
});

test("an agent passes what it holds: it is free again, and the work says why for the next agent", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  await take(db, "t1", { ...A, host: "mac", worktree: "/w/shop" }, { at: T0 });
  assert.equal((await pass(db, "t1", A, { at: T0, why: "" })).status, 400, "a reason is required");
  const passed = await pass(db, "t1", A, { at: T0, why: "needs a design decision first" });
  assert.equal(passed.author, "me");
  assert.equal(await stateIn(db, "t1"), "ready");
  const md = db.raw.prepare("SELECT markdown FROM work WHERE id = 't1'").get().markdown;
  assert.match(md, /## Review notes\n- 2026-09-21 passed: needs a design decision first/);
  assert.equal(
    (await pass(db, "t1", A, { at: T0, why: "again" })).status,
    409,
    "nothing left to pass",
  );
  assert.equal((await take(db, "t1", B, { at: T0 })).claim.agent_id, "agent-b");
});

test("a fenced hand-in stores its evidence and rejects an older claim generation", async () => {
  const db = d1();
  const work = seed(db);
  work("h1", { target: "" });
  const first = await take(db, "h1", A, { at: T0 });
  await pass(db, "h1", A, { at: T0, why: "try again", fence: first.claim.fence });
  const second = await take(db, "h1", A, { at: T0 });
  const fields = { at: T0, note: "applied", evidence: PROOF, writeup: "needed a local setting" };
  assert.equal((await handIn(db, "h1", A, { ...fields, fence: first.claim.fence })).status, 409);
  assert.equal(await stateIn(db, "h1"), "claimed", "the stale write left the live claim alone");

  const done = await handIn(db, "h1", A, { ...fields, fence: second.claim.fence });
  assert.equal(done.claim.state, "review");
  await complete(db, "h1", { account: "me", at: T0 });
  const saved = db.raw
    .prepare("SELECT ok, note, detail, writeup FROM proof WHERE work_id = 'h1'")
    .get();
  assert.deepEqual(
    { ...saved },
    {
      ok: 1,
      note: "applied",
      detail: PROOF,
      writeup: "needed a local setting",
    },
  );
});

test("every answer says what to do next, and an answer to stop says to stop", () => {
  const tools = (s) => s.next.map((x) => x.tool);
  assert.deepEqual(tools(steps("taken")), ["progress", "hand_in", "pass"]);
  // What to bring rides on every answer, because a rule read at take is forgotten by hand-in.
  for (const event of ["taken", "progress"]) {
    const handIn = steps(event).next.find((x) => x.tool === "hand_in");
    assert.match(handIn.with || "", /checks: one entry per thing/, event);
    assert.match(handIn.with || "", /writeup/, event);
  }
  // Nothing the agent is told names a kind, a section or a piece of work: work is read, not templated.
  const said = JSON.stringify(["taken", "progress", "asked"].map((e) => steps(e)));
  assert.doesNotMatch(said, /Acceptance|Verification|transfer|guide|kind/i);
  assert.deepEqual(tools(steps("handed_in")), ["take"]);
  assert.deepEqual(tools(steps("passed")), ["take"]);
  assert.deepEqual(tools(steps("nothing")), []);
  assert.match(steps("nothing").say, /nothing/i);
  assert.deepEqual(tools(steps("not_held")), []);
  assert.match(steps("not_held").say, /stop/i);
});

// ---- people ------------------------------------------------------------------------------------

const PERSON = { account: "other", agent: "person-other", repo: "" };

function teamed(db) {
  db.raw.exec(`INSERT INTO team (id, slug, name, created_by, created) VALUES ('tm', 'tm', 'T', 'me', '${T0}');
               INSERT INTO membership (team_id, account_id, joined) VALUES ('tm', 'me', '${T0}'), ('tm', 'other', '${T0}');
               UPDATE work SET team_id = 'tm';`);
}

test("a person taking work in the browser can hold several, and is not stalled in half an hour", async () => {
  const db = d1();
  const work = seed(db);
  work("h1", { target: "" });
  work("h2", { target: "" });
  teamed(db);
  const opts = { at: T0, many: true, leaseMs: PERSON_LEASE_MS };
  assert.equal((await take(db, "h1", PERSON, opts)).claim.agent_id, "person-other");
  assert.equal(
    (await take(db, "h2", PERSON, opts)).claim.work_id,
    "h2",
    "a person is not one-at-a-time",
  );
  const rows = await working(db, "me", later(LEASE_MS + 1));
  assert.deepEqual(
    rows.map((r) => r.state),
    ["claimed", "claimed"],
    "still live after 30 minutes",
  );
});

test("an agent takes a task from its own account's browser hold, and can hand it in", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  const mine = { account: "me", agent: "person-me", repo: "", any: true };
  assert.equal((await take(db, "t1", mine, { at: T0, many: true })).claim.agent_id, "person-me");
  const got = await take(db, "t1", A, { at: later(1) });
  assert.equal(got.claim.agent_id, "agent-a", "the browser hold gives way to the agent");
  const done = await handIn(db, "t1", A, {
    at: later(2),
    note: "done",
    evidence: "ran `pnpm test`: 12 passed, 0 failed",
  });
  assert.ok(done.claim, "hand_in is no longer refused");
  assert.equal(done.claim.state, "review");
});

test("a browser hold under any person- id gives way to the account's own agent on a task", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  const mine = { account: "me", agent: "person-someone-else", repo: "", any: true };
  await take(db, "t1", mine, { at: T0, many: true });
  assert.equal((await take(db, "t1", A, { at: later(1) })).claim.agent_id, "agent-a");
});

test("a holder who is not the author can release their own hold, and only theirs", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  teamed(db);
  const t = await take(db, "t1", { ...PERSON, any: true }, { at: T0, many: true });
  assert.ok(t.claim, JSON.stringify(t));
  assert.equal((await release(db, "t1", { account: "stranger", at: later(1) })).status, 404);
  const r = await release(db, "t1", { account: "other", at: later(2) });
  assert.equal(r.state, "ready", JSON.stringify(r));
  assert.equal((await take(db, "t1", A, { at: later(3) })).claim.agent_id, "agent-a");
});

test("anyone in the team can release work a teammate's agent holds", async () => {
  const db = d1();
  const work = seed(db);
  db.raw.exec(
    `INSERT INTO account (id, token_hash, created) VALUES ('mate', 'hash-mate', '${T0}')`,
  );
  for (const id of ["t1", "t2", "t3"]) work(id);
  teamed(db);
  db.raw.exec(
    `INSERT INTO membership (team_id, account_id, joined) VALUES ('tm', 'mate', '${T0}')`,
  );
  const holder = { account: "other", agent: "agent-other1", repo: "o/r" };
  const mate = { account: "mate", at: T0 };

  // Held by a teammate's agent that never handed in: anyone in the team lets go of it, a stranger
  // cannot.
  await take(db, "t1", holder, { at: T0 });
  assert.equal((await release(db, "t1", { account: "stranger", at: T0 })).status, 404);
  const rel = await release(db, "t1", mate);
  assert.equal(rel.state, "ready", JSON.stringify(rel));
  assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM claim WHERE work_id = 't1'").get().n, 0);
});

// ---- assignment: work for one person, or one group, is theirs to take -------------------------

const OTHER = { account: "other", agent: "agent-other", repo: "o/r" };

test("a task assigned to a person goes only to their agents, but a teammate may take it by id", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  teamed(db);
  db.raw.exec("UPDATE work SET to_account_id = 'other' WHERE id = 't1'");
  assert.equal(await next(db, A, { at: T0 }), null, "not for me");
  assert.equal((await take(db, "t1", A, { at: T0 })).task.id, "t1");
});

test("a task assigned to a group goes to its members", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  teamed(db);
  db.raw.exec(`INSERT INTO team_group (id, team_id, slug, name, created) VALUES ('g1', 'tm', 'web', 'Web', '${T0}');
               INSERT INTO group_member (group_id, account_id) VALUES ('g1', 'other');
               UPDATE work SET to_group_id = 'g1' WHERE id = 't1';`);
  assert.equal(await next(db, A, { at: T0 }), null);
  assert.equal((await next(db, OTHER, { at: T0 })).task.id, "t1");
});

test("reassigning takes the work back from whoever the new assignment leaves out", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  teamed(db);
  await take(db, "t1", { ...A, host: "mac", worktree: "/w/shop" }, { at: T0 });
  // To `other` alone: my agent's claim goes, with a line saying so for whoever is next.
  const dropped = await dropOutside(db, "t1", {
    accounts: ["other"],
    at: T0,
    why: "reassigned to @mark",
  });
  assert.deepEqual(dropped, ["me"]);
  assert.equal(await stateIn(db, "t1"), "ready");
  const md = db.raw.prepare("SELECT markdown FROM work WHERE id = 't1'").get().markdown;
  assert.match(md, /reassigned to @mark\n/);
  assert.doesNotMatch(md, /mac:/);
  // To the whole team (null): nobody is left out, nothing is dropped.
  await take(db, "t1", OTHER, { at: T0 });
  assert.deepEqual(await dropOutside(db, "t1", { accounts: null, at: T0, why: "x" }), []);
});

test("a hand-in that worked can say what it took, and that is not a new work", async () => {
  // The last of the four channels an agent had to manufacture a piece of work for. `ok` is a boolean,
  // `note` is 280 characters, and `evidence` is refused unless it is what you ran — so an agent
  // that followed a piece of work, landed it, and found that one step needed something the work never
  // mentions had nowhere to put that sentence. It published it: "The email step needs MAIL_FROM
  // and the R2 bucket name", with an id, a share link and an inbox row asking somebody to take it.
  const db = d1();
  const work = seed(db);
  work("h1", { target: "" });
  const mark = { account: "me", agent: "agent-mark", repo: "o/one" };
  await take(db, "h1", mark, { at: T0 });

  const said =
    "Step 4 needed MAIL_FROM and the bucket name; the work assumes both are in wrangler.toml.";
  const done = await handIn(db, "h1", mark, {
    at: T0,
    note: "worked",
    evidence: PROOF,
    writeup: said,
  });
  assert.ok("claim" in done, done.error);
  assert.equal(done.claim.writeup, said, "it lands on the claim, beside the evidence");
  assert.equal(done.claim.evidence, PROOF, "and does not stand in for it");
});

test("a write-up is never what a hand-in is refused for", async () => {
  // It is prose about something nobody can specify in advance. A rule about its length would only
  // teach agents to pad it, and a hand-in with real evidence and nothing to adapt is the common
  // case, not a lapse.
  const db = d1();
  const work = seed(db);
  work("h1", { target: "" });
  const mark = { account: "me", agent: "agent-mark", repo: "o/one" };
  await take(db, "h1", mark, { at: T0 });
  const done = await handIn(db, "h1", mark, { at: T0, note: "worked", evidence: PROOF });
  assert.ok("claim" in done, "no write-up is not a problem");
  assert.equal(done.claim.writeup, "");

  work("h2", { target: "" });
  await take(db, "h2", mark, { at: T0 });
  const thin = await handIn(db, "h2", mark, {
    at: T0,
    note: "worked",
    evidence: "",
    writeup: "a lot",
  });
  assert.equal(thin.status, 400, "and it is not evidence either");
  assert.match(thin.error, /send `evidence`/);
});

test("a check is run or shown, and prose about a picture is neither", async () => {
  // The asymmetry this closes: an image the USER showed an agent has been mandatory before
  // writing work down for as long as that existed — "a screenshot you described instead
  // of attaching is the most useful thing in the report, thrown away" — while an image that is the
  // only possible proof of the agent's OWN claim was never asked for once. So "a Sales Order PDF
  // renders with the store's brand colour" came back as "opened SO-00026, the header bar is
  // #1f6feb", and passed, and nothing in the system had looked at anything.
  const visual = "a Sales Order PDF renders with the store's brand colour";
  const described = checksProblem([
    { check: visual, ran: "Opened SO-00026 in the viewer and the header bar is #1f6feb." },
  ]);
  assert.match(described || "", /Run it or show it/);
  assert.match(described || "", /add_file/, "and it says how");
  assert.match(described || "", /writeup/, "and where a check that is neither belongs");

  // Shown: add_file ends at the same address however the bytes came, so one pattern answers for
  // all of them, and it is the URL that counts rather than the words around it.
  assert.equal(
    checksProblem([
      { check: visual, ran: "the header bar is #1f6feb — http://localhost/v1/shots/ab12cd34" },
    ]),
    null,
  );
  // Run: unchanged, and still exempt from the length rule because an exit code is not prose.
  assert.equal(
    checksProblem([
      { check: visual, ran: "(no output)", cmd: "node scripts/render.mjs", exit: 0, ok: true },
    ]),
    null,
  );

  // A client-internal handle is not a picture anybody else can open — the failure work.ts already
  // refuses at publish, arriving here by the other door.
  assert.match(
    checksProblem([{ check: visual, ran: "here it is: attachment://file_0000abc" }]) || "",
    /Run it or show it/,
  );
});

test("claims.ts and work.ts agree on what a screenshot url looks like", async () => {
  // claims.ts takes no sibling `.ts` import on purpose — it is tested against a real SQLite and
  // Node's type stripping cannot follow a value import — so the pattern is written out twice. A
  // comment saying "same as the other one" does not fail; this does.
  const read = async (f) => await readFile(new URL(`../src/${f}`, import.meta.url), "utf8");
  const [claims, work] = await Promise.all([read("claims.ts"), read("work.ts")]);
  // Compared as text, not as a regex about a regex: the escaping of the second is unreadable and
  // gets in the way of the one thing being checked. In two pieces, because work.ts captures the
  // id and this file only asks whether there is one — that difference is the point of each and is
  // allowed to stay; the address and the shape of an id are what must not drift.
  for (const piece of [String.raw`\/v1\/shots\/`, "[a-z0-9]{6,16}"]) {
    assert.ok(claims.includes(piece), `claims.ts is missing ${piece}`);
    assert.ok(work.includes(piece), `work.ts is missing ${piece}`);
  }
});

test("a thread keeps what progress overwrote and what a release deleted, in order", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  await take(db, "t1", A, { at: T0 });
  await renew(db, "t1", A, { at: later(1000), note: "reading the claims code" });
  // No note is a heartbeat, not a thing said: it renews the lease and writes nothing.
  await renew(db, "t1", A, { at: later(2000), note: null });
  await renew(db, "t1", A, { at: later(3000), note: "migration written" });
  await release(db, "t1", { account: "me", at: later(4000) });
  await take(db, "t1", B, { at: later(5000) });
  await handIn(db, "t1", B, { at: later(6000), evidence: PROOF, note: "done" });
  await complete(db, "t1", { account: "me", at: later(6500) });
  await reopen(db, "t1", { account: "me", at: later(7000), why: "the second part is not met" });

  const t = await thread(db, "t1", "me");
  assert.deepEqual(
    t.map((i) => [i.kind, i.body]),
    [
      ["taken", ""],
      ["progress", "reading the claims code"],
      ["progress", "migration written"],
      ["released", "migration written"],
      ["taken", ""],
      ["handed_in", "done"],
      ["reopened", "the second part is not met"],
    ],
  );
  assert.equal(t[0].by.agent, true, "a worktree's act is an agent's");
  assert.equal(t[3].by.agent, false, "the author's own act is not");
  assert.equal(t[3].by.you, true);
  assert.equal((await thread(db, "t1", "other"))[3].by.you, false);
});

test("a thread marks what the agent holding the work has been handed, while it holds it", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  await take(db, "t1", A, { at: T0 });
  await reply(db, "t1", { account: "me", at: later(1000), body: "look at the VAT path" });
  const marks = async () =>
    (await thread(db, "t1", "me")).filter((i) => i.kind === "replied").map((i) => Boolean(i.read));
  assert.deepEqual(await marks(), [false], "written, not yet handed over");
  await deliver(db, "t1", A);
  await reply(db, "t1", { account: "me", at: later(2000), body: "and the date" });
  assert.deepEqual(await marks(), [true, false], "the first was handed over, the second not yet");
  assert.equal(
    (await thread(db, "t1", "me")).find((i) => i.kind === "taken").read,
    undefined,
    "only messages to the agent carry the mark",
  );
  await release(db, "t1", { account: "me", at: later(3000) });
  assert.deepEqual(await marks(), [false, false], "nobody holds it: there is no reader to mark");
});

test("a thread dies with its work", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  await take(db, "t1", A, { at: T0 });
  db.raw.exec("PRAGMA foreign_keys = ON");
  db.raw.prepare("DELETE FROM work WHERE id = 't1'").run();
  assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM task_event").get().n, 0);
});

test("an agent that asks keeps what it holds, and the card says it is waiting on you", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  await take(db, "t1", A, { at: T0 });
  const res = await ask(db, "t1", A, {
    at: later(1000),
    question: "Settings or the header?\nMore context.",
  });
  assert.equal(res.claim.agent_id, "agent-a", "the claim is still its own");
  assert.equal(
    res.claim.note,
    "Settings or the header?",
    "the board's line is the question's first",
  );
  assert.equal(
    res.claim.lease_until,
    later(1000 + ASK_LEASE_MS),
    "a person's answer takes longer than 30 minutes",
  );
  assert.equal(
    (await list(db, "me", later(1000)))[0].claim.asking,
    "Settings or the header?\nMore context.",
  );
  assert.equal(
    (await working(db, "me", later(1000)))[0].claim.asking,
    "Settings or the header?\nMore context.",
  );
  // Nobody else can take it while it waits.
  assert.ok("error" in (await take(db, "t1", B, { at: later(2000) })));
  assert.equal(stateOf({ status: "ready" }, res.claim, later(2000)), "claimed");
  // Answering it clears the waiting, and nothing had to move the card.
  await reply(db, "t1", { account: "me", at: later(3000), body: "Settings." });
  assert.equal((await list(db, "me", later(3000)))[0].claim.asking, "");
});

test("a question is refused when the agent no longer holds it, or holds a newer generation", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  const first = await take(db, "t1", A, { at: T0 });
  assert.equal(
    (await ask(db, "t1", A, { at: T0, question: " " })).status,
    400,
    "an empty question",
  );
  assert.equal((await ask(db, "t1", B, { at: T0, question: "q" })).status, 409, "not its holder");
  await release(db, "t1", { account: "me", at: later(1) });
  const again = await take(db, "t1", A, { at: later(2) });
  assert.ok(again.claim.fence > first.claim.fence);
  const stale = await ask(db, "t1", A, { at: later(3), question: "q", fence: first.claim.fence });
  assert.equal(stale.status, 409);
  assert.match(stale.error, /released and taken again/);
});

test("only the asking side may write, only while somebody holds it, and it is plain text", async () => {
  const db = d1();
  const work = seed(db);
  db.raw
    .prepare("INSERT INTO account (id, token_hash, created) VALUES ('stranger', 'h-s', ?)")
    .run(T0);
  work("t1");
  // Nobody holds it: only its author or whoever it is assigned to may leave a note for whoever takes
  // it, and the rest are told that, not that nobody is listening.
  assert.equal((await reply(db, "t1", { account: "stranger", at: T0, body: "hello" })).status, 403);
  const note = await reply(db, "t1", { account: "me", at: T0, body: "The input is attached." });
  assert.equal(note.noted, true);
  assert.deepEqual(note.holders, [], "there is nobody to tell");
  assert.equal(db.raw.prepare("SELECT kind FROM task_event WHERE kind = 'noted'").all().length, 1);
  await take(db, "t1", A, { at: T0 });
  assert.equal(
    (await reply(db, "t1", { account: "stranger", at: T0, body: "hi" })).status,
    403,
    "not a party",
  );
  assert.equal(
    (await reply(db, "t1", { account: "other", at: T0, body: "hi" })).status,
    403,
    "not a party",
  );
  assert.equal((await reply(db, "t1", { account: "me", at: T0, body: "  " })).status, 400);
  const ok = await reply(db, "t1", {
    account: "me",
    at: later(1),
    body: "<b>use Settings</b>".repeat(100),
  });
  assert.deepEqual(ok.holders, ["me"], "told who holds it");
  const stored = db.raw.prepare("SELECT body FROM task_event WHERE kind = 'replied'").get().body;
  assert.equal(stored.length, 1000, "capped on the server whatever was sent");
  assert.ok(stored.startsWith("<b>"), "kept as text, never turned into anything");

  // Whoever holds it may write to it even when they did not author it: a person replying to the
  // agent they sent, or a teammate who took somebody's work.
  work("t2", { account: "other" });
  db.raw
    .prepare(
      `INSERT INTO claim (work_id, account_id, agent_id, host, repo, worktree, state,
                          claimed_at, lease_until, updated, fence)
       VALUES ('t2', 'me', 'agent-a', '', 'o/r', '', 'claimed', ?, ?, ?, 1)`,
    )
    .run(T0, later(1000), T0);
  assert.ok(
    !("error" in (await reply(db, "t2", { account: "me", at: later(2), body: "ok" }))),
    "the holder",
  );
  assert.ok(
    !("error" in (await reply(db, "t2", { account: "other", at: later(2), body: "ok" }))),
    "the author",
  );
  assert.equal(
    (await reply(db, "t2", { account: "stranger", at: later(2), body: "ok" })).status,
    403,
  );
});

test("a reply reaches the agent once, and a resume hands back what it may have lost", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  await take(db, "t1", A, { at: T0 });
  assert.deepEqual(await deliver(db, "t1", A), [], "nothing said yet");
  await ask(db, "t1", A, { at: later(1), question: "which?" });
  await reply(db, "t1", { account: "me", at: later(2), body: "Settings." });
  const got = await deliver(db, "t1", A);
  assert.deepEqual(
    got.map((r) => r.body),
    ["Settings."],
  );
  assert.equal(got[0].by.you, true, "from the same account as the agent");
  assert.deepEqual(await deliver(db, "t1", A), [], "told once");
  // A message with no question before it reaches it too: the composer is not only for answers.
  await reply(db, "t1", { account: "me", at: later(3), body: "Also add a test." });
  assert.deepEqual(
    (await deliver(db, "t1", A)).map((r) => r.body),
    ["Also add a test."],
  );
  // The response was lost, or the session restarted: resuming re-sends everything since the question.
  assert.deepEqual(
    (await deliver(db, "t1", A, { resume: true })).map((r) => r.body),
    ["Settings.", "Also add a test."],
  );
  // Only its own claim moves its cursor.
  assert.deepEqual(await deliver(db, "t1", B), [], "not the holder");
});

test("progress stops being recorded long before a question or a reply is refused room", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  await take(db, "t1", A, { at: T0 });
  for (let i = 0; i < 260; i++) await renew(db, "t1", A, { at: later(i), note: `step ${i}` });
  const n = () => db.raw.prepare("SELECT COUNT(*) AS n FROM task_event").get().n;
  assert.equal(n(), 200, "a runaway agent cannot fill a thread");
  await ask(db, "t1", A, { at: later(300), question: "still room for a question?" });
  assert.equal(n(), 201);
  assert.ok(!("error" in (await reply(db, "t1", { account: "me", at: later(301), body: "yes" }))));
});

test("asking is its own ending: stop, and take with the id to carry on", () => {
  const s = steps("asked");
  assert.match(s.say, /Stop here/);
  assert.deepEqual(
    s.next.map((n) => n.tool),
    ["take"],
  );
  assert.match(steps("progress", 2).say, /2 messages/);
  assert.equal(steps("progress").say, undefined);
});

test("your own agent asking you is heard, and nothing else you do to yourself is", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  const env = { DB: db };
  const feed = () =>
    db.raw.prepare("SELECT kind, times, read_at, note FROM notification ORDER BY id").all();

  await notify(env, {
    to: "me",
    kind: "asked",
    work_id: "t1",
    actor_id: "me",
    note: "Settings or header?",
  });
  assert.deepEqual(
    feed().map((r) => r.kind),
    ["asked"],
    "the account that owns the agent is who it is waiting on",
  );
  // The self-drop still holds for everything else: nobody needs telling what they just did.
  await notify(env, { to: "me", kind: "replied", work_id: "t1", actor_id: "me", note: "x" });
  await notify(env, { to: "me", kind: "failed", work_id: "t1", actor_id: "me" });
  assert.equal(feed().length, 1);
  assert.equal(
    line({ kind: "asked", title: "T", times: 1, actor_name: "Mark", note: "Settings?" }),
    'Mark\'s agent has a question about "T": Settings?',
  );
});

test("a second question is unread again, and is mailed only the first time", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  const env = { DB: db };
  let mails = 0;
  const ask1 = (note) =>
    notify(env, {
      to: "me",
      kind: "asked",
      work_id: "t1",
      actor_id: "other",
      note,
      mail: async () => {
        mails++;
        return true;
      },
    });
  await ask1("first");
  db.raw.prepare("UPDATE notification SET read_at = ?").run(T0);
  await ask1("second");
  const [row] = db.raw.prepare("SELECT times, read_at, note FROM notification").all();
  assert.equal(row.times, 2, "coalesced into the one row");
  assert.equal(row.read_at, "", "but new news: it is not marked seen");
  assert.equal(row.note, "second");
  assert.equal(mails, 1, "an inbox is the easiest thing to ruin");
  // Every other kind keeps what it had: a read pull stays read.
  await notify(env, { to: "me", kind: "pulled", work_id: "t1", actor_id: "other" });
  db.raw.prepare("UPDATE notification SET read_at = ? WHERE kind = 'pulled'").run(T0);
  await notify(env, { to: "me", kind: "pulled", work_id: "t1", actor_id: "other" });
  assert.equal(
    db.raw.prepare("SELECT read_at FROM notification WHERE kind = 'pulled'").get().read_at,
    T0,
  );
});

test("a group turned off in Settings is not pushed, mailed, or, off In Passalong, written at all", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  const env = { DB: db };
  let mails = 0;
  const pushes = () =>
    db.raw.prepare("SELECT count(*) AS n FROM notice_outbox WHERE channel = 'push'").get().n;
  const ask = (kind) =>
    notify(env, {
      to: "me",
      kind,
      work_id: "t1",
      actor_id: "other",
      mail: async () => {
        mails++;
        return true;
      },
    });
  db.raw
    .prepare("UPDATE account SET notify_off = 'needs:email,needs:push,talk:feed' WHERE id = 'me'")
    .run();
  await ask("asked");
  assert.equal(
    db.raw.prepare("SELECT count(*) AS n FROM notification WHERE kind = 'asked'").get().n,
    1,
  );
  assert.equal(pushes(), 0);
  assert.equal(mails, 0);
  await ask("replied");
  assert.equal(
    db.raw.prepare("SELECT count(*) AS n FROM notification WHERE kind = 'replied'").get().n,
    0,
  );
  // Not in any group: plan and billing reach you whatever you turned off.
  db.raw
    .prepare("UPDATE account SET notify_off = 'needs:push,moving:push,talk:push' WHERE id = 'me'")
    .run();
  await ask("at_limit");
  assert.equal(pushes(), 1);
  assert.equal(cleanNotifyOff(["code:push", "code:push", "nope:push", "code:fax", 3]), "code:push");
  assert.equal(cleanNotifyOff("code:push"), null);
  assert.deepEqual(notifyCells().team, ["feed"]);
  assert.deepEqual(notifyCells().needs, ["feed", "push", "email"]);
  assert.deepEqual(notifyCells().requests, ["feed", "push", "email"]);
});

test("a note left before anyone takes it is handed to whoever does, and to the next one too", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  await reply(db, "t1", { account: "me", at: T0, body: "Use the staging key." });
  await reply(db, "t1", {
    account: "me",
    at: later(1),
    body: "[spec.pdf](https://p.dev/v1/attachments/abc123xyz)",
  });
  const first = await take(db, "t1", A, { at: later(2) });
  assert.ok(!("error" in first));
  const told = await deliver(db, "t1", A);
  assert.deepEqual(
    told.map((r) => r.body),
    ["Use the staging key.", "[spec.pdf](https://p.dev/v1/attachments/abc123xyz)"],
  );
  assert.deepEqual(await deliver(db, "t1", A), [], "told once");
  // A message to that first agent is not the next agent's to be handed: it was written to somebody.
  await reply(db, "t1", { account: "me", at: later(3), body: "Skip the migration." });
  await release(db, "t1", { account: "me", at: later(4) });
  await take(db, "t1", B, { at: later(5) });
  assert.deepEqual(
    (await deliver(db, "t1", B)).map((r) => r.body),
    ["Use the staging key.", "[spec.pdf](https://p.dev/v1/attachments/abc123xyz)"],
    "the task's own notes travel with it; a reply to the last agent does not",
  );
  // Done work takes no more notes.
  db.raw.prepare("DELETE FROM claim").run();
  db.raw.prepare("UPDATE work SET status = 'done' WHERE id = 't1'").run();
  assert.equal((await reply(db, "t1", { account: "me", at: later(7), body: "more" })).status, 409);
});

test("the session-start hook can see that a person has written", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  await take(db, "t1", A, { at: T0 });
  assert.equal((await working(db, "me", T0))[0].claim.waiting_replies, 0);
  await reply(db, "t1", { account: "me", at: later(1), body: "one" });
  await reply(db, "t1", { account: "me", at: later(2), body: "two" });
  assert.equal((await working(db, "me", T0))[0].claim.waiting_replies, 2);
  await deliver(db, "t1", A);
  assert.equal(
    (await working(db, "me", T0))[0].claim.waiting_replies,
    0,
    "told, so no longer waiting",
  );
});

test("a quiet hold stays its agent's when it takes another: the board shows it stalled", async () => {
  // Going wide means nothing is let go behind a person's back; they stop it from the board.
  const db = d1();
  const work = seed(db);
  work("t1");
  work("t2", { created: later(1) });
  await take(db, "t1", A, { at: T0 });
  const moved = await take(db, "t2", A, { at: later(LEASE_MS + 1) });
  assert.equal(moved.claim.work_id, "t2");
  assert.equal(await stateIn(db, "t1", later(LEASE_MS + 2)), "stalled");
});

test("a worktree is shown by its project's name alone, whichever way the path is written", () => {
  assert.equal(leaf("/Users/mark/Desktop/work/shop"), "shop");
  assert.equal(leaf("/home/mark/shop/"), "shop");
  assert.equal(leaf("C:\\laragon\\www\\khaime"), "khaime");
  assert.equal(leaf("shop"), "shop");
  assert.equal(leaf(""), "");
});

test("group members see one answer the same way, and the whole team sees the group's task", async () => {
  const db = d1();
  const work = seed(db);
  const acct = db.raw.prepare("INSERT INTO account (id, token_hash, created) VALUES (?, ?, ?)");
  for (const id of ["bo", "cy"]) acct.run(id, `hash-${id}`, T0);
  db.raw.exec(`INSERT INTO team (id, slug, name, created_by, created) VALUES ('tm', 'tm', 'T', 'me', '${T0}');
    INSERT INTO membership (team_id, account_id, joined) VALUES
      ('tm', 'me', '${T0}'), ('tm', 'other', '${T0}'), ('tm', 'bo', '${T0}'), ('tm', 'cy', '${T0}');
    INSERT INTO team_group (id, team_id, slug, created) VALUES ('fe', 'tm', 'frontend', '${T0}');
    INSERT INTO group_member (group_id, account_id) VALUES ('fe', 'bo'), ('fe', 'cy');`);
  work("g1", { target: "" });
  work("g2", { target: "" });
  work("t1");
  db.raw.exec(`UPDATE work SET team_id = 'tm', to_group_id = 'fe';
    UPDATE work SET to_group_id = '', to_account_id = 'cy' WHERE id = 'g2';`);
  const answered = (account, id) =>
    Boolean(
      db.raw
        .prepare(`SELECT 1 FROM work WHERE id = ? AND ${ANSWERED_ELSEWHERE}`)
        .get(id, ...answeredBinds(account)),
    );

  // Untouched: waiting on both members alike.
  assert.equal(answered("bo", "g1"), false);
  assert.equal(answered("cy", "g1"), false);

  // Bo's agent takes it. It stops waiting on Cy and stays with Bo.
  await take(db, "g1", { account: "bo", agent: "bo-agent", repo: "o/r" }, { at: T0 });
  assert.equal(answered("cy", "g1"), true, "a teammate's agent holds it");
  assert.equal(answered("bo", "g1"), false, "it is Bo's own hold");

  // Named by handle: a teammate answering does not end what was asked of you.
  db.raw.exec(`INSERT INTO proof (work_id, account_id, ok, at) VALUES ('g2', 'bo', 1, '${T0}')`);
  assert.equal(answered("cy", "g2"), false, "asked of Cy by name");
  assert.equal(answered("other", "g2"), true);

  // Everyone in the team sees the group's task; only its members are told it is for them.
  const t1 = async (account) => (await list(db, account, T0)).find((r) => r.task.id === "t1");
  assert.equal(Boolean((await t1("bo")).task.for_me), true);
  assert.equal(Boolean((await t1("cy")).task.for_me), true);
  assert.equal(Boolean((await t1("other")).task.for_me), false, "on the board, not for them");
});

test("several people read as their names, and a draft's publish says where Ready is", async () => {
  const db = d1();
  const work = seed(db);
  work("pair");
  db.raw.exec(`INSERT INTO team (id, slug, name, created_by, created) VALUES ('ta', 'alpha', 'Alpha', 'me', '${T0}');
    INSERT INTO membership (team_id, account_id, joined) VALUES ('ta', 'me', '${T0}');
    INSERT INTO team_group (id, team_id, slug, name, created) VALUES ('g1', 'ta', '~cda71730db', '@mark, @brian', '${T0}');
    UPDATE work SET team_id = 'ta', to_group_id = 'g1' WHERE id = 'pair';`);
  const row = (await list(db, "me", T0)).find((r) => r.task.id === "pair");
  assert.equal(row.task.to_group_slug, "~cda71730db");
  assert.equal(
    row.task.to_group_name,
    "@mark, @brian",
    "the names, which the route says as @mark @brian",
  );

  // The routes are not importable (see hosts.ts), so the rest is held to the source.
  const src = await readFile(new URL("../src/index.ts", import.meta.url), "utf8");
  assert.match(src, /r\.task\.to_group_name\.split\(\/,\\s\*\/\)\.join\(" "\)/);
  assert.match(
    src,
    /ready_at: `\$\{base\}\/hub\/w\/\$\{id\}`/,
    "a draft's publish names its hub page",
  );
});

test("archiving lets go of everyone on it, and the ones already stuck are cleared", async () => {
  // The route is not importable (see hosts.ts), so it is held to the rule by its source.
  const src = await readFile(new URL("../src/index.ts", import.meta.url), "utf8");
  const route = src.slice(src.indexOf('app.patch("/v1/work/:id/status"'));
  const archiving = route.slice(
    route.indexOf('if (status === "done") {'),
    route.indexOf("UPDATE work SET status"),
  );
  assert.match(archiving, /DELETE FROM claim WHERE work_id = \?/, "archiving clears its claims");
});

test("finishing needs something a person can look at, unless checks answer for themselves", () => {
  assert.equal(proofProblem("![works](https://passalong.dev/v1/shots/d2eg7b2xaqx7)", []), null);
  assert.equal(proofProblem("$ npm test\n41 pass, 0 fail", []), null, "a command and its line");
  assert.equal(proofProblem("npm test → 41 pass, 0 fail", []), null);
  assert.equal(proofProblem("ran `pnpm test`: 12 passed, 0 failed", []), null);
  assert.match(proofProblem("I checked it and it works fine now", []), /show it/);
  assert.equal(proofProblem("", [{ check: "x", cmd: "true", exit: 0, ok: true }]), null);
});

test("a hand-in is final: Done, with what was shown kept, and Reopen puts it back", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  await take(db, "t1", A, { at: T0 });
  await handIn(db, "t1", A, { at: later(1), evidence: PROOF, note: "done" });
  assert.deepEqual(await complete(db, "t1", { account: "me", at: later(2) }), { done: true });
  const g = () => db.raw.prepare("SELECT status, outcome FROM work WHERE id = 't1'").get();
  assert.deepEqual({ ...g() }, { status: "done", outcome: "finished" });
  assert.equal(db.raw.prepare("SELECT COUNT(*) n FROM claim").get().n, 0, "nothing left waiting");
  const shown = db.raw.prepare("SELECT ok, detail FROM proof WHERE work_id = 't1'").get();
  assert.deepEqual({ ...shown }, { ok: 1, detail: PROOF }, "the proof stays on the work");

  assert.equal((await reopen(db, "t1", { account: "me", at: later(3), why: "" })).status, 400);
  const back = await reopen(db, "t1", { account: "me", at: later(4), why: "the header overlaps" });
  assert.deepEqual(back.finishers, ["me"], "whoever finished it is told");
  assert.deepEqual({ ...g() }, { status: "ready", outcome: "" }, "Ready again");
  assert.equal((await reopen(db, "t1", { account: "me", at: later(5), why: "x" })).status, 409);

  work("shelf", { status: "done" });
  db.raw.exec("UPDATE work SET outcome = 'archived' WHERE id = 'shelf'");
  const shelf = await reopen(db, "shelf", { account: "me", at: later(6), why: "x" });
  assert.match(shelf.error, /unarchive it instead/, "archived is not finished");
});

test("a finished child wakes its parent once, and says when it was closed undone instead", async () => {
  const db = d1();
  const work = seed(db);
  work("parent");
  work("fix");
  const child = { id: "fix", parent_id: "parent", title: "Fix export", outcome: "finished" };
  assert.equal(await wakeParent(db, child, { account: "me", at: T0 }), true);
  assert.equal(
    await wakeParent(db, child, { account: "me", at: later(1000) }),
    false,
    "a second route ending the same child says nothing new",
  );
  const notes = db.raw
    .prepare("SELECT body FROM task_event WHERE work_id = 'parent' AND kind = 'noted'")
    .all();
  assert.deepEqual(
    notes.map((n) => n.body),
    ['"Fix export" (fix), made from this, is done.'],
  );

  work("dropped");
  await wakeParent(
    db,
    { id: "dropped", parent_id: "parent", title: "Try a workaround", outcome: "archived" },
    { account: "me", at: T0 },
  );
  // Whoever takes the parent next is handed both, the way any note reaches a taker.
  await take(db, "parent", A, { at: later(2000) });
  assert.deepEqual(
    (await deliver(db, "parent", A)).map((r) => r.body),
    [
      '"Fix export" (fix), made from this, is done.',
      '"Try a workaround" (dropped), made from this, was closed without being done.',
    ],
  );
});

test("a person marks work done: finished, with what they said as its proof, under their name", async () => {
  const db = d1();
  const work = seed(db);
  work("mine");
  work("theirs", { account: "other" });
  // An author cannot take their own work, so before this they could only archive it.
  assert.deepEqual(await finish(db, "mine", { account: "me", at: T0, note: "  Shipped it  " }), {
    done: true,
  });
  const row = db.raw.prepare("SELECT status, outcome, markdown FROM work WHERE id = 'mine'").get();
  assert.equal(row.status, "done");
  assert.equal(row.outcome, "finished", "finished, not archived");
  const proof = db.raw
    .prepare("SELECT account_id, ok, note FROM proof WHERE work_id = 'mine'")
    .get();
  assert.deepEqual({ ...proof }, { account_id: "me", ok: 1, note: "Shipped it" });
  // Finished, so Reopen takes it back, as it does a hand-in.
  assert.ok("finishers" in (await reopen(db, "mine", { account: "me", at: T0, why: "not yet" })));

  assert.equal((await finish(db, "theirs", { account: "me", at: T0, note: "" })).status, 404);
  await finish(db, "mine", { account: "me", at: T0, note: "" });
  assert.equal((await finish(db, "mine", { account: "me", at: T0, note: "" })).status, 409);
});

test("marking work done waits while somebody is on it", async () => {
  const db = d1();
  seed(db)("busy");
  await next(db, A, { at: T0 });
  const r = await finish(db, "busy", { account: "me", at: T0, note: "" });
  assert.equal(r.status, 409);
  assert.match(r.error, /stop their agent first/);
  assert.equal(db.raw.prepare("SELECT status FROM work WHERE id = 'busy'").get().status, "ready");
});

test("a hand-in waits In review on its open pull request; the merge finishes it, a close sends it back", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  work("t2");
  work("theirs", { account: "other" });
  const pr = (state, refs, url = "https://github.com/o/r/pull/1") => ({
    provider: "github",
    url,
    repo: "o/r",
    number: 1,
    title: "Fix",
    branch: "pl-t1",
    state,
    refs,
  });
  const stateOfClaim = (id) =>
    db.raw.prepare("SELECT state FROM claim WHERE work_id = ?").get(id)?.state;
  const status = (id) => db.raw.prepare("SELECT status FROM work WHERE id = ?").get(id).status;

  // Another account's work is never touched, whatever the change names.
  assert.deepEqual(
    await linkChange(db, "me", pr("open", [{ id: "theirs", closes: true }]), T0),
    [],
  );

  await next(db, A, { at: T0 });
  const opened = await linkChange(db, "me", pr("open", [{ id: "t1", closes: true }]), T0);
  assert.equal(opened[0].linked, true);
  assert.equal(await waitsOnChange(db, "t1"), "merge");
  await handIn(db, "t1", A, { at: T0, note: "done", evidence: PROOF });
  assert.equal(stateOfClaim("t1"), "review", "the route leaves it here while the change is open");

  // Waiting three days is told once, in the run whose window crosses it.
  const nudgeAt = later(REVIEW_NUDGE_MS + 30 * 60 * 1000);
  assert.deepEqual(
    (await reviewsWaiting(db, nudgeAt, 60 * 60 * 1000)).map((r) => r.id),
    ["t1"],
  );
  assert.deepEqual(
    await reviewsWaiting(db, later(REVIEW_NUDGE_MS + 2 * 60 * 60 * 1000), 60 * 60 * 1000),
    [],
  );

  const merged = await linkChange(
    db,
    "me",
    pr("merged", [{ id: "t1", closes: true }]),
    later(1000),
  );
  assert.equal(merged[0].finished, true);
  assert.equal(merged[0].ended, "merged");
  assert.equal(status("t1"), "done");
  // The sender sends it again: nothing new happens.
  const again = await linkChange(db, "me", pr("merged", [{ id: "t1", closes: true }]), later(1500));
  assert.equal(again[0].finished, false);
  assert.equal(again[0].ended, "", "a repeat delivery is not news twice");
  assert.equal(stateOfClaim("t1"), undefined);

  // Closed without merging: the hand-in goes back to In progress for whoever had it.
  await next(db, A, { at: later(2000) });
  const url2 = "https://github.com/o/r/pull/2";
  await linkChange(db, "me", pr("open", [{ id: "t2", closes: true }], url2), later(2000));
  await handIn(db, "t2", A, { at: later(2000), note: "done", evidence: PROOF });
  const closed = await linkChange(
    db,
    "me",
    pr("closed", [{ id: "t2", closes: true }], url2),
    later(3000),
  );
  assert.equal(closed[0].back, true);
  assert.equal(closed[0].ended, "closed");
  assert.equal(stateOfClaim("t2"), "claimed");
  assert.equal(status("t2"), "ready");
  assert.equal(await waitsOnChange(db, "t2"), "");

  // Its news goes to its author, whoever it was sent to, and whoever holds or last held it.
  db.raw.prepare("UPDATE work SET to_account_id = 'other' WHERE id = 't2'").run();
  assert.deepEqual((await workPeople(db, "t2")).sort(), ["me", "other"]);
});

test("a merge finishes work nobody holds; a change that only refers to it does not", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  work("t2");
  const pr = (id, closes) => ({
    provider: "gitlab",
    url: `https://gitlab.com/g/p/-/merge_requests/${id}`,
    repo: "g/p",
    number: 1,
    title: "",
    branch: "",
    state: "merged",
    refs: [{ id, closes }],
  });
  assert.equal((await linkChange(db, "me", pr("t1", true), T0))[0].finished, true);
  assert.equal(db.raw.prepare("SELECT status FROM work WHERE id = 't1'").get().status, "done");
  assert.equal((await linkChange(db, "me", pr("t2", false), T0))[0].finished, false);
  assert.equal(db.raw.prepare("SELECT status FROM work WHERE id = 't2'").get().status, "ready");
});

test("a change that mentions work starts it, for its author or whoever it was sent to, and stops there", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  work("t2");
  db.raw.prepare("UPDATE work SET to_account_id = 'me' WHERE id = 't2'").run();
  const pr = (id, over) => ({
    provider: "gitlab",
    url: `https://gitlab.com/g/p/-/merge_requests/${id}`,
    repo: "g/p",
    number: 1,
    title: "Part 1",
    branch: "fix/x",
    state: "open",
    refs: [{ id, closes: false }],
    who: "octo",
    by: "",
    action: "opened",
    ...over,
  });
  const claim = (id) =>
    db.raw.prepare("SELECT account_id, state FROM claim WHERE work_id = ?").get(id);
  await linkChange(db, "me", pr("t1"), T0);
  assert.equal(claim("t1"), undefined, "nobody to give it to");
  await linkChange(db, "me", pr("t2"), T0);
  assert.deepEqual({ ...claim("t2") }, { account_id: "me", state: "claimed" });
  await linkChange(db, "me", pr("t2", { action: "ready" }), T0);
  assert.equal(claim("t2").state, "claimed", "its merge finishes nothing, so it never waits on it");
  const merged = await linkChange(db, "me", pr("t2", { state: "merged", action: "" }), T0);
  assert.equal(merged[0].finished, false);
  assert.equal(claim("t2").state, "claimed");
});

test("followers hear a work's news while they can open it", async () => {
  const db = d1();
  seed(db)("t1");
  db.raw
    .prepare(
      "INSERT INTO team (id, slug, name, created_by, created) VALUES ('team1', 'one', 'One', 'me', ?)",
    )
    .run(T0);
  db.raw.prepare("UPDATE work SET team_id = 'team1' WHERE id = 't1'").run();
  const member = db.raw.prepare(
    "INSERT INTO membership (team_id, account_id, role, joined) VALUES ('team1', 'other', 'member', ?)",
  );
  member.run(T0);
  await follow(db, "t1", "other", true, T0);
  await follow(db, "t1", "other", true, T0);
  assert.deepEqual((await workPeople(db, "t1")).sort(), ["me", "other"]);
  assert.deepEqual(await involved(db, "t1"), ["me"]);
  db.raw.prepare("DELETE FROM membership WHERE account_id = 'other'").run();
  assert.deepEqual(await workPeople(db, "t1"), ["me"], "left the team");
  member.run(T0);
  await follow(db, "t1", "other", false, T0);
  assert.deepEqual(await workPeople(db, "t1"), ["me"]);
});

test("past changes are linked as they stand: nothing moves, nothing is said, nothing twice", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  work("theirs", { account: "other" });
  const past = (n, state) => ({
    provider: "gitlab",
    url: `https://gitlab.com/g/p/-/merge_requests/${n}`,
    repo: "g/p",
    number: n,
    title: "Old",
    branch: "x",
    state,
    refs: [
      { id: "t1", closes: true },
      { id: "theirs", closes: true },
    ],
    who: "octo",
    opened: T0,
    updated: T0,
  });
  const list = [past(1, "merged"), past(2, "open")];
  assert.equal(await linkPast(db, "me", "k1", list), 2);
  assert.equal(await linkPast(db, "me", "k1", list), 0);
  assert.equal(db.raw.prepare("SELECT status FROM work WHERE id = 't1'").get().status, "ready");
  assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM task_event").get().n, 0);
  assert.deepEqual(
    db.raw
      .prepare("SELECT connection_id FROM code_link ORDER BY number")
      .all()
      .map((r) => r.connection_id),
    ["", "k1"],
    "a merged one gets no comment later",
  );
});

test("a change that closes the work is proof: a hand-in needs nothing else", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  work("t2");
  await next(db, A, { at: T0 });
  // Nothing linked: the gate stands.
  const refused = await handIn(db, "t1", A, { at: T0, note: "done", evidence: "" });
  assert.equal(refused.status, 400);
  const url = "https://github.com/o/r/pull/9";
  await linkChange(
    db,
    "me",
    {
      provider: "github",
      url,
      repo: "o/r",
      number: 9,
      title: "Fix",
      branch: "pl-t1",
      state: "open",
      refs: [{ id: "t1", closes: true }],
    },
    T0,
  );
  const ok = await handIn(db, "t1", A, { at: T0, note: "done", evidence: "" });
  assert.equal(ok.claim.state, "review");
  assert.equal(
    db.raw.prepare("SELECT evidence FROM claim WHERE work_id = 't1'").get().evidence,
    url,
    "the change stands in for the evidence nobody typed",
  );
  // A change that only refers to the work proves nothing.
  await next(db, A, { at: T0 });
  await linkChange(
    db,
    "me",
    {
      provider: "github",
      url: "https://github.com/o/r/pull/10",
      repo: "o/r",
      number: 10,
      title: "",
      branch: "",
      state: "open",
      refs: [{ id: "t2", closes: false }],
    },
    T0,
  );
  assert.equal((await handIn(db, "t2", A, { at: T0, note: "done", evidence: "" })).status, 400);
});

test("a change a hand-in linked finishes the work though it never names it", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  work("t2");
  const url = "https://gitlab.com/g/p/-/merge_requests/5";
  const mr = (state, refs) => ({
    provider: "gitlab",
    url,
    repo: "g/p",
    number: 5,
    title: "Payroll",
    branch: "feat/payroll",
    state,
    refs,
  });
  const claim = (id) => db.raw.prepare("SELECT state FROM claim WHERE work_id = ?").get(id)?.state;
  await next(db, A, { at: T0 });
  await linkChange(db, "me", mr("open", [{ id: "t1", closes: true }]), T0);
  await handIn(db, "t1", A, { at: T0, note: "done", evidence: PROOF, pr: url });
  assert.equal(await waitsOnChange(db, "t1"), "merge");
  // Its own webhooks say nothing of the work, or only mention it: it still waits.
  await linkChange(db, "me", mr("open", []), T0);
  await linkChange(db, "me", mr("open", [{ id: "t1", closes: false }]), T0);
  assert.equal(await waitsOnChange(db, "t1"), "merge");
  // Another account's webhook cannot move it.
  assert.deepEqual(await linkChange(db, "other", mr("merged", []), T0), []);
  assert.equal(claim("t1"), "review");
  const merged = await linkChange(db, "me", mr("merged", []), later(1000));
  assert.deepEqual(
    merged.map((m) => [m.id, m.finished]),
    [["t1", true]],
  );
  assert.equal(db.raw.prepare("SELECT status FROM work WHERE id = 't2'").get().status, "ready");
});

test("a change is read only through a connection of the caller or the work's team, on that repo", async () => {
  const db = d1();
  seed(db)("t1");
  const add = (id, team, account, provider, host, name) =>
    db.raw
      .prepare(
        `INSERT INTO code_connection (id, team_id, account_id, provider, host, name, created)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, team, account, provider, host, name, T0);
  const watch = (id, path) =>
    db.raw
      .prepare(
        "INSERT INTO code_repo (connection_id, project_id, path, hook_id) VALUES (?, '1', ?, '1')",
      )
      .run(id, path);
  add("mine", "", "me", "gitlab", "https://gitlab.com", "me");
  add("theirs", "", "other", "gitlab", "https://gitlab.com", "other");
  add("hub", "", "me", "github", "", "Acme");
  watch("mine", "g/p");
  watch("theirs", "g/p");
  const ids = async (provider, host, repo) =>
    (await connectionsFor(db, "t1", "me", { provider, host, repo })).map((k) => k.id);
  assert.deepEqual(await ids("gitlab", "https://gitlab.com", "G/p"), ["mine"]);
  assert.deepEqual(await ids("gitlab", "https://gitlab.com", "g/unwatched"), []);
  assert.deepEqual(await ids("gitlab", "https://git.example.com", "g/p"), []);
  assert.deepEqual(await ids("github", "https://github.com", "acme/shop"), ["hub"]);
});

test("opened as no draft is In review for a person's hold, never for an agent still working", async () => {
  const db = d1();
  const work = seed(db);
  work("t1");
  work("t2");
  const pr = (id, over) => ({
    provider: "github",
    url: `https://github.com/o/r/pull/${id}`,
    repo: "o/r",
    number: 1,
    title: id,
    branch: `pl-${id}`,
    state: "open",
    refs: [{ id, closes: true }],
    by: "me",
    action: "opened",
    draft: false,
    ...over,
  });
  const claim = (id) => db.raw.prepare("SELECT state FROM claim WHERE work_id = ?").get(id)?.state;
  await next(db, A, { at: T0 });
  await linkChange(db, "me", pr("t1"), T0);
  assert.equal(claim("t1"), "claimed");
  await linkChange(db, "me", pr("t2"), T0);
  assert.equal(claim("t2"), "review");
  // Marked ready while its agent still has it: the agent can report and hand in, once.
  await linkChange(db, "me", pr("t1", { action: "ready" }), T0);
  assert.equal(claim("t1"), "review");
  assert.ok(await renew(db, "t1", A, { at: T0, note: "tests" }));
  assert.ok((await handIn(db, "t1", A, { at: T0, note: "done", evidence: PROOF })).claim);
  assert.equal((await handIn(db, "t1", A, { at: T0, note: "done", evidence: PROOF })).status, 409);
});

test("a commit pushed to the default branch finishes the work it fixes, and says it was pushed", async () => {
  const db = d1();
  seed(db)("t1");
  const moved = await linkChange(
    db,
    "me",
    {
      provider: "gitlab",
      url: "https://gitlab.com/g/p/-/commit/abc",
      repo: "g/p",
      number: 0,
      title: "Fixes t1",
      branch: "main",
      state: "merged",
      refs: [{ id: "t1", closes: true }],
      commit: true,
    },
    T0,
  );
  assert.equal(moved[0].finished, true);
  const line = db.raw
    .prepare("SELECT body FROM task_event WHERE work_id = 't1' AND kind = 'noted'")
    .get().body;
  assert.match(line, /^Commit “Fixes t1” pushed to main: /);
});

test("a change moves the work as Linear does: opened takes it, ready is In review, merged is Done", async () => {
  const db = d1();
  seed(db)("t2");
  const pr = (over) => ({
    provider: "github",
    url: "https://github.com/o/r/pull/9",
    repo: "o/r",
    number: 9,
    title: "Fix t2",
    branch: "pl-t2-fix",
    state: "open",
    refs: [{ id: "t2", closes: true }],
    who: "octo",
    by: "me",
    ...over,
  });
  const claim = () =>
    db.raw.prepare("SELECT account_id, state FROM claim WHERE work_id = 't2'").get();
  await linkChange(db, "me", pr({ action: "opened" }), T0);
  assert.deepEqual({ ...claim() }, { account_id: "me", state: "claimed" });
  const opened = db.raw
    .prepare("SELECT body FROM task_event WHERE work_id = 't2' AND kind = 'noted'")
    .get().body;
  assert.match(opened, /^Pull request “Fix t2” opened by octo: /);
  await linkChange(db, "me", pr({ action: "ready" }), T0);
  assert.equal(claim().state, "review");
  await linkChange(db, "me", pr({ action: "draft" }), T0);
  assert.equal(claim().state, "claimed");
  const moved = await linkChange(db, "me", pr({ state: "merged", action: "" }), T0);
  assert.equal(moved[0].finished, true);
  assert.equal(claim(), undefined);
  const proof = db.raw.prepare("SELECT detail, writeup FROM proof WHERE work_id = 't2'").get();
  assert.equal(proof.detail, "https://github.com/o/r/pull/9");
  assert.match(proof.writeup, /merged/);
});

test("a change from somebody not linked here says so, and takes nothing", async () => {
  const db = d1();
  seed(db)("t3");
  await linkChange(
    db,
    "me",
    {
      provider: "github",
      url: "https://github.com/o/r/pull/10",
      repo: "o/r",
      number: 10,
      title: "Fix t3",
      branch: "x",
      state: "open",
      refs: [{ id: "t3", closes: true }],
      who: "stranger",
      by: "",
      action: "opened",
    },
    T0,
  );
  assert.equal(db.raw.prepare("SELECT 1 FROM claim WHERE work_id = 't3'").get(), undefined);
  const line = db.raw
    .prepare("SELECT body FROM task_event WHERE work_id = 't3' AND kind = 'noted'")
    .get().body;
  assert.match(line, /opened by stranger \(not linked to anyone here\): /);
});

test("changes asked for on a linked change send the work back to In progress, with the words", async () => {
  const db = d1();
  seed(db)("t4");
  const pr = {
    provider: "github",
    url: "https://github.com/o/r/pull/11",
    repo: "o/r",
    number: 11,
    title: "Fix t4",
    branch: "pl-t4-x",
    state: "open",
    refs: [{ id: "t4", closes: true }],
    by: "me",
    who: "me-on-github",
  };
  await linkChange(db, "me", { ...pr, action: "opened" }, T0);
  await linkChange(db, "me", { ...pr, action: "ready" }, T0);
  const state = () => db.raw.prepare("SELECT state FROM claim WHERE work_id = 't4'").get().state;
  assert.equal(state(), "review");
  const approved = await reviewChange(
    db,
    "me",
    { url: pr.url, changes: false, text: "ann approved pull request #11", provider: "github" },
    T0,
  );
  assert.deepEqual(approved, [{ id: "t4", back: false }]);
  assert.equal(state(), "review");
  const back = await reviewChange(
    db,
    "me",
    {
      url: pr.url,
      changes: true,
      text: "ann asked for changes\n- a.ts:3: rename this",
      provider: "github",
    },
    T0,
  );
  assert.deepEqual(back, [{ id: "t4", back: true }]);
  assert.equal(state(), "claimed");
  // The same review delivered again (two connections on one project) is not written twice.
  await reviewChange(
    db,
    "me",
    {
      url: pr.url,
      changes: true,
      text: "ann asked for changes\n- a.ts:3: rename this",
      provider: "github",
    },
    T0,
  );
  const lines = db.raw
    .prepare("SELECT body FROM task_event WHERE work_id = 't4' AND kind = 'noted' ORDER BY rowid")
    .all()
    .map((r) => r.body);
  assert.ok(lines.at(-1).includes("a.ts:3: rename this"));
  assert.equal(lines.filter((l) => l.includes("rename this")).length, 1);
  const via = db.raw
    .prepare("SELECT DISTINCT via FROM task_event WHERE work_id = 't4' AND kind = 'noted'")
    .all()
    .map((r) => r.via);
  assert.deepEqual(via, ["github"], "every line the pull request wrote is GitHub's");
  // Someone who may not move the work changes nothing.
  assert.deepEqual(
    await reviewChange(db, "other", { url: pr.url, changes: true, text: "x" }, T0),
    [],
  );
});

test("checks are kept per workflow, and a held change's first failure goes on its thread", async () => {
  const db = d1();
  seed(db)("t5");
  const url = "https://github.com/o/r/pull/12";
  await linkChange(
    db,
    "me",
    {
      provider: "github",
      url,
      repo: "o/r",
      number: 12,
      title: "Fix t5",
      branch: "pl-t5-x",
      state: "open",
      refs: [{ id: "t5", closes: true }],
      by: "me",
      who: "me",
      action: "opened",
    },
    T0,
  );
  await setChecks(db, "me", { urls: [url], name: "ci", state: "passing", link: "" }, T0);
  await setChecks(
    db,
    "me",
    { urls: [url], name: "lint", state: "failing", link: "https://x/9" },
    T0,
  );
  await setChecks(
    db,
    "me",
    { urls: [url], name: "lint", state: "failing", link: "https://x/10" },
    T0,
  );
  const row = db.raw.prepare("SELECT checks FROM code_link WHERE work_id = 't5'").get();
  assert.deepEqual(JSON.parse(row.checks), { ci: "passing", lint: "failing", "!": "1" });
  // An older run finishing after a newer one changes nothing.
  await setChecks(
    db,
    "me",
    { urls: [url], name: "build", state: "passing", link: "", run: 50 },
    T0,
  );
  await setChecks(
    db,
    "me",
    { urls: [url], name: "build", state: "failing", link: "", run: 52 },
    T0,
  );
  await setChecks(
    db,
    "me",
    { urls: [url], name: "build", state: "passing", link: "", run: 51 },
    T0,
  );
  assert.equal(
    JSON.parse(
      db.raw.prepare("SELECT checks FROM code_link WHERE work_id = 't5' AND url = ?").get(url)
        .checks,
    ).build,
    "failing",
  );
  // A rerun failing after running between says nothing more; all passing then failing says it again.
  const told = () =>
    db.raw
      .prepare(
        "SELECT COUNT(*) AS n FROM task_event WHERE work_id = 't5' AND body LIKE 'ci failed%'",
      )
      .get().n;
  const all = async (state, run) => {
    for (const name of ["ci", "lint", "build"])
      await setChecks(db, "me", { urls: [url], name, state, link: "", run }, T0);
  };
  await all("passing", 60);
  await setChecks(db, "me", { urls: [url], name: "ci", state: "failing", link: "", run: 61 }, T0);
  await setChecks(db, "me", { urls: [url], name: "ci", state: "running", link: "", run: 62 }, T0);
  await setChecks(db, "me", { urls: [url], name: "ci", state: "failing", link: "", run: 62 }, T0);
  assert.equal(told(), 1);
  await all("passing", 70);
  await setChecks(db, "me", { urls: [url], name: "ci", state: "failing", link: "", run: 71 }, T0);
  assert.equal(told(), 2);
  // A GitLab branch pipeline finds the open change by its branch.
  await linkChange(
    db,
    "me",
    {
      provider: "gitlab",
      url: "https://gitlab.com/o/r/-/merge_requests/2",
      repo: "o/r",
      number: 2,
      title: "Fix t5 on GitLab",
      branch: "pl-t5-gl",
      state: "open",
      refs: [{ id: "t5", closes: true }],
    },
    T0,
  );
  assert.deepEqual(
    await setChecks(
      db,
      "me",
      { urls: [], repo: "o/r", branch: "pl-t5-gl", name: "pipeline", state: "running", link: "" },
      T0,
    ),
    ["t5"],
  );
  const failed = db.raw
    .prepare(
      "SELECT body FROM task_event WHERE work_id = 't5' AND kind = 'noted' AND body LIKE 'lint failed%'",
    )
    .all();
  assert.equal(failed.length, 1);
});

/** A team's work, taken and handed in by an agent of "me"; `on` is the team's review setting. */
async function teamHandIn(on) {
  const db = d1();
  seed(db)("t1");
  db.raw.exec(`INSERT INTO team (id, slug, name, created_by, created, review_first)
      VALUES ('tr', 'tr', 'T', 'me', '${T0}', ${on});
    INSERT INTO membership (team_id, account_id, joined) VALUES ('tr', 'me', '${T0}'), ('tr', 'other', '${T0}');
    UPDATE work SET team_id = 'tr' WHERE id = 't1';`);
  await next(db, A, { at: T0 });
  await handIn(db, "t1", A, { at: T0, note: "done", evidence: PROOF });
  return db;
}
const change = (o = {}) => ({
  url: "https://github.com/o/r/pull/7",
  provider: "github",
  repo: "o/r",
  number: 7,
  title: "",
  state: "open",
  connection: "",
  ...o,
});

test("a team that reviews finished work holds an agent's hand-in, unless its change merged", async () => {
  assert.equal(await waitsOnChange(await teamHandIn(0), "t1"), "", "off: straight to Done");
  const db = await teamHandIn(1);
  assert.equal(await waitsOnChange(db, "t1"), "person");
  await keepChange(db, "t1", change({ state: "merged", title: "Fix" }), T0);
  assert.equal(await waitsOnChange(db, "t1"), "", "a merge is a review");

  const own = await teamHandIn(1);
  own.raw.exec("UPDATE claim SET agent_id = 'person-me'");
  assert.equal(await waitsOnChange(own, "t1"), "", "a person's own work is not held");
});

test("a teammate approves work in review, and it is Done under whoever did it", async () => {
  const db = await teamHandIn(1);
  // A passing build is not an approval.
  assert.equal((await finish(db, "t1", { account: "me", at: T0, note: "CI" })).status, 409);
  assert.deepEqual(
    await finish(db, "t1", { account: "other", at: later(1), note: "", approve: true }),
    { done: true },
  );
  assert.equal(await stateIn(db, "t1"), "done");
  const proof = db.raw.prepare("SELECT account_id, detail FROM proof WHERE work_id = 't1'").get();
  assert.equal(proof.account_id, "me");
  assert.match(proof.detail, /41 pass/);
  assert.equal(
    db.raw.prepare("SELECT account_id FROM task_event WHERE body = 'Approved.'").get().account_id,
    "other",
  );
});

test("work in review is sent back with a reason, and is Ready again", async () => {
  const db = await teamHandIn(1);
  assert.equal(await stateIn(db, "t1"), "review");
  const r = await reopen(db, "t1", { account: "other", at: later(1), why: "The total is wrong" });
  assert.deepEqual(r, { finishers: ["me"], review: true });
  assert.equal(await stateIn(db, "t1"), "ready");
  const again = await next(db, B, { at: later(2) });
  assert.match(again.task.markdown, /sent back: The total is wrong/);
  // Work somebody is still doing is not in review.
  assert.equal((await reopen(db, "t1", { account: "other", at: later(3), why: "x" })).status, 409);
});

test("a change nobody could read holds the work for a person until it can be read", async () => {
  const db = await teamHandIn(0);
  await keepChange(db, "t1", change(), T0);
  assert.equal(await waitsOnChange(db, "t1"), "person");
  assert.deepEqual(await heldChanges(db), [], "no connection could read it yet");
  db.raw.exec(`INSERT INTO code_connection (id, account_id, team_id, provider, external_id, created)
    VALUES ('k', 'me', 'tr', 'github', '1', '${T0}')`);
  assert.deepEqual(
    (await heldChanges(db)).map((h) => ({ ...h })),
    [{ id: "t1", url: change().url, account_id: "me" }],
  );
  // Its webhook arrives: it is an ordinary merge from here.
  const [m] = await linkChange(
    db,
    "me",
    { ...change({ title: "Fix", state: "merged" }), branch: "", refs: [] },
    later(1),
  );
  assert.equal(m.finished, true);
  assert.equal(await stateIn(db, "t1"), "done");
});
