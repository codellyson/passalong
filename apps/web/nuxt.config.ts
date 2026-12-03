// The web surface: every page a person looks at. The Worker in apps/api keeps the machine-facing
// half (`/v1/*`, the raw `.md` of a piece of work, its OG card) and, for now, deploys separately — phase 4
// mounts it here so there is one origin and one deploy again.

import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { VIEW_HEADERS } from "./shared/csp";

// The public pages' masthead offers "Open hub" to a visitor with a session cookie, so what they
// return depends on it, and nothing in between may serve one visitor's copy to another.
const PUBLIC_HEADERS = { ...VIEW_HEADERS, vary: "Cookie" };

export default defineNuxtConfig({
  compatibilityDate: "2026-08-16",

  nitro: {
    preset: "cloudflare_module",

    // The mounted API renders each piece of work's unfurl card with `workers-og`, which is satori and
    // resvg compiled to wasm. Without this the bundler tries to parse the .wasm as JavaScript and
    // the build dies on the first byte. It stays behind the dynamic import it already had in
    // apps/api, so only /w/:id/:key/og.png pays for ~1.7MB on a cold start.
    //
    // That renderer also reads `geist-{400,600}.woff` and `newsreader-500{,-italic}.woff` in public/fonts through
    // the ASSETS binding. Nothing else does — satori cannot read woff2 or a variable font, and the
    // stylesheet loads the variable woff2 — so they look unused and are not. Deleting them returns
    // 500 on every unfurl card.
    experimental: { wasm: true },

    // Blog posts are markdown files in content/blog, and a Worker has no filesystem to read them
    // from at request time. As server assets they are bundled into the Worker at build and read
    // through useStorage("assets:blog") — see server/utils/blog.ts.
    serverAssets: [
      { baseName: "blog", dir: fileURLToPath(new URL("./content/blog", import.meta.url)) },
      // The /learn pages: long-lived work, read the same way as the blog.
      { baseName: "learn", dir: fileURLToPath(new URL("./content/learn", import.meta.url)) },
    ],

    // apps/api/src/mcp-http.ts imports packages/passalong/src/board-app.js. Plain .js outside this
    // app is left external in `nuxt dev`, and the import path written into the dev bundle points
    // nowhere, so every API route answered 500 there (and e2e never started). The build inlined it.
    externals: {
      inline: [fileURLToPath(new URL("../../packages/passalong/src", import.meta.url))],
    },
  },

  // The work format is defined once, in apps/api/src/work.ts, and mirrored from
  // packages/passalong/src/work.js. Both halves of the product need it — apps/api still serves a
  // work's raw `.md` and its OG card — so it is aliased across rather than copied, which would
  // make a third place to keep in step. Both aliased modules are leaves with no imports of their
  // own; the cutover merges the two trees and the alias goes away.
  alias: {
    "#api": fileURLToPath(new URL("../api/src", import.meta.url)),
  },

  runtimeConfig: {
    // Where server/routes/v1/[...].ts forwards to while the two halves are still separate.
    // `NUXT_API_ORIGIN=http://localhost:8787` points a local Nuxt at a local `wrangler dev`.
    apiOrigin: "https://passalong.dev",
    public: {
      // Cloudflare Turnstile's site key for the sign-in screen (composables/useTurnstile.ts). A
      // public value, set as NUXT_PUBLIC_TURNSTILE_SITE_KEY. Empty: no widget, and the API runs no
      // check unless TURNSTILE_SECRET is set, so set the two together.
      turnstileSiteKey: "",
    },
  },

  // The one stylesheet, unchanged from apps/api. Going through the build rather than sitting in
  // public/ gets it a content hash and an immutable cache header, which is what retires the
  // hand-bumped `STYLES = "/styles.css?v=15"` in apps/api/src/render.ts — a stale sheet once
  // shipped the hub unstyled to anyone who had visited before.
  // One entry, two sheets: tailwind.css imports styles.css into a cascade layer and adds the
  // utilities the board is built from. Loading them as two entries here instead would put the
  // product's stylesheet outside every layer, where it silently outranks all of them — see the
  // comment at the top of tailwind.css. The build hashes the result, so it stays one self-hosted
  // file that `style-src 'self'` allows.
  css: ["~/assets/css/tailwind.css"],

  vite: {
    plugins: [tailwindcss()],
    // Dev only: a quick tunnel is how a payment provider reaches `nuxt dev` (docs/DEPLOY.md).
    server: { allowedHosts: [".trycloudflare.com"] },
  },

  experimental: {
    // Nuxt injects an inline <script type="importmap"> to resolve the entry chunk, and an
    // importmap is subject to script-src like any other inline script — under `script-src 'self'`
    // the browser refuses it and hydration then throws. Turning it off makes the entry a plain
    // external module, which `'self'` already allows.
    entryImportMap: false,
    // Moving between hub pages happens inside the app, so the cross-document transition in
    // styles.css never runs for it; this wraps each route change in a view transition instead.
    // Nuxt skips it for anyone who asked for less motion.
    viewTransition: true,
  },

  features: {
    // Nuxt inlines a page's CSS into the document by default. The view's CSP is `style-src 'self'`
    // — it refuses inline styles outright — so the stylesheet has to arrive as a <link>. This is
    // also why apps/api has exactly one stylesheet and no <style> attribute anywhere in it.
    inlineStyles: false,
  },

  app: {
    head: {
      htmlAttrs: { lang: "en" },
      // Everything `page()` in apps/api/src/render.ts puts on every document regardless of route.
      // Per-page title, description and unfurl live with the pages, in app/composables/usePage.ts.
      meta: [
        { charset: "utf-8" },
        { name: "viewport", content: "width=device-width,initial-scale=1" },
        { name: "theme-color", content: "#b5451b" },
        { property: "og:site_name", content: "Passalong" },
      ],
      link: [
        // The .ico first, for anything that asks for /favicon.ico by habit; the SVG after it is what
        // every current browser picks.
        { rel: "icon", href: "/favicon.ico", sizes: "32x32" },
        { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
        { rel: "icon", href: "/icon-192.png", type: "image/png", sizes: "192x192" },
        { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
        { rel: "manifest", href: "/site.webmanifest" },
      ],
    },
  },

  routeRules: {
    // The landing runs script: it holds nothing anyone else wrote, so the no-script rule that keeps
    // share pages safe buys it nothing. Its policy is the hub's, written per response with a nonce
    // by server/plugins/csp.ts, so only the scripts the server itself emitted can run.
    "/": { headers: { vary: "Cookie" } },
    // A work page renders markdown a stranger wrote. There is no sanitiser behind this — the CSP
    // is what makes it safe, and `noScripts` is what lets the CSP name no `script-src` at all.
    //
    // `x-robots-tag` because robots.txt and the page's `noindex` meta do not cover it between them:
    // a disallowed page is never fetched, so its meta is never read, and a leaked link can still be
    // indexed as a bare URL. The header also reaches the raw `.md` and the card, which have no
    // <head> to put a meta tag in.
    "/w/**": {
      noScripts: true,
      headers: { ...VIEW_HEADERS, "x-robots-tag": "noindex, nofollow, noarchive" },
    },
    // A shared project is a share link like a piece of work's, and gets exactly its treatment: no script,
    // the strict policy, and never indexed. Its documents are sanitised as well, since a project's
    // files are private until someone shares the link.
    "/p/**": {
      noScripts: true,
      headers: { ...VIEW_HEADERS, "x-robots-tag": "noindex, nofollow, noarchive" },
    },
    // Setup now copies commands and tracks steps, so it runs script like the landing: our own words
    // only, under the nonce policy server/plugins/csp.ts writes per response.
    "/connect": { headers: { vary: "Cookie" } },
    // Setup prose with nothing interactive: no script, and the strict policy.
    "/mcp-server": { noScripts: true, headers: PUBLIC_HEADERS },
    // The docs copy commands, so like /connect they run script: our own words only, under the nonce
    // policy. Both spellings, because `/docs/**` is not guaranteed to match `/docs` itself.
    "/docs": { headers: { vary: "Cookie" } },
    "/docs/**": { headers: { vary: "Cookie" } },
    // The format page's old address: Google indexed it before the rename and now finds a 404.
    "/docs/guide-format": { redirect: { to: "/docs/work-format", statusCode: 301 } },
    // The FAQ is prose with nothing to copy: no script, and the strict policy.
    "/faq": { noScripts: true, headers: PUBLIC_HEADERS },
    // The privacy policy and terms are prose we wrote, like the FAQ.
    "/privacy": { noScripts: true, headers: PUBLIC_HEADERS },
    "/terms": { noScripts: true, headers: PUBLIC_HEADERS },
    // The blog is prose we wrote, and it gets the landing's treatment anyway: no script, and the
    // strict policy. Both spellings, as for docs.
    "/blog": { noScripts: true, headers: PUBLIC_HEADERS },
    "/blog/**": { noScripts: true, headers: PUBLIC_HEADERS },
    // The /learn work are prose we wrote, like the blog.
    "/learn/**": { noScripts: true, headers: PUBLIC_HEADERS },
    // Except the pages that play a terminal recording. The player is a real terminal emulator, so
    // it needs script; the page holds only our own markdown, so the no-script rule that keeps a
    // share page safe buys it nothing. Its header is written per response by server/plugins/csp.ts
    // (castHeaders in shared/csp.ts), which a route rule cannot do, since it carries a nonce. Keep
    // this list and PLAYS_A_CAST in step: a page that is scripted here and not listed there gets
    // the hub's policy, which refuses the player's WebAssembly.
    // `noScripts: false` explicitly: Nitro MERGES route rules rather than letting the more specific
    // one win, so without it the "/learn/**" rule above still strips every script and the page
    // renders the player's empty frame and nothing else.
    "/learn/product-knowledge-base-for-ai-agents": {
      noScripts: false,
      headers: { vary: "Cookie" },
    },
    // Guides written for the old handoff model, retired 2026-12-02; each goes to the page that
    // covers its search now.
    "/learn/ai-agent-handoff": {
      redirect: { to: "/learn/claude-code-task-management", statusCode: 301 },
    },
    "/learn/passalong-vs-handoff-md": { redirect: { to: "/learn/handoff-md", statusCode: 301 } },
    "/learn/write-tasks-for-ai-coding-agents": {
      redirect: { to: "/learn/bug-report-template-for-ai-agents", statusCode: 301 },
    },

    // The hub, the invite page and the password reset run script, so their header is written per
    // response by server/plugins/csp.ts — it carries a nonce, which a route rule cannot.
    // Nothing to declare here.
  },

  devtools: { enabled: true },
});
