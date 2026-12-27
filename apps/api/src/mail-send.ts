// Transactional mail through Cloudflare Email Service: a Worker binding, no API key, no vendor
// SDK. Optional by design — without the EMAIL binding (local dev, or before the sender domain is
// onboarded) nothing is sent and the caller carries on, because the notification row is the
// record and mail is only a channel over it.
//
// Two setup facts that decide whether a send succeeds:
//   - EMAIL_FROM must be on a domain onboarded to Email Service, or every send is
//     E_SENDER_NOT_VERIFIED.
//   - Sending to arbitrary recipients needs the Workers Paid plan. On any plan you may send to
//     addresses verified as Email Routing destinations in the same account, free.
//
// The transport, apart from the templates. It imports nothing, which is what makes it testable:
// Node's type stripping cannot resolve a sibling `./x.js` import, and email.ts has two of them.
/** The `send_email` binding. Typed here so the app does not depend on the beta type shipping. */
export interface SendEmail {
  send(message: {
    from: string;
    to: string;
    subject: string;
    text: string;
    html?: string;
    replyTo?: string;
    headers?: Record<string, string>;
  }): Promise<unknown>;
}

export type MailEnv = {
  EMAIL?: SendEmail;
  /** Where the pause and the hourly limit are kept (allowMail). Without it, as in a test, neither applies. */
  DB?: D1Database;
  EMAIL_FROM?: string;
  /** How the sender is named in an inbox list. Empty sends the bare address. */
  EMAIL_FROM_NAME?: string;
  /** The canonical host. The mark and the masthead link are absolute, as everything in a mail is. */
  PUBLIC_ORIGIN?: string;
};

const DEFAULT_FROM = "no-reply@passalong.dev";
const DEFAULT_FROM_NAME = "Passalong";

/**
 * The sender, as an inbox lists it.
 *
 * A bare address leaves Gmail to show the local part, so every mail from the product arrived from
 * "no-reply" — which names the one thing the sender cannot do rather than who it is. RFC 5322's
 * display-name form fixes that, and it is quoted because the name is configurable and a comma or a
 * colon in it would otherwise split the header.
 */
