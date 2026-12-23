// Runs on Node 22.18+ with built-in type stripping (`node --test`).
import assert from "node:assert/strict";
import { createHmac, createVerify, generateKeyPairSync } from "node:crypto";
import { test } from "node:test";
import {
  changeAt,
  changesIn,
  cleanHost,
  githubAppJwt,
  githubAppToken,
  githubChange,
  githubComment,
  githubInstallations,
  githubRunLog,
  githubSigned,
  githubSignInUrl,
  gitlabChange,
  gitlabComment,
  gitlabEditHook,
  gitlabPipelineLog,
  gitlabStats,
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

test("the app's token is signed with the key GitHub downloads (PKCS#1), and verifies", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pem = privateKey.export({ type: "pkcs1", format: "pem" });
  assert.match(pem, /BEGIN RSA PRIVATE KEY/);
  const at = Date.parse("2026-12-10T12:00:00Z");
  const jwt = await githubAppJwt("Iv1.abc", pem, at);
  const [head, body, sig] = jwt.split(".");
  const payload = JSON.parse(Buffer.from(body, "base64url").toString());
  assert.deepEqual(payload, { iat: at / 1000 - 60, exp: at / 1000 + 540, iss: "Iv1.abc" });
  const ok = createVerify("RSA-SHA256")
    .update(`${head}.${body}`)
    .verify(publicKey, sig, "base64url");
  assert.equal(ok, true);
  // PKCS#8 works as it is.
  const p8 = privateKey.export({ type: "pkcs8", format: "pem" });
  assert.ok((await githubAppJwt("Iv1.abc", p8, at)).split(".").length === 3);
});

test("an installation token is asked for once and kept while it is good", async () => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const env = {
    GITHUB_CLIENT_ID: "Iv1.abc",
    GITHUB_PRIVATE_KEY: privateKey.export({ type: "pkcs1", format: "pem" }),
  };
  const asked = [];
  const doFetch = async (url, init) => {
    asked.push([url, init.method, init.headers.authorization.slice(0, 7)]);
    return Response.json({
      token: "ghs_1",
      expires_at: new Date(Date.now() + 3_600_000).toISOString(),
    });
  };
  assert.equal(await githubAppToken(env, "77", doFetch), "ghs_1");
  assert.equal(await githubAppToken(env, "77", doFetch), "ghs_1");
  assert.deepEqual(asked, [
    ["https://api.github.com/app/installations/77/access_tokens", "POST", "Bearer "],
  ]);
  assert.equal(await githubAppToken({}, "78", doFetch), "");
});

test("a failed run's log is the failed job's tail, fetched without the token on the redirect", async () => {
  const lines = Array.from({ length: 400 }, (_, i) => `\x1b[31mline ${i}\x1b[0m\r`).join("\n");
  const seen = [];
  const doFetch = async (url, init = {}) => {
    seen.push([url, init.headers?.authorization ?? ""]);
    if (url.endsWith("/jobs?filter=latest&per_page=100"))
      return Response.json({
        jobs: [
          { id: 1, name: "lint", conclusion: "success", steps: [] },
          {
            id: 2,
            name: "test",
            conclusion: "failure",
            html_url: "https://github.com/acme/shop/actions/runs/9/job/2",
            steps: [
              { name: "Install", conclusion: "success" },
              { name: "Run tests", conclusion: "failure" },
            ],
          },
        ],
      });
    if (url.endsWith("/actions/jobs/2/logs"))
      return new Response(null, { status: 302, headers: { location: "https://logs.example/2" } });
    if (url === "https://logs.example/2") return new Response(lines);
    return new Response("", { status: 404 });
  };
  const log = await githubRunLog("ghs_1", "acme/shop", "9", doFetch);
  assert.equal(log.job, "test");
  assert.equal(log.step, "Run tests");
  assert.equal(log.url, "https://github.com/acme/shop/actions/runs/9/job/2");
  const kept = log.text.split("\n");
  assert.equal(kept.length, 150);
  assert.equal(kept.at(-1), "line 399");
  assert.equal(kept[0], "line 250");
  assert.deepEqual(seen.at(-1), ["https://logs.example/2", ""]);
  assert.equal(
    await githubRunLog("ghs_1", "acme/shop", "10", async () => Response.json({ jobs: [] })),
    null,
  );
});

