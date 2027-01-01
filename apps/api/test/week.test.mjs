// What was finished last week, against a real SQLite with every migration: the window and who
// sees what are the SQL, so this runs the SQL. Same small D1 stand-in as needs.test.mjs.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { askersOf, heardBetween, saidBetween, tallyBetween } from "../src/requests.ts";
import { howLong, weekNumbers } from "../src/sentences.ts";
import {
  firstSentence,
  lastWeek,
  returnWeek,
  takeWeek,
  weekOf,
  weekPeople,
  weekToMail,
} from "../src/week.ts";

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
        run: async () => ({ meta: { changes: Number(stmt.run(...args).changes) } }),
      });
      return { ...bound([]), bind: (...args) => bound(args) };
    },
  };
}

// Monday 16 Nov 2026, 08:17 UTC: last week is Mon 9 Nov to Sun 15 Nov.
const NOW = "2026-11-16T08:17:00.000Z";
const OLD = "2026-01-01T00:00:00.000Z";

test("lastWeek is the Monday-to-Monday before the week `at` is in", () => {
  const week = { from: "2026-11-09T00:00:00.000Z", to: "2026-11-16T00:00:00.000Z" };
  assert.deepEqual(lastWeek(NOW), week);
  assert.deepEqual(lastWeek("2026-11-22T23:59:00.000Z"), week);
});

test("each person gets the finished work they could see, once, oldest first", async () => {
  const db = d1();
  db.raw.exec(`
    INSERT INTO account (id, token_hash, created, name, handle, email) VALUES
      ('mark', 'h1', '${OLD}', 'Mark', 'mark', 'mark@x.test'),
      ('bo', 'h2', '${OLD}', '', 'bo', 'bo@x.test'),
      ('cy', 'h3', '${OLD}', 'Cy', 'cy', 'cy@x.test'),
      ('dee', 'h4', '${OLD}', 'Dee', 'dee', '');
    INSERT INTO team (id, slug, name, created_by, created) VALUES ('t', 'acme', 'Acme', 'mark', '${OLD}');
    INSERT INTO membership (team_id, account_id, joined) VALUES
      ('t', 'mark', '${OLD}'), ('t', 'bo', '${OLD}'), ('t', 'dee', '${OLD}');`);
  const work = (id, by, team, status, outcome) =>
    db.raw
      .prepare(
        `INSERT INTO work (id, account_id, share_key, title, status, markdown, created, updated, team_id, outcome, summary)
         VALUES (?, ?, 'k', ?, ?, '', '${OLD}', '${OLD}', ?, ?, '')`,
      )
      .run(id, by, `work ${id}`, status, team, outcome);
  const proof = (id, by, at) =>
    db.raw
      .prepare("INSERT INTO proof (work_id, account_id, ok, at) VALUES (?, ?, 1, ?)")
      .run(id, by, at);
  work("late", "mark", "t", "done", "finished");
  proof("late", "bo", "2026-11-15T23:00:00.000Z");
  work("early", "mark", "t", "done", "finished");
  proof("early", "mark", "2026-11-09T00:00:00.000Z");
  proof("early", "bo", "2026-11-10T00:00:00.000Z"); // a second proof lists it once
  work("before", "mark", "t", "done", "finished");
  proof("before", "mark", "2026-11-08T23:59:00.000Z"); // the week before
  work("this", "mark", "t", "done", "finished");
  proof("this", "mark", "2026-11-16T01:00:00.000Z"); // this week, mailed next Monday
  work("closed", "mark", "t", "done", "archived");
  proof("closed", "mark", "2026-11-10T00:00:00.000Z"); // archived is not finished
  work("reopened", "mark", "t", "ready", "");
  proof("reopened", "mark", "2026-11-10T00:00:00.000Z"); // reopened since
  work("mine", "cy", "", "done", "finished");
  proof("mine", "cy", "2026-11-12T00:00:00.000Z"); // private: only its author

  const mails = await weekToMail(db, NOW);
  const by = Object.fromEntries(mails.map((m) => [m.account_id, m]));
  assert.deepEqual(Object.keys(by).sort(), ["bo", "cy", "mark"]); // dee has no address
  const teamWork = [
    {
      id: "early",
      title: "work early",
      by: "Mark",
      at: "2026-11-09T00:00:00.000Z",
      said: "work early",
      project: "",
    },
    {
      id: "late",
      title: "work late",
      by: "bo",
      at: "2026-11-15T23:00:00.000Z",
      said: "work late",
      project: "",
    },
  ];
  assert.deepEqual(by.mark.work, teamWork);
  assert.deepEqual(by.bo.work, teamWork);
  assert.equal(by.mark.email, "mark@x.test");
  assert.deepEqual(
    by.cy.work.map((w) => w.id),
    ["mine"],
  );

  // Turned off in Settings: no mail.
  db.raw.exec("UPDATE account SET week_mail_off = '2026-11-10T00:00:00.000Z' WHERE id = 'bo'");
  assert.deepEqual((await weekToMail(db, NOW)).map((m) => m.account_id).sort(), ["cy", "mark"]);
});