export function fromLine(address: string, name: string): string {
  const clean = name.trim().replace(/["\\]/g, "");
  return clean ? `"${clean}" <${address}>` : address;
}

/**
 * Emails one address is sent in an hour. More than this is a fault, not news: on 2026-12-26 one
 * person was sent 155 in nine minutes. Raise it here if somebody real ever reaches it.
 */
export const MAIL_LIMIT = 20;
const HOUR_MS = 60 * 60 * 1000;
const hourBefore = (at: string) => new Date(Date.parse(at) - HOUR_MS).toISOString();

/** The code a caller is told when an email was stopped here. Final: a stopped email is never sent later. */
export const HELD = "HELD";

/**
 * Whether this email may go: not while an admin has paused email, and not past MAIL_LIMIT in an hour
 * to one address. Every email asks here first, through sendMail() or, for the ones that leave through
 * Amazon SES, emailCustomers(). The switch is read each time, so a pause holds from the next email.
 *
 * `essential` is a password reset, an email confirmation, or the alert that the limit was reached:
 * sent during a pause, and counted apart from the rest.
 *
 * Lets the email go when the database cannot be read: a fault here must not lock people out.
 */
export async function allowMail(
  db: D1Database,
  to: string,
  essential = false,
  at = new Date().toISOString(),
): Promise<boolean> {
  try {
    if (!essential) {
      const { meta } = await db
        .prepare("UPDATE mail_switch SET held = held + 1 WHERE id = 1 AND paused_at <> ''")
        .run();
      if (meta.changes) return false;
    }
    // Counted in one statement, so emails sent at the same moment cannot all read the same number.
    const row = await db
      .prepare(
        `INSERT INTO mail_count (address, essential, since, sent) VALUES (?1, ?2, ?3, 1)
         ON CONFLICT (address, essential) DO UPDATE SET
           sent = CASE WHEN since <= ?4 THEN 1 ELSE sent + 1 END,
           told = CASE WHEN since <= ?4 THEN '' ELSE told END,
           since = CASE WHEN since <= ?4 THEN ?3 ELSE since END
         RETURNING sent`,
      )
      .bind(to.trim().toLowerCase(), essential ? 1 : 0, at, hourBefore(at))
      .first<{ sent: number }>();
    return Number(row?.sent ?? 0) <= MAIL_LIMIT;
  } catch (e) {
    console.error("email", "limit-unread", (e as Error).message);
    return true;
  }
}

export interface MailState {
  paused: boolean;
  paused_at: string;
  /** The admin who paused it, as a name. */
  paused_by: string;
  /** Emails not sent since the pause began. */
  held: number;
  limit: number;
  /** Addresses past the limit now: when they get email again, and how many were not sent. */
  stopped: { address: string; until: string; held: number }[];
}

/** What the admin page shows about outgoing email. */
export async function mailState(db: D1Database, at = new Date().toISOString()): Promise<MailState> {
  const s = await db
    .prepare(
      `SELECT s.paused_at, s.held, COALESCE(NULLIF(a.name, ''), NULLIF(a.handle, ''), a.email, '') AS by
         FROM mail_switch s LEFT JOIN account a ON a.id = s.paused_by WHERE s.id = 1`,
    )
    .first<{ paused_at: string; held: number; by: string }>();
  const { results } = await db
    .prepare(
      `SELECT address, MAX(since) AS since, SUM(sent - ?1) AS held FROM mail_count
        WHERE sent > ?1 AND since > ?2 GROUP BY address ORDER BY since DESC LIMIT 50`,
    )
    .bind(MAIL_LIMIT, hourBefore(at))
    .all<{ address: string; since: string; held: number }>();
  return {
    paused: Boolean(s?.paused_at),
    paused_at: s?.paused_at ?? "",
    paused_by: s?.paused_at ? s.by : "",
    held: s?.paused_at ? Number(s.held) : 0,
    limit: MAIL_LIMIT,
    stopped: results.map((r) => ({
      address: r.address,
      until: new Date(Date.parse(r.since) + HOUR_MS).toISOString(),
      held: Number(r.held),
    })),
  };
}

/** Pause all email, or turn it back on. Pausing twice keeps who did it first, and the count. */
export async function pauseMail(
  db: D1Database,
  paused: boolean,
  by: string,
  at = new Date().toISOString(),
): Promise<void> {
  await db
    .prepare(
      paused
        ? "UPDATE mail_switch SET paused_at = ?1, paused_by = ?2, held = 0 WHERE id = 1 AND paused_at = ''"
        : "UPDATE mail_switch SET paused_at = '', paused_by = '', held = 0 WHERE id = 1",
    )
    .bind(...(paused ? [at, by] : []))
    .run();
}

/**
 * Addresses that reached the limit and nobody has been told about, each given once an hour; and
 * whether an email about them is due. Many can reach it in one fault, and telling the admin must not
 * be the next flood.
 */
export async function newlyStopped(
  db: D1Database,
  at = new Date().toISOString(),
): Promise<{ addresses: string[]; email: boolean }> {
  const { results } = await db
    .prepare("UPDATE mail_count SET told = ? WHERE sent > ? AND told = '' RETURNING address")
    .bind(at, MAIL_LIMIT)
    .all<{ address: string }>();
  if (!results.length) return { addresses: [], email: false };
  const { meta } = await db
    .prepare("UPDATE mail_switch SET alerted_at = ? WHERE id = 1 AND alerted_at <= ?")
    .bind(at, hourBefore(at))
    .run();
  return { addresses: [...new Set(results.map((r) => r.address))], email: meta.changes > 0 };
}

/** Forget counts whose hour is over, so an address is not kept longer than it is needed. */
export async function sweepMailCounts(
  db: D1Database,
  at = new Date().toISOString(),
): Promise<void> {
  await db.prepare("DELETE FROM mail_count WHERE since <= ?").bind(hourBefore(at)).run();
}

/**
 * Send one mail, in both parts. Never throws: a bounced or unconfigured mailer must not fail the
 * request that triggered it. Returns whether it actually went out.
 *
 * The text half is not a fallback nobody sees — it is what a terminal client, a screen reader in
 * plain-text mode and a spam filter all read, and it is why every mail here is written as lines
 * first and decorated second.
 */
export async function sendMail(
  env: MailEnv,
  to: string,
  subject: string,
  lines: string[],
  html?: string,
  /**
   * For mail to a customer (docs/LOOP.md): the name it is from, where their reply goes, and the
   * header that stops an auto-responder answering it. Everything else here is mail to our own users.
   */
  opts: {
    fromName?: string;
    replyTo?: string;
    headers?: Record<string, string>;
    /** Told the service's error code when it did not go out, for a caller that tries again. */
    failed?: (code: string) => void;
    /** Told its Message-ID when it went, for a caller whose next email joins the same thread. */
    sent?: (messageId: string) => void;
    /** Goes out during a pause, and has a limit of its own: see allowMail. */
    essential?: boolean;
  } = {},
): Promise<boolean> {
  if (!env.EMAIL || !to) return false;
  if (env.DB && !(await allowMail(env.DB, to, opts.essential))) {
    opts.failed?.(HELD);
    return false;
  }
  const address = env.EMAIL_FROM || DEFAULT_FROM;
  const named = fromLine(address, opts.fromName ?? env.EMAIL_FROM_NAME ?? DEFAULT_FROM_NAME);
  const message = {
    to,
    subject,
    text: lines.join("\n"),
    ...(html ? { html } : {}),
    ...(opts.replyTo ? { replyTo: opts.replyTo } : {}),
    ...(opts.headers ? { headers: opts.headers } : {}),
  };
  const went = (result: unknown) => {
    opts.sent?.((result as { messageId?: string } | undefined)?.messageId || "");
    return true;
  };
  try {
    return went(await env.EMAIL.send({ from: named, ...message }));
  } catch (e) {
    let code = (e as { code?: string }).code || "";
    console.error("email", code, (e as Error).message);
    // A sender this service will not parse must cost the display name, not the mail. Failure here
    // is silent by design — nothing upstream is allowed to fail because a mail did — so a strict
    // validator would otherwise stop every notification with nothing to show for it.
    if (named !== address) {
      try {
        const result = await env.EMAIL.send({ from: address, ...message });
        console.error("email", "sender-name-refused", "sent as the bare address");
        return went(result);
      } catch (retry) {
        code = (retry as { code?: string }).code || code;
        console.error("email", "retry", (retry as Error).message);
      }
    }
    opts.failed?.(code);
    return false;
  }
}

/**
 * Somebody handed you work. The one mail that is addressed rather than announced.
 *
 * It used to end with "mark it done when it lands: passalong done <id>", which is now the wrong
 * instruction twice over: `done` archives a piece of work, and what the sender is actually owed is whether
 * it worked. So the mail ends where the loop does — `works` or `broken`.
 */