test("a failed pipeline's log is its first failed job's trace", async () => {
  const doFetch = async (url) => {
    if (url.includes("/pipelines/5/jobs?scope[]=failed"))
      return Response.json([{ id: 8, name: "rspec", stage: "test", web_url: "https://gl/j/8" }]);
    if (url.endsWith("/projects/acme%2Fshop/jobs/8/trace")) return new Response("boom\n");
    return new Response("", { status: 404 });
  };
  const log = await gitlabPipelineLog("https://gitlab.com", "glpat", "acme/shop", "5", doFetch);
  assert.deepEqual(log, { job: "rspec", step: "", text: "boom", url: "https://gl/j/8" });
});

test("one comment per change: written once, then edited, and written again if deleted", async () => {
  const calls = [];
  let gone = false;
  const doFetch = async (url, init) => {
    calls.push(`${init.method} ${url.replace("https://api.github.com", "")}`);
    if (init.method === "PATCH") return new Response("", { status: gone ? 404 : 200 });
    return Response.json({ id: calls.length }, { status: 201 });
  };
  assert.equal(await githubComment("t", "acme/shop", 7, "hi", "", doFetch), "1");
  assert.equal(await githubComment("t", "acme/shop", 7, "hi", "1", doFetch), "1");
  gone = true;
  assert.equal(await githubComment("t", "acme/shop", 7, "hi", "1", doFetch), "4");
  assert.deepEqual(calls, [
    "POST /repos/acme/shop/issues/7/comments",
    "PATCH /repos/acme/shop/issues/comments/1",
    "PATCH /repos/acme/shop/issues/comments/1",
    "POST /repos/acme/shop/issues/7/comments",
  ]);
  const refused = async () => new Response("", { status: 403 });
  assert.equal(await githubComment("t", "acme/shop", 7, "hi", "", refused), "");
  const notes = [];
  const gl = async (url, init) => {
    notes.push(`${init.method} ${url}`);
    return Response.json({ id: 5 });
  };
  assert.equal(
    await gitlabComment("https://gitlab.com", "glpat", "acme/shop", 3, "hi", "", gl),
    "5",
  );
  assert.equal(
    await gitlabComment("https://gitlab.com", "glpat", "acme/shop", 3, "hi", "5", gl),
    "5",
  );
  assert.deepEqual(notes, [
    "POST https://gitlab.com/api/v4/projects/acme%2Fshop/merge_requests/3/notes",
    "PUT https://gitlab.com/api/v4/projects/acme%2Fshop/merge_requests/3/notes/5",
  ]);
});

test("an existing GitLab webhook is given today's events at the address it already has", async () => {
  const calls = [];
  const doFetch = async (url, init = {}) => {
    calls.push([init.method ?? "GET", url, init.body ? JSON.parse(init.body) : null]);
    return init.method
      ? Response.json({ id: 4 })
      : Response.json({ id: 4, url: "https://passalong.dev/v1/code/gitlab/hook/k1" });
  };
  assert.equal(await gitlabEditHook("https://gitlab.com", "glpat", "12", "4", "s3", doFetch), true);
  assert.deepEqual(calls[1], [
    "PUT",
    "https://gitlab.com/api/v4/projects/12/hooks/4",
    {
      url: "https://passalong.dev/v1/code/gitlab/hook/k1",
      token: "s3",
      merge_requests_events: true,
      pipeline_events: true,
      push_events: true,
      note_events: true,
      enable_ssl_verification: true,
    },
  ]);
  const gone = async () => new Response("", { status: 404 });
  assert.equal(await gitlabEditHook("https://gitlab.com", "glpat", "12", "4", "s3", gone), false);
});

