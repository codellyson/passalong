// Superadmin's authenticator app and the look at a customer's hub, against a real SQLite with every
// migration.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { seal, unseal } from "../src/connect.ts";
import {
  checkSecond,
  codeAt,
  dropSecond,
  secondState,
  startSecond,
  stepOf,
  stillPassed,
} from "../src/second-factor.ts";
import { endView, enterView, readOnly, startView, viewOf } from "../src/support-view.ts";

const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), "..", "migrations");

function d1() {
  const sql = new DatabaseSync(":memory:");
  for (const f of readdirSync(MIGRATIONS).sort())
    sql.exec(readFileSync(join(MIGRATIONS, f), "utf8"));
  const db = {
    raw: sql,
    prepare(q) {
      const stmt = sql.prepare(q);
      // D1 takes `?1` used twice as one value; node:sqlite binds those by position too.
      const bound = (args) => ({
        first: async () => stmt.get(...args) ?? null,
        all: async () => ({ results: stmt.all(...args) }),
        run: async () => ({ meta: { changes: Number(stmt.run(...args).changes) } }),
      });
      return { ...bound([]), bind: (...args) => bound(args) };
    },
    batch: (all) => Promise.all(all.map((s) => s.run())),
  };
  const add = sql.prepare(
    "INSERT INTO account (id, token_hash, created, name) VALUES (?, ?, ?, ?)",
  );
  add.run("ada", "h1", "2026-01-01T00:00:00.000Z", "Ada");
  add.run("ivan", "h2", "2026-01-01T00:00:00.000Z", "Ivan");
  return db;
}

const NOW = "2027-01-01T12:00:00.000Z";
const after = (s) => new Date(Date.parse(NOW) + s * 1000).toISOString();
const sealer = { seal: (t) => seal("k", t), open: (t) => unseal("k", t) };
const codeFor = (secret, at) => codeAt(secret, stepOf(at));

async function setUp(db) {
  const { secret } = await startSecond(db, "ada", "ada@example.com", NOW, sealer);
  const first = await checkSecond(db, "ada", await codeFor(secret, NOW), NOW, sealer);
  return { secret, first };
}

test("codes are the ones every authenticator app makes (RFC 6238, appendix B)", async () => {
  // "12345678901234567890" in base32, and the published codes' last six digits.
  const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  for (const [seconds, code] of [
    [59, "287082"],
    [1111111109, "081804"],
    [1111111111, "050471"],
    [1234567890, "005924"],
    [2000000000, "279037"],
    [20000000000, "353130"],
  ])
    assert.equal(await codeAt(secret, Math.floor(seconds / 30)), code);
});

test("the first right code finishes setting up, and only then is anything asked for it", async () => {
  const db = d1();
  const made = await startSecond(db, "ada", "ada@example.com", NOW, sealer);
  assert.match(made.uri, /^otpauth:\/\/totp\/Passalong%20superadmin%3Aada%40example\.com\?secret=/);
  assert.equal((await secondState(db, "ada", NOW, NOW)).passed, false, "not set up is not passed");
  assert.ok(
    !db.raw.prepare("SELECT secret FROM admin_second").get().secret.includes(made.secret),
    "the secret is kept encrypted",
  );
  const r = await checkSecond(db, "ada", await codeFor(made.secret, NOW), NOW, sealer);
  assert.equal(r.how, "set_up");
  assert.equal(r.recovery.length, 8);
  assert.equal(
    await startSecond(db, "ada", "x", NOW, sealer),
    null,
    "no second app over the first",
  );
  assert.deepEqual(await secondState(db, "ada", NOW, NOW), {
    ready: true,
    passed: true,
    until: after(12 * 3600),
    recovery: 8,
  });
});

test("a code works once, and is good half a minute either side", async () => {
  const db = d1();
  const { secret } = await setUp(db);
  const again = await checkSecond(db, "ada", await codeFor(secret, NOW), NOW, sealer);
  assert.match(again.error, /already used/);
  const next = after(60);
  const ahead = await codeFor(secret, after(90));
  assert.equal((await checkSecond(db, "ada", ahead, next, sealer)).ok, true);
  const old = await codeFor(secret, after(60));
  assert.equal((await checkSecond(db, "ada", old, next, sealer)).ok, false, "and never backwards");
  const far = await codeFor(secret, after(600));
  assert.equal((await checkSecond(db, "ada", far, after(300), sealer)).ok, false);
});

