// The delays support runs on, as an admin sets them, against a real SQLite with every migration.
//
// What must hold: nothing out of order is saved, and a conversation keeps the times its reply was
// written under, so a date a customer was told is never brought forward.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { readTimes, saveTimes, span, supportTimes, USUAL } from "../src/support-times.ts";

const MIGRATIONS = new URL("../migrations/", import.meta.url);
function d1() {
  const sql = new DatabaseSync(":memory:");
  for (const f of readdirSync(MIGRATIONS).sort())
    sql.exec(readFileSync(new URL(f, MIGRATIONS), "utf8"));
  const prepare = (q) => {
    const bound = (args) => ({
      first: async () => sql.prepare(q).get(...args) ?? null,
      run: async () => sql.prepare(q).run(...args),
    });
    return { ...bound([]), bind: (...args) => bound(args) };
  };
  return { raw: sql, prepare };
}
const HOUR = 60;
const DAY = 24 * HOUR;

test("a new deployment starts with the usual times", async () => {
  assert.deepEqual({ ...(await supportTimes(d1())) }, USUAL);
});

test("times out of order or out of reach are refused, in words", () => {
  assert.deepEqual(readTimes({ ...USUAL, extra: 1 }), USUAL);
  const says = (over, words) => assert.match(readTimes({ ...USUAL, ...over }), words);
  says({ again: DAY }, /second reminder has to come after the first/);
  says({ close: 3 * DAY }, /Closing has to come after the second reminder/);
  says({ remind: 0 }, /First reminder: choose from 1 minute to 30 days/);
  says({ remind: 3 }, /after a chat reply is emailed/);
  const quick = { remind: 2, again: 3, close: 4, reply: 1, alert: 1 };
  assert.deepEqual(readTimes(quick), quick, "minutes, to try it out");
  says({ alert: 13 * HOUR }, /Email the team: choose from 1 minute to 12 hours/);
  says({ reply: 0 }, /Email a chat reply/);
  for (const n of ["5", 2.5, null, Number.NaN]) says({ alert: n }, /Email the team/);
  assert.equal(typeof readTimes(null), "string");
});

test("a span is said in the largest unit that fits it whole", () => {
  assert.deepEqual([1, 90, HOUR, 36 * HOUR, DAY, 7 * DAY].map(span), [
    "1 minute",
    "90 minutes",
    "1 hour",
    "36 hours",
    "1 day",
    "7 days",
  ]);
});

test("new times are for replies written since, and saving the same again is nothing", async () => {
  const db = d1();
  const old = "2027-01-01T09:00:00.000Z";
  const saved = "2027-01-02T09:00:00.000Z";
  const fresh = "2027-01-02T10:00:00.000Z";
  db.raw.exec(`INSERT INTO account (id, token_hash, created) VALUES ('ada', 'x', '${old}');
    INSERT INTO project (id, created_by, title, created, updated) VALUES ('p', 'ada', 'P', '${old}', '${old}');`);
  for (const [id, at] of [
    ["a", old],
    ["b", fresh],
  ])
    db.raw.exec(`INSERT INTO topic (id, project_id, title, created) VALUES ('t${id}', 'p', 'T', '${at}');
      INSERT INTO request (id, project_id, sender_id, topic_id, title, text, created, changed, from_id, state)
        VALUES ('${id}', 'p', '${id}', 't${id}', 'T', 'T', '${old}', '${at}', 'x', 'waiting');
      INSERT INTO request_message (id, request_id, author, text, created, told) VALUES ('m${id}', '${id}', 'team', 'Hi', '${at}', '${at}');`);
  const next = { ...USUAL, remind: 2 * HOUR, close: 4 * DAY };
  assert.equal(
    await saveTimes(db, next, saved),
    "First reminder: 2 hours, was 1 day. Close the conversation: 4 days, was 7 days",
  );
  assert.equal(await saveTimes(db, next, saved), "");
  assert.deepEqual({ ...(await supportTimes(db)) }, next);
  assert.deepEqual(
    db.raw
      .prepare("SELECT request_id AS id, due_at, closes_at FROM quiet_request ORDER BY id")
      .all()
      .map((r) => [r.id, r.due_at, r.closes_at]),
    [
      ["a", "2027-01-02T09:00:00.000Z", "2027-01-08T09:00:00.000Z"],
      ["b", "2027-01-02T12:00:00.000Z", "2027-01-06T10:00:00.000Z"],
    ],
  );
});
