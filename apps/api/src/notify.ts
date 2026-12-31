// The notification spine. Four moments matter, and each one is a row addressed to the account
// that should hear about it:
//
//   sent_to_you  work was addressed to you by name
//   shared       work landed in a team you are in
//   passed       someone said it is not theirs, and why — the one that needs re-homing
//   pulled       someone opened your work
//   archived     it was archived
//   reopened     finished or archived work was put back, with why
//   joined       someone accepted your invite
//   made_admin   a team owner made you an owner of it
//   removed      a team owner took you out of it
//
// And the queue's, between whoever asked for work and whoever's agent has it. Each
// goes to the other party, so a person working alone hears none of them:
//
//   task_claimed   a teammate's agent took your work
//   task_finished  it is done — finishing is final, so this is the news
//   task_released  somebody took it back from your agent, which should stop
//   reassigned     somebody gave work you were on to someone else, and took it back from you
//
// And the conversation between whoever asked for work and whoever holds it (docs/CONVERSATION.md):
//
//   asked    an agent has a question and is waiting — the one that needs you before it can go on
//   replied  a person wrote to the agent holding your work
//   said     a teammate wrote to the team on held work; the agent was not told
//
// Rows first, delivery second. `line()` renders the one sentence every surface shows (CLI, MCP,
// hub), so the wording is decided once here rather than three times.

import type { MailEnv } from "./email.js";

export const KINDS = [
  "sent_to_you",
  "shared",
  "passed",
  "pulled",
  "archived",
  "reopened",
  "joined",
  "made_admin",
  "removed",
  "task_claimed",
  "task_finished",
  "task_released",
  "reassigned",
  // The one event with no actor: a lease ran out and nobody did anything, which is the news.
  "stalled",
  // The other one. A piece of work sent to somebody sat untouched long enough that the clock put it back
  // in Draft. The id says "shelved" because rows are stored under it; the sentence says Draft.
  "shelved",
  // Also actorless: a piece of work left in Draft for a day. Draft is where every piece of work starts, and nothing
  // else says it never reached anyone.
  "still_draft",
  // Actorless, all three, and what keeps work from being left behind (docs/LOOP.md): a hold that
  // stayed quiet went back in the queue; it went back a second time, so a person must step in; a
  // work sent to somebody nobody took, so a person must decide. `shelved` above is for old rows.
  "requeued",
  "stuck",
  "untaken",
  // Time to pay (quota.ts). Reaching 80% of the free limit, and reaching the limit, each said once at
  // the moment it happens: actorless to the account itself; at the limit, also to its teams' owners
  // with the account as actor, because a Premium plan is theirs to buy. And a plan that will end rather
  // than renew, a week before and the day before: to the person, or a team's owners. The note
  // carries the numbers ("20 of 25") or when ("in 7 days, on 10 Nov").
  "near_limit",
  "at_limit",
  "plan_ending",
  // The reader could not tell what something is or who should act; the note is its one
  // question. Actorless, pushed and mailed, because it is rare and must not be missed.
  "reader_unsure",
  // A piece of work made from yours reached Done, so yours can move (docs/LOOP.md step 3). Actorless,
  // because the one who finished it is most often your own agent. The note names the child.
  "child_done",
  // Pull and merge requests (code.ts), actorless because a webhook did it: the last change that
  // closes your work merged, so it is Done; the one it was waiting on was closed unmerged, so it is
  // back In progress; or it has waited In review three days. The note is the change's link.
  "code_merged",
  "review_closed",
  "review_waiting",
  // A hand-in waiting In review on a person, not a merge (claims.ts inReview): approve it or send it
  // back. Actorless when your own agent did it. And work of yours sent back from there, with why.
  "to_review",
  "sent_back",
  // A linked change merged or closed without settling the work: one that only mentions it, or one
  // of several that close it. The note says which and links it.
  "code_changed",
  // The conversation. `asked` is the one kind that reaches its own actor: your own agent asking you
  // is the commonest case there is, and the self-drop in notify() would have made it silent.
  "asked",
  "replied",
  // A teammate talked to the team on work your agent answers to you for (claims.reply `said`). In
  // the feed only: not pushed, not mailed, not posted to the team's channel, because talk is not
  // an alarm, and a phone that buzzes at every remark gets muted.
  "said",
  // An agent said it cannot go on without you: a progress note starting BLOCKED:. Actorless, like
  // stalled, because the one it is most often about is your own agent — and notify() drops what
  // you caused yourself.
  "blocked",
  // Alerts for whoever runs Passalong, not for the people using it: see ADMIN_ALERTS in alerts.ts.
  // The actor is the account it is about; the note is what a person needs to recognise it.
  "signed_up",
  // A second subscription started paying for a plan another one already pays for: two open checkout
  // tabs, both completed. Somebody is being charged twice and only a refund in Bachs undoes it.
  "billed_twice",
  // The deployment has a group of settings half set (halfSet in config.ts): the note names the
  // groups, never a value. Checked hourly; the row coalesces, so it is mailed once.
  "half_set",
  // An address was sent more email in an hour than anyone should be, so the rest was stopped
  // (allowMail in mail-send.ts). The note is the address, and how many others.
  "mail_limit",
  // Email in (inbound.ts), both actorless: nobody with an account did them. `emailed` is the work
  // an email became; `email_sender` is a new sender asking to be allowed, its address in the note.
  "emailed",
  "email_sender",
  // A webhook (Sentry, PostHog, your own code) made a piece of work. The note says from where, and what.
  "hooked",
  // A customer asked for something in a team's own product (requests.ts, `requestArrived`). Its actor is
  // the product, by project id, so a product has one row; its note is the topic's id, and the
  // customer's words are read from there, so deleting the request takes them out of here too.
  "requested",
  // A customer wrote on their request's thread (requests.ts). Actor and note as `requested`.
  "request_reply",
] as const;
export type Kind = (typeof KINDS)[number];

export type NotifyEnv = MailEnv & { DB: D1Database };

/**
 * What a person is called wherever the product names them: the name they gave, else their handle,
 * else the account id — which is ugly, and still a person rather than "someone".
 *
 * Here rather than in a module of its own because every test that reads a sentence imports this
 * file, and a value import of a sibling `.ts` is what Node's type stripping cannot resolve.
 */
export function displayName(a: {
  id: string;
  handle?: string | null;
  name?: string | null;
}): string {
  const name = (a.name || "").trim();
  if (name) return name;
  if (a.handle) return `@${a.handle}`;
  return `@${a.id}`;
}

export interface Event {
  /** Account being told. Ignored when it is the actor: nobody needs telling what they just did. */
  to: string;
  kind: Kind;
  work_id?: string;
  /** Who did it. '' is an anonymous share-link reader. */
  actor_id?: string;
  team_id?: string;
  /** One line of context shown with the event. Currently a proof's reason. */
  note?: string;
  /**
   * Optional mail for this event, run only the first time it happens. A repeat of the same event
   * coalesces into the existing row, and inboxes are the easiest thing to ruin.
   */
  mail?: () => Promise<boolean>;
  /**
   * Work somebody opened, to be mailed about with whatever else is opened in the same burst
   * (flushNotices), the first time it happens. Instead of `mail`, never beside it.
   */
  opened?: Opened;
}

/** One line of the "opened your work" mail. */
export interface Opened {
  byName: string;
  title: string;
  url: string;
}

/** An `Opened` waiting in the outbox, with the notification it is about. */
interface QueuedOpen extends Opened {
  id: number;
}

