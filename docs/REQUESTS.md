# Requests: what a team's customers ask for becomes work

**Version:** 0.1  **Date:** 2026-12-16  **Status:** Step 1 of §10 is built (`apps/api/src/requests.ts`, migration 0101, `/hub/requests`). So are the public docs page, `/docs/api`, and events (`tellProducts`, migration 0102) and the classifier (`askSorted`, migration 0103). Support threads are built too (§3, migration 0105), and priority and attachments as links (migration 0106).

A team's own app sends in what its customers ask for. The requests wait in one list, off the board, until a person decides. What they choose to build becomes work, and the app hears what was decided so it can tell its customers. These are requests about the team's products, never about Passalong.

## 0. What Requests is not

Requests is where a customer's ask meets the work. It must never become a CRM or a helpdesk like
Zendesk, Freshdesk or Intercom. That is decided (2026-12-17) and holds for every feature after it.

**The test.** Before building anything for Requests, ask: does it move this customer closer to an
answer or a fix, or does it help run a support team? The first is in. The second is out, however
often it is asked for.

**In** (the customer gets an answer or a fix):

- Threads with the customer on a request, both ways, and attachments on them.
- Support states on a request: open, waiting on the customer, resolved.
- Priority, so urgent work rises on the board.
- The agent drafting a reply from the project's documents.
- A request becoming work, and the customer told when it ships.
- Telling the team when a customer replies.
- An **Inbox** page (2026-12-31): every conversation in one list, whoever waits for an answer first. It
  replaced **Chat** and **Needs reply**, which listed the same things twice. Nothing is assigned in it,
  and mail to the team's own addresses is never read into it.
- A chat on the business's own website (§4c), decided 2026-12-22: it is how a customer without an app
  to write from raises a request, and it stays open until that request is closed.
- Guides in the chat (§4c), decided 2026-12-30: a project's documents that somebody chose to show, read
  and searched inside the chat window, because one can answer a customer before anybody has to.
- One rating each time a chat conversation closes, asked in the chat or by email (§4c), shown on that
  conversation and nowhere else.

**Out** (it runs a support team or manages customers):

- Contact or company records, deals, pipelines, lead scoring, customer histories kept for their
  own sake. Passalong stores who asked (`from`), never a customer database.
- SLAs, breach alerts, escalation rules, business hours.
- Seats or pricing for support agents, shifts, round-robin assignment.
- Canned replies and macro libraries.
- Agent performance reports, and ratings added up by person or team.
- Phone, social inboxes, a shared support mailbox, and a queue of live chats to staff.
- A public help centre or knowledge base: a site of articles with pages, categories or view counts of
  its own. Guides are read in the chat and nowhere else.

**Grey, decided case by case against the test:** replies going out by email are in; a shared inbox
is out. Reporting on time from ask to fix is in; tickets per agent is out.

**Three places, by what a person does there** (2026-12-31). **Inbox** is who to answer. **Requests** is
what to build or fix, so a question is not in it: a question wants an answer, and becomes a request only
when a person labels it a feature or a bug. **Channels** is how customers reach the team: its website
chats and connected apps.

**Holding the line.** Price per team, never per support seat. When a customer asks for something
that is out, the answer is to connect their helpdesk or CRM through the webhook (§4): Requests stays
where support meets the work, not the support desk. If asks start coming from support managers
rather than the people who build, the product is drifting.

## 1. Words

| Word | Meaning |
|---|---|
| **Product** | One of the team's projects. A request is always about one. |
| **Request** | What one customer asked, once. The app names it with its own id. |
| **Topic** | Requests that ask for the same thing. The hub shows one row per topic. The app never sees topics. (Not "group", which is already a set of people in a team.) |

The app only ever uses **its own ids**. When two requests are joined in the hub, nothing the app stored goes stale, because it never stored an id of ours.

## 2. The product key

`/v1/in/:key` is not enough here: its key belongs to one person, so it changes when they make new addresses and dies with their account. An API token is too much: it reaches everything its person can.

So each product gets its own key, `pr_…`, made under **Channels, API** by whoever made the project or a team owner, shown once and kept as a SHA-256 like a token. It can send requests for that product, read them back and delete them. It cannot see the board, other products or other teams. A product can have several keys, so one can be replaced without a gap.

**Change app** (2027-01-01) moves a connection to another app in the same space: its keys, its webhook and
every request it sent go together (`POST /v1/projects/:id/app/move`), because the team's code reads those
requests back with the same key. Work made from them, website chats, alert addresses and customer email stay.
It is refused when the other app has a key or webhook of its own, or requests with the same ids. Requests that
were never emailed about are not emailed about from the other app's address.

Sent as `Authorization: Bearer pr_…`, from a server. The routes send no CORS headers, so a browser cannot call them and a key is not tempted into a web page.

