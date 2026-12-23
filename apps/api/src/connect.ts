/**
 * Connecting a team's GitHub or GitLab from Settings → Integrations: the calls out to them, and the
 * checks on what comes back. index.ts keeps the rows (0094_code_connection.sql); events, once
 * checked, go through the same handling as a pasted webhook URL.
 *
 * GitHub is a GitHub App. Connect opens its install page; GitHub sends the person back with the
 * installation's id and a code, and the code proves this person can see that installation (so
 * nobody connects somebody else's org by typing its id). GitHub then sends every event, signed with
 * GITHUB_WEBHOOK_SECRET. With GITHUB_PRIVATE_KEY set, Passalong can also act as the app on that
 * installation: read a failed run's log, and keep one comment on each linked pull request.
 *
 * GitLab has no app to install, so Passalong adds a webhook to each project picked, with a secret
 * GitLab sends back on every event. gitlab.com connects by signing in (OAuth); a self-managed
 * server by its address and an access token with the `api` scope. Tokens are kept encrypted with
 * CODE_KEY.
 *
 * Imports no sibling, so its tests can import it.
 */

export type CodeEnv = {
  /** The app's URL name: github.com/apps/<slug>. */
  GITHUB_APP_SLUG?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  GITHUB_WEBHOOK_SECRET?: string;
  /** gitlab.com's OAuth application. Self-managed GitLab needs neither. */
  GITLAB_CLIENT_ID?: string;
  GITLAB_CLIENT_SECRET?: string;
  /** Encrypts stored GitLab tokens. Without it GitLab cannot be connected. */
  CODE_KEY?: string;
  /** The GitHub App's private key, as GitHub downloads it (PEM). Without it Passalong cannot act as
      the app: no run logs and no comments on GitHub, and everything else as before. */
  GITHUB_PRIVATE_KEY?: string;
};

type Fetch = typeof fetch;

export const GITLAB_COM = "https://gitlab.com";

export const githubReady = (env: CodeEnv) =>
  Boolean(
    env.GITHUB_APP_SLUG &&
      env.GITHUB_CLIENT_ID &&
      env.GITHUB_CLIENT_SECRET &&
      env.GITHUB_WEBHOOK_SECRET,
  );
export const gitlabReady = (env: CodeEnv) => Boolean(env.CODE_KEY);
export const gitlabComReady = (env: CodeEnv) =>
  Boolean(env.CODE_KEY && env.GITLAB_CLIENT_ID && env.GITLAB_CLIENT_SECRET);

export const randomToken = (bytes = 24) =>
  [...crypto.getRandomValues(new Uint8Array(bytes))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

/** Equal strings, compared without stopping at the first difference. */
export function sameToken(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  if (x.length !== y.length || !x.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

const hex = (buf: ArrayBuffer) =>
  [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

/** GitHub's `X-Hub-Signature-256`: `sha256=` and the HMAC of the exact body. */
export async function githubSigned(secret: string, raw: string, header: string): Promise<boolean> {
  if (!secret || !header.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)));
  return sameToken(`sha256=${mac}`, header);
}

async function aesKey(secret: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt", "decrypt"]);
}
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** A token as stored: `<iv>.<ciphertext>`, both base64. '' stays ''. */
export async function seal(secret: string, text: string): Promise<string> {
  if (!text) return "";
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const out = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await aesKey(secret),
    new TextEncoder().encode(text),
  );
  return `${b64(iv)}.${b64(new Uint8Array(out))}`;
}

export async function unseal(secret: string, sealed: string): Promise<string> {
  if (!sealed) return "";
  const [iv, data] = sealed.split(".");
  const out = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: unb64(iv ?? "") },
    await aesKey(secret),
    unb64(data ?? ""),
  );
  return new TextDecoder().decode(out);
}

/** A GitLab server's address as typed: https only, its origin only. '' when it is not one. */
export function cleanHost(input: string): string {
  try {
    const u = new URL(
      /^https?:\/\//i.test(input.trim()) ? input.trim() : `https://${input.trim()}`,
    );
    if (u.protocol !== "https:" || !u.hostname.includes(".")) return "";
    return u.origin;
  } catch {
    return "";
  }
}

