# Auth

`apps/api/src/auth.ts`. Three credentials, one rule: **only hashes are stored** — of passwords,
tokens, session ids and reset codes alike. A database dump should let nobody in.

## Passwords

PBKDF2-SHA256 at 100,000 iterations, which is the Workers runtime's ceiling. The record is
`pbkdf2$<iterations>$<salt>$<hash>`, so the cost is stored per password: raising it later, or
moving to another KDF, can happen per account on next sign-in without invalidating anyone.

`passwordProblem()` is the whole policy:

- at least `MIN_PASSWORD` (8) characters — NIST SP 800-63B's floor
- at most 200
- not only spaces

No character classes. Length and a breach check do more than a zoo of required symbols, and the
rule does not announce itself in the UI: there is no length hint and no `minlength`, because that
pushes policy at someone before they have done anything wrong. The error appears on submit, in the
form's own styled error element.

`isBreached()` checks Have I Been Pwned's Pwned Passwords range API: the first five characters of
the SHA-1 are sent, never the password, with `add-padding: true` so response sizes leak nothing.
**A network failure means not breached** — the check fails open, because refusing to let someone
sign up when a third party is down is worse than accepting one weak password.

## Tokens

`pa_…`, minted by `POST /v1/tokens` and by `POST /v1/accounts`. Shown once; only `sha256` is kept.
Used by the CLI and by MCP servers. Named and revocable from the hub — `last_used` is recorded so a
stale one is identifiable.

`passalong login` signs in from the browser (migrations/0043_device_login.sql): the CLI shows a short
code and opens `/device`, a signed-in person compares the page's code with the terminal's and
approves, and the CLI, polling, is handed a token named for the machine. The token is made at that
last step and never stored: the row holds only the sha256 of a secret the CLI keeps, so what is in
the table for ten minutes can recognise the right caller and cannot be one. It needs no terminal to
ask on, so an agent can start it and tell the person which page to open. `passalong login --with-token` reads
a token from stdin for a machine with no browser; a token is never taken as an argument, because
that lands in shell history, and the CLI never prints one. Password sign-in from the terminal is gone.
Either way, the thing kept on
disk is a credential that can be revoked from the hub without changing it. It used to mint an anonymous
account instead — no email, no password — which meant the CLI quietly made accounts that could only
ever be reached from the one file they were written to. `POST /v1/accounts` still makes those, for
the invite page, which mints before it claims — and only when the body names a real invite code (a
link is not used up by the first person through it). Open, it made 96 accounts in two days from callers that were not people, none with
an email or any work.

## Several accounts on one machine

The CLI's config keeps logins by name under `accounts`, with `active` naming the default;
`token`, `api` and `team` at the top of the file stay a copy of the active one, so older readers
and older CLIs sharing the directory keep working. A call is made as, in order: `PASSALONG_TOKEN`,
`PASSALONG_ACCOUNT` or `--as` or `use_account` (this process only), then the default. With two or
more logins and nobody having said which, a person at a terminal gets the default; a process with
no terminal (an agent, the MCP server) is refused with the names and told to ask the person. The
refusal is the prompt, because an agent cannot be asked a question but can be told to put one. The
SessionStart hook says it at the start of a session. The server knows nothing of this: they are
separate accounts, and the CLI chooses which token to send. `team` is kept per account.

## Sessions

`pa_session` cookie: `HttpOnly; SameSite=Lax; Path=/`, 30 days, and `Secure` **except** on plain
http so `wrangler dev` on localhost can hold a session. No `Domain` attribute, so it is host-only
and does not leak to subdomains.

Signing in through the hub drops any pasted token: the cookie is the credential from that point,
and a stale bearer header would otherwise keep authenticating as whoever that token belongs to.

## Turnstile on the sign-in screen

Signing up, signing in and asking for a reset link each make an account, try a password or send
mail to an address the caller typed, so the hub's three forms carry a Cloudflare Turnstile widget
(`app/composables/useTurnstile.ts`) and the API checks the token with Siteverify before anything
else (`apps/api/src/turnstile.ts`). The widget is managed with `appearance: "interaction-only"`:
it takes no room and asks nothing of nearly everybody.

- **Only those three.** The CLI signs in through the device flow and the MCP server through a token
  or OAuth; neither can show a widget, so nothing they call is checked. The other open routes are
  gated by a secret only the right caller holds — a reset code, an invite code, an unsubscribe token
  (also posted by mail providers, RFC 8058), a device verifier — and are rate-limited where they
  make something.
- **A token opens one form on one host.** Siteverify's `action` must be the form's and its
  `hostname` must be the request's own (the hub and the API are one origin). Tokens are single-use,
  so the hub resets the widget after every attempt.
- **Off until configured, then closed.** With `TURNSTILE_SECRET` unset there is no check and the
  hub shows no widget unless `NUXT_PUBLIC_TURNSTILE_SITE_KEY` is set — set both together. Once the
  secret is set, a missing token or an unreachable Siteverify is a 403. One without the other is
  named on `/health` (503) and to admins (`halfSet()` in `apps/api/src/config.ts`).
- **Test keys work on localhost only.** Cloudflare's always-pass test keys (in
  `apps/api/.dev.vars.example`) answer for `example.com` with no action; the API accepts that only
  when the request is for localhost, so a test secret left in production refuses everyone.

## Reset codes

Emailed, single-use, one hour. The code rides in the URL **fragment**, which is never sent to the
server and so never lands in a log — the same trick `passalong hub` uses for the token. Changing a
password signs out every other session on the account.

`POST /v1/auth/forgot` answers identically whether or not the address exists. Keep it that way; a
different response is an account-existence oracle.

## What each credential can do

| | Read work | Publish | Manage tokens | Change password |
| --- | --- | --- | --- | --- |
| Share link (`/w/:id/:key`) | that one work | no | no | no |
| Bearer token | yes | yes | yes | yes |
| Session cookie | yes | yes | yes | yes |
| Product key (`pr_…`, [api.md](api.md#requests)) | no | no | no | no |

A product key sends and reads one project's customer requests and nothing else. There is no read-only credential. A share link is the closest thing, and it is per piece of work.

## Connecting an app to one team (OAuth scope `connect`)

An app such as a ticketing system can connect to a team with one click instead of asking its owner
to paste a team slug, an inbound key and a channel secret. It uses the same authorization endpoint as
connectors, with `scope=connect` and a `status_url`. That address must be https (or http on
loopback) on the same host as the app's `redirect_uri` (`connectTarget()` in `apps/api/src/oauth.ts`).
`/oauth/consent` then asks which team: only teams the person owns are offered, since only an owner may
add a channel. Approving stores the choice on the code (`oauth_code.connect`, migration 0092) and makes
nothing yet.

Redeeming that code at `/v1/oauth/token` (PKCE as usual) returns no token. It returns
`{ connect: { team, team_name, key, channel_secret } }`:

- the account's inbound key, made if it has none and never replaced, because replacing it stops every
  address already using it;
- the secret of a new app channel on the team, posting to `status_url`.

A code nobody redeems leaves nothing behind. The app ends up holding a key that files work and a
secret that checks the team's events, and nothing that reaches the account. Removing the channel in
the team's settings disconnects it.

## Email verification

Every signup, and every change of address, sends a link to confirm the email (migration 0050). Only
the sha256 of the code is stored, in `email_verify`, beside the address it was sent to, so a link
sent before an email change cannot verify the new one. `GET /v1/auth/verify/:code` is public (the
code is the credential), sets `account.email_verified`, and redirects to the hub. A used password
reset link marks the address verified too. Verification is recorded, not enforced: nothing is
refused to an unverified account.
