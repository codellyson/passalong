# Deploying Passalong

Two deployables: the Worker (`apps/web`) and the npm package (`packages/passalong`). The Worker goes
first, because the package's default API URL points at it.

## Production shape

| Piece | Where | Config |
| --- | --- | --- |
| API + web view | Worker `passalong-web` on `passalong.dev` (and `passalong.kreativekorna.com`; `json.passalong.dev` serves only the JSON formatter, `superadmin.passalong.dev` only superadmin; `view.passalong.dev` only a customer's hub an admin is looking at; staging has `superadmin-staging.passalong.dev` and `view-staging.passalong.dev`) | `apps/web/wrangler.jsonc` |
| Database | D1 `passalong` (id `1c3e3932-…`) | binding in `apps/web`, migrations in `apps/api` |
| Screenshots | R2 `passalong-shots` — evidence attached to bug reports | `apps/web/wrangler.jsonc` |
| Hourly cron | `17 * * * *` → `apps/web/server/plugins/sweep.ts` | sweeps, and tells an author when work has gone quiet |
| CLI + MCP | npm `passalong`, binary `passalong` | `packages/passalong/package.json` |
| Default API URL | `DEFAULT_API` in `packages/passalong/src/api.js` | must match the route above |

Accounts are email + password, with an HttpOnly session cookie for the hub and named, revocable
bearer tokens for the CLI and MCP servers. Only SHA-256 hashes are stored — of tokens, session ids
and reset codes alike. `POST /v1/accounts` mints an account with no email, and only for a valid
team invite link: it answers 400 to anything else.

**Mail.** Sent-to-you, pull, archived and invite emails go through Cloudflare Email Service via the
`send_email` binding (`EMAIL` in `wrangler.jsonc`). There is no API key — the binding is the
credential — but two things must be true, or every send fails silently:

1. The domain in `EMAIL_FROM` is onboarded to Email Service, or sends fail
   `E_SENDER_NOT_VERIFIED`. Done once, from the CLI (no dashboard needed); on a Cloudflare-hosted
   zone the DNS records are created for you:

   ```sh
   wrangler email sending enable passalong.dev
   wrangler email sending dns get passalong.dev   # SPF, DKIM, DMARC, bounce MX
   wrangler email sending settings passalong.dev  # enabled: true
   ```

   Sending is scoped to the `passalong.` subdomain on purpose: the records live under
   `cf-bounce.passalong…` and `_dmarc.passalong…`, so the apex domain's mail is untouched and a
   deliverability problem here cannot spread to it.
2. The account is on the Workers Paid plan, which is what allows sending to recipients outside the
   account. On any plan you may mail addresses verified as Email Routing destinations, free.

Nothing else depends on this: every mail is a delivery of a `notification` row that exists either
way, so with mail off the hub's feed still works.

**Migration 0005 rewrote how identity works** and runs against live data. It was tested locally
against a seeded pre-auth database: accounts, work, teams, memberships and notifications all
survive, and every existing `account.token_hash` becomes a row in `token` named "CLI (existing)",
so tokens people already hold keep working. If you ever need to re-test that, seed a database from
migrations 0001–0004 first — running 0005 against an empty one proves nothing.

`wrangler dev --remote` runs the Worker on Cloudflare's real runtime against **production D1**.
It is the only way to catch runtime restrictions that local `workerd` does not enforce — the
PBKDF2 iteration cap was found this way — but anything it writes is real. Clean up after yourself.

**Settings that come in groups.** Every integration is off while its settings are unset, and four
only work with a partner. `halfSet()` in `apps/api/src/config.ts` is the rule: when a group has some
of its settings and not enough to work, `/health` answers 503 with `{"ok":false,"half_set":[…]}`,
names only, and the hourly sweep tells admins once (`half_set`). The groups:

| Group | Settings | Works with |
| --- | --- | --- |
| `turnstile` | `TURNSTILE_SECRET` (secret), `NUXT_PUBLIC_TURNSTILE_SITE_KEY` (var) | both |
| `push` | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | both keys; the subject has a default |
| `billing` | `BACHS_SECRET`, `BACHS_WEBHOOK_SECRET`, `BACHS_TEAM_PRODUCT`, `BACHS_TEAM_YEARLY_PRODUCT` | the first three; yearly checkout shows once the yearly id is set |
| `github` | `GITHUB_APP_SLUG`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_WEBHOOK_SECRET` | all four |
| `gitlab` | `CODE_KEY`, `GITLAB_CLIENT_ID`, `GITLAB_CLIENT_SECRET` | `CODE_KEY` alone (self-managed only), or with both client settings (gitlab.com sign-in too) |
| `posthog` | `POSTHOG_KEY`, `POSTHOG_HOST` | both |
| `reader` | `READER_PROVIDER`, `READER_KEY`, `READER_MODEL`, `READER_URL` | a known provider, key and model; the URL too for `openai-compatible` |

`pnpm -C apps/web deploy:check` runs the same rule first (`apps/web/scripts/config-check.mjs`):
the vars from `wrangler.jsonc` and the names of the Worker's secrets from `wrangler secret list`,
never their values. It needs a Cloudflare login to list secrets; without one (CI's checks job) it
says so and skips, because the vars alone would call every pair with a secret half set. It cannot
read a secret's value, so a misspelt `READER_PROVIDER`, or `openai-compatible` without
`READER_URL`, is caught by `/health` after the deploy, not here.

**Analytics.** `APTABASE_KEY` is a Worker secret (`wrangler secret put APTABASE_KEY` in
`apps/web`). Unset, nothing is sent — dev and anyone else's deployment stay silent. Events go
straight from the Worker to Aptabase's ingest endpoint; there is no SDK and no browser involvement,
deliberately. See the rule about what may go in a prop in AGENTS.md before adding an event.

**Visits.** `apps/api/src/posthog.ts` sends page views and five steps (`signed_up`, `app_added`,
`website_chat_added`, `agent_connected`, `work_finished`) to PostHog from the Worker. Two settings,
set together (the `posthog` group on `/health`); without both, nothing is sent and nothing loads:

- `POSTHOG_KEY`: the project key (`phc_…`), from PostHog → Settings → Project. Never a personal key.
- `POSTHOG_HOST`: `https://us.i.posthog.com` or `https://eu.i.posthog.com`, the project's region.

In the PostHog project, first turn on **Cookieless tracking** (Settings → Web analytics). With it off,
PostHog drops every event from a browser while still answering 200. Then, for the live site:

```sh
pnpm -C apps/web exec wrangler secret put POSTHOG_KEY
pnpm -C apps/web exec wrangler secret put POSTHOG_HOST
```

Staging gets neither. To try it there, use a second PostHog project's key with
`-c wrangler.staging.jsonc`, never the live one: that is what keeps staging out of the live numbers.
The same goes for `apps/web/.dev.vars`. Every event also carries `environment`. Set the settings before
the deploy that should count: public pages cached before it do not count moves between pages until
the next deploy or a day has passed. Change the privacy page with anything sent.

**Ad measurement.** `META_PIXEL_ID` (the Events Manager dataset id) and `META_CAPI_TOKEN` (a
Conversions API access token from that dataset's settings) are Worker secrets in `apps/web`, set
together: one without the other is a half-set `meta` group on `/health`. `apps/api/src/meta.ts`
sends three events from the Worker — `CompleteRegistration`, `InitiateCheckout`, `Subscribe` — with
the hashed email and, for the first two, the browser's IP and user agent. Set `META_TEST_CODE` for a
few minutes to watch them arrive under Events Manager's Test events, then delete it. The privacy
page says what goes; change both together.

**Turnstile.** Off since 2026-12-17: the secret was deleted from production and the site key
taken out of `apps/web/wrangler.jsonc`; the widget in the Cloudflare dashboard still exists. To
turn it back on, set both again in one release. When on, the sign-in screen's three forms (sign
up, sign in, reset email) are behind Cloudflare Turnstile; see docs/wiki/auth.md. One widget in the Cloudflare dashboard (Turnstile →
Add widget), mode **Managed**, hostnames `passalong.dev`, `passalong.kreativekorna.com` and
`passalong-web.codellyson.workers.dev`. Its two keys go in together, because a secret without the
site key refuses every sign-in:

- the secret: `wrangler secret put TURNSTILE_SECRET` in `apps/web`;
- the site key, which is public: `NUXT_PUBLIC_TURNSTILE_SITE_KEY` in `vars` in
  `apps/web/wrangler.jsonc`.

Unset, there is no widget and no check. Locally, `apps/api/.dev.vars.example` has Cloudflare's
always-pass test keys for `apps/web/.dev.vars`; the API accepts a test-key answer only on localhost.

**The free tier is one piece of work to try.** `FREE_SIGNUP` is `"1"` and `FREE_SYNC_LIMIT` is `"1"` in
`apps/web/wrangler.jsonc` (2026-11-20), so an account without a plan may make one piece of work,
counted as work ever made (`account.work_made`, migration 0089): archiving or deleting it gives
nothing back. A Starter team (plan `free`) takes two people; a Premium plan takes its seats. Setting `FREE_SIGNUP` to `"0"` removes
the try for everyone not carrying `grandfathered` (migration 0016).

**GitHub and GitLab (Settings → Integrations → Code).** Both off until their secrets are set; the
buttons say "isn't set up on this server yet". `apps/api/src/connect.ts` explains the design.

GitHub: register one GitHub App at github.com/settings/apps/new (or under the org that owns it):

- Name: Passalong.dev (slug `passalong-dev`; "Passalong" is reserved by another GitHub account). Homepage URL: `https://passalong.dev`.
- Callback URL: `https://passalong.dev/v1/code/github/back`. Tick **Request user authorization
  (OAuth) during installation**: that is what proves the person connecting can see the org.
- Setup URL: the same address, with **Redirect on update** ticked.
- Webhook URL: `https://passalong.dev/v1/code/github/hook`, with a long random Webhook secret.
- Repository permissions: **Pull requests: Read and write** (Passalong's one comment on each
  linked pull request), **Actions: Read-only** (a failed run's log), **Contents: Read-only**,
  Metadata: Read-only.
- Subscribe to events: **Pull request**, **Pull request review**, **Workflow run** and **Push**. Push links a commit on the
  default branch that says `Fixes <id>`; Contents is the permission it needs. Adding a permission
  to an app already installed asks each installer to accept it on GitHub, and until they do it
  sends them no pushes. Pull request review sends "changes requested" and approvals back to the
  work's thread.
- Where it can be installed: **Any account**.

Then, in `apps/web`: `wrangler secret put GITHUB_APP_SLUG` (the app's URL name), `GITHUB_CLIENT_ID`,
`GITHUB_CLIENT_SECRET` (generate one on the app's page), `GITHUB_WEBHOOK_SECRET`, and
`GITHUB_PRIVATE_KEY`: generate a private key on the app's page and pipe the downloaded `.pem` in as
it is (`wrangler secret put GITHUB_PRIVATE_KEY < passalong.pem`); the PKCS#1 form GitHub gives is
read directly. Without the key everything else works, but Passalong cannot act as the app: no run
logs and no comments on GitHub.

Superadmin needs `CODE_KEY` too: admins' authenticator secrets are encrypted with it, so changing it
makes every admin's app stop working.

GitLab: `wrangler secret put CODE_KEY` with a long random string; it encrypts stored GitLab tokens,
so changing it disconnects every GitLab. That alone turns on self-managed GitLab (address and access
token). For **Connect GitLab** on gitlab.com, add an application at gitlab.com/-/user_settings/applications
(or under the group that owns it): redirect URI `https://passalong.dev/v1/code/gitlab/back`,
**Confidential**, scopes **api** and **read_user** (read_user is all a person's Link gitlab.com in
Settings → Account asks for). Then `GITLAB_CLIENT_ID` and `GITLAB_CLIENT_SECRET`. The GitHub App's
existing callback URL also serves Link GitHub; nothing more is needed there.

**Billing.** Payments go through [Bachs](https://docs.bachs.io), a merchant of record. Four Worker
secrets, all optional: without them the paid tier is simply unavailable and every webhook is
refused rather than trusted.

| Secret | What it is |
| --- | --- |
| `BACHS_SECRET` | API key. `sk_sandbox_…` (sandbox host) or `sk_live_…` (live host) |
| `BACHS_WEBHOOK_SECRET` | The signing secret of the endpoint you register |
| `BACHS_TEAM_PRODUCT` | The recurring product id for Premium: $20 a month, up to 10 people |
| `BACHS_TEAM_YEARLY_PRODUCT` | Optional. Yearly product id for Premium: $200 a year |

**Test mode is not a setting.** It is read off the key (`modeOf` in `billing.ts`), and so is the
host — a sandbox key calls `sandbox-api.bachs.io`. Configure a sandbox key and the hub badges every
plan block "test mode — no real money moves". A mode flag beside the key is how a product spends
three weeks taking payments that were never real.

Register the webhook endpoint as `https://passalong.dev/v1/billing/webhook/bachs` with
`customer.subscription.created`, `.updated` and `.deleted`. Anything else is answered 200 and
ignored, so subscribing to more is harmless.

The product is flat, so there is no seat count to change. A team bigger than ten is set up by
hand until a recurring quantity has been proven in the sandbox; the hub tells its owner to write
to support.

What the tests cannot reach is Bachs validating ids that only exist in your account — a product
id, a live subscription. `apps/api/test/billing-calls.test.mjs` pins everything this side of that
by stubbing `fetch`: the host, the field names, where the metadata goes and how an error is read
back. Run it before the first real checkout and after any change to `billing.ts`.

To exercise the rest, put sandbox keys in `apps/web/.dev.vars` (gitignored) and point a tunnel at
`http://localhost:3000/v1/billing/webhook/bachs`. The webhook, not the checkout, is what writes a
plan — so a subscription only takes effect once the event arrives.

## Preflight (run before every deploy)

```sh
pnpm install --frozen-lockfile
pnpm -r test                    # CLI + API unit tests
pnpm -C apps/api lint           # tsc over the mounted app
pnpm -C apps/web lint           # vue-tsc over the pages, and apps/api through the mount
pnpm lint                       # biome
pnpm -C apps/web build          # the dry run needs the build output to exist
pnpm -C apps/web deploy:check   # settings half set (needs a login to see secrets), then wrangler dry run
```

## Cutover: 1.0 (migrations 0061–0068, passalong 1.0.0)

1.0 is one model and one set of words: work, projects, documents, files and proof; the statuses
`draft`, `ready` and `done`; `/v1/work` and `/v1/projects`; share links `/w/:id/:key` and
`/p/:id/:key`. It removes kinds and about forty-five agent tools (docs/WORK.md), and **migration
0068 renames the tables, columns, indexes, statuses and notification kinds** to those words. Two
things stop working, by decision: **every share link minted before 0068** (the old link paths are
not served) and **every CLI below 1.0.0** (the routes it calls are gone). Do it in this order, by
hand, not through an unattended CI push:

Before merging the cutover, set the repository variable `PAUSE_DEPLOY=true` (`gh variable set
PAUSE_DEPLOY --body true`). CI still runs every check, but cannot migrate or deploy while the
CLI waits for npm approval. Build and dry-run the Worker before opening the migration window.
Merge the tested branch, then run `pnpm release major` from clean, synchronized `master` to stage
1.0.0. Wait until a maintainer is ready to approve that staged package before proceeding below.

1. **Bookmark the database.** D1 Time Travel restores to any minute in the last 30 days, but a
   bookmark taken now is the exact point to go back to:

   ```sh
   cd apps/web && npx wrangler d1 time-travel info passalong   # note the bookmark it prints
   ```

2. **Migrate.** `pnpm -C apps/api db:migrate:remote` applies everything pending. 0061 strips
   `kind:` from every document, makes each issue set parent work and rebuilds `claim` and
   `claim_fence` on one holder; 0062 moves every earlier answer into the thread; 0068 renames the
   tables to `work`, `project`, `document`, `document_revision`, `document_seen`, `project_file`,
   `project_work`, `inbound_work` and `proof`, every `*_id` column to `work_id`/`project_id`, rewrites
   statuses to `ready`/`done` in the column and in each document's `status:` line, renames the
   notification kinds (`sent_to_you`, `passed`, `archived`, `made_admin`, `reopened`) and drops
   the table of old answers. Check it:

   ```sh
   npx wrangler d1 execute passalong --remote --command \
     "SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1"   # 0068_work
   npx wrangler d1 execute passalong --remote --command \
     "SELECT status, COUNT(*) AS n FROM work GROUP BY status"     # draft, ready, done only
   ```

3. **Deploy the already-built Worker** (`pnpm -C apps/web run deploy`) and run the
   checks under "Verify" below. From here installed CLIs below 1.0.0 fail on every call; that
   window should be minutes.
4. **Move the project files.** R2 keeps each project file at `projects/<project>/<file>` now; until
   this runs, a project's files answer 404. Look first, then act (it copies, reads the copy back,
   and only then deletes the old key; run again, it skips what is already moved):

   ```sh
   node scripts/move-project-files.mjs           # dry run: what would move
   node scripts/move-project-files.mjs --apply   # ends "failed 0"
   ```

5. **Publish the staged CLI.** Approve passalong 1.0.0 on npm (section 2), and
   check `npx -y passalong@latest version` prints 1.0.0.
6. **Raise the floor.** Set `MIN_CLIENT` in `apps/api/src/clients.ts` to `"1.0.0"`, commit, and
   deploy again. Every older CLI now gets the 426 with the install command instead of a bare
   failure. Never before step 5: a floor above what npm hands out refuses every agent with nothing
   it can install.
7. **Resume automatic deployment.** Remove `PAUSE_DEPLOY` (`gh variable delete PAUSE_DEPLOY`)
   only after production smoke checks pass and the client floor is deployed.

To undo before step 6: `npx wrangler rollback` in `apps/web` and
`npx wrangler d1 time-travel restore passalong --bookmark=<bookmark>`. A restore discards every
write since the bookmark, so after real use, write a forward migration instead. The old Worker reads
project files under `folders/`, so after step 4 a rollback leaves them unreachable until they are
copied back.

## 1. Worker

**One-time, before the first deploy that carries them:** the R2 bucket must exist, or wrangler
refuses the deploy on an unresolvable binding rather than failing later at runtime.

```sh
npx wrangler r2 bucket create passalong-shots
```

There is one Worker: **`apps/web`**. It serves every page and mounts the Hono app from `apps/api`,
which is not deployed on its own. Migrations still live with the schema in `apps/api`.

```sh
pnpm -C apps/api db:migrate:remote   # applies any new files in apps/api/migrations
pnpm -C apps/web build
pnpm -C apps/web run deploy          # plain `pnpm deploy` is a pnpm built-in — use `run`
```

CI does all of this on a push to master, so a manual deploy is only for when you are bypassing it.

First deploy of a route creates the DNS record and certificate; allow a minute.

Verify:

```sh
curl -s https://passalong.dev/health                 # {"ok":true}; 503 and half_set names a group set halfway
curl -s https://passalong.kreativekorna.com/health   # {"ok":true} — the old host still answers
curl -s -o /dev/null -w '%{http_code}\n' https://passalong.dev/w/abcdefgh/wrongkey0000000000000000   # 404
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://passalong.dev/v1/accounts   # 400: needs a real invite code
curl -s -o /dev/null -w '%{http_code}\n' https://passalong.dev/v1/tokens   # 401 unauthenticated
curl -sI https://www.passalong.dev/ | head -1        # 308 to the apex
```

Both halves now live in one Worker, so `/health` passing no longer implies the pages render. Check
a page, and check that share pages still carry the CSP that makes them safe:

```sh
sh apps/web/scripts/probe.sh https://passalong.dev
sh apps/web/scripts/probe.sh https://passalong.dev /w/<id>/<key>
```

If either probe fails, **stop and roll back** — a share page that ships script has lost the one
property that makes rendering someone else's markdown safe. Rolling back is
`npx wrangler rollback` in `apps/web`.

Then switch your own machine from the local Worker to production:

```sh
passalong login            # approve this machine in the signed-in hub
```

Rollback: `wrangler rollback` in `apps/web`, or `wrangler deployments list` to pick a version.
Migrations are forward-only; write a new migration rather than editing an applied one.

### Signing in locally without making an account

`POST /v1/auth/demo` mints an empty account and signs you into it, and the sign-in screen grows a
**Skip: use a scratch account** button for it. Every click is a new account, because the point of
it is starting from nothing.

It takes two switches and neither is on by default:

```sh
echo 'DEMO_LOGIN=1' >> apps/web/.dev.vars   # gitignored; `nuxt dev` reads it
```

and the request has to be for `localhost`. `DEMO_LOGIN` is in neither `wrangler.jsonc`, so a
deployed Worker has no such route to reach — with it off, the route answers 404 rather than 403,
because a door that is not open should not announce that it exists. `apps/api/test/auth.test.mjs`
holds both halves of the gate and checks that neither `wrangler.jsonc` ever carries the variable.

The accounts pile up in the local D1. They are anonymous — no email, no password — so nothing can
sign in as one again once its cookie is gone, and they cost a row each.

### A local D1 that refuses to migrate

`wrangler d1 migrations apply passalong --local` failing with something like
`duplicate column name: <x>` means the local database already has the change but `d1_migrations`
never recorded it — a run that applied a file and was interrupted before writing its row. Wrangler
then retries that file forever, and everything after it never runs, so the local schema silently
falls behind while the command keeps failing the same way.

Look before touching anything. The database is at
`apps/web/.wrangler/state/v3/d1/miniflare-D1DatabaseObject/<hash>.sqlite`:

```sh
sqlite3 "$DB" "select name from d1_migrations order by id;"   # what it thinks it has
sqlite3 "$DB" "pragma table_info(<table>);"                   # what it actually has
```

If the schema really does have what the failing file adds, record it and carry on — take a copy
first, because this is a database:

```sh
sqlite3 "$DB" ".backup /tmp/d1-before.sqlite"
sqlite3 "$DB" "INSERT INTO d1_migrations (name) VALUES ('<file>.sql');"
pnpm -C apps/web exec wrangler d1 migrations apply passalong --local
```

Deleting the file and starting over also works and loses whatever you were dogfooding with, which
is usually the point of having it. Prefer the bookkeeping fix. Either way, running
`pnpm -C packages/passalong test:e2e` against a local server on 3001 is what says the database is
actually usable again.

### Staging

`staging.passalong.dev` is its own Worker, `passalong-web-staging`, with its own D1
(`passalong-staging`), R2 bucket (`passalong-shots-staging`) and rate-limit namespaces.
`apps/web/wrangler.staging.jsonc` mirrors its settings: an email binding that
sends website chat emails and refuses every other sender, no Turnstile, and the
reader keys kept as secrets on the Worker. It follows the **`staging` branch**, the repo's default
(see Continuous deploy): a push to it runs
the checks and then the `deploy-staging` job in `.github/workflows/ci.yml`, which applies staging's
migrations, deploys and smoke-tests it. To put something on staging, push or reset that branch to
it (`git push origin <branch>:staging`, adding `--force` when it is not a fast-forward). By hand,
from a build of what you want on it:

```sh
pnpm -C apps/web exec wrangler d1 migrations apply DB --remote -c wrangler.staging.jsonc
pnpm -C apps/web build
pnpm -C apps/web exec wrangler deploy -c wrangler.staging.jsonc
```

Check the `name` in the config says `passalong-web-staging` before deploying: the build is the
same one production runs, and only the config decides where it goes.

### Where the Worker runs

A Worker runs in the data centre nearest the visitor unless `placement` in its config says otherwise.
Our database answers from one place, so far from Europe every question to it crosses the distance:
about 140 ms each from Nairobi against 8 from Amsterdam, and `/v1/me` asks seven in turn
(2026-12-30). One visitor gets both: a provider in Nigeria sent about half of the requests to each.
So **both Workers run beside their database** (`placement.region`).

Staging went first. Signed in and through Nairobi, against production before it had the setting:
`/v1/me` took 0.49 s instead of 1.13, `/v1/board` 0.53 instead of 1.01, and `/v1/projects`, which
asks only two things, 0.44 instead of 0.57.

The region is the cloud region nearest the database, and the two databases are in different places:

| Database | Answers from | `placement.region` |
|---|---|---|
| `passalong-staging` | London (`LHR`) | `aws:eu-west-2` |
| `passalong` | Amsterdam (`AMS`) | `gcp:europe-west4` |

`served_by_colo` in this answer says where a database is; look again if one is ever made anew:

```sh
pnpm -C apps/web exec wrangler d1 execute passalong --remote --json --command "SELECT 1"
```

What it costs: files are still served near the visitor, but a page or answer that asks the database
nothing makes the trip too: the landing page went from 0.25 s to 0.44 through Nairobi. To judge it,
compare the `db` part of `Server-Timing` and the whole request, before and after, from somewhere far
from Europe, and group them by the data centre at the end of `cf-ray`: mixed together, the near ones
hide the far ones. A placed answer carries `cf-placement`.

## 2. npm package

0.1.0 was published by hand (2FA: `npm publish --otp=<code>`). Releases now go through
`pnpm release` and the tag-triggered workflow below; manual publishing is the fallback.

**A release is not finished when the workflow goes green.** npm's trusted-publishing registration
for this package is stage-only, so `release.yml` stages a version and stops; a person approves it
with 2FA, from `npm stage approve <stage-id>` or npmjs.com → passalong → Staged Packages. Nobody
did that for v0.4.0 or v0.7.0 — both tagged, both staged by a passing run, neither ever on npm —
because the only thing that said so was a step summary on a run that passed.

So the staging run now carries a warning annotation, and `release-live.yml` asks the registry once
a day whether the newest tag is installable. It goes red, and stays red, six hours after a tag
whose version never made it, and GitHub mails whoever owns the repo when a scheduled workflow fails
on master. If a tagged version is superseded and should never ship, delete its tag rather than
leaving the check red: `git push origin :refs/tags/vX.Y.Z`.

```sh
cd packages/passalong
npm pack --dry-run          # 10 files, ~20 kB: bin/, src/, skill/, README
npm version patch --no-git-tag-version
npm publish --otp=<code>    # publishConfig.access is public
```

Smoke-test the published package from a clean directory:

```sh
npx -y passalong@latest help
```

The frontend is built by Nuxt, so `pnpm -C apps/web build` has to run before the deploy (CI does
this). Nothing about the build output is committed.

`passalong setup` on a user's machine copies `skill/SKILL.md` into `~/.claude/skills/passalong-capture`
and runs `claude mcp add passalong -- passalong mcp`, so those two paths are part of the public surface.

## 3. After deploy

- Update the README install line if the package name changes.
- The free try is `FREE_SYNC_LIMIT` (one piece of work) in `wrangler.jsonc`; account creation is throttled to
  15 per IP per minute via the `ACCOUNT_LIMIT` rate-limit binding.

### Raising one account's limit

`FREE_SYNC_LIMIT` moves the ceiling for everybody and only at a deploy. `account.sync_limit` moves
it for one person, immediately, with nothing to ship — zero means "not set", so the deployment's
default applies:

```bash
pnpm -C apps/api exec wrangler d1 execute passalong --remote \
  --command "UPDATE account SET sync_limit = 200 WHERE handle = 'someone'"
```

Put it back on the default with `sync_limit = 0`. Only work that is `ready`
counts against it, so archiving in the hub is what makes room — see `COUNTED` in
`apps/api/src/quota.ts`, which is the one definition both the warning and the refusal read.

There is no plan or subscription behind this. When there is, a plan resolves to a number and this
is the column it lands in.
- Observability is on with full sampling; `wrangler tail` streams logs.

## Continuous deploy

`.github/workflows/ci.yml` runs the preflight on every push and pull request. **`staging` is the
default branch** (2026-11-18): pull requests merge into it, and a green push to it deploys
staging.passalong.dev (see Staging). **`master` is production**: only a promotion goes there —
merge `staging` into `master` once staging looks right — and a green push to `master` applies
remote migrations, deploys the Worker, and smoke-tests `/health`. Each deploy job skips itself
until the token secret exists, so CI is safe to run before setup.

**Only the newest commit on a branch is deployed.** Deploys run one at a time, in the order their
checks finish, which is not always the order they were pushed. So each deploy job first compares its
commit with the branch on GitHub (`.github/scripts/is-branch-tip.sh`). If the branch has moved on, the
job ends green with a "Deploy skipped" notice, before the build, migrations, deploy and smoke test. If
the branch cannot be read, the job fails; re-run it.

- **When the newest commit's checks fail, nothing more is deployed.** The site stays on its last
  deploy, even if an older commit passed and was waiting. Re-run the checks if the failure was a
  fluke, or push a fix or a revert: that commit is then the newest and carries everything before it.
- **Re-running an old run does not roll the site back**; it skips. Use `wrangler rollback`, or push a
  revert.
- A skipped job still counts as a successful deployment on GitHub's Deployments page. The notice on
  the run says whether it deployed.

```sh
git switch master && git pull && git merge --ff-only origin/staging && git push   # promote
```

A promotion that cannot fast-forward means something reached `master` without passing through
staging; merge `master` back into `staging` first and let staging deploy it.

One-time setup:

1. Create an API token at <https://dash.cloudflare.com/profile/api-tokens>: start from the
   **Edit Cloudflare Workers** template and add **Account → D1 → Edit**. Scope it to this
   account and, under Zone Resources, to both `passalong.dev` and `kreativekorna.com` — the
   deploy touches a custom-domain route on each.
2. Store it: `gh secret set CLOUDFLARE_API_TOKEN` (paste when prompted).
   `CLOUDFLARE_ACCOUNT_ID` is already set.
3. Push to `master` (or re-run the last `ci` workflow). The first CI deploy on 2026-09-03
   created the custom domain and certificate itself, so the template token's zone permissions
   are sufficient; no local deploy is required.

`.github/workflows/release.yml` publishes `passalong` to npm when a `v*` tag is pushed. Nobody
writes that tag by hand — `pnpm release` does the whole thing:

```sh
pnpm release          # patch
pnpm release minor
```

`scripts/release.mjs` runs the package tests, bumps the version, commits, tags `vX.Y.Z` and pushes
the branch and the tag together. It refuses first on a dirty tree, off `master`, when `master` has
diverged from the remote, or when the tag or the version already exists — and rolls the bump back
rather than leaving the tree edited under a name it cannot use. So the tag CI sees always names a
commit that really contains that version. (`release`, not `publish`: `pnpm publish` is a pnpm
built-in, the same trap as `pnpm deploy`.)

CI re-checks the tag against `package.json` and asks the registry whether the version already
exists, so re-running a run that already published exits clean rather than failing on a conflict.

**Auth** is npm trusted publishing (OIDC), registered on npmjs.com under package `passalong` →
Settings → Trusted Publisher → GitHub Actions, owner `codellyson`, repository `passalong`, workflow
`release.yml`, no environment, **stage-only** (Allow `npm publish` unticked). npm answers
`403 OIDC permission denied for this action` when the registration is missing or when the workflow
attempts something it is not allowed — which is what the `v0.2.0` and the three 2026-09-05 runs
failed on.

Stage-only means CI never makes a version live. `npm stage publish` uploads it; a maintainer then
approves, with 2FA:

```sh
npm stage list passalong
npm stage view <stage-id>      # or `npm stage download <stage-id>` to inspect the tarball
npm stage approve <stage-id>   # `npm stage reject <stage-id>` to bin it
```

or on npmjs.com → `passalong` → **Staged Packages** → Approve. Staging itself needs no 2FA, which
is what lets CI do it unattended. A green release run therefore means *staged*, not *shipped* —
the run's summary says so, because a green tick otherwise reads as published.

`v0.2.2` is the first tag this flow produced, and the only one on the remote. `v0.2.0` was
deleted on 2026-09-05: it never published, and it pointed at a commit whose `DEFAULT_API` still
read kreativekorna — the hazard of writing a tag by hand, separately from the bump it describes,
which is what `pnpm release` now prevents. `0.2.1` existed only as a local bump and was never
tagged or published, so the shipped history is `0.1.0` then `0.2.2`.

## Website chat email

Customers who left a website chat are emailed through the same `EMAIL` binding (docs/REQUESTS.md §4c).
They leave from `CHAT_FROM`, `chat@mail.passalong.dev`, so a complaint about a business does not count
against sign-in email. `mail.passalong.dev` was added on 2026-12-22 with
`wrangler email sending enable mail.passalong.dev`, which also makes its DNS records. Without
`CHAT_FROM` they leave from `EMAIL_FROM`.

## Businesses' own domains for their chat

A business can open its chat page at its own subdomain (docs/REQUESTS.md §4c), through Cloudflare for
SaaS on the `passalong.dev` zone: 100 hostnames included, then $0.10 each. **Not set up yet.** Until the
three keys below are set, the hub hides it and nothing here changes how the site answers.

1. **Turn on Custom Hostnames** (zone → SSL/TLS → Custom Hostnames).
2. **DNS:** `chats` and `*.chats`, both `AAAA 100::`, proxied. Make `chats.passalong.dev` the fallback
   origin and wait for Active.
3. **Route:** `*/*` on the zone to `passalong-web`. This matches every other name on the zone too, and
   can take them from their own Workers. **Before adding it**, list every hostname on the zone, and give
   each one that is not `passalong-web`'s a route of its own, to its own Worker or to None:
   `staging.passalong.dev/*`, `ticket.passalong.dev/*` and any other. Check each still answers after.
4. **Keys** on `passalong-web`: `CHAT_DOMAIN_TARGET` = `chats.passalong.dev` and `CLOUDFLARE_ZONE_ID` as
   vars, `CLOUDFLARE_HOSTNAMES_TOKEN` as a secret: an API token for this zone alone, with SSL and
   Certificates Edit.
5. **Check** with a real domain we own before telling anyone: the record is found, the certificate is
   issued, `https://<domain>/` shows the chat, and `https://<domain>/hub` goes back to it.

A project deleted with a domain leaves its hostname on the zone; it shows "This chat isn't available".

## Customer email (Amazon SES)

Requests can email a product's customers from the team's own domain (docs/REQUESTS.md §4b). It runs
on Amazon SES in eu-west-1, in the account that already sends for Kowa. Until the keys below are
set, the hub hides the Customer email card and nothing is sent.

0. **Privacy page.** Add Amazon to "Who else handles it" in `apps/web/app/pages/privacy.vue` before
   the keys are set.
1. **Production access.** Requested 2026-12-18. In the sandbox SES sends only to verified addresses.
2. **IAM user** for the Worker, allowed `ses:CreateEmailIdentity`, `ses:GetEmailIdentity`,
   `ses:DeleteEmailIdentity`, `ses:CreateTenant`, `ses:DeleteTenant`,
   `ses:CreateTenantResourceAssociation` and `ses:SendEmail`, in eu-west-1 only.
3. **Configuration set** with an event destination for Bounce and Complaint to an SNS topic.
4. **Receiving**: an active receipt rule set with one rule, no recipient filter, whose action
   publishes to the same SNS topic with Base64 encoding. SES receives only for verified domains,
   so it takes mail for each team's `reply.<domain>` once that domain verifies.
5. **SNS subscription**, HTTPS, to `https://sns:<SES_EVENTS_SECRET>@passalong.dev/v1/hooks/ses`.
   The hook confirms the subscription itself.
6. **Secrets** on the Worker: `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ACCOUNT_ID`,
   `SES_EVENTS_SECRET`, and the var `SES_CONFIGURATION_SET` (and `SES_REGION` if not eu-west-1).

Locally, `SES_STAND_IN=1` in `apps/web/.dev.vars` plays SES: it prints each email, and a domain
counts as verified 30 seconds after it was added. The reply MX is still checked in real DNS.

## Not yet in place
- If the canonical host moves again, change the route, the `PUBLIC_ORIGIN` var, the `DEFAULT_API`
  constant, and `homepage` in the package together. `passalong.kreativekorna.com` is kept routed
  rather than redirected: share keys live in the URL, so links handed out under it must keep
  resolving. It no longer mints anything, though — `origin()` in `src/index.ts` returns
  `PUBLIC_ORIGIN` when it is set, so both hosts name the apex and one piece of work keeps one link.
