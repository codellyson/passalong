// A business's website chat: the real routes against a real SQLite with every migration. Who can
// read what comes first, because the window runs on somebody else's website.
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import {
  ALERTS_MAX,
  askByEmail,
  CHATS_A_DAY,
  chatDomain,
  chatMail,
  chatRoutes,
  connectDomains,
  conversationAt,
  EMAILS_A_DAY,
  emailTeams,
  emailVisitors,
  fileUrl,
  onSite,
  readCustomer,
  remindVisitors,
  siteHost,
  sweepLinks,
  sweepPhotos,
  takeEmail,
  teamFile,
  visitorOf,
  waitingMail,
  wordsIn,
} from "../src/chat.ts";
import { AwsError, emailCustomers, freshText, threadHeaders } from "../src/customer-email.ts";
import { findGuides, GUIDE_MAX, readGuide } from "../src/guide.ts";
import { parseEmail } from "../src/inbound.ts";
import * as kit from "../src/mail-html.ts";
import {
  closeQuiet,
  customerWrites,
  requestRoutes,
  startRequest,
  tellProducts,
  titleFrom,
} from "../src/requests.ts";

const MIGRATIONS = new URL("../migrations/", import.meta.url);
const AT = "2026-12-01T09:00:00.000Z";
const SITE = "https://halden.example";
const sha = (s) => createHash("sha256").update(s).digest("hex");
const token = (c) => `cv_${c.repeat(40)}`;
const [MAYA, EVE] = [token("m"), token("e")];

function d1() {
  const sql = new DatabaseSync(":memory:");
  for (const f of readdirSync(MIGRATIONS).sort())
    sql.exec(readFileSync(new URL(f, MIGRATIONS), "utf8"));
  sql.exec("PRAGMA foreign_keys = ON");
  const prepare = (q) => {
    const bound = (args) => ({
      first: async () => sql.prepare(q).get(...args) ?? null,
      all: async () => ({ results: sql.prepare(q).all(...args) }),
      run: async () => ({ meta: { changes: Number(sql.prepare(q).run(...args).changes) } }),
    });
    return { ...bound([]), bind: (...args) => bound(args) };
  };
  return {
    raw: sql,
    prepare,
    async batch(list) {
      sql.exec("BEGIN");
      try {
        for (const s of list) await s.run();
        sql.exec("COMMIT");
      } catch (e) {
        sql.exec("ROLLBACK");
        throw e;
      }
    },
  };
}

async function world() {
  const db = d1();
  db.raw.exec(`
    INSERT INTO account (id, token_hash, created, name, handle) VALUES
      ('ada', 'h1', '${AT}', 'Ada Obi', 'ada'), ('ben', 'h2', '${AT}', 'Ben', 'ben');
    INSERT INTO project (id, created_by, team_id, title, created, updated) VALUES
      ('lamps', 'ada', '', 'Lamps', '${AT}', '${AT}'), ('other', 'ben', '', 'Other', '${AT}', '${AT}');
    INSERT INTO product_key (id, project_id, hash, made_by, created) VALUES ('k', 'lamps', '${sha("pr_lamps")}', 'ada', '${AT}');`);
  let n = 0;
  let who = ["ada", "hub"];
  const told = [];
  const asked = [];
  const bytes = new Map();
  const bucket = {
    put: async (k, v) => bytes.set(k, v),
    get: async (k) => (bytes.has(k) ? { body: bytes.get(k) } : null),
    delete: async (ks) => ks.forEach((k) => bytes.delete(k)),
  };
  const deps = {
    rand: (len) => (++n).toString(36).padStart(len, "0"),
    sha256: async (s) => sha(s),
    origin: () => "https://passalong.dev",
    findVisible: async (_db, account, id) =>
      db.raw.prepare("SELECT * FROM project WHERE id = ? AND created_by = ?").get(id, account) ??
      null,
    manages: async () => !deps.outsider,
    writable: async () => true,
    makeWork: async (_c, w) => {
      db.raw
        .prepare(
          `INSERT INTO work (id, account_id, share_key, title, status, outcome, markdown, created, updated)
           VALUES (?, 'ada', 'k', ?, 'done', 'done', '', ?, ?)`,
        )
        .run(w.id, w.title, AT, AT);
      return null;
    },
    hub: () => "",
    keepFile: (c, project, by) => teamFile(c, deps.rand, project, by),
    fileUrl: (_c, file) => fileUrl("https://passalong.dev", file),
    reader: () => null,
    drafter: () => null,
    arrived: async (_c, topic) => void told.push(["arrived", topic]),
    replied: async (_c, request) => void told.push(["replied", request]),
    added: () => void deps.chats++,
    chats: 0,
  };
  const requests = requestRoutes(deps);
  const app = new requests.constructor();
  app.use("*", async (c, next) => {
    c.set("account", who[0]);
    c.set("client", who[1]);
    await next();
  });
  app.route("/", requests);
  app.route(
    "/",
    chatRoutes({
      titleFrom,
      kit,
      mail: async (_c, m) => !deps.unsent && Boolean(asked.push(m)),
      guides: { max: 3, longest: GUIDE_MAX, read: readGuide, find: findGuides },
      ...deps,
      start: (c, ...a) => startRequest(deps, c, ...a),
      write: (c, ...a) => customerWrites(deps, c, ...a),
    }),
  );
  const call = async (method, path, body, headers = {}, env = {}) => {
    const raw = body instanceof Uint8Array;
    const res = await app.request(
      path,
      { method, headers, body: body === undefined || raw ? body : JSON.stringify(body) },
      { DB: db, SHOTS: bucket, ...env },
    );
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {}
    return { status: res.status, headers: res.headers, body: json, text };
  };
  const hub = (method, path, body, env) => call(method, path, body, {}, env);
  const saved = await hub("PUT", "/v1/projects/lamps/chat", {
    name: "Halden Lamps",
    greeting: "Hello. How can we help?",
    hours: "Monday to Friday",
    site: "https://www.Halden.example/shop",
    color: "#f6b941",
  });
  assert.equal(saved.status, 200);
  const base = `/v1/chat/${saved.body.chat.id}`;
  /** A browser on the business's website, holding `token`. */
  const web = (method, path, body, as = MAYA, { origin = SITE, env, ...headers } = {}) =>
    call(
      method,
      base + path,
      body,
      { ...(origin && { origin }), ...(as && { authorization: `Bearer ${as}` }), ...headers },
      env,
    );
  const start = async (more = {}, as = MAYA) =>
    web(
      "POST",
      "/conversations",
      {
        id: "1",
        text: "Could the globe lamp have a dimmer?",
        name: "Maya",
        email: "maya@example.com",
        type: "feature",
        ...more,
      },
      as,
    );
  const topic = async () => (await hub("GET", "/v1/topics?state=received")).body.topics[0];
  return {
    db,
    deps,
    told,
    asked,
    bytes,
    bucket,
    hub,
    call,
    web,
    start,
    topic,
    base,
    as: (...a) => (who = a),
  };
}

test("a website is compared by host, and its subdomains count but lookalikes do not", () => {
  assert.equal(siteHost("https://www.Shop.com/a?b"), "shop.com");
  assert.equal(siteHost("localhost:3000"), "localhost:3000");
  for (const bad of ["", "com", "not a site", "javascript:alert(1)"])
    assert.equal(siteHost(bad), "", bad);
  assert.ok(onSite("https://shop.com", "shop.com"));
  assert.ok(onSite("https://help.shop.com", "shop.com"));
  for (const bad of [
    "https://evilshop.com",
    "https://shop.com.evil.com",
    "null",
    "",
    "https://shop.com:81",
  ])
    assert.ok(!onSite(bad, "shop.com"), bad);
});

test("the chat opens only on the business's website, and a refusal says where it works", async () => {
  const w = await world();
  const ok = await w.web("GET", "", undefined, "");
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("access-control-allow-origin"), SITE);
  assert.deepEqual(ok.body.people, ["Ada"]);
  assert.deepEqual(ok.body.conversations, []);
  assert.ok(!JSON.stringify(ok.body).includes("lamps"), "nothing of the hub's own is in it");
  const away = await w.web("GET", "", undefined, "", { origin: "https://evil.example" });
  assert.equal(away.status, 403);
  assert.match(away.body.message, /only works on halden\.example/);
  await w.hub("PUT", "/v1/projects/lamps/chat/link", { slug: null });
  assert.equal((await w.web("GET", "", undefined, "", { origin: "" })).status, 403);
  // Passalong's own website is on the API's host, where a browser reads without naming an Origin.
  w.db.raw.prepare("UPDATE website_chat SET site = 'passalong.dev'").run();
  assert.equal((await w.web("GET", "", undefined, "", { origin: "" })).status, 200);
  w.db.raw.prepare("UPDATE website_chat SET site = ?").run(new URL(SITE).host);
  assert.equal((await w.web("OPTIONS", "/conversations")).status, 204);
  await w.hub("DELETE", "/v1/projects/lamps/chat");
  assert.equal((await w.web("GET", "")).status, 404);
});

test("a visit to the website is one more on that day's count, and nothing about who", async () => {
  const w = await world();
  const kept = () =>
    w.db.raw
      .prepare("SELECT * FROM chat_visit")
      .all()
      .map((r) => ({ ...r }));
  await w.web("GET", "", undefined, "");
  assert.deepEqual(kept(), [], "the chat asks for its news all day, which is no visit");
  await w.web("GET", "?visit=1", undefined, "");
  await w.web("GET", "?visit=1");
  const robot = { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1)" };
  await w.web("GET", "?visit=1", undefined, "", robot);
  // The chat's own link is no website.
  await w.web("GET", "?visit=1", undefined, "", { origin: "https://passalong.dev" });
  const day = new Date().toISOString().slice(0, 10);
  assert.deepEqual(kept(), [{ chat_id: w.base.split("/").pop(), day, n: 2 }]);
  w.db.raw.exec("DROP TABLE chat_visit");
  assert.equal((await w.web("GET", "?visit=1", undefined, "")).status, 200, "the chat still opens");
});

test("one visitor can never read, write to, close out or list another's conversation", async () => {
  const w = await world();
  const { id } = (await w.start()).body;
  const signed = jwt({ sub: "1", exp: 9e9 }, "not-the-secret");
  for (const as of [EVE, "", token("M"), "cv_short", signed, "pr_lamps", sha(MAYA)]) {
    for (const [method, path, body] of [
      ["GET", ""],
      ["POST", "/messages", { text: "hi" }],
      ["POST", "/typing", {}],
      ["POST", "/rating", { stars: 1 }],
    ])
      assert.equal(
        (await w.web(method, `/conversations/${id}${path}`, body, as)).status,
        404,
        `${as} ${path}`,
      );
    assert.deepEqual((await w.web("GET", "", undefined, as)).body.conversations, []);
  }
  assert.equal((await w.web("GET", `/conversations/${id}`)).body.messages.length, 1);
  assert.equal(w.db.raw.prepare("SELECT COUNT(*) AS n FROM request_message").get().n, 0);
  assert.ok(
    !w.db.raw.prepare("SELECT chat FROM request").get().chat.includes(MAYA),
    "kept as a hash",
  );
});

test("a conversation goes both ways, closes, is rated once, and opens again", async () => {
  const w = await world();
  assert.equal((await w.start({ email: "nope" })).status, 400);
  assert.equal((await w.start({ text: " " })).status, 400);
  const made = await w.start({ page: `${SITE}/lamps/globe` });
  assert.equal(made.status, 201);
  assert.equal((await w.start()).body.id, made.body.id, "Send pressed twice is one conversation");
  assert.deepEqual(
    w.told.map((t) => t[0]),
    ["arrived"],
  );

  const t = await w.topic();
  assert.equal(t.kind, "feature");
  const { requests } = (await w.hub("GET", `/v1/topics/${t.id}`)).body;
  const [r] = requests;
  assert.deepEqual(
    [r.chat, r.needs_reply, r.state, r.url],
    [true, true, "open", `${SITE}/lamps/globe`],
  );
  assert.equal((await w.hub("GET", "/v1/topics?state=reply")).body.topics.length, 1);
  // Narrowed to a type, the tabs count only that; the menu's numbers stay whole.
  const only = async (q) => (await w.hub("GET", `/v1/topics?${q}`)).body;
  for (const [q, n] of [
    ["kind=feature", 1],
    ["kind=bug", 0],
  ]) {
    const got = await only(q);
    assert.deepEqual([got.topics.length, got.counts.received, got.counts.reply], [n, n, n], q);
    assert.deepEqual(got.kinds, { feature: 1, bug: 0, question: 0 }, q);
  }
  assert.equal((await w.hub("GET", "/v1/topics?kind=wish")).status, 400);
  const team = `/v1/topics/${t.id}/requests/${r.id}`;
  const at = `/conversations/${made.body.id}`;

  assert.equal((await w.web("GET", at)).body.seen, "");
  await w.web("POST", `${at}/typing`, {});
  assert.equal((await w.hub("GET", `${team}/messages`)).body.typing, true);
  assert.ok((await w.web("GET", at)).body.seen, "the team opened it");
  await w.hub("POST", `${team}/typing`, {});
  assert.equal((await w.web("GET", at)).body.typing, true);
  await w.hub("POST", `${team}/messages`, { text: "Would three levels do?" });
  // The classifier's title is for the team. The customer keeps their own words.
  w.db.raw.exec("UPDATE request SET title = 'Asks for a dimmer'");
  const list = (await w.web("GET", "")).body.conversations;
  assert.notEqual(list[0].title, "Asks for a dimmer");
  assert.deepEqual(
    [list[0].unread, list[0].by, list[0].text],
    [true, "Ada", "Would three levels do?"],
  );
  const got = (await w.web("GET", `${at}?reading=1`)).body;
  assert.deepEqual([got.typing, got.messages[1].by, got.messages[1].mine], [false, "Ada", false]);
  assert.equal((await w.web("GET", "")).body.conversations[0].unread, false);

  await w.web("POST", `${at}/messages`, { id: "2", text: "Three is plenty." });
  await w.web("POST", `${at}/messages`, { id: "2", text: "Three is plenty." });
  assert.equal((await w.web("GET", at)).body.messages.length, 3);
  assert.deepEqual(
    w.told.map((x) => x[0]),
    ["arrived", "replied"],
  );

  assert.equal((await w.web("POST", `${at}/rating`, { stars: 5 })).status, 409);
  await w.hub("PATCH", team, { state: "resolved" });
  await w.hub("PATCH", team, { state: "resolved" });
  assert.equal((await w.web("POST", `${at}/rating`, { stars: 6 })).status, 400);
  await w.web("POST", `${at}/rating`, { stars: 4, comment: "Quick" });
  const rated = (await w.web("POST", `${at}/rating`, { stars: 1 })).body;
  assert.deepEqual([rated.closed, rated.closes.map((x) => x.stars)], [true, [4]]);
  const seen = (await w.hub("GET", `${team}/messages`)).body.closes;
  assert.deepEqual([seen.length, seen[0].stars, seen[0].comment], [1, 4, "Quick"]);
  assert.equal(
    (await w.web("POST", `${at}/messages`, { text: "One more thing" })).body.closed,
    false,
  );
  await w.hub("PATCH", team, { state: "resolved" });
  assert.deepEqual(
    (await w.web("GET", at)).body.closes.map((x) => x.stars),
    [4, 0],
    "asked again",
  );
  await w.web("POST", `${at}/messages`, { text: "And another" });
  const late = (await w.web("POST", `${at}/rating`, { stars: 5 })).body;
  assert.deepEqual(
    [late.closed, late.closes.map((x) => x.stars)],
    [false, [4, 5]],
    "kept though it is open again, and it stays open",
  );
});

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const LAGOS = { city: "Lagos", country: "NG", timezone: "Africa/Lagos" };

