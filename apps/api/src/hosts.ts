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