test("a merge request's size is counted from its diffs", async () => {
  let asked = "";
  const gl = async (url) => {
    asked = url;
    return new Response(
      JSON.stringify([
        { diff: "@@ -1,2 +1,3 @@\n-old\n+new\n+more\n same\n" },
        { diff: "@@ -0,0 +1 @@\n+--- a line that starts with dashes\n" },
      ]),
      { headers: { "x-total": "2" } },
    );
  };
  assert.deepEqual(await gitlabStats("https://gitlab.com", "glpat", "acme/shop", 3, gl), {
    additions: 3,
    deletions: 1,
    files: 2,
  });
  assert.ok(asked.endsWith("/api/v4/projects/acme%2Fshop/merge_requests/3/diffs?per_page=100"));
  assert.equal(
    await gitlabStats(
      "https://gitlab.com",
      "glpat",
      "a/b",
      1,
      async () => new Response("", { status: 404 }),
    ),
    null,
  );
});

test("a change's address is read apart, and nothing else is one", () => {
  assert.deepEqual(changeAt(" https://github.com/acme/shop/pull/12/files "), {
    provider: "github",
    host: "https://github.com",
    repo: "acme/shop",
    number: 12,
    url: "https://github.com/acme/shop/pull/12",
  });
  assert.deepEqual(changeAt("https://git.example.com/a/b/c/-/merge_requests/3#note_1"), {
    provider: "gitlab",
    host: "https://git.example.com",
    repo: "a/b/c",
    number: 3,
    url: "https://git.example.com/a/b/c/-/merge_requests/3",
  });
  for (const no of [
    "",
    "https://github.com/acme/shop/commit/abc",
    "http://gitlab.com/a/b/-/merge_requests/3",
    "broken by https://github.com/acme/shop/pull/12",
  ])
    assert.equal(changeAt(no), null, no);
});

test("changes are found wherever a hand-in links them, each once", () => {
  const said =
    "Opened https://github.com/acme/shop/pull/12, see (https://github.com/acme/shop/pull/12/files).\n" +
    "Also [the site](https://gitlab.com/a/b/-/merge_requests/3). Docs: https://example.com/x";
  assert.deepEqual(
    changesIn(said).map((k) => k.url),
    ["https://github.com/acme/shop/pull/12", "https://gitlab.com/a/b/-/merge_requests/3"],
  );
  assert.deepEqual(changesIn("nothing here"), []);
});

test("one change is read as it is now, and a refusal is null", async () => {
  const answer = (body) => async () => new Response(JSON.stringify(body));
  const dates = { created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-02T00:00:00Z" };
  const mr = await gitlabChange(
    "https://gitlab.com",
    "t",
    "g/p",
    5,
    answer({
      web_url: "https://gitlab.com/g/p/-/merge_requests/5",
      iid: 5,
      title: "Payroll",
      description: null,
      source_branch: "feat/payroll",
      state: "opened",
      author: { username: "dev" },
      ...dates,
    }),
  );
  assert.deepEqual([mr.state, mr.who, mr.repo, mr.number], ["open", "dev", "g/p", 5]);
  const pr = await githubChange(
    "t",
    "o/r",
    2,
    answer({
      html_url: "https://github.com/o/r/pull/2",
      title: "Fix",
      body: null,
      state: "closed",
      merged_at: "2026-12-02T00:00:00Z",
      head: { ref: "x" },
      user: null,
      ...dates,
    }),
  );
  assert.equal(pr.state, "merged");
  const refused = async () => new Response("", { status: 404 });
  assert.equal(await githubChange("t", "o/r", 2, refused), null);
  assert.equal(await gitlabChange("https://gitlab.com", "t", "g/p", 5, refused), null);
});
