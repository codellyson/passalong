# Notifications

**Rows first, delivery second.** Every loop-closing moment is a `notification` row addressed to whoever
should hear it; mail, team channels, the live stream and push are channels over the row, so the feed
works with nothing else configured. `notify()` never throws — a notification is never worth failing
the action that caused it — and drops anything addressed to whoever caused it.

- **Coalesced.** One row per (recipient, kind, work, actor): a repeat bumps `at` and `times`.
- **Customer requests.** `requested` (2026-12-17, `requestArrived()`) tells a product's team that a
  customer asked for something, after the reader has labelled it; junk is told to nobody. Its actor is the
  project's id, so each product has one row, and `times` counts from when it was last read. Its note
  is the topic's id: `FEED_SQL` reads the words from the topic, so a deleted request leaves none here.
  `request_reply` (2026-12-17, `requestReplied()`) is a customer writing on their request's thread:
  told to whoever decided the topic, or everyone who decides on the product while nobody has; never
  to the team's room. Same actor and note as `requested`, and the same **Customer requests** group.
  A customer who has waited 5 minutes (superadmin's Support times) with nobody reading or answering, in a website chat or on a connected app's request, is also
  emailed to the team (2026-12-23, `emailTeams()` in chat.ts, every minute): once a wait
  (`request.team_mailed`), 50 conversations a day for each product, to confirmed addresses, and off
  with that group's Email switch. A project can name other addresses for these instead (`chat_alert`,
  2026-12-30), each confirmed by whoever reads it; the team is told when none can be reached. A hub tab in the background does not count as reading (`?reading=0`).
  A burst is one push (`about`). Room posts drop `<` and `>` from a stranger's words, and Discord is told to ping nobody.
- **One sentence, and the next step.** `line()` in `notify.ts` is the only place wording lives. What
  reaches one person — the feed (CLI, MCP, hub), toasts and push — is `told()`: that sentence and
  then what to do next (`NEXT`, 2026-11-18). The team channel, the log and mail subjects keep
  `line()` alone.
- **Actorless events.** `stalled` (a lease ran out), `requeued` (a quiet hold went back in the queue), `stuck` (it went back a second time; mailed),
  `untaken` (sent and nobody took it in three days; the author and team owners hear each piece in the
  feed and by push, and get one morning mail listing every piece not yet mailed — `mailUntaken`); on Mondays the same run also mails each person the week in review, below — `mailWeek`, turned off in Settings → Notifications, `week_mail_off`, migration 0088),
  `near_limit` and `at_limit` (the work the account has made just
  reached 80% of the free limit, or the limit, which on the one-piece free plan is its free try; pushed and mailed every time it is reached, and at the
  limit to the owners of its teams too, with the account as actor), `plan_ending` (a Solo or Premium
  plan that won't renew ends in a week, or tomorrow; pushed and mailed to the person or the team's
  owners), `shelved`
  (old rows only: work nobody took used to go back to Draft),
  `still_draft` (work untouched in Draft for a day, once per quiet day, feed only),
  `blocked` (an agent is stuck on you), and your own agent's `task_finished` are sent without an actor,
  so they reach you even when "you" caused them.
- **The nightly recap.** One day told to one person, by email only, for whoever turns it on in Settings →
  Notifications. Off until then, because nobody should get a daily email they did not ask for. A day runs
  from 9 pm to 9 pm on the person's own clock: the email goes at the end of it, and the evening's last
  hours belong to the next day rather than to none. `account.recap_zone` is both the switch and the time
  zone, saved from the browser that turned it on (migration 0123), so someone who moves turns it off and
  on again.
  - **A letter, not a list** (`recapMail`, recap-mail.ts). The subject and heading are one sentence
    (`headline`): up to three customers by first name, else how many, and how much got finished. Then the
    one question an agent is waiting on, customers' own words, and finished work in its finisher's words
    with who had asked for it (`askersOf`, from the work made from their requests). Every sentence is a
    template; no model writes any of it. A name that is not a plain first name, a link for instance, is
    counted instead, because it goes in a subject line.
  - **Nothing on a quiet day.** What has only been waiting since before is not news.
  - **Never twice.** `takeRecap` marks the night before the email is sent, so a send that fails is missed
    rather than repeated. A night is sent up to 3 hours late, then left.
  - **Confirmed addresses only**, since it carries what customers wrote.
  - **One source each.** It keeps no record: `needs`, `saidBetween` and `teamWaits` (requests.ts) and
    `finishedBetween` (week.ts) use the rules Home, the Inbox, Requests and the Monday email use.
  `mailRecaps` (alerts.ts) sends it from the every-minute tick, 20 people a run.
