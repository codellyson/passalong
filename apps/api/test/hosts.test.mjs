// The www host resolves but never serves; the apex and the legacy host both do.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canonicalRedirect,
  isBusinessHost,
  isSuperadminHost,
  superadminRefuses,
  superadminSite,
  viewOrigin,
  viewRefuses,
  viewSuperadmin,
} from "../src/hosts.ts";

test("www is sent to the apex, path and query intact", () => {
  assert.equal(
    canonicalRedirect("https://www.passalong.dev/w/abcdefgh/key123?view=verify"),
    "https://passalong.dev/w/abcdefgh/key123?view=verify",
  );
  assert.equal(canonicalRedirect("https://www.passalong.dev/"), "https://passalong.dev/");
});

test("the formatter's host keeps its page and files, and sends the rest to the apex", () => {
  for (const path of ["/", "/theme?to=dark", "/_nuxt/entry.js", "/fonts/a.woff2", "/favicon.ico"])
    assert.equal(canonicalRedirect(`https://json.passalong.dev${path}`), null, path);
  for (const path of ["/hub", "/v1/me", "/w/abcdefgh/key123", "/w/abcdefgh/key123.md"])
    assert.equal(
      canonicalRedirect(`https://json.passalong.dev${path}`),
      `https://passalong.dev${path}`,
      path,
    );
  assert.equal(
    canonicalRedirect("http://json.localhost:3004/hub?x=1"),
    "http://localhost:3004/hub?x=1",
  );
  assert.equal(
    canonicalRedirect("http://json.passalong.dev/", "json.passalong.dev", "http"),
    "https://json.passalong.dev/",
  );
});

test("the formatter has one address, and no redirect loops back", () => {
  const home = "https://json.passalong.dev/";
  assert.equal(canonicalRedirect("https://passalong.dev/json"), home);
  assert.equal(canonicalRedirect("https://passalong.kreativekorna.com/json"), home);
  assert.equal(canonicalRedirect("https://json.passalong.dev/json"), home);
  assert.equal(canonicalRedirect(home), null);
  assert.equal(canonicalRedirect("http://json.localhost:3004/json"), "http://json.localhost:3004/");
  assert.equal(canonicalRedirect("http://localhost:3004/json"), null);
});

test("the Host header is enough on its own, port and all", () => {
  // What Cloudflare delivers; the URL alone is what a synthetic Request carries.
  assert.equal(
    canonicalRedirect("https://internal.example/hub", "www.passalong.dev:443"),
    "https://passalong.dev/hub",
  );
});

test("hosts that serve are left alone", () => {
  for (const url of [
    "https://passalong.dev/health",
    "https://passalong.kreativekorna.com/w/abcdefgh/key123",
    "http://localhost:8787/hub",
  ]) {
    assert.equal(canonicalRedirect(url), null, url);
  }
});

test("plain http on a serving host is upgraded, and stays on its host", () => {
  assert.equal(
    canonicalRedirect("http://passalong.dev/connect?x=1", "passalong.dev", "http"),
    "https://passalong.dev/connect?x=1",
  );
  assert.equal(
    canonicalRedirect(
      "http://internal.example/w/abcdefgh/key123",
      "passalong.kreativekorna.com",
      "http",
    ),
    "https://passalong.kreativekorna.com/w/abcdefgh/key123",
  );
  // www goes straight to the https apex rather than taking two hops.
  assert.equal(
    canonicalRedirect("http://www.passalong.dev/", "www.passalong.dev", "http"),
    "https://passalong.dev/",
  );
});

test("the scheme is only believed from the header, so nothing loops", () => {
  // A runtime that rebuilt the URL as http: must not redirect an https visitor to themselves.
  assert.equal(canonicalRedirect("http://passalong.dev/", "passalong.dev"), null);
  assert.equal(canonicalRedirect("http://passalong.dev/", "passalong.dev", "https"), null);
  // Local development is http and is never upgraded.
  assert.equal(canonicalRedirect("http://localhost:3000/", "localhost:3000", "http"), null);
});

test("a lookalike host is not mistaken for www", () => {
  assert.equal(canonicalRedirect("https://www.passalong.dev.evil.test/hub"), null);
});

// ---- what links are minted against --------------------------------------------------------

