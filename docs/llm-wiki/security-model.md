# Security model

## Work is private until shared

Work is read by its author and its team, signed in, and nobody else (2026-11-22). A public link
exists only once its author or the team's owner picks **Make a public link** on the work page
(`POST /v1/work/:id/share`); anyone who can read the work can end it (**Stop sharing**, `DELETE`),
which clears the key so every copy dies, and **Make it private again** clears it too. Every link the
product hands out — mail, chat, notifications, answers to agents, the document's own `url:` — is
the hub page `/hub/w/:id`, behind sign-in. Before this, every piece of work got a key when it was
made and `/w/:id/:key` served it to anyone holding the link; migration 0090 revoked all of them.
The public page lists related work only when that work is shared as well.

## A document never names a machine

A note the product writes into a document — under `## Review notes` when work is released, passed,
goes quiet, is reopened or changes hands — says what happened and why, never which host, folder or
agent held it (`withNote()` in claims.ts, 2026-11-22). The document goes to every taker, an export
and a public link; the thread keeps where, for the team. Older notes are scrubbed by the hourly
sweep (`scrubNotes()`), which rewrites only those dated note lines.

## The share key is the secret

Work's id is an address; the key in `/w/:id/:key` is the authorisation. So it must never leave:
share pages are `noindex`, `robots.txt` disallows `/w/`, `x-robots-tag` is set on the raw `.md`, team
channels get a built card instead of an unfurl, the unfurl cache is keyed without it, and analytics are
sent from the Worker with categorical props only — never an id, handle, title or URL.
Ad measurement (`meta.ts`) is the one place personal data leaves on purpose: three events from the
Worker to Meta's Conversions API, carrying a hashed email and, for sign-up and checkout, the IP and
user agent — never a key, id, title or URL beyond a fixed page. There is no browser pixel, so the
no-script pages stay as they are.

Visits are counted in PostHog, also from the Worker (`posthog.ts`, 2027-01-01). A page goes under its
pattern from an allowlist (`apps/web/shared/page-views.ts`), so an id, invite code, query or fragment
has no way out, and share links, reset links, the website chat, superadmin and an admin's view of a
customer's hub are not counted. Five steps
(signed up, app added, website chat added, agent connected, work finished) carry fixed words and the
account id hashed. In its cookieless mode PostHog turns the IP and user agent into a code that changes
daily and deletes them, so they are sent with what a browser did; nothing is stored in the browser.

## Pages that render someone else's markdown run no script

