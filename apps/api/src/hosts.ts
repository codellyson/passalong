// Which hosts serve, and which only point at one.
//
// `passalong.dev` is canonical. `www.passalong.dev` is routed so the name resolves, but serving it
// would mint a second share link for every piece of work — and a share key lives in the URL, so one link
// becoming two is a real problem rather than an untidy one. `passalong.kreativekorna.com` does
// serve: links under it were handed out before the move and have to keep resolving. It no longer
// *mints* anything, though — `PUBLIC_ORIGIN` names the apex, so a piece of work shared from either host
// gets one link and it is the canonical one. Serving an old link and creating a new one under the
// same name are different jobs, and only the first is worth keeping.
const WWW = "www.passalong.dev";
/** The one origin search engines should know. Public pages name it as their canonical URL. */
export const APEX = "https://passalong.dev";

/** Hosts that serve pages to the public, and so must never answer over plain http. */
const SERVING = new Set(["passalong.dev", "passalong.kreativekorna.com", "json.passalong.dev"]);

const bare = (host: string | undefined) => (host ?? "").split(":")[0] ?? "";

/**
 * Where Passalong is run from: one address per deployment, each beside the site it runs. An address of
 * its own so its sign-in is its own too: the session cookie names no domain, so being signed in to
 * the hub opens nothing here, and nothing that goes wrong on a hub page can act as an admin.
 */
const SUPERADMIN: Record<string, string> = {
  "superadmin.passalong.dev": APEX,
  "superadmin-staging.passalong.dev": "https://staging.passalong.dev",
};
const SUPERADMIN_LOCAL = "superadmin.localhost";

export const isSuperadminHost = (host: string | undefined) => {
  const h = bare(host).toLowerCase();
  return Object.hasOwn(SUPERADMIN, h) || h === SUPERADMIN_LOCAL;
};

/** The superadmin of the deployment `url` is on. A development server has one only at localhost. */
export function superadminOrigin(url: string): string | null {
  const u = new URL(url);
  if (u.hostname === "localhost") return u.origin.replace("//", "//superadmin.");
  if (LOCAL.test(u.hostname)) return null;
  const named = Object.entries(SUPERADMIN).find(([, site]) => site === `https://${u.hostname}`);
  return `https://${named?.[0] ?? "superadmin.passalong.dev"}`;
}

/** The site a superadmin address runs: where a password is reset, and where the hub is. */
export function superadminSite(url: string): string {
  const u = new URL(url);
  return SUPERADMIN[u.hostname] ?? u.origin.replace("//superadmin.", "//");
}

/** Its pages, the theme switch and static files. Any other page belongs to the site. */
const servedOnSuperadmin = (path: string) =>
  /^\/(?:accounts(?:\/[^/]+)?|analytics|subscriptions|teams|plans|email|weekly|news|times|admins|security|activity|theme|health)?$/.test(
    path,
  ) ||
  /^\/(?:v1|_[^/]*|fonts|media)\//.test(path) ||
  /^\/[^/]+\.\w+$/.test(path);

/** What the machine API answers there: signing in and out, who you are, and running Passalong. */
const SUPERADMIN_API =
  /^(?:GET \/(?:health|v1\/me)|POST \/v1\/auth\/(?:login|logout)|[A-Z]+ \/v1\/admin\/.+)$/;

/**
 * Why a call to a superadmin address is refused, or 0 to let it through.
 *
 * A browser's session only, never a token: an admin's agents hold their tokens, and nothing an agent
 * was told should reach everybody's account. And a change must come from one of its own pages. The
 * hub is the same site to a browser, so `SameSite` alone would let a page there send one.
 */
export function superadminRefuses(
  method: string,
  path: string,
  host: string,
  headers: { origin?: string; authorization?: string },
): 0 | 403 | 404 {
  if (headers.authorization || !SUPERADMIN_API.test(`${method} ${path}`)) return 404;
  if (method === "GET" || method === "HEAD") return 0;
  return fromHere(headers.origin, host) ? 0 : 403;
}

function fromHere(origin: string | undefined, host: string): boolean {
  try {
    return new URL(origin ?? "").host === host;
  } catch {
    return false;
  }
}

