// Stopping outgoing email: the pause, and the hourly limit for each address (src/mail-send.ts).
// Against a real SQLite with every migration, through sendMail() itself.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import {
  allowMail,
  MAIL_LIMIT,
  mailState,
  newlyStopped,
  pauseMail,
  sendMail,
  sweepMailCounts,
} from "../src/mail-send.ts";

const MIGRATIONS = new URL("../migrations/", import.meta.url);
const read = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");

function world() {
  const raw = new DatabaseSync(":memory:");
  for (const f of readdirSync(MIGRATIONS).sort())
    raw.exec(readFileSync(new URL(f, MIGRATIONS), "utf8"));
  raw.exec(
    "INSERT INTO account (id, token_hash, name, email, created) VALUES ('me', 'h', 'Lukman', 'me@x.co', '')",
  );
  const DB = {
    prepare(q) {
      const bound = (args) => ({
        first: async () => raw.prepare(q).get(...args) ?? null,
        all: async () => ({ results: raw.prepare(q).all(...args) }),
        run: async () => ({ meta: { changes: Number(raw.prepare(q).run(...args).changes) } }),
      });
      return { ...bound([]), bind: (...args) => bound(args) };
    },
  };
  const sent = [];
  const EMAIL = {
    async send(m) {
      sent.push(m.to);
    },
  };
  const codes = [];
  const send = (to, opts = {}) =>
    sendMail({ DB, EMAIL }, to, "s", ["l"], "", { failed: (c) => codes.push(c), ...opts });
  return { raw, DB, sent, codes, send };
}
const at = (min) => new Date(Date.parse("2026-12-26T22:33:00.000Z") + min * 60_000).toISOString();

test("155 emails to one person at once: the limit goes out, and nobody else is touched", async () => {
  const w = world();
  await Promise.all(Array.from({ length: 155 }, () => w.send("Mark@x.co")));
  assert.equal(w.sent.length, MAIL_LIMIT);
  assert.equal(w.codes.length, 155 - MAIL_LIMIT);
  assert.ok(w.codes.every((c) => c === "HELD"));
  assert.equal(await w.send(" mark@X.co"), false, "the same address, written another way");
  assert.equal(await w.send("bo@x.co"), true);
  const { stopped, limit } = await mailState(w.DB);
  assert.equal(limit, 20);
  assert.deepEqual(
    stopped.map((s) => [s.address, s.held]),
    [["mark@x.co", 156 - MAIL_LIMIT]],
  );
});

test("email comes back when the hour is up, and starts a new count", async () => {
  const w = world();
  for (let i = 0; i < MAIL_LIMIT; i++)
    assert.equal(await allowMail(w.DB, "a@x.co", false, at(i)), true);
  assert.equal(await allowMail(w.DB, "a@x.co", false, at(59)), false);
  assert.equal(await allowMail(w.DB, "a@x.co", false, at(60)), true);
  assert.deepEqual((await mailState(w.DB, at(60))).stopped, []);
  assert.equal(w.raw.prepare("SELECT sent FROM mail_count").get().sent, 1);
});

test("a pause stops everybody's email from the next one, and counts what it stopped", async () => {
  const w = world();
  assert.equal(await w.send("a@x.co"), true);
  await pauseMail(w.DB, true, "me", at(0));
  assert.equal(await w.send("a@x.co"), false);
  assert.equal(await w.send("b@x.co"), false);
  await pauseMail(w.DB, true, "someone-else", at(5));
  const s = await mailState(w.DB);
  assert.deepEqual([s.paused, s.paused_at, s.paused_by, s.held], [true, at(0), "Lukman", 2]);
  await pauseMail(w.DB, false, "me");
  assert.deepEqual(w.sent, ["a@x.co"], "turning it back on sends nothing that was stopped");
  assert.equal(await w.send("b@x.co"), true);
  assert.equal((await mailState(w.DB)).paused, false);
});

test("a reset goes out during a pause and past the limit, and has a limit of its own", async () => {
  const w = world();
  for (let i = 0; i < 30; i++) await w.send("a@x.co");
  await pauseMail(w.DB, true, "me");
  w.sent.length = 0;
  for (let i = 0; i < 30; i++) await w.send("a@x.co", { essential: true });
  assert.equal(w.sent.length, MAIL_LIMIT);
  // Which emails those are. Everything else is stopped by a pause.
  const email = read("email.ts");
  const essential = [...email.matchAll(/^export function (\w+)[\s\S]*?^}/gm)]
    .filter(([body]) => body.includes("essential: true"))
    .map(([, name]) => name);
  assert.deepEqual(essential, ["sendReset", "sendVerify"]);
});

test("admins hear of each address once an hour, and are emailed once however many there are", async () => {
  const w = world();
  const flood = async (to, min) => {
    for (let i = 0; i <= MAIL_LIMIT; i++) await allowMail(w.DB, to, false, at(min));
  };
  assert.deepEqual(await newlyStopped(w.DB, at(0)), { addresses: [], email: false });
  await flood("a@x.co", 0);
  assert.deepEqual(await newlyStopped(w.DB, at(1)), { addresses: ["a@x.co"], email: true });
  assert.deepEqual(await newlyStopped(w.DB, at(2)), { addresses: [], email: false });
  await flood("b@x.co", 3);
  assert.deepEqual(await newlyStopped(w.DB, at(4)), { addresses: ["b@x.co"], email: false });
  await flood("a@x.co", 61);
  assert.deepEqual(await newlyStopped(w.DB, at(62)), { addresses: ["a@x.co"], email: true });
});

test("counts are forgotten once their hour is over", async () => {
  const w = world();
  await allowMail(w.DB, "old@x.co", false, at(0));
  await allowMail(w.DB, "new@x.co", false, at(30));
  await sweepMailCounts(w.DB, at(61));
  assert.deepEqual(
    w.raw
      .prepare("SELECT address FROM mail_count")
      .all()
      .map((r) => r.address),
    ["new@x.co"],
  );
});

test("a database that cannot be read does not stop email", async () => {
  const DB = {
    prepare() {
      throw new Error("down");
    },
  };
  assert.equal(await allowMail(DB, "a@x.co"), true);
});

test("every email asks first, the switch is an admin's, and news is not used up by a pause", () => {
  const index = read("index.ts");
  // The only two ways out: the EMAIL binding, in sendMail, and SES, handed the same check.
  for (const f of readdirSync(new URL("../src/", import.meta.url)))
    if (f.endsWith(".ts") && f !== "mail-send.ts")
      assert.doesNotMatch(read(f), /EMAIL!?\??\.send\(/, `${f} sends around the limit`);
  assert.match(
    index,
    /emailCustomers\(\s*env,\s*rid,\s*undefined,\s*undefined,\s*\(to\) => allowMail\(env\.DB, to\),/,
  );
  for (const m of ["get", "put"]) {
    const route = index.slice(index.indexOf(`app.${m}("/v1/admin/mail"`)).slice(0, 260);
    assert.match(route, /await operator\(c\)/);
    assert.match(route, /404/);
  }
  assert.equal(index.match(/await newsRefusal\(c\.env\)/g).length, 4);
});
