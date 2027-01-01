// Superadmin's first page, against a real SQLite with every migration: what it counts, and that the
// routes behind it answer nobody but an admin at superadmin's own address.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { overview, SIGNUP_DAYS } from "../src/admin-overview.ts";

const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), "..", "migrations");

function d1() {
  const sql = new DatabaseSync(":memory:");
  for (const f of readdirSync(MIGRATIONS).sort())
    sql.exec(readFileSync(join(MIGRATIONS, f), "utf8"));
  return {
    raw: sql,
    prepare(q) {
      const stmt = sql.prepare(q);
      const bound = (args) => ({
        first: async () => stmt.get(...args) ?? null,
        all: async () => ({ results: stmt.all(...args) }),
      });
      return { ...bound([]), bind: (...args) => bound(args) };
    },
  };
}

const NOW = "2026-07-30T12:00:00.000Z";

test("an empty Passalong is all zeros, with a day for every day", async () => {
  const o = await overview(d1(), NOW);
  assert.equal(o.accounts, 0);
  assert.equal(o.paying + o.given, 0);
  assert.equal(o.signups.length, SIGNUP_DAYS);
  assert.deepEqual(o.signups[0], { day: "2026-07-01", n: 0 });
  assert.deepEqual(o.signups.at(-1), { day: "2026-07-30", n: 0 });
});

test("it counts who is here, who is active, and plans by how they came", async () => {
  const db = d1();
  const add = db.raw.prepare("INSERT INTO account (id, token_hash, created) VALUES (?, ?, ?)");
  add.run("old", "h1", "2026-01-01T00:00:00.000Z");
  add.run("before", "h2", "2026-07-20T00:00:00.000Z");
  add.run("new", "h3", "2026-07-29T08:00:00.000Z");
  add.run("gone", "h4", "2026-07-29T09:00:00.000Z");
  db.raw.exec(`
    UPDATE account SET deleted_at = '2026-07-29T10:00:00.000Z' WHERE id = 'gone';
    UPDATE account SET plan = 'solo', subscription_id = 's1' WHERE id = 'old';
    UPDATE account SET plan = 'solo', plan_until = '2026-09-01T00:00:00.000Z' WHERE id = 'new';
    UPDATE account SET plan = 'solo', plan_until = '2026-07-01T00:00:00.000Z',
      suspended_at = '2026-07-21T00:00:00.000Z' WHERE id = 'before';
    INSERT INTO token (id, account_id, name, hash, created, last_used)
      VALUES ('k1', 'old', 'laptop', 'th', '2026-01-05T00:00:00.000Z', '2026-07-28T00:00:00.000Z');
    INSERT INTO session (hash, account_id, created, expires)
      VALUES ('s', 'before', '2026-07-20T00:00:00.000Z', '2026-08-20T00:00:00.000Z');
  `);
  const o = await overview(db, NOW);
  assert.equal(o.accounts, 3, "a deleted account is not one");
  assert.equal(o.joined, 1);
  assert.equal(o.joined_before, 1);
  assert.equal(o.active, 1, "a tool used this week; a session from last week is not this week");
  assert.equal(o.paying, 1);
  assert.equal(o.given, 1, "a gift that has ended is no longer given");
  assert.equal(o.suspended, 1);
  assert.deepEqual(
    o.signups.filter((d) => d.n),
    [
      { day: "2026-07-20", n: 1 },
      { day: "2026-07-29", n: 1 },
    ],
  );
});

const src = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "..", "src", "index.ts"),
  "utf8",
);

test("nobody's hub is looked at without a reason, a record of it first, and never an admin's", () => {
  const at = src.indexOf('app.post("/v1/admin/users/:id/view"');
  const route = src.slice(at, src.indexOf("\n});", at));
  const order = [
    "Say why you need to look.",
    "await isAdmin(",
    "await record(",
    "await startView(",
  ];
  const found = order.map((s) => route.indexOf(s));
  assert.ok(
    found.every((n) => n > 0),
    "each is there",
  );
  assert.deepEqual(
    found,
    found.toSorted((x, y) => x - y),
    "and in that order",
  );
});

test("signing in there makes no session for somebody who isn't an admin", () => {
  const login = src.slice(src.indexOf('app.post("/v1/auth/login"'));
  const refusal = login.indexOf("This account doesn't run Passalong.");
  assert.ok(refusal > 0 && refusal < login.indexOf("startSession("), "refused before the session");
  assert.ok(login.indexOf("verifyPassword") < refusal, "and only once the password is right");
});
