// Making a team when its name is a common one (new-team.ts), against a real SQLite with every
// migration. Until 2027-01-01 the fiftieth "My team" answered 500 and left an account with no team.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { isTaken, newTeam, slugify } from "../src/new-team.ts";

const MIGRATIONS = new URL("../migrations/", import.meta.url);
const AT = "2027-01-01T09:00:00.000Z";

/** D1 as new-team.ts uses it: a batch is one transaction, and every call is counted. */
function world() {
  const sql = new DatabaseSync(":memory:");
  for (const f of readdirSync(MIGRATIONS).sort())
    sql.exec(readFileSync(new URL(f, MIGRATIONS), "utf8"));
  sql.exec("PRAGMA foreign_keys = ON");
  const db = {
    sql,
    calls: 0,
    /** Runs once, just after the next look for a slug: somebody else getting there first. */
    meanwhile: null,
    async batch(all) {
      db.calls++;
      sql.exec("BEGIN");
      try {
        for (const s of all) s.now();
        sql.exec("COMMIT");
      } catch (e) {
        sql.exec("ROLLBACK");
        throw new Error(`D1_ERROR: ${e.message}: SQLITE_CONSTRAINT`);
      }
    },
    prepare: (q) => ({
      bind: (...args) => ({
        now: () => sql.prepare(q).run(...args),
        all: async () => {
          db.calls++;
          const results = sql.prepare(q).all(...args);
          db.meanwhile?.();
          db.meanwhile = null;
          return { results };
        },
      }),
    }),
  };
  sql.exec(`INSERT INTO account (id, token_hash, created) VALUES ('ada', 'h1', '${AT}')`);
  return db;
}

let made = 0;
const taken = (db, slug) =>
  db.sql
    .prepare("INSERT INTO team (id, slug, name, created_by, created) VALUES (?, ?, 'x', 'ada', ?)")
    .run(`t${++made}`, slug, AT);
const team = (over = {}) => ({
  id: `n${++made}`,
  name: "My team",
  account: "ada",
  at: AT,
  ...over,
});
/** Different letters each time, as the real ones are. */
const letters = () => {
  let n = 0;
  return (len) => String(++n).padStart(len, "q");
};
const signUp = (db, id) =>
  db
    .prepare("INSERT INTO account (id, token_hash, created) VALUES (?, ?, ?)")
    .bind(id, `h-${id}`, AT);
const count = (db, table, where = "1") =>
  db.sql.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`).get().n;

test("a name nobody has keeps its plain slug, and its maker is the owner", async () => {
  const db = world();
  const t = team({ name: "Halden Lamps" });
  assert.equal(await newTeam(db, t, letters()), "halden-lamps");
  assert.deepEqual(
    { ...db.sql.prepare("SELECT account_id, role FROM membership WHERE team_id = ?").get(t.id) },
    { account_id: "ada", role: "owner" },
  );
});

test("a taken name gets the first number nobody has", async () => {
  const db = world();
  for (const s of ["my-team", "my-team-2", "my-team-4"]) taken(db, s);
  assert.equal(await newTeam(db, team(), letters()), "my-team-3");
  assert.equal(await newTeam(db, team(), letters()), "my-team-5");
});

test("a name used hundreds of times still makes a team, in a handful of queries", async () => {
  const db = world();
  taken(db, "my-team");
  for (let i = 2; i <= 300; i++) taken(db, `my-team-${i}`);
  const some = letters();
  const slugs = new Set();
  for (let i = 0; i < 60; i++) {
    db.calls = 0;
    const slug = await newTeam(db, team(), some);
    assert.match(slug, /^my-team-[a-z0-9]{6}$/);
    assert.ok(db.calls <= 2, `${db.calls} queries`);
    slugs.add(slug);
  }
  assert.equal(slugs.size, 60);
});

test("a slug is never longer than one with a number was, nor has two hyphens before its letters", async () => {
  const db = world();
  // The 27th character is a hyphen, where the shortened name is cut.
  const name = "abcdefghij abcdefghij abcd efgh ijkl";
  const base = slugify(name);
  assert.equal(base.length, 30);
  taken(db, base);
  for (let i = 2; i < 50; i++) taken(db, `${base}-${i}`);
  const slug = await newTeam(db, team({ name }), letters());
  assert.ok(slug.length <= 33, slug);
  assert.match(slug, /^[a-z0-9]+(-[a-z0-9]+)*$/);
});

test("losing a race for a slug takes the next one, and leaves one account with one team", async () => {
  const db = world();
  db.meanwhile = () => taken(db, "my-team");
  const slug = await newTeam(db, team({ account: "ben" }), letters(), [signUp(db, "ben")]);
  assert.equal(slug, "my-team-2");
  assert.equal(count(db, "account", "id = 'ben'"), 1);
  assert.equal(count(db, "membership", "account_id = 'ben'"), 1);
});

test("many sign-ups at once for one name all get a team", async () => {
  const db = world();
  const some = letters();
  const ids = Array.from({ length: 30 }, (_, i) => `p${i}`);
  const slugs = await Promise.all(
    ids.map((id) => newTeam(db, team({ account: id }), some, [signUp(db, id)])),
  );
  assert.equal(new Set(slugs).size, 30);
  assert.equal(count(db, "account", "id LIKE 'p%'"), 30);
  assert.equal(count(db, "membership", "account_id LIKE 'p%'"), 30);
});

test("when the team cannot be made, sign-up leaves no account behind", async () => {
  const db = world();
  // The same letters every time, all taken: the one way to run out.
  taken(db, "my-team");
  for (let i = 2; i < 50; i++) taken(db, `my-team-${i}`);
  taken(db, "my-team-qqqqqq");
  db.calls = 0;
  await assert.rejects(
    newTeam(db, team({ account: "ben" }), () => "qqqqqq", [signUp(db, "ben")]),
    (e) => isTaken(e, "team.slug"),
  );
  assert.ok(db.calls <= 7, `it gives up rather than going round for ever: ${db.calls} queries`);
  assert.equal(count(db, "account", "id = 'ben'"), 0);
});

test("any other refusal is not tried again", async () => {
  const db = world();
  db.calls = 0;
  await assert.rejects(newTeam(db, team({ account: "ada" }), letters(), [signUp(db, "ada")]), (e) =>
    isTaken(e, "account.id"),
  );
  assert.equal(db.calls, 2);
});

// The routes have no harness here, so what sign-up hands over is pinned by reading it.
test("sign-up writes the account only together with its team", () => {
  const index = readFileSync(new URL("../src/index.ts", import.meta.url), "utf8");
  const signup = index.slice(
    index.indexOf('app.post("/v1/auth/signup"'),
    index.indexOf('app.post("/v1/auth/login"'),
  );
  assert.match(signup, /makeTeam\(c, id, team, \[\s*c\.env\.DB\.prepare\(\s*`INSERT INTO account/);
  assert.equal(signup.match(/INSERT INTO account/g).length, 1);
  // Two people with one name signing up at once want one @name as well as one slug.
  assert.match(signup, /isTaken\(e, "account\.handle"\)/);
  const make = index.slice(index.indexOf("async function makeTeam("));
  assert.match(make.slice(0, make.indexOf("\n}\n")), /await newTeam\(/);
  assert.doesNotMatch(index, /INSERT INTO team \(/);
});