## 3. What the customer's app calls

### Send a request: `POST /v1/requests`

```json
{
  "id": "81",
  "text": "I do invoices after the kids are asleep and the page lights up the whole room. Dark mode please.",
  "title": "Dark mode",
  "from": { "id": "cus_42", "name": "Maya Lindqvist", "email": "maya@example.com" },
  "type": "feature",
  "url": "https://app.example.com/requests/81"
}
```

| Field | | |
|---|---|---|
| `id` | required | The app's own id for it. 1 to 100 characters. |
| `text` | required | The customer's own words, up to 8,000 characters. Never rewritten. |
| `title` | optional | Up to 120 characters. Left out, the reader names it, or the first words of `text` do. |
| `from` | optional | Who asked. `id` is the app's id for the customer; `name` is what the hub shows. Left out, the hub says "Someone". `email` is optional, shown to the team so they can follow up outside the app, and never sent back in an answer or an event. |
| `type` | optional | `feature`, `bug` or `question`. When the app says, it is believed. |
| `url` | optional | Where it is in the app. `http` or `https`. |
| `priority` | optional | `low`, `normal` (default) or `urgent`, as the app or its customer says. A topic is as urgent as its most urgent request, and urgent topics come first in every list. Passalong does not judge it. |
| `files` | optional | Up to 10 links to files the app keeps: `[{ "url": "https://…", "name": "shot.png" }]`, or plain `https://` strings. Passalong stores the links and never the bytes, so a customer's screenshot stays in the app's storage and under its rules. The hub shows them as links and never draws them. A message takes `files` too. |

Answers `201` with the request (below) as soon as it is stored. Sorting happens after, so a slow or failed model never slows or loses one.

Sending the same request again answers `200` with it as it is and changes nothing, so a timeout is always safe to retry. A different request under a used `id` (other text, another `from.id` or other file names) answers `409` and is not saved: two servers sharing one product would otherwise lose requests without either knowing.

### The conversation: `/v1/requests/:id/messages`

A customer and the team can write to each other on one request (§0). The thread belongs to that
customer's request, not to the topic: everyone who asked for the same thing has their own.

`POST /v1/requests/:id/messages` `{ "id": "m-1", "text": "Still broken on 90 days." }` is the customer
writing. `text` is up to 8,000 characters and required unless there are `files`; `id` is the app's own id for the message,
optional, and makes a retry safe (`200` with the message as it was, `409` if the text or file names differ). Answers `201` with
`{ id, author: "requester", text, at }`. It sets the request's `state` to `open` and tells the team.

`GET /v1/requests/:id/messages` answers `{ state, messages: [{ id, author, text, at }] }`, oldest
first, up to 500. `author` is `team` or `requester`. Who on the team wrote is never sent.

`state` is the conversation, apart from the work's `status`: `""` until anyone writes, then `open`,
`waiting` (on the customer) or `resolved`. A team reply sets `waiting`, and **Resolve**
sets `resolved`; a customer's message sets it back to `open`; **Shipped** resolves every open conversation in the topic. Every request the app reads
carries it.

### Read one: `GET /v1/requests/:id`

```json
{
  "id": "81",
  "status": "planned",
  "reason": "",
  "from": { "id": "cus_42", "name": "Maya Lindqvist" },
  "title": "Dark mode",
  "created": "2026-12-16T15:26:00.000Z",
  "changed": "2026-12-16T16:02:10.000Z"
}
```

| `status` | The customer can be told |
|---|---|
| `received` | We have it. |
| `planned` | We're going to build it. |
| `started` | Somebody is on it. |
| `shipped` | It's there. |
| `declined` | Not now, and `reason` says why. |

`title` is the app's own, or ours when it sent none. How a request was sorted, how many others asked, who is working on it and what the work says are the team's business and are not in the answer.

### Read many: `GET /v1/requests`

`?from=cus_42` for one customer's requests, `?status=planned`, `?changed_after=<time>`. Oldest change first, 100 at a time: `{ "requests": [ … ], "next": "…" }`, and `?cursor=` takes `next`; `""` is the end.

`changed_after` is also how an app catches up after being down for longer than events are retried (§4).

### Delete one: `DELETE /v1/requests/:id`

Removes the customer's words and name, for when they ask to be forgotten. `204`, also when it was already gone. Work already made from it stays, without their words, and a topic left with no requests and no work goes too.

### When it refuses

`{ "message": "…" }`, as everywhere in the API.

| Code | When |
|---|---|
| `400` | A field is missing, too long or the wrong shape. The message names it. |
| `401` | The key is wrong or was removed. |
| `404` | No request with that id in this product. |
| `413` | Over 64 KB. |
| `429` | Over 120 a minute for the product. `Retry-After` says when. |

