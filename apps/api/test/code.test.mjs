// Runs on Node 22.18+ with built-in type stripping (`node --test`).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  branchFor,
  checksSay,
  isReviewNoise,
  readChange,
  readPush,
  readReview,
  readRunChecks,
  refsOf,
} from "../src/code.ts";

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
  assert.deepEqual(refsOf("x", "Sent by hand https://passalong.dev/hub/w/ab3kq7mz, then retried"), [
    { id: "ab3kq7mz", closes: false },
  ]);
  assert.deepEqual(
    refsOf(
      "x",
      "See https://passalong.dev/hub/w/ab3kq7mz\nFixes https://passalong.dev/hub/w/ab3kq7mz",
    ),
    [{ id: "ab3kq7mz", closes: true }],
  );
  assert.deepEqual(refsOf("x", "https://example.com/w/ab3kq7mz and branches"), []);
});

test("a change mentions work as people write it: Passalong <id>, several at once, or its share link", () => {
  const ids = (text, commit) => refsOf("fix/x", text, commit).map((r) => [r.id, r.closes]);
  assert.deepEqual(ids("Passalong e45xxc6e point 5."), [["e45xxc6e", false]]);
  assert.deepEqual(ids("VXE batch (Passalong 5nsfxggg, 2w6gu4qd and b26nh8d5), on prd"), [
    ["5nsfxggg", false],
    ["2w6gu4qd", false],
    ["b26nh8d5", false],
  ]);
  assert.deepEqual(ids("https://passalong.dev/w/uuw3d28s/yud5z64aywerhrxf2jx9sf"), [
    ["uuw3d28s", false],
  ]);
  assert.deepEqual(ids("Fixes Passalong e45xxc6e"), [["e45xxc6e", true]]);
  assert.deepEqual(ids("Reported by Ann, no Passalong guide."), []);
  // A commit needs a word or a hub link: its request already said the rest.
  assert.deepEqual(ids("Passalong e45xxc6e point 5", true), []);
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

test("a change says who opened it and what just happened to it", () => {
  const gh = (action, draft = false) =>
    readChange(new Headers({ "x-github-event": "pull_request" }), {
      action,
      pull_request: {
        html_url: "https://github.com/o/r/pull/1",
        number: 1,
        title: "x",
        state: "open",
        draft,
        head: { ref: "pl-abc123-x" },
        user: { id: 42, login: "octo" },
      },
      repository: { full_name: "o/r" },
    });
  assert.deepEqual(gh("opened").author, { id: "42", login: "octo" });
  assert.equal(gh("opened").action, "opened");
  assert.equal(gh("ready_for_review").action, "ready");
  assert.equal(gh("converted_to_draft").action, "draft");
  assert.equal(gh("synchronize").action, "");
  const gl = (attrs, changes = {}) =>
    readChange(new Headers({ "x-gitlab-event": "Merge Request Hook" }), {
      user: { id: 7, username: "ann" },
      project: { path_with_namespace: "g/p" },
      object_attributes: {
        iid: 3,
        url: "https://gitlab.com/g/p/-/merge_requests/3",
        title: "y",
        state: "opened",
        source_branch: "pl-abc123-y",
        author_id: 7,
        ...attrs,
      },
      changes,
    });
  assert.deepEqual(gl({ action: "open" }).author, { id: "7", login: "ann" });
  assert.equal(gl({ action: "open" }).action, "opened");
  assert.equal(
    gl({ action: "update" }, { draft: { previous: true, current: false } }).action,
    "ready",
  );
  assert.equal(
    gl({ action: "update" }, { draft: { previous: false, current: true } }).action,
    "draft",
  );
  assert.deepEqual(gl({ action: "update", author_id: 9 }).author, { id: "9", login: "" });
});

test("only changes asked for and approvals are reviews; plain comments are not", () => {
  const gh = (state, action = "submitted") =>
    readReview(new Headers({ "x-github-event": "pull_request_review" }), {
      action,
      review: { id: 5, state, body: "Rename it", user: { id: 1, login: "ann" } },
      pull_request: { html_url: "https://github.com/o/r/pull/2", number: 2 },
      repository: { full_name: "o/r" },
    });
  assert.equal(gh("changes_requested").kind, "changes");
  assert.equal(gh("changes_requested").review, "5");
  assert.equal(gh("approved").kind, "approved");
  assert.equal(gh("commented"), null);
  assert.equal(gh("approved", "dismissed"), null);
  const note = (type) =>
    readReview(new Headers({ "x-gitlab-event": "Note Hook" }), {
      user: { id: 3, username: "bo" },
      project: { path_with_namespace: "g/p" },
      object_attributes: {
        noteable_type: "MergeRequest",
        type,
        note: "Use a const",
        position: { new_path: "a.ts", new_line: 9 },
      },
      merge_request: { url: "https://gitlab.com/g/p/-/merge_requests/4", iid: 4 },
    });
  assert.deepEqual(note("DiffNote").comments, [{ path: "a.ts", line: "9", text: "Use a const" }]);
  assert.equal(note(null), null);
  assert.equal(isReviewNoise(new Headers({ "x-gitlab-event": "Note Hook" })), true);
});

test("a run for a pull request is its checks; a run for a push is not", () => {
  const run = (action, conclusion, prs = [{ number: 4 }]) =>
    readRunChecks(new Headers({ "x-github-event": "workflow_run" }), {
      action,
      repository: { full_name: "o/r" },
      workflow_run: {
        id: 7,
        name: "ci",
        conclusion,
        pull_requests: prs,
        html_url: "https://x/run",
      },
    });
  assert.deepEqual(run("completed", "failure"), {
    urls: ["https://github.com/o/r/pull/4"],
    name: "ci",
    state: "failing",
    link: "https://x/run",
    run: 7,
  });
  assert.equal(run("in_progress", null).state, "running");
  assert.equal(run("completed", "success").state, "passing");
  assert.equal(run("completed", "cancelled"), null);
  assert.equal(run("completed", "failure", []), null);
  assert.equal(checksSay('{"ci":"passing","lint":"failing"}'), "failing");
  assert.equal(checksSay('{"ci":"passing","lint":"running"}'), "running");
  assert.equal(checksSay(""), "");
  assert.equal(checksSay('{"ci":"passing","#ci":"9"}'), "passing", "run ids are not states");
});

test("a GitLab branch pipeline is the checks of the merge request from that branch", () => {
  const hook = (ref, mr = null, tag = false) =>
    readRunChecks(new Headers({ "x-gitlab-event": "Pipeline Hook" }), {
      object_attributes: {
        id: 1,
        status: "failed",
        ref,
        tag,
        url: "https://gitlab.com/a/b/-/pipelines/1",
      },
      merge_request: mr,
      project: { path_with_namespace: "a/b", default_branch: "main" },
    });
  assert.deepEqual(hook("pl-x-fix"), {
    urls: [],
    repo: "a/b",
    branch: "pl-x-fix",
    name: "pipeline",
    state: "failing",
    link: "https://gitlab.com/a/b/-/pipelines/1",
    run: 1,
  });
  assert.equal(hook("main"), null, "the default branch stays a failed run");
  assert.equal(hook("v1.0", null, true), null);
  assert.deepEqual(hook("pl-x-fix", { url: "https://gitlab.com/a/b/-/merge_requests/3" }).urls, [
    "https://gitlab.com/a/b/-/merge_requests/3",
  ]);
});

test("a pull request event carries its size and whether it is a draft", () => {
  const pr = readChange(new Headers({ "x-github-event": "pull_request" }), {
    action: "opened",
    repository: { full_name: "o/r" },
    pull_request: {
      number: 1,
      html_url: "https://github.com/o/r/pull/1",
      title: "t",
      state: "open",
      draft: true,
      additions: 86,
      deletions: 7,
      changed_files: 4,
      head: { ref: "x" },
      user: { id: 1, login: "a" },
    },
  });
  assert.equal(pr.draft, true);
  assert.deepEqual(pr.stats, { additions: 86, deletions: 7, files: 4 });
  const mr = readChange(new Headers({ "x-gitlab-event": "Merge Request Hook" }), {
    project: { path_with_namespace: "a/b" },
    user: { id: 1, username: "a" },
    object_attributes: {
      iid: 2,
      url: "https://gitlab.com/a/b/-/merge_requests/2",
      state: "opened",
      draft: true,
    },
  });
  assert.equal(mr.draft, true);
  assert.equal(mr.stats, undefined, "GitLab's hook says nothing of size");
});