test("a production request mints links on the apex, whichever host it arrived at", async () => {
  const { mintOrigin } = await import("../src/hosts.ts");
  const apex = "https://passalong.dev";
  assert.equal(mintOrigin(apex, "https://passalong.dev/v1/shots"), apex);
  assert.equal(mintOrigin(apex, "https://passalong.kreativekorna.com/v1/shots"), apex);
  assert.equal(mintOrigin(apex, "https://passalong-web.codellyson.workers.dev/v1/x"), apex);
});

test("a development server mints its own address, so a local upload is a local link", async () => {
  const { mintOrigin } = await import("../src/hosts.ts");
  const apex = "https://passalong.dev";
  assert.equal(mintOrigin(apex, "http://localhost:3000/v1/shots"), "http://localhost:3000");
  assert.equal(mintOrigin(apex, "http://127.0.0.1:8787/v1/shots"), "http://127.0.0.1:8787");
  assert.equal(mintOrigin(apex, "http://[::1]:3000/v1/shots"), "http://[::1]:3000");
  assert.equal(
    mintOrigin(apex, "http://passalong.localhost:3000/x"),
    "http://passalong.localhost:3000",
  );
});

test("with no public origin set, the request's own origin is used", async () => {
  const { mintOrigin } = await import("../src/hosts.ts");
  assert.equal(mintOrigin(undefined, "https://example.org/v1/x"), "https://example.org");
});

test("a business's own domain is any host that is not ours or a development one", () => {
  assert.ok(isBusinessHost("chat.halden.com"));
  for (const h of ["passalong.dev", "staging.passalong.dev", "json.localhost:3000", "localhost"])
    assert.ok(!isBusinessHost(h), h);
  for (const h of ["127.0.0.1:3040", "192.168.1.4", "x.workers.dev", "", undefined])
    assert.ok(!isBusinessHost(h), String(h));
});

test("staging and a Worker's own address are copies, and the hosts people use are not", async () => {
  const { isCopyHost } = await import("../src/hosts.ts");
  for (const h of [
    "staging.passalong.dev",
    "Staging.passalong.dev:443",
    "passalong-web.x.workers.dev",
  ])
    assert.ok(isCopyHost(h), h);
  for (const h of ["passalong.dev", "json.passalong.dev", "passalong.kreativekorna.com"])
    assert.ok(!isCopyHost(h), h);
  for (const h of [
    "chat.halden.com",
    "staging.passalong.dev.evil.com",
    "localhost:3000",
    undefined,
  ])
    assert.ok(!isCopyHost(h), String(h));
});

test("superadmin serves its own pages, and sends any other to the site it runs", () => {
  const base = "https://superadmin.passalong.dev";
  for (const path of [
    "/",
    "/accounts",
    "/accounts/abc123",
    "/plans",
    "/email",
    "/news",
    "/weekly",
    "/times",
    "/analytics",
    "/admins",
    "/theme?to=light",
    "/_nuxt/entry.js",
    "/v1/admin/overview",
  ])
    assert.equal(canonicalRedirect(`${base}${path}`), null, path);
  for (const path of ["/hub", "/reset?token=x", "/pricing", "/w/abcdefgh/key123", "/accounts/a/b"])
    assert.equal(canonicalRedirect(`${base}${path}`), `https://passalong.dev${path}`, path);
  assert.equal(
    canonicalRedirect("https://superadmin-staging.passalong.dev/hub"),
    "https://staging.passalong.dev/hub",
  );
  assert.equal(
    canonicalRedirect("http://superadmin.passalong.dev/", "superadmin.passalong.dev", "http"),
    "https://superadmin.passalong.dev/",
  );
});

test("/admin goes to the superadmin of the same deployment, and no redirect loops back", () => {
  for (const [from, to] of [
    ["https://passalong.dev/admin", "https://superadmin.passalong.dev/"],
    ["https://passalong.kreativekorna.com/admin", "https://superadmin.passalong.dev/"],
    ["https://staging.passalong.dev/admin", "https://superadmin-staging.passalong.dev/"],
    ["http://localhost:3006/admin", "http://superadmin.localhost:3006/"],
  ]) {
    assert.equal(canonicalRedirect(from), to);
    assert.equal(canonicalRedirect(to), null);
  }
  assert.equal(
    superadminSite("http://superadmin.localhost:3006/accounts"),
    "http://localhost:3006",
  );
});