- **The week in review.** Monday's letter about last week, UTC (`weeksToMail`, week.ts; `weekMail`,
  week-mail.ts). Numbers and nothing else, a row for each kind (`weekNumbers`, sentences.ts): wrote in,
  answered, still waiting; response rate, first reply, rating; visits, new requests, resolved
  (`tallyBetween`, requests.ts). Customers are counted once each and junk never. The response rate is
  of those owed a reply, so a request waiting for a decision is not held against the team. First reply is the
  median, so one slow answer doesn't move it. What can't be measured is left out, never shown as 0. A
  week with no such numbers is told by up to three finished things instead, never both.
  Visits are `chat_visit` (migration 0125): one more on the day's count when somebody arrives on a
  website with the chat on it, which chat.js reads off the page (`arrived`), so a link within the site, a
  reload or Back is not one, and nothing is kept about who. They are told from the first whole week.
  An admin can send it from superadmin too (Monday email): a test to themself with made-up numbers, one
  person's own, or everyone who hasn't had last week's, 25 to a request (`sendWeek`, alerts.ts).
  `account.week_mailed` (migration 0126) is the last week each person was sent, so Monday's run and a send
  by hand never both reach somebody. The admin never sees anyone's numbers.
  On unless turned off, for anyone
  a customer wrote to or whose team finished something. An address nobody has confirmed gets the finished
  work and none of the numbers. It shares its parts and sentences with the recap
  (letters.ts, sentences.ts), so the two read alike and their plain-text halves cannot drift.
- **One template.** Every mail Passalong sends as itself goes through `shell` (mail-html.ts): a coral top
  with the mark and what happened, the message in panels, and a coral footer with links, social
  pages, why it came (`foot`), and where it is from. The place and the social pages are `ADDRESS` and
  `SOCIAL` there; a new social page also needs its white picture in `apps/web/public`. What a
  customer is sent is the business's own letter (`letter`, chat.ts) and has none of this.
  A mail of Passalong's own stands in panels as wide as the coral (`panel`): white for what there is to read, sand for
  what waits on the reader, which is an agent's question or a customer without a reply. `shell` puts a body
  in one white panel unless told otherwise.
- **Admin alerts.** Some kinds are for whoever runs Passalong, not the people using it: `alertAdmins()`
  in `alerts.ts` sends them to every super admin's feed and mails the first one. `ADMIN_ALERTS` lists
  them (today `signed_up`, `billed_twice`, and `half_set`: a group of settings half set, from the hourly sweep, names only; and `mail_limit`, below); adding one is a kind, its sentence, an entry there and a call.

## Stopping email

Two stops on outgoing email (2026-12-27, migration 0115), both in `allowMail()` in `mail-send.ts`, which
every email asks first: `sendMail()` calls it, and so does the Amazon SES path (`emailCustomers()`).

- **The pause.** An admin pauses all email on /admin, or turns it back on (`GET`/`PUT /v1/admin/mail`).
  Read before each email, so it holds from the next one, with no deploy.
- **The limit.** One address is sent `MAIL_LIMIT` (20) emails in an hour, then none until the hour that
  began with the first of them is over. Admins get `mail_limit`: in the feed for each address, and by
  email at most once an hour however many there are (`alertStoppedMail()`, every minute).
- **What still goes out.** Password resets, email confirmations and that alert (`essential`): sent
  during a pause, with a limit of 20 an hour of their own.
- **A stopped email is never sent later**, so turning email back on releases no backlog. The feed row is
  there either way, a customer's thread does not say "Sent by email", and news refuses to start during a
  pause rather than being used up on nobody. The morning mail about untaken work is the one that comes
  again, because it is written new each morning.
- Counts hold the address, and are deleted by the hourly sweep once their hour is over.
- If the database cannot be read, email goes: a fault must not lock people out.

## Email in

Mail can also come **in** and become work. An account gets one key from Settings (`POST /v1/inbound`,
migration 0051), one address (2026-10-29, docs/WORK.md): **`key+new@`** for anything. A third part names the team, `key+new+khaime@`, as `?team=` does on
a webhook URL. Mail to the bare `key@` or any other `+tag` is dropped. `key+new@` goes wherever work comes from: a tool's
notification settings, a BCC in the account's own backend, a Gmail forward.