const json = async <T>(r: Response): Promise<T | null> =>
  r.ok ? ((await r.json().catch(() => null)) as T | null) : null;

// ---- GitHub ------------------------------------------------------------------------------------

export const githubInstallUrl = (env: CodeEnv, state: string) =>
  `https://github.com/apps/${env.GITHUB_APP_SLUG}/installations/new?state=${encodeURIComponent(state)}`;

/**
 * GitHub's sign-in for the Passalong app. It comes back to the app's callback URL with a code; a
 * person who has signed in before is sent straight back.
 */
export const githubSignInUrl = (env: CodeEnv, state: string) =>
  `https://github.com/login/oauth/authorize?${new URLSearchParams({
    client_id: env.GITHUB_CLIENT_ID ?? "",
    state,
  })}`;

export interface GithubInstallation {
  id: string;
  name: string;
  selection: string;
  manage_url: string;
}

/**
 * The Passalong app's installations the person coming back can see: the code from the redirect
 * becomes their token, and GitHub lists only what they have access to. Null when GitHub refuses.
 */
export async function githubInstallations(
  env: CodeEnv,
  code: string,
  doFetch: Fetch = fetch,
): Promise<GithubInstallation[] | null> {
  const token = await json<{ access_token?: string }>(
    await doFetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify({
        client_id: env.GITHUB_CLIENT_ID,
        client_secret: env.GITHUB_CLIENT_SECRET,
        code,
      }),
    }),
  );
  if (!token?.access_token) return null;
  const list = await json<{
    installations?: {
      id: number;
      account?: { login?: string };
      repository_selection?: string;
      html_url?: string;
    }[];
  }>(
    await doFetch("https://api.github.com/user/installations?per_page=100", {
      headers: {
        authorization: `Bearer ${token.access_token}`,
        accept: "application/vnd.github+json",
        "user-agent": "Passalong",
      },
    }),
  );
  if (!list?.installations) return null;
  return list.installations.map((i) => ({
    id: String(i.id),
    name: i.account?.login ?? "",
    selection: i.repository_selection ?? "",
    manage_url: i.html_url ?? "",
  }));
}

/** Who signed in through the app's sign-in: GitHub's numeric id and login. Null when refused. */
export async function githubUser(
  env: CodeEnv,
  code: string,
  doFetch: Fetch = fetch,
): Promise<{ id: string; login: string } | null> {
  const token = await json<{ access_token?: string }>(
    await doFetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify({
        client_id: env.GITHUB_CLIENT_ID,
        client_secret: env.GITHUB_CLIENT_SECRET,
        code,
      }),
    }),
  );
  if (!token?.access_token) return null;
  const u = await json<{ id?: number; login?: string }>(
    await github(token.access_token, "/user", doFetch),
  );
  return u?.id && u.login ? { id: String(u.id), login: u.login } : null;
}

// ---- Acting as the GitHub App ----------------------------------------------------------------

const b64url = (b: Uint8Array | string) =>
  btoa(typeof b === "string" ? b : String.fromCharCode(...b))
    .replace(/=+$/, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");

/** The key's DER as PKCS#8, which WebCrypto reads. GitHub hands out PKCS#1 ("RSA PRIVATE KEY"). */
export function pkcs8(pem: string): Uint8Array<ArrayBuffer> {
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\s/g, "")), (ch) =>
    ch.charCodeAt(0),
  );
  if (!pem.includes("RSA PRIVATE KEY")) return der;
  const len = (n: number) => (n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255]);
  const head = [0x02, 0x01, 0x00]; // version 0
  const algo = [
    0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00,
  ];
  const octets = [0x04, ...len(der.length)];
  const inner = head.length + algo.length + octets.length + der.length;
  const out = new Uint8Array([
    0x30,
    ...len(inner),
    ...head,
    ...algo,
    ...octets,
    ...new Array(der.length),
  ]);
  out.set(der, out.length - der.length);
  return out;
}

