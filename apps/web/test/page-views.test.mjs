// Which pages are counted, under what name, and that nothing in an address gets past that.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import "./aliases.mjs";

const { isCountedHost, pageOf, pageShown } = await import("../shared/page-views.ts");
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("an id or a code in an address is never part of the name", () => {
  for (const [address, page] of [
    ["/hub/w/abc12345", "/hub/w/:id"],
    ["/hub/w/abc12345?reply=ada@example.com#proof", "/hub/w/:id"],
    ["/hub/apps/p1?tab=documents&doc=Payroll", "/hub/apps/:id"],
    ["/hub/projects/p1", "/hub/projects/:id"],
    ["/hub/work?q=ada@example.com", "/hub/work"],
    ["/hub/settings#token=pa_secret", "/hub/settings"],
    ["/join/SECRETCODE", "/join/:code"],
    ["/docs/", "/docs"],
    ["/?utm_source=x", "/"],
  ])
    assert.equal(pageOf(address), page, address);
});

test("these are never counted", () => {
  for (const address of [
    "/w/abc12345/SHAREKEY",
    "/w/abc12345",
    "/p/abc12345/SHAREKEY",
    "/chat/acme",
    "/reset?code=SECRET",
    "/reset/SECRET",
    "/device?code=ABCD-EFGH",
    "/oauth/consent?client_id=x",
    "/choose?c=SECRET",
    "/news/off?u=SECRET",
    "/admin",
    "/hub/w/abc/extra",
    "/hub/settings/ada@example.com",
    "/hub/ada@example.com",
    "/blog/Ada%20Lovelace",
    "/v1/me",
    "/_nuxt/x.js",
    "",
    "nonsense",
  ])
    assert.equal(pageOf(address), "", address);
});

test("a name is itself a name, so the browser's and the server's readings agree", () => {
  for (const address of ["/", "/hub/w/x", "/hub/apps/x", "/join/x", "/hub/settings/plan"])
    assert.equal(pageOf(pageOf(address)), pageOf(address));
});

test("the hub's addresses are the sign-in page to somebody not signed in", () => {
  assert.equal(pageShown("/hub", false), "/sign-in");
  assert.equal(pageShown("/hub/w/abc12345", false), "/sign-in");
  assert.equal(pageShown("/hub", true), "/hub");
  assert.equal(pageShown("/docs", false), "/docs");
  assert.equal(pageShown("/w/abc/KEY", false), "");
});

test("superadmin and an admin's view of a customer's hub are not visits", () => {
  for (const host of [
    "superadmin.passalong.dev",
    "superadmin-staging.passalong.dev",
    "superadmin.localhost:3000",
    "view.passalong.dev",
    "view-staging.passalong.dev",
    "View.localhost:3000",
  ])
    assert.equal(isCountedHost(host), false, host);
  for (const host of ["passalong.dev", "json.passalong.dev", "localhost:3000"])
    assert.equal(isCountedHost(host), true, host);
  // Both the page's own count and what the browser says go through it.
  assert.match(
    read("server/utils/page-view.ts"),
    /isCountedHost\(getRequestHeader\(event, "host"\)/,
  );
});

test("every page is either counted or left out on purpose", () => {
  const LEFT_OUT = [
    "/choose",
    "/device",
    "/news/off",
    "/oauth/consent",
    "/p/x/x",
    "/reset",
    "/w/x/x",
  ];
  const pages = readdirSync(new URL("../app/pages/", import.meta.url), { recursive: true })
    .filter((f) => f.endsWith(".vue"))
    .map(
      (f) =>
        `/${f.slice(0, -4)}`
          .replace(/\/\[\[tab\]\]$/, "")
          .replace(/\[+\w+\]+/g, "x")
          .replace(/\/index$/, "") || "/",
    );
  // A guide is counted when it is listed in shared/pages.ts, by its own address.
  const uncounted = pages
    .filter((p) => !pageOf(p) && p !== "/learn/x" && !/^\/superadmin(\/|$)/.test(p))
    .sort();
  assert.deepEqual(uncounted, LEFT_OUT);
});

test("PostHog's code never reaches a page, and the chat on other people's sites knows nothing of it", () => {
  assert.doesNotMatch(read("package.json"), /posthog/i);
  assert.doesNotMatch(read("shared/csp.ts"), /posthog/i);
  for (const f of ["public/chat.js", "public/sw.js"])
    assert.doesNotMatch(read(f), /posthog|api\/seen/i, f);
  // The browser says a pattern, to our own server.
  assert.match(read("app/composables/useSeen.ts"), /const page = pageOf\(address\)/);
  assert.match(read("app/composables/useSeen.ts"), /JSON\.stringify\(\{ page \}\)/);
});