export interface Row {
  id: number;
  kind: Kind;
  work_id: string;
  actor_id: string;
  team_id: string;
  at: string;
  times: number;
  read_at: string;
  note: string;
  title: string;
  /** The actor's handle. '' for an anonymous reader, and for an account that never chose one. */
  actor: string;
  /** The actor's own name, as they typed it. Read through `displayName`, never shown raw. */
  actor_real: string;
  /** The team's slug, and its name. */
  team: string;
  team_name: string;
  /** For `requested`: the product, who asked, and what kind of request it is. '' otherwise. */
  product: string;
  asker: string;
  ask: string;
  /** On finished work: how many customers wait to hear it shipped, and the request that tells them. */
  customers: number;
  topic: string;
}

/**
 * Kinds whose actor may also be the one told. An agent acts for an account, so "somebody else did
 * this" is not true of it: the account that owns the agent is the person it is waiting on.
 */
const TELLS_ITS_OWN_ACTOR = new Set<Kind>(["asked"]);

/**
 * Kinds that are new news every time, so a fresh one is unread again even when the last was read.
 * The row coalesces on (account, kind, work, actor) like the rest, and without this a second
 * question would arrive already marked seen. Mail is still only for the first.
 */
const ALWAYS_UNREAD = new Set<Kind>([
  "asked",
  "replied",
  "said",
  "near_limit",
  "at_limit",
  "plan_ending",
  "requested",
  "request_reply",
]);

/** Kinds whose `times` counts what came since the row was last read, not since it was first written. */
const COUNTS_UNREAD = new Set<Kind>(["requested", "request_reply"]);
/** About a customer's request, not a piece of work: the actor is the product, the note the topic. */
const ABOUT_REQUEST = new Set<string>(["requested", "request_reply"]);

/**
 * What reaches a device when the hub is not open: what needs you, and each step of the loop on work
 * you sent — opened, taken, handed in, passed back, replied to. Joined, shared and the rest stay in
 * the feed and the hub's toasts. An open is pushed only the first time each named person opens it
 * (`pushes()`): a phone that buzzes at every reread is one somebody mutes by the end of the day.
 */
export const PUSHED = new Set<Kind>([
  "sent_to_you",
  // The loop on work you sent: somebody opened it, an agent took it, it came back done or passed.
  "pulled",
  "task_claimed",
  "task_finished",
  "passed",
  // Somebody wrote to the agent holding your work; you will want to see what it does with it.
  "replied",
  "reopened",
  "stalled",
  "blocked",
  // Work that will be left behind unless a person steps in.
  "stuck",
  "untaken",
  // Time to pay: whoever can pay is often not in the hub when it matters.
  "near_limit",
  "at_limit",
  "plan_ending",
  "reader_unsure",
  // What you were waiting on is finished.
  "child_done",
  "code_merged",
  "review_closed",
  "review_waiting",
  "to_review",
  "sent_back",
  "code_changed",
  // An agent waiting on your answer needs you the way a blocked one does.
  "asked",
  // Something came in by email for you to look at, or a new sender is waiting to be let in.
  "emailed",
  "email_sender",
  "hooked",
  "requested",
  "request_reply",
]);

/**
 * The groups a person turns on and off in Settings › Notifications, each for In Passalong (the
 * feed and its toasts), push and email. Kinds in no group (plan and billing, and the operator's
 * alerts) cannot be turned off: they are rare and must not be missed.
 */
export const NOTIFY_GROUPS = {
  sent: ["sent_to_you", "shared", "emailed", "hooked", "email_sender"],
  needs: ["asked", "to_review", "blocked", "stuck", "untaken", "stalled", "reader_unsure"],
  moving: [
    "pulled",
    "task_claimed",
    "task_finished",
    "task_released",
    "passed",
    "reassigned",
    "reopened",
    "sent_back",
    "archived",
    "child_done",
  ],
  code: ["code_merged", "code_changed", "review_closed", "review_waiting"],
  talk: ["replied", "said"],
  requests: ["requested", "request_reply"],
  reminders: ["still_draft", "shelved", "requeued"],
  team: ["joined", "made_admin", "removed"],
} satisfies Record<string, Kind[]>;
export type NotifyGroup = keyof typeof NOTIFY_GROUPS;
export const CHANNELS = ["feed", "push", "email"] as const;
/**
 * Kinds sent by email when they first happen (the `mail` callers, untaken in claims.ts, and a
 * website chat nobody has read, `emailTeams` in chat.ts).
 */
export const MAILED = new Set<Kind>([
  "sent_to_you",
  "pulled",
  "archived",
  "asked",
  "replied",
  "untaken",
  "requested",
  "request_reply",
]);

export function groupOf(kind: Kind): NotifyGroup | "" {
  for (const [g, kinds] of Object.entries(NOTIFY_GROUPS))
    if ((kinds as readonly Kind[]).includes(kind)) return g as NotifyGroup;
  return "";
}

/** The channels each group can reach, for the settings grid: a column only where it does something. */
export function notifyCells(): Record<NotifyGroup, string[]> {
  const out = {} as Record<NotifyGroup, string[]>;
  for (const [g, kinds] of Object.entries(NOTIFY_GROUPS) as [NotifyGroup, readonly Kind[]][])
    out[g] = [
      "feed",
      ...(kinds.some((k) => PUSHED.has(k)) ? ["push"] : []),
      ...(kinds.some((k) => MAILED.has(k)) ? ["email"] : []),
    ];
  return out;
}

/** A saved `notify_off` from what the hub sent: known `group:channel` pairs only, each once. */
export function cleanNotifyOff(v: unknown): string | null {
  if (!Array.isArray(v)) return null;
  const ok = v.filter((x): x is string => {
    if (typeof x !== "string") return false;
    const [group = "", channel = "", ...rest] = x.split(":");
    return (
      !rest.length && group in NOTIFY_GROUPS && (CHANNELS as readonly string[]).includes(channel)
    );
  });
  return [...new Set(ok)].sort().join(",");
}

/** Save Settings › Notifications: the cleaned `notify_off` (cleanNotifyOff). */
export async function setNotifyOff(db: D1Database, account: string, off: string) {
  await db.prepare("UPDATE account SET notify_off = ? WHERE id = ?").bind(off, account).run();
}

/** The channels `to` turned this kind's group off on. */
async function turnedOff(env: NotifyEnv, to: string, kind: Kind): Promise<Set<string>> {
  const group = groupOf(kind);
  if (!group) return new Set();
  const row = await env.DB.prepare("SELECT notify_off FROM account WHERE id = ?")
    .bind(to)
    .first<{ notify_off: string }>();
  const off = new Set((row?.notify_off || "").split(","));
  return new Set(CHANNELS.filter((ch) => off.has(`${group}:${ch}`)));
}

/**
 * What a push carries: the feed's own sentence, the work it is about, and its kind. A batch of
 * several (pushBatch) is kind "batch", about no one piece of work unless they all were, and
 * `urgent` when any of them would have been sent urgently alone.
 */
export interface PushMessage {
  text: string;
  work: string;
  kind: Kind | "batch";
  urgent?: boolean;
  /** The hub page it opens, when that is not its work's. */
  page?: string;
  /** Pushes about the same thing: only the latest is said, and it replaces the one before. */
  about?: string;
}

/**
 * Put a push, a channel post or an "opened" mail in the outbox (0077_notice_outbox.sql), for
 * flushNotices to send with whatever else comes for the same person or team in the same burst.
 */