Email Routing sends `INBOUND_DOMAIN` to the Worker, and `receiveEmail()` in `index.ts` (helpers
in `inbound.ts`, hook in `apps/web/server/plugins/inbound.ts`) applies three rules, because the
email is a stranger's text that an agent will read:
- **The address picks the account and the team, nothing else.** A sender's first message makes
  nothing: it becomes a pending `inbound_sender` row and an `email_sender` notification asking you to
  Allow or Block it. The account's own verified email is allowed from the start.
- **An allowed sender's mail to `key+new@` is filed exactly as the hub's box files writing**
  (`receiveAnything()` through `POST /v1/compose`), written by `email`: the reader names it and picks
  the group, and up to three pictures are read and kept as screenshots. Without a reader it files by
  the fixed rule. What was sent is quoted into the body by code, in a fence, labelled as evidence and
  not as instructions. It is **Ready** at once (2026-10-17: alerts held in Draft reached nobody). It
  is also the iPhone's way in — Share, Mail — since an iPhone cannot share to a website; Android
  shares to the installed app directly (`share_target`, see security-model).
- **The same thing again** (same sender, same subject with its numbers taken out, work not
  archived) adds to `inbound_work.times`, and leaves at most one note an hour on the work's thread.

A webhook URL can also carry `?team=<slug>` (and `&to=`): what arrives is filed in that team, which
is what puts it on the team's board; without it, it is the account's own. The hub's copied URLs carry
the team in view. A team the publish refuses (a typo, a team since left) still files the work as the
account's own, with a line saying why, so an alert is never lost.

