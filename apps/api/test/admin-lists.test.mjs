// Superadmin's lists, against a real SQLite with every migration: who pays, every team, and what
// admins did.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { adminEvents, record, subscriptions, teams } from "../src/admin-lists.ts";
import { overview } from "../src/admin-overview.ts";

const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), "..", "migrations");

function d1() {
  const sql = new DatabaseSync(":memory:");
  for (const f of readdirSync(MIGRATIONS).sort())
    sql.exec(readFileSync(join(MIGRATIONS, f), "utf8"));
  const people = sql.prepare(
    "INSERT INTO account (id, token_hash, created, name, email) VALUES (?, ?, '2026-01-01', ?, ?)",
  );
  for (const [id, name] of [
    ["ada", "Ada"],
    ["ivan", "Ivan"],
    ["mei", ""],
    ["sam", "Sam"],
  ])
    people.run(id, `h-${id}`, name, `${id}@example.com`);
  return {
    raw: sql,
    prepare(q) {
      const stmt = sql.prepare(q);
      const bound = (args) => ({
        first: async () => stmt.get(...args) ?? null,
        all: async () => ({ results: stmt.all(...args) }),
        run: async () => stmt.run(...args),
      });
      return { ...bound([]), bind: (...args) => bound(args) };
    },
  };
}

test("a subscription is paying, cancelled and still on, or ended; a gift is none of them", async () => {
  const db = d1();
  db.raw.exec(`
    UPDATE account SET plan = 'solo', subscription_id = 's1', plan_since = '2026-05-01' WHERE id = 'ada';
    UPDATE account SET plan = 'lapsed', subscription_id = 's2' WHERE id = 'ivan';
    UPDATE account SET plan = 'solo', plan_until = '2027-06-01' WHERE id = 'mei';
    UPDATE account SET plan = 'solo', subscription_id = 's4', plan_until = '2027-06-01' WHERE id = 'sam';
    INSERT INTO team (id, slug, name, created, created_by, plan, subscription_id, plan_ends, seats)
      VALUES ('t1', 'acme', 'Acme', '2026-02-01', 'mei', 'team', 's3', '2027-02-01', 10);
    INSERT INTO membership (team_id, account_id, role, joined) VALUES ('t1', 'mei', 'owner', '2026-02-01');
    INSERT INTO membership (team_id, account_id, role, joined) VALUES ('t1', 'ada', 'member', '2026-02-02');
  `);
  const all = await subscriptions(db, {});
  assert.deepEqual(
    all.subscriptions.map((s) => [s.name, s.state]),
    [
      ["Acme", "ending"],
      ["Ada", "paying"],
      ["Ivan", "ended"],
      ["Sam", "ended"],
    ],
    "what is about to end comes first, and a plan given to somebody who used to pay is not paid for",
  );
  const acme = all.subscriptions[0];
  assert.deepEqual([acme.account_id, acme.members, acme.seats], ["mei", 2, 10]);
  assert.deepEqual(all.counts, { paying: 1, ending: 1, ended: 2, premium: 1, solo: 1 });
  const found = await subscriptions(db, { q: "MEI@", state: "ending" });
  assert.deepEqual(
    found.subscriptions.map((s) => s.id),
    ["t1"],
    "a team is found by its owner",
  );
  assert.equal(found.counts.paying, 1, "the counts stay everybody's while the list is filtered");
  assert.equal((await teams(db, {})).teams[0].owner, "mei@example.com");
  assert.equal((await teams(db, { plan: "free" })).total, 0);
});

test("a plan paid by invoice is a subscription until its date", async () => {
  const db = d1();
  db.raw.exec(`
    UPDATE account SET plan = 'solo', plan_until = '2999-01-01T00:00:00.000Z', plan_invoiced = 1 WHERE id = 'ada';
    UPDATE account SET plan = 'solo', plan_until = '2020-01-01T00:00:00.000Z', plan_invoiced = 1 WHERE id = 'ivan';
    UPDATE account SET plan = 'solo', plan_until = '2999-01-01T00:00:00.000Z' WHERE id = 'mei';
    UPDATE account SET plan = 'solo', subscription_id = 's4', plan_invoiced = 1 WHERE id = 'sam';
  `);
  const all = await subscriptions(db, {});
  assert.deepEqual(
    all.subscriptions.map((s) => [s.id, s.state, s.invoiced, s.ends]).sort(),
    [
      ["ada", "paying", 1, "2999-01-01T00:00:00.000Z"],
      ["ivan", "ended", 1, "2020-01-01T00:00:00.000Z"],
      ["sam", "paying", 0, ""],
    ],
    "one given free isn't here, and one who went on to pay by card is no longer by invoice",
  );
  assert.deepEqual(all.counts, { paying: 2, ending: 0, ended: 1, premium: 0, solo: 2 });
  const now = await overview(db, "2027-01-01T00:00:00.000Z");
  assert.deepEqual([now.paying, now.given], [2, 1]);
});

test("the record pages, reads one account alone, and forgets who a deleted account was", async () => {
  const db = d1();
  for (let i = 0; i < 52; i++)
    await record(db, { by: "ada", action: "mail_pause", at: "2027-01-01T00:00:00.000Z" });
  await record(db, {
    by: "ada",
    action: "view",
    subject: "ivan",
    at: "2027-01-02",
    detail: "Stuck",
  });
  const first = await adminEvents(db, {});
  assert.equal(first.events.length, 50);
  assert.deepEqual(
    [first.events[0].by, first.events[0].did, first.events[0].to, first.events[0].detail],
    ["Ada", "viewed the hub of", "Ivan", "Stuck"],
  );
  const rest = await adminEvents(db, { cursor: first.next_cursor });
  assert.deepEqual([rest.events.length, rest.next_cursor], [3, null]);
  assert.equal((await adminEvents(db, { subject: "ivan" })).events.length, 1);
  db.raw.exec("UPDATE account SET deleted_at = '2027-01-03', name = '' WHERE id = 'ivan'");
  const gone = (await adminEvents(db, {})).events[0];
  assert.deepEqual([gone.to, gone.account_id], ["a deleted account", ""]);
});
