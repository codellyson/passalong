// Customer email: setting up the address, emailing replies and decisions, taking replies back in.
// Real routes against a real SQLite with every migration; SES and DNS are stand-ins.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import {
  customerEmailRoutes,
  customerMail,
  deliveryProblem,
  dnsRecords,
  emailCustomers,
  freshText,
  inboundMail,
  snsAuthorized,
  threadHeaders,
} from "../src/customer-email.ts";
import { closeQuiet } from "../src/requests.ts";

const MIGRATIONS = new URL("../migrations/", import.meta.url);
const AT = "2026-12-01T09:00:00.000Z";
const LATER = "2026-12-01T10:00:00.000Z";
const RUN = "2026-12-01T10:05:00.000Z";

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
  return { raw: sql, prepare, batch: async (list) => Promise.all(list.map((s) => s.run())) };
}

function fakeSes() {
  const sent = [];
  return {
    sent,
    region: "eu-west-1",
    async createIdentity(domain) {
      return {
        tokens: ["aaa", "bbb", "ccc"],
        zone: "dkim.amazonses.com",
        created: domain !== "passalong.dev",
      };
    },
    async status() {
      return "verified";
    },
    async remove() {},
    async attach() {},
    fail: "",
    async send(m, tenant) {
      if (this.fail) throw new Error(this.fail);
      sent.push({ ...m, tenant });
      return { messageId: `m${sent.length}@eu-west-1.amazonses.com` };
    },
  };
}

