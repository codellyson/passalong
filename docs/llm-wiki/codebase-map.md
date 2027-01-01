# Codebase map

Three pieces, **one Worker**, one origin, one deploy.

| Piece | What it is | Deployed as |
| --- | --- | --- |
| `packages/passalong` | The CLI and the stdio MCP server. Defines the work format. | npm package `passalong` |
| `apps/api` | Hono + D1: `/v1/*`, `/health`, the share link's `.md` and `og.png`. | **Not on its own** — mounted inside apps/web |
| `apps/web` | Nuxt 4 on a Cloudflare Worker: every page, the static assets, and the mounted API. | The Worker CI deploys from `master` |

`apps/web/server/middleware/1.api.ts` hands `/v1/*`, `/health` and the two `/w/**` machine routes to
the Hono app and lets everything else fall through to Nuxt. `apps/api/wrangler.jsonc` survives only
because `wrangler d1 migrations` reads it; CI builds before applying migrations and deploying. The repository variable `PAUSE_DEPLOY=true`
keeps checks running but pauses production changes during the 1.0 cutover.

## Where a concept lives

| Concept | Code |
| --- | --- |
| Work format (still `work.js`/`work.ts`; the table is `work`) | `packages/passalong/src/work.js`, mirrored in `apps/api/src/work.ts` |
| Claims, the queue, the thread | `apps/api/src/claims.ts` |
| Agent tools (17, four nouns) | `packages/passalong/src/mcp.js` (stdio), `apps/api/src/mcp-http.ts` (HTTP, 16) |
| Email in, webhooks | `apps/api/src/inbound.ts`, `receiveEmail()`/`intake()` in `index.ts` |
| Customer requests | `apps/api/src/requests.ts`, `apps/web/app/pages/hub/inbox.vue`, `requests.vue`, `channels.vue` |
| The reader | `apps/api/src/reader.ts` |
| Projects (projects) | `apps/api/src/projects.ts`, `project-tree.ts` |
| Notifications, wording | `apps/api/src/notify.ts` |
| Sending email, the pause and the hourly limit | `apps/api/src/mail-send.ts` |
| Live stream | `apps/api/src/events.ts`, `apps/web/app/composables/useLive.ts` |
| Push | `apps/api/src/webpush.ts`, `apps/web/public/sw.js` |
| Screenshots | `apps/api/src/shots.ts` |
| Plans, billing | `apps/api/src/quota.ts`, `billing.ts`, `gifts.ts` |
| Superadmin: its address, numbers, lists, pages | `apps/api/src/hosts.ts`, `admin-overview.ts`, `admin-lists.ts`, `apps/web/app/pages/superadmin/`, `components/superadmin/` |
| How businesses use support: visits, conversations, messages, replies, ratings | `apps/api/src/admin-analytics.ts`, `apps/web/app/pages/superadmin/analytics.vue`, `components/superadmin/AnalyticsTable.vue` |
| How long support waits: reminders, closing, emailing the team | `apps/api/src/support-times.ts`, `components/superadmin/SupportTimes.vue` |
| Superadmin's authenticator code | `apps/api/src/second-factor.ts`, `components/superadmin/Second.vue` |
| Looking at a customer's hub | `apps/api/src/support-view.ts`, `hosts.ts` (`viewRefuses`), `components/hub/Viewing.vue` |
| The owner's admin hub (reads, actions, account deletion) | `apps/api/src/admin-users.ts`, `delete-account.ts` |
| Unfurl cards | `apps/api/src/og.ts` |
| Hosts, links | `apps/api/src/hosts.ts` (`mintOrigin`: a dev server mints its own address) |
| Security headers | `apps/web/shared/csp.ts`, `apps/web/server/plugins/csp.ts` |
| Hub state | `apps/web/app/composables/useHub.ts` |
| Styles | `apps/web/app/assets/css/styles.css`, `tailwind.css` |
| Public pages | `apps/web/shared/pages.ts` |

## Working on it

```sh
pnpm install && pnpm dev          # the whole thing on :3000, against a local D1
pnpm -C apps/api db:migrate       # local D1 (the dev server must be stopped)
pnpm -C packages/passalong test   # and apps/api, apps/web: node --test
pnpm -C apps/web lint             # vue-tsc over pages and the mounted API
```

Only a production build (`pnpm -C apps/web build` then `npx wrangler dev`) shows the real security
headers; the dev build ships scripts whatever the config says.

## Sources
- [AGENTS.md](../../AGENTS.md): "Layout", "Workflow", "Deploying"
- [docs/wiki/architecture.md](../wiki/architecture.md), [docs/DEPLOY.md](../DEPLOY.md)
