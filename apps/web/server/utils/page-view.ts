// A page seen, told to PostHog from the Worker (apps/api/src/posthog.ts says why, and what goes).
import type { H3Event } from "h3";
import { isJsonHost } from "#api/hosts";
import { type Arrival, type PostHogEnv, pageSeen } from "#api/posthog";
import { isCountedHost, pageShown } from "#shared/page-views";
import { hasSession } from "../../app/utils/session";

type Cloudflare = { env?: PostHogEnv; request?: { cf?: { country?: unknown } } };

/** Whether this deployment counts visits at all, and at this address. */
export const countsViews = (event: H3Event) => {
  const env = (event.context.cloudflare as Cloudflare | undefined)?.env;
  return (
    Boolean(env?.POSTHOG_KEY && env.POSTHOG_HOST) &&
    isCountedHost(getRequestHeader(event, "host") ?? "")
  );
};

/** Count `address` as seen by whoever made this request, off the response path. */
export function countView(event: H3Event, address: string, arrival?: Arrival) {
  const cf = event.context.cloudflare as Cloudflare | undefined;
  if (!cf?.env || !countsViews(event)) return;
  const host = getRequestHeader(event, "host") ?? "";
  // The formatter is the root of a host of its own.
  const at = isJsonHost(host) && address === "/" ? "/json" : address;
  const page = pageShown(at, hasSession(getRequestHeader(event, "cookie")));
  if (!page) return;
  const country = cf.request?.cf?.country;
  event.waitUntil(
    pageSeen(
      cf.env,
      page,
      {
        // Always there on Cloudflare. `nuxt dev` has no edge in front of it to say.
        ip: getRequestHeader(event, "cf-connecting-ip") ?? (import.meta.dev ? "127.0.0.1" : ""),
        agent: getRequestHeader(event, "user-agent") ?? "",
        host,
        ...(typeof country === "string" ? { country } : {}),
      },
      arrival,
    ),
  );
}