test("each piece is told in its finisher's words, under a project the reader can see", async () => {
  const db = d1();
  db.raw.exec(`
    INSERT INTO account (id, token_hash, created, name, handle, email) VALUES
      ('mark', 'h1', '${OLD}', 'Mark', 'mark', 'mark@x.test'),
      ('bo', 'h2', '${OLD}', 'Bo', 'bo', 'bo@x.test');
    INSERT INTO team (id, slug, name, created_by, created) VALUES ('t', 'acme', 'Acme', 'mark', '${OLD}');
    INSERT INTO membership (team_id, account_id, joined) VALUES ('t', 'mark', '${OLD}'), ('t', 'bo', '${OLD}');
    INSERT INTO work (id, account_id, share_key, title, status, markdown, created, updated, team_id, outcome, summary) VALUES
      ('a', 'mark', 'k', 'Coupons', 'done', '', '${OLD}', '${OLD}', 't', 'finished', 'Coupons fail. At checkout.'),
      ('b', 'mark', 'k', 'Popup', 'done', '', '${OLD}', '${OLD}', 't', 'finished', 'The popup.');
    INSERT INTO proof (work_id, account_id, ok, at, writeup) VALUES
      ('a', 'bo', 1, '2026-11-10T00:00:00.000Z', 'Coupons apply at checkout again. Tests pass.'),
      ('b', 'bo', 1, '2026-11-11T00:00:00.000Z', '');
    INSERT INTO project (id, created_by, team_id, title, created, updated) VALUES
      ('pt', 'mark', 't', 'Bellavida', '${OLD}', '${OLD}'),
      ('pm', 'mark', '', 'Mark private', '${OLD}', '${OLD}');
    INSERT INTO project_work (project_id, work_id, added_by, added) VALUES
      ('pt', 'a', 'mark', '${OLD}'), ('pm', 'b', 'mark', '${OLD}');`);
  const by = Object.fromEntries((await weekToMail(db, NOW)).map((m) => [m.account_id, m.work]));
  assert.deepEqual(
    by.bo.map((w) => [w.said, w.project]),
    [
      ["Coupons apply at checkout again.", "Bellavida"],
      ["The popup.", ""], // no write-up: the summary; Mark's private project is not Bo's to see
    ],
  );
  assert.equal(by.mark[1].project, "Mark private");
});

test("firstSentence keeps one sentence of somebody's words", () => {
  assert.equal(firstSentence("Fixed it.  Then\nmore."), "Fixed it.");
  assert.equal(firstSentence("v1.2 shipped"), "v1.2 shipped");
  const long = firstSentence("word ".repeat(60));
  assert.ok(long.length <= 201 && long.endsWith("…"));
});