test("a chat keeps where it was started from, for the team and never for the customer", async () => {
  const w = await world();
  const ask = { id: "1", text: "Do you deliver?", email: "maya@example.com" };
  const sent = await w.web("POST", "/conversations", ask, MAYA, {
    "user-agent": IPHONE,
    "cf-connecting-ip": "203.0.113.9",
    env: { VISITOR: LAGOS },
  });
  assert.equal(sent.status, 201);
  assert.ok(!sent.text.includes("Lagos"));
  const { id } = await w.topic();
  const seen = async () => (await w.hub("GET", `/v1/topics/${id}`)).body.requests[0].visitor;
  const lagos = { city: "Lagos", country: "NG", zone: "Africa/Lagos", device: "iPhone, Safari" };
  assert.deepEqual(await seen(), lagos);
  const row = w.db.raw.prepare("SELECT * FROM request").get();
  assert.ok(!JSON.stringify(row).includes("203.0.113.9"));
  // Writing again from somewhere else changes nothing.
  const more = { id: "2", text: "On Sundays?" };
  await w.web("POST", `/conversations/${sent.body.id}/messages`, more, MAYA, {
    env: { VISITOR: { city: "Paris", country: "FR", timezone: "Europe/Paris" } },
  });
  assert.deepEqual(await seen(), lagos);
});

test("a visitor's place and device are read only when they are known", async () => {
  const of = (cf, agent) => JSON.parse(visitorOf(cf, agent) || "null");
  assert.equal(of(undefined, ""), null);
  assert.equal(of({ city: "x", country: "XX", timezone: "UTC" }), null);
  assert.equal(of({ country: "T1", timezone: "UTC" }), null);
  assert.equal(of({ ...LAGOS, timezone: "Nowhere/Here" }).zone, "");
  const chrome = "(KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
  for (const [agent, device] of [
    [
      `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ${chrome} Edg/143.0`,
      "Windows, Edge",
    ],
    [`Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 ${chrome}`, "Android, Chrome"],
    [`Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 ${chrome}`, "Mac, Chrome"],
    ["Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0", "Linux, Firefox"],
    [IPHONE.replace("Version/18.5", "CriOS/143.0"), "iPhone, Chrome"],
  ])
    assert.equal(of(undefined, agent).device, device);
  const w = await world();
  await w.start();
  const { id } = await w.topic();
  const { requests } = (await w.hub("GET", `/v1/topics/${id}`)).body;
  assert.equal(requests[0].visitor, null);
});

test("a chat request is built and shipped like any other, and the customer sees each step", async () => {
  const w = await world();
  const { id } = (await w.start()).body;
  const t = await w.topic();
  await w.hub("POST", `/v1/topics/${t.id}/build`, {});
  const planned = (await w.web("GET", `/conversations/${id}`)).body;
  assert.equal(planned.status, "planned");
  const listed = async () => (await w.web("GET", "")).body.conversations[0];
  assert.deepEqual([(await listed()).unread, (await listed()).step], [true, "planned"]);
  await w.web("GET", `/conversations/${id}?reading=1`);
  assert.equal((await listed()).unread, false);
  await new Promise((r) => setTimeout(r, 5));
  assert.ok(planned.decided);
  assert.equal((await w.hub("POST", `/v1/topics/${t.id}/shipped`, {})).status, 200);
  assert.deepEqual([(await listed()).unread, (await listed()).step], [true, "shipped"]);
  const done = (await w.web("GET", `/conversations/${id}`)).body;
  assert.deepEqual([done.status, done.closed, done.closes.length], ["shipped", true, 1]);
});

test("the team can delete a chat conversation, and it is gone from the website too", async () => {
  const w = await world();
  const { id } = (await w.start()).body;
  const t = await w.topic();
  const { requests } = (await w.hub("GET", `/v1/topics/${t.id}`)).body;
  const path = `/v1/topics/${t.id}/requests/${requests[0].id}`;
  w.as("ben", "hub");
  assert.equal((await w.hub("DELETE", path)).status, 404);
  w.as("ada", "token");
  assert.equal((await w.hub("DELETE", path)).status, 403);
  w.as("ada", "hub");
  assert.equal((await w.hub("DELETE", path)).status, 204);
  assert.equal((await w.web("GET", `/conversations/${id}`)).status, 404);
  assert.equal(await w.topic(), undefined);
});

test("the app's own door never sees chat requests, and is not sent them", async () => {
  const w = await world();
  await w.start();
  const key = { authorization: "Bearer pr_lamps" };
  assert.deepEqual((await w.call("GET", "/v1/requests", undefined, key)).body.requests, []);
  const { sender_id, topic_id, id } = w.db.raw.prepare("SELECT * FROM request").get();
  assert.equal((await w.call("GET", `/v1/requests/${sender_id}`, undefined, key)).status, 404);
  w.db.raw.exec(
    `INSERT INTO product_app (project_id, url, secret, since) VALUES ('lamps', 'https://app.example', 's', '${AT}')`,
  );
  await w.hub("POST", `/v1/topics/${topic_id}/requests/${id}/messages`, { text: "Hello" });
  await w.hub("POST", `/v1/topics/${topic_id}/decline`, { reason: "Not this year" });
  assert.equal(
    await tellProducts(w.db, async () => "", new Date(Date.now() + 60_000).toISOString()),
    0,
  );
});

const b64 = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
function jwt(claims, secret, head = { alg: "HS256", typ: "JWT" }) {
  const body = `${b64(head)}.${b64(claims)}`;
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
}
test("a signed-in customer is who the business's server signed, and nothing else passes", async () => {
  const w = await world();
  const exp = Math.floor(Date.now() / 1000) + 600;
  const claims = { sub: "cus_42", name: "Máya", email: "maya@example.com", exp };
  assert.equal(await readCustomer(jwt(claims, ""), ""), null, "no secret made yet signs nobody");
  const { body } = await w.hub("POST", "/v1/projects/lamps/chat/secret", {});
  assert.ok(
    !JSON.stringify((await w.hub("GET", "/v1/projects/lamps/chat")).body).includes(body.secret),
  );
  const good = jwt(claims, body.secret);
  const open = (await w.web("GET", "", undefined, good)).body;
  assert.deepEqual(open.customer, { name: "Máya", email: "maya@example.com" });
  const { id } = (await w.start({ name: "", email: "" }, good)).body;
  // Another device, later: the same id, another token.
  const later = jwt({ ...claims, exp: exp + 60 }, body.secret);
  assert.equal((await w.web("GET", "", undefined, later)).body.conversations[0].id, id);
  const [h, , sig] = good.split(".");
  for (const bad of [
    jwt(claims, "guess"),
    jwt({ ...claims, exp: 1 }, body.secret),
    jwt({ ...claims, exp: undefined }, body.secret),
    jwt({ ...claims, sub: "" }, body.secret),
    jwt(claims, body.secret, { alg: "none" }),
    `${h}.${b64({ ...claims, sub: "cus_43" })}.${sig}`,
    `${h}.${b64(claims)}.`,
    jwt({ ...claims, sub: "cus_43" }, body.secret),
  ])
    assert.equal((await w.web("GET", `/conversations/${id}`, undefined, bad)).status, 404, bad);
  await w.hub("POST", "/v1/projects/lamps/chat/secret", {});
  assert.equal((await w.web("GET", `/conversations/${id}`, undefined, good)).status, 404);
});

test("photos go with the message of whoever added them, and are swept when nobody sent them", async () => {
  const w = await world();
  const png = new Uint8Array([137, 80, 78, 71]);
  const type = { "content-type": "image/png", "x-photo-name": encodeURIComponent("lampé.png") };
  const add = async (as) => (await w.web("POST", "/photos", png, as, type)).body.id;
  assert.equal(
    (await w.web("POST", "/photos", png, MAYA, { "content-type": "image/svg+xml" })).status,
    415,
  );
  assert.equal((await w.web("POST", "/photos", png, "", type)).status, 401);
  const [mine, eves, spare] = [await add(MAYA), await add(EVE), await add(MAYA)];
  assert.equal((await w.start({ photos: [eves] })).status, 400, "someone else's photo");
  const { messages } = (await w.start({ photos: [mine] })).body;
  assert.deepEqual(messages[0].files, [
    { url: `https://passalong.dev/v1/chat/photos/${mine}`, name: "lampé.png" },
  ]);
  const got = await w.call("GET", `/v1/chat/photos/${mine}`);
  assert.equal(got.status, 200);
  assert.match(got.headers.get("content-security-policy"), /sandbox/);
  assert.equal(await sweepPhotos({ DB: w.db, SHOTS: w.bucket }), 0, "a day to send it");
  assert.equal(await sweepPhotos({ DB: w.db, SHOTS: w.bucket }, Date.now() + 25 * 3600_000), 2);
  assert.deepEqual([...w.bytes.keys()], [`chat/${mine}.png`]);
  assert.equal((await w.call("GET", `/v1/chat/photos/${spare}`)).status, 404);
  w.db.raw.exec("DELETE FROM request");
  assert.equal((await w.call("GET", `/v1/chat/photos/${mine}`)).status, 404, "gone at once");
  assert.equal(await sweepPhotos({ DB: w.db, SHOTS: w.bucket }), 1);
  assert.equal(w.bytes.size, 0);
});

test("a teammate's attachments go with their reply, and only the one who added them can send them", async () => {
  const w = await world();
  const { id } = (await w.start()).body;
  const at = `/v1/topics/${(await w.topic()).id}/requests/${id}`;
  const png = new Uint8Array([137, 80, 78, 71]);
  const type = { "content-type": "image/png", "x-photo-name": "where%20to%20tap.png" };
  const add = async () => (await w.call("POST", `${at}/attachments`, png, type)).body.id;
  const [one, two] = [await add(), await add()];
  const reply = (attachments, text = "") => w.hub("POST", `${at}/messages`, { text, attachments });
  assert.equal(
    (await w.call("POST", `${at}/attachments`, png, { "content-type": "text/html" })).status,
    415,
  );
  const theirs = (await w.web("POST", "/photos", png, MAYA, type)).body.id;
  assert.equal((await reply([theirs])).status, 400, "a customer's photo");
  w.as("ben", "hub");
  assert.equal(
    (await w.call("POST", `${at}/attachments`, png, type)).status,
    404,
    "not their project",
  );
  w.as("ada", "agent");
  assert.equal(
    (await w.call("POST", `${at}/attachments`, png, type)).status,
    403,
    "a person replies",
  );
  w.as("ada", "hub");
  assert.equal((await reply([])).status, 400);
  assert.equal((await reply([one, one])).status, 400);
  assert.equal((await reply(Array(5).fill(one))).status, 400);

  const sent = await reply([one, two]);
  assert.equal(sent.status, 201);
  const files = [one, two].map((p) => ({
    url: `https://passalong.dev/v1/chat/photos/${p}`,
    name: "where to tap.png",
  }));
  assert.deepEqual(sent.body.messages.at(-1).files, files);
  const seen = (await w.web("GET", `/conversations/${id}`)).body.messages.at(-1);
  assert.deepEqual([seen.mine, seen.files], [false, files], "the customer sees them");
  assert.equal((await reply([one], "Again")).status, 400, "sent already");
  await sweepPhotos({ DB: w.db, SHOTS: w.bucket }, Date.now() + 25 * 3600_000);
  assert.deepEqual([...w.bytes.keys()].sort(), [`chat/${one}.png`, `chat/${two}.png`].sort());
});

test("a teammate can attach a PDF: its link says what it is, and it is saved, not opened", async () => {
  const w = await world();
  const { id } = (await w.start()).body;
  const at = `/v1/topics/${(await w.topic()).id}/requests/${id}`;
  const type = { "content-type": "application/pdf", "x-photo-name": "Ada%27s%20guide.pdf" };
  const pdf = new TextEncoder().encode("%PDF-1.7");
  assert.equal((await w.web("POST", "/photos", pdf, MAYA, type)).status, 415, "customers: photos");
  const html = new TextEncoder().encode("<html>");
  assert.equal((await w.call("POST", `${at}/attachments`, html, type)).status, 400, "not a PDF");
  const added = (await w.call("POST", `${at}/attachments`, pdf, type)).body.id;
  const sent = await w.hub("POST", `${at}/messages`, { attachments: [added] });
  const [file] = sent.body.messages.at(-1).files;
  assert.deepEqual(file, {
    url: `https://passalong.dev/v1/chat/photos/${added}.pdf`,
    name: "Ada's guide.pdf",
  });
  const got = await w.call("GET", new URL(file.url).pathname);
  assert.equal(got.status, 200);
  assert.equal(got.headers.get("content-type"), "application/pdf");
  assert.equal(
    got.headers.get("content-disposition"),
    "attachment; filename*=UTF-8''Ada%27s%20guide.pdf",
  );
});

