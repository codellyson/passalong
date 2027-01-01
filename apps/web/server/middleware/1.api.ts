// The API Worker, mounted. This is what replaced the HTTP proxy the port ran behind: the Hono app
// from apps/api is imported and handed the request directly, so `/v1/*` costs no extra hop and the
// thirty routes behind it are unchanged — the CLI and the MCP servers cannot tell the difference.
//
// Three surfaces stay with Hono rather than becoming Nuxt routes:
//
//   /v1/*                   the machine API, and the contract released CLIs point at
//   /w/:id/:key.md          a piece of work's raw markdown, which records a pull
//   /w/:id/:key/og.png      the unfurl card; `workers-og` is ~1.7MB of wasm behind a dynamic
//                           import, so every other route would pay for it on a cold start
//   /chat/:slug             a business's chat with a page to itself, and the same page on the
//                           business's own domain, which serves nothing else
//   /health                 what CI waits on after a deploy, on both serving hosts
//
// Everything else — including the work *page* at /w/:id/:key — falls through to Nuxt. The match
// is written out rather than delegated to Hono's own router because a miss must fall through
// here, and handing the request over would instead produce Hono's 404.
import {
  isBusinessHost,
  isSuperadminHost,
  isViewHost,
  superadminRefuses,
  viewRefuses,
} from "#api/hosts";
import api from "#api/index";
import { readOnly } from "#api/support-view";
import { routeOf, SLOW_MS, serverTiming, type Timing, timedDB } from "#api/timing";

const MACHINE_ROUTE = /^\/w\/[^/]+\/[^/]+(?:\.md|\/og\.png)$/;

/**
 * OAuth's own surfaces, which are Hono's too.
 *
 * `/.well-known/*` is where a client looks before it has a credential, and `/oauth/authorize` is
 * where it sends the browser — both answered by the mounted app. `/oauth/consent` is deliberately
 * not here: that one is a page, because approving a grant is something a person reads.
 */
const OAUTH_ROUTE = /^\/(?:\.well-known\/oauth-[a-z-]+(?:\/.*)?|oauth\/authorize)$/;

const CHAT_PAGE = /^\/chat\/[^/]+$/;

export default defineEventHandler(async (event) => {
  const path = event.path.split("?")[0] as string;
  const cf = event.context.cloudflare as
    | {
        env?: Record<string, unknown>;
        context?: ExecutionContext;
        request?: { cf?: unknown };
      }
    | undefined;
  const host = (getRequestHeader(event, "host") ?? "").split(":")[0]!.toLowerCase();
  const business = Boolean(cf?.env?.CHAT_DOMAIN_TARGET) && isBusinessHost(host);
  if (business && (path !== "/" || getRequestHeader(event, "x-forwarded-proto") === "http"))
    return sendRedirect(event, `https://${host}/`, 302);
  if (
    !business &&
    path !== "/health" &&
    !path.startsWith("/v1/") &&
    !MACHINE_ROUTE.test(path) &&
    !CHAT_PAGE.test(path) &&
    !OAUTH_ROUTE.test(path)
  ) {
    return;
  }

  // Superadmin's address answers its own few calls, from its own pages, to a signed-in browser.
  if (isSuperadminHost(host)) {
    const refused = superadminRefuses(event.method, path, getRequestHeader(event, "host") ?? "", {
      origin: getRequestHeader(event, "origin"),
      authorization: getRequestHeader(event, "authorization"),
    });
    if (refused) {
      setResponseStatus(event, refused);
      return {
        message: refused === 404 ? "Not found." : "That has to come from superadmin's own pages.",
      };
    }
  }

  // And a customer's hub being looked at answers reads, whatever the page asks for.
  const looking = isViewHost(host);
  if (looking) {
    const refused = viewRefuses(event.method, path, getRequestHeader(event, "host") ?? "", {
      origin: getRequestHeader(event, "origin"),
      authorization: getRequestHeader(event, "authorization"),
    });
    if (refused) {
      setResponseStatus(event, refused);
      return {
        message:
          refused === 403
            ? "You're only looking, so nothing was changed."
            : "This can't be seen while viewing somebody's hub.",
      };
    }
  }

  // Timed, with this request's database counted (#api/timing): every answer says what it cost in
  // `Server-Timing`, and a slow one is logged by route, so a slow hub can be traced to a request.
  const timing: Timing = { queries: 0, db: 0 };
  const env = { ...(cf?.env ?? {}) };
  if (env.DB && typeof env.DB === "object") env.DB = timedDB(env.DB, timing);
  // Opening and leaving keep a record of their own; everything between them only reads.
  if (
    looking &&
    env.DB &&
    typeof env.DB === "object" &&
    !/^\/v1\/view\/(?:enter|leave)$/.test(path)
  )
    env.DB = readOnly(env.DB);
  // The request made below loses Cloudflare's `cf`, which is where the visitor is (chat.ts).
  env.VISITOR = cf?.request?.cf;
  const request = business
    ? new Request(new URL(`/chat-domain/${host}`, getRequestURL(event)), {
        headers: getHeaders(event) as Record<string, string>,
      })
    : toWebRequest(event);
  const start = performance.now();
  const res = await api.fetch(request, env, cf?.context);
  const total = performance.now() - start;
  if (total >= SLOW_MS)
    console.log(
      JSON.stringify({
        slow: `${event.method} ${routeOf(path)}`,
        status: res.status,
        ms: Math.round(total),
        db_ms: Math.round(timing.db),
        queries: timing.queries,
      }),
    );
  // A switch of protocols carries no headers of ours; every other answer gets the timing.
  if (res.status === 101) return res;
  const timed = new Response(res.body, res);
  timed.headers.append("server-timing", serverTiming(total, timing));
  return timed;
});
