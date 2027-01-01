// The nightly recap: whose night has come, what one day holds, and who sees what. Against a real
// SQLite with every migration, with the parts the hub itself reads.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { needs } from "../src/needs.ts";
import {
  askedFor,
  clip,
  dayName,
  dayWindow,
  dueDay,
  headline,
  localDay,
  RECAPS_A_RUN,
  recapOf,
  recapsDue,
  setRecapZone,
  takeRecap,
  zoneOk,
} from "../src/recap.ts";
import { askersOf, saidBetween, teamWaits } from "../src/requests.ts";
import { finishedBetween } from "../src/week.ts";

const MIGRATIONS = new URL("../migrations/", import.meta.url);
const PARTS = {
  needs,
  said: saidBetween,
  waits: teamWaits,
  finished: finishedBetween,
  askers: askersOf,
};
const OLD = "2026-01-01T00:00:00.000Z";
const LAGOS = "Africa/Lagos"; // UTC+1 all year, so its 9 pm is 20:00 UTC.
const DAY = "2026-12-10";
const NIGHT = "2026-12-10T20:00:30.000Z";

function d1() {
  const sql = new DatabaseSync(":memory:");
  for (const f of readdirSync(MIGRATIONS).sort())
    sql.exec(readFileSync(new URL(f, MIGRATIONS), "utf8"));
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
  };
  sql.exec(`
    INSERT INTO account (id, token_hash, created, name, handle, email, email_verified) VALUES
      ('mark', 'h1', '${OLD}', 'Mark', 'mark', 'mark@x.test', '${OLD}'),
      ('bo', 'h2', '${OLD}', 'Bo', 'bo', 'bo@x.test', '${OLD}'),
      ('cy', 'h3', '${OLD}', 'Cy', 'cy', 'cy@x.test', '');
    INSERT INTO team (id, slug, name, created_by, created) VALUES ('t', 'acme', 'Acme', 'mark', '${OLD}');
    INSERT INTO membership (team_id, account_id, joined) VALUES ('t', 'mark', '${OLD}'), ('t', 'bo', '${OLD}');
    INSERT INTO project (id, created_by, team_id, title, created, updated) VALUES
      ('shop', 'mark', 't', 'Shop', '${OLD}', '${OLD}');`);
  return db;
}
let n = 0;
function ask(
  db,
  topic,
  kind,
  at,
  { name = "", from = "", state = "", chat = "", text = "words" } = {},
) {
  db.raw
    .prepare(
      "INSERT OR IGNORE INTO topic (id, project_id, title, created) VALUES (?, 'shop', ?, ?)",
    )
    .run(topic, `topic ${topic}`, at);
  db.raw
    .prepare(
      `INSERT INTO request (id, project_id, sender_id, topic_id, from_id, from_name, title, text, created, changed, kind, state, chat)
       VALUES (?, 'shop', ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?)`,
    )
    .run(`r${++n}`, `s${n}`, topic, from, name, text, at, at, kind, state, chat);
  return `r${n}`;
}
function write(db, request, author, text, at) {
  db.raw
    .prepare(
      "INSERT INTO request_message (id, request_id, author, text, created) VALUES (?, ?, ?, ?, ?)",
    )
    .run(`m${++n}`, request, author, text, at);
}
function finish(db, id, by, at, team = "t", writeup = "") {
  db.raw
    .prepare(
      `INSERT INTO work (id, account_id, share_key, title, status, markdown, created, updated, team_id, outcome)
       VALUES (?, ?, 'k', ?, 'done', '', '${OLD}', ?, ?, 'finished')`,
    )
    .run(id, by, `work ${id}`, at, team);
  db.raw
    .prepare("INSERT INTO proof (work_id, account_id, ok, at, writeup) VALUES (?, ?, 1, ?, ?)")
    .run(id, by, at, writeup);
}

test("a day runs from 9 pm to 9 pm on the person's own clock", () => {
  assert.deepEqual(dayWindow(DAY, LAGOS), {
    from: "2026-12-09T20:00:00.000Z",
    to: "2026-12-10T20:00:00.000Z",
  });
  // The night New York's clocks go back is an hour longer, and the one they go forward an hour shorter.
  assert.deepEqual(dayWindow("2026-11-01", "America/New_York"), {
    from: "2026-11-01T01:00:00.000Z",
    to: "2026-11-02T02:00:00.000Z",
  });
  assert.deepEqual(dayWindow("2026-03-08", "America/New_York"), {
    from: "2026-03-08T02:00:00.000Z",
    to: "2026-03-09T01:00:00.000Z",
  });
  // Half-hour zones, and the far side of the date line.
  assert.equal(dayWindow(DAY, "Asia/Kolkata").to, "2026-12-10T15:30:00.000Z");
  assert.equal(dayWindow(DAY, "Pacific/Auckland").to, "2026-12-10T08:00:00.000Z");
  assert.equal(localDay("2026-12-10T23:30:00.000Z", LAGOS), "2026-12-11");
  assert.deepEqual(dayName("2026-12-31"), { week: "Thursday", full: "Thursday 31 December" });
  assert.ok(zoneOk(LAGOS) && !zoneOk("") && !zoneOk("Mars/Base"));
});