async function queue(
  env: NotifyEnv,
  channel: "push" | "team" | "mail",
  dest: string,
  body: PushMessage | Announcement | QueuedOpen,
): Promise<void> {
  await env.DB.prepare("INSERT INTO notice_outbox (channel, dest, at, body) VALUES (?, ?, ?, ?)")
    .bind(channel, dest, new Date().toISOString(), JSON.stringify(body))
    .run();
}

/** Whether this occurrence goes to devices: a pushed kind, and an open only when it is news. */
export function pushes(kind: Kind, times: number, actor?: string): boolean {
  if (!PUSHED.has(kind)) return false;
  // An anonymous link read has no "who", and anything can open a URL.
  if (kind === "pulled") return times === 1 && Boolean(actor);
  return true;
}

/** Record one event and, if it is new, deliver it. Never throws; callers are on the write path. */

export async function notify(env: NotifyEnv, e: Event): Promise<void> {
  if (!e.to || (e.to === e.actor_id && !TELLS_ITS_OWN_ACTOR.has(e.kind))) return;
  const at = new Date().toISOString();
  try {
    // Off In Passalong is off everywhere: a push or a mail about a row nobody can find is worse.
    const off = await turnedOff(env, e.to, e.kind);
    if (off.has("feed")) return;
    const row = await env.DB.prepare(
      `INSERT INTO notification (account_id, kind, work_id, actor_id, team_id, at, note)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(account_id, kind, work_id, actor_id)
         DO UPDATE SET at = excluded.at, team_id = excluded.team_id,
           times = CASE WHEN ? = 1 AND notification.read_at <> '' THEN 1 ELSE notification.times + 1 END, note = excluded.note,
           read_at = CASE WHEN ? = 1 THEN '' ELSE notification.read_at END
       RETURNING id, times, emailed_at`,
    )
      .bind(
        e.to,
        e.kind,
        e.work_id || "",
        e.actor_id || "",
        e.team_id || "",
        at,
        e.note || "",
        COUNTS_UNREAD.has(e.kind) ? 1 : 0,
        ALWAYS_UNREAD.has(e.kind) ? 1 : 0,
      )
      .first<{ id: number; times: number; emailed_at: string }>();
    if (off.has("push")) {
      // Turned off in Settings › Notifications: the row stays, the push does not go.
    } else if (row && pushes(e.kind, row.times, e.actor_id)) {
      // The sentence is rendered from the row, joined the way the feed joins it, so a push says
      // exactly what the feed and the toast say. Queued, not sent: a burst for one person goes
      // out as one push (flushNotices). A failed push never fails the action.
      const full = await env.DB.prepare(`${FEED_SQL} AND n.id = ?`).bind(e.to, row.id).first<Row>();
      if (full)
        await queue(env, "push", e.to, {
          text: told(full),
          work: e.work_id || "",
          kind: e.kind,
          ...(ABOUT_REQUEST.has(e.kind)
            ? { page: pageOf(full), about: e.actor_id }
            : full.topic
              ? { page: pageOf(full) }
              : {}),
        }).catch((err) => console.error("push", e.kind, (err as Error).message));
    }
    if (!row || off.has("email") || row.times !== 1 || row.emailed_at) return;
    // Queued, not sent: an agent reading through a board opens a piece every few seconds, and one
    // did that to 155 of one person's (2026-12-26). `emailed_at` is set once the mail has gone.
    if (e.opened) await queue(env, "mail", e.to, { id: row.id, ...e.opened });
    else if (e.mail && (await e.mail())) {
      await env.DB.prepare("UPDATE notification SET emailed_at = ? WHERE id = ?")
        .bind(at, row.id)
        .run();
    }
  } catch (err) {
    // A notification is never worth failing the action that caused it.
    console.error("notify", e.kind, (err as Error).message);
  }
}

/**
 * The events a team channel wants. Not all seven.
 *
 * A channel is a room full of people, so the bar is "everyone here would want to know", not
 * "someone here might". `pulled` and `done` are one person's progress on their own work, and a
 * room told about every pull learns to ignore the room.
 */
// A decline is here because it is work that has stopped moving and somebody in the room has to
// pick it up.
const ANNOUNCED = new Set<Kind>(["shared", "sent_to_you", "passed", "requested"]);

export interface Announcement {
  kind: Kind;
  team_id: string;
  /** The sentence, already rendered — the same one the feed, the CLI and the hub show. */
  text: string;
  /** The work's share link, when the event is about one. */
  url?: string;
  /** The work's title, for a room that can render a card rather than a line. */
  title?: string;
  /** Somebody's own words, when the event carries any. */
  note?: string;
}

/**
 * Whether a URL is one this server is willing to POST to.
 *
 * https only, and no credentials in the address. The Worker is what makes this request, so the URL
 * is a small instruction to fetch something on the team's behalf: `http` would put the channel's
 * secret address on the wire in clear, and a userinfo section is a way to smuggle a credential
 * somewhere it will be logged.
 *
 * Not an allowlist of Slack and Discord. Anything that accepts a POST works, and refusing the rest
 * would only push people into building a relay.
 */
export function webhookAllowed(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  return url.length <= 500;
}

/**
 * The body a given channel will accept.
 *
 * This started as one payload carrying `text` and `content` together, on the reasoning that Slack
 * reads the first, Discord the second, and each ignores what it does not recognise. That holds for
 * those two and breaks on Google Chat: its webhook is a Google API endpoint, and Google API
 * endpoints reject unknown field names outright rather than ignoring them — `Invalid JSON payload
 * received. Unknown name "content"`. A payload that is merely tolerated by two services is not a
 * format; it is a coincidence.
 *
 * So the host decides, and an address we do not recognise gets both spellings, which is the same
 * gamble as before but only where there is nothing better to go on.
 */
export function channelBody(url: string, text: string, facts?: CardFacts): Record<string, unknown> {
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    return { text, content: text };
  }
  if (host === "chat.googleapis.com") {
    // Chat is the one room that cannot preview a link on its own, so it is the one that gets the
    // card built for it. `text` stays: it is what a phone shows in the notification, and what the
    // message reads as where a card cannot render.
    const card = facts && chatCard(facts);
    return card ? { text, cardsV2: card } : { text };
  }
  if (host.endsWith("slack.com")) return { text };
  if (host === "discord.com" || host === "discordapp.com" || host.endsWith(".discord.com")) {
    // A title may be a stranger's words, and nobody's title should ring the whole room.
    return { content: text, allowed_mentions: { parse: [] } };
  }
  return { text, content: text };
}

// ---- the card a Google Chat room gets ---------------------------------------------------
//
// Chat does not unfurl a link the way Slack does: previews there come from a Chat app that
// registers URL patterns and answers a message event, and what a team connects here is an incoming
// webhook — so nothing on the other end ever reads the page's `og:` tags. And nothing should: the
// share key in a piece of work's URL *is* its authorisation, `robots.txt` disallows `/w/` for exactly that
// reason, and an unfurl means handing that key to somebody else's fetcher to cache.
//
// So the card is built from what we already know rather than scraped from a page nobody is allowed
// to read. No image either — the room's avatar is already the mark, and the only image worth adding
// would be the one that leaks the key.
//
// It lives here for the same reason `line()` does: one place decides how an event reads, whichever
// surface is showing it. (It also cannot live next door — this module is imported by two test
// files, and a value import of a sibling `.ts` is what Node's type stripping cannot resolve.)

