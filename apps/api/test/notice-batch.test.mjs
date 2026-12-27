// Notices sent a burst at a time (2026-11-06): twelve pieces of work shared at once were twelve
// cards in a team's Google Chat and twelve buzzes on a phone. Pushes and channel posts are queued
// (0077_notice_outbox.sql) and a once-a-minute tick sends each person's, and each team's, as one.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  announce,
  flushNotices,
  MAIL_MAX_WAIT_MS,
  MAIL_QUIET_MS,
  MAX_WAIT_MS,
  notify,
  openIsNews,
  pushBatch,
  QUIET_MS,
} from "../src/notify.ts";

const here = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(join(here, p), "utf8");
const SLACK = "https://hooks.slack.com/services/T0/B0/x";
const CHAT = "https://chat.googleapis.com/v1/spaces/A/messages?key=k&token=t";

/** The outbox and a team's channels, in SQLite, behind D1's shape. */
function d1() {
  const sql = new DatabaseSync(":memory:");
  sql.exec(read("../migrations/0077_notice_outbox.sql"));
  sql.exec(`CREATE TABLE team_channel (id TEXT, team_id TEXT, url TEXT, failures INTEGER DEFAULT 0,
            last_error TEXT DEFAULT '', created TEXT DEFAULT '', kind TEXT DEFAULT 'room')`);
  return shaped(sql);
}

/** The whole schema, every migration in order, for what reads more than the outbox. */
function whole() {
  const sql = new DatabaseSync(":memory:");
  for (const f of readdirSync(join(here, "../migrations")).sort())
    if (f.endsWith(".sql")) sql.exec(read(`../migrations/${f}`));
  return shaped(sql);
}