test("a night is due from 9 pm until midnight, and only if nothing was sent or turned on since", () => {
  const last = "2026-12-09T20:00:10.000Z";
  assert.equal(dueDay("2026-12-10T19:59:59.000Z", LAGOS, last), "");
  assert.equal(dueDay("2026-12-10T20:00:00.000Z", LAGOS, last), DAY);
  assert.equal(dueDay("2026-12-10T22:59:00.000Z", LAGOS, last), DAY);
  assert.equal(dueDay("2026-12-10T23:00:00.000Z", LAGOS, last), ""); // too late
  assert.equal(dueDay("2026-12-10T20:01:00.000Z", LAGOS, "2026-12-10T20:00:00.000Z"), "");
});

test("one day holds who wrote, in their words, and what was finished with who had asked", async () => {
  const db = d1();
  ask(db, "dark", "feature", "2026-12-10T09:00:00.000Z", {
    name: "Maya Lind",
    from: "c1",
    text: "A dark mode, please",
  });
  ask(db, "late", "bug", "2026-12-09T20:00:00.000Z", { name: "Ola" }); // the evening before, after 9
  ask(db, "before", "bug", "2026-12-09T19:59:00.000Z"); // the day before's
  ask(db, "spam", "junk", "2026-12-10T09:00:00.000Z");
  ask(db, "how", "question", "2026-12-10T11:00:00.000Z", {
    name: "Maya Lind",
    from: "c1",
    state: "open",
    chat: "c",
    text: "How do I pay?",
  });
  // Someone from last week adds to what they asked: their new words, not their old ones.
  const old = ask(db, "gift", "feature", "2026-12-01T09:00:00.000Z", {
    name: "Tunde",
    from: "c2",
    state: "open",
    chat: "c",
  });
  write(db, old, "team", "We're on it", "2026-12-10T11:30:00.000Z");
  write(db, old, "requester", "Thank you!", "2026-12-10T12:00:00.000Z");
  write(db, old, "requester", "", "2026-12-10T12:01:00.000Z"); // only a photo
  finish(db, "a", "bo", "2026-12-10T12:00:00.000Z", "t", "Coupons apply again. Tests pass.");
  finish(db, "b", "mark", "2026-12-10T20:00:00.000Z"); // on the stroke of 9: the next day's
  finish(db, "c", "cy", "2026-12-10T12:00:00.000Z", ""); // private to Cy
  finish(db, "d", "mark", "2026-12-10T13:00:00.000Z");
  // Two customers asked for the coupons, one of them twice, and under two topics.
  ask(db, "coupon", "bug", OLD, { from: "c3" });
  ask(db, "coupon", "bug", "2026-01-02T00:00:00.000Z", { from: "c4", name: "Chidi Okafor" });
  ask(db, "coupon2", "bug", "2026-01-03T00:00:00.000Z", { from: "c4", name: "Chidi Okafor" });
  db.raw.exec("UPDATE topic SET work_id = 'a', status = 'shipped' WHERE id LIKE 'coupon%'");

  const r = await recapOf(db, "mark", DAY, LAGOS, NIGHT, PARTS);
  assert.deepEqual(
    r.said.map((m) => [m.topic, m.name, m.text, m.project, m.waits]),
    [
      ["late", "Ola", "words", "Shop", false],
      ["dark", "Maya Lind", "A dark mode, please", "Shop", false],
      ["how", "Maya Lind", "How do I pay?", "Shop", true],
      ["gift", "Tunde", "Thank you!", "Shop", true],
    ],
  );
  assert.equal(new Set(r.said.map((m) => m.who)).size, 3, "Maya is one customer");
  assert.deepEqual(
    r.finished.map((w) => [w.id, w.said, w.by, { ...w.askers }]),
    [
      ["a", "Coupons apply again.", "Bo", { customers: 2, name: "Chidi Okafor" }],
      ["d", "work d", "Mark", { customers: 0, name: "" }],
    ],
  );
  assert.equal(r.waiting.replies, 2);
  assert.ok(r.news);
  assert.equal(headline(r), "Ola, Maya and Tunde wrote in, and two things got finished.");

  // Someone outside the team sees none of it, and their own work only.
  const cy = await recapOf(db, "cy", DAY, LAGOS, NIGHT, PARTS);
  assert.deepEqual([cy.said, cy.finished.map((w) => w.id), cy.waiting.replies], [[], ["c"], 0]);
  assert.equal((await askersOf(db, "cy", ["a"])).size, 0);
});

