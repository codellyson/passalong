/**
 * Connecting a team's GitHub or GitLab from Settings → Integrations: the calls out to them, and the
 * checks on what comes back. index.ts keeps the rows (0094_code_connection.sql); events, once
 * checked, go through the same handling as a pasted webhook URL.
 *
 * GitHub is a GitHub App. Connect opens its install page; GitHub sends the person back with the
 * installation's id and a code, and the code proves this person can see that installation (so
 * nobody connects somebody else's org by typing its id). GitHub then sends every event, signed with
 * GITHUB_WEBHOOK_SECRET. Passalong never calls GitHub after that.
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

// ---- GitLab ------------------------------------------------------------------------------------

export const gitlabAuthorizeUrl = (env: CodeEnv, redirect: string, state: string) =>
  `${GITLAB_COM}/oauth/authorize?${new URLSearchParams({
    client_id: env.GITLAB_CLIENT_ID ?? "",
    redirect_uri: redirect,
    response_type: "code",
    scope: "api",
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
  const u = await json<{ username?: string }>(await gitlab(host, token, "/user", doFetch));
  return u?.username ? { name: u.username } : null;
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

/** A webhook for merge requests and pipelines on one project; its id, or '' when refused. */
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
        merge_requests_events: true,
        pipeline_events: true,
        push_events: false,
        enable_ssl_verification: true,
      }),
    }),
  );
  return hook?.id ? String(hook.id) : "";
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