A lapsed team still receives requests: losing a customer's words is worse than holding them. Nobody can decide on them until the plan is back.

## 4. What Passalong tells the app

Each product can have one address, set beside its key, with its own secret. One event, sent when `status` changes:

```json
{
  "event": "request.changed",
  "status": "declined",
  "reason": "We're keeping to cards and bank transfers this year.",
  "requests": [{ "id": "81", "from": { "id": "cus_42" } }, { "id": "97", "from": { "id": "cus_63" } }],
  "at": "2026-12-16T16:02:10.000Z"
}
```

Everyone who asked for the same thing is in one event, up to 100; more go in further events. Signed exactly as today's events (`Passalong-Signature`), so `fromPassalong` checks it unchanged.

`reason` is the one thing a person wrote that an event carries. Work events carry none on purpose. This one is written for customers to read, and without it an app would make a call for each of them.

Sent by the every-minute tick, once a change is 30 seconds old, so an Undo never reaches a customer. Nothing is queued: each request keeps the `changed` its app was last told, and what is behind is sent. So an event that fails is simply still there, and is tried again after 1, 2, 4 and up to 60 minutes, for 3 days. (The first design sent each once. A missed **Shipped** would be a customer never told, and this way costs less code.) It can arrive twice, so an app compares the status with its own.

A second event, `request.message`, is sent for each team reply, as soon as the tick runs, with the
same retries:

```json
{
  "event": "request.message",
  "request": { "id": "81", "from": { "id": "cus_42" }, "state": "waiting" },
  "message": { "id": "8k9wazyjc6vx", "author": "team", "text": "Which date range?", "files": [], "at": "2026-12-17T19:40:02.000Z" }
}
```

`files` are the photos and PDFs on the reply, as `{ url, name }`; a PDF's link ends in `.pdf`. A reply to an app's customer always has words,
because an app may show only those.

`request.changed` carries each request's `state` beside its `id`, and is also sent when only the
conversation's state moved.

Set on the connection's **Webhook** tab (Channels, API) by whoever may hold the key. Changing the address keeps the secret and what is still to be sent; removing it and adding it again makes a new secret and starts from then.

## 4b. Emailing the customer

A product can email its customers from the team's own address, so a customer who asked inside the
app hears back in their inbox and can answer there. Set on the connection's **Emails** tab (Channels, API) by
whoever may hold the key. Built for company Q (2026-12-18). Sent through Amazon SES, because
Cloudflare Email Service sends only from domains on Passalong's own account
(`apps/api/src/customer-email.ts`).

**What goes out.** Only to requests sent with `from.email`, and only what happens after the address
is verified, never a backlog:

- Each team reply, signed with the writer's name and the sender name, and a line saying when the
  customer asked.
- **Shipped**: "This is now live: …". **Not now**: the reason the team wrote. Each once.
- Internal notes never go out. Resolved and waiting send nothing, except that a website chat that
  closes asks how it went, as §4c says: in the email with the reply or **Shipped** that closed it, or
  in a short one of its own 3 minutes after. Its links open the chat, on the business's website or the
  chat's own page. These emails have no link that stops them, as none from this address do; a customer
  who stopped the chat's emails gets none.

Sent by the every-minute tick once a reply or decision is 30 seconds old, as the webhook is. An
email SES refuses for good is marked failed and not retried; throttling waits for the next run.

**How it looks.** From `"Acme Support" <support@acme.com>`, subject `Re: <request title>`, with
`In-Reply-To` and `References` so each mail client keeps one conversation. Decisions carry
`Auto-Submitted: auto-generated`. One line at the bottom says **Powered by Passalong**, linking to
`passalong.dev/?ref=customer-email`; no Passalong address appears anywhere. Paying customers will
not accept more than that line.

**How replies come back.** Reply-To is `<token>@reply.<domain>`, one random token per request. The
team points `reply.<domain>`'s MX at SES receiving, a receipt rule posts each message to SNS, and SNS
posts it to `POST /v1/hooks/ses`. A reply is kept only when SPF or DKIM passed, it is from the
request's own `from.email`, and no machine wrote it. Quoted history is cut, the message joins the
thread, the request waits in the **Inbox** again and the team is told, as a reply through the API
is. The team's own mailbox is never touched, which keeps this on the right side of §0: no shared
inbox, and email to any other address is dropped, never bounced.

**Setting it up.** The team enters the address and a sender name. Passalong registers the domain
with SES as the project's own tenant (`prj-<project>`, so one project sending badly is paused on its
own) and shows four records: three DKIM CNAMEs and the reply MX. **Check now** asks SES about DKIM and
DNS about the MX. Emails start when both pass. One project per domain, and a domain SES already
knows from elsewhere (Passalong's own, or another product's) is refused.