/** A ten-minute token that says "I am the app", signed with its private key (RS256). */
export async function githubAppJwt(clientId: string, pem: string, at = Date.now()) {
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pkcs8(pem),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const s = Math.floor(at / 1000);
  // A minute back, for a clock a little ahead of GitHub's.
  const data = `${b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64url(
    JSON.stringify({ iat: s - 60, exp: s + 540, iss: clientId }),
  )}`;
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(data));
  return `${data}.${b64url(new Uint8Array(sig))}`;
}

// shortcut: kept per Worker isolate, so a cold isolate asks GitHub again; fine at a few events a
// minute, move to D1 or KV if GitHub's rate limit on token creation is ever reached.
const appTokens = new Map<string, { token: string; until: number }>();

/** A token for one installation, good for an hour; '' when the app can't act (no key, or refused). */
export async function githubAppToken(
  env: CodeEnv,
  installation: string,
  doFetch: Fetch = fetch,
): Promise<string> {
  const hit = appTokens.get(installation);
  if (hit && hit.until - Date.now() > 5 * 60_000) return hit.token;
  if (!env.GITHUB_PRIVATE_KEY || !env.GITHUB_CLIENT_ID || !installation) return "";
  const jwt = await githubAppJwt(env.GITHUB_CLIENT_ID, env.GITHUB_PRIVATE_KEY);
  const r = await json<{ token?: string; expires_at?: string }>(
    await github(
      jwt,
      `/app/installations/${encodeURIComponent(installation)}/access_tokens`,
      doFetch,
      {
        method: "POST",
      },
    ),
  );
  if (!r?.token) return "";
  appTokens.set(installation, {
    token: r.token,
    until: Date.parse(r.expires_at ?? "") || Date.now() + 3_600_000,
  });
  return r.token;
}

const github = (token: string, path: string, doFetch: Fetch, init: RequestInit = {}) =>
  doFetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/vnd.github+json",
      "content-type": "application/json",
      "user-agent": "Passalong",
    },
  });

// ---- What a failed run printed -----------------------------------------------------------------

export interface RunLog {
  job: string;
  /** The step that failed (GitHub); '' when it does not say, and always on GitLab. */
  step: string;
  /** The last LOG_LINES lines, colour codes taken out. */
  text: string;
  url: string;
}