export interface CardFacts {
  kind: string;
  /** The sentence every other surface shows. A card leaves it to the message line above it. */
  text: string;
  /** The work's title. The card's headline, when the event is about a piece of work. */
  title?: string;
  /** Somebody's own words — a proof's reason, a decline's. Never paraphrased. */
  note?: string;
  url?: string;
  /** A batch (flushNotices): every event in it, each drawn as its own line of the card. */
  items?: Announcement[];
}

/** Chat renders a small HTML subset in card text, so anything a person typed is escaped first. */
export function escChat(s: unknown): string {
  return String(s ?? "").replace(/[&<>]/g, (c) => `&${{ "&": "amp", "<": "lt", ">": "gt" }[c]};`);
}

/**
 * What kind of news this is, as the button's colour. The hub's semantic tokens, converted —
 * Chat takes floats, not hex.
 */
/**
 * The field names are Google's `google.type.Color`, spelled out: `red`, `green`, `blue`, `alpha`.
 *
 * They were `r`, `g`, `b` for a day, which Chat answered with a flat 400 on every post — a payload
 * carrying a field it does not know is refused whole, and a refused post is a silent one, so the
 * room simply went quiet. Nothing in a name like `r` says which API it belongs to; nothing in a
 * 400 says which field was wrong. That is what the response body below is now recorded for.
 */
type Color = { red: number; green: number; blue: number; alpha: number };
const tone = (red: number, green: number, blue: number): Color => ({ red, green, blue, alpha: 1 });

const TONES: Record<string, Color> = {
  // #8a5a08 — handed back, so it has stopped moving and only its author can restart it.
  passed: tone(0.541, 0.353, 0.031),
};
/** #b5451b, the brand. Everything that is neither good news nor bad. */
const BRAND = tone(0.71, 0.271, 0.106);

const MAX_TITLE = 120;

/** A piece of work title is a line, not a paragraph, and a card header does not wrap generously. */
function clip(s: string, max = MAX_TITLE): string {
  const one = s.trim().replace(/\s+/g, " ");
  if (one.length <= max) return one;
  const cut = one.slice(0, max);
  const at = cut.lastIndexOf(" ");
  return `${(at > max * 0.6 ? cut.slice(0, at) : cut).trimEnd()}…`;
}

type Widget = Record<string, unknown>;

/**
 * One card, or null when there is nothing to build one from.
 *
 * Null rather than an empty card on purpose: an event with no work behind it (somebody joining a
 * team) is a sentence, and a sentence in a card with no title and no button is a worse sentence.
 */
export function chatCard(a: CardFacts): Record<string, unknown>[] | null {
  if (a.items && a.items.length > 1) return chatBatchCard(a.items);
  if (!a.title) return null;
  const widgets: Widget[] = [];
  if (a.note) {
    widgets.push({ textParagraph: { text: `<i>${escChat(clip(a.note, 280))}</i>` } });
  }
  if (a.url) {
    widgets.push({
      buttonList: {
        buttons: [
          {
            text: "Open it",
            onClick: { openLink: { url: a.url } },
            color: TONES[a.kind] ?? BRAND,
          },
        ],
      },
    });
  }
  // A card with a header and nothing under it is a heading pretending to be a card.
  if (!widgets.length) return null;
  return [
    {
      cardId: `passalong-${a.kind}`,
      card: {
        // The title only. The message's own line already says who did what, and a subtitle that
        // repeated it put the work's title on screen three times (2026-11-06).
        header: { title: escChat(clip(a.title)) },
        sections: [{ widgets }],
      },
    },
  ];
}

/** Whether this room renders the card, and so does not need the URL spelled out under the line. */
const cards = (url: string) => {
  try {
    return new URL(url).hostname === "chat.googleapis.com";
  } catch {
    return false;
  }
};

/**
 * Post one event to a team's channel, once.
 *
 * Separate from `notify()` on purpose: that is per recipient, and a team-wide share calls it once
 * per member. A channel told the same thing four times is a channel nobody reads.
 */
/** How many channels one team's event will fan out to. A bound, not a policy. */
const MAX_CHANNELS = 8;

/** The service behind a webhook, as its owner would name it. */
export function roomName(url: string): string {
  try {
    const host = new URL(url).hostname;
    if (host === "chat.googleapis.com") return "Google Chat";
    if (host.endsWith("slack.com")) return "Slack";
    if (host === "discord.com" || host === "discordapp.com" || host.endsWith(".discord.com"))
      return "Discord";
  } catch {
    // Not a URL we can read; name it generically.
  }
  return "The channel";
}

/**
 * A channel's refusal, as the team's owner reads it in settings: who refused, the status in
 * parentheses for anyone who needs it, and the next step. Never the provider's raw body — that is
 * logged, and it is a paragraph of somebody else's JSON.
 */
export function refusal(room: string, status: number): string {
  const next =
    status === 404 || status === 410
      ? "The webhook may have been removed: paste a new one."
      : status === 401 || status === 403
        ? "The webhook no longer has permission to post: paste a new one."
        : status === 429
          ? "It's getting too many messages. Later ones should go through."
          : status >= 500
            ? "It's having trouble right now. Later messages should go through."
            : status >= 300 && status < 400
              ? "The address points somewhere else: paste the webhook exactly as it was given to you."
              : "It didn't accept the message. If this keeps happening, paste a new webhook.";
  return `${room} refused the message (${status}). ${next}`;
}

export interface ChannelRow {
  id: string;
  url: string;
  failures: number;
}

/**
 * Post one line to one channel, and remember whether it worked.
 *
 * The remembering is the point: a webhook revoked on the other end fails silently forever,
 * because this is fire-and-forget by design. Recording the refusal is what lets the settings
 * screen say "this one has been failing" instead of a team slowly noticing the quiet.
 */
export async function post(
  env: NotifyEnv,
  channel: ChannelRow,
  text: string,
  facts?: CardFacts,
  /** An app channel's signed body and headers, sent as given instead of a room's sentence. */
  raw?: { body: string; headers: Record<string, string> },
): Promise<{ ok: boolean; status: number; error: string }> {
  let status = 0;
  let error = "";
  try {
    const res = await fetch(channel.url, {
      method: "POST",
      headers: { "content-type": "application/json", ...raw?.headers },
      body: raw ? raw.body : JSON.stringify(channelBody(channel.url, text, facts)),
      // A channel that has been deleted should not hold up the write that triggered this, and a
      // redirect to somewhere else is not somewhere this was meant to go.
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
    });
    status = res.status;
    if (!res.ok) {
      // The status alone is not a diagnosis. Chat answers a malformed card with a 400 that names
      // the offending field — "Cannot find field: r" — and throwing that away cost a day of a room
      // being quiet with `refused with 400` as the only evidence. So the provider's own words are
      // logged in full. What is stored is read back into the hub as-is, so it is a sentence for
      // the team's owner: who refused, the status, and what to do about it.
      const said = await res.text().catch(() => "");
      console.error(
        "channel refused",
        channel.id,
        res.status,
        said.replace(/\s+/g, " ").slice(0, 500),
      );
      error = refusal(roomName(channel.url), res.status);
    }
  } catch (err) {
    console.error("channel unreachable", channel.id, (err as Error).message);
    error = `${roomName(channel.url)} didn't answer. Check the webhook address, or try again later.`;
  }

  // Written only when the state changes, so a healthy channel costs no writes at all.
  try {
    if (error) {
      await env.DB.prepare(
        "UPDATE team_channel SET failures = failures + 1, last_error = ? WHERE id = ?",
      )
        .bind(error.slice(0, 200), channel.id)
        .run();
    } else if (channel.failures > 0) {
      await env.DB.prepare("UPDATE team_channel SET failures = 0, last_error = '' WHERE id = ?")
        .bind(channel.id)
        .run();
    }
  } catch {
    // Bookkeeping about a delivery is not worth failing over either.
  }
  return { ok: !error, status, error };
}