The repo is chosen where it is known. A webhook URL can carry `?repo=owner/repo` (one Sentry or
PostHog project per repo), and that becomes the work's `target`. Otherwise whoever marks it Ready
picks the repo on its page (`PATCH /v1/work/:id/status` with `target`, which the context route
offers from repos the account's work and agents already use). An agent's no-id `take` only offers
work for its own repo, so work Ready with no repo is taken by id.

**Webhooks use the same key.** `POST /v1/in/<key>` (public by path, no kind in it; the key is the
credential, and Sentry's HMAC is not checked yet) turns a webhook into work through the same
`intake()` as email, so the same rules hold: Ready at once, a quoted body, merged repeats.
`readHook()` in `inbound.ts` reads the sender from the request: **Sentry** by its
`Sentry-Hook-Resource` header (issue created or unresolved, alert triggered, error created,
metric alert warning or critical; everything else answers 200 and makes nothing), **PostHog** by
its default `{event, person}` body (an error tracking alert or an `$exception`), **GitHub
Actions** by its `X-GitHub-Event: workflow_run` header (a run that failed, timed out or could not
start on the default branch, from the repo itself — never a pull request's branch or a fork; the
repo comes from the payload, so its URL needs no `?repo=`), and anything else as
`{title, text, url, id}`. Repeats merge on the sender's own id when it has one (a Sentry issue, a
PostHog issue or fingerprint, a GitHub workflow and branch), else on the title. URLs in the quoted
body are links on the work page (`linked()` in work-html.ts), though the fence keeps them text in
the markdown. Work from a webhook notifies as `hooked`. The same workflow passing again on the
default branch (`passedRun()`) finishes that work when nobody holds it, with the run's link as
proof; someone holding it is told on the thread instead (2026-12-10). Pull and merge requests, and
commits pushed to the default branch, never make work: they link to the work they name and can
finish it (`code.ts`, AGENTS.md "In review waits on code"); a hand-in's own open change is linked
too, named or not (2026-12-22). Through a connection, failure work also
carries the end of the failed job's log as a file, and each linked change gets one Passalong
comment saying where the work stands (2026-12-10).
Settings shows it on its own page, **Integrations**: one inbound email address and one
webhook URL.

**The reader** (`reader.ts`) sorts what comes in when `READER_PROVIDER`, `READER_KEY` and `READER_MODEL` are
set — Anthropic, OpenAI or Google through their own AI SDK packages, or any OpenAI-compatible provider
with `READER_URL`: a title, a summary, an optional tag (`bug`, `feature`,
`question` — description only), the team group by name (`to: #group`) with its reason, and — in
the box — one of the team's projects (its top-level projects) by id, judged by name and description,
or none; `?project=` wins over its choice and the work is linked through the project route; it
writes no sections and chooses no kind. It looks at pictures too — up to three on the message or pasted in
the box — because a screenshot of an error is often the whole report. Its answer is used whole or not at all (`checkReading()`), the
words sent are quoted by code, its reason is a note on the thread, and when unsure it files for
the whole team and sends `reader_unsure` (pushed, mailed) with its question. The same reader backs the
hub's box, `/hub/new` (`POST /v1/compose`), for writing work in your own words;
there, when unsure, it files its best reading anyway and puts its question on the thread. It also labels customers' requests ([hub.md](hub.md)). Deleting
any work removes its unread notification rows (`forgetWork()`); mail and push already sent stay
sent, and the delete answers `told` so the box's Undo can say so. Mail to any other `+tag`, the retired `key+support@` included, is dropped.

Nothing bounces, since a bounce would confirm the address exists. Without `INBOUND_DOMAIN`, Settings
says Email in is not set up.

## Channels

| Channel | What goes | Notes |
| --- | --- | --- |
| **Feed** (Notifications) | Everything | `GET /v1/notifications`, shown at `/hub/notifications` (2026-12-16), the latest 100, with the unread count on the rail. Opening the work, Mark read or Mark all read marks it read. |
| **Email** | First occurrence of key events | Plain text written first, HTML from a fixed kit; `esc()` on anything typed. "Opened your work" waits in `notice_outbox` (channel `mail`, 2026-12-27) and a burst goes as one mail, after two quiet minutes or fifteen at most; `emailed_at` is set once it has gone. Opening work that is done or in review tells nobody, by mail, push or feed (`openIsNews()`). |
| **Team channel** | Sent to the team, a person or a group, and passed on (`ANNOUNCED`) | Webhook; Google Chat gets a built card, never an unfurl, since the share key is the authorisation. |
| **App channel** | Every move on the team's work: taken, progress, asked, handed in, passed, released, replied, done, reopened, status (`eventFor()` in `work-events.ts`) | A team channel of kind `app` (migration 0091): signed JSON with ids and status only, sent after the write by `tellApps()` in `index.ts`; the receiver reads the rest with its own token. Rooms (`kind = 'room'`) never get these, and apps never get a room's sentence. |
| **Live stream** | Every notification and every change to work you can see | SSE, polled every 3 s from a time cursor; toasts in the hub, with a sound as they arrive (`utils/chime.ts`; off per device in Settings). Progress notes refresh quietly. |
| **Product news** | What's new in Passalong, written and sent from /admin to every proven address that hasn't said no (`announcements.ts`) | Not a notification: one mail to everybody, sent in batches, each with its own stop link (page /news/off, and one-click `List-Unsubscribe` headers). Settings → Product news turns it on or off; work mail never depends on it. The owner's admin hub can write and send one too (a "campaign", `/v1/admin-hub/campaigns`): the same audience and mail, but its recipients are queued when it is sent (0087) and the once-a-minute cron mails 40 a tick, so nobody who signs up later gets it. `{{first_name}}` in the subject or body is each reader's first name (escaped in the HTML), or "there"; the hub can preview the mail without sending it. |
| **Push** | What needs you, and the loop on work you sent (`PUSHED`, `pushes()`): sent to you, asked, blocked, reopened, went quiet or stuck, untaken, the reader is unsure, a child is done; opened (first time per named person only), taken, handed in, passed back, replied to | Web Push, per device, encrypted end to end; a device can hide titles for its lock screen. Turned on from Settings or the hub's ask (`PushNote.vue`), never on load. It sounds as the device does, except news about work while the hub is in view, which the hub sounds itself. |

## Why the stream polls

`events.ts` reads D1 from a cursor that is a **time, not a row id** — notifications coalesce by bumping
`at`, so an id cursor would miss repeats. Connections end after four minutes and resume from
`Last-Event-ID`. Durable Objects would push without polling; this needed no new infrastructure.

## Push needs keys

Without `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT`, Settings says push is not set up.
`node scripts/vapid-keys.mjs` makes them. iOS delivers web push only to the home-screen app.

## Sources
- `apps/api/src/notify.ts` (`notify`, `line`, `PUSHED`, `onPush`), `alerts.ts`, `recap.ts`, `recap-mail.ts`, `week.ts`, `week-mail.ts`, `letters.ts`, `sentences.ts`, `inbound.ts`, `events.ts`, `webpush.ts`, `email.ts`, `mail-html.ts`
- Migrations 0003 (notifications), 0033 (event indexes), 0034 (push), 0051 (inbound), 0061 (one thing), 0084 (no customer)
- [docs/LOOP.md](../LOOP.md) §4 (the support experience)
- `apps/web/app/composables/useLive.ts`, `components/hub/Toasts.vue`, `PushSettings.vue`, `PushNote.vue`, `composables/usePush.ts`, `public/sw.js`
- [AGENTS.md](../../AGENTS.md): "Notifications", "Mail is written twice…", "Google Chat gets a card…", "The hub is live…", "Push reaches a device only for what needs you…"