test("the week's letter has who wrote and who waits, for confirmed addresses only", async () => {
  const db = d1();
  const IN = "2026-11-10T09:00:00.000Z";
  db.raw.exec(`
    INSERT INTO account (id, token_hash, created, name, handle, email, email_verified, week_mail_off) VALUES
      ('mark', 'h1', '${OLD}', 'Mark', 'mark', 'mark@x.test', '${OLD}', ''),
      ('bo', 'h2', '${OLD}', 'Bo', 'bo', 'bo@x.test', '', ''),
      ('cy', 'h3', '${OLD}', 'Cy', 'cy', 'cy@x.test', '${OLD}', ''),
      ('dee', 'h4', '${OLD}', 'Dee', 'dee', 'dee@x.test', '${OLD}', '${OLD}'),
      ('eve', 'h5', '${OLD}', 'Eve', 'eve', 'eve@x.test', '${OLD}', '');
    INSERT INTO team (id, slug, name, created_by, created) VALUES ('t', 'acme', 'Acme', 'mark', '${OLD}');
    INSERT INTO membership (team_id, account_id, joined) VALUES
      ('t', 'mark', '${OLD}'), ('t', 'bo', '${OLD}'), ('t', 'cy', '${OLD}'), ('t', 'dee', '${OLD}');
    INSERT INTO project (id, created_by, team_id, title, created, updated) VALUES
      ('shop', 'mark', 't', 'Shop', '${OLD}', '${OLD}'), ('own', 'eve', '', 'Own', '${OLD}', '${OLD}');
    INSERT INTO topic (id, project_id, title, created) VALUES
      ('gift', 'shop', 'Gift cards', '${IN}'), ('spam', 'own', 'Buy now', '${IN}');
    INSERT INTO request (id, project_id, sender_id, topic_id, from_id, from_name, title, text, created, changed, kind, state, chat) VALUES
      ('r1', 'shop', 's1', 'gift', 'c1', 'Maya', '', 'Can I use one?', '${IN}', '${IN}', 'question', 'open', 'c'),
      ('r2', 'shop', 's2', 'gift', 'c2', 'Tunde', '', 'Me too', '${IN}', '${IN}', 'question', 'resolved', 'c'),
      ('r3', 'own', 's3', 'spam', 'c3', 'Bot', '', 'Cheap', '${IN}', '${IN}', 'junk', 'open', 'c');
    INSERT INTO request_message (id, request_id, author, text, created) VALUES
      ('m1', 'r2', 'team', 'Yes', '2026-11-10T10:00:00.000Z');
    INSERT INTO work (id, account_id, share_key, title, status, markdown, created, updated, team_id, outcome) VALUES
      ('first', 'mark', 'k', 'First', 'done', '', '${OLD}', '${OLD}', 't', 'finished'),
      ('asked', 'mark', 'k', 'Asked for', 'done', '', '${OLD}', '${OLD}', 't', 'finished');
    INSERT INTO proof (work_id, account_id, ok, at) VALUES
      ('first', 'mark', 1, '2026-11-10T00:00:00.000Z'), ('asked', 'mark', 1, '2026-11-11T00:00:00.000Z');
    UPDATE topic SET work_id = 'asked' WHERE id = 'gift';`);
  const parts = { heard: heardBetween, said: saidBetween, askers: askersOf, tally: tallyBetween };
  const weeks = {};
  for (const who of await weekPeople(db, NOW, parts))
    weeks[who.email] = await weekOf(db, who, NOW, parts);
  // Dee turned it off, and only spam wrote to Eve.
  assert.deepEqual(Object.keys(weeks).sort(), ["bo@x.test", "cy@x.test", "mark@x.test"]);
  const cy = weeks["cy@x.test"];
  assert.deepEqual(
    cy.said.map((m) => [m.name, m.waits, m.answered]),
    [
      ["Maya", true, false],
      ["Tunde", false, true],
    ],
  );
  assert.deepEqual(
    cy.finished.map((w) => [w.id, w.askers.customers]),
    [
      ["asked", 2], // what customers asked for comes first
      ["first", 0],
    ],
  );
  // Bo's address is nobody's yet, as far as we know: the finished work, and not one customer's name.
  const bo = weeks["bo@x.test"];
  assert.deepEqual(bo.said, []);
  assert.equal(bo.tally, null);
  assert.deepEqual(weekNumbers(bo), []);
  const { visits, reply, rating } = cy.tally;
  // One of the two got a reply, an hour later. Nothing counts visits or ratings yet, which is not 0.
  assert.deepEqual([visits, reply, rating], [null, 60, null]);
  assert.deepEqual(
    bo.finished.map((w) => [w.id, w.askers.name]),
    [
      ["first", ""],
      ["asked", ""],
    ],
  );

  // With nothing finished, customers alone are worth a letter.
  db.raw.exec("DELETE FROM proof");
  const left = async (only) =>
    (await weekPeople(db, NOW, parts, only)).map((who) => who.account_id).sort();
  assert.deepEqual(await left(), ["cy", "mark"]);

  // Sent by hand or by Monday's run, a week goes to somebody once; the next one is another matter.
  const { from } = lastWeek(NOW);
  assert.equal(await takeWeek(db, "cy", from), true);
  assert.equal(await takeWeek(db, "cy", from), false, "another run has them");
  assert.deepEqual(await left(), ["mark"]);
  assert.deepEqual(await left("cy"), ["cy"], "an admin can send one person theirs again");
  assert.deepEqual(await left("dee"), [], "but never to somebody who turned it off");
  assert.equal(await takeWeek(db, "cy", "2026-11-16T00:00:00.000Z"), true);
  await returnWeek(db, "mark");
  assert.deepEqual(
    await left(),
    ["cy", "mark"],
    "the mailer didn't take it, so it is still to send",
  );
});