export async function announce(env: NotifyEnv, a: Announcement): Promise<void> {
  if (!ANNOUNCED.has(a.kind) || !a.team_id) return;
  try {
    // Only for a team with somewhere to post: most have none, and their events need no row.
    const has = await env.DB.prepare(
      "SELECT 1 AS n FROM team_channel WHERE team_id = ? AND kind = 'room' LIMIT 1",
    )
      .bind(a.team_id)
      .first();
    if ((has as { n?: number } | null)?.n) await queue(env, "team", a.team_id, a);
  } catch (err) {
    // Same rule as a notification: never worth failing the action that caused it.
    console.error("announce", a.kind, (err as Error).message);
  }
}

/**
 * Post to every channel a team has, now: one event as it always read, or several as one message
 * (flushNotices gathers them). Never throws.
 */
export async function announceNow(
  env: NotifyEnv,
  items: Announcement | Announcement[],
): Promise<void> {
  const list = Array.isArray(items) ? items : [items];
  const a = list[0];
  if (!a?.team_id) return;
  try {
    const { results } = await env.DB.prepare(
      "SELECT id, url, failures FROM team_channel WHERE team_id = ? AND kind = 'room' ORDER BY created LIMIT ?",
    )
      .bind(a.team_id, MAX_CHANNELS)
      .all<ChannelRow>();
    if (!results.length) return;
    const sent = await Promise.all(
      results.map((channel) => {
        if (list.length > 1) {
          const batch = batchText(list, !cards(channel.url));
          return post(env, channel, batch, { kind: "batch", text: batch, items: list });
        }
        // The line a room without cards gets, link and all. A room that renders the card gets the
        // sentence alone, because the button is already the link and a naked URL under a card is
        // the thing the card was built to replace.
        const line = a.url ? `${a.text}\n${a.url}` : a.text;
        const facts: CardFacts = {
          kind: a.kind,
          text: a.text,
          title: a.title,
          note: a.note,
          url: a.url,
        };
        return post(env, channel, cards(channel.url) ? a.text : line, facts);
      }),
    );
    for (const [i, result] of sent.entries()) {
      if (!result.ok) console.error("announce", a.kind, results[i]?.id, result.error);
    }
  } catch (err) {
    console.error("announce", a.kind, (err as Error).message);
  }
}

// ---- sending what was queued, a burst at a time ------------------------------------------

/** A burst is over once nothing new has come for this long: then it goes as one message. */
export const QUIET_MS = 30 * 1000;
/** A steady stream is not held forever: whatever has waited this long goes anyway. */
export const MAX_WAIT_MS = 3 * 60 * 1000;
/**
 * The same two for the "opened" mail, which is longer in coming: nobody waits on it, and an agent
 * going through a board takes minutes, which at a push's pace would still be a mail every three.
 */
export const MAIL_QUIET_MS = 2 * 60 * 1000;
export const MAIL_MAX_WAIT_MS = 15 * 60 * 1000;
/** How many a batch names before "and N more". */
const BATCH_SHOWN = 10;

/** The same event twice in one burst (a work passed, taken, passed) is said once, the latest. */
function once<T extends { text: string; work?: string; url?: string; about?: string }>(
  list: T[],
): T[] {
  const seen = new Map<string, T>();
  for (const x of list) {
    const key = x.about || `${x.work ?? x.url ?? ""}|${x.text}`;
    seen.delete(key);
    seen.set(key, x);
  }
  return [...seen.values()];
}

/** Several pushes for one person, as one: up to three of their sentences, then how many more. */
export function pushBatch(list: PushMessage[]): PushMessage {
  const ms = once(list);
  if (ms.length === 1 && ms[0]) return ms[0];
  const shown = ms.slice(0, 3).map((m) => m.text);
  const more = ms.length - shown.length;
  const works = new Set(ms.map((m) => m.work));
  const kinds = new Set(ms.map((m) => m.kind));
  return {
    text: [...shown, ...(more ? [`and ${more} more`] : [])].join("\n"),
    work: works.size === 1 ? [...works][0] || "" : "",
    kind: kinds.size === 1 ? [...kinds][0] || "batch" : "batch",
    urgent: ms.some((m) => m.urgent || m.kind === "blocked"),
  };
}

/** Several of a team's events as one plain message: a line each, with its link where `links`. */
export function batchText(list: Announcement[], links = true): string {
  const items = once(list);
  const shown = items.slice(0, BATCH_SHOWN);
  const more = items.length - shown.length;
  return [
    `${items.length} updates from Passalong:`,
    ...shown.map((a) => `• ${a.text}${links && a.url ? ` ${a.url}` : ""}`),
    ...(more ? [`and ${more} more`] : []),
  ].join("\n");
}

/** Chat's card for a batch: one paragraph per event, each with its own link. */
function chatBatchCard(list: Announcement[]): Record<string, unknown>[] {
  const items = once(list);
  const shown = items.slice(0, BATCH_SHOWN);
  const more = items.length - shown.length;
  const widgets: Widget[] = shown.map((a) => ({
    textParagraph: {
      text:
        escChat(clip(a.text, 300)) +
        (a.url ? ` · <a href="${escChat(a.url).replace(/"/g, "&quot;")}">Open it</a>` : ""),
    },
  }));
  if (more) widgets.push({ textParagraph: { text: `<i>and ${more} more</i>` } });
  return [
    {
      cardId: "passalong-batch",
      card: { header: { title: `${items.length} updates` }, sections: [{ widgets }] },
    },
  ];
}

interface Queued {
  id: number;
  at: string;
  body: string;
}

/**
 * Work `w` whose author learns something from an open: not done, and not handed in and waiting in
 * review, where the hand-in was the news. Sent back or reopened, it counts again.
 */
const OPEN_IS_NEWS = `(w.status <> 'done' AND NOT EXISTS
  (SELECT 1 FROM claim k WHERE k.work_id = w.id AND k.state = 'review'))`;

/** Whether somebody opening this work is worth telling its author. */
export async function openIsNews(env: NotifyEnv, workId: string): Promise<boolean> {
  return Boolean(
    await env.DB.prepare(`SELECT 1 AS n FROM work w WHERE w.id = ? AND ${OPEN_IS_NEWS}`)
      .bind(workId)
      .first(),
  );
}

/**
 * The queued opens still worth a mail: the person has not turned these mails off since, and the
 * work is still there and an open of it still news. Work deleted, handed in or finished while its
 * mail waited is not mailed about.
 */
async function stillOpened(env: NotifyEnv, to: string, list: QueuedOpen[]): Promise<QueuedOpen[]> {
  const off = await turnedOff(env, to, "pulled");
  if (off.has("feed") || off.has("email")) return [];
  const { results } = await env.DB.prepare(
    `SELECT n.id FROM notification n JOIN work w ON w.id = n.work_id
      WHERE n.account_id = ? AND n.emailed_at = '' AND ${OPEN_IS_NEWS}
        AND n.id IN (SELECT value FROM json_each(?))`,
  )
    .bind(to, JSON.stringify(list.map((o) => o.id)))
    .all<{ id: number }>();
  const live = new Set(results.map((r) => r.id));
  return list.filter((o) => live.has(o.id));
}