const LOG_LINES = 150;
const tail = (s: string) =>
  s
    .replace(/\x1b\[[0-9;]*[A-Za-z]/g, "")
    .replace(/\r/g, "")
    .trimEnd()
    .split("\n")
    .slice(-LOG_LINES)
    .join("\n");

/** The first failed job of a GitHub run, and the end of its log. Null when there is none to read. */
export async function githubRunLog(
  token: string,
  repo: string,
  run: string,
  doFetch: Fetch = fetch,
): Promise<RunLog | null> {
  const list = await json<{
    jobs?: {
      id: number;
      name: string;
      conclusion: string | null;
      html_url?: string;
      steps?: { name: string; conclusion: string | null }[];
    }[];
  }>(
    await github(
      token,
      `/repos/${repo}/actions/runs/${run}/jobs?filter=latest&per_page=100`,
      doFetch,
    ),
  );
  const job = list?.jobs?.find((j) => j.conclusion === "failure" || j.conclusion === "timed_out");
  if (!job) return null;
  // GitHub answers with a redirect to a short-lived download, which must not get the token.
  const r = await github(token, `/repos/${repo}/actions/jobs/${job.id}/logs`, doFetch, {
    redirect: "manual",
  });
  const where = r.headers.get("location");
  const log = where ? await doFetch(where) : r;
  if (!log.ok) return null;
  return {
    job: job.name,
    step: job.steps?.find((x) => x.conclusion === "failure")?.name ?? "",
    text: tail(await log.text()),
    url: job.html_url ?? "",
  };
}

/** The first failed job of a GitLab pipeline, and the end of its trace. */
export async function gitlabPipelineLog(
  host: string,
  token: string,
  project: string,
  pipeline: string,
  doFetch: Fetch = fetch,
): Promise<RunLog | null> {
  const p = encodeURIComponent(project);
  const jobs = await json<{ id: number; name: string; stage?: string; web_url?: string }[]>(
    await gitlab(
      host,
      token,
      `/projects/${p}/pipelines/${pipeline}/jobs?scope[]=failed&per_page=100`,
      doFetch,
    ),
  );
  const job = jobs?.[0];
  if (!job) return null;
  const r = await gitlab(host, token, `/projects/${p}/jobs/${job.id}/trace`, doFetch);
  if (!r.ok) return null;
  return {
    job: job.name,
    step: "",
    text: tail(await r.text()),
    url: job.web_url ?? "",
  };
}

/** A GitHub review's line comments, read as the app. [] when there are none or it can't. */
export async function githubReviewComments(
  token: string,
  repo: string,
  number: number,
  review: string,
  doFetch: Fetch = fetch,
): Promise<{ path: string; line: string; text: string }[]> {
  const list = await json<{ path?: string; line?: number | null; body?: string }[]>(
    await github(
      token,
      `/repos/${repo}/pulls/${number}/reviews/${review}/comments?per_page=50`,
      doFetch,
    ),
  );
  return (list ?? []).map((x) => ({
    path: x.path ?? "",
    line: x.line ? String(x.line) : "",
    text: (x.body ?? "").slice(0, 2000),
  }));
}

// ---- One comment on each linked change ---------------------------------------------------------

/**
 * Write Passalong's comment on a pull request, or edit it when `comment` is its id. Returns the
 * comment's id, or '' when GitHub refused (often: the installer has not granted pull_requests:
 * write yet). A comment somebody deleted is written again.
 */
export async function githubComment(
  token: string,
  repo: string,
  number: number,
  body: string,
  comment: string,
  doFetch: Fetch = fetch,
): Promise<string> {
  const send = JSON.stringify({ body });
  if (comment) {
    const r = await github(token, `/repos/${repo}/issues/comments/${comment}`, doFetch, {
      method: "PATCH",
      body: send,
    });
    if (r.ok) return comment;
    if (r.status !== 404) return "";
  }
  const made = await json<{ id?: number }>(
    await github(token, `/repos/${repo}/issues/${number}/comments`, doFetch, {
      method: "POST",
      body: send,
    }),
  );
  return made?.id ? String(made.id) : "";
}

/**
 * A merge request's size, for its hover card: GitLab's hook does not say, so its diffs are read and
 * their lines counted. shortcut: lines are counted on the first 100 files only; a larger merge
 * request shows those, which is enough to say it is large.
 */
export async function gitlabStats(
  host: string,
  token: string,
  project: string,
  iid: number,
  doFetch: Fetch = fetch,
): Promise<{ additions: number; deletions: number; files: number } | null> {
  const r = await gitlab(
    host,
    token,
    `/projects/${encodeURIComponent(project)}/merge_requests/${iid}/diffs?per_page=100`,
    doFetch,
  );
  if (!r.ok) return null;
  const diffs = await json<{ diff?: string }[]>(r);
  if (!Array.isArray(diffs)) return null;
  let additions = 0;
  let deletions = 0;
  for (const d of diffs)
    for (const line of (d.diff ?? "").split("\n")) {
      if (line.startsWith("+") && !line.startsWith("+++")) additions++;
      else if (line.startsWith("-") && !line.startsWith("---")) deletions++;
    }
  return { additions, deletions, files: Number(r.headers.get("x-total")) || diffs.length };
}

/** The same on a GitLab merge request, as a note written by whoever connected. */
export async function gitlabComment(
  host: string,
  token: string,
  project: string,
  iid: number,
  body: string,
  note: string,
  doFetch: Fetch = fetch,
): Promise<string> {
  const base = `/projects/${encodeURIComponent(project)}/merge_requests/${iid}/notes`;
  const send = JSON.stringify({ body });
  if (note) {
    const r = await gitlab(host, token, `${base}/${note}`, doFetch, { method: "PUT", body: send });
    if (r.ok) return note;
    if (r.status !== 404) return "";
  }
  const made = await json<{ id?: number }>(
    await gitlab(host, token, base, doFetch, { method: "POST", body: send }),
  );
  return made?.id ? String(made.id) : "";
}

// ---- GitLab ------------------------------------------------------------------------------------

/** gitlab.com's sign-in. `api` to connect; `read_user` only to link who someone is there. */
export const gitlabAuthorizeUrl = (env: CodeEnv, redirect: string, state: string, scope = "api") =>
  `${GITLAB_COM}/oauth/authorize?${new URLSearchParams({
    client_id: env.GITLAB_CLIENT_ID ?? "",
    redirect_uri: redirect,
    response_type: "code",
    scope,
    state,
  })}`;

export interface GitlabTokens {
  token: string;
  refresh: string;
  /** ISO time it stops working; '' for an access token that does not say. */
  expires: string;
}

/** A sign-in code, or a refresh token, swapped at gitlab.com for an access token. */
export async function gitlabToken(
  env: CodeEnv,
  grant: { code: string; redirect: string } | { refresh: string },
  at: string,
  doFetch: Fetch = fetch,
): Promise<GitlabTokens | null> {
  const body = new URLSearchParams({
    client_id: env.GITLAB_CLIENT_ID ?? "",
    client_secret: env.GITLAB_CLIENT_SECRET ?? "",
    ...("code" in grant
      ? { grant_type: "authorization_code", code: grant.code, redirect_uri: grant.redirect }
      : { grant_type: "refresh_token", refresh_token: grant.refresh }),
  });
  const r = await json<{ access_token?: string; refresh_token?: string; expires_in?: number }>(
    await doFetch(`${GITLAB_COM}/oauth/token`, { method: "POST", body }),
  );
  if (!r?.access_token) return null;
  return {
    token: r.access_token,
    refresh: r.refresh_token ?? "",
    expires: r.expires_in ? new Date(Date.parse(at) + r.expires_in * 1000).toISOString() : "",
  };
}

const gitlab = (
  host: string,
  token: string,
  path: string,
  doFetch: Fetch,
  init: RequestInit = {},
) =>
  doFetch(`${host}/api/v4${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      ...(init.headers as Record<string, string> | undefined),
    },
  });

/** Who the token is, or null when GitLab refuses it. */
export async function gitlabUser(host: string, token: string, doFetch: Fetch = fetch) {
  const u = await json<{ id?: number; username?: string }>(
    await gitlab(host, token, "/user", doFetch),
  );
  return u?.username ? { name: u.username, id: String(u.id ?? "") } : null;
}

/** A GitLab user by username, through a token that can see them; null when there is none. */
export async function gitlabUserNamed(
  host: string,
  token: string,
  username: string,
  doFetch: Fetch = fetch,
): Promise<{ id: string; login: string } | null> {
  const list = await json<{ id: number; username: string }[]>(
    await gitlab(host, token, `/users?${new URLSearchParams({ username })}`, doFetch),
  );
  const u = list?.find((x) => x.username.toLowerCase() === username.toLowerCase());
  return u ? { id: String(u.id), login: u.username } : null;
}

/** Projects this person can add a webhook to (Maintainer or above), matching `search`. */
export async function gitlabProjects(
  host: string,
  token: string,
  search: string,
  doFetch: Fetch = fetch,
): Promise<{ id: string; path: string }[] | null> {
  const q = new URLSearchParams({
    membership: "true",
    min_access_level: "40",
    per_page: "50",
    order_by: "last_activity_at",
    simple: "true",
    ...(search ? { search } : {}),
  });
  const list = await json<{ id: number; path_with_namespace: string }[]>(
    await gitlab(host, token, `/projects?${q}`, doFetch),
  );
  return list ? list.map((p) => ({ id: String(p.id), path: p.path_with_namespace })) : null;
}

// ---- Changes from before they could be read ----------------------------------------------------

/** A pull or merge request read from a search rather than a webhook. */
export interface PastChange {
  url: string;
  repo: string;
  number: number;
  title: string;
  text: string;
  branch: string;
  state: "open" | "merged" | "closed";
  who: string;
  opened: string;
  updated: string;
}

/**
 * Pull requests saying "passalong" on one GitHub org or user, updated since `since` (a date). Null
 * when GitHub refuses. A search does not give the branch; a branch naming work always linked.
 * shortcut: the 100 most recent, page through them if a window ever holds more.
 */
export async function githubPast(
  token: string,
  owner: string,
  since: string,
  doFetch: Fetch = fetch,
): Promise<PastChange[] | null> {
  const q = new URLSearchParams({
    q: `passalong is:pr user:${owner} updated:>=${since}`,
    sort: "updated",
    per_page: "100",
  });
  const r = await json<{
    items?: {
      html_url: string;
      repository_url: string;
      number: number;
      title: string;
      body: string | null;
      state: string;
      pull_request?: { merged_at?: string | null };
      user?: { login?: string } | null;
      created_at: string;
      updated_at: string;
    }[];
  }>(await github(token, `/search/issues?${q}`, doFetch));
  return (
    r?.items?.map((p) => ({
      url: p.html_url,
      repo: p.repository_url.split("/").slice(-2).join("/"),
      number: p.number,
      title: p.title.slice(0, 200),
      text: p.body ?? "",
      branch: "",
      state: p.pull_request?.merged_at ? "merged" : p.state === "closed" ? "closed" : "open",
      who: p.user?.login ?? "",
      opened: p.created_at,
      updated: p.updated_at,
    })) ?? null
  );
}

/** A merge request as GitLab's API gives it. */
interface GitlabChange {
  web_url: string;
  iid: number;
  title: string;
  description: string | null;
  source_branch: string;
  state: string;
  author?: { username?: string } | null;
  created_at: string;
  updated_at: string;
}

const gitlabRead = (m: GitlabChange, repo: string): PastChange => ({
  url: m.web_url,
  repo,
  number: m.iid,
  title: m.title.slice(0, 200),
  text: m.description ?? "",
  branch: m.source_branch.slice(0, 200),
  state: m.state === "merged" ? "merged" : m.state === "closed" ? "closed" : "open",
  who: m.author?.username ?? "",
  opened: m.created_at,
  updated: m.updated_at,
});

/** The same for one GitLab project's merge requests. */
export async function gitlabPast(
  host: string,
  token: string,
  project: string,
  path: string,
  since: string,
  doFetch: Fetch = fetch,
): Promise<PastChange[] | null> {
  const q = new URLSearchParams({
    scope: "all",
    state: "all",
    search: "passalong",
    in: "title,description",
    updated_after: since,
    per_page: "100",
  });
  const list = await json<GitlabChange[]>(
    await gitlab(
      host,
      token,
      `/projects/${encodeURIComponent(project)}/merge_requests?${q}`,
      doFetch,
    ),
  );
  return list?.map((m) => gitlabRead(m, path)) ?? null;
}

/** A pull or merge request's address, taken apart; null for any other text. */
export function changeAt(text: string) {
  const m =
    /^(https:\/\/github\.com)\/([^/\s]+\/[^/\s]+)\/pull\/(\d+)(?:[/?#]\S*)?$/i.exec(text.trim()) ??
    /^(https:\/\/[^/\s]+)\/(\S+?)\/-\/merge_requests\/(\d+)(?:[/?#]\S*)?$/i.exec(text.trim());
  if (!m) return null;
  const host = (m[1] ?? "").toLowerCase();
  const github = host === "https://github.com";
  const repo = m[2] ?? "";
  return {
    provider: github ? ("github" as const) : ("gitlab" as const),
    host,
    repo,
    number: Number(m[3]),
    url: `${host}/${repo}/${github ? "pull" : "-/merge_requests"}/${m[3]}`,
  };
}

/** Every change linked anywhere in a hand-in, each once, five at most. */
export function changesIn(text: string) {
  const found = new Map<string, NonNullable<ReturnType<typeof changeAt>>>();
  for (const link of text.match(/https:\/\/[^\s<>()[\]"'`]+/g) ?? []) {
    const to = changeAt(link.replace(/[.,;:!?]+$/, ""));
    if (to) found.set(to.url.toLowerCase(), to);
  }
  return [...found.values()].slice(0, 5);
}

