// What PostHog is sent, and what it must never be. Runs on Node 22.18+ (`node --test`).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  accountCode,
  arrivedFrom,
  campaignOf,
  isPerson,
  pageSeen,
  reportStep,
  stepTaken,
} from "../src/posthog.ts";

const env = {
  POSTHOG_KEY: "phc_test",
  POSTHOG_HOST: "https://eu.i.posthog.com",
  ENVIRONMENT: "production",
};
const CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1";
const browser = { ip: "203.0.113.7", agent: CHROME, host: "passalong.dev", country: "NG" };

const spy = (answer = { ok: true }) => {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return answer;
  };
  fn.calls = calls;
  return fn;
};

test("without a key and a region nothing is sent", async () => {
  const f = spy();
  for (const e of [{}, { POSTHOG_KEY: "phc_test" }, { POSTHOG_HOST: env.POSTHOG_HOST }]) {
    await pageSeen(e, "/", browser, undefined, f);
    await stepTaken(e, "signed_up", "acc1", {}, browser, f);
  }
  assert.equal(f.calls.length, 0);
});

test("a page view carries these fields and no others", async () => {
  const f = spy();
  const arrival = { from: "www.google.com", campaign: { utm_source: "newsletter" } };
  await pageSeen(env, "/hub/w/:id", browser, arrival, f);
  const [{ url, body }] = f.calls;
  assert.equal(url, "https://eu.i.posthog.com/i/v0/e/");
  assert.deepEqual(Object.keys(body).sort(), [
    "api_key",
    "distinct_id",
    "event",
    "properties",
    "timestamp",
  ]);
  assert.equal(body.event, "$pageview");
  assert.equal(body.distinct_id, "$posthog_cookieless");
  assert.deepEqual(body.properties, {
    $cookieless_mode: true,
    $ip: "203.0.113.7",
    $raw_user_agent: CHROME,
    $host: "passalong.dev",
    $device_type: "Desktop",
    $browser: "Chrome",
    $os: "Mac OS X",
    $geoip_country_code: "NG",
    $pathname: "/hub/w/:id",
    $current_url: "https://passalong.dev/hub/w/:id",
    $referrer: "https://www.google.com/",
    $referring_domain: "www.google.com",
    utm_source: "newsletter",
    $lib: "passalong-worker",
    environment: "production",
    $process_person_profile: false,
    $geoip_disable: true,
  });
});

test("a phone is a phone, and a page reached inside the app says nothing about where from", async () => {
  const f = spy();
  await pageSeen(env, "/hub", { ...browser, agent: IPHONE }, undefined, f);
  const { properties } = f.calls[0].body;
  assert.equal(properties.$device_type, "Mobile");
  assert.equal(properties.$os, "iOS");
  assert.equal(properties.$browser, "Mobile Safari");
  assert.equal("$referrer" in properties, false);
});

test("programs that read pages are not visitors", async () => {
  const robots = [
    "",
    "curl/8.7.1",
    "node",
    "GitHub-Hookshot/abc",
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Mozilla/5.0 (Linux; Android 6.0.1) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36 (compatible; GoogleOther); +https://example.com",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/140.0.0.0 Safari/537.36",
    "facebookexternalhit/1.1",
  ];
  const f = spy();
  for (const agent of robots) {
    assert.equal(isPerson(agent), false, agent);
    await pageSeen(env, "/", { ...browser, agent }, undefined, f);
  }
  assert.equal(f.calls.length, 0);
  assert.ok(isPerson(CHROME) && isPerson(IPHONE));
});

test("where a visitor came from is a host, never an address", () => {
  const from = (r) => arrivedFrom(r, "passalong.dev:443");
  assert.equal(from("https://mail.example.com/u/0/?q=ada@example.com#x"), "mail.example.com");
  assert.equal(from("https://ada:pw@example.com/x"), "example.com");
  assert.equal(from("https://passalong.dev/reset?code=secret"), "");
  assert.equal(from("android-app://com.slack"), "");
  assert.equal(from(undefined), "");
  assert.equal(from("nonsense"), "");
});

test("only campaign tags are read from a query, and only when they are plain words", () => {
  const of = (q) => campaignOf(new URLSearchParams(q));
  assert.deepEqual(of("utm_source=producthunt&utm_medium=social&utm_campaign=launch-1.9"), {
    utm_source: "producthunt",
    utm_medium: "social",
    utm_campaign: "launch-1.9",
  });
  assert.deepEqual(
    of("utm_source=ada@example.com&utm_campaign=two words&token=secret&email=a"),
    {},
  );
  assert.deepEqual(of(`utm_source=${"a".repeat(65)}`), {});
});

test("a step in a browser counts as that visitor, with the account as a code", async () => {
  const f = spy();
  await stepTaken(env, "signed_up", "acc1", {}, browser, f);
  const { event, distinct_id, properties } = f.calls[0].body;
  assert.equal(event, "signed_up");
  assert.equal(distinct_id, "$posthog_cookieless");
  assert.equal(properties.account, await accountCode("acc1"));
  assert.doesNotMatch(JSON.stringify(f.calls[0].body), /acc1/);
  assert.match(properties.account, /^[0-9a-f]{20}$/);
  assert.notEqual(await accountCode("acc2"), properties.account);
});

test("a step by an agent sends no address, and goes under the account's code", async () => {
  const f = spy();
  const cli = { ip: "203.0.113.7", agent: "node", host: "passalong.dev" };
  await stepTaken(env, "work_finished", "acc1", { by: "agent" }, cli, f);
  const { body } = f.calls[0];
  const code = await accountCode("acc1");
  assert.equal(body.distinct_id, code);
  assert.deepEqual(body.properties, {
    by: "agent",
    account: code,
    $lib: "passalong-worker",
    environment: "production",
    $process_person_profile: false,
    $geoip_disable: true,
  });
});

test("counting never breaks or holds up what is counted", async () => {
  await pageSeen(env, "/", browser, undefined, async () => {
    throw new Error("posthog is down");
  });
  const c = { env, req: { url: "https://passalong.dev/v1/x", header: () => undefined } };
  Object.defineProperty(c, "executionCtx", {
    get() {
      throw new Error("no context");
    },
  });
  reportStep(c, "signed_up", "acc1");
});

test("every step is reported with fixed words only", () => {
  const src = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
  const calls = [
    ...`${src("index.ts")}${src("projects.ts")}`.matchAll(/reportStep\(([\s\S]*?)\)[;,]\n/g),
  ].map((m) => m[1].replace(/\s+/g, " "));
  assert.equal(calls.length, 10);
  for (const call of calls) {
    assert.match(
      call,
      /^c(?: as never)?, "(signed_up|app_added|website_chat_added|agent_connected|work_finished)", (account|who\.account|c\.get\("account"\))(, \{ (by|from): (c\.get\("client"\) === "hub" \? "\w+" : )?"\w+",? \})?$/,
    );
  }
});

test("staging and development have no key written down for them", () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
  for (const p of ["../../web/wrangler.jsonc", "../../web/wrangler.staging.jsonc"])
    assert.doesNotMatch(read(p), /"POSTHOG_KEY"\s*:/, p);
  assert.doesNotMatch(read("../.dev.vars.example"), /^POSTHOG_KEY=/m);
});