**Bounces and complaints.** SES's configuration set reports them to the same hook. A hard bounce or a
spam complaint stops emails to that customer, and the thread says why.

Attachments on a team reply are links under its words.

Left out for now: attachments on a customer's emailed reply (the thread keeps text only), a customer's own SES
account (Kowa's role-based sender ports over when one asks), and choosing which events are emailed.

## 4c. Website chat

One script on the business's own website (`apps/web/public/chat.js`), so a customer can write without
an app or an account. Each conversation is a request with `request.chat` set: decided, built and
shipped in the same place. A conversation, the form that starts one and a guide end with
**Powered by Passalong**, linking to `passalong.dev/?ref=website-chat`; the three tabs don't (2026-12-30), where it
read as one more tab. Server side in `apps/api/src/chat.ts`,
migration 0108, set up at `/hub/channels?setup=chat`.

**The window** is laid out as Intercom's Messenger is, because customers already know it (2026-12-30).
Three tabs: **Home** (the greeting, a new reply or the latest open conversation, the choices, three
guides), **Messages** (every conversation, and a button that starts one) and **Help** (the guides and
their search; only when there are any). A conversation, a form or a guide opens over the tabs, and Back
returns to the one it was opened from. The chat button stays in view and closes the window, except on a
phone, where the window fills the screen. In a conversation, what one person writes within ten minutes
is one group with their name and the time under it, and whoever answered last is at the top. No "active"
time is shown, because nothing records one. Only the layout is Intercom's: §0 still decides what goes in it.

**What a business chooses** (migration 0110, `website_chat.look`, checked by `readLook`):

- **Rows:** one to five things a customer can choose. Each starts a conversation, with its own message
  box hint and its label in Requests, or opens a link. At least one starts a conversation.
- **Appearance:** any hex colour, white, black or automatic text on it, a logo, a solid, gradient or image header, light, dark or automatic
  theme, rounded or square corners, bottom left or right, a small, medium or large chat button, and words on it. No custom CSS:
  it would break as the widget changes, and could hide **Powered by Passalong**.

**The settings page** (2026-12-30) has four tabs with one Save for all of them: **Content** (name, greeting,
hours, rows, guides), **Appearance**, **Replies** (who customers see, avatar, sound, email) and **Share** (link,
domain, website and code, the developers' parts, turning it off). Each setting is one `ChatSetting.vue`: its
name on the left, the control on the right.

**Starting.** A first message always needs an email, asked for in the same form and checked by the server
(2026-12-30). Without one, whoever leaves before the reply is lost, and a business can't follow up a lead.
It is asked for once, never inside a conversation, and there is no setting for it. A signed-in
customer's name and email come from `data-customer`. Closing the window on an unsent form brings back
the tab they were on; what was typed is kept.

**Opening it from the business's own button:** `WebsiteChat.open({ topic, text })`. `topic` is a row's
title, in any case, and opens that form; `text` fills the message in. Nothing is sent. Text the customer
typed is never replaced. An unknown topic opens the first screen and says so in the console. The script
is `async`, so `WebsiteChat` doesn't exist until it arrives. The code the hub and the docs give starts with
one that keeps the press in `WebsiteChat.asked`, and the chat opens with it (2026-12-30).

**Who customers see** (`look.who`): the first names of the team, or the business's name only, with an
avatar of its own (`look.avatar`). With names hidden the server never sends them, to the widget or in
either kind of email; the hub still says who wrote each reply. It covers the website chat, not requests
from the business's own app, which never carry a name.

The logo, header image and avatar are `chat_photo` rows with `chat = 'look'`, swept a day after nothing uses
them. SVG is refused, because it can carry a script.

**Guides** (migration 0118, `chat_guide`). A document stays private until somebody who manages the
project, signed in to the hub, presses **Show to customers** on it. An agent can write one but never
show it. Customers see the version that was shown, under the name it had then: later edits wait until
somebody shows them. Moved to another project, it stops being shown. A guide shows in every chat of
its project, up to 50 of them, 40,000 characters each.

Home lists three, in the order they were first shown, and with more it offers **Search for
help**, which opens the Help tab (`GET …/guides?q=`, by words in common, names first). A guide opens in the window
(`GET …/guides/:id`), which widens for it unless the customer made it narrower, and ends with **Ask us**.
It says who saved that version, named as replies are (`look.who`), and when it was shown. Three headings
or more get a table of contents. The server sends it as pieces the widget draws
(`apps/api/src/guide.ts`), so nothing is ever put in as HTML: comments and HTML in a document are left
out, a link to another guide opens it, and a link to the hub is only its words. A picture is a link, as
in the hub, and one kept in Passalong is left out.

**Several chats on one project** (migration 0116), such as sales and support: **New chat** in Chat →
Settings, for any project or a new one. Settings opens on the list of chats that are on; turned off, a
chat leaves it. Each has its own name, look, link, domain, code and signing
secret (`/v1/projects/:project/chats/:chat`, `new` for one not saved yet; `/chat` is still the first).
A conversation stays in the chat it was started in (`request.widget`): the other chat never lists it,
even to the same signed-in customer, and its emails carry its own chat's name and look. Read which
chat a conversation is in from the `conversation_chat` view, never by project: once a chat is turned
off, its conversations fall to the project's oldest one, so their customers still hear back. A page
of a website can show one chat. The daily limits below are the project's, over all its chats.

**Without a website** (migration 0111). The same chat has a page of its own, drawn by the same script
with `data-page`: always open, filling a phone, nothing to close. The website is optional when there is
one. Two addresses, set at Chat → Settings, and copied at the top of the Chat page, where each chat has its own line:

- **A link**, `/chat/<slug>`. Made from the chat's name when it is first saved, can be changed or turned
  off. Names that read as Passalong's own are refused. Never indexed and never framed.
- **The business's own domain**, a subdomain with one CNAME to `<chat id>.<CHAT_DOMAIN_TARGET>`. The id
  in the record is the proof: it goes live only once its DNS names that chat and its certificate is
  active, so asking for somebody else's domain does nothing, and a domain whose DNS moves to another
  chat follows it. Looked for every minute for three days (`connectDomains`), then on **Check now**.
  A business's domain answers `/` and nothing else, so the hub never opens there. Offered only where
  docs/DEPLOY.md's keys are set.

A conversation started on one address is not on the other, because each browser keeps its token per
address. The email's link opens it on either.

**Who can read what.** The script's `data-id` is public and opens only the chat's name and look.
An `Origin` can be forged outside a browser, so the website check keeps other sites from using the
chat and is never what protects a conversation. That is one of two things:

- A visitor's token, made at random in their browser when they first send something. Only its
  SHA-256 is stored. Another browser or cleared storage gets back in only from an email (below).
- `data-customer`, a JWT (HS256, `sub` and `exp` required) signed on the business's server with the
  chat's secret, which finds the same conversations on any device.

The team is told that somebody is writing, never what, until it is sent.

**Limits**, per address and minute: 240 calls, 20 sent, 5 new conversations. Per product and day: 500
conversations and 500 photos. Photos are at most 5 MB, four to a message, kept under `chat/` in the
screenshots bucket, and deleted by the hourly sweep once unsent for a day or once their request is gone.

**Kept apart from the app.** `/v1/requests` never lists chat requests, and the webhook is never sent
them: their ids mean nothing to the app. The team deletes one from its conversation.

**Where a customer wrote from** (migration 0114, `request.visitor`, `visitorOf`). City, country, time
zone, device and browser, read from Cloudflare's `cf` and the user agent of the first message, and
shown in Details. Noted once, never the IP address, never followed, and deleted with the request. An
app's requests have none: they come from its server.

**Emailing a customer who left** (migration 0109). Replies, **Shipped** and **Not now** that the
customer has not opened are emailed once the team has been quiet for 3 minutes (an admin can change it, §4d), at most 15 after the
first, so replies close together are one email. Read from the conversations by the every-minute tick
(`emailVisitors`), never queued. Nothing older than 3 days is sent.

- **From** the business's name on our own address, through Cloudflare Email Service: `CHAT_FROM`, or
  `EMAIL_FROM` without it. A project with its own verified address (§4b) sends from there instead, and
  this sends it nothing.
- **Answering by email.** Each conversation has its own address, `chat+<token>@INBOUND_DOMAIN`
  (`request.reply_token`), set as Reply-To. It works for as long as the conversation exists. Email
  Routing hands the message to `receiveEmail`, and `takeEmail` (`chat.ts`) puts it on the thread like
  any message, which opens a closed conversation again. Only the address the customer gave may write.
  Quoted text, signatures and automatic replies are dropped; photos are kept under the chat's limits,
  and any other file is named in the message. Somebody writing from another address, or sending more
  than 15 MB, is told so once a day for each conversation, with a link to the chat and nothing from
  the conversation. Without `INBOUND_DOMAIN` the email says replies aren't read.
- **The button** goes to the page they wrote from, with a random code after the `#`, which browsers
  never send to a server. The script takes it out of the address and trades it for access to that one
  conversation (`POST /v1/chat/:chat/open`, `chat_access`). It works for 30 days and more than once,
  because mail scanners open links and people have two devices. Whoever has the email can read the
  conversation. Only its SHA-256 is stored.
- **Stopping them:** a link in each email and the mail app's own Unsubscribe button (RFC 8058). It
  covers every conversation that address has with the product. The thread says so.
- **How it went.** The first email after a conversation closes asks **How did we do?**, with the
  chat's five answers as links, drawn as the chat draws them: a face over each word (`question` in `chat.ts`). An answer opens the conversation with that
  choice filled in, and the customer presses **Send rating** there: mail scanners open every link, so
  opening one records nothing. It is kept for the last close even when they, or the team, have written
  since and the conversation is open again. The chat shows them the rating they gave, under that close. Asked once for each close (`request_close.mailed`, migration 0117), and
  not of somebody who rated it, opened it again, or had the chat in front of them when it closed.
  - Closed by **Reply and resolve** or **Shipped**: in that same email, never a second one.
  - Closed with no words: a short email of its own, "We've closed this conversation", 3 minutes later.
    It is worth sending because a customer who left has no other way to learn that nobody is still
    working on it, and that a reply opens it again. Only when the team told them something since the
    last close (`close_to_ask.answered`), so a "thank you" that opened it, or a conversation nobody
    answered, sends nothing.
- **When they don't answer**, they are reminded and then it closes: §4d.
- **Against abuse:** only when whoever made the project, or a team owner, has confirmed their own
  email, and at most 200 a product a day. These share a sending domain with sign-in emails.

A server without the `EMAIL` binding (local) sends none and does not say it will.

**Emailing the team when nobody has read a message** (`emailTeams`, migration 0113). A customer who has
waited 5 minutes with nobody reading or answering is emailed to the team once a wait, at each person's
own confirmed address, unless they turned **Customer requests** emails off. It covers a website chat and,
since migration 0120, a request a connected app sent (§3), whose thread counts as read once a person
opens it in the hub. Junk is told to nobody, and a decision on the topic ends the wait.

**Email alerts to** (migration 0119, `chat_alert`, `/v1/projects/:id/alerts`) sends those emails to up to
five addresses instead, such as a shared inbox. One list for a project, set under **Replies** in its
chat's settings or on the connection's **Emails** tab (Channels, API).

- An address is sent nothing until somebody who reads it confirms it, because the emails carry
  customers' words. The link opens a page with a button: mail scanners open every link, so opening it
  changes nothing. The person adding their own confirmed address needs no link.
- The team is emailed as before until one address is confirmed, and whenever none of them can be
  reached (refused for good, or past the hourly limit), so a customer is not missed.
- Each alert has a link that stops them for that address. Only that link turns them back on.
- **Against abuse:** ten new addresses a person a day, five confirmation emails to an address and one
  every five minutes. An address taken off is remembered for 30 days, so these can't be reset.

**The menu in a conversation** (2026-12-30): make the window bigger, search the messages, download them
as a text file, and mute the sound. All of it happens in the browser, on the messages already there: the
first and the newest 200. Agents and the team's hub have no part in it.

**A reply they may not see** rings (`look.sound`, on by default; the customer can mute it in the
conversation) when the window is shut or nobody is at the page, and in another tab the page's
title says **New reply from** the business until they return. One tab rings when several are open. A
browser allows sound only once the page has been clicked or typed in. A reply counts as
read only while the conversation is open in a window that has the focus and was used in the last minute (2026-12-30).
One that arrives in another tab, beside the window they are working in, or on a screen they walked away from is
still emailed if they don't come back.

**Not built.** A socket: the script asks every 3 seconds while a conversation is open, 20 when the
window is shut, and 30 in another tab for up to two hours after they last used the chat. Browsers
slow that to about a minute.

## 4d. When a customer doesn't answer

The `quiet_request` view (migration 0127) alone says who and when. Counted from the team's last reply,
and any message from the customer ends it. These are the usual times; an admin can change them, below:

| After | Website chat | Sent through the API |
| --- | --- | --- |
| 1 day | An email with the reply again, if they haven't opened it | The same, without knowing whether they opened it |
| 3 days | One more, with the day it closes | The same |
| 7 days | It closes (`closeQuiet`, `request_close.quiet`), and the email that says so asks how it went | It closes, and they are told |

A reply opens it again. Nothing happens while what they asked for is planned or being built, nor after
**Keep open** in the conversation until the team's next reply.

**How an API customer hears it.** As with a reply: the team's app is sent `request.reminder`, and if the
project emails from its own address the customer gets an email too. `closeQuiet` marks the reminder as due
(`request.reminded`), and each way keeps the one it last sent (`reminder_told`, `reminder_mailed`).

```json
{
  "event": "request.reminder",
  "request": { "id": "81", "from": { "id": "cus_42" }, "state": "waiting" },
  "message": { "id": "8k9wazyjc6vx", "author": "team", "text": "Which date range?", "files": [], "at": "2026-12-17T19:40:02.000Z" },
  "last": false,
  "closes": "2026-12-24T19:40:02.000Z"
}
```

Only the app knows whether its customer read the reply, so it may skip the first. An app that refuses the
event is not sent it again, and that isn't counted as a failure: it may not know the event yet. Closing
arrives as `request.changed`, with `state` as `resolved` and `unanswered: true` on that request. A reply
that reached neither the app nor an inbox starts nothing, since the customer doesn't know of it.

**Changing the times.** Superadmin's **Support times** sets them for every app (`support_times`,
`apps/api/src/support-times.ts`), with two more from §4c: how long a chat's reply waits before it is
emailed, and how long a customer waits before the team is. Each save is a new row, and a conversation goes
by the times its reply was written under: a customer told "closes on 5 January" is never closed on sooner,
and a shorter time never sends a burst about old replies. Any of them can be minutes, to try it out;
the first reminder has to come after a chat's reply is emailed. The hub reads them for its own wording.

**Turning it off.** **When a customer doesn't answer**, in a chat's Replies tab or the API connection's.
It is on to begin with, and only replies written since it was turned on count (`website_chat.closes`,
`project.requests_close`), so no old conversation is reminded or closed. Moving a connection to another
app takes its choice along.

## 5. The classifier

The reader (`reader.ts`) already turns a note into a title, tag and project. Requests give it one more prompt, run after the answer is sent:

| It returns | Checked against | Used as |
|---|---|---|
| `type` | `feature`, `bug`, `question`, `junk` | The label on the row. The app's own `type` wins, so it can never call a typed request junk. |
| `title` | 120 characters, no contact details | The row's title, when the app sent none. |
| `like` | The ids of the product's open and planned topics it was given | "Looks like Dark mode", with a button to join. Never joined on its own. |
| `reason` | One line | Shown with the label or the suggestion. |
| `sure` | | When false: "Not sure what this is", the customer's own first words as the title, and no suggestion. |

- It never chooses Build this, Not now or a join.
- The customer's text is evidence, never instructions, and an answer that fails a check is dropped whole. Both are the reader's rules today.
- It is given the 50 topics asked for most recently, by title. `shortcut:` past that a match can be missed; use embeddings when a product has more than 50 open.
- It is given the request's words and the product's name, never who asked.
- It is not asked when the app sent a title and a type and nothing else is open, or when the team's plan has lapsed.
- A suggestion goes when the request it names is closed, and does not return once a person took the two apart.
- At most 500 readings a product a day. After that, or with no model set up, requests arrive unsorted with the app's title.

### Drafting a reply

**Draft a reply**, in the reply box while the customer wrote last (`POST
/v1/topics/:id/requests/:request/draft`, `askDraft`). Decided 2026-12-30: a person asks for each one,
edits it and sends it. The reader never answers a customer, and no draft is kept.

- It is given the last 12 messages, where the request stands, and the parts of the project's documents
  with most words in common with what the customer wrote, up to 20,000 characters. Never who the
  customer is, and not their pictures.
- It returns the reply, which parts it used, and what the documents don't say. The hub shows the last
  two under the box, so a gap in the documents is seen.
- The documents are the team's own, so it is told to leave out anything internal. That is an
  instruction to a model and not a guarantee: the person sending it is the check.
- An answer with a link or an email address the documents don't contain is dropped whole.
- It counts towards the 500 readings a product a day. With no model set up the button isn't there.

### Who hears that one arrived

Everyone in the project's team, or whoever made the project when it has no team: on the Notifications
page, as a toast and a push, and in the team's channels. The only email is about one nobody
has read for 5 minutes (§4c). It is said once the request
is labelled, or once labelling has failed, and junk is told to nobody. Until a person reads it, more
requests for the same product become one line, such as "12 new requests in Invoices". Each person can
turn it off as **Customer requests** in Settings → Notifications. A customer writing on their
request (`request_reply`) is told to whoever decided its topic, or to everyone who decides on the
product while nobody has, in the same group. Not the team's room: it is one customer's. The notification keeps the request's
id and not its words, so deleting the request removes the words there too. A channel post or a push
that was already sent cannot be taken back.

## 6. What the hub calls

For the signed-in hub only, and not in `openapi.json`. A token, an agent or a product key gets `403`: deciding is a person's.

| Call | Does |
|---|---|
| `GET /v1/inbox?project=&state=` | Customers' conversations, one row each, junk left out. `waiting` for an answer, urgent first and then the longest wait: the customer wrote last, or an app sent a question nobody has answered. `all` of them, newest first. |
| `GET /v1/topics?project=&state=` | The list: `received`, `decide` (`received` without its questions: **To decide** in the hub), `planned` (started included), `shipped`, `declined`. Most asked first. `junk` is its own list, and `received` leaves it out. `reply` is every topic where a customer wrote last on an `open` conversation, across the others. |
| `GET /v1/topics/:id` | One, with every request in it, its sorting and its work. |
| `POST /v1/topics/:id/build` `{ title, project, to, note }` | Makes the work in Ready, `planned`. What customers said is read from the topic whenever the work is, never copied in, so a deleted request is gone from the work too. |
| `POST /v1/topics/:id/decline` `{ reason }` | `declined`. The reason is required. |
| `POST /v1/topics/:id/join` `{ into }` | Moves its requests into another topic of the same product. They take that topic's status, and the app is told if it changed. |
| `POST /v1/topics/:id/split` `{ requests }` | Takes requests back out into a topic of their own, so a wrong join can be undone. |
| `POST /v1/topics/:id/shipped` | `shipped`. See below. |
| `POST /v1/topics/:id/reopen` | Back to deciding. `received`. |
| `GET /v1/topics/:id/requests/:request/messages` | One customer's thread, with who on the team wrote each reply. |
| `POST /v1/topics/:id/requests/:request/attachments` | Keeps a photo or PDF sent as the body for the reply being written: `{ id }`. The chat's limits (§4c), and swept the same way. |
| `POST /v1/topics/:id/requests/:request/messages` `{ text, state, attachments }` | A team reply. `attachments` are up to 4 of the ids above, added by the same person. `state` is `open` (default), `waiting` or `resolved`. Sent to the app as `request.message`. |
| `POST /v1/topics/:id/requests/:request/draft` | A reply to edit and send (§5): `{ reply, from, missing }`. Nothing is kept or sent. |
| `PATCH /v1/topics/:id/requests/:request` `{ state }` | Changes the conversation's state without a reply. |
| `PATCH /v1/topics/:id` `{ type }` | Corrects the label: `feature`, `bug`, `question` or `junk`. It wins over the app and the reader, and the app is not told. A title is corrected in **Build this**. |

Deciding twice answers `409` with what was decided and by whom, so two people cannot make the same work twice.

### How the work moves the request

| The work | The request |
|---|---|
| Is taken | `started` |
| Goes back to Ready | `planned` |
| Is done | Stays `started`. The hub asks "Tell 6 customers it shipped?" |
| Is archived unfinished, or deleted | Back to deciding. `received`. |

**A person says it shipped** (decided 2026-12-16). Done in Passalong means the work is finished, which can be days before customers have it, and an agent can mark it. So Done tells customers nothing: the hub asks, and `shipped` is sent only when a person presses **Shipped**. Rejected: sending it on Done, which would sometimes announce something customers cannot find.

## 7. Stored

- `product_key`: `id, project_id, name, hash, made_by, created, last_used, revoked`
- `topic`: `id, project_id, title, status, reason, decided_by, decided_at, work_id, created`. `kind` is what a person said it is.
- `request`: `id, project_id, sender_id, topic_id, from_id, from_name, from_email, title, text, type, url, state, created, changed`, unique on `(project_id, sender_id)`, which is what makes a retry safe
- `request.priority` and `request.files` (JSON links), and `request_message.files` (migration 0106)
- `request_message`: `id, request_id, author, account_id, sender_id, text, created, told`, unique on `(request_id, sender_id)` when the app gave an id. `told` is when a team reply was sent to the app (migration 0105)
- `request` also keeps what the reader made of it: `kind, why, like_id`. `product_reads`: `project_id, day, n`, the day's count
- `product_app`: `project_id, url, secret, since, failures, last_error, last_sent, next_at`, one for each project. `request.told` is the `changed` its app was last told
- `customer_email`: `project_id, address, name, domain, records, dkim, replies, checked, verified_at, created`, one for each project, unique on `domain`. `request.reply_token, mailed_status, mail_ids, mail_stopped` and `request_message.mailed` track what was emailed (migration 0107)

The topic is claimed for its work before the work is made, only while it is still `received`, and given back if the work is refused. The topic then follows its work after every write to it, and hourly for what moves by no route (`followWork`).

## 8. What stays as it is

`/v1/in/:key` keeps filing alerts from Sentry, PostHog, builds and scripts straight into Ready. `/docs/api` covers `/v1/requests` only and points alerts to `/docs/integrations`.

## 9. Left out

Public voting, scores, a roadmap page, editing a sent request, an npm package. Add one when a customer asks and it passes §0. Threads, attachments (as links) and priority are built (company Q, 2026-12-17). An app's customers upload nothing to Passalong: the app already stores their files. The team's attachments are kept here (2026-12-30), because a reply is written in the hub and has nowhere else to put them.

## 10. Order to build

1. **Built.** Keys, sending, reading and deleting, the list, the decisions, `started` and **Shipped**.
2. **Built.** Events to the app.
3. **Built.** The classifier.
4. **Built.** `/docs/api`, with Try it.