A share page renders markdown a stranger wrote, and there is no sanitiser behind it — only the policy
`default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self' https: data:`. That is the
product's one real security property. The FAQ, /learn, the blog and the legal pages get it too (`noScripts`). The landing runs script under the hub's per-request nonce policy (2026-10-30), and so do `/connect` and `/docs` (2026-11-18: copy buttons, step progress, the outline's highlight): they hold nothing anyone else wrote, so only the scripts the server emitted can run, and agents read `llms.txt` and the raw `.md` of a share link, never the landing. It also plays the launch film from this origin's own files, so the policy adds `media-src 'self'` and nothing wider (2026-10-31).
A cached scripted page must not lose its policy: the edge cache stores the HTML but not the header
the nonce plugin writes, so `page-cache.ts` gives each hit a fresh nonce and the policy naming it
(`restamp()`, 2026-11-18). Before that every cache hit on the landing went out with no CSP.
A shared project (`/p/:id/:key`) gets the same rule, `noindex` and a `robots.txt` disallow, and its
documents also go through the sanitising project renderer; its files are served as downloads only.
`apps/web/test/share-links.test.mjs` pins both prefixes to these rules.

Only `/hub`, `/join` and `/reset` run script, with a per-request nonce (`server/plugins/csp.ts`) —
never `'unsafe-inline'`.

## The hub frames work, never renders it

The hub runs script and holds a token, so it shows work by framing its page (`/w/:id?embed=1`, the
signed-in read: no key, the session cookie, author or team only, `cache-control: private`) in a
sandboxed same-origin iframe with no `allow-scripts`. Its policy gains `frame-src 'self'` and nothing
wider. Inside the frame every link opens a new tab, so nothing can navigate it. The service worker
answers one request only, the phone's share (`POST /hub/share`), and keeps what was shared in the
browser for the signed-in box to upload; every other request it leaves alone, so the pages it
controls load exactly as without it.

## What else is load-bearing

- **Screenshots** are claimed only by the account that uploaded them — naming someone else's shot id
  cannot take it.
- **Checks never run a command read from a piece of work**, which would make every take remote code execution.
- **Passwords**: PBKDF2 at the Worker's cap of 100,000 iterations, so a 12-character minimum and a Have
  I Been Pwned range check make up the difference, failing open.
- **Secrets are stored hashed**: tokens, session ids, reset codes.
- **A product key** (`pr_…`, migration 0101) sits on a customer's server, so it opens one project's
  requests and nothing else, and no browser can use it (no CORS headers). Its customers' words reach an
  agent as evidence, labelled as not being instructions, and are never copied into the work, so
  deleting a request removes them everywhere (`saidFor` in `apps/api/src/requests.ts`). The reader
  is given their words and never who asked, and its answer can only label, name or point at a request of
  the same product (`checkSorted()`). What is sent to
  the app's address carries ids and the team's reason, never a customer's name or words, is signed with a
  secret of its own, and follows no redirect.
- **Turnstile** is off since 2026-12-17 (no secret, no site key; docs/DEPLOY.md). When on, it guards the hub's sign-up, sign-in and reset-email forms and nothing else: the CLI and
  MCP never meet a challenge. A token must match its form's action and the request's host, and a
  test-key answer counts only on localhost (`apps/api/src/turnstile.ts`). The hub policy carries
  `worker-src 'self' blob:` for it: Turnstile's script starts a worker from a blob URL, and without
  the directive the browser fell back to `script-src` and the box never drew.
- **Billing webhooks** are verified over the raw body before anything parses it.
- **Push** payloads are encrypted to the browser's keys; the push service cannot read them.
- **Superadmin** is at an address of its own, `superadmin.passalong.dev` (`apps/api/src/hosts.ts`), for
  accounts with `role = 'super'`. The session cookie names no domain, so a session at passalong.dev opens
  nothing there, and signing in there makes none for anybody else. The address answers only signing in
  and out, `/v1/me` and `/v1/admin/`; it refuses every token, and every write whose `Origin` is not its
  own, because passalong.dev is the same site and `SameSite` would let its pages send one
  (`superadminRefuses`). Everything under `/v1/admin/` is behind one gate in `index.ts`: 404 to anybody
  who isn't an admin, 403 to an admin anywhere but there or with a token. An admin's account can't be signed out, suspended or
  deleted until the role is removed, and deleting any account names its email again in `confirm`.
- **Superadmin's second step** is a code from an authenticator app (RFC 6238,
  `apps/api/src/second-factor.ts`), required of every admin; customers' sign-in has none. Until a
  sign-in has given one, that gate refuses everything but setting the app up, and one code covers that
  sign-in for 12 hours (`session.second`). The secret is encrypted with a key made from `CODE_KEY`;
  without it nobody can set one up, so nobody gets in. Five wrong codes lock for 15 minutes, a code works once, and there
  are 8 one-use recovery codes, kept as hashes. Whoever signs in first with the password sets the app
  up, so a new admin should do it at once. A lost phone with no recovery code is reset by the owner
  (`ADMIN_ACCOUNTS`), never by the admin.
- **Looking at a customer's hub** (`apps/api/src/support-view.ts`) is for an admin with a reason, never
  at another admin's, for 30 minutes. It is at `view.passalong.dev`, whose cookie is looked up in
  `support_view` and opens nothing anywhere else. Only looking is kept three ways: the address refuses
  every method but GET (`viewRefuses`, a list of what may be read), the session gate refuses again, and
  the database it is handed drops every write (`readOnly`), so opening something does not even mark it
  read. Exports, tokens' values and sign-in routes are not served. It ends on Leave, on signing out of
  superadmin, and when the admin loses the role. The customer is not told.
- **What admins do** is in `admin_event`: who, what, to whom, when and the reason, at
  superadmin's Activity and on the account's page. There is no route that changes or deletes a row.