/**
 * Where an admin looks at a customer's hub (support-view.ts): one address per deployment, holding no
 * sign-in but that look's own. At the site's address it would have taken over the admin's own hub in
 * every open tab.
 */
const VIEW: Record<string, string> = {
  "view.passalong.dev": APEX,
  "view-staging.passalong.dev": "https://staging.passalong.dev",
};
const VIEW_LOCAL = "view.localhost";

export const isViewHost = (host: string | undefined) => {
  const h = bare(host).toLowerCase();
  return Object.hasOwn(VIEW, h) || h === VIEW_LOCAL;
};

/** The address to look from, for the deployment whose superadmin `url` is on. */
export function viewOrigin(url: string): string {
  const u = new URL(url);
  const site = SUPERADMIN[u.hostname];
  const named = Object.entries(VIEW).find(([, s]) => s === site);
  return named ? `https://${named[0]}` : u.origin.replace("//superadmin.", "//view.");
}

function viewSite(url: string): string {
  const u = new URL(url);
  return VIEW[u.hostname] ?? u.origin.replace("//view.", "//");
}

/** Where a look was started, to go back to. */
export const viewSuperadmin = (url: string) => superadminOrigin(viewSite(url)) ?? viewSite(url);

/** The hub, the work it frames, and static files. */
const servedOnView = (path: string) =>
  /^\/(?:hub(?:\/.*)?|w\/[^/]+|theme|health)$/.test(path) ||
  /^\/(?:v1|api|_[^/]*|fonts|media)\//.test(path) ||
  /^\/[^/]+\.\w+$/.test(path);

/** What the hub reads. Named one by one, so a route added later is not open here until it is meant to be. */
const VIEW_READS =
  /^\/v1\/(?:me|view|work|board|needs|log|tasks|working|notifications|events|jobs|projects|product-apps|inbox|topics|requests|chats|teams|tokens|attachments|shots|unfurl|billing|push|inbound|code|compose|oauth\/clients)(?:\/|$)/;
/**
 * Reads that do something, or hand out a credential or a copy of everything. Listing a GitLab's
 * projects renews the team's sign-in there when it has run out, and GitLab takes each renewal once: with
 * the new one not kept, looking would disconnect them.
 */
const NOT_A_READ = /^\/v1\/code\/(?:(?:github|gitlab)\/back|[^/]+\/projects)$|\/agent$/;

/** Why a call to a looking address is refused, or 0. It only reads, whatever its sign-in is. */
export function viewRefuses(
  method: string,
  path: string,
  host: string,
  headers: { origin?: string; authorization?: string },
): 0 | 403 | 404 {
  if (headers.authorization) return 404;
  if (path === "/health" && method === "GET") return 0;
  if (method === "POST" && path === "/v1/view/leave")
    return fromHere(headers.origin, host) ? 0 : 403;
  if (method !== "GET" && method !== "HEAD") return 403;
  return VIEW_READS.test(path) && !NOT_A_READ.test(path) ? 0 : 404;
}

const JSON_HOST = "json.passalong.dev";
const JSON_ORIGIN = `https://${JSON_HOST}`;

/** The JSON formatter's own host, or its development twin. Its root is the formatter. */
export const isJsonHost = (host: string | undefined) =>
  bare(host) === JSON_HOST || bare(host) === "json.localhost";

/**
 * What the formatter's host answers itself: its page, the theme switch and static files. The rest
 * goes to the apex, so the hub and share links stay on one host and a sign-in stays where it was made.
 */
const servedOnJsonHost = (path: string) =>
  path === "/" || path === "/theme" || /^\/(?:_|fonts\/|media\/|[^/]+\.\w+$)/.test(path);

/**
 * Where this request belongs instead, or null to serve it here.
 *
 * Both the Host header and the URL are consulted because neither is present everywhere: Cloudflare
 * delivers a Host header, a synthetic `Request` carries the name only in the URL, and `wrangler
 * dev` rewrites both to localhost — which is why this lives in its own module rather than inline
 * in a middleware no test could reach (`src/index.ts` imports siblings as `./x.js`, which Node's
 * type stripping cannot resolve, so the app itself is not importable from a test).
 *
 * `proto` is the scheme the visitor actually used, as the edge reports it (`x-forwarded-proto`).
 * It is taken from the header and never from the URL: behind the edge the URL's scheme is whatever
 * the runtime reconstructed, and trusting a wrong `http:` there would redirect every request to
 * itself forever. No header, no upgrade.
 */
