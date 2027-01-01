// Visits and the few steps that matter, sent to PostHog from the Worker rather than the browser.
//
// PostHog's own script would have been the wrong shape here, for the reasons analytics.ts gives: it
// reports the page's address, and ours carry share keys, invite codes and reset codes; the hub shows
// customers' names and messages, which its autocapture reads; and the blog, the guides and every
// share page run no script at all. Sending from here keeps all of that as it is, sets no cookie, and
// means what leaves is exactly what this file writes.
//
// Two kinds of event, and nothing else can be sent from here:
//
//   $pageview   a page's pattern (`/hub/w/:id`), never its address: apps/web/shared/page-views.ts
//               is the list of pages that are counted, and an address not on it is not sent.
//   a step      one of STEPS, with the fixed words in StepProps and the account as an opaque code.
//
// Visitors are counted in PostHog's cookieless mode: it turns the day, the IP address, the browser's
// user agent and our host into a code that changes every day, and deletes the address and the user
// agent before storing anything. So both are sent, and the privacy page says so. The project must
// have "Cookieless tracking" on, or PostHog drops every one of these events without an error.
// The fields are the ones PostHog asks a server relaying browser traffic for:
// github.com/PostHog/posthog …/references/fixing-cookieless-warnings.md.
//
// Imports no sibling, so the web app can alias it and the tests can run it under Node.

export type PostHogEnv = {
  /** The project key (`phc_…`), which PostHog makes public by design. Never a personal key. */
  POSTHOG_KEY?: string;
  /** Where that project lives: https://us.i.posthog.com or https://eu.i.posthog.com. */
  POSTHOG_HOST?: string;
  ENVIRONMENT?: string;
};

/** Every step that is counted. Adding one, or a prop, means reading the privacy page again. */
export type Step =
  | "signed_up"
  | "app_added"
  | "website_chat_added"
  | "agent_connected"
  | "work_finished";

/** Fixed words only, so nothing a person typed has a field to travel in. */
export type StepProps = {
  /** Whose act it was: a person's in the hub (approving an agent's work included), an agent's, or a merged change. */
  by?: "person" | "agent" | "code";
  /** How the agent was connected: a connector such as Claude or ChatGPT, or the CLI on a computer. */
  from?: "connector" | "computer";
};

/** What is known of the browser that asked. Without all three there is no visitor to count. */
export type Browser = { ip: string; agent: string; host: string; country?: string };

type Props = Record<string, string | boolean>;

/** PostHog's fixed id for a cookieless event; it replaces it with the day's code. */
const COOKIELESS = "$posthog_cookieless";