/** One pull request as it is now. Null when GitHub refuses. */
export async function githubChange(
  token: string,
  repo: string,
  number: number,
  doFetch: Fetch = fetch,
): Promise<PastChange | null> {
  const p = await json<{
    html_url: string;
    title: string;
    body: string | null;
    state: string;
    merged_at?: string | null;
    head: { ref: string };
    user?: { login?: string } | null;
    created_at: string;
    updated_at: string;
  }>(await github(token, `/repos/${repo}/pulls/${number}`, doFetch));
  return (
    p && {
      url: p.html_url,
      repo,
      number,
      title: p.title.slice(0, 200),
      text: p.body ?? "",
      branch: p.head.ref.slice(0, 200),
      state: p.merged_at ? "merged" : p.state === "closed" ? "closed" : "open",
      who: p.user?.login ?? "",
      opened: p.created_at,
      updated: p.updated_at,
    }
  );
}

/** One merge request as it is now. Null when GitLab refuses. */
export async function gitlabChange(
  host: string,
  token: string,
  repo: string,
  number: number,
  doFetch: Fetch = fetch,
): Promise<PastChange | null> {
  const m = await json<GitlabChange>(
    await gitlab(
      host,
      token,
      `/projects/${encodeURIComponent(repo)}/merge_requests/${number}`,
      doFetch,
    ),
  );
  return m && gitlabRead(m, repo);
}

