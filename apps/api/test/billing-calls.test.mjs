// What actually goes out to Bachs, asserted without Bachs.
//
// Real keys cannot answer that here — they are the operator's, they belong in `.dev.vars`, and
// nothing in this repository should hold one. What real keys *would* add over these tests is Bachs
// validating ids that only exist in our account: a product id, a live subscription. Everything this
// side of that — the host, the field names, where the metadata goes, how an error is read back —
// is ours to get wrong, and it is what is pinned here.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  BillingError,
  CARDS_NOT_ON,
  portalSession,
  startCheckout,
  yearlyOn,
} from "../src/billing.ts";

const KEYS = {
  BACHS_SECRET: "sk_sandbox_example",
  BACHS_TEAM_PRODUCT: "prod_team",
  BACHS_TEAM_YEARLY_PRODUCT: "prod_team_y",
};

const real = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = real;
});

/** Records every request and answers with whatever the test lined up. */
function stub(...answers) {
  const seen = [];
  let i = 0;
  globalThis.fetch = async (url, init = {}) => {
    seen.push({
      url: String(url),
      method: init.method ?? "GET",
      headers: init.headers ?? {},
      body: init.body ? JSON.parse(init.body) : undefined,
    });
    const a = answers[Math.min(i++, answers.length - 1)] ?? { ok: true, json: {} };
    return {
      ok: a.ok !== false,
      status: a.status ?? (a.ok === false ? 400 : 200),
      statusText: a.statusText ?? "OK",
      text: async () => JSON.stringify(a.json ?? {}),
    };
  };
  return seen;
}

const team = { team: "t1", email: "a@b.c", returnTo: "https://x/hub" };

test("a team checkout buys one Team product, with the team in metadata", async () => {
  const seen = stub({ json: { checkout_url: "https://checkout.bachs.io/s/1" } });
  const out = await startCheckout(KEYS, team);
  assert.deepEqual(out, { url: "https://checkout.bachs.io/s/1", mode: "test" });
  assert.equal(seen[0].url, "https://sandbox-api.bachs.io/v1/checkout-sessions");
  assert.equal(seen[0].method, "POST");
  assert.equal(seen[0].headers.authorization, "Bearer sk_sandbox_example");
  assert.deepEqual(seen[0].body, {
    product_cart: [{ product_id: "prod_team", quantity: 1 }],
    customer: { email: "a@b.c" },
    billing_currency: "USD",
    metadata: { team: "t1" },
    success_url: "https://x/hub?billing=done",
    cancel_url: "https://x/hub?billing=cancelled",
  });
});

test("yearly buys the yearly product, and refuses when it is not set", async () => {
  const seen = stub({ json: { checkout_url: "https://c/y" } });
  await startCheckout(KEYS, { ...team, yearly: true });
  assert.equal(seen[0].body.product_cart[0].product_id, "prod_team_y");
  await assert.rejects(
    startCheckout({ ...KEYS, BACHS_TEAM_YEARLY_PRODUCT: "" }, { ...team, yearly: true }),
    BillingError,
  );
  assert.equal(yearlyOn(KEYS), true);
  assert.equal(yearlyOn({ ...KEYS, BACHS_TEAM_YEARLY_PRODUCT: "" }), false);
});

test("a live key goes to the live host and says it is live", async () => {
  const seen = stub({ json: { checkout_url: "https://c/3" } });
  const out = await startCheckout({ ...KEYS, BACHS_SECRET: "sk_live_x" }, team);
  assert.equal(out.mode, "live");
  assert.ok(seen[0].url.startsWith("https://api.bachs.io/"));
});

test("a missing product is refused before any request is made", async () => {
  const seen = stub();
  await assert.rejects(startCheckout({ ...KEYS, BACHS_TEAM_PRODUCT: "" }, team), BillingError);
  assert.equal(seen.length, 0);
});

test("Bachs's own words come back, and an answer with no page is not a success", async () => {
  stub({ ok: false, status: 404, json: { error: { message: "Product not found" } } });
  await assert.rejects(startCheckout(KEYS, team), { message: "Product not found" });
  // What the sandbox actually answers: `detail` beside an error code.
  stub({
    ok: false,
    status: 422,
    json: {
      detail: "success_url must be a publicly accessible URL",
      error_code: "VALIDATION_ERROR",
    },
  });
  await assert.rejects(startCheckout(KEYS, team), {
    message: "success_url must be a publicly accessible URL",
  });
  stub({ json: {} });
  await assert.rejects(startCheckout(KEYS, team), /no checkout page/);
});

test("a checkout refused because card payments are off is worded for the buyer", async (t) => {
  const logged = t.mock.method(console, "error", () => {});
  const detail =
    "Saving a payment method requires a card. This checkout does not offer one, so no card could be saved.";
  for (const yearly of [false, true]) {
    stub({ ok: false, status: 400, json: { detail } });
    await assert.rejects(startCheckout(KEYS, { ...team, yearly }), { message: CARDS_NOT_ON });
  }
  assert.equal(logged.mock.callCount(), 2);
});

test("the billing page reads the customer off the subscription, then asks for a portal", async () => {
  const seen = stub(
    { json: { subscription_id: "sub/1", customer: { customer_id: "cus_1" } } },
    { json: { id: "ps_1", url: "https://portal.bachs.io/p/1" } },
  );
  const out = await portalSession(KEYS, "sub/1");
  assert.deepEqual(out, { url: "https://portal.bachs.io/p/1", mode: "test" });
  assert.equal(seen[0].url, "https://sandbox-api.bachs.io/v1/subscriptions/sub%2F1");
  assert.equal(seen[0].method, "GET");
  assert.equal(seen[1].url, "https://sandbox-api.bachs.io/v1/customers/cus_1/portal-sessions");
  assert.equal(seen[1].method, "POST");
});

test("a subscription with no customer says so rather than opening nothing", async () => {
  stub({ json: { subscription_id: "sub_1" } });
  await assert.rejects(portalSession(KEYS, "sub_1"), /no customer/);
});
