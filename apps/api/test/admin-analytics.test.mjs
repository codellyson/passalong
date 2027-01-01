// Superadmin's Analytics, against a real SQLite with every migration: what it counts, for whom and when.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { analytics } from "../src/admin-analytics.ts";

const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), "..", "migrations");
const NOW = "2027-03-31T12:00:00.000Z";
const ago = (days) => new Date(Date.parse(NOW) - days * 864e5).toISOString();

function world() {
  const sql = new DatabaseSync(":memory:");
  for (const f of readdirSync(MIGRATIONS).sort())
    sql.exec(readFileSync(join(MIGRATIONS, f), "utf8"));
  const db = {
    prepare: (q) => ({
      bind: (...args) => ({ all: async () => ({ results: sql.prepare(q).all(...args) }) }),
    }),
  };
  const put = (table, row) =>
    sql
      .prepare(
        `INSERT INTO "${table}" (${Object.keys(row)}) VALUES (${Object.keys(row).map(() => "?")})`,
      )
      .run(...Object.values(row));
  let n = 0;
  const w = {
    sql,
    put,
    get: (days) => analytics(db, days, NOW),
    account: (id, name) => put("account", { id, name, token_hash: id, created: ago(200) }),
    app: (id, title, by, team_id = "") =>
      put("project", { id, title, created_by: by, team_id, created: ago(200), updated: ago(200) }),
    chat: (id, project_id, more = {}) =>
      put("website_chat", {
        public_id: id,
        project_id,
        name: id,
        greeting: "",
        site: "https://halden.test",
        color: "#000000",
        created: ago(100),
        visited: ago(99),
        ...more,
      }),
    /** A conversation: what it is, and each message after the first as [author, days ago]. */
    ask(project_id, days, { chat = "v", after = [], stars = 0, ...more } = {}) {
      const id = `r${++n}`;
      const at = ago(days);
      put("topic", { id: `t${n}`, project_id, title: "Q", created: at });
      put("request", {
        id,
        project_id,
        topic_id: `t${n}`,
        sender_id: id,
        title: "Q",
        text: "Q",
        created: at,
        changed: at,
        state: chat ? "open" : "",
        chat,
        ...more,
      });
      after.forEach(([author, d], i) => {
        put("request_message", {
          id: `${id}m${i}`,
          request_id: id,
          author,
          text: "A",
          created: ago(d),
        });
      });
      if (stars)
        put("request_close", { request_id: id, at: ago(after.at(-1)?.[1] ?? days), stars });
      return id;
    },
  };
  w.account("ada", "Ada");
  w.account("bo", "Bo");
  put("team", {
    id: "halden",
    name: "Halden",
    slug: "halden",
    created_by: "ada",
    created: ago(200),
  });
  put("membership", { team_id: "halden", account_id: "ada", role: "owner", joined: ago(200) });
  w.app("lamps", "Lamps", "ada", "halden");
  w.app("rugs", "Rugs", "ada", "halden");
  w.app("notes", "Notes", "bo");
  return w;
}
const MIN = 1 / 1440;

test("an empty Passalong has a day for every day and nothing made up", async () => {
  const a = await world().get(undefined);
  assert.equal(a.days, 30, "a month unless asked");
  assert.equal(a.by_day.length, 30);
  assert.deepEqual([a.by_day[0].day, a.by_day.at(-1).day], ["2027-03-02", "2027-03-31"]);
  const empty = { visits: null, conversations: 0, messages: 0, reply: null, rating: null };
  assert.deepEqual([a.now, a.before, a.businesses, a.look], [empty, empty, [], []]);
  assert.equal((await world().get("12")).days, 30, "only the stretches offered");
});