function shaped(sql) {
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

/** Put a notice in the outbox as if it had been queued `ago` ms before `now`. */
const put = (db, channel, dest, body, at) =>
  db.raw
    .prepare("INSERT INTO notice_outbox (channel, dest, at, body) VALUES (?, ?, ?, ?)")
    .run(channel, dest, new Date(at).toISOString(), JSON.stringify(body));
const left = (db) => db.raw.prepare("SELECT COUNT(*) AS n FROM notice_outbox").get().n;

const NOW = Date.parse("2026-11-06T12:00:00Z");

test("a person's burst of pushes goes as one, once it has gone quiet", async () => {
  const db = d1();
  put(
    db,
    "push",
    "mark",
    { text: 'Bo sent you "Fix the invoice email"', work: "w1", kind: "sent_to_you" },
    NOW - 20_000,
  );
  put(
    db,
    "push",
    "mark",
    { text: 'Cy finished "Deal timer"', work: "w2", kind: "task_finished" },
    NOW - 10_000,
  );
  const sent = [];
  const push = async (to, m) => sent.push({ to, m });

  await flushNotices({ DB: db }, push, NOW);
  assert.equal(sent.length, 0, "the last came 10s ago: more may follow");

  await flushNotices({ DB: db }, push, NOW + QUIET_MS);
  assert.equal(sent.length, 1, "one push for the burst");
  assert.equal(sent[0].to, "mark");
  assert.equal(sent[0].m.text, 'Bo sent you "Fix the invoice email"\nCy finished "Deal timer"');
  assert.equal(sent[0].m.work, "", "about two pieces of work, so it opens the hub");
  assert.equal(sent[0].m.kind, "batch");
  assert.equal(left(db), 0, "and nothing is sent twice");
});

test("one push alone goes as it always read; a steady stream is not held past three minutes", async () => {
  const db = d1();
  const alone = { text: 'Bo sent you "Fix it"', work: "w1", kind: "sent_to_you" };
  put(db, "push", "mark", alone, NOW - QUIET_MS - 1000);
  put(db, "push", "bo", { text: "first", work: "w1", kind: "asked" }, NOW - MAX_WAIT_MS - 1000);
  put(db, "push", "bo", { text: "latest", work: "w1", kind: "asked" }, NOW - 1000);
  const sent = [];
  await flushNotices({ DB: db }, async (to, m) => sent.push({ to, m }), NOW);
  assert.deepEqual(sent.find((s) => s.to === "mark").m, alone);
  const bo = sent.find((s) => s.to === "bo");
  assert.ok(bo, "waited three minutes, so it goes though more keep coming");
  assert.equal(bo.m.work, "w1", "all about one piece of work: the push opens it");
  assert.equal(bo.m.kind, "asked");
});

test("a batch push names three, says how many more, and is urgent if any one was", () => {
  const m = pushBatch([
    { text: "a", work: "1", kind: "sent_to_you" },
    { text: "b", work: "2", kind: "blocked" },
    { text: "c", work: "3", kind: "stalled" },
    { text: "d", work: "4", kind: "stalled" },
    { text: "a", work: "1", kind: "sent_to_you" },
  ]);
  assert.equal(m.text, "b\nc\nd\nand 1 more", "the same one twice is said once, as the latest");
  assert.equal(m.urgent, true);
});

test("a push that fails is logged, not retried, and never stops the rest", async () => {
  const db = d1();
  put(db, "push", "mark", { text: "x", work: "", kind: "stalled" }, NOW - 60_000);
  put(db, "push", "bo", { text: "y", work: "", kind: "stalled" }, NOW - 60_000);
  const sent = [];
  const errors = console.error;
  console.error = () => {};
  try {
    await flushNotices(
      { DB: db },
      async (to) => {
        if (to === "mark") throw new Error("push service down");
        sent.push(to);
      },
      NOW,
    );
  } finally {
    console.error = errors;
  }
  assert.deepEqual(sent, ["bo"]);
  assert.equal(left(db), 0);
});

test("a team's burst is one post per channel: a list with links, or one Chat card", async () => {
  const db = d1();
  db.raw
    .prepare("INSERT INTO team_channel (id, team_id, url) VALUES ('s', 't1', ?), ('c', 't1', ?)")
    .run(SLACK, CHAT);
  const env = { DB: db };
  for (const [i, title] of ["Deal timer", "Coupon dates", "Popup dates"].entries())
    await announce(env, {
      kind: "shared",
      team_id: "t1",
      text: `Mark shared "${title}" with Khaime`,
      title,
      url: `https://passalong.dev/w/w${i}/key`,
    });
  assert.equal(left(db), 3, "queued, not posted");

  const posts = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    posts.push({ url: String(url), body: JSON.parse(init.body) });
    return { ok: true, status: 200 };
  };
  try {
    await flushNotices(env, async () => {}, Date.now() + QUIET_MS + 1000);
  } finally {
    globalThis.fetch = original;
  }
  assert.equal(posts.length, 2, "one message per channel, not three");
  const slack = posts.find((p) => p.url === SLACK).body;
  assert.match(
    slack.text,
    /^3 updates from Passalong:\n• Mark shared "Deal timer" with Khaime https:\/\/passalong\.dev\/w\/w0\/key\n/,
  );
  const chat = posts.find((p) => p.url === CHAT).body;
  assert.doesNotMatch(chat.text, /https:/, "the card carries the links");
  const card = chat.cardsV2[0].card;
  assert.deepEqual(Object.keys(card).sort(), ["header", "sections"]);
  assert.equal(card.header.title, "3 updates");
  const widgets = card.sections[0].widgets;
  assert.equal(widgets.length, 3);
  for (const w of widgets) assert.deepEqual(Object.keys(w), ["textParagraph"]);
  assert.match(
    widgets[2].textParagraph.text,
    /Popup dates.*<a href="https:\/\/passalong\.dev\/w\/w2\/key">Open it<\/a>/,
  );
});