- **The owner's admin hub** reads accounts under `/v1/admin-hub` (admin-hub CONTRACT.md v1): the
  manifest, the list (email, name, plan, work count, last seen, status), one account with its token
  names, teams and suspension, and its activity from `work` and `task_event` rows. Every read checks
  a shared `ADMIN_SECRET`, compared in constant time, before reading; unset, they refuse everyone. A
  token's value or hash never leaves. Outside `/v1/admin/` because it is a server's secret, not an
  operator's session (`apps/api/src/admin-users.ts`).
- **The hub's writes** are `POST /v1/admin-hub/users/:id/actions/:action` and the two campaign
  writes (`POST /v1/admin-hub/campaigns/test`, `POST /v1/admin-hub/campaigns`), each signed with a
  second secret, `ADMIN_WRITE_SECRET`, through one `hubWrite()`: an HMAC over method, path, timestamp, operator email and the
  **raw** body, read as text and verified before it is parsed, within a minute of now
  (`verifyHubRequest`, the hub's reference copied). The read secret signs nothing, so leaking it
  changes nothing. The session gate lets past exactly the GET read shapes (`HUB_READ`, campaigns included) and
  these POST shapes (`HUB_WRITE`).
  The operator's email is the actor recorded. Actions: `signout`, `suspend`, `unsuspend`, `comp`.
- **Signing out everywhere** makes every credential useless: sessions deleted, API tokens revoked
  (kept, so Settings still lists them), connector tokens and unredeemed codes deleted, a CLI sign-in
  approved but not collected deleted, unused reset and upload links spent. Unsuspending restores
  none of it.
- **Connecting an app to one team** (OAuth scope `connect`, docs/wiki/auth.md) hands the app the account's inbound key and a new app channel's secret, once, at code redemption, and no token. The channel may post only to the host the app's codes go to, and only a team's owner can approve it.
- **A suspended account** (`account.suspended_*`, migration 0085) is refused with 403 "This
  account is suspended." by the middleware on every path that turns something into an account: a
  session, an API token, a connector grant (so `/v1/mcp` too), and the app's own dispatch, which is
  how a choice link's pick and email in act. Sign-in refuses it after the password is checked, so
  only someone who knows the password learns it is suspended; a reset link is not sent, and one
  already sent is refused. It gets no product news. The hub can ask for a mail telling them.
- **Give plan** (`comp`) goes through `gift()` so its rules hold, above all that a gift never
  touches a plan someone pays for: that refusal reaches the hub as a 409. Solo goes to the person,
  Team to the one team they own. `plan_grant.by_account` must name an account, so the operator's
  email is matched to one; failing that the gift is recorded under the first `ADMIN_ACCOUNTS` id,
  the deployment's owner, with the operator's email in its reason, and with neither it is refused.
- **Deleting an account** (`delete`, `apps/api/src/delete-account.ts`) takes what was theirs
  alone: work in no team and sent to nobody else, their personal projects, a team only they are
  in with its work and projects, every screenshot and file on that work or never attached, the R2
  objects behind all three key layouts (`<id>.<ext>`, `files/<id>.<ext>`,
  `projects/<project>/<file>`), and every credential and personal row. What other people hold
  stays: work they wrote into a team or sent to someone, their thread lines and proof on other
  people's work, their edits to shared documents. Deleting those would delete the other people's
  history, and several foreign keys cascade or refuse. So the account row stays as an anonymous
  placeholder (migration 0086: email, name, handle and password cleared, `deleted_at` set, shown
  as "Deleted account", gone from the hub's reads), with its billing columns and gifts kept as the
  financial record. Refused with 409: owning a team with other members, a Solo plan still being
  paid for and not cancelled, an admin or the platform owner. A confirmation is mailed, best effort.

## Sources
- `apps/api/src/admin-users.ts`, `apps/api/migrations/0085_suspension.sql`, `apps/api/test/admin-actions.test.mjs`, `apps/api/src/delete-account.ts`, `apps/api/migrations/0086_account_deleted.sql`, `apps/api/test/delete-account.test.mjs`
- `apps/web/shared/csp.ts`, `server/plugins/csp.ts`, `app/pages/g/[id]/[key].vue`, `app/pages/hub/w/[id].vue`
- [docs/wiki/web-view.md](../wiki/web-view.md), [docs/wiki/auth.md](../wiki/auth.md)
- [AGENTS.md](../../AGENTS.md): "CSP on the web view", "Work pages are noindex", "Analytics are sent from the Worker", "Password strength…", "A billing webhook…"
