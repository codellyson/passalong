// Runs on Node 22.18+ with built-in type stripping (`node --test`).
import assert from "node:assert/strict";
import { test } from "node:test";
import { branchFor, readChange, readPush, refsOf } from "../src/code.ts";

const headers = (h) => ({ get: (k) => h[k.toLowerCase()] ?? null });

test("a change names work by its branch, or a word before the id; closing words win", () => {
  assert.deepEqual(refsOf("pl-ab3kq7mz-fix-checkout", ""), [{ id: "ab3kq7mz", closes: true }]);
  assert.deepEqual(refsOf("feature/pl-ab3kq7mz", ""), [{ id: "ab3kq7mz", closes: true }]);
  assert.deepEqual(refsOf("main", "Fixes ab3kq7mz and part of cd4mn8pq"), [
    { id: "ab3kq7mz", closes: true },
    { id: "cd4mn8pq", closes: false },
  ]);
  assert.deepEqual(refsOf("x", "Closes https://passalong.dev/hub/w/ab3kq7mz"), [
    { id: "ab3kq7mz", closes: true },
  ]);
  assert.deepEqual(refsOf("x", "Refs: ab3kq7mz\nResolves AB3KQ7MZ"), [
    { id: "ab3kq7mz", closes: true },
  ]);
  assert.deepEqual(refsOf("fix-typo", "Fixed the bug"), []);
});

test("GitHub and GitLab: open, merged and closed, read the same way", () => {
  const gh = (pr) =>
    readChange(headers({ "x-github-event": "pull_request" }), {
      action: "closed",
      repository: { full_name: "o/r" },
      pull_request: {
        html_url: "https://github.com/o/r/pull/7",
        number: 7,
        title: "Fix it",
        body: "Fixes ab3kq7mz",
        head: { ref: "x" },
        ...pr,
      },
    });
  assert.equal(gh({ state: "open" }).state, "open");
  assert.equal(gh({ state: "closed", merged: true }).state, "merged");
  assert.equal(gh({ state: "closed", merged: false }).state, "closed");
  assert.deepEqual(gh({ state: "open" }).refs, [{ id: "ab3kq7mz", closes: true }]);
  const mr = readChange(headers({ "x-gitlab-event": "Merge Request Hook" }), {
    project: { path_with_namespace: "g/p" },
    object_attributes: {
      url: "https://gitlab.com/g/p/-/merge_requests/3",
      iid: 3,
      title: "T",
      description: "",
      source_branch: "pl-ab3kq7mz-t",
      state: "merged",
    },
  });
  assert.equal(mr.provider, "gitlab");
  assert.equal(mr.state, "merged");
  assert.deepEqual(mr.refs, [{ id: "ab3kq7mz", closes: true }]);
  assert.equal(readChange(headers({ "x-github-event": "workflow_run" }), {}), null);
});

test("the branch the work page offers links back to it", () => {
  const b = branchFor("ab3kq7mz", "Fix the checkout button's blue!");
  assert.equal(b, "pl-ab3kq7mz-fix-the-checkout-button-s-blue");
  assert.deepEqual(refsOf(b, ""), [{ id: "ab3kq7mz", closes: true }]);
  assert.equal(branchFor("ab3kq7mz", ""), "pl-ab3kq7mz");
});

test("a push to the default branch links each commit that names work, and nothing else", () => {
  const github = (ref, commits, extra = {}) =>
    readPush(headers({ "x-github-event": "push" }), {
      ref,
      repository: { full_name: "o/r", default_branch: "main" },
      commits,
      ...extra,
    });
  const c = (message, url = "https://github.com/o/r/commit/1") => ({ message, url });
  const [one, ...rest] = github("refs/heads/main", [
    c("Fixes abc123: the date picker\n\nlonger text"),
    c("Tidy the readme"),
    c("Fix the picker (#12)\n\nFixes abc123"),
    c("Merge pull request #3 from o/pl-abc123-x\n\nFixes abc123"),
  ]);
  assert.equal(rest.length, 0, "only the commit naming work, not a merged request repeating it");
  assert.deepEqual(one, {
    provider: "github",
    url: "https://github.com/o/r/commit/1",
    repo: "o/r",
    number: 0,
    title: "Fixes abc123: the date picker",
    branch: "main",
    state: "merged",
    refs: [{ id: "abc123", closes: true }],
    commit: true,
  });
  assert.deepEqual(github("refs/heads/feature", [c("Fixes abc123")]), [], "another branch");
  assert.deepEqual(github("refs/heads/main", [c("Fixes abc123")], { deleted: true }), []);
  const gitlab = readPush(headers({ "x-gitlab-event": "Push Hook" }), {
    ref: "refs/heads/main",
    project: { path_with_namespace: "g/p", default_branch: "main" },
    commits: [
      c("Refs abc123", "https://gitlab.com/g/p/-/commit/2"),
      c(
        "Merge branch 'x' into 'main'\n\nSee merge request g/p!4",
        "https://gitlab.com/g/p/-/commit/3",
      ),
    ],
  });
  assert.deepEqual(
    gitlab.map((x) => [x.provider, x.repo, x.refs]),
    [["gitlab", "g/p", [{ id: "abc123", closes: false }]]],
  );
  assert.deepEqual(readPush(headers({ "x-github-event": "pull_request" }), {}), []);
});
