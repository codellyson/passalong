/**
 * Pull requests and merge requests, read from the webhook GitHub or GitLab sent, reduced to what
 * links them to work (docs/LOOP.md). Linear's rules, because that is what people arrive knowing:
 *
 * - The work's branch name (`pl-<id>-…`, the work page's "Copy branch name") links the change and
 *   finishes the work when it merges.
 * - A closing word before the work's id or link in the title or description (Fixes, Closes,
 *   Resolves) does the same.
 * - A referring word (Part of, Refs, Related to) only links it, and so does the work's link on its
 *   own, its share link, or "Passalong <id>" (several ids with commas or "and").
 *
 * Any merge counts, whatever branch it went into, as Linear's default does. A commit pushed straight
 * to the default branch counts as a merged change, read by its message alone (Linear's commit
 * linking). Imports no sibling, so its tests can import it; claims.ts writes the links.
 */

export interface Change {
  provider: "github" | "gitlab";
  url: string;
  repo: string;
  number: number;
  title: string;
  branch: string;
  state: "open" | "merged" | "closed";
  /** The work it names, each once: `closes` when a merge should finish it. */
  refs: { id: string; closes: boolean }[];
  /** A commit pushed to the default branch, not a pull or merge request. */
  commit?: boolean;
  /** Who opened it, as GitHub or GitLab knows them: their numeric id and login. */
  author?: { id: string; login: string };
  /** What just happened to it, where that moves work (CODE-NEXT.md item 2): opened (or reopened),
      marked ready for review, or turned back into a draft. '' for anything else. */
  action?: "opened" | "ready" | "draft" | "";
  /** Still a draft, for its hover card. */
  draft?: boolean;
  /** Its size, when the event says (GitHub's does; GitLab's is read from its diffs). */
  stats?: { additions: number; deletions: number; files: number };
}

const count = (v: unknown) => (typeof v === "number" && v >= 0 ? v : -1);

type Json = Record<string, unknown>;
const obj = (v: unknown): Json =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {};
const str = (v: unknown): string =>
  typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";

