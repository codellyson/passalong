// `www.passalong.dev` is routed so the name resolves, but it does not serve: two hosts minting
// share links for the same work would split one link into two, and a key in the URL makes that
// worse than untidy. The old kreativekorna host is deliberately *not* redirected — links under it
// are already in circulation, so it keeps serving. Plain http on either serving host is sent to
// https on the same host.
//
// This was Hono's first middleware. It has to move out here rather than ride along with the
// mounted app below, because that mount only sees `/v1/*` and two machine routes — a page request
// to www would never reach it.
import { canonicalRedirect, isCopyHost, isSuperadminHost, isViewHost } from "#api/hosts";

/** The scheme the visitor used, as Cloudflare reports it. Undefined when nothing says. */
function visitorScheme(event: Parameters<typeof getRequestHeader>[0]): string | undefined {
  const forwarded = getRequestHeader(event, "x-forwarded-proto");
  if (forwarded) return forwarded.split(",")[0]?.trim();
  try {
    return JSON.parse(getRequestHeader(event, "cf-visitor") ?? "").scheme;
  } catch {
    return undefined;
  }
}

export default defineEventHandler((event) => {
  const to = canonicalRedirect(
    getRequestURL(event).toString(),
    getRequestHeader(event, "host"),
    visitorScheme(event),
  );
  // 308 rather than 301: the method and body survive, so a POST to www is not silently turned
  // into a GET.
  if (to) return sendRedirect(event, to, 308);
  // A header rather than robots.txt: a page a crawler may not fetch can still be listed by its bare
  // address, and the crawler never gets to read that it should not be.
  const host = getRequestHeader(event, "host");
  if (isCopyHost(host) || isSuperadminHost(host) || isViewHost(host))
    setResponseHeader(event, "x-robots-tag", "noindex, nofollow, noarchive");
  // And superadmin is never drawn inside another page, where a click could be steered, or kept. An
  // email's preview is, by superadmin itself.
  if (isSuperadminHost(host)) {
    const framed = /^\/v1\/admin\/(?:week|announcements\/[^/]+)\/preview$/.test(
      getRequestURL(event).pathname,
    );
    setResponseHeader(event, "x-frame-options", framed ? "SAMEORIGIN" : "DENY");
    setResponseHeader(event, "cache-control", "private, no-store");
  }
  // A customer's hub being looked at is kept nowhere either. It frames its own pages, so no DENY.
  if (isViewHost(host)) setResponseHeader(event, "cache-control", "private, no-store");
});