function world() {
  const db = d1();
  db.raw.exec(`
    INSERT INTO account (id, token_hash, created, name, handle) VALUES
      ('ada', 'h1', '${AT}', 'Ada Okafor', 'ada'), ('eve', 'h3', '${AT}', 'Eve', 'eve');
    INSERT INTO project (id, created_by, team_id, title, created, updated) VALUES
      ('inv', 'ada', '', 'Invoices', '${AT}', '${AT}'), ('other', 'eve', '', 'Other', '${AT}', '${AT}');
    INSERT INTO topic (id, project_id, title, created) VALUES ('t1', 'inv', 'Export to CSV', '${AT}');
    INSERT INTO request (id, project_id, sender_id, topic_id, from_id, from_name, from_email, title, text, created, changed)
      VALUES ('r1', 'inv', '81', 't1', 'cus_42', 'Maya', 'maya@acme.com', 'Export to CSV', 'Please', '${AT}', '${AT}');`);
  let n = 0;
  const replied = [];
  const deps = {
    rand: (len) => `${++n}`.padStart(len, "q"),
    findVisible: async (_db, account, id) =>
      db.raw.prepare("SELECT * FROM project WHERE id = ? AND created_by = ?").get(id, account) ??
      null,
    manages: async (c, p) => p.created_by === c.get("account"),
    parse: async (raw) => {
      const text = new TextDecoder().decode(raw);
      return {
        sender: /^From: .*<(.+)>/m.exec(text)?.[1] ?? "",
        text: text.split("\n\n").slice(1).join("\n\n"),
        automated: /^Auto-Submitted: auto-replied/m.test(text),
      };
    },
    replied: async (_env, request) => {
      replied.push(request);
    },
    mx: async () => true,
  };
  const app = customerEmailRoutes(deps);
  let who = ["ada", "hub"];
  const outer = new app.constructor();
  outer.use("*", async (c, next) => {
    c.set("account", who[0]);
    c.set("client", who[1]);
    await next();
  });
  outer.route("/", app);
  const env = { DB: db, SES_STAND_IN: "1" };
  const call = async (method, path, body, headers = {}, extra = {}) => {
    const res = await outer.request(
      path,
      {
        method,
        headers,
        body:
          body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
      },
      { ...env, ...extra },
    );
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  return { db, deps, env, replied, call, as: (a, client = "hub") => (who = [a, client]) };
}

const verify = (w) =>
  w.db.raw.exec(`INSERT INTO customer_email (project_id, address, name, domain, dkim, replies, verified_at, created)
    VALUES ('inv', 'support@acme-co.com', 'Acme Support', 'acme-co.com', 'verified', 1, '${AT}', '${AT}')`);

test("the address: added with its records, checked, refused for free mail and taken domains", async () => {
  const w = world();
  const base = "/v1/projects/inv/customer-email";
  assert.equal((await w.call("GET", base)).body.email, null);
  assert.equal((await w.call("PUT", base, { address: "help@gmail.com" })).status, 400);
  assert.equal((await w.call("PUT", base, { address: "not an address" })).status, 400);

  const put = await w.call("PUT", base, { address: "Support@Acme-Co.com", name: "Acme Support" });
  assert.equal(put.status, 200);
  assert.equal(put.body.email.address, "support@acme-co.com");
  assert.equal(put.body.email.verified, false);
  assert.deepEqual(
    put.body.email.records.map((r) => r.type),
    ["CNAME", "CNAME", "CNAME", "MX"],
  );
  assert.equal(put.body.email.records[3].name, "reply.acme-co.com");

  // The stand-in calls a domain verified 30 seconds after it was asked for.
  w.db.raw.exec("UPDATE customer_email SET created = '2020-01-01T00:00:00.000Z'");
  const checked = await w.call("POST", `${base}/check`);
  assert.equal(checked.body.email.verified, true);

  w.as("eve");
  assert.equal(
    (await w.call("PUT", "/v1/projects/other/customer-email", { address: "hi@acme-co.com" }))
      .status,
    409,
  );
  assert.equal((await w.call("GET", base)).status, 404);
  w.as("ada", "token");
  assert.equal((await w.call("GET", base)).status, 403);
  w.as("ada");
  assert.deepEqual((await w.call("DELETE", base)).body, { removed: true });
  assert.equal((await w.call("GET", base)).body.email, null);
  assert.equal(
    (await w.call("PUT", base, { address: "x@acme.com" }, {}, { SES_STAND_IN: "" })).status,
    503,
  );
});

test("emails: a customer who wrote through an app is reminded twice and told it closed", async () => {
  const w = world();
  const ses = fakeSes();
  verify(w);
  w.db.raw.exec(`INSERT INTO request_message (id, request_id, author, account_id, text, created)
    VALUES ('m1', 'r1', 'team', 'ada', 'Which invoices?', '${LATER}');
    UPDATE request SET state = 'waiting' WHERE id = 'r1';`);
  /** What is emailed on the tick `days` after the reply. */
  const tick = async (days, minutes = 1) => {
    const at = new Date(Date.parse(LATER) + days * 864e5 + minutes * 6e4).toISOString();
    await closeQuiet(w.db, at);
    return emailCustomers(w.env, w.deps.rand, at, ses);
  };
  assert.equal(await tick(0), 1, "the reply itself");
  assert.equal(await tick(0.9), 0);
  assert.equal(await tick(1), 1);
  assert.match(ses.sent[1].text, /^You may have missed our reply[^]*Which invoices\?/);
  assert.equal(ses.sent[1].replyTo, ses.sent[0].replyTo);
  assert.equal(await tick(2), 0, "once");
  ses.fail = "the network is down";
  assert.equal(await tick(3), 0);
  ses.fail = "";
  assert.equal(await tick(3, 2), 1, "tried again when it could not go");
  assert.match(ses.sent.at(-1).text, /this conversation closes on \d+ December 2026\./);
  await tick(7);
  assert.equal(
    w.db.raw.prepare("SELECT state FROM request WHERE id = 'r1'").get().state,
    "resolved",
  );
  assert.equal(await tick(7, 5), 1);
  assert.match(
    ses.sent.at(-1).text,
    /so we've closed this conversation\.\n\nReply to this email any time/,
  );
  assert.doesNotMatch(ses.sent.at(-1).text, /How did we do/);
  assert.equal(await tick(7, 9), 0);
});

test("emails: a team reply and a decision, threaded, once, from the project's address", async () => {
  const w = world();
  const ses = fakeSes();
  // Before the address was verified: never emailed.
  w.db.raw.exec(`INSERT INTO request_message (id, request_id, author, account_id, text, created)
    VALUES ('old', 'r1', 'team', 'ada', 'Before', '2026-11-30T09:00:00.000Z')`);
  verify(w);
  w.db.raw.exec(`INSERT INTO request_message (id, request_id, author, account_id, text, files, created)
    VALUES ('m1', 'r1', 'team', 'ada', 'Thanks, Maya. Is it the April invoices?',
      '[{"url":"https://passalong.dev/v1/chat/photos/pic","name":"a.png"}]', '${LATER}')`);
  assert.equal(await emailCustomers(w.env, w.deps.rand, RUN, ses), 1);
  const [first] = ses.sent;
  assert.equal(first.to, "maya@acme.com");
  assert.equal(first.from, '"Acme Support" <support@acme-co.com>');
  assert.equal(first.subject, "Re: Export to CSV");
  assert.equal(first.tenant, "prj-inv");
  assert.match(first.replyTo, /^q+\d+@reply\.acme-co\.com$/);
  assert.match(
    first.text,
    /Is it the April invoices\?\n\nAttachment: https:\/\/passalong\.dev\/v1\/chat\/photos\/pic\n\nAda Okafor\nAcme Support\n\nYou asked Acme Support about this on 1 December 2026\./,
  );
  assert.match(first.text, /Powered by Passalong/);
  assert.match(first.html, /Powered by <a /);
  assert.deepEqual(first.headers, {});

  assert.equal(await emailCustomers(w.env, w.deps.rand, RUN, ses), 0, "sent once");

  w.db.raw.exec(
    `UPDATE topic SET status = 'shipped', decided_by = 'ada', decided_at = '${LATER}' WHERE id = 't1'`,
  );
  assert.equal(await emailCustomers(w.env, w.deps.rand, RUN, ses), 1);
  const shipped = ses.sent[1];
  assert.match(shipped.text, /^This is now live: Export to CSV\./);
  assert.equal(shipped.replyTo, first.replyTo, "one reply address per request");
  assert.equal(shipped.headers["In-Reply-To"], "<m1@eu-west-1.amazonses.com>");
  assert.equal(shipped.headers["Auto-Submitted"], "auto-generated");
  assert.equal(await emailCustomers(w.env, w.deps.rand, RUN, ses), 0, "a decision is emailed once");

  // Within 30 seconds it may still be undone, so it waits.
  w.db.raw.exec(`INSERT INTO request_message (id, request_id, author, account_id, text, created)
    VALUES ('m2', 'r1', 'team', 'ada', 'Soon', '${RUN}')`);
  assert.equal(await emailCustomers(w.env, w.deps.rand, RUN, ses), 0);

  // A customer whose address bounced isn't emailed again.
  w.db.raw.exec("UPDATE request SET mail_stopped = 'bounced'");
  assert.equal(await emailCustomers(w.env, w.deps.rand, "2026-12-01T11:00:00.000Z", ses), 0);
});

test("emails: a website chat that hides its team's names is signed by the business alone", async () => {
  const w = world();
  const ses = fakeSes();
  verify(w);
  w.db.raw.exec(`UPDATE request SET chat = 'k' WHERE id = 'r1';
    INSERT INTO website_chat (project_id, public_id, name, greeting, hours, site, color, created, look)
      VALUES ('inv', 'p', 'Acme', 'Hello', '', 'acme-co.com', '#000000', '${AT}', '{"who":"business"}');
    INSERT INTO request_message (id, request_id, author, account_id, text, created)
      VALUES ('m1', 'r1', 'team', 'ada', 'It does.', '${LATER}')`);
  assert.equal(await emailCustomers(w.env, w.deps.rand, RUN, ses), 1);
  assert.match(ses.sent[0].text, /It does\.\n\nAcme Support\n/);
  assert.doesNotMatch(ses.sent[0].text + ses.sent[0].html, /Ada/);
});

test("emails: a reply goes even when asking how the chat went fails", async () => {
  const w = world();
  const ses = fakeSes();
  verify(w);
  w.db.raw.exec(`INSERT INTO request_message (id, request_id, author, account_id, text, created)
    VALUES ('m1', 'r1', 'team', 'ada', 'It does.', '${LATER}')`);
  const broken = async () => {
    throw new Error("no such table");
  };
  assert.equal(await emailCustomers(w.env, w.deps.rand, RUN, ses, undefined, broken), 1);
  assert.match(ses.sent[0].text, /It does\./);
});

test("emails: SES refusing for good marks it failed; throttling waits for the next run", async () => {
  const w = world();
  verify(w);
  w.db.raw.exec(`INSERT INTO request_message (id, request_id, author, account_id, text, created)
    VALUES ('m1', 'r1', 'team', 'ada', 'Hello', '${LATER}')`);
  const { AwsError } = await import("../src/customer-email.ts");
  const ses = fakeSes();
  ses.send = async () => {
    throw new AwsError("slow down", "TooManyRequestsException");
  };
  await emailCustomers(w.env, w.deps.rand, RUN, ses);
  assert.equal(
    w.db.raw.prepare("SELECT mailed FROM request_message WHERE id = 'm1'").get().mailed,
    "",
  );
  ses.send = async () => {
    throw new AwsError("Email address is not verified.", "MessageRejected");
  };
  await emailCustomers(w.env, w.deps.rand, RUN, ses);
  assert.equal(
    w.db.raw.prepare("SELECT mailed FROM request_message WHERE id = 'm1'").get().mailed,
    "failed",
  );
});

const sns = (message, extra = {}) =>
  JSON.stringify({
    Type: "Notification",
    TopicArn: "arn:aws:sns:eu-west-1:123456789012:ses",
    Message: JSON.stringify(message),
    ...extra,
  });
const received = (raw, recipients, verdict = "PASS") => ({
  notificationType: "Received",
  content: Buffer.from(raw).toString("base64"),
  mail: { messageId: "in-1", commonHeaders: { messageId: "<abc@mail.acme.com>" } },
  receipt: {
    recipients,
    spfVerdict: { status: verdict },
    dkimVerdict: { status: verdict },
    spamVerdict: { status: "PASS" },
    virusVerdict: { status: "PASS" },
  },
});

test("emails: one stopped by the pause or the limit is never sent later", async () => {
  const w = world();
  verify(w);
  const ses = fakeSes();
  w.db.raw.exec(`INSERT INTO request_message (id, request_id, account_id, author, text, created)
    VALUES ('h1', 'r1', 'ada', 'team', 'Which columns?', '${LATER}');
    UPDATE topic SET status = 'shipped', decided_at = '${LATER}' WHERE id = 't1'`);
  const asked = [];
  const stop = async (to) => {
    asked.push(to);
    return false;
  };
  assert.equal(await emailCustomers(w.env, w.deps.rand, RUN, ses, stop), 0);
  assert.deepEqual(asked, ["maya@acme.com", "maya@acme.com"], "the reply and the decision");
  assert.equal(w.db.raw.prepare("SELECT mailed FROM request_message").get().mailed, "held");
  assert.equal(await emailCustomers(w.env, w.deps.rand, RUN, ses), 0, "nothing waits to go");
  assert.equal(ses.sent.length, 0);
});

test("replies: the customer's email lands on the thread, once, and only from them", async () => {
  const w = world();
  verify(w);
  w.db.raw.exec("UPDATE request SET reply_token = 'tok0123456789abcdef'");
  const hook = (body, auth = `Basic ${btoa("sns:s3cret")}`) =>
    w.call(
      "POST",
      "/v1/hooks/ses",
      body,
      { authorization: auth },
      { SES_EVENTS_SECRET: "s3cret", AWS_ACCOUNT_ID: "123456789012" },
    );
  const to = ["tok0123456789abcdef@reply.acme-co.com"];
  const mail =
    "From: Maya <maya@acme.com>\n\nYes, April.\n\nOn Mon, 1 Dec 2026, Acme Support wrote:\n> Is it April?";

  assert.equal((await hook(sns(received(mail, to)), "Basic eA==")).status, 401);
  assert.equal(
    (await hook(sns(received(mail, to), { TopicArn: "arn:aws:sns:eu-west-1:999999999999:x" })))
      .status,
    403,
  );
  assert.equal((await hook(sns(received(mail, to)))).body.kept, true);
  const thread = w.db.raw
    .prepare("SELECT author, text FROM request_message WHERE request_id = 'r1'")
    .all();
  assert.deepEqual(
    thread.map((m) => ({ ...m })),
    [{ author: "requester", text: "Yes, April." }],
  );
  assert.deepEqual(w.replied, ["r1"]);
  const r = w.db.raw.prepare("SELECT state, mail_ids FROM request WHERE id = 'r1'").get();
  assert.equal(r.state, "open");
  assert.deepEqual(JSON.parse(r.mail_ids), ["abc@mail.acme.com"]);

  // SNS delivering it again adds nothing.
  await hook(sns(received(mail, to)));
  assert.equal(w.db.raw.prepare("SELECT COUNT(*) AS n FROM request_message").get().n, 1);

  const other = (m) => ({ ...m, mail: { ...m.mail, messageId: `in-${Math.random()}` } });
  const stranger = "From: Someone <x@evil.com>\n\nHi";
  assert.equal(
    (await hook(sns(other(received(stranger, to))))).body.kept,
    false,
    "not the customer",
  );
  assert.equal(
    (await hook(sns(other(received(mail, to, "FAIL"))))).body.kept,
    false,
    "SPF and DKIM failed",
  );
  assert.equal(
    (await hook(sns(other(received(mail, ["tok0123456789abcdef@reply.other.com"]))))).body.kept,
    false,
    "the token belongs to another domain",
  );
  // Its request went to another app in the same space since the email was sent.
  w.db.raw.exec(`INSERT INTO project (id, created_by, team_id, title, created, updated)
    SELECT 'moved', created_by, team_id, 'Moved', created, updated FROM project
     WHERE id = (SELECT project_id FROM request WHERE id = 'r1');
    UPDATE request SET project_id = 'moved' WHERE id = 'r1'`);
  assert.equal((await hook(sns(other(received(mail, to))))).body.kept, true, "a moved request");
  const away = "From: Maya <maya@acme.com>\nAuto-Submitted: auto-replied\n\nI'm away";
  assert.equal((await hook(sns(other(received(away, to))))).body.kept, false, "an auto-reply");
});

test("bounces and complaints stop emails to that customer", async () => {
  const w = world();
  w.db.raw.exec(`UPDATE request SET mail_ids = '["m7@eu-west-1.amazonses.com"]'`);
  const hook = (message) =>
    w.call(
      "POST",
      "/v1/hooks/ses",
      sns(message),
      { authorization: `Basic ${btoa("sns:s3cret")}` },
      {
        SES_EVENTS_SECRET: "s3cret",
        AWS_ACCOUNT_ID: "123456789012",
      },
    );
  assert.equal(
    (
      await hook({
        eventType: "Bounce",
        mail: { messageId: "m7" },
        bounce: { bounceType: "Transient" },
      })
    ).body.kept,
    false,
  );
  assert.equal(
    (
      await hook({
        eventType: "Bounce",
        mail: { messageId: "m7" },
        bounce: { bounceType: "Permanent" },
      })
    ).body.stopped,
    1,
  );
  assert.match(
    w.db.raw.prepare("SELECT mail_stopped FROM request").get().mail_stopped,
    /doesn't exist/,
  );
});

test("helpers", () => {
  assert.equal(freshText("Yes.\n\nOn Mon, 1 Dec 2026 at 10:00, A\n<a@b.c> wrote:\n> old"), "Yes.");
  assert.equal(freshText("Fine\n-----Original Message-----\nFrom: x"), "Fine");
  assert.equal(freshText("> only quoted"), "");
  assert.deepEqual(threadHeaders(["a@x", "<b@y>"]), {
    "In-Reply-To": "<b@y>",
    References: "<a@x> <b@y>",
  });
  assert.deepEqual(threadHeaders([]), {});
  assert.equal(
    dnsRecords("acme.com", ["t"], "dkim.amazonses.com", "eu-west-1")[1].value,
    "10 inbound-smtp.eu-west-1.amazonaws.com",
  );
  assert.equal(deliveryProblem("not json"), null);
  assert.equal(
    deliveryProblem(
      JSON.stringify({ notificationType: "Complaint", mail: { messageId: "m" }, complaint: {} }),
    ).messageId,
    "m",
  );
  assert.equal(inboundMail(JSON.stringify({ notificationType: "Received" })), null);
  assert.equal(snsAuthorized(`Basic ${btoa("u:pw")}`, "pw"), true);
  assert.equal(snsAuthorized(`Basic ${btoa("u:pw")}`, undefined), false);
  assert.match(customerMail(["<b>hi</b>"], "https://passalong.dev").html, /&lt;b&gt;hi/);
});