/**
 * Send what the outbox holds, a person's pushes, a team's posts or a person's "opened" mail as one
 * message each, once their burst has gone quiet (QUIET_MS, MAIL_QUIET_MS) or has waited long
 * enough (MAX_WAIT_MS, MAIL_MAX_WAIT_MS). Run every minute by the
 * cron. A row is taken out before it is sent, so two runs never send it twice, and a send that
 * fails is logged rather than retried: a notice an hour late is worse than one missed.
 */
export async function flushNotices(
  env: NotifyEnv,
  push: (to: string, m: PushMessage) => Promise<unknown>,
  now = Date.now(),
  mail: (to: string, list: Opened[]) => Promise<boolean> = async () => false,
): Promise<{ pushes: number; posts: number; mails: number; notices: number }> {
  const ago = (ms: number) => new Date(now - ms).toISOString();
  const { results: groups } = await env.DB.prepare(
    `SELECT channel, dest FROM notice_outbox GROUP BY channel, dest
      HAVING MAX(at) <= CASE channel WHEN 'mail' THEN ? ELSE ? END
          OR MIN(at) <= CASE channel WHEN 'mail' THEN ? ELSE ? END LIMIT 200`,
  )
    .bind(ago(MAIL_QUIET_MS), ago(QUIET_MS), ago(MAIL_MAX_WAIT_MS), ago(MAX_WAIT_MS))
    .all<{ channel: string; dest: string }>();
  let pushes = 0;
  let posts = 0;
  let mails = 0;
  let notices = 0;
  for (const g of groups) {
    const { results } = await env.DB.prepare(
      "DELETE FROM notice_outbox WHERE channel = ? AND dest = ? RETURNING id, at, body",
    )
      .bind(g.channel, g.dest)
      .all<Queued>();
    const bodies = results
      .sort((a, b) => a.id - b.id)
      .flatMap((r) => {
        try {
          return [JSON.parse(r.body)];
        } catch {
          return [];
        }
      });
    if (!bodies.length) continue;
    notices += bodies.length;
    if (g.channel === "push") {
      await push(g.dest, pushBatch(bodies as PushMessage[])).catch((err) =>
        console.error("push", "batch", (err as Error).message),
      );
      pushes++;
    } else if (g.channel === "team") {
      await announceNow(env, bodies as Announcement[]);
      posts++;
    } else if (g.channel === "mail") {
      try {
        const list = await stillOpened(env, g.dest, bodies as QueuedOpen[]);
        if (!list.length || !(await mail(g.dest, list))) continue;
        mails++;
        await env.DB.prepare(
          "UPDATE notification SET emailed_at = ? WHERE id IN (SELECT value FROM json_each(?))",
        )
          .bind(new Date(now).toISOString(), JSON.stringify(list.map((o) => o.id)))
          .run();
      } catch (err) {
        console.error("mail", "opened", (err as Error).message);
      }
    }
  }
  return { pushes, posts, mails, notices };
}

/**
 * A customer's request arrived and has been labelled (requests.ts): tell whoever decides on that
 * product's requests, and the team's room. Junk is told to nobody.
 */
export async function requestArrived(env: NotifyEnv, hub: string, topic: string): Promise<void> {
  const r = await env.DB.prepare(
    `SELECT q.title, q.project_id, p.title AS product, p.team_id, p.created_by,
            COALESCE(f.from_name, '') AS asker, ${ASK} AS ask
       FROM topic q JOIN project p ON p.id = q.project_id ${FIRST} WHERE q.id = ?`,
  )
    .bind(topic)
    .first<{
      title: string;
      project_id: string;
      product: string;
      team_id: string;
      created_by: string;
      asker: string;
      ask: string;
    }>();
  if (!r || r.ask === "junk") return;
  const { results } = r.team_id
    ? await env.DB.prepare("SELECT account_id FROM membership WHERE team_id = ?")
        .bind(r.team_id)
        .all<{ account_id: string }>()
    : { results: [{ account_id: r.created_by }] };
  await notifyAll(
    env,
    results.map((m) => m.account_id),
    { kind: "requested", actor_id: r.project_id, team_id: r.team_id, note: topic },
  );
  // Slack and Chat read <!channel> and <url|words> as commands, and these words are a stranger's.
  const plain = (s: string) => s.replace(/[<>]/g, "");
  const title = plain(r.title);
  await announce(env, {
    kind: "requested",
    team_id: r.team_id,
    text: line({ ...r, kind: "requested", times: 1, title, asker: plain(r.asker) }),
    title,
    url: `${hub}/${r.ask === "question" ? "inbox" : "requests"}?id=${topic}`,
  });
}

/**
 * A customer wrote on their request (requests.ts): tell whoever decided on its topic, or everyone
 * who decides on the product's requests while nobody has. Not the team's room: it is one person's.
 */
export async function requestReplied(env: NotifyEnv, request: string): Promise<void> {
  const r = await env.DB.prepare(
    `SELECT q.topic_id, t.decided_by, p.id AS project_id, p.team_id, p.created_by
       FROM request q JOIN topic t ON t.id = q.topic_id JOIN project p ON p.id = q.project_id
      WHERE q.id = ?`,
  )
    .bind(request)
    .first<{
      topic_id: string;
      decided_by: string;
      project_id: string;
      team_id: string;
      created_by: string;
    }>();
  if (!r) return;
  const tos = r.decided_by
    ? [r.decided_by]
    : r.team_id
      ? (
          await env.DB.prepare("SELECT account_id FROM membership WHERE team_id = ?")
            .bind(r.team_id)
            .all<{ account_id: string }>()
        ).results.map((m) => m.account_id)
      : [r.created_by];
  await notifyAll(env, tos, {
    kind: "request_reply",
    actor_id: r.project_id,
    team_id: r.team_id,
    note: r.topic_id,
  });
}

/** Tell several people about the same thing (a team-wide share). */
export async function notifyAll(env: NotifyEnv, tos: string[], e: Omit<Event, "to">) {
  for (const to of tos) await notify(env, { ...e, to });
}

/** A topic's first request, and what kind of request the topic is, as requests.ts reads them. */
const FIRST = `LEFT JOIN request f ON f.id =
  (SELECT id FROM request WHERE topic_id = q.id ORDER BY created, id LIMIT 1)`;
const ASK = "COALESCE(NULLIF(q.kind, ''), NULLIF(f.type, ''), f.kind, '')";

/** The request finished work was made for, until somebody says it shipped. */
const UNSHIPPED = `n.kind IN ('code_merged', 'task_finished') AND g.status = 'done'
  AND z.work_id <> '' AND z.work_id = n.work_id AND z.status IN ('planned', 'started')`;

const FEED_SQL = `SELECT n.id, n.kind, n.work_id, n.actor_id, n.team_id, n.at, n.times, n.read_at, n.note,
         COALESCE(g.title, q.title, '') AS title, COALESCE(a.handle, '') AS actor,
         COALESCE(a.name, '') AS actor_real, COALESCE(t.slug, '') AS team,
         COALESCE(t.name, '') AS team_name, COALESCE(p.title, '') AS product,
         COALESCE(f.from_name, '') AS asker, ${ASK} AS ask,
         COALESCE((SELECT z.id FROM topic z WHERE ${UNSHIPPED}), '') AS topic,
         (SELECT COUNT(DISTINCT CASE WHEN r.from_id <> '' THEN 'f' || r.from_id ELSE 'r' || r.id END)
            FROM topic z JOIN request r ON r.topic_id = z.id WHERE ${UNSHIPPED}) AS customers
  FROM notification n
  LEFT JOIN work g ON g.id = n.work_id
  LEFT JOIN account a ON a.id = n.actor_id
  LEFT JOIN team t ON t.id = n.team_id
  LEFT JOIN project p ON n.kind IN ('requested', 'request_reply') AND p.id = n.actor_id
  LEFT JOIN topic q ON n.kind IN ('requested', 'request_reply') AND q.id = n.note
  ${FIRST}
  WHERE n.account_id = ?`;