const ID = "([a-z0-9]{6,12})";
const BRANCH_RE = new RegExp(`(?:^|[/_-])pl-${ID}(?=-|$)`, "i");
const WORD_RE = new RegExp(
  `\\b(fix(?:es|ed)?|close[sd]?|resolve[sd]?|part of|refs?|related to)\\b[\\s:]*(?:passalong\\s+)?(?:https?://\\S*?/w/)?${ID}\\b`,
  "gi",
);
const LINK_RE = new RegExp(`https?://\\S*?/hub/w/${ID}\\b`, "gi");
const SHARE_RE = new RegExp(`https?://\\S*?/w/${ID}/[a-z0-9]{16,32}\\b`, "gi");
// A word after "Passalong" that is no id ("Passalong guide") names no work, so linkChange drops it.
const NAMED_RE =
  /\bpassalong[ \t:#]+([a-z0-9]{6,12}(?:(?:,\s*(?:and\s+)?|\s+and\s+)[a-z0-9]{6,12})*)\b/gi;

/** Raise with any change to what `refsOf` reads: each connection's recent changes are then looked
    through again, once, by the hourly sweep. */
export const CODE_MATCH_VERSION = 1;

/**
 * The work a change names, by its branch and its words; a closing mention wins over a referring one.
 * A commit is read by its words and hub links only: its request usually says the rest already.
 */
export function refsOf(branch: string, text: string, commit = false): Change["refs"] {
  const found = new Map<string, boolean>();
  const b = BRANCH_RE.exec(branch);
  if (b?.[1]) found.set(b[1].toLowerCase(), true);
  for (const m of text.matchAll(WORD_RE)) {
    const id = (m[2] ?? "").toLowerCase();
    const closes = /^(fix|close|resolve)/i.test(m[1] ?? "");
    found.set(id, found.get(id) || closes);
  }
  for (const re of commit ? [LINK_RE] : [LINK_RE, SHARE_RE, NAMED_RE])
    for (const m of text.matchAll(re))
      for (const id of (m[1] ?? "").toLowerCase().split(/,\s*(?:and\s+)?|\s+and\s+/))
        found.set(id, found.get(id) ?? false);
  return [...found].map(([id, closes]) => ({ id, closes }));
}

/** A GitHub `pull_request` event or a GitLab `Merge Request Hook`. Null for anything else. */
export function readChange(
  headers: { get(name: string): string | null },
  raw: unknown,
): Change | null {
  const body = obj(raw);
  if (headers.get("x-github-event") === "pull_request") {
    const pr = obj(body.pull_request);
    const url = str(pr.html_url);
    if (!url) return null;
    const branch = str(obj(pr.head).ref);
    return {
      provider: "github",
      url,
      repo: str(obj(body.repository).full_name),
      number: Number(pr.number) || 0,
      title: str(pr.title).slice(0, 200),
      branch: branch.slice(0, 200),
      state: str(pr.state) === "closed" ? (pr.merged === true ? "merged" : "closed") : "open",
      refs: refsOf(branch, `${str(pr.title)}\n${str(pr.body)}`),
      author: { id: str(obj(pr.user).id), login: str(obj(pr.user).login) },
      action:
        (
          {
            opened: "opened",
            reopened: "opened",
            ready_for_review: "ready",
            converted_to_draft: "draft",
          } as const
        )[str(body.action) as "opened"] ?? "",
      draft: pr.draft === true,
      ...(count(pr.additions) >= 0
        ? {
            stats: {
              additions: count(pr.additions),
              deletions: count(pr.deletions),
              files: count(pr.changed_files),
            },
          }
        : {}),
    };
  }
  if (headers.get("x-gitlab-event") === "Merge Request Hook") {
    const mr = obj(body.object_attributes);
    const url = str(mr.url);
    if (!url) return null;
    const branch = str(mr.source_branch);
    const state = str(mr.state);
    const user = obj(body.user);
    const draft = obj(obj(body.changes).draft);
    return {
      provider: "gitlab",
      url,
      repo: str(obj(body.project).path_with_namespace),
      number: Number(mr.iid) || 0,
      title: str(mr.title).slice(0, 200),
      branch: branch.slice(0, 200),
      state: state === "merged" ? "merged" : state === "closed" ? "closed" : "open",
      refs: refsOf(branch, `${str(mr.title)}\n${str(mr.description)}`),
      // The hook's `user` is whoever acted; the author is named by id only, so their login is known
      // when they are the one acting.
      author: {
        id: str(mr.author_id),
        login: str(user.id) === str(mr.author_id) ? str(user.username) : "",
      },
      action:
        str(mr.action) === "open" || str(mr.action) === "reopen"
          ? "opened"
          : draft.previous === true && draft.current === false
            ? "ready"
            : draft.previous === false && draft.current === true
              ? "draft"
              : "",
      draft: mr.draft === true || mr.work_in_progress === true,
    };
  }
  return null;
}

/**
 * A merge or squash of a pull or merge request repeats its words. The request itself already linked
 * the work, so its commit on the default branch would only say it twice.
 */
/** A review on a linked change: changes asked for (with its line comments), or an approval. */
export interface Review {
  provider: "github" | "gitlab";
  /** The change it is on: the same URL its code_link has. */
  url: string;
  repo: string;
  number: number;
  kind: "changes" | "approved";
  who: { id: string; login: string };
  body: string;
  /** GitHub's review id, to read its line comments through the app. */
  review: string;
  comments: { path: string; line: string; text: string }[];
}

/**
 * A review that goes back to whoever has the work (CODE-NEXT.md item 4): GitHub's "changes
 * requested" or approval, GitLab's line comment (a diff note, which opens a thread to resolve) or
 * approval. Plain comments are not read, as in Linear (decided 2026-12-10).
 */
export function readReview(
  headers: { get(name: string): string | null },
  raw: unknown,
): Review | null {
  const body = obj(raw);
  if (headers.get("x-github-event") === "pull_request_review") {
    const r = obj(body.review);
    const pr = obj(body.pull_request);
    const state = str(r.state).toLowerCase();
    if (str(body.action) !== "submitted" || !["changes_requested", "approved"].includes(state))
      return null;
    const user = obj(r.user);
    return {
      provider: "github",
      url: str(pr.html_url),
      repo: str(obj(body.repository).full_name),
      number: Number(pr.number) || 0,
      kind: state === "approved" ? "approved" : "changes",
      who: { id: str(user.id), login: str(user.login) },
      body: str(r.body).slice(0, 2000),
      review: str(r.id),
      comments: [],
    };
  }
  const event = headers.get("x-gitlab-event");
  const user = obj(body.user);
  const who = { id: str(user.id), login: str(user.username) };
  const project = str(obj(body.project).path_with_namespace);
  if (event === "Note Hook") {
    const note = obj(body.object_attributes);
    const mr = obj(body.merge_request);
    if (str(note.noteable_type) !== "MergeRequest" || str(note.type) !== "DiffNote") return null;
    const at = obj(note.position);
    return {
      provider: "gitlab",
      url: str(mr.url),
      repo: project,
      number: Number(mr.iid) || 0,
      kind: "changes",
      who,
      body: "",
      review: "",
      comments: [
        {
          path: str(at.new_path) || str(at.old_path),
          line: str(at.new_line) || str(at.old_line),
          text: str(note.note).slice(0, 2000),
        },
      ],
    };
  }
  if (event === "Merge Request Hook" && str(obj(body.object_attributes).action) === "approved") {
    const mr = obj(body.object_attributes);
    return {
      provider: "gitlab",
      url: str(mr.url),
      repo: project,
      number: Number(mr.iid) || 0,
      kind: "approved",
      who,
      body: "",
      review: "",
      comments: [],
    };
  }
  return null;
}

/** Review events that are not one of those: answered and dropped, never filed as work. */
export const isReviewNoise = (headers: { get(name: string): string | null }) =>
  ["pull_request_review", "pull_request_review_comment", "pull_request_review_thread"].includes(
    headers.get("x-github-event") ?? "",
  ) || headers.get("x-gitlab-event") === "Note Hook";

/** A workflow or pipeline's state on the changes it ran for (CODE-NEXT.md item 8). */
export interface Checks {
  urls: string[];
  /** A GitLab branch pipeline names no merge request: the open one from this branch is meant. */
  repo?: string;
  branch?: string;
  name: string;
  state: "running" | "passing" | "failing";
  link: string;
  /** The run's id, rising with each run: an older run finishing late never replaces a newer one. */
  run: number;
}

/**
 * A GitHub Actions run or GitLab pipeline for a pull or merge request: which changes, and whether it
 * is running, passed or failed. Read from the events already sent (workflow_run, Pipeline Hook), so
 * nothing new is asked of anyone. Null for a run with no change (a push to a branch).
 */
export function readRunChecks(
  headers: { get(name: string): string | null },
  raw: unknown,
): Checks | null {
  const body = obj(raw);
  if (headers.get("x-github-event") === "workflow_run") {
    const run = obj(body.workflow_run);
    const repo = str(obj(body.repository).full_name);
    const prs = (Array.isArray(run.pull_requests) ? run.pull_requests : [])
      .map((p) => Number(obj(p).number))
      .filter((n) => n > 0);
    if (!repo || !prs.length) return null;
    const done = str(body.action) === "completed";
    const c = str(run.conclusion);
    if (done && !["success", "failure", "timed_out", "neutral", "skipped"].includes(c)) return null;
    return {
      urls: prs.map((n) => `https://github.com/${repo}/pull/${n}`),
      name: str(run.name) || "checks",
      state: !done ? "running" : c === "failure" || c === "timed_out" ? "failing" : "passing",
      link: str(run.html_url),
      run: Number(run.id) || 0,
    };
  }
  if (headers.get("x-gitlab-event") === "Pipeline Hook") {
    const mr = obj(body.merge_request);
    const run = obj(body.object_attributes);
    const status = str(run.status);
    const project = obj(body.project);
    const ref = str(run.ref);
    // A branch pipeline (GitLab's default) carries no merge request; a default-branch or tag one
    // is not a change's, and stays with the failed-run handling.
    const branch =
      str(mr.url) || run.tag === true || !ref || ref === str(project.default_branch) ? "" : ref;
    if (!str(mr.url) && !branch) return null;
    const state =
      status === "success"
        ? "passing"
        : status === "failed"
          ? "failing"
          : ["running", "pending", "created"].includes(status)
            ? "running"
            : null;
    if (!state) return null;
    return {
      urls: str(mr.url) ? [str(mr.url)] : [],
      ...(branch ? { repo: str(project.path_with_namespace), branch } : {}),
      name: "pipeline",
      run: Number(run.id) || 0,
      state,
      link: str(run.url),
    };
  }
  return null;
}

/** One state for all of a change's checks: failing if any fails, running if any runs. */
export function checksSay(json: string): "" | "running" | "passing" | "failing" {
  let map: Record<string, string> = {};
  try {
    map = JSON.parse(json || "{}");
  } catch {}
  // "#name" keys hold each check's latest run id and "!" a failure already told: not states.
  const all = Object.entries(map)
    .filter(([k]) => !/^[#!]/.test(k))
    .map(([, v]) => v);
  if (!all.length) return "";
  return all.includes("failing") ? "failing" : all.includes("running") ? "running" : "passing";
}

const FROM_REQUEST_RE = /^Merge (pull request|branch)\b|\(#\d+\)\s*$|See merge request /m;

/** Whether this is a push, to any branch: read by readPush, never filed as work. */
export const isPush = (headers: { get(name: string): string | null }) =>
  headers.get("x-github-event") === "push" || headers.get("x-gitlab-event") === "Push Hook";

/**
 * A GitHub `push` or GitLab `Push Hook` to the default branch: one change per commit that names
 * work, already merged. Empty for any other branch, a deleted branch, or commits naming nothing.
 */
export function readPush(headers: { get(name: string): string | null }, raw: unknown): Change[] {
  const body = obj(raw);
  if (!isPush(headers)) return [];
  const github = headers.get("x-github-event") === "push";
  const repo = github ? obj(body.repository) : obj(body.project);
  const branch = str(body.ref).replace(/^refs\/heads\//, "");
  if (!branch || branch !== str(repo.default_branch) || body.deleted === true) return [];
  const out: Change[] = [];
  for (const c of (Array.isArray(body.commits) ? body.commits : []).slice(0, 50)) {
    const commit = obj(c);
    const message = str(commit.message);
    const url = str(commit.url);
    if (!url || FROM_REQUEST_RE.test(message)) continue;
    const refs = refsOf("", message, true);
    if (!refs.length) continue;
    out.push({
      provider: github ? "github" : "gitlab",
      url,
      repo: str(github ? repo.full_name : repo.path_with_namespace),
      number: 0,
      title: (message.split("\n")[0] ?? "").slice(0, 200),
      branch: branch.slice(0, 200),
      state: "merged",
      refs,
      commit: true,
    });
  }
  return out;
}

/** The branch name the work page offers: `pl-<id>-` and a few words of the title. */
export function branchFor(id: string, title: string): string {
  const words = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return words ? `pl-${id}-${words}` : `pl-${id}`;
}