export function canonicalRedirect(url: string, hostHeader?: string, proto?: string): string | null {
  const u = new URL(url);
  if (bare(hostHeader) === WWW || bare(u.hostname) === WWW)
    return `${APEX}${u.pathname}${u.search}`;
  // Plain http on a serving host is a second copy of every page to a crawler, and a share key sent
  // in the clear to everyone else. Same host, so a legacy link stays on the legacy host.
  const host = bare(hostHeader) || bare(u.hostname);
  if (isSuperadminHost(host)) {
    if (!servedOnSuperadmin(u.pathname))
      return `${superadminSite(`${u.protocol}//${hostHeader || u.host}`)}${u.pathname}${u.search}`;
    if (proto === "http" && Object.hasOwn(SUPERADMIN, host))
      return `https://${host}${u.pathname}${u.search}`;
    return null;
  }
  if (isViewHost(host)) {
    if (u.pathname === "/") return `${u.protocol}//${hostHeader || u.host}/hub`;
    if (!servedOnView(u.pathname))
      return `${viewSite(`${u.protocol}//${hostHeader || u.host}`)}${u.pathname}${u.search}`;
    if (proto === "http" && Object.hasOwn(VIEW, host))
      return `https://${host}${u.pathname}${u.search}`;
    return null;
  }
  // Running Passalong was a page here until 2027-01-01, and alerts already sent still link to it.
  if (u.pathname === "/admin") {
    const to = superadminOrigin(`${u.protocol}//${hostHeader || u.host}`);
    if (to) return `${to}/`;
  }
  if (isJsonHost(host) && !servedOnJsonHost(u.pathname)) {
    if (u.pathname === "/json") return `${host === JSON_HOST ? JSON_ORIGIN : u.origin}/${u.search}`;
    const apex = host === JSON_HOST ? APEX : u.origin.replace("json.", "");
    return `${apex}${u.pathname}${u.search}`;
  }
  // One page, one address for search engines to count.
  if (u.pathname === "/json" && SERVING.has(host)) return `${JSON_ORIGIN}/${u.search}`;
  if (proto === "http" && SERVING.has(host)) return `https://${host}${u.pathname}${u.search}`;
  return null;
}

/**
 * An open copy of the site that is not the site: staging, and the address Cloudflare gives a Worker
 * for checking a deploy. Both serve every public page, so a search engine has to be told to skip them.
 */
export const isCopyHost = (host: string | undefined) =>
  /^(staging\.passalong\.dev|.+\.workers\.dev)$/.test(bare(host).toLowerCase());

/** A development server: loopback, or a name under `.localhost` or `.test`. Never a real host. */
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\]|::1|.+\.localhost|.+\.test)$/;

/** A business's own domain, pointed at its chat page: any host that is neither ours nor a development one. */
export function isBusinessHost(host: string | undefined): boolean {
  const h = bare(host).toLowerCase();
  return (
    h.includes(".") &&
    !LOCAL.test(h) &&
    !/^[\d.]+$/.test(h) &&
    !/(^|\.)(passalong\.dev|kreativekorna\.com|workers\.dev)$/.test(h)
  );
}

/**
 * The origin every link this server mints is written against: share links, invites, screenshots.
 *
 * `PUBLIC_ORIGIN` names the apex so one piece of work has one link whichever production host shared it.
 * But the variable ships in wrangler.jsonc and so reaches `nuxt dev` too, where it made a local
 * server hand out production addresses — a screenshot uploaded to localhost came back as
 * `https://passalong.dev/v1/shots/<id>`, which production has never heard of, and it rendered as a
 * broken image. A request that arrived at a development host gets that host back; every other
 * request gets the apex, exactly as before.
 */
export function mintOrigin(publicOrigin: string | undefined, requestUrl: string): string {
  const here = new URL(requestUrl);
  if (LOCAL.test(here.hostname)) return here.origin;
  return publicOrigin || here.origin;
}