/**
 * A piece of work deleted takes its unread feed rows with it, so nobody opens a line about work that is
 * gone. What already left cannot be taken back: answers how many people may have heard by mail or
 * on a device, for the page that undid it to say so. Read rows stay, as history of what was seen.
 */
export async function forgetWork(db: D1Database, workId: string): Promise<{ told: number }> {
  const pushed = [...PUSHED].map((k) => `'${k}'`).join(", ");
  const told = await db
    .prepare(
      `SELECT COUNT(DISTINCT account_id) AS n FROM notification
        WHERE work_id = ? AND (emailed_at != '' OR kind IN (${pushed}))`,
    )
    .bind(workId)
    .first<{ n: number }>();
  await db
    .prepare("DELETE FROM notification WHERE work_id = ? AND read_at = ''")
    .bind(workId)
    .run();
  await db.prepare("DELETE FROM work_follow WHERE work_id = ?").bind(workId).run();
  return { told: Number(told?.n ?? 0) };
}

export type FeedScope = { kind: "all" } | { kind: "mine" } | { kind: "team"; id: string };

const feedScope = (scope: FeedScope, account: string) =>
  scope.kind === "mine"
    ? { where: " AND g.account_id = ?", binds: [account] }
    : scope.kind === "team"
      ? { where: " AND (n.team_id = ? OR g.team_id = ?)", binds: [scope.id, scope.id] }
      : { where: "", binds: [] as string[] };

export async function feed(
  env: NotifyEnv,
  account: string,
  {
    unread = false,
    limit = 50,
    scope = { kind: "all" },
  }: { unread?: boolean; limit?: number; scope?: FeedScope } = {},
): Promise<Row[]> {
  const scoped = feedScope(scope, account);
  const { results } = await env.DB.prepare(
    `${FEED_SQL}${scoped.where}${unread ? " AND n.read_at = ''" : ""} ORDER BY n.at DESC LIMIT ?`,
  )
    .bind(account, ...scoped.binds, Math.min(Math.max(limit, 1), 200))
    .all<Row>();
  return results;
}

/** Notifications for an account that happened after `since`, oldest first: the live stream's read. */
export async function feedSince(env: NotifyEnv, account: string, since: string): Promise<Row[]> {
  const { results } = await env.DB.prepare(`${FEED_SQL} AND n.at > ? ORDER BY n.at ASC LIMIT 50`)
    .bind(account, since)
    .all<Row>();
  return results;
}

export async function unreadCount(
  env: NotifyEnv,
  account: string,
  scope: FeedScope = { kind: "all" },
): Promise<number> {
  const scoped = feedScope(scope, account);
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM notification n LEFT JOIN work g ON g.id = n.work_id
     WHERE n.account_id = ? AND n.read_at = ''${scoped.where}`,
  )
    .bind(account, ...scoped.binds)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/** Mark ids read, or everything unread when no ids are given. Returns how many changed. */
export async function markRead(
  env: NotifyEnv,
  account: string,
  ids?: number[],
  scope: FeedScope = { kind: "all" },
): Promise<number> {
  const at = new Date().toISOString();
  const scoped = feedScope(scope, account);
  const permitted =
    scope.kind === "all"
      ? ""
      : ` AND id IN (SELECT n.id FROM notification n LEFT JOIN work g ON g.id = n.work_id
       WHERE n.account_id = ?${scoped.where})`;
  const stmt = ids?.length
    ? env.DB.prepare(
        `UPDATE notification SET read_at = ? WHERE account_id = ? AND read_at = ''
         AND id IN (${ids.map(() => "?").join(",")})${permitted}`,
      ).bind(at, account, ...ids, ...(permitted ? [account, ...scoped.binds] : []))
    : env.DB.prepare(
        `UPDATE notification SET read_at = ? WHERE account_id = ? AND read_at = ''${permitted}`,
      ).bind(at, account, ...(permitted ? [account, ...scoped.binds] : []));
  const { meta } = await stmt.run();
  return meta.changes ?? 0;
}

export interface LineFacts {
  kind: Kind;
  title: string;
  times: number;
  note?: string;
  /** Who did it, already a display name. When absent it is worked out from the three below. */
  actor_name?: string;
  actor_id?: string;
  /** Handle. */
  actor?: string;
  actor_real?: string;
  /** Team slug, and its name — the name wins. */
  team?: string;
  team_name?: string;
  /**
   * Who a piece of work was sent to, by name. Set only for a room: a channel is read by everyone in it, so
   * work sent there says who it went to rather than "you".
   */
  to?: string;
  /** For `requested`: the product, who asked, and what kind of request it is. */
  product?: string;
  asker?: string;
  ask?: string;
  /** On finished work: how many customers wait to hear it shipped. */
  customers?: number;
}

/**
 * The single sentence a notification reads as. Every surface shows this string.
 *
 * One vocabulary, the same everywhere a person reads about a piece of work: sent, opened, taking, passed
 * on, worked or didn't work, done with. A person is their display name, a team is its name, and
 * "Someone" is kept for the one actor who has no account at all — an anonymous share-link reader.
 */
export function line(r: LineFacts): string {
  const who =
    r.actor_name ||
    (r.actor_id || r.actor
      ? displayName({ id: r.actor_id || "", handle: r.actor, name: r.actor_real })
      : "Someone");
  const title = r.title ? `"${r.title}"` : "untitled work";
  const team = r.team_name || r.team || "";
  const note = r.note ? `: ${r.note}` : "";
  switch (r.kind) {
    case "sent_to_you":
      return r.to
        ? `${who} sent ${title} to ${r.to}${team ? ` in ${team}` : ""}`
        : `${who} sent you ${title}${team ? ` in ${team}` : ""}`;
    case "shared":
      return `${who} shared ${title} with ${team || "your team"}`;
    case "passed":
      return `${who} passed on ${title}${note}`;
    case "pulled":
      return `${who} opened ${title}${r.times > 1 ? ` ${r.times} times` : ""}`;
    case "archived":
      return `${who} archived ${title}`;
    case "reopened":
      return `${who} reopened ${title}${note}`;
    case "sent_back":
      return `${who} sent back ${title}${note}`;
    case "to_review":
      return `${title} is finished and waiting for review${note}`;
    case "joined":
      return `${who} joined ${team || "your team"}`;
    case "made_admin":
      return `${who} made you an admin of ${team || "the team"}`;
    case "removed":
      return `${who} removed you from ${team || "the team"}`;
    case "shelved":
      // Also actorless. "Someone is done with X" would name a person for something a clock did,
      // and the person it would name is whoever never opened it.
      return `${title} went back to Draft because nobody took it${note}`;
    case "reader_unsure":
      return `Passalong couldn't sort ${title} by itself${note}`;
    case "child_done":
      // The note says how it ended — done, or closed without being done — so this does not.
      return `Work made from ${title} is done${note}`;
    case "code_merged":
      return `${title} is done: its change merged${note}`;
    case "review_closed":
      return `${title} is back In progress: its change was closed without merging${note}`;
    case "code_changed":
      return `A change for ${title} ${r.note || "merged"}`;
    case "review_waiting":
      return `${title} has been In review for 3 days: its change is still open${note}`;
    case "requeued":
      return `${title} went quiet, so it is back in the queue for anyone to take${note}`;
    case "stuck":
      return `${title} has gone quiet more than once and needs someone to step in${note}`;
    case "untaken":
      return `Nobody has taken ${title} yet. Give it to someone, take it, or archive it${note}`;
    // The note is "20 of 25". With an actor, it is a teammate's limit told to an owner of the team.
    // At the limit the count is not said: the free plan is a try (2026-11-20), and "1 of 1" says nothing.
    // A team and no actor: a Starter team's own count, told to its owners and whoever reached it.
    case "near_limit": {
      const n = r.note ? `${r.note} ` : "";
      if (!r.actor_id && team)
        return `${team} is using ${n}pieces of work on Starter. Premium takes as much as you like`;
      return r.actor_id
        ? `${who} is using ${n}pieces of work on the free plan`
        : `You're using ${n}pieces of work on the free plan. Choose a plan before it fills up`;
    }
    case "at_limit": {
      if (!r.actor_id && team)
        return `${team} has made all of Starter's work. New work waits until its owner chooses Premium`;
      return r.actor_id
        ? `${who} has used their free try, so they can't send anything new. Premium${team ? ` for ${team}` : ""} would cover everything they send`
        : "You've used your free try. New work waits until you choose a plan";
    }
    // The note is when: "in 7 days, on 10 Nov" or "tomorrow, on 4 Nov". A team's, with its name.
    case "plan_ending": {
      const when = r.note ? ` ${r.note},` : "";
      return team
        ? `${team}'s Premium plan ends${when} and won't renew. After that, the team can't take new work`
        : `Your Solo plan ends${when} and won't renew. After that, new work past the free limit waits`;
    }
    case "still_draft":
      return `${title} is still a draft. Nobody can take it until you mark it Ready`;
    case "stalled":
      // No actor: nothing happened, time passed. Every other sentence here starts with who did it,
      // and "Someone" — what `who` falls back to — would read as a person having done something to
      // the work when the absence of anyone doing anything is the news.
      return `${title} has gone quiet: nobody has heard from whoever holds it${note}`;
    case "task_claimed":
      return `${who}'s agent took ${title}`;
    case "task_finished":
      // Finished by a person with the Finish button (POST /v1/work/:id/finish), not handed in.
      if (r.note === "by hand") return `${who} finished ${title}`;
      // Actorless when it was your own agent: notify() drops what you caused, and your agent
      // finishing your work is the hand-in you most need to hear about.
      return `${r.actor || r.actor_real ? `${who}'s agent` : "Your agent"} finished ${title}`;
    case "task_released":
      return `${who} took ${title} back from your agent`;
    case "blocked":
      return `The agent holding ${title} is stuck on you${note}`;
    case "reassigned":
      return `${who} gave ${title} to someone else${note}`;
    case "asked":
      return `${who}'s agent has a question about ${title}${note}`;
    case "replied":
      return `${who} replied to your agent on ${title}${note}`;
    case "said":
      return `${who} wrote to the team on ${title}${note}`;
    case "signed_up":
      return `${who} signed up${note}`;
    case "billed_twice":
      return `Two subscriptions are paying for one plan${note}. Refund one in Bachs`;
    case "half_set":
      return `Settings are half set on this deployment${note}. See /health and docs/DEPLOY.md`;
    case "mail_limit":
      return `Passalong stopped emailing ${r.note || "someone"} for up to an hour, after too many emails`;
    case "emailed":
      return `An email became ${title}${note}`;
    case "hooked":
      return `${title} came in from ${r.note || "a webhook"}`;
    case "requested": {
      const where = r.product ? ` in ${r.product}` : "";
      if (r.times > 1) return `${r.times} new requests${where}`;
      if (!r.title) return `A customer asked for something${where}`;
      const did = r.ask === "bug" ? "reported" : r.ask === "question" ? "asked about" : "asked for";
      return `${r.asker || "A customer"} ${did} ${title}${where}`;
    }
    case "request_reply": {
      const where = r.product ? ` in ${r.product}` : "";
      if (r.times > 1) return `${r.times} customer replies${where}`;
      return `A customer replied on ${title || "their request"}${where}`;
    }
    case "email_sender":
      return `${r.note || "A new sender"} wants to email you work. Allow or block it in Settings`;
    default:
      return `${who} did something with ${title}`;
  }
}

