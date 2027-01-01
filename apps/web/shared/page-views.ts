// Which pages are counted, and the name each is counted under (apps/api/src/posthog.ts sends it).
//
// An allowlist, and never the address itself. A page whose address holds an id, a code or a key is
// counted under its pattern: every piece of work is `/hub/w/:id`. The query and the fragment are not
// read at all, which is where searches, drafts and sign-in tokens travel. An address that matches
// nothing here is not counted, so a new page is left out until it is added, never leaked.
//
// Left out on purpose: share links (`/w/…`, `/p/…`), whose readers are other people's customers and
// whose address is the secret; a business's website chat (`/chat/…`, chat.js), for the same reason;
// and the steps of signing in that only ever carry a code. test/page-views.test.mjs fails when a page
// is in neither list.
import { isSuperadminHost, isViewHost } from "#api/hosts";
import { PUBLIC_PAGES } from "#shared/pages";

/** Somebody not signed in sees the sign-in screen at any hub address, and then it is this page. */
export const SIGN_IN = "/sign-in";
/** The same screen once they ask to create an account, which changes no address. */
export const SIGN_UP = "/sign-up";

const FIXED = new Set([
  ...PUBLIC_PAGES.map((p) => p.path),
  SIGN_IN,
  SIGN_UP,
  "/hub",
  "/hub/apps",
  "/hub/channels",
  "/hub/inbox",
  "/hub/needs",
  "/hub/new",
  "/hub/next",
  "/hub/notifications",
  "/hub/projects",
  "/hub/requests",
  "/hub/settings",
  "/hub/settings/connections",
  "/hub/settings/integrations",
  "/hub/settings/notifications",
  "/hub/settings/plan",
  "/hub/settings/teams",
  "/hub/start",
  "/hub/work",
]);

const PATTERNS: [RegExp, string][] = [
  [/^\/hub\/w\/[^/]+$/, "/hub/w/:id"],
  [/^\/hub\/apps\/[^/]+$/, "/hub/apps/:id"],
  [/^\/hub\/projects\/[^/]+$/, "/hub/projects/:id"],
  [/^\/join\/[^/]+$/, "/join/:code"],
];

/** Running Passalong, and looking at a customer's hub as an admin, are us and not our visitors. */
export const isCountedHost = (host: string) => !isSuperadminHost(host) && !isViewHost(host);

/** The name a page is counted under, or "" for one that is not counted. */
export function pageOf(address: string): string {
  const path = (address.split(/[?#]/)[0] ?? "").replace(/(.)\/+$/, "$1");
  if (FIXED.has(path)) return path;
  // A post's address is its public title, written by us.
  if (/^\/blog\/[a-z0-9-]{1,100}$/.test(path)) return path;
  return PATTERNS.find(([is]) => is.test(path))?.[1] ?? "";
}

/** The same, for what this visitor is really shown there. */
export const pageShown = (address: string, signedIn: boolean) => {
  const page = pageOf(address);
  return !signedIn && /^\/hub(\/|$)/.test(page) ? SIGN_IN : page;
};