test("the week's numbers count one person's own teams, in the week, and nothing that is junk", async () => {
  const db = d1();
  const IN = "2026-11-10T09:00:00.000Z";
  const AFTER = "2026-11-16T00:00:00.000Z";
  db.raw.exec(`
    INSERT INTO account (id, token_hash, created) VALUES ('ada', 'h1', '${OLD}'), ('ben', 'h2', '${OLD}');
    INSERT INTO project (id, created_by, team_id, title, created, updated) VALUES
      ('shop', 'ada', '', 'Shop', '${OLD}', '${OLD}'), ('other', 'ben', '', 'Other', '${OLD}', '${OLD}');
    INSERT INTO website_chat (public_id, project_id, name, greeting, site, color, created) VALUES
      ('w1', 'shop', 'Shop', '', 'shop.test', '#000000', '${OLD}'), ('w2', 'other', 'Other', '', 'other.test', '#000000', '${OLD}');
    INSERT INTO topic (id, project_id, title, kind, status, created, decided_at) VALUES
      ('new', 'shop', 'New', 'feature', 'received', '${IN}', ''),
      ('old', 'shop', 'Old', 'bug', 'shipped', '${OLD}', '${IN}'),
      ('no', 'shop', 'No', 'feature', 'declined', '${OLD}', '${IN}'),
      ('ask', 'shop', 'Ask', 'question', 'received', '${IN}', ''),
      ('spam', 'shop', 'Spam', 'junk', 'received', '${IN}', ''),
      ('next', 'shop', 'Next', 'bug', 'shipped', '${AFTER}', '${AFTER}'),
      ('ben', 'other', 'Ben', 'bug', 'shipped', '${IN}', '${IN}');
    INSERT INTO request (id, project_id, sender_id, topic_id, title, text, created, changed, chat, state) VALUES
      ('q1', 'shop', 's1', 'new', '', 'a', '${IN}', '${IN}', 'c', 'resolved'),
      ('q2', 'shop', 's2', 'ask', '', 'b', '${IN}', '${IN}', 'c', 'resolved'),
      ('q3', 'shop', 's3', 'ask', '', 'c', '${IN}', '${IN}', 'c', 'resolved'),
      ('q4', 'other', 's4', 'ben', '', 'd', '${IN}', '${IN}', 'c', 'resolved');
    INSERT INTO request_message (id, request_id, author, text, created) VALUES
      ('m1', 'q1', 'team', 'x', '2026-11-10T09:04:00.000Z'), ('m2', 'q1', 'team', 'y', '2026-11-10T19:00:00.000Z'),
      ('m3', 'q2', 'team', 'x', '2026-11-10T09:10:00.000Z'), ('m4', 'q3', 'team', 'x', '2026-11-13T09:00:00.000Z'),
      ('m5', 'q4', 'team', 'x', '2026-11-10T09:01:00.000Z');
    INSERT INTO request_close (request_id, at, stars) VALUES
      ('q1', '${IN}', 5), ('q2', '${IN}', 4), ('q3', '${IN}', 0), ('q4', '${IN}', 1);
    INSERT INTO chat_visit (chat_id, day, n) VALUES
      ('w1', '2026-11-09', 30), ('w1', '2026-11-15', 9), ('w1', '2026-11-16', 100), ('w2', '2026-11-10', 7);`);
  const { from, to } = lastWeek(NOW);
  const tally = await tallyBetween(db, "ada", from, to);
  // Half of them had a reply within 10 minutes: one that took three days doesn't move it.
  assert.deepEqual({ ...tally }, { visits: 39, requests: 1, done: 1, rating: 4.5, reply: 10 });
  // Counting began in the middle of the week, so there is no whole week to tell.
  db.raw.exec("DELETE FROM chat_visit WHERE day = '2026-11-09'");
  assert.equal((await tallyBetween(db, "ada", from, to)).visits, null);

  const m = (who, waits, answered) => ({ who, waits, answered });
  const said = [
    m("a", false, true),
    m("a", true, false),
    m("b", false, true),
    m("c", false, true),
    m("d", false, false),
  ];
  assert.deepEqual(
    weekNumbers({ said, tally }).map((row) => row.map((x) => `${x.value} ${x.label}`)),
    [
      ["4 Wrote in", "2 Answered", "1 Still waiting"],
      ["67% Response rate", "10 min First reply", "4.5 Rating of 5"],
      ["39 Visits", "1 New request", "1 Resolved"],
    ],
  );
  const quiet = { visits: null, requests: 0, done: 0, rating: null, reply: null };
  assert.deepEqual(weekNumbers({ said: [], tally: quiet }), []);
  assert.deepEqual([0.4, 12.4, 59.8, 60, 210, 2880, 3700].map(howLong), [
    "1 min",
    "12 min",
    "1 h",
    "1 h",
    "3.5 h",
    "2 days",
    "2.5 days",
  ]);
});