test("a flood is slowed by address and stopped for the day by product", async () => {
  const w = await world();
  const env = { CHAT_START_LIMIT: { limit: async () => ({ success: false }) } };
  const body = { id: "9", text: "Hi", name: "M", email: "m@example.com" };
  const slow = await w.web("POST", "/conversations", body, MAYA, { env });
  assert.deepEqual([slow.status, slow.headers.get("retry-after")], [429, "60"]);
  await w.start();
  const at = new Date().toISOString();
  w.db.raw.exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${CHATS_A_DAY})
    INSERT INTO request (id, project_id, sender_id, topic_id, title, text, created, changed, chat)
    SELECT 'f' || i, 'lamps', 'f' || i, (SELECT id FROM topic), 't', 't', '${at}', '${at}', 'x' FROM n`);
  assert.equal((await w.web("POST", "/conversations", body, EVE)).status, 429);
});

test("setting it up is for whoever manages the project, signed in to the hub", async () => {
  const w = await world();
  const path = "/v1/projects/lamps/chat";
  const good = { name: "H", greeting: "Hi", hours: "", site: "halden.example", color: "#3f55b8" };
  for (const bad of [
    { name: "" },
    { greeting: "" },
    { site: "halden" },
    { color: "red" },
    { color: "#fff" },
    { color: '#0f62fe"><script>' },
    { hours: "x".repeat(61) },
  ])
    assert.equal((await w.hub("PUT", path, { ...good, ...bad })).status, 400, JSON.stringify(bad));
  const { id } = (await w.hub("GET", path)).body.chat;
  assert.equal(
    (await w.hub("PUT", path, good)).body.chat.id,
    id,
    "the code on the website keeps working",
  );
  const own = await w.hub("PUT", path, { ...good, color: "#0F62FE" });
  assert.equal(own.body.chat.color, "#0f62fe", "any hex colour is taken");
  assert.equal(w.deps.chats, 1, "counted when it was added, and not each time it is saved");
  w.as("ben", "hub");
  assert.equal((await w.hub("GET", path)).status, 404);
  w.as("ada", "token");
  assert.equal((await w.hub("PUT", path, good)).status, 403);
});

test("a business chooses its rows and its look, and a bad one is refused with what to change", async () => {
  const w = await world();
  const path = "/v1/projects/lamps/chat";
  const first = (await w.hub("GET", path)).body;
  assert.deepEqual(
    first.look.rows.map((x) => x.title),
    ["Ask a question", "Report a problem", "Suggest an idea"],
  );
  const good = { ...first.chat, look: first.look };
  const put = (look) => w.hub("PUT", path, { ...good, look: { ...first.look, ...look } });
  const [ask] = first.look.rows;
  const help = { title: "Care", does: "link", url: "halden.example/care" };
  const got = await put({ theme: "dark", side: "left", label: "Chat", rows: [help, ask] });
  assert.equal(got.status, 200);
  assert.equal(got.body.look.rows[0].url, "https://halden.example/care");
  const seen = (await w.web("GET", "")).body.look;
  assert.deepEqual(seen, got.body.look, "the website draws what was saved");
  // A hub page loaded before this shipped sends no look, and must not reset it.
  await w.hub("PUT", path, { ...good, look: undefined });
  assert.equal((await w.web("GET", "")).body.look.theme, "dark");
  for (const [bad, says] of [
    [{ rows: [help] }, /starts a conversation/],
    [{ rows: [] }, /starts a conversation/],
    [{ rows: Array(6).fill(ask) }, /up to 5/],
    [{ rows: [{ ...ask, title: " " }] }, /title/],
    [{ rows: [ask, { ...help, url: "javascript:alert(1)" }] }, /web address/],
    [{ rows: [ask, { ...help, url: "data:text/html,x" }] }, /web address/],
    [{ rows: [ask, null] }, /title/],
    [{ label: "x".repeat(25) }, /under 25/],
    [{ header: "image" }, /header image/],
    [{ logo: '");}' }, /image is missing/],
  ]) {
    const no = await put(bad);
    assert.equal(no.status, 400, JSON.stringify(bad));
    assert.match(no.body.message, says);
  }
  assert.equal((await put({ theme: "neon" })).body.look.theme, "light");
  assert.equal((await put({})).body.look.size, "medium", "what a new chat starts with");
  assert.equal((await put({ sound: "off" })).body.look.sound, "off");
  assert.equal((await put({ size: "small" })).body.look.size, "small");
  assert.equal((await put({ text: "white" })).body.look.text, "white");
  assert.equal((await put({ text: "#fff" })).body.look.text, "auto");
});

test("a business that hides its team's names never sends them, in the chat or by email", async () => {
  const w = await mailed();
  const path = "/v1/projects/lamps/chat";
  const { chat, look } = (await w.hub("GET", path)).body;
  assert.deepEqual((await w.web("GET", "")).body.people, ["Ada"]);
  await w.hub("PUT", path, { ...chat, look: { ...look, who: "business" } });
  const { id } = (await w.start()).body;
  const { topic_id, id: request } = w.db.raw.prepare("SELECT * FROM request").get();
  await w.hub("POST", `/v1/topics/${topic_id}/requests/${request}/messages`, { text: "It does." });
  const all = (await w.web("GET", "", undefined, MAYA)).body;
  const one = (await w.web("GET", `/conversations/${id}`, undefined, MAYA)).body;
  assert.deepEqual([all.people, all.conversations[0].by], [[], chat.name]);
  assert.equal(one.messages.at(-1).by, chat.name);
  assert.equal(await w.tick(4), 1);
  assert.doesNotMatch(JSON.stringify([all, one, w.out.at(-1)]), /Ada/);
});

test("a logo belongs to its project, stays while it is used, and is swept once it is not", async () => {
  const w = await world();
  const path = "/v1/projects/lamps/chat";
  const png = new Uint8Array([137, 80, 78, 71]);
  const type = { "content-type": "image/png" };
  const add = async (project = "lamps") =>
    (await w.call("POST", `/v1/projects/${project}/chat/image`, png, type)).body.id;
  const { chat, look } = (await w.hub("GET", path)).body;
  const put = (logo) => w.hub("PUT", path, { ...chat, look: { ...look, logo } });
  const later = () => sweepPhotos({ DB: w.db, SHOTS: w.bucket }, Date.now() + 25 * 3600_000);
  const svg = { "content-type": "image/svg+xml" };
  assert.equal((await w.call("POST", `${path}/image`, png, svg)).status, 415);
  w.as("ben", "hub");
  assert.equal((await w.call("POST", `${path}/image`, png, type)).status, 404);
  const bens = await add("other");
  w.as("ada", "hub");
  assert.equal((await put(bens)).status, 400, "another project's image");
  const visitors = (await w.web("POST", "/photos", png, MAYA, type)).body.id;
  assert.equal((await put(visitors)).status, 400, "a customer's photo");
  const [old, used] = [await add(), await add()];
  assert.equal((await put(old)).status, 200);
  assert.equal((await put(used)).status, 200);
  assert.equal(await later(), 3, "ben's, the visitor's and the replaced one");
  assert.equal((await w.call("GET", `/v1/chat/photos/${used}`)).status, 200);
  await w.hub("DELETE", path);
  assert.equal(await later(), 1);
  assert.equal(w.bytes.size, 0);
});

test("a brand colour used for words on white always reaches 4.5:1", () => {
  const light = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  for (let n = 0; n < 4096; n++) {
    const color = `#${n.toString(16).padStart(3, "0").replace(/./g, "$&$&")}`;
    const white = 1.05 / (light(wordsIn(color)) + 0.05);
    assert.ok(white >= 4.5, `${color} on white: ${white}`);
  }
});

/** The world with email on, and a run of the every-minute tick `min` minutes from now. */
async function mailed(inbox = "") {
  const w = await world();
  w.db.raw.exec("UPDATE account SET email_verified = 'x'");
  const out = [];
  let refuse = "";
  let n = 0;
  const env = { DB: w.db, EMAIL: {} };
  const deps = {
    rand: (len) => (++n).toString(36).padStart(len, "z"),
    sha256: async (s) => sha(s),
    titleFrom,
    threadHeaders,
    origin: "https://passalong.dev",
    inbox,
    send: async (m) => {
      if (!refuse) out.push(m);
      return { failed: refuse, id: refuse ? "" : `<sent-${out.length}@mail.passalong.dev>` };
    },
  };
  return {
    ...w,
    out,
    refuse: (code) => {
      refuse = code;
    },
    tick: (min) => emailVisitors(env, deps, Date.now() + min * 60_000),
    remind: (days) => remindVisitors(env, deps, Date.now() + days * DAY),
  };
}
const DAY = 24 * 3600_000;
test("an email stopped by the pause or the limit is never sent later, nor said to be sent", async () => {
  const w = await mailed();
  await w.start();
  const { topic_id, id: request } = w.db.raw.prepare("SELECT * FROM request").get();
  const thread = `/v1/topics/${topic_id}/requests/${request}/messages`;
  await w.hub("POST", thread, { text: "It does." });
  w.db.raw
    .prepare("UPDATE topic SET status = 'shipped', decided_at = ?")
    .run(new Date().toISOString());
  w.refuse("HELD");
  assert.equal(await w.tick(4), 0);
  assert.equal((await w.hub("GET", thread)).body.emailed, "");
  w.refuse("");
  assert.equal(await w.tick(5), 0, "nothing waits to go");
  assert.equal(w.out.length, 0);
  await new Promise((done) => setTimeout(done, 3));
  await w.hub("POST", thread, { text: "In brass too." });
  assert.equal(await w.tick(9), 1, "what comes after it goes");
  assert.match(w.out[0].lines.join("\n"), /In brass too/);
});