test("notify queues the push rather than sending it", () => {
  const src = read("../src/notify.ts");
  const hook = src.slice(src.indexOf("if (row && pushes(e.kind, row.times, e.actor_id))"));
  assert.match(hook.slice(0, 900), /await queue\(env, "push", e\.to,/);
  assert.match(hook.slice(0, 900), /\.catch\(/, "a push never fails the action that caused it");
  assert.equal(typeof notify, "function");
});

test("the queue is sent every minute, and of the sweeps only putting quiet work back and filing open work run every minute", () => {
  const wrangler = read("../../web/wrangler.jsonc");
  assert.match(wrangler, /"crons": \["17 \* \* \* \*", "\* \* \* \* \*"\]/);
  const notices = read("../../web/server/plugins/notices.ts");
  assert.match(notices, /export const EVERY_MINUTE = "\* \* \* \* \*"/);
  assert.match(notices, /if \(payload\?\.controller\?\.cron !== EVERY_MINUTE\) return;/);
  const sweep = read("../../web/server/plugins/sweep.ts");
  assert.match(
    sweep,
    /if \(payload\?\.controller\?\.cron === EVERY_MINUTE\) \{\s*await putBackQuiet\(env\);\s*await fileOpenWork\(env\);\s*return;\s*\}/,
  );
  const index = read("../src/index.ts");
  assert.match(index, /flushOutbox\(\s*env,\s*\(to, m\) => deliverPush\(env, to, m\),\s*now,/);
  assert.match(index, /urgency: m\.urgent \|\| m\.kind === "blocked" \? "high" : "normal"/);
});

// ---- the "opened your work" mail (2026-12-26: 155 of them to one person in nine minutes) -------

/** Mark, whose work it is, Bo and Cy who open it, and `n` pieces of Mark's work. */
function board(n) {
  const db = whole();
  for (const id of ["mark", "bo", "cy"])
    db.raw
      .prepare("INSERT INTO account (id, token_hash, email, created) VALUES (?, ?, ?, '')")
      .run(id, `h-${id}`, `${id}@example.test`);
  for (let i = 0; i < n; i++)
    db.raw
      .prepare(
        "INSERT INTO work (id, account_id, share_key, title, status, markdown, created, updated) VALUES (?, 'mark', 'k', ?, 'ready', '', '', '')",
      )
      .run(`w${i}`, `Piece ${i}`);
  const open = (i, by = "bo") =>
    notify(
      { DB: db },
      {
        to: "mark",
        kind: "pulled",
        work_id: `w${i}`,
        actor_id: by,
        opened: { byName: by, title: `Piece ${i}`, url: `https://passalong.dev/hub/w/w${i}` },
      },
    );
  /** Say the i-th queued mail was queued `ms(i)` after `start`. */
  const spread = (start, ms) => {
    const ids = db.raw.prepare("SELECT id FROM notice_outbox WHERE channel = 'mail'").all();
    for (const [i, { id }] of ids.entries())
      db.raw
        .prepare("UPDATE notice_outbox SET at = ? WHERE id = ?")
        .run(new Date(start + ms(i)).toISOString(), id);
  };
  const mails = [];
  const flush = (now) =>
    flushNotices(
      { DB: db },
      async () => {},
      now,
      async (to, list) => {
        mails.push({ to, list });
        return true;
      },
    );
  const waiting = () =>
    db.raw.prepare("SELECT COUNT(*) AS n FROM notice_outbox WHERE channel = 'mail'").get().n;
  const mailed = () =>
    db.raw.prepare("SELECT COUNT(*) AS n FROM notification WHERE emailed_at <> ''").get().n;
  return { db, open, spread, mails, flush, waiting, mailed };
}

test("an agent opening 155 pieces over nine minutes is one mail, with a tick every minute", async () => {
  const b = board(155);
  for (let i = 0; i < 155; i++) await b.open(i);
  assert.equal(b.waiting(), 155, "queued, not sent");
  assert.equal(b.mailed(), 0, "and not marked as mailed before it has gone");
  b.spread(NOW, (i) => i * 3500);
  // Each tick sees only what had been queued by then, as the cron would.
  const later = b.db.raw.prepare("SELECT * FROM notice_outbox WHERE channel = 'mail'").all();
  b.db.raw.exec("DELETE FROM notice_outbox");
  for (let t = NOW; t <= NOW + 15 * 60_000; t += 60_000) {
    while (later.length && Date.parse(later[0].at) <= t) {
      const r = later.shift();
      b.db.raw
        .prepare("INSERT INTO notice_outbox (id, channel, dest, at, body) VALUES (?, ?, ?, ?, ?)")
        .run(r.id, r.channel, r.dest, r.at, r.body);
    }
    await b.flush(t);
  }
  assert.equal(b.mails.length, 1);
  assert.equal(b.mails[0].to, "mark");
  assert.equal(b.mails[0].list.length, 155);
  assert.equal(b.mailed(), 155);
  assert.equal(b.waiting(), 0);
});

test("one open is one mail after two quiet minutes, and opening it again is none", async () => {
  const b = board(1);
  await b.open(0);
  b.spread(NOW, () => 0);
  await b.flush(NOW + MAIL_QUIET_MS - 1000);
  assert.equal(b.mails.length, 0, "a push's half minute is not enough: more may follow");
  await b.flush(NOW + MAIL_QUIET_MS);
  assert.deepEqual(
    b.mails[0].list.map((o) => o.title),
    ["Piece 0"],
  );
  await b.open(0);
  assert.equal(b.waiting(), 0, "the same person opening the same work is never mailed twice");
});

test("opens that never stop are mailed about after a quarter of an hour", async () => {
  const b = board(2);
  await b.open(0);
  await b.open(1);
  b.spread(NOW, (i) => i * (MAIL_MAX_WAIT_MS - 1000));
  await b.flush(NOW + MAIL_MAX_WAIT_MS - 500);
  assert.equal(b.mails.length, 0);
  await b.flush(NOW + MAIL_MAX_WAIT_MS);
  assert.equal(b.mails.length, 1);
});

test("work deleted, or the mail turned off, while it waited is not mailed about", async () => {
  const b = board(3);
  for (const i of [0, 1, 2]) await b.open(i);
  b.db.raw.exec("DELETE FROM work WHERE id = 'w1'");
  await b.flush(Date.now() + MAIL_QUIET_MS + 1000);
  assert.deepEqual(
    b.mails[0].list.map((o) => o.title),
    ["Piece 0", "Piece 2"],
  );
  const c = board(1);
  await c.open(0);
  c.db.raw.exec("UPDATE account SET notify_off = 'moving:email' WHERE id = 'mark'");
  await c.flush(Date.now() + MAIL_QUIET_MS + 1000);
  assert.equal(c.mails.length, 0);
  assert.equal(c.waiting(), 0, "dropped, not kept for later");
});

/** Bo holds Mark's piece `id`, in `state`: `claimed` while working, `review` once handed in. */
const hold = (db, id, state) =>
  db.raw
    .prepare(
      `INSERT INTO claim (work_id, account_id, agent_id, state, claimed_at, lease_until, updated)
       VALUES (?, 'bo', 'agent-1', ?, '', '', '')`,
    )
    .run(id, state);

test("an open is news until the work is handed in or done, and again once it comes back", async () => {
  const { db } = board(1);
  const news = () => openIsNews({ DB: db }, "w0");
  assert.equal(await news(), true, "ready");
  hold(db, "w0", "claimed");
  assert.equal(await news(), true, "being worked on");
  db.raw.exec("UPDATE claim SET state = 'review'");
  assert.equal(await news(), false, "in review");
  db.raw.exec("UPDATE claim SET state = 'claimed'");
  assert.equal(await news(), true, "sent back");
  db.raw.exec("DELETE FROM claim");
  db.raw.exec("UPDATE work SET status = 'done'");
  assert.equal(await news(), false, "done");
  db.raw.exec("UPDATE work SET status = 'ready'");
  assert.equal(await news(), true, "reopened");
});

test("work handed in or finished while its mail waited is not mailed about", async () => {
  const b = board(3);
  for (const i of [0, 1, 2]) await b.open(i);
  b.db.raw.exec("UPDATE work SET status = 'done' WHERE id = 'w0'");
  hold(b.db, "w2", "review");
  await b.flush(Date.now() + MAIL_QUIET_MS + 1000);
  assert.deepEqual(
    b.mails[0].list.map((o) => o.title),
    ["Piece 1"],
  );
  assert.equal(b.waiting(), 0);
});

test("a mail that does not go is not marked as sent, and never stops the rest", async () => {
  const b = board(1);
  await b.open(0);
  put(b.db, "push", "bo", { text: "y", work: "", kind: "stalled" }, NOW);
  const pushed = [];
  const errors = console.error;
  console.error = () => {};
  try {
    await flushNotices(
      { DB: b.db },
      async (to) => pushed.push(to),
      Date.now() + MAIL_QUIET_MS + 1000,
      async () => {
        throw new Error("mail service down");
      },
    );
  } finally {
    console.error = errors;
  }
  assert.ok(pushed.includes("bo"));
  assert.equal(b.mailed(), 0);
});

test("only a named person's open is mailed about", () => {
  const index = read("../src/index.ts");
  const pull = index.slice(index.indexOf("async function recordPull("));
  assert.match(pull.slice(0, 1600), /opened: account\s*\?/);
});

test("opening work that is done or in review is recorded and tells nobody", () => {
  const index = read("../src/index.ts");
  const pull = index.slice(index.indexOf("async function recordPull("));
  const record = pull.indexOf("INSERT INTO pull");
  const stop = pull.indexOf("if (!(await openIsNews(c.env, row.id))) return;");
  const tell = pull.indexOf("await notify(");
  assert.ok(record > 0 && record < stop && stop < tell);
});