test("numbers by business and app, a chat apart from the API, and the stretch before", async () => {
  const w = world();
  w.chat("shop", "lamps");
  w.ask("lamps", 2, { after: [["team", 2 - 10 * MIN]], stars: 5 });
  w.ask("lamps", 3, { after: [["team", 3 - 30 * MIN]], stars: 4 });
  w.ask("lamps", 4, { chat: "", after: [["team", 4 - 90 * MIN]] });
  w.ask("rugs", 1, { chat: "" });
  w.ask("notes", 1, { chat: "" });
  w.ask("lamps", 1, { kind: "junk" });
  w.ask("lamps", 10, { after: [["team", 10 - 60 * MIN]], stars: 1 });
  for (const [day, n] of [
    [1, 40],
    [0, 2],
    [9, 30],
    [80, 1],
  ])
    w.put("chat_visit", { chat_id: "shop", day: ago(day).slice(0, 10), n });

  const a = await w.get("7");
  const flat = (x) => [x.visits, x.conversations, x.messages, Math.round(x.reply), x.rating];
  assert.deepEqual(flat(a.now), [42, 5, 8, 30, 4.5], "junk is in none of them");
  assert.deepEqual(flat(a.before), [30, 1, 2, 60, 1]);
  assert.deepEqual(
    a.businesses.map((b) => [b.name, b.account_id, b.conversations]),
    [
      ["Halden", "ada", 4],
      ["Bo", "bo", 1],
    ],
    "a person's own app is their own business",
  );
  assert.deepEqual(
    a.businesses[0].apps.map((x) => [x.title, x.channel, x.visits, x.conversations, x.messages]),
    [
      ["Lamps", "chat", 42, 2, 4],
      ["Lamps", "api", null, 1, 2],
      ["Rugs", "api", null, 1, 1],
    ],
    "nothing counts visits to an app of theirs",
  );
  const sum = (k) => a.by_day.reduce((n, d) => n + d[k], 0);
  assert.deepEqual([sum("visits"), sum("conversations"), sum("messages")], [42, 5, 8]);
});

test("visits before they were counted are not zero, and today is measured against as much of a day", async () => {
  const w = world();
  w.chat("shop", "lamps");
  w.put("chat_visit", { chat_id: "shop", day: ago(3).slice(0, 10), n: 7 });
  w.ask("lamps", 7 - 0.1);
  w.ask("lamps", 7 + 0.1);
  const a = await w.get("7");
  assert.deepEqual([a.visits_since, a.now.visits, a.before.visits], ["2027-03-28", 7, null]);
  assert.equal(a.before.conversations, 1, "the one written later in that day isn't in it");
  assert.equal(a.now.conversations, 0);
  assert.equal(a.businesses[0].conversations, 0, "a business that went quiet is still there");
});

test("what needs a look: a customer waiting over a day, a chat gone quiet, one never used", async () => {
  const w = world();
  w.ask("rugs", 3);
  w.ask("rugs", 9, {
    after: [
      ["team", 8],
      ["requester", 5],
    ],
  });
  w.ask("rugs", 0.5);
  w.ask("rugs", 4, { after: [["team", 3]] });
  w.ask("rugs", 40);
  w.ask("rugs", 4, { kind: "junk" });
  w.ask("notes", 2, { chat: "", type: "question" });
  w.ask("notes", 2, { chat: "", type: "feature" });
  w.chat("stopped", "lamps");
  w.put("chat_visit", { chat_id: "stopped", day: ago(12).slice(0, 10), n: 7 });
  w.chat("going", "notes");
  w.put("chat_visit", { chat_id: "going", day: ago(1).slice(0, 10), n: 7 });
  w.chat("never", "notes", { visited: "", created: ago(10) });
  w.chat("just-made", "notes", { visited: "", created: ago(2) });
  w.chat("link-only", "rugs", { visited: "", created: ago(10) });
  const { look } = await w.get("7");
  assert.deepEqual(
    look.map((x) => [x.why, x.app, x.business, x.n, x.since.slice(0, 10)]),
    [
      ["waiting", "Rugs", "Halden", 2, ago(5).slice(0, 10)],
      ["waiting", "Notes", "Bo", 1, ago(2).slice(0, 10)],
      ["quiet", "stopped", "Halden", 0, ago(12).slice(0, 10)],
      ["unused", "never", "Bo", 0, ago(10).slice(0, 10)],
    ],
  );
  w.sql.exec("UPDATE project SET archived = 'x'");
  assert.deepEqual((await w.get("7")).look, [], "nobody is called about an archived app");
});

test("it says how many, never what was written or who wrote it", async () => {
  const w = world();
  w.ask("lamps", 3, { text: "SECRET", from_name: "SECRET", from_email: "SECRET" });
  assert.ok(!JSON.stringify(await w.get("7")).includes("SECRET"));
});