test("an email is a letter: each person's words run on, signed once, with nothing hidden", () => {
  const mail = {
    to: "maya@example.com",
    customer: "Maya",
    site: "halden.example",
    business: "Halden",
    color: "#ffb347",
    logo: "",
    title: "Lamp",
    asked: "Does it come in brass?",
    askedAt: "2026-12-22T16:40:00.000Z",
    replies: [
      { by: "Sade", text: "Yes.", files: [] },
      { by: "Sade", text: "Four are left.", files: [] },
      { by: "Ben", text: "I can post one.", files: [] },
    ],
    decision: "",
    reason: "",
    ask: false,
    open: "https://halden.example/",
    stop: "https://passalong.dev/stop",
    replyTo: "chat+x@passalong.dev",
    origin: "https://passalong.dev",
  };
  const { html, lines } = chatMail(mail);
  assert.match(
    lines.join("\n"),
    /^Hello Maya,\n\nYes\.\n\nFour are left\.\n\nSade\nHalden\n\nI can post one\.\n\nBen\nHalden\n\nYou wrote on 22 December: Does it come in brass\?/,
  );
  assert.equal(html.match(/>Sade</g).length, 1);
  assert.doesNotMatch(html, /display:none|&zwnj;/);
  assert.doesNotMatch(html, /[^-]color:#ffb347/, "too light to read on white");
  // A logo stands on the white: the chat's colour behind it hides a logo of that colour.
  const logo = chatMail({ ...mail, logo: "https://passalong.dev/v1/chat/photos/x" }).html;
  assert.match(logo, /<td style="padding-bottom:28px"><img src="[^"]*photos\/x" alt="Halden"/);
  const no = chatMail({ ...mail, replies: [], decision: "declined", reason: "No brass." });
  assert.match(no.lines.join("\n"), /for now\.\n\nNo brass\.\n\nHalden\n/);
});

const codeIn = (m) => /#website-chat=([a-z0-9]{40})/.exec(m.lines.join("\n"))[1];
const stopIn = (m) => /\/v1\/chat\/stop\/[a-z0-9]{40}/.exec(m.lines.join("\n"))[0];

test("a customer who left is emailed once, with replies close together in one", async () => {
  const w = await mailed();
  const { id } = (await w.start()).body;
  const { topic_id, id: request } = w.db.raw.prepare("SELECT * FROM request").get();
  const thread = `/v1/topics/${topic_id}/requests/${request}/messages`;
  await w.hub("POST", thread, { text: "Yes, <b>it</b> does." });
  await w.hub("POST", thread, { text: "In brass too." });
  assert.equal(await w.tick(1), 0, "they may still be there");
  assert.equal(await w.tick(4), 1);
  assert.equal(await w.tick(5), 0, "once");
  const [m] = w.out;
  assert.equal(m.to, "maya@example.com");
  assert.equal(m.subject, "Re: Could the globe lamp have a dimmer?");
  assert.equal(m.headers.References, undefined, "the first of its thread");
  assert.match(m.lines.join("\n"), /Yes, <b>it<\/b> does\.[^]*In brass too\./);
  assert.match(m.html, /&lt;b&gt;it/);
  assert.match(m.html, /Could the globe lamp have a dimmer\?/, "with what they asked");
  assert.match(m.html, /#f6b941/, "in the business's colour");
  assert.match(m.headers["List-Unsubscribe"], /^<https:\/\/passalong\.dev\/v1\/chat\/stop\//);
  assert.ok((await w.hub("GET", thread)).body.emailed, "the team sees it went");

  await w.hub("POST", thread, { text: "Anything else?" });
  await w.web("GET", `/conversations/${id}?reading=1`);
  assert.equal(await w.tick(9), 0, "they read it in the chat");
  // Later than what they read: a test does both in one millisecond.
  await new Promise((done) => setTimeout(done, 2));
  await w.hub("POST", `/v1/topics/${topic_id}/decline`, { reason: "We are out of brass." });
  assert.equal(await w.tick(13), 1);
  assert.match(w.out[1].lines.join("\n"), /not to do this for now[^]*out of brass/);
  assert.equal(w.out[1].subject, m.subject, "one thread, whatever the news");
  assert.equal(w.out[1].headers["In-Reply-To"], "<sent-1@mail.passalong.dev>");
});

test("a first message always needs an email, unless the business's website gave it", async () => {
  const w = await world();
  // Chosen before there was no choice.
  w.db.raw.prepare("UPDATE website_chat SET look = json_set(look, '$.email', 'after')").run();
  for (const email of [undefined, "", "nope"]) {
    const refused = await w.start({ email });
    assert.equal(refused.status, 400);
    assert.match(refused.text, /Enter a valid email address/);
  }
  assert.equal((await w.start()).status, 201);
  const { body } = await w.hub("POST", "/v1/projects/lamps/chat/secret", {});
  const exp = Math.floor(Date.now() / 1000) + 600;
  const signed = (more) => jwt({ sub: "cus_42", exp, ...more }, body.secret);
  assert.equal((await w.start({ email: "" }, signed({ email: "ada@example.com" }))).status, 201);
  for (const more of [{ sub: "cus_43" }, { sub: "cus_44", email: "not one" }]) {
    assert.equal((await w.web("GET", "", undefined, signed(more))).body.customer.email, "");
    assert.equal((await w.start({ email: "" }, signed(more))).status, 400);
    assert.equal((await w.start({ email: "bo@example.com" }, signed(more))).status, 201);
  }
});

/** `mailed`, with one conversation started and what the team and the customer do in it. */
async function closing(inbox = "") {
  const w = await mailed(inbox);
  const { id } = (await w.start()).body;
  const { topic_id, id: request } = w.db.raw.prepare("SELECT * FROM request").get();
  const at = `/v1/topics/${topic_id}/requests/${request}`;
  // Everything here is ordered by its time, and a test does two things in one millisecond.
  const then = async (what) => {
    await new Promise((done) => setTimeout(done, 3));
    return what();
  };
  return {
    ...w,
    id,
    request,
    at,
    topic_id,
    reply: (text, state) => then(() => w.hub("POST", `${at}/messages`, { text, state })),
    resolve: () => then(() => w.hub("PATCH", at, { state: "resolved" })),
    write: (text) => then(() => w.web("POST", `/conversations/${id}/messages`, { id: text, text })),
    closes: () => w.db.raw.prepare("SELECT stars, mailed FROM request_close ORDER BY id").all(),
    text: (n) => w.out[n].lines.join("\n"),
  };
}
const asks = (m) => /How did we do\?/.test(m.lines.join("\n")) && /How did we do\?/.test(m.html);

test("reply and resolve asks how it went in the same email, and the answer is sent in the chat", async () => {
  const w = await closing("in.passalong.dev");
  await w.reply("Yes, it does.", "resolved");
  assert.equal(await w.tick(4), 1);
  assert.equal(await w.tick(9), 0, "never a second email");
  const [m] = w.out;
  assert.ok(asks(m));
  assert.match(w.text(0), /Yes, it does\.[^]*Ada\nHalden Lamps[^]*How did we do\?/);
  assert.match(w.text(0), /If you need anything else, reply to this email, or continue/);
  const links = [...w.text(0).matchAll(/^(.+): (https:\S+&rate=(\d))$/gm)];
  assert.deepEqual(
    links.map((l) => [l[1], l[3]]),
    [
      ["Poor", "1"],
      ["Not great", "2"],
      ["Okay", "3"],
      ["Good", "4"],
      ["Great", "5"],
    ],
  );
  for (const [, , url] of links) assert.ok(m.html.includes(`href="${url.replace("&", "&amp;")}"`));
  // A face over each word, which a screen reader skips: the word is the answer.
  assert.equal(m.html.match(/<span aria-hidden="true"[^>]*>\p{Emoji}/gu).length, 5);
  // What a mail scanner, or a customer who only looks, does: opens it and reads.
  const code = codeIn(m);
  assert.equal((await w.web("POST", "/open", { code }, EVE)).body.id, w.id);
  await w.web("GET", `/conversations/${w.id}?reading=1`, undefined, EVE);
  assert.equal(w.closes()[0].stars, 0, "opening the link records nothing");
  const sent = await w.web("POST", `/conversations/${w.id}/rating`, { stars: 4 }, EVE);
  assert.equal(sent.body.closes[0].stars, 4);
  assert.equal((await w.hub("GET", `${w.at}/messages`)).body.closes[0].stars, 4, "in the hub");
});

test("an email while the conversation is open does not ask", async () => {
  const w = await closing();
  await w.reply("Which lamp?", "waiting");
  await w.tick(4);
  assert.ok(!asks(w.out[0]));
  assert.match(w.text(0), /To answer, continue in the chat/);
});

test("closed with no words after an answer, a customer who left is told once, in the same thread", async () => {
  const w = await closing();
  await w.reply("Yes, it does.", "waiting");
  assert.equal(await w.tick(4), 1);
  await w.resolve();
  assert.equal(await w.tick(2), 0, "it may be opened again");
  assert.equal(await w.tick(9), 1);
  assert.equal(await w.tick(14), 0, "once");
  assert.ok(!asks(w.out[0]) && asks(w.out[1]));
  assert.match(w.text(1), /^Hello Maya,\n\nWe've closed this conversation\.\n\nHalden Lamps\n/);
  assert.doesNotMatch(w.text(1), /Yes, it does/, "they were sent that already");
  assert.match(w.out[1].html, /<title>Your conversation is closed</);
  assert.equal(w.out[1].subject, w.out[0].subject);
  assert.equal(w.out[1].headers["In-Reply-To"], "<sent-1@mail.passalong.dev>");
  assert.ok(stopIn(w.out[1]));
});

test("shipped closes the conversation, so its email asks too", async () => {
  const w = await closing();
  const now = new Date().toISOString();
  w.db.raw.prepare("UPDATE topic SET status = 'shipped', decided_at = ?").run(now);
  w.db.raw.prepare("INSERT INTO request_close (request_id, at) VALUES (?, ?)").run(w.request, now);
  w.db.raw.exec("UPDATE request SET state = 'resolved'");
  assert.equal(await w.tick(4), 1);
  assert.ok(asks(w.out[0]));
  assert.match(w.text(0), /is ready/);
  assert.equal(await w.tick(9), 0);
});

test("nobody is asked who saw it close, rated it, opened it again, or stopped the emails", async () => {
  const skipped = {
    "saw it close in the chat": (w) => w.web("GET", `/conversations/${w.id}?reading=1`),
    "rated it": (w) => w.web("POST", `/conversations/${w.id}/rating`, { stars: 5 }),
    "wrote again": (w) => w.write("One more thing"),
    "stopped the emails": (w) => w.call("POST", stopIn(w.out[0])),
    "the team opened it again": (w) => w.hub("PATCH", w.at, { state: "open" }),
  };
  for (const [why, act] of Object.entries(skipped)) {
    const w = await closing();
    await w.reply("Yes, it does.", "waiting");
    await w.tick(4);
    await w.resolve();
    await act(w);
    assert.equal(await w.tick(9), 0, why);
  }
  // Another tab asks for the conversation without anybody looking at it.
  const w = await closing();
  await w.reply("Yes, it does.", "waiting");
  await w.tick(4);
  await w.resolve();
  await w.web("GET", `/conversations/${w.id}`);
  assert.equal(await w.tick(9), 1);

  const rated = await closing();
  await rated.reply("Yes, it does.", "resolved");
  await rated.web("POST", `/conversations/${rated.id}/rating`, { stars: 5 });
  assert.equal(await rated.tick(4), 1, "the reply still goes");
  assert.ok(!asks(rated.out[0]), "without the question");
});

test("a reply after they rated a closed conversation is emailed, with the chat left open on their screen", async () => {
  const w = await closing();
  await w.reply("I don't have a price for that yet.", "resolved");
  await w.web("GET", `/conversations/${w.id}?reading=1`);
  await w.web("POST", `/conversations/${w.id}/rating`, { stars: 3 });
  await w.reply("I have it now: it's $100.", "waiting");
  // What the page asks while nobody is at it (chat.js, `here`).
  await w.web("GET", `/conversations/${w.id}`);
  assert.equal(await w.tick(2), 0, "they may come back");
  assert.equal(await w.tick(4), 1);
  assert.match(w.text(0), /it's \$100/);
  assert.doesNotMatch(w.text(0), /for that yet/, "they saw that one");
  assert.ok(!asks(w.out[0]), "they rated it already");
  assert.equal(await w.tick(9), 0, "once");
});

test("closing with nothing new said since the last close sends nothing", async () => {
  const w = await closing();
  await w.resolve();
  assert.equal(await w.tick(4), 0, "the team never answered");
  await w.write("Hello?");
  await w.reply("Yes, it does.", "resolved");
  assert.equal(await w.tick(9), 1);
  await w.write("Thanks!");
  await w.resolve();
  assert.equal(await w.tick(14), 0, "a thank you is not asked about again");
  await w.write("And in blue?");
  await w.reply("In blue too.", "resolved");
  assert.equal(await w.tick(19), 1);
  assert.ok(asks(w.out[1]), "each close with an answer is its own");
});

test("a closing email counts toward the day's limit, and is tried again or not as a reply is", async () => {
  const w = await closing();
  await w.reply("Yes, it does.", "waiting");
  await w.tick(4);
  await w.resolve();
  w.refuse("E_DAILY_LIMIT_EXCEEDED");
  assert.equal(await w.tick(9), 0);
  assert.equal(w.closes()[0].mailed, "");
  w.refuse("");
  const day = new Date(Date.now() + 10 * 60_000).toISOString();
  const add = w.db.raw.prepare(
    "INSERT INTO chat_link (hash, stop, request_id, project_id, created) VALUES (?, ?, 'x', 'lamps', ?)",
  );
  for (let i = 0; i < EMAILS_A_DAY; i++) add.run(`l${i}`, `l${i}`, day);
  assert.equal(await w.tick(10), 0, "past the limit");
  w.db.raw.exec("DELETE FROM chat_link WHERE request_id = 'x'");
  w.refuse("HELD");
  assert.equal(await w.tick(11), 0);
  w.refuse("");
  assert.equal(await w.tick(12), 0, "stopped by us is final");
  assert.equal(w.closes()[0].mailed, "held");
});

test("a close from before emails asked is never asked about", () => {
  const sql = new DatabaseSync(":memory:");
  const files = readdirSync(MIGRATIONS).sort();
  const cut = files.findIndex((f) => f.startsWith("0117"));
  const run = (list) => {
    for (const f of list) sql.exec(readFileSync(new URL(f, MIGRATIONS), "utf8"));
  };
  run(files.slice(0, cut));
  sql.exec(`
    INSERT INTO account (id, token_hash, created) VALUES ('ada', 'h', '${AT}');
    INSERT INTO project (id, created_by, title, created, updated) VALUES ('p', 'ada', 'P', '${AT}', '${AT}');
    INSERT INTO topic (id, project_id, title, created) VALUES ('t', 'p', 'T', '${AT}');
    INSERT INTO request (id, project_id, sender_id, topic_id, title, text, created, changed, chat, state)
      VALUES ('r', 'p', 's', 't', 'T', 'Hi', '${AT}', '${AT}', 'k', 'resolved');
    INSERT INTO request_message (id, request_id, author, text, created) VALUES ('m', 'r', 'team', 'Yes', '${AT}');
    INSERT INTO request_close (request_id, at) VALUES ('r', '${AT}');`);
  run(files.slice(cut));
  const left = () => sql.prepare("SELECT COUNT(*) AS n FROM close_to_ask").get().n;
  assert.equal(left(), 0);
  sql.exec("INSERT INTO request_close (request_id, at) VALUES ('r', '2026-12-02T09:00:00.000Z')");
  assert.equal(left(), 1);
});

/** A project that emails from its own address, with the same conversation. */
async function own() {
  const w = await closing();
  w.db.raw.exec(`INSERT INTO customer_email (project_id, address, name, domain, dkim, replies, verified_at, created)
    VALUES ('lamps', 'help@halden.example', 'Halden Support', 'halden.example', 'verified', 1, '${AT}', '${AT}')`);
  const sent = [];
  let refuse = null;
  let n = 0;
  const rand = (len) => (++n).toString(36).padStart(len, "y");
  const deps = { rand, sha256: async (s) => sha(s), origin: "https://passalong.dev" };
  const ses = {
    async send(m) {
      if (refuse) throw refuse;
      sent.push(m);
      return { messageId: `own-${sent.length}@ses` };
    },
  };
  return {
    ...w,
    sent,
    refuse: (e) => {
      refuse = e;
    },
    run: (sec, allow) =>
      emailCustomers(
        { DB: w.db },
        rand,
        new Date(Date.now() + sec * 1000).toISOString(),
        ses,
        allow,
        (request, at) => askByEmail({ DB: w.db }, deps, request, at),
      ),
  };
}

test("a project's own address asks in the reply that closed it, once, and the link opens the chat", async () => {
  const w = await own();
  await w.reply("Let me look.", "waiting");
  await w.reply("Yes, it does.", "resolved");
  assert.equal(await w.run(31), 2);
  assert.doesNotMatch(w.sent[0].text, /How did we do/, "only in the last of them");
  assert.match(w.sent[1].text, /Yes, it does\.[^]*How did we do\?[^]*Good: https:\/\/\S+&rate=4/);
  assert.match(w.sent[1].html, /How did we do\?/);
  assert.equal(await w.run(600), 0, "no second email");
  assert.equal(await w.tick(9), 0, "nor one from our address");
  const code = /#website-chat=([a-z0-9]{40})/.exec(w.sent[1].text)[1];
  assert.equal((await w.web("POST", "/open", { code }, EVE)).body.id, w.id);
});

/** The every-minute tick `days` from now, for a chat whose customer says nothing. */
const quietTick = async (w, days) => {
  const at = Date.now() + days * DAY;
  return {
    closed: await closeQuiet(w.db, new Date(at).toISOString()),
    // Four minutes on, which is when a close is emailed.
    emails: (await w.tick(days * 24 * 60 + 4)) + (await w.remind(days)),
  };
};
const stateOf = (w) => w.db.raw.prepare("SELECT state FROM request").get().state;

test("a customer who never answers is reminded twice, then it closes and a reply opens it again", async () => {
  const w = await closing("in.passalong.dev");
  await w.reply("Yes, it does.", "waiting");
  assert.equal(await w.tick(4), 1, "the reply itself");
  assert.deepEqual(await quietTick(w, 0.9), { closed: 0, emails: 0 });
  assert.deepEqual(await quietTick(w, 1.1), { closed: 0, emails: 1 });
  assert.match(w.text(1), /You may have missed our reply, so here it is again\.\n\nYes, it does\./);
  assert.ok(!asks(w.out[1]));
  assert.equal(w.out[1].subject, w.out[0].subject, "the same thread");
  assert.deepEqual(await quietTick(w, 2.9), { closed: 0, emails: 0 }, "once");
  assert.deepEqual(await quietTick(w, 3.1), { closed: 0, emails: 1 });
  const said = w.db.raw.prepare("SELECT created FROM request_message").get().created;
  const on = new Date(Date.parse(said) + 7 * DAY).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  assert.ok(w.text(2).includes(`this conversation closes on ${on}.`), w.text(2));
  assert.deepEqual(await quietTick(w, 6.9), { closed: 0, emails: 0 });
  assert.equal(stateOf(w), "waiting");
  assert.deepEqual(await quietTick(w, 7.1), { closed: 1, emails: 1 });
  assert.equal(stateOf(w), "resolved");
  assert.equal((await w.hub("GET", `${w.at}/messages`)).body.closes[0].quiet, 1);
  assert.match(w.text(3), /We haven't heard back from you, so we've closed this conversation\./);
  assert.ok(asks(w.out[3]));
  assert.deepEqual(await quietTick(w, 20), { closed: 0, emails: 0 }, "nothing after that");
  await w.web("POST", `/conversations/${w.id}/messages`, {
    id: "back-again-1",
    text: "Sorry, yes",
  });
  assert.equal(stateOf(w), "open");
});

test("a reply the customer opened gets one reminder, and any answer stops them", async () => {
  const w = await closing();
  await w.reply("Yes, it does.", "waiting");
  await w.web("GET", `/conversations/${w.id}?reading=1`);
  assert.equal(await w.remind(1.1), 0, "they have seen it");
  assert.equal(await w.remind(3.1), 1);
  assert.equal(await w.remind(4), 0);
  await w.web("POST", `/conversations/${w.id}/messages`, { id: "an-answer-1", text: "Thank you" });
  assert.deepEqual(await quietTick(w, 8), { closed: 0, emails: 0 });
  assert.equal(stateOf(w), "open");
  // The reminder above was sent in a day that hasn't come.
  w.db.raw.prepare("UPDATE request SET reminded = ?").run(new Date().toISOString());
  await w.reply("You're welcome.", "waiting");
  assert.equal(await w.remind(1.1), 1, "a new reply starts over");
});

test("nothing is reminded or closed while it is off, kept open, or being built, nor from before it was on", async () => {
  const w = await closing();
  const path = "/v1/projects/lamps/chat";
  const { chat, look } = (await w.hub("GET", path)).body;
  assert.equal(chat.closes, true, "on for a new chat");
  await w.reply("Yes, it does.", "waiting");
  const quiet = async () => (await w.hub("GET", `${w.at}/messages`)).body.quiet;
  assert.ok((await quiet()).closes);
  const none = async (why) => {
    assert.equal(await quiet(), null, why);
    assert.equal(await w.remind(3.1), 0, why);
    assert.equal(await closeQuiet(w.db, new Date(Date.now() + 9 * DAY).toISOString()), 0, why);
  };
  w.db.raw.exec("UPDATE topic SET status = 'planned'");
  await none("being built");
  w.db.raw.exec("UPDATE topic SET status = 'received'");
  assert.ok(await quiet());
  await w.hub("PUT", path, { ...chat, look, closes: false });
  await none("off");
  // Later than the reply, so the old conversation is left alone.
  await new Promise((r) => setTimeout(r, 5));
  const again = await w.hub("PUT", path, { ...chat, look, closes: true });
  assert.equal(again.body.chat.closes, true);
  await none("from before it was turned on");
  await w.reply("Anything else?", "waiting");
  assert.ok(await quiet());
  const { closes, ...without } = chat;
  await w.hub("PUT", path, { ...without, look });
  assert.ok(await quiet(), "left out, it stays as it is");
  await new Promise((r) => setTimeout(r, 5));
  assert.equal((await w.hub("POST", `${w.at}/keep`, {})).body.quiet, null);
  await none("kept open");
});

test("a reminder that could not go is tried again, and one Passalong stopped is not", async () => {
  const w = await closing();
  await w.reply("Yes, it does.", "waiting");
  w.refuse("E_RATE_LIMIT");
  assert.equal(await w.remind(1.1), 0);
  w.refuse("");
  assert.equal(await w.remind(1.1), 1);
  w.refuse("HELD");
  assert.equal(await w.remind(3.1), 0);
  w.refuse("");
  assert.equal(await w.remind(3.2), 0);
});

test("a project's own address reminds and says it closed by itself, and ours stays quiet", async () => {
  const w = await own();
  await w.reply("Yes, it does.", "waiting");
  assert.equal(await w.run(31), 1);
  const day = 24 * 3600;
  assert.equal(await w.run(1.1 * day), 1);
  assert.match(
    w.sent[1].text,
    /^You may have missed our reply[^]*Yes, it does\.[^]*Halden Support/,
  );
  assert.equal(await w.run(3.1 * day), 1);
  assert.match(
    w.sent[2].text,
    /^We haven't heard back from you\.[^]*this conversation closes on \d/,
  );
  assert.equal(await w.run(4 * day), 0);
  await closeQuiet(w.db, new Date(Date.now() + 7.1 * DAY).toISOString());
  assert.equal(await w.run(7.2 * day), 1);
  assert.match(
    w.sent[3].text,
    /so we've closed this conversation\.[^]*open it again[^]*How did we/,
  );
  assert.equal((await w.remind(3.1)) + (await w.tick(5)), 0, "not from our address too");
});

test("a project's own address says it closed when nothing else was said, unless they saw it", async () => {
  const w = await own();
  await w.reply("Yes, it does.", "waiting");
  assert.equal(await w.run(31), 1);
  await w.resolve();
  assert.equal(await w.run(60), 0, "it may be opened again");
  assert.equal(await w.run(200), 1);
  assert.match(w.sent[1].text, /^We've closed this conversation\.[^]*Halden Support[^]*How did we/);
  assert.equal(w.sent[1].subject, w.sent[0].subject);
  assert.equal(w.sent[1].headers["In-Reply-To"], "<own-1@ses>");
  assert.equal(await w.run(900), 0, "once");

  const saw = await own();
  await saw.reply("Yes, it does.", "waiting");
  await saw.run(31);
  await saw.resolve();
  await saw.web("GET", `/conversations/${saw.id}?reading=1`);
  assert.equal(await saw.run(200), 0);
});

test("a project's own address asks again after a passing failure, and not once it is stopped", async () => {
  const w = await own();
  await w.reply("Yes, it does.", "resolved");
  w.refuse(new AwsError("slow down", "TooManyRequestsException"));
  assert.equal(await w.run(31), 0);
  assert.equal(await w.run(300), 0, "the reply goes first, not a closing email");
  assert.equal(w.db.raw.prepare("SELECT COUNT(*) AS n FROM chat_link").get().n, 0);
  w.refuse(null);
  assert.equal(await w.run(301), 1);
  assert.match(w.sent[0].text, /Yes, it does[^]*How did we do/);

  const held = await own();
  await held.reply("Yes, it does.", "resolved");
  assert.equal(await held.run(31, async () => false), 0);
  assert.equal(await held.run(300), 0);
  assert.equal(held.closes()[0].mailed, "held");
});

test("nobody is emailed for a team that has not confirmed its address, or past the day's limit", async () => {
  const w = await mailed();
  await w.start();
  const { topic_id, id } = w.db.raw.prepare("SELECT * FROM request").get();
  await w.hub("POST", `/v1/topics/${topic_id}/requests/${id}/messages`, { text: "Yes." });
  w.db.raw.exec("UPDATE account SET email_verified = ''");
  assert.equal(await w.tick(4), 0);
  assert.equal((await w.web("GET", "")).body.emails, false, "and the chat does not promise it");
  w.db.raw.exec("UPDATE account SET email_verified = 'x'");
  w.db.raw.exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${EMAILS_A_DAY})
    INSERT INTO chat_link SELECT 'h' || i, 's' || i, 'gone', 'lamps', '${new Date(Date.now() + 4 * 60_000).toISOString()}' FROM n`);
  assert.equal(await w.tick(4), 0);
  w.db.raw.exec("DELETE FROM chat_link");
  assert.equal(await w.tick(4), 1);
});

test("the link in an email opens that conversation elsewhere, and nothing else", async () => {
  const w = await mailed();
  const { id } = (await w.start()).body;
  const { topic_id, id: request } = w.db.raw.prepare("SELECT * FROM request").get();
  const other = (await w.start({ id: "second", text: "Something private" })).body.id;
  await w.hub("POST", `/v1/topics/${topic_id}/requests/${request}/messages`, { text: "Yes." });
  await w.tick(4);
  const code = codeIn(w.out[0]);
  assert.equal((await w.web("GET", `/conversations/${id}`, undefined, EVE)).status, 404);
  assert.equal((await w.web("POST", "/open", { code: "z".repeat(40) }, EVE)).status, 404);
  assert.equal((await w.web("POST", "/open", { code }, EVE)).body.id, id);
  assert.equal((await w.web("POST", "/open", { code }, EVE)).status, 200, "and again");
  assert.equal((await w.web("GET", `/conversations/${id}?reading=1`, undefined, EVE)).status, 200);
  assert.equal((await w.web("GET", `/conversations/${other}`, undefined, EVE)).status, 404);
  assert.deepEqual(
    (await w.web("GET", "", undefined, EVE)).body.conversations.map((x) => x.id),
    [id],
  );
  assert.equal((await w.web("GET", "")).body.conversations.length, 2, "still theirs");
  assert.ok(!JSON.stringify(w.db.raw.prepare("SELECT * FROM chat_link").all()).includes(code));

  w.db.raw.exec("UPDATE chat_link SET created = '2026-01-01T00:00:00.000Z'");
  assert.equal((await w.web("POST", "/open", { code }, token("n"))).status, 404, "expired");
  await sweepLinks({ DB: w.db });
  assert.equal(w.db.raw.prepare("SELECT COUNT(*) AS n FROM chat_link").get().n, 0);
  w.db.raw.exec("DELETE FROM request");
  assert.equal(w.db.raw.prepare("SELECT COUNT(*) AS n FROM chat_access").get().n, 0);
});

test("opening the stop link asks, and pressing it stops the emails", async () => {
  const w = await mailed();
  await w.start();
  const { topic_id, id } = w.db.raw.prepare("SELECT * FROM request").get();
  const thread = `/v1/topics/${topic_id}/requests/${id}/messages`;
  await w.hub("POST", thread, { text: "Yes." });
  await w.tick(4);
  const stopped = () => w.db.raw.prepare("SELECT mail_stopped AS s FROM request").get().s;
  assert.equal((await w.call("GET", stopIn(w.out[0]))).status, 200);
  assert.equal(stopped(), "", "a mail scanner opens links");
  assert.equal((await w.call("POST", stopIn(w.out[0]))).status, 200);
  assert.ok(stopped());
  await w.hub("POST", thread, { text: "Still there?" });
  assert.equal(await w.tick(30), 0);
  assert.match((await w.hub("GET", thread)).body.email.stopped, /stopped/);
});

test("an email refused for now is tried again, and an address refused for good is not", async () => {
  const w = await mailed();
  await w.start();
  const { topic_id, id } = w.db.raw.prepare("SELECT * FROM request").get();
  await w.hub("POST", `/v1/topics/${topic_id}/requests/${id}/messages`, { text: "Yes." });
  w.refuse("E_DAILY_LIMIT_EXCEEDED");
  assert.equal(await w.tick(4), 0);
  w.refuse("");
  assert.equal(await w.tick(5), 1);
  await w.hub("POST", `/v1/topics/${topic_id}/requests/${id}/messages`, { text: "More." });
  w.refuse("E_RECIPIENT_SUPPRESSED");
  assert.equal(await w.tick(9), 0);
  w.refuse("");
  assert.equal(await w.tick(10), 0);
});

test("the link opens the chat on a page of its own, and nothing once it is off", async () => {
  const w = await world();
  const LINK = "/v1/projects/lamps/chat/link";
  const { chat } = (await w.hub("GET", "/v1/projects/lamps/chat")).body;
  assert.equal(chat.link, "https://passalong.dev/chat/halden-lamps", "made from its name");
  const page = await w.call("GET", "/chat/halden-lamps");
  assert.equal(page.status, 200);
  assert.ok(page.text.includes(`data-id="${chat.id}" data-page`));
  assert.match(page.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  // The page is on our own host, so its browser sends no Origin to read and its own to write.
  assert.equal((await w.web("GET", "", undefined, "", { origin: "" })).status, 200);
  const url = "https://passalong.dev/chat/halden-lamps";
  const sent = await w.web(
    "POST",
    "/conversations",
    { id: "1", text: "Hello", name: "Maya", email: "maya@example.com", type: "bug", page: url },
    MAYA,
    { origin: "https://passalong.dev" },
  );
  assert.equal(sent.status, 201);
  assert.equal(w.db.raw.prepare("SELECT url FROM request").get().url, url);
  assert.equal(
    w.db.raw.prepare("SELECT visited FROM website_chat").get().visited,
    "",
    "opening the link does not say the code is on the website",
  );
  const [own] = (await w.hub("GET", "/v1/chats")).body.chats;
  assert.deepEqual([own.name, own.url, own.project.title], ["Halden Lamps", url, "Lamps"]);

  for (const slug of ["ab", "a b c", "-lamps", "passalong-help", "support", "../hub"])
    assert.equal((await w.hub("PUT", LINK, { slug })).status, 400, slug);
  assert.equal((await w.hub("PUT", LINK, { slug: "Halden" })).body.chat.slug, "halden");
  assert.equal((await w.call("GET", "/chat/halden-lamps")).status, 404, "the old one");

  w.as("ben", "hub");
  assert.deepEqual((await w.hub("GET", "/v1/chats")).body.chats, [], "only their own");
  const mine = { name: "Halden", greeting: "Hi", hours: "", site: "", color: "#111111" };
  const other = await w.hub("PUT", "/v1/projects/other/chat", mine);
  assert.equal(other.status, 200, "a business with no website");
  assert.match(other.body.chat.slug, /^halden-\w{6}$/, "somebody has that one");
  const taken = await w.hub("PUT", "/v1/projects/other/chat/link", { slug: "halden" });
  assert.equal(taken.status, 409);
  const last = await w.hub("PUT", "/v1/projects/other/chat/link", { slug: null });
  assert.equal(last.status, 400, "it would leave no way in");

  w.as("ada", "hub");
  assert.equal((await w.hub("PUT", LINK, { slug: null })).body.chat.link, "");
  assert.equal((await w.hub("GET", "/v1/chats")).body.chats[0].url, "", "listed without one");
  assert.match((await w.call("GET", "/chat/halden")).text, /isn't available/);
  assert.equal(
    (await w.web("GET", "", undefined, "", { origin: "https://passalong.dev" })).status,
    403,
  );
  w.as("ada", "token");
  assert.equal((await w.hub("PUT", LINK, { slug: "x-y-z" })).status, 403, "only from the hub");
});

test("a business's own domain is a subdomain, and never one of ours", () => {
  assert.equal(chatDomain(" https://Chat.Halden.com/ "), "chat.halden.com");
  for (const bad of ["", "halden.com", "a.passalong.dev", "x.workers.dev", "10.0.0.1", "a b.c.d"])
    assert.equal(chatDomain(bad), "", bad);
});

test("a domain works once its DNS names this chat, and moves only when the DNS does", async (t) => {
  const w = await world();
  const env = {
    CHAT_DOMAIN_TARGET: "chats.passalong.dev",
    CLOUDFLARE_ZONE_ID: "zone",
    CLOUDFLARE_HOSTNAMES_TOKEN: "secret",
  };
  const dns = new Map();
  const hosts = new Map();
  let status = "pending";
  t.mock.method(globalThis, "fetch", async (input, init = {}) => {
    const url = new URL(input);
    if (url.host === "cloudflare-dns.com") {
      const to = dns.get(url.searchParams.get("name"));
      return Response.json({ Answer: to ? [{ data: `${to}.` }] : undefined });
    }
    assert.ok(url.pathname.startsWith("/client/v4/zones/zone/custom_hostnames"), url.href);
    const shape = (name) => ({ id: `id-${name}`, status, ssl: { status } });
    if (init.method === "POST") {
      const { hostname } = JSON.parse(init.body);
      hosts.set(`id-${hostname}`, hostname);
      return Response.json({ result: shape(hostname) });
    }
    const id = url.pathname.split("/")[6];
    if (init.method === "DELETE") {
      hosts.delete(id);
      return Response.json({ result: { id } });
    }
    const name = url.searchParams.get("hostname");
    return Response.json({ result: [...hosts.values()].includes(name) ? [shape(name)] : [] });
  });
  const put = (project, domain) =>
    w.hub("PUT", `/v1/projects/${project}/chat/domain`, { domain }, env);
  const HOST = "chat.lamps.example";
  const shows = async () => (await w.call("GET", `/chat-domain/${HOST}`)).text;
  const tick = () => connectDomains({ DB: w.db, ...env });

  assert.equal((await w.hub("GET", "/v1/projects/lamps/chat")).body.domain, null, "not set up");
  assert.equal((await put("lamps", "halden.example")).status, 400);
  const asked = (await put("lamps", HOST)).body;
  const target = `${asked.chat.id}.chats.passalong.dev`;
  assert.deepEqual(asked.domain, { name: HOST, step: "dns", target });
  assert.equal(await tick(), 0);
  assert.equal(hosts.size, 0, "nothing is asked of Cloudflare before the DNS is right");

  w.db.raw.exec("UPDATE website_chat SET domain_asked = '2026-01-01T00:00:00.000Z'");
  dns.set(HOST, target);
  assert.equal(await tick(), 0, "not looked for any more");
  assert.equal(
    (await w.hub("GET", "/v1/projects/lamps/chat", undefined, env)).body.domain.step,
    "stopped",
  );
  await put("lamps", HOST);
  assert.equal(await tick(), 0);
  const waiting = await w.hub("GET", "/v1/projects/lamps/chat", undefined, env);
  assert.equal(waiting.body.domain.step, "certificate");
  assert.match(await shows(), /isn't available/, "not before it is live");
  status = "active";
  assert.equal(await tick(), 1);
  assert.match(await shows(), /Chat with Halden Lamps/);
  const there = { origin: `https://${HOST}` };
  assert.equal((await w.web("GET", "", undefined, "", there)).status, 200);

  // Somebody else asks for the same domain: nothing changes until its DNS names their chat.
  w.as("ben", "hub");
  const mine = { name: "Other", greeting: "Hi", hours: "", site: "", color: "#111111" };
  await w.hub("PUT", "/v1/projects/other/chat", mine);
  const theirs = (await put("other", HOST)).body.domain;
  assert.equal(await tick(), 0);
  assert.match(await shows(), /Halden Lamps/);
  dns.set(HOST, theirs.target);
  assert.equal(await tick(), 1);
  assert.match(await shows(), /Chat with Other/);
  assert.equal((await w.web("GET", "", undefined, "", there)).status, 403);

  assert.equal((await put("other", "")).body.domain.name, "");
  assert.equal(hosts.size, 0, "taken off our zone");
  assert.match(await shows(), /isn't available/);
});

test("the email to somebody who wrote from the link brings them back to it", async () => {
  const w = await mailed();
  const page = "https://passalong.dev/chat/halden-lamps";
  await w.start({ page });
  const { topic_id, id } = w.db.raw.prepare("SELECT * FROM request").get();
  await w.hub("PUT", "/v1/projects/lamps/chat/link", { slug: "halden" });
  await w.hub("POST", `/v1/topics/${topic_id}/requests/${id}/messages`, { text: "Yes." });
  assert.equal(await w.tick(4), 1);
  const text = w.out[0].lines.join("\n");
  assert.match(text, /https:\/\/passalong\.dev\/chat\/halden#website-chat=/, "as it is now");
  assert.match(text, /you wrote to Halden Lamps\./);
});

test("the team is emailed once when a customer has waited and nobody has read it", async () => {
  const w = await world();
  w.db.raw.exec(`UPDATE account SET email = id || '@halden.example', email_verified = 'x';
    INSERT INTO team (id, slug, name, created_by, created) VALUES ('t', 'halden', 'Halden', 'ada', '${AT}');
    INSERT INTO membership (team_id, account_id, role, joined) VALUES ('t', 'ada', 'owner', '${AT}'), ('t', 'ben', 'member', '${AT}');
    UPDATE project SET team_id = 't' WHERE id = 'lamps'`);
  const out = [];
  let failed = "";
  const tick = (min) =>
    emailTeams(
      { DB: w.db },
      {
        origin: "https://passalong.dev",
        kit,
        send: async (m) => {
          if (!failed) out.push(m);
          return { failed };
        },
      },
      Date.now() + min * 60_000,
    );
  const later = () => new Promise((done) => setTimeout(done, 3));
  const { id } = (await w.start()).body;
  const { topic_id, id: request } = w.db.raw.prepare("SELECT * FROM request").get();
  const thread = `/v1/topics/${topic_id}/requests/${request}/messages`;
  const says = (text) => w.web("POST", `/conversations/${id}/messages`, { id: text, text });

  await later();
  await says("Hello?");
  assert.equal(await tick(4), 0, "not yet");
  await w.hub("GET", `${thread}?reading=0`);
  failed = "E_INTERNAL";
  assert.equal(await tick(6), 0);
  failed = "";
  assert.equal(await tick(6), 1, "tried again after a passing failure");
  assert.deepEqual(out.map((m) => m.to).sort(), ["ada@halden.example", "ben@halden.example"]);
  assert.equal(out[0].subject, "Maya: Could the globe lamp have a dimmer?");
  const words = out[0].lines.join("\n");
  assert.match(
    words,
    /^Maya has waited \d minutes for an answer in the Halden Lamps chat\.\n\nCould [^]*\d\d:\d\d UTC\n\nHello\?\n/,
  );
  assert.ok(
    words.includes(`Answer Maya: https://passalong.dev/hub/inbox?id=${topic_id}&who=${request}\n`),
  );
  assert.ok(words.includes("maya@example.com"));
  assert.equal(await tick(9), 0, "once a wait");

  w.db.raw.exec(`UPDATE request SET team_mailed = '${AT}'`);
  await later();
  await w.hub("GET", thread);
  assert.equal(await tick(9), 0, "somebody read it");
  await later();
  await says("Still there?");
  w.db.raw.exec("UPDATE account SET notify_off = 'requests:email' WHERE id = 'ben'");
  out.length = 0;
  assert.equal(await tick(9), 1, "a new wait");
  assert.deepEqual(
    out.map((m) => [m.to, m.subject]),
    [["ada@halden.example", "Maya: Still there?"]],
  );

  w.db.raw.exec(`UPDATE request SET team_mailed = '${AT}'`);
  await later();
  await w.hub("POST", thread, { text: "Yes." });
  assert.equal(await tick(9), 0, "answered");
  await later();
  await says("Thanks");
  w.db.raw.exec("UPDATE topic SET kind = 'junk'");
  assert.equal(await tick(9), 0, "junk is told to nobody");
  w.db.raw.exec("UPDATE topic SET kind = ''; UPDATE account SET email_verified = ''");
  assert.equal(await tick(9), 0, "nor to an address nobody confirmed");
});

/** Two people on a team, one customer who wrote in the chat unless `chat` is false, and the emails about it. */
async function waiting(chat = true) {
  const w = await world();
  w.db.raw.exec(`UPDATE account SET email = id || '@halden.example', email_verified = 'x';
    INSERT INTO team (id, slug, name, created_by, created) VALUES ('t', 'halden', 'Halden', 'ada', '${AT}');
    INSERT INTO membership (team_id, account_id, role, joined) VALUES ('t', 'ada', 'owner', '${AT}'), ('t', 'ben', 'member', '${AT}');
    UPDATE project SET team_id = 't' WHERE id = 'lamps'`);
  if (chat) await w.start();
  const refuse = {};
  /** Who the next email about this wait goes to, as if it had not gone yet. */
  const goes = async () => {
    w.db.raw.exec("UPDATE request SET team_mailed = ''");
    const out = [];
    await emailTeams(
      { DB: w.db },
      {
        origin: "https://passalong.dev",
        kit,
        send: async (m) => {
          if (!refuse[m.to]) out.push(m);
          return { failed: refuse[m.to] ?? "" };
        },
      },
      Date.now() + 6 * 60_000,
    );
    return out.sort((a, b) => (a.to < b.to ? -1 : 1));
  };
  const path = "/v1/projects/lamps/alerts";
  const env = { EMAIL: {} };
  const add = (email) => w.hub("POST", path, { email }, env);
  const drop = (email) => w.hub("DELETE", path, { email }, env);
  const press = (link, does) =>
    w.call("POST", link, new TextEncoder().encode(`does=${does}`), {
      "content-type": "application/x-www-form-urlencoded",
    });
  return { ...w, goes, refuse, add, drop, press };
}
const alertIn = (m) =>
  m.lines.join("\n").match(/https:\/\/passalong\.dev(\/v1\/chat\/alerts\/\w+)/)[1];
const TEAM = ["ada@halden.example", "ben@halden.example"];

test("an address gets the alerts instead of the team only once somebody there confirms it", async () => {
  const w = await waiting();
  const to = async () => (await w.goes()).map((m) => m.to);
  assert.deepEqual(await to(), TEAM);

  const added = await w.add(" Support@Halden.example ");
  assert.deepEqual(added.body.alerts, [{ email: "support@halden.example", state: "waiting" }]);
  assert.equal(added.text.includes("alerts/"), false, "the hub never sees the link");
  assert.equal(w.asked.length, 1);
  assert.equal(w.asked[0].to, "support@halden.example");
  assert.equal(
    w.asked[0].lines.join().includes("dimmer"),
    false,
    "nothing a customer wrote before they confirm",
  );
  assert.deepEqual(await to(), TEAM, "the team still hears while it waits");

  const link = alertIn(w.asked[0]);
  const page = await w.call("GET", link);
  assert.match(page.text, /Get customer alerts for Lamps\?/);
  assert.deepEqual(await to(), TEAM, "a mail scanner opens links");
  assert.match((await w.press(link, "start")).text, /Address confirmed/);
  const [mail, ...rest] = await w.goes();
  assert.equal(rest.length, 0);
  assert.equal(mail.to, "support@halden.example");
  assert.match(mail.lines.join("\n"), /chose this address for its customer alerts/);

  assert.equal(alertIn(mail), link);
  assert.match((await w.call("GET", link)).text, /Stop customer alerts for Lamps\?/);
  await w.press(link, "stop");
  assert.deepEqual(await to(), TEAM, "stopped, so the team is told again");
  assert.equal((await w.add("support@halden.example")).status, 409, "only they turn it back on");
  await w.press(link, "start");
  assert.deepEqual(await to(), ["support@halden.example"]);

  assert.deepEqual((await w.drop("support@halden.example")).body.alerts, []);
  assert.deepEqual(await to(), TEAM);
  assert.match((await w.call("GET", link)).text, /This link has expired/);
});

test("a request from the business's own app is emailed about as a chat is", async () => {
  const w = await waiting(false);
  const key = { authorization: "Bearer pr_lamps" };
  const later = () => new Promise((done) => setTimeout(done, 3));
  w.db.raw.exec("DELETE FROM website_chat");
  const sent = await w.call(
    "POST",
    "/v1/requests",
    {
      id: "81",
      text: "The invoice page is blank.",
      from: { id: "cus_42", name: "Maya Lindqvist", email: "maya@example.com" },
      url: "https://app.halden.example/invoices",
    },
    key,
  );
  assert.equal(sent.status, 201);
  const mails = await w.goes();
  assert.deepEqual(
    mails.map((m) => m.to),
    TEAM,
    "with no address chosen, the team is told",
  );
  assert.equal(mails[0].subject, "Maya Lindqvist: The invoice page is blank.");
  assert.match(
    mails[0].lines.join("\n"),
    /^Maya Lindqvist has waited 6 minutes .* in the Lamps app\./,
  );
  assert.match(mails[0].lines.join("\n"), /nobody on your team has read this request/);

  assert.equal((await w.add("support@halden.example")).status, 200, "it needs no website chat");
  await w.press(alertIn(w.asked[0]), "start");
  const to = async () => (await w.goes()).map((m) => m.to);
  assert.deepEqual(await to(), ["support@halden.example"]);

  const r = w.db.raw.prepare("SELECT id, topic_id FROM request").get();
  const thread = `/v1/topics/${r.topic_id}/requests/${r.id}/messages`;
  await w.hub("GET", `${thread}?reading=0`);
  assert.equal((await to()).length, 1, "a tab in the background is not reading");
  await later();
  await w.hub("GET", thread);
  assert.deepEqual(await to(), [], "somebody read it");
  await later();
  await w.call("POST", "/v1/requests/81/messages", { text: "Any news?" }, key);
  const [again] = await w.goes();
  assert.equal(again.subject, "Maya Lindqvist: Any news?", "what they wrote since");
  await later();
  await w.hub("POST", thread, { text: "Fixed." });
  assert.deepEqual(await to(), [], "answered");
});

test("requests already here when app alerts arrived are not emailed about", () => {
  const sql = new DatabaseSync(":memory:");
  const all = readdirSync(MIGRATIONS).sort();
  const at = all.findIndex((f) => f.startsWith("0120"));
  const run = (f) => sql.exec(readFileSync(new URL(f, MIGRATIONS), "utf8"));
  all.slice(0, at).forEach(run);
  sql.exec(`INSERT INTO account (id, token_hash, created) VALUES ('ada', 'h', '${AT}');
    INSERT INTO project (id, created_by, team_id, title, created, updated) VALUES ('p', 'ada', '', 'P', '${AT}', '${AT}');
    INSERT INTO topic (id, project_id, title, created) VALUES ('t', 'p', 'T', '${AT}');
    INSERT INTO request (id, project_id, sender_id, topic_id, title, text, created, changed, chat) VALUES
      ('app', 'p', '1', 't', 'T', 'x', '${AT}', '${AT}', ''), ('web', 'p', '2', 't', 'T', 'x', '${AT}', '${AT}', 'v:1')`);
  run(all[at]);
  const read = (id) => sql.prepare("SELECT team_read AS r FROM request WHERE id = ?").get(id).r;
  assert.match(read("app"), /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  assert.equal(read("web"), "", "a chat keeps its own");
});

test("the team is told when none of the chosen addresses can be reached", async () => {
  const w = await waiting();
  for (const x of ["one", "two"]) {
    await w.add(`${x}@halden.example`);
    await w.press(alertIn(w.asked.at(-1)), "start");
  }
  const to = async () => (await w.goes()).map((m) => m.to);
  w.refuse["one@halden.example"] = "E_RECIPIENT_SUPPRESSED";
  assert.deepEqual(await to(), ["two@halden.example"], "one is enough");
  w.refuse["two@halden.example"] = "HELD";
  assert.deepEqual(await to(), TEAM);
  w.refuse["two@halden.example"] = "E_INTERNAL";
  assert.deepEqual(await to(), [], "a passing failure is tried again first");
  assert.equal(w.db.raw.prepare("SELECT team_mailed AS m FROM request").get().m, "");
});

test("adding an address can't be used to email somebody over and over", async () => {
  const w = await waiting();
  assert.equal((await w.add("nonsense")).status, 400);
  assert.equal((await w.add("a@halden.example")).status, 200);
  assert.equal((await w.add("a@halden.example")).status, 429, "one just went");
  await w.drop("a@halden.example");
  assert.equal((await w.add("a@halden.example")).body.alerts.length, 1);
  assert.equal(w.asked.length, 1, "taking it off and adding it again sends nothing more");
  const link = alertIn(w.asked[0]);
  const old = () => w.db.raw.exec(`UPDATE chat_alert SET asked = '${AT}'`);
  for (let i = 0; i < 4; i++) {
    old();
    assert.equal((await w.add("a@halden.example")).status, 200);
  }
  old();
  assert.equal((await w.add("a@halden.example")).status, 409);
  assert.equal(w.asked.length, 5);
  await w.press(link, "start");
  assert.equal(
    (await w.hub("GET", "/v1/projects/lamps/alerts")).body.alerts[0].state,
    "waiting",
    "a link this old confirms nothing",
  );

  w.deps.unsent = true;
  const failed = await w.add("b@halden.example");
  assert.equal(failed.status, 502);
  w.deps.unsent = false;
  assert.equal((await w.add("b@halden.example")).status, 200, "one that never went is not counted");
  for (let i = 2; i < ALERTS_MAX; i++) await w.add(`c${i}@halden.example`);
  assert.equal((await w.add("more@halden.example")).status, 409);
  for (let i = 0; i < 6; i++) {
    await w.drop(`c${i}@halden.example`);
    await w.drop("b@halden.example");
    const { status } = await w.add(`d${i}@halden.example`);
    await w.drop(`d${i}@halden.example`);
    assert.equal(status, i < 5 ? 200 : 429, `new address ${i}`);
  }
});

test("your own confirmed address needs no link, and only a manager in the hub changes the list", async () => {
  const w = await waiting();
  assert.deepEqual((await w.add("ada@halden.example")).body.alerts, [
    { email: "ada@halden.example", state: "on" },
  ]);
  assert.equal(w.asked.length, 0);
  assert.deepEqual(
    (await w.goes()).map((m) => m.to),
    ["ada@halden.example"],
  );
  assert.equal(
    (await w.add("ben@halden.example")).body.alerts[1].state,
    "waiting",
    "theirs to say",
  );
  w.deps.outsider = true;
  assert.equal((await w.add("x@halden.example")).status, 403);
  assert.equal((await w.drop("ada@halden.example")).status, 403);
  w.deps.outsider = false;
  w.as("ada", "token");
  assert.equal((await w.add("x@halden.example")).status, 403);
});

test("the team's email carries a customer's words as words, and not all of a long wait", () => {
  const mail = waitingMail({
    to: "ada@halden.example",
    business: "Halden",
    app: false,
    customer: "",
    email: "",
    page: "",
    minutes: 130,
    said: ["<b>Friday</b> & more", "", "3", "4", "5", "6", "7"].map((text) => ({ at: AT, text })),
    open: "https://passalong.dev/hub/requests?id=x",
    origin: "https://passalong.dev",
    stop: "",
    kit,
  });
  assert.match(mail.html, /&lt;b&gt;Friday&lt;\/b&gt; &amp; more/);
  assert.match(
    mail.lines.join("\n"),
    /^A customer has waited 2 hours[^]*Sent a photo[^]*And 2 more/,
  );
  assert.match(mail.lines.join("\n"), /\nAnswer them: /);
});

const FROM = "chat@mail.passalong.dev";
const INBOX = "in.passalong.dev";
/** A conversation the team answered by email, and what an answer sent to that email does. */
async function answered() {
  const w = await mailed(INBOX);
  await w.start();
  const { topic_id, id } = w.db.raw.prepare("SELECT * FROM request").get();
  await w.hub("POST", `/v1/topics/${topic_id}/requests/${id}/messages`, { text: "Yes, it does." });
  assert.equal(await w.tick(4), 1);
  const to = w.out[0].replyTo;
  const env = { DB: w.db, SHOTS: w.bucket };
  return {
    ...w,
    to,
    said: () =>
      w.db.raw
        .prepare(
          "SELECT text, files FROM request_message WHERE author = 'requester' ORDER BY rowid",
        )
        .all(),
    receive: async (raw, at = to) => {
      const mail = raw && (await parseEmail(new TextEncoder().encode(raw).buffer, "x@y.z"));
      return takeEmail(
        env,
        {
          rand: w.deps.rand,
          origin: "https://passalong.dev",
          send: async (m) => {
            w.out.push(m);
            return { failed: "", id: "" };
          },
          write: (request, m) => customerWrites(w.deps, { env }, request, m),
        },
        conversationAt(at, INBOX),
        "maya@example.com",
        mail && { ...mail, text: freshText(mail.text, [FROM, at]) },
      );
    },
  };
}
const email = (body, more = {}) => {
  const headers = {
    From: "Maya <maya@example.com>",
    Subject: "Re: Ada replied",
    "Message-ID": "<1@mail.example>",
    "Content-Type": "text/plain; charset=utf-8",
    ...more,
  };
  const head = Object.entries(headers).map(([k, v]) => `${k}: ${v}`);
  return [...head, "", ...body.split("\n")].join("\r\n");
};

test("only what was written above the quote is kept, whichever app sent it", () => {
  const cut = (s) => freshText(s, [FROM]);
  for (const quote of [
    // Gmail in English over two lines, in French, and in German over two lines.
    `On Wed, 23 Dec 2026 at 10:11, Halden Lamps <\n${FROM}> wrote:\n\n> Hello Maya,\n>\n> Yes.`,
    `Le mer. 23 déc. 2026 à 10:11, Halden Lamps <${FROM}> a écrit :\n\n> Hello Maya,`,
    `Am Mi., 23. Dez. 2026 um 10:11 Uhr schrieb Halden Lamps <\n${FROM}>:\n\n> Hello Maya,`,
    // Apple Mail on an iPhone.
    `Sent from my iPhone\n\n> On 23 Dec 2026, at 10:11, Halden Lamps <${FROM}> wrote:\n> \n> Hello Maya,`,
    // Outlook on the web, on a phone, and on a German desktop, none of which mark the quote.
    `________________________________\nFrom: Halden Lamps <${FROM}>\nSent: Wednesday, December 23, 2026 10:11 AM\nTo: Maya\n\nHello Maya,`,
    `Get Outlook for iOS<https://aka.ms/o0ukef>\n________________________________\nFrom: Halden Lamps <${FROM}>\nSent: Wednesday\n\nHello Maya,`,
    `Von: Halden Lamps <${FROM}>\nGesendet: Mittwoch, 23. Dezember 2026 10:11\nAn: Maya\n\nHello Maya,`,
  ])
    assert.equal(
      cut(`Thank you.\n\nIs it 20 cm wide?\n\n${quote}`),
      "Thank you.\n\nIs it 20 cm wide?",
      quote,
    );
  const beneath = `On 23 Dec 2026, Halden <${FROM}> wrote:\n> Hello\n> Yes.\n\nBeneath it.`;
  assert.equal(cut(beneath), "Beneath it.");
  const named = `I wrote to ${FROM} yesterday.\nAnything?`;
  assert.equal(cut(named), named);
  assert.equal(cut("Fine.\n-- \nMaya Lindqvist\nDirector"), "Fine.");
});

test("the next email joins the thread the customer's reply is in", async () => {
  const w = await answered();
  await w.receive(email("Lovely, thanks.", { "Message-ID": "<maya-1@mail.example>" }));
  await w.receive(email("One more.", { "Message-ID": `<${"x".repeat(900)}@mail.example>` }));
  const { topic_id, id } = w.db.raw.prepare("SELECT * FROM request").get();
  await w.hub("POST", `/v1/topics/${topic_id}/requests/${id}/messages`, { text: "Welcome." });
  assert.equal(await w.tick(9), 1);
  assert.equal(
    w.out.at(-1).headers.References,
    "<sent-1@mail.passalong.dev> <maya-1@mail.example>",
    "ours, then theirs, and never one too long to send",
  );
});

test("a reply to the email joins the conversation once, and opens it again", async () => {
  const w = await answered();
  assert.match(w.to, /^chat\+[a-z0-9]{24}@in\.passalong\.dev$/);
  assert.match(w.out[0].lines.join("\n"), /Reply to this email, or continue in the chat: /);
  w.db.raw.exec("UPDATE request SET state = 'resolved'");
  const raw = email(`Lovely, thanks.\n\nOn 23 Dec 2026, Halden <${FROM}> wrote:\n> Yes, it does.`);
  assert.equal(await w.receive(raw), "a customer's reply");
  assert.equal(await w.receive(raw), "already here");
  assert.deepEqual(
    w.said().map((m) => m.text),
    ["Lovely, thanks."],
  );
  assert.equal(w.db.raw.prepare("SELECT state FROM request").get().state, "open");
  assert.equal(w.told.filter(([k]) => k === "replied").length, 1, "the team is told once");

  const { topic_id, id } = w.db.raw.prepare("SELECT * FROM request").get();
  await new Promise((done) => setTimeout(done, 2));
  await w.hub("POST", `/v1/topics/${topic_id}/requests/${id}/messages`, { text: "Good." });
  assert.equal(await w.tick(9), 1);
  assert.equal(w.out[1].replyTo, w.to, "one address for the conversation");
});

test("somebody else, a machine or a wrong address writes nothing", async () => {
  const w = await answered();
  const eve = email("I am Maya", { From: "Eve <eve@example.com>" });
  assert.equal(await w.receive(eve), "not the customer's address");
  assert.equal(await w.receive(eve), "not the customer's address");
  assert.equal(await w.receive(null), "too big");
  assert.equal(w.out.length, 2, "told once a day");
  assert.equal(w.out[1].to, "eve@example.com");
  const told = w.out[1].lines.join("\n") + w.out[1].html;
  assert.match(told, /different email address/);
  assert.doesNotMatch(told, /website-chat=|maya@/, "and shown nothing of it");
  const { hash } = w.db.raw.prepare("SELECT hash FROM chat_link WHERE hash LIKE 'refused%'").get();
  assert.notEqual((await w.web("POST", "/open", { code: hash }, EVE)).status, 200);
  const away = email("I am away.", { "Auto-Submitted": "auto-replied" });
  assert.equal(await w.receive(away), "written by a machine");
  const gone = `chat+${"q".repeat(24)}@${INBOX}`;
  assert.equal(await w.receive(email("Hi"), gone), "no such conversation");
  assert.equal(await w.receive(email("> only the quote")), "nothing written");
  assert.deepEqual(w.said(), []);
  assert.equal(conversationAt(`key+new@${INBOX}`, INBOX), "");
  assert.equal(conversationAt(w.to, ""), "");
  assert.equal(conversationAt(w.to.replace(INBOX, "evil.example"), INBOX), "");
});

test("photos in a reply are kept, a signature's logo is not, and anything else is named", async () => {
  const w = await answered();
  const part = (type, name, how) =>
    `--b\nContent-Type: ${type}; name="${name}"\nContent-Disposition: ${how}; filename="${name}"\nContent-Transfer-Encoding: base64\n\n${Buffer.alloc(900, 7).toString("base64")}\n`;
  const raw = email(
    `--b\nContent-Type: text/plain\n\nHere it is.\n${part("image/jpeg", "lamp.jpg", "attachment")}${part("image/png", "logo.png", "inline")}${part("application/pdf", "bill.pdf", "attachment")}--b--\n`,
    { "MIME-Version": "1.0", "Content-Type": 'multipart/mixed; boundary="b"' },
  );
  assert.equal(await w.receive(raw), "a customer's reply");
  const [m] = w.said();
  assert.match(m.text, /^Here it is\.\n\nNot kept from this email: bill\.pdf\./);
  const files = JSON.parse(m.files);
  assert.deepEqual(
    files.map((f) => f.name),
    ["lamp.jpg"],
  );
  assert.equal((await w.call("GET", new URL(files[0].url).pathname)).status, 200);
});

/** The lamps project with a second chat, for support, both signing their customers. */
async function two() {
  const w = await mailed();
  const all = "/v1/projects/lamps/chats";
  const made = await w.hub("PUT", `${all}/new`, {
    name: "Halden Support",
    greeting: "What went wrong?",
    hours: "",
    site: "halden.example",
    color: "#3f55b8",
  });
  assert.equal(made.status, 200);
  const sales = w.base.split("/").pop();
  const support = made.body.chat.id;
  const on = (chat, method, path, body, as = MAYA) =>
    w.call(method, `/v1/chat/${chat}${path}`, body, {
      origin: SITE,
      authorization: `Bearer ${as}`,
    });
  const ask = async (chat, text, as) =>
    (await on(chat, "POST", "/conversations", { id: text, text, email: "maya@example.com" }, as))
      .body.id;
  const said = async (chat, as) =>
    (await on(chat, "GET", "", undefined, as)).body.conversations.map((x) => x.id);
  return { ...w, all, sales, support, on, ask, said };
}

test("a project has several chats, each with its own settings, link and code", async () => {
  const w = await two();
  assert.notEqual(w.sales, w.support);
  const read = async (id) => (await w.hub("GET", `${w.all}/${id}`)).body;
  assert.equal((await read("new")).chat, null);
  assert.equal((await read(w.sales)).chat.name, "Halden Lamps");
  const { greeting, hours, site, color } = (await read(w.support)).chat;
  const again = await w.hub("PUT", `${w.all}/${w.support}`, {
    name: "Halden Help",
    ...{ greeting, hours, site, color },
  });
  assert.equal(again.body.chat.id, w.support, "saving again changes it and makes no third one");
  await w.hub("PUT", `${w.all}/${w.support}/link`, { slug: "halden-care" });
  assert.equal((await read(w.support)).chat.slug, "halden-care");
  assert.equal((await read(w.sales)).chat.name, "Halden Lamps");
  assert.equal((await read(w.sales)).chat.slug, "halden-lamps");
  const { chats } = (await w.hub("GET", "/v1/chats")).body;
  assert.deepEqual(
    chats.map((x) => [x.id, x.name, x.project.id]),
    [
      [w.sales, "Halden Lamps", "lamps"],
      [w.support, "Halden Help", "lamps"],
    ],
  );
  assert.equal((await w.hub("GET", "/v1/projects/lamps/chat")).body.chat.id, w.sales);

  // Another project's chat is not reached through one's own.
  w.as("ben", "hub");
  for (const [method, path] of [
    ["GET", ""],
    ["DELETE", ""],
    ["POST", "/secret"],
  ])
    assert.equal(
      (await w.hub(method, `/v1/projects/other/chats/${w.sales}${path}`, undefined)).status,
      404,
    );
  assert.equal((await w.on(w.sales, "GET", "")).status, 200);
});

test("a conversation stays in the chat it was started in", async () => {
  const w = await two();
  const secret = async (id) => (await w.hub("POST", `${w.all}/${id}/secret`, {})).body.secret;
  const claims = { sub: "cus_42", exp: Math.floor(Date.now() / 1000) + 600 };
  const [atSales, atSupport] = [
    jwt(claims, await secret(w.sales)),
    jwt(claims, await secret(w.support)),
  ];
  const bought = await w.ask(w.sales, "Do you ship to Lagos?", atSales);
  const broke = await w.ask(w.support, "My lamp is broken", atSupport);
  assert.deepEqual(await w.said(w.sales, atSales), [bought]);
  assert.deepEqual(await w.said(w.support, atSupport), [broke]);
  // The same customer, vouched for by the other chat's secret, reads and writes nothing here.
  assert.equal(
    (await w.on(w.sales, "GET", `/conversations/${broke}`, undefined, atSales)).status,
    404,
  );
  assert.equal(
    (await w.on(w.sales, "POST", `/conversations/${broke}/messages`, { text: "Hi" }, atSales))
      .status,
    404,
  );
  assert.equal((await w.on(w.support, "GET", "", undefined, atSales)).body.customer, null);

  const topics = (await w.hub("GET", "/v1/topics?state=received")).body.topics;
  const names = await Promise.all(
    topics.map(async (t) => (await w.hub("GET", `/v1/topics/${t.id}`)).body.requests[0].chat_name),
  );
  assert.deepEqual(names.sort(), ["Halden Lamps", "Halden Support"]);

  // Its emails are the chat's own, and the link in one opens it there and not in the other.
  for (const r of w.db.raw.prepare("SELECT id, topic_id FROM request").all())
    await w.hub("POST", `/v1/topics/${r.topic_id}/requests/${r.id}/messages`, { text: "Hello." });
  assert.equal(await w.tick(4), 2);
  const mail = w.out.find((m) => m.lines.join("\n").includes("My lamp is broken"));
  assert.match(mail.html, /Halden Support/);
  assert.doesNotMatch(mail.html, /Halden Lamps/);
  const code = codeIn(mail);
  assert.equal((await w.on(w.sales, "POST", "/open", { code }, EVE)).status, 404);
  assert.equal((await w.on(w.support, "POST", "/open", { code }, EVE)).body.id, broke);
});

test("turning one chat off leaves the other, which takes its conversations", async () => {
  const w = await two();
  await w.ask(w.support, "My lamp is broken");
  const off = await w.hub("DELETE", `${w.all}/${w.support}`);
  assert.equal(off.body.chat, null);
  assert.equal((await w.on(w.support, "GET", "")).status, 404);
  assert.equal((await w.on(w.sales, "GET", "")).status, 200);
  assert.equal((await w.hub("GET", `${w.all}/${w.support}`)).status, 404);
  const good = { name: "H", greeting: "Hi", hours: "", site: "", color: "#3f55b8" };
  assert.equal((await w.hub("PUT", `${w.all}/${w.support}`, good)).status, 404, "nor saved back");
  // Its customer still hears from the team.
  const r = w.db.raw.prepare("SELECT id, topic_id FROM request").get();
  await w.hub("POST", `/v1/topics/${r.topic_id}/requests/${r.id}/messages`, { text: "Sorry!" });
  assert.equal(await w.tick(4), 1);
  assert.match(w.out[0].html, /Halden Lamps/);
});

test("a chat and its conversations made before 0116 keep working as they were", () => {
  const sql = new DatabaseSync(":memory:");
  const files = readdirSync(MIGRATIONS).sort();
  const run = (list) => {
    for (const f of list) sql.exec(readFileSync(new URL(f, MIGRATIONS), "utf8"));
  };
  run(files.filter((f) => f < "0116"));
  sql.exec(`INSERT INTO account (id, token_hash, created) VALUES ('ada', 'h', '${AT}');
    INSERT INTO project (id, created_by, team_id, title, created, updated) VALUES
      ('lamps', 'ada', '', 'Lamps', '${AT}', '${AT}'), ('bare', 'ada', '', 'Bare', '${AT}', '${AT}');
    INSERT INTO website_chat (project_id, public_id, name, greeting, hours, site, color, secret,
        created, visited, look, slug, domain, domain_asked, domain_found, domain_live)
      VALUES ('lamps', 'pub', 'n', 'g', 'h', 's', 'c', 'secret', 'at', 'v', '{"who":"team"}', 'slug', 'd', 'da', 'df', 'dl');
    INSERT INTO topic (id, project_id, title, created) VALUES ('t', 'lamps', 'T', '${AT}'), ('b', 'bare', 'B', '${AT}');
    INSERT INTO request (id, project_id, sender_id, topic_id, title, text, created, changed, chat) VALUES
      ('talk', 'lamps', '1', 't', 'T', 'x', '${AT}', '${AT}', 'key'),
      ('app', 'lamps', '2', 't', 'T', 'x', '${AT}', '${AT}', ''),
      ('orphan', 'bare', '3', 'b', 'B', 'x', '${AT}', '${AT}', 'key');`);
  const row = () => ({ ...sql.prepare("SELECT * FROM website_chat").get() });
  const before = row();
  run(files.filter((f) => f >= "0116"));
  // 0127 turned following up on for it, for replies from then on.
  const { closes, ...after } = row();
  assert.deepEqual(after, before);
  assert.ok(closes > AT);
  const widgets = sql.prepare("SELECT id, widget FROM request ORDER BY id").all();
  assert.deepEqual(
    widgets.map((r) => [r.id, r.widget]),
    [
      ["app", ""],
      ["orphan", ""],
      ["talk", "pub"],
    ],
  );
  // One written by the old code between the migration and the deploy still finds its chat.
  sql.exec("UPDATE request SET widget = '' WHERE id = 'talk'");
  const chats = sql.prepare("SELECT * FROM conversation_chat ORDER BY request_id").all();
  assert.deepEqual(
    chats.map((r) => [r.request_id, r.chat_id]),
    [
      ["orphan", null],
      ["talk", "pub"],
    ],
  );
});

// ---- guides

async function library() {
  const w = await world();
  const doc = (id, name, body, project = "lamps") => {
    w.db.raw
      .prepare(
        "INSERT INTO document (id, project_id, name, body, version, updated_by, created, updated) VALUES (?, ?, ?, ?, 1, 'ada', ?, ?)",
      )
      .run(id, project, name, body, AT, AT);
    revise(id, 1, body);
  };
  const revise = (id, version, body) =>
    w.db.raw
      .prepare(
        "INSERT INTO document_revision (document_id, version, body, saved_by, saved_at) VALUES (?, ?, ?, 'ada', ?)",
      )
      .run(id, version, body, AT);
  doc("refunds", "Refunds", "# Refunds\n\nBack in 5 days. See [fees](fees.md).");
  doc("fees", "Fees", "We take 2%.");
  doc("plans", "Plans", "Launching Teams in March.");
  const show = (id, version = 1, project = "lamps") =>
    w.hub("PUT", `/v1/projects/${project}/documents/${id}/guide`, { version });
  const listed = async () => (await w.web("GET", "")).body.guides.map((g) => g.title);
  return { ...w, doc, revise, show, listed };
}

test("customers read only the documents somebody chose to show, and need no token", async () => {
  const w = await library();
  assert.deepEqual(await w.listed(), []);
  assert.equal((await w.web("GET", "/guides/plans", undefined, "")).status, 404);
  assert.equal((await w.show("refunds")).status, 200);
  assert.deepEqual(await w.listed(), ["Refunds"]);
  const read = await w.web("GET", "/guides/refunds", undefined, "");
  assert.equal(read.status, 200);
  assert.deepEqual(read.body, {
    id: "refunds",
    title: "Refunds",
    by: "Ada",
    at: read.body.at,
    // Fees isn't shown, so its name is only words.
    body: [{ t: "p", c: ["Back in 5 days. See ", "fees", "."] }],
  });
  await w.show("fees");
  const linked = (await w.web("GET", "/guides/refunds")).body.body[0].c[1];
  assert.deepEqual(linked, { t: "a", c: ["fees"], guide: "fees" });
  // A search never says a private document exists.
  assert.deepEqual((await w.web("GET", "/guides?q=teams%20march")).body.guides, []);
  assert.deepEqual((await w.web("GET", "/guides?q=how+long+do+refunds+take")).body.guides, [
    { id: "refunds", title: "Refunds" },
  ]);
  const elsewhere = await w.web("GET", "/guides/refunds", undefined, "", {
    origin: "https://evil.example",
  });
  assert.equal(elsewhere.status, 403);
});

test("an edit waits until somebody shows it, and its old name stays with the old words", async () => {
  const w = await library();
  await w.show("fees");
  w.db.raw.exec(
    "UPDATE document SET body = 'Secret 3%', version = 2, name = 'New fees' WHERE id = 'fees'",
  );
  w.revise("fees", 2, "Secret 3%");
  const now = async () => {
    const { by, at, ...more } = (await w.web("GET", "/guides/fees")).body;
    return more;
  };
  assert.deepEqual(await now(), {
    id: "fees",
    title: "Fees",
    body: [{ t: "p", c: ["We take 2%."] }],
  });
  assert.deepEqual((await w.web("GET", "/guides?q=secret")).body.guides, []);
  assert.deepEqual((await w.show("fees", 2)).body, { version: 2, title: "New fees" });
  assert.deepEqual((await now()).body, [{ t: "p", c: ["Secret 3%"] }]);
  assert.equal((await w.show("fees", 9)).status, 404, "a version that was never saved");
});

test("only a person who manages the project shows a document, and never another project's", async () => {
  const w = await library();
  w.as("ada", "claude");
  assert.equal((await w.show("fees")).status, 403, "an agent");
  w.as("ben", "hub");
  assert.equal((await w.show("fees")).status, 404, "somebody else's project");
  assert.equal((await w.show("fees", 1, "other")).status, 404, "through their own project");
  w.as("ada", "hub");
  w.deps.outsider = true;
  assert.equal((await w.show("fees")).status, 403, "a member who doesn't manage it");
  w.deps.outsider = false;
  await w.show("fees");
  w.as("ben", "hub");
  await w.hub("DELETE", "/v1/projects/other/documents/fees/guide");
  assert.deepEqual(await w.listed(), ["Fees"], "nor takes one away");
  w.as("ada", "hub");
  assert.equal((await w.hub("DELETE", "/v1/projects/lamps/documents/fees/guide")).status, 200);
  assert.deepEqual(await w.listed(), []);
});

test("a guide says who wrote it as a reply does, and when customers got it", async () => {
  const w = await library();
  await w.show("fees");
  const { by, at } = (await w.web("GET", "/guides/fees")).body;
  assert.equal(by, "Ada", "a first name, never the whole one");
  assert.ok(Date.now() - Date.parse(at) < 60_000, "not the day it was written");
  const { chat, look } = (await w.hub("GET", "/v1/projects/lamps/chat")).body;
  await w.hub("PUT", "/v1/projects/lamps/chat", { ...chat, look: { ...look, who: "business" } });
  const hidden = (await w.web("GET", "/guides/fees")).text;
  assert.ok(!hidden.includes("Ada"));
  assert.equal(JSON.parse(hidden).by, "Halden Lamps");
});

test("what can't be a guide is refused with what to do", async () => {
  const w = await library();
  w.doc("empty", "Empty", "# Empty\n\n<!-- to do -->");
  w.doc("long", "Long", "a".repeat(GUIDE_MAX + 1));
  w.doc("fourth", "Fourth", "Four.");
  assert.match((await w.show("empty")).body.message, /Write something/);
  assert.match((await w.show("long")).body.message, /40,000 characters/);
  for (const id of ["refunds", "fees", "plans"]) assert.equal((await w.show(id)).status, 200);
  assert.equal((await w.show("fourth")).status, 409);
  assert.equal((await w.show("fees")).status, 200, "one already shown can be shown again");
});

test("the settings list the guides and the documents that could be, and a deleted one is gone", async () => {
  const w = await library();
  await w.show("fees");
  const setup = async () => (await w.hub("GET", "/v1/projects/lamps/chat")).body;
  assert.deepEqual((await setup()).guides, [{ id: "fees", title: "Fees" }]);
  assert.deepEqual(
    (await setup()).documents.map((d) => d.name),
    ["Plans", "Refunds"],
  );
  w.db.raw.exec("DELETE FROM document WHERE id = 'fees'");
  assert.deepEqual((await setup()).guides, []);
  assert.equal((await w.web("GET", "/guides/fees")).status, 404);
});

test("how long a reply waits before it is emailed is what an admin set", async () => {
  const w = await closing();
  w.db.raw.exec("UPDATE support_times SET reply = 20");
  await w.reply("Yes, it does.", "waiting");
  assert.equal(await w.tick(4), 0);
  assert.equal(await w.tick(21), 1);
});

test("set to minutes, it runs in order: the reply, two reminders, then it closes", async () => {
  const w = await closing();
  w.db.raw.exec(
    `UPDATE support_times SET remind = 2, again = 3, "close" = 4, reply = 1, alert = 1`,
  );
  await w.reply("Yes, it does.", "waiting");
  const at = Date.now();
  const minute = async (n) => {
    const had = w.out.length;
    await closeQuiet(w.db, new Date(at + n * 6e4).toISOString());
    await w.tick(n);
    await w.remind(n / 1440);
    return w.out.slice(had).map((m) => m.lines.join("\n"));
  };
  const all = [];
  for (let n = 0; n < 9; n++) all.push(await minute(n + 0.1));
  assert.deepEqual(
    all.map((x) => x.length),
    [0, 1, 1, 1, 0, 1, 0, 0, 0],
  );
  assert.match(all[2][0], /You may have missed our reply/);
  assert.match(all[3][0], /this conversation closes on \d+ \w+ at \d\d:\d\d UTC\./);
  assert.match(all[5][0], /so we've closed this conversation/);
});