test("the headline names up to three customers, and counts when it can't", () => {
  const day = (names, finished = 0, rows = []) =>
    headline({
      said: names.map((name, i) => ({ who: `w${i}`, name })),
      finished: Array(finished).fill({}),
      waiting: { rows },
    });
  assert.equal(day(["Maya Lind"]), "Maya wrote in.");
  assert.equal(day(["Maya", "Tunde"], 1), "Maya and Tunde wrote in, and one thing got finished.");
  assert.equal(day(["A", "B", "C", "D"]), "Four customers wrote in.");
  assert.equal(day(Array(14).fill("")), "14 customers wrote in.");
  assert.equal(day([""]), "A customer wrote in.");
  assert.equal(day(["Maya", ""]), "Two customers wrote in.", "no name to give for one");
  assert.equal(day(["Maya A", "Maya B"]), "Two customers wrote in.", "two Mayas read as a slip");
  assert.equal(day([], 12), "12 things got finished.");
  assert.equal(day([], 0, [{ reason: "asking" }]), "An agent has a question for you.");
  assert.equal(day([], 0, [{ reason: "review" }]), "Something new is waiting for you.");
  // It is the subject line, and the name is whatever a stranger typed.
  for (const typed of ["https://evil.test", "maya@x.test", "x".repeat(40), "\r\nBcc:", "<b>"])
    assert.equal(day([typed]), "A customer wrote in.", typed);
  for (const real of ["Ngọzi", "O'Brien", "Jean-Luc", "美咲"])
    assert.equal(day([real]), `${real} wrote in.`);
  assert.equal(day(["  Maya\n Lind "]), "Maya wrote in.");
  assert.equal(askedFor({ customers: 1, name: "Maya" }), "Maya asked for this.");
  assert.equal(
    askedFor({ customers: 5, name: "Chidi O" }),
    "Chidi and four other customers asked for this.",
  );
  assert.equal(askedFor({ customers: 1, name: "" }), "One customer asked for this.");
  assert.equal(clip("one two three", 9), "one two…");
  assert.equal(clip("short", 9), "short");
});

test("what has only been waiting since before is not news", async () => {
  const db = d1();
  ask(db, "old", "question", "2026-12-01T09:00:00.000Z", { state: "open", chat: "c" });
  const quiet = await recapOf(db, "mark", DAY, LAGOS, NIGHT, PARTS);
  assert.equal(quiet.waiting.replies, 1);
  assert.equal(quiet.news, false);
  // Work sent to you that day is, though no customer wrote.
  const empty = d1();
  empty.raw.exec(`INSERT INTO work (id, account_id, share_key, title, status, markdown, created, updated, team_id, to_account_id)
    VALUES ('w', 'bo', 'k', 'Look at this', 'ready', '', '2026-12-10T12:00:00.000Z', '2026-12-10T12:00:00.000Z', 't', 'mark')`);
  const sent = await recapOf(empty, "mark", DAY, LAGOS, NIGHT, PARTS);
  assert.equal(sent.news, true);
  assert.equal(headline(sent), "Something new is waiting for you.");
});

test("it is off until turned on, goes to confirmed addresses only, and is taken once a night", async () => {
  const db = d1();
  assert.deepEqual(await recapsDue(db, NIGHT), []);
  for (const who of ["mark", "bo", "cy"])
    await setRecapZone(db, who, LAGOS, "2026-12-10T12:00:00.000Z");
  await setRecapZone(db, "bo", "", "2026-12-10T13:00:00.000Z"); // turned off again
  const due = await recapsDue(db, NIGHT);
  assert.deepEqual(
    due.map((d) => [d.id, d.email, d.day]),
    [["mark", "mark@x.test", DAY]], // not Cy, whose address nobody confirmed
  );
  // Two runs that both read it: one sends.
  assert.equal(await takeRecap(db, due[0], NIGHT), true);
  assert.equal(await takeRecap(db, due[0], NIGHT), false);
  assert.deepEqual(await recapsDue(db, "2026-12-10T20:01:00.000Z"), []);
  assert.equal((await recapsDue(db, "2026-12-11T20:00:00.000Z"))[0].day, "2026-12-11");

  // Turned off between being read and being sent: nothing goes.
  const [next] = await recapsDue(db, "2026-12-11T20:00:00.000Z");
  await setRecapZone(db, "mark", "", "2026-12-11T20:00:01.000Z");
  assert.equal(await takeRecap(db, next, "2026-12-11T20:00:02.000Z"), false);

  // Turned on after 9 pm: tomorrow is the first, not one a minute later.
  await setRecapZone(db, "bo", LAGOS, "2026-12-10T20:30:00.000Z");
  assert.deepEqual(await recapsDue(db, "2026-12-10T20:31:00.000Z"), []);

  const add = db.raw.prepare(
    `INSERT INTO account (id, token_hash, created, email, email_verified, recap_zone, recap_sent)
     VALUES (?, ?, '${OLD}', ?, '${OLD}', '${LAGOS}', '${OLD}')`,
  );
  for (let i = 0; i < RECAPS_A_RUN + 5; i++) add.run(`p${i}`, `t${i}`, `p${i}@x.test`);
  assert.equal((await recapsDue(db, NIGHT)).length, RECAPS_A_RUN);
});