/** In this order: most of them also say Chrome, and nearly all of them say Safari. */
const BROWSERS: [RegExp, string][] = [
  [/Edg(e|A|iOS)?\//, "Microsoft Edge"],
  [/OPR\/|OPT\//, "Opera"],
  [/SamsungBrowser/, "Samsung Internet"],
  [/Firefox\/|FxiOS/, "Firefox"],
  [/CriOS/, "Chrome iOS"],
  [/Chrome\//, "Chrome"],
  [/Mobile.*Safari\//, "Mobile Safari"],
  [/Safari\//, "Safari"],
];
const SYSTEMS: [RegExp, string][] = [
  [/iPhone|iPad/, "iOS"],
  [/Android/, "Android"],
  [/Windows/, "Windows"],
  [/Macintosh/, "Mac OS X"],
  [/CrOS/, "Chrome OS"],
  [/Linux/, "Linux"],
];

const named = (list: [RegExp, string][], agent: string) => list.find(([is]) => is.test(agent))?.[1];

const deviceType = (agent: string) =>
  /iPad/.test(agent) || (/Android/.test(agent) && !/Mobile/.test(agent))
    ? "Tablet"
    : /iPhone|Mobile/.test(agent)
      ? "Mobile"
      : "Desktop";

/** Programs that fetch pages. A page with no script cannot tell them by what they run. */
const ROBOT =
  /bot|crawl|spider|slurp|preview|fetch|monitor|lighthouse|headless|facebookexternalhit|https?:/i;

/** A browser's user agent, and not one of the programs that borrow the first half of it. */
export const isPerson = (agent: string) => /^Mozilla\/5\.0 \(/.test(agent) && !ROBOT.test(agent);

/** A host as it may be reported: lower case, and without the port a development server carries. */
const hostOf = (host: string) => host.toLowerCase().replace(/:\d+$/, "");

/** What every cookieless event carries about the browser it came from. */
function visitor(b: Browser): Props {
  const browser = named(BROWSERS, b.agent);
  const os = named(SYSTEMS, b.agent);
  const country = /^[A-Z]{2}$/.test(b.country ?? "") && b.country !== "XX" ? b.country : "";
  return {
    $cookieless_mode: true,
    $ip: b.ip,
    $raw_user_agent: b.agent,
    $host: hostOf(b.host),
    $device_type: deviceType(b.agent),
    ...(browser ? { $browser: browser } : {}),
    ...(os ? { $os: os } : {}),
    // Cloudflare's word for it. PostHog cannot look it up: the address is gone before it would.
    ...(country ? { $geoip_country_code: country } : {}),
  };
}

async function send(
  env: PostHogEnv,
  event: string,
  distinct_id: string,
  properties: Props,
  fetchImpl: typeof fetch,
): Promise<void> {
  if (!env.POSTHOG_KEY || !env.POSTHOG_HOST) return; // unset in dev, on staging, and for anyone else
  try {
    const res = await fetchImpl(`${env.POSTHOG_HOST.replace(/\/+$/, "")}/i/v0/e/`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        api_key: env.POSTHOG_KEY,
        event,
        distinct_id,
        timestamp: new Date().toISOString(),
        properties: {
          ...properties,
          $lib: "passalong-worker",
          environment: env.ENVIRONMENT || "development",
          // No profile is made of anybody, and no place is worked out from the Worker's own address.
          $process_person_profile: false,
          $geoip_disable: true,
        },
      }),
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) console.error("posthog rejected", event, res.status);
  } catch (e) {
    console.error("posthog", event, (e as Error).message);
  }
}

/** Where a visit came from, as `arrivedFrom` and `campaignOf` read it. Never a whole address. */
export type Arrival = {
  /** The other site's host, or "" for somebody who typed the address or whose browser kept it back. */
  from: string;
  campaign: { utm_source?: string; utm_medium?: string; utm_campaign?: string };
};

/** The site a visitor came from: its host alone, since the rest of an address can name anything. */
export function arrivedFrom(referer: string | undefined, host: string): string {
  try {
    const from = new URL(referer ?? "");
    if (!/^https?:$/.test(from.protocol)) return "";
    return from.hostname === hostOf(host) ? "" : from.hostname;
  } catch {
    return "";
  }
}

/** The three campaign tags, and only as the short words a campaign is named with: no `@`, no spaces. */
export function campaignOf(query: URLSearchParams): Arrival["campaign"] {
  const campaign: Arrival["campaign"] = {};
  for (const tag of ["utm_source", "utm_medium", "utm_campaign"] as const) {
    const value = query.get(tag) ?? "";
    if (/^[a-z0-9][\w.-]{0,63}$/i.test(value)) campaign[tag] = value;
  }
  return campaign;
}

/**
 * One page seen. `page` is a pattern from `pageOf()` in apps/web/shared/page-views.ts. `arrival` is for a page
 * loaded whole; moving inside the app has none.
 */
export async function pageSeen(
  env: PostHogEnv,
  page: string,
  browser: Browser,
  arrival?: Arrival,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  if (!browser.ip || !browser.host || !isPerson(browser.agent)) return;
  await send(
    env,
    "$pageview",
    COOKIELESS,
    {
      ...visitor(browser),
      $pathname: page,
      $current_url: `https://${hostOf(browser.host)}${page}`,
      ...(arrival
        ? {
            // PostHog's own word for a visit from nowhere.
            $referrer: arrival.from ? `https://${arrival.from}/` : "$direct",
            $referring_domain: arrival.from || "$direct",
            ...arrival.campaign,
          }
        : {}),
    },
    fetchImpl,
  );
}

/** An account as PostHog knows it: the same code every time, and nothing in it to read back. */
export async function accountCode(account: string): Promise<string> {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`posthog:${account}`),
  );
  return [...new Uint8Array(bytes).subarray(0, 10)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * One step taken. From a browser it is counted as that day's visitor, so a visit can be followed to
 * the sign-up it led to; from an agent or a merge there is no visitor, so it goes under the account's
 * code. Both carry the code, which is what follows one account from sign-up to finished work.
 */
export async function stepTaken(
  env: PostHogEnv,
  step: Step,
  account: string,
  props: StepProps = {},
  browser?: Browser,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  if (!env.POSTHOG_KEY || !env.POSTHOG_HOST) return;
  const code = await accountCode(account);
  const seen = browser?.ip && browser.host && isPerson(browser.agent) ? browser : undefined;
  await send(
    env,
    step,
    seen ? COOKIELESS : code,
    { ...(seen ? visitor(seen) : {}), ...props, account: code },
    fetchImpl,
  );
}

/** What `reportStep` needs of a Hono context, whichever file's it is. */
type Asked = {
  env: PostHogEnv & { VISITOR?: unknown };
  req: { url: string; header(name: string): string | undefined };
  executionCtx: { waitUntil(p: Promise<unknown>): void };
};

/** Report a step off the response path. Never throws: a step that is not counted is still taken. */
export function reportStep(c: Asked, step: Step, account: string, props: StepProps = {}): void {
  try {
    const country = (c.env.VISITOR as { country?: unknown } | undefined)?.country;
    c.executionCtx.waitUntil(
      stepTaken(c.env, step, account, props, {
        ip: c.req.header("cf-connecting-ip") ?? "",
        agent: c.req.header("user-agent") ?? "",
        host: c.req.header("host") ?? new URL(c.req.url).host,
        ...(typeof country === "string" ? { country } : {}),
      }),
    );
  } catch {
    // No execution context (tests, some local paths): drop it, as count() in index.ts does.
  }
}