test("five wrong codes stop every code for fifteen minutes, the right one included", async () => {
  const db = d1();
  const { secret } = await setUp(db);
  const at = after(60);
  const right = await codeFor(secret, at);
  const wrong = right === "000000" ? "000001" : "000000";
  for (let i = 0; i < 5; i++)
    assert.equal((await checkSecond(db, "ada", wrong, at, sealer)).status, 400);
  assert.equal((await checkSecond(db, "ada", right, at, sealer)).status, 429);
  const later = after(60 + 15 * 60 + 1);
  assert.equal(
    (await checkSecond(db, "ada", wrong, later, sealer)).status,
    400,
    "then it starts over",
  );
  assert.equal(
    (await checkSecond(db, "ada", await codeFor(secret, later), later, sealer)).ok,
    true,
  );
});

test("a recovery code works once, however it is typed, and never another's", async () => {
  const db = d1();
  const { first } = await setUp(db);
  const code = first.recovery[0];
  const typed = ` ${code.replaceAll("-", " ").toUpperCase()} `;
  assert.equal((await checkSecond(db, "ada", typed, after(1), sealer)).how, "recovery");
  assert.equal((await checkSecond(db, "ada", code, after(2), sealer)).ok, false);
  assert.equal((await secondState(db, "ada", "", NOW)).recovery, 7);
  assert.equal((await checkSecond(db, "ivan", first.recovery[1], NOW, sealer)).status, 409);
});

test("a sign-in's code runs out, and taking the app off ends every sign-in's", async () => {
  assert.equal(stillPassed("", NOW), false);
  assert.equal(stillPassed(NOW, after(12 * 3600 - 1)), true);
  assert.equal(stillPassed(NOW, after(12 * 3600)), false);
  const db = d1();
  await setUp(db);
  db.raw.exec(`INSERT INTO session (hash, account_id, created, expires, second)
    VALUES ('s', 'ada', '${NOW}', '2028-01-01', '${NOW}')`);
  assert.equal(await dropSecond(db, "ada"), true);
  assert.equal(db.raw.prepare("SELECT second FROM session").get().second, "");
  assert.equal((await secondState(db, "ada", NOW, NOW)).ready, false);
});

test("a look opens once, within a minute, for half an hour, and ends when it is left", async () => {
  const db = d1();
  const start = (ticket, at) =>
    startView(db, { id: ticket, ticket, admin: "ada", account: "ivan", reason: "why", at });
  await start("t1", NOW);
  assert.equal(await viewOf(db, "", NOW), null, "an unopened look is nobody's sign-in");
  assert.equal(await enterView(db, "t1", "c1", after(30)), true);
  assert.equal(await enterView(db, "t1", "c2", after(31)), false, "the link works once");
  assert.equal((await viewOf(db, "c1", after(60))).account_id, "ivan");
  assert.equal(await viewOf(db, "c1", after(30 + 30 * 60)), null, "and it ends by itself");
  await endView(db, "c1", after(90));
  assert.equal(await viewOf(db, "c1", after(91)), null);

  await start("t2", NOW);
  assert.equal(await enterView(db, "t2", "c3", after(61)), false, "too late");
  await start("t3", NOW);
  await enterView(db, "t3", "c4", NOW);
  db.raw.exec("UPDATE account SET deleted_at = '2027-01-01' WHERE id = 'ivan'");
  assert.equal(await viewOf(db, "c4", after(1)), null, "a deleted account is not looked at");
});

test("the database a look is given reads, and drops every write", async () => {
  const db = d1();
  const seen = readOnly(db);
  const name = () => db.raw.prepare("SELECT name FROM account WHERE id = 'ivan'").get().name;
  assert.equal(
    (await seen.prepare("SELECT name FROM account WHERE id = ?").bind("ivan").first()).name,
    "Ivan",
  );
  const change = "UPDATE account SET name = 'X' WHERE id = ?";
  assert.equal((await seen.prepare(change).bind("ivan").run()).meta.changes, 0);
  assert.equal(await seen.prepare(`${change} RETURNING name`).bind("ivan").first(), null);
  await seen.prepare("  delete FROM account").run();
  await seen.prepare("WITH x AS (SELECT 1) UPDATE account SET name = 'X'").run();
  const answers = await seen.batch([
    seen.prepare(change).bind("ivan"),
    seen.prepare(change).bind("ada"),
  ]);
  assert.equal(answers.length, 2);
  assert.throws(() => seen.exec("DELETE FROM account"));
  assert.equal(name(), "Ivan");
});