test("a name that only looks like superadmin is not it", () => {
  for (const host of ["superadmin.passalong.dev", "superadmin.localhost:3006"])
    assert.equal(isSuperadminHost(host), true, host);
  for (const host of [
    "passalong.dev",
    "superadmin.passalong.dev.evil.test",
    "xsuperadmin.passalong.dev",
    "constructor",
    "",
    undefined,
  ])
    assert.equal(isSuperadminHost(host), false, String(host));
  assert.equal(isBusinessHost("superadmin.passalong.dev"), false);
});

test("superadmin answers only its own calls, to a browser, from its own pages", () => {
  const host = "superadmin.passalong.dev";
  const origin = `https://${host}`;
  const ask = (method, path, headers = {}) => superadminRefuses(method, path, host, headers);
  assert.equal(ask("GET", "/v1/me"), 0);
  assert.equal(ask("GET", "/v1/admin/users"), 0);
  assert.equal(ask("POST", "/v1/auth/login", { origin }), 0);
  assert.equal(ask("POST", "/v1/admin/users/a/actions/suspend", { origin }), 0);
  // Anything else Passalong can do is not there, and neither is anything for a token.
  for (const [method, path] of [
    ["GET", "/v1/work"],
    ["POST", "/v1/auth/signup"],
    ["GET", "/v1/admin-hub/users"],
    ["POST", "/v1/billing/webhook"],
  ])
    assert.equal(ask(method, path, { origin }), 404, path);
  assert.equal(ask("GET", "/v1/admin/users", { authorization: "Bearer x" }), 404);
  // The hub is the same site to a browser, so its cookie rule alone would let these through.
  for (const from of [undefined, "null", "https://passalong.dev", "https://chat.passalong.dev"])
    assert.equal(ask("DELETE", "/v1/admin/gifts/g1", { origin: from }), 403, String(from));
});

test("a customer's hub is looked at from its own address, which serves the hub and nothing else", () => {
  assert.equal(viewOrigin("https://superadmin.passalong.dev/v1/x"), "https://view.passalong.dev");
  assert.equal(
    viewOrigin("https://superadmin-staging.passalong.dev/"),
    "https://view-staging.passalong.dev",
  );
  assert.equal(viewOrigin("http://superadmin.localhost:3006/"), "http://view.localhost:3006");
  assert.equal(
    viewSuperadmin("http://view.localhost:3006/hub"),
    "http://superadmin.localhost:3006",
  );
  assert.equal(
    viewSuperadmin("https://view.passalong.dev/hub"),
    "https://superadmin.passalong.dev",
  );
  const base = "https://view.passalong.dev";
  for (const path of [
    "/hub",
    "/hub/w/abc123",
    "/w/abc123",
    "/v1/me",
    "/_nuxt/a.js",
    "/favicon.svg",
  ])
    assert.equal(canonicalRedirect(base + path), null, path);
  assert.equal(canonicalRedirect(`${base}/`), `${base}/hub`);
  for (const path of ["/reset", "/w/abc123/key", "/oauth/authorize", "/connect", "/admin"])
    assert.equal(canonicalRedirect(base + path), `https://passalong.dev${path}`, path);
});

test("looking only reads, never with a token, and never what acts or hands everything out", () => {
  const host = "view.passalong.dev";
  const ask = (method, path, headers = {}) => viewRefuses(method, path, host, headers);
  for (const path of [
    "/v1/me",
    "/v1/work/abc",
    "/v1/projects/p/chat",
    "/v1/view",
    "/v1/view/enter",
  ])
    assert.equal(ask("GET", path), 0, path);
  for (const method of ["POST", "PUT", "PATCH", "DELETE"])
    assert.equal(ask(method, "/v1/work/abc", { origin: `https://${host}` }), 403, method);
  for (const path of [
    "/v1/export",
    "/v1/admin/users",
    "/v1/admin-hub/users",
    "/v1/auth/verify/x",
    "/v1/code/github/back",
    "/v1/code/k1/projects",
    "/v1/mcp",
    "/v1/workers",
    "/v1/oauth/consent",
  ])
    assert.equal(ask("GET", path), 404, path);
  assert.equal(ask("GET", "/v1/me", { authorization: "Bearer pa_x" }), 404);
  assert.equal(ask("POST", "/v1/view/leave", { origin: `https://${host}` }), 0);
  assert.equal(ask("POST", "/v1/view/leave", { origin: "https://passalong.dev" }), 403);
});