/**
 * What the person told should do next, in the hub's own words (DESIGN.md §9, 2026-11-18). Said only
 * where the sentence reaches the one person it is for — the feed, its toast and a push — never on
 * the team channel, the log or a mail's subject, where "you" would be whoever reads it. '' when the
 * event asks nothing of anyone.
 */
const NEXT: Partial<Record<string, string>> = {
  passed: "Give it to someone else, or do it yourself.",
  reopened: "Read why at the top of the work.",
  reader_unsure: "Check what it filed, and fix the title or where it went.",
  child_done: "Open the work it came from to see what is left.",
  stalled: "Stop this agent and give it to someone else, or wait.",
  stuck: "Stop this agent and give it to someone else.",
  task_finished: "Reopen it if it isn't right.",
  code_merged: "Reopen it if it isn't right.",
  review_waiting: "Ask for a review, or merge it.",
  to_review: "Approve it, or send it back with a reason.",
  sent_back: "Read why at the end of the work.",
  replied: "Your agent reads it next time it checks in.",
  blocked: "Reply and it carries on.",
  asked: "Reply and it carries on.",
};
const nextFor = (r: LineFacts) =>
  r.customers
    ? `${r.customers} ${r.customers === 1 ? "customer" : "customers"} asked for this. Press Shipped once they have it.`
    : (NEXT[r.kind] ?? "");
/** line() and, after it, what to do next: the sentence a notification says to its one reader. */
export function told(r: LineFacts): string {
  const said = line(r);
  const next = nextFor(r);
  if (!next) return said;
  return `${said}${/[.?!…]$/.test(said) ? "" : "."} ${next}`;
}

/** The actor as a person reads them. '' only for an anonymous share-link reader. */
const actorName = (r: Row) =>
  ABOUT_REQUEST.has(r.kind)
    ? r.times > 1 || r.kind === "request_reply"
      ? ""
      : r.asker
    : r.actor_id
      ? displayName({ id: r.actor_id, handle: r.actor, name: r.actor_real })
      : "";

/** The hub page it opens, '' when there is none: deleted work leaves its line and no page. */
const pageOf = (r: Row): string => {
  if (r.topic) return `/hub/requests?id=${r.topic}`;
  if (!ABOUT_REQUEST.has(r.kind)) return r.work_id && r.title ? `/hub/w/${r.work_id}` : "";
  // A decision is made in Requests. A reply, a question, or several of anything is the inbox's.
  if (r.times === 1 && r.title)
    return `/hub/${r.kind === "request_reply" || r.ask === "question" ? "inbox" : "requests"}?id=${r.note}`;
  return `/hub/inbox?state=all${r.product ? `&product=${r.actor_id}` : ""}`;
};

export const summary = (r: Row) => ({
  id: r.id,
  kind: r.kind,
  work: r.work_id,
  page: pageOf(r),
  actor: r.actor,
  actor_name: actorName(r),
  team: r.team,
  team_name: r.team_name || "",
  title: r.title,
  at: r.at,
  times: r.times,
  note: ABOUT_REQUEST.has(r.kind) ? "" : r.note,
  read: Boolean(r.read_at),
  text: told(r),
  // The same sentence in its two halves, for a page that sets them apart.
  said: line(r),
  next: nextFor(r),
});
