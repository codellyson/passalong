// Runs on Node 22.18+ with built-in type stripping (`node --test`).
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import {
  cleanHost,
  githubInstallations,
  githubSigned,
  githubSignInUrl,
  gitlabToken,
  sameToken,
  seal,
  unseal,
} from "../src/connect.ts";

test("GitHub's signature is checked against the exact body", async () => {
  const body = '{"action":"opened"}';
  const sig = `sha256=${createHmac("sha256", "s3cret").update(body).digest("hex")}`;
  assert.equal(await githubSigned("s3cret", body, sig), true);
  assert.equal(await githubSigned("s3cret", `${body} `, sig), false);
  assert.equal(await githubSigned("other", body, sig), false);
  assert.equal(await githubSigned("", body, sig), false);
  assert.equal(await githubSigned("s3cret", body, ""), false);
});

test("tokens are stored encrypted and read back only with the same key", async () => {
  const sealed = await seal("key-one", "glpat-abc");
  assert.ok(!sealed.includes("glpat"));
  assert.equal(await unseal("key-one", sealed), "glpat-abc");
  await assert.rejects(unseal("key-two", sealed));
  assert.equal(await seal("key-one", ""), "");
});

test("a GitLab address is https and its origin only", () => {
  assert.equal(cleanHost("gitlab.khaime.ai"), "https://gitlab.khaime.ai");
  assert.equal(cleanHost("https://gitlab.khaime.ai/group/project"), "https://gitlab.khaime.ai");
  assert.equal(cleanHost("http://gitlab.khaime.ai"), "");
  assert.equal(cleanHost("localhost"), "");
  assert.equal(sameToken("abc", "abc"), true);
  assert.equal(sameToken("abc", "abd"), false);
  assert.equal(sameToken("", ""), false);
});

const env = {
  GITHUB_CLIENT_ID: "id",
  GITHUB_CLIENT_SECRET: "secret",
  GITLAB_CLIENT_ID: "gid",
  GITLAB_CLIENT_SECRET: "gsecret",
};
const answer = (body, status = 200) => new Response(JSON.stringify(body), { status });

test("the installations listed are only the ones the person signing in can see", async () => {
  const fake = async (url) =>
    String(url).includes("access_token")
      ? answer({ access_token: "u" })
      : answer({
          installations: [
            {
              id: 7,
              account: { login: "acme" },
              repository_selection: "selected",
              html_url: "https://github.com/organizations/acme/settings/installations/7",
            },
          ],
        });
  assert.deepEqual(await githubInstallations(env, "code", fake), [
    {
      id: "7",
      name: "acme",
      selection: "selected",
      manage_url: "https://github.com/organizations/acme/settings/installations/7",
    },
  ]);
  const refused = async () => answer({ error: "bad_verification_code" });
  assert.equal(await githubInstallations(env, "code", refused), null);
});

test("Connect GitHub signs in with the app's client id and carries the state", () => {
  const u = new URL(githubSignInUrl(env, "s1"));
  assert.equal(u.origin + u.pathname, "https://github.com/login/oauth/authorize");
  assert.equal(u.searchParams.get("client_id"), env.GITHUB_CLIENT_ID);
  assert.equal(u.searchParams.get("state"), "s1");
});

test("gitlab.com's tokens say when they run out", async () => {
  const fake = async () => answer({ access_token: "a", refresh_token: "r", expires_in: 7200 });
  const t = await gitlabToken(env, { refresh: "old" }, "2026-12-09T10:00:00.000Z", fake);
  assert.deepEqual(t, { token: "a", refresh: "r", expires: "2026-12-09T12:00:00.000Z" });
  assert.equal(
    await gitlabToken(env, { refresh: "old" }, "2026-12-09T10:00:00.000Z", async () =>
      answer({}, 400),
    ),
    null,
  );
});