/**
 * The events every Passalong webhook on GitLab asks for. Raise GITLAB_HOOK_VERSION with any change:
 * hooks made under an older one are updated in place (`gitlabEditHook`) by the hourly sweep.
 */
export const GITLAB_HOOK_EVENTS = {
  merge_requests_events: true,
  pipeline_events: true,
  push_events: true,
  // Line comments on merge requests, for review feedback (CODE-NEXT.md item 4).
  note_events: true,
};
export const GITLAB_HOOK_VERSION = 2;

/** A webhook for merge requests, pipelines and pushes on one project; its id, or '' when refused. */
export async function gitlabAddHook(
  host: string,
  token: string,
  project: string,
  url: string,
  secret: string,
  doFetch: Fetch = fetch,
): Promise<string> {
  const hook = await json<{ id?: number }>(
    await gitlab(host, token, `/projects/${encodeURIComponent(project)}/hooks`, doFetch, {
      method: "POST",
      body: JSON.stringify({
        url,
        token: secret,
        ...GITLAB_HOOK_EVENTS,
        enable_ssl_verification: true,
      }),
    }),
  );
  return hook?.id ? String(hook.id) : "";
}

/** Give an existing webhook today's events, keeping the address GitLab has for it, and its secret. */
export async function gitlabEditHook(
  host: string,
  token: string,
  project: string,
  hook: string,
  secret: string,
  doFetch: Fetch = fetch,
): Promise<boolean> {
  const path = `/projects/${encodeURIComponent(project)}/hooks/${encodeURIComponent(hook)}`;
  const now = await json<{ url?: string }>(await gitlab(host, token, path, doFetch));
  if (!now?.url) return false;
  const r = await gitlab(host, token, path, doFetch, {
    method: "PUT",
    body: JSON.stringify({
      url: now.url,
      token: secret,
      ...GITLAB_HOOK_EVENTS,
      enable_ssl_verification: true,
    }),
  });
  return r.ok;
}

export async function gitlabRemoveHook(
  host: string,
  token: string,
  project: string,
  hook: string,
  doFetch: Fetch = fetch,
): Promise<boolean> {
  const r = await gitlab(
    host,
    token,
    `/projects/${encodeURIComponent(project)}/hooks/${encodeURIComponent(hook)}`,
    doFetch,
    { method: "DELETE" },
  );
  return r.ok || r.status === 404;
}
