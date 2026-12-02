// The response headers, in one place. `apps/api/src/index.ts` had these as two object literals
// spread onto every `c.html()` call; here nuxt.config.ts hands them to route rules and
// server/plugins/csp.ts rebuilds the scripted one per request with a nonce.

/** Shared by every page, script or no script. */
const BASE = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};

/**
 * Work pages and the prose pages (the FAQ, /learn, the blog): no script at all. This is `VIEW_HEADERS` from apps/api, unchanged,
 * and it is the product's one real security property — a work page renders markdown a stranger
 * wrote, and there is no sanitiser behind this, only the CSP. Pair it with the `noScripts` route
 * rule; without that Nuxt emits a bootstrap script the policy will (correctly) refuse.
 */
export const VIEW_HEADERS = {
  ...BASE,
  "content-security-policy":
    "default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self' https: data:; manifest-src 'self'; base-uri 'none'; form-action 'none'",
};

/**
 * Cloudflare Turnstile, on the sign-in screen (app/composables/useTurnstile.ts): its one script and
 * the frame it draws the check in. The script only loads when a site key is configured.
 */
const TURNSTILE = "https://challenges.cloudflare.com";

/**
 * The hub, the invite page and the password reset, which do run script.
 *
 * apps/api could write `script-src 'self'` flatly, because its pages loaded one external file and
 * had no inline script anywhere — that is why Preact was vendored rather than pulled from a CDN.
 * Nuxt emits one inline bootstrap (`window.__NUXT__.config = …`) that `'self'` alone refuses, so
 * the policy names a per-request nonce instead. `'self'` still governs the external chunks; the
 * nonce only widens the policy to the one tag the server itself wrote.
 *
 * Not `'unsafe-inline'`: that would allow any injected script on the page, which is the thing the
 * header exists to prevent.
 */
/** A 128-bit nonce, base64. Fresh per response, and never reused across requests. */
export function makeNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}

/** A cached page's scripts carry the nonce of the render that stored it: swap in a fresh one. */
export function restamp(body: string): { body: string; nonce?: string } {
  const old = body.match(/<script nonce="([^"]+)"/)?.[1];
  if (!old) return { body };
  const nonce = makeNonce();
  return { body: body.replaceAll(`nonce="${old}"`, `nonce="${nonce}"`), nonce };
}

export const hubHeaders = (nonce: string, dev = false) => ({
  ...BASE,
  "content-security-policy":
    `default-src 'none'; script-src 'self' 'nonce-${nonce}' ${TURNSTILE}; script-src-elem 'self' 'nonce-${nonce}' ${TURNSTILE}; ` +
    // Vite serves stylesheets as injected inline <style> blocks in development, so the production
    // policy leaves `nuxt dev` completely unstyled — which reads as a broken app rather than as a
    // header doing its job. The build is what ships, and it is checked by scripts/probe.sh.
    `style-src 'self'${dev ? " 'unsafe-inline'" : ""}; ` +
    // `ws:` is the dev server's HMR socket; nothing else on the page opens one.
    // Private project images are fetched with the account's token, then shown from an in-memory
    // blob URL. The URL never exposes the credential or gives the image a public address.
    `font-src 'self'; connect-src 'self'${dev ? " ws:" : ""}; img-src 'self' blob:; ` +
    // A piece of work's page in the hub shows the work by framing its own share page, which runs no
    // script and carries VIEW_HEADERS. That frame is this origin: the hub never turns a stranger's
    // markdown into its own HTML, because the hub runs script. The one other frame is Turnstile's
    // check, on the sign-in screen, which holds nothing of ours.
    `frame-src 'self' ${TURNSTILE}; ` +
    // Turnstile's script starts a worker from a blob: URL it makes itself. With no worker-src the
    // browser falls back to script-src, which refuses blob:, and the check stalls (2026-11-20).
    // Only a script this policy already lets run can make such a URL.
    "worker-src 'self' blob:; " +
    // The landing plays the launch film from this origin's own files; nothing streams from elsewhere.
    "media-src 'self'; " +
    "manifest-src 'self'; base-uri 'none'; form-action 'none'",
});

/** The CLI docs run with no CSP: the page holds nothing a stranger wrote, and its terminal player compiles WebAssembly. */
export const scriptedHeaders = (path: string, nonce: string, dev = false) =>
  path === "/docs/cli" ? BASE : hubHeaders(nonce, dev);
