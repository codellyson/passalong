/**
 * Superadmin's lists beside the accounts: who pays, every team, and what admins have done.
 *
 * The payment provider holds the money: what was charged, and whether it is by the month or the year.
 * What is kept here is which plan, since when, and when a cancelled one stops. Imports no sibling
 * `.ts`, like admin-users.ts, so test/admin-lists.test.mjs runs it as it is.
 */

const PAGE = 50;
const offsetOf = (cursor: string | undefined) => Math.max(Math.floor(Number(cursor)) || 0, 0);
const like = (q: string | undefined) => `%${(q ?? "").trim().toLowerCase()}%`;

/** A page of rows, asked for one longer than it is to learn whether there is another. */
const paged = <T>(rows: T[], offset: number) => ({
  rows: rows.slice(0, PAGE),
  next_cursor: rows.length > PAGE ? String(offset + PAGE) : null,
});

/** Who owns a team: the owner who has been in it longest. */
const OWNER = `(SELECT m.account_id FROM membership m WHERE m.team_id = t.id AND m.role = 'owner'
  ORDER BY m.joined LIMIT 1)`;
const NAME = (a: string) =>
  `COALESCE(NULLIF(${a}.name, ''), NULLIF(${a}.handle, ''), NULLIF(${a}.email, ''), ${a}.id)`;

// ---- subscriptions ------------------------------------------------------------------------------

export const SUBSCRIPTION_STATES = ["paying", "ending", "ended"] as const;
type State = (typeof SUBSCRIPTION_STATES)[number];

export interface Subscription {
  kind: "account" | "team";
  id: string;
  name: string;
  /** The account to open: whose it is, or who owns the team. '' when a team has no owner. */
  account_id: string;
  email: string;
  plan: "solo" | "team";
  state: State;
  since: string;
  ends: string;
  seats: number;
  members: number;
  /** Paid by invoice: it stops on `ends` unless an admin sets it again. */
  invoiced: 0 | 1;
}

/**
 * Everything somebody has ever paid for. `subscription_id` is kept when a subscription lapses, which
 * is what tells an ended one from a plan that was only ever given. A plan being given to somebody who
 * used to pay (`plan_until`) is a gift, so it is not here as paying.
 *
 * A plan set by hand and paid by invoice (`plan_invoiced`, migration 0128) is one too. It is paying
 * until its date, which is its `ends`. `NOW` is when it is being read, written in rather than bound
 * because both queries below number their own parameters.
 */
const SUBSCRIPTIONS = `SELECT 'account' AS kind, a.id, ${NAME("a")} AS name, a.id AS account_id, a.email,
    'solo' AS plan, a.plan AS stored, a.plan_since AS since, a.plan_ends AS ends, a.plan_until AS until,
    1 AS seats, 1 AS members, a.subscription_id = '' AS invoiced
  FROM account a WHERE a.deleted_at = '' AND (a.subscription_id <> '' OR a.plan_invoiced = 1)
  UNION ALL
  SELECT 'team', t.id, t.name, COALESCE(o.id, ''), COALESCE(o.email, ''),
    'team', t.plan, t.plan_since, t.plan_ends, t.plan_until,
    t.seats, (SELECT COUNT(*) FROM membership m WHERE m.team_id = t.id), t.subscription_id = ''
  FROM team t LEFT JOIN account o ON o.id = ${OWNER}
  WHERE t.subscription_id <> '' OR t.plan_invoiced = 1`;

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";
const STATED = `SELECT kind, id, name, account_id, email, plan, since, seats, members, invoiced,
    CASE WHEN invoiced THEN until ELSE ends END AS ends,
    CASE WHEN stored NOT IN ('solo', 'team') THEN 'ended'
      WHEN invoiced THEN CASE WHEN until > ${NOW} THEN 'paying' ELSE 'ended' END
      WHEN until <> '' THEN 'ended' WHEN ends <> '' THEN 'ending' ELSE 'paying' END AS state
  FROM (${SUBSCRIPTIONS})`;

export async function subscriptions(
  db: D1Database,
  ask: { state?: string; q?: string; cursor?: string },
) {
  const offset = offsetOf(ask.cursor);
  const state = (SUBSCRIPTION_STATES as readonly string[]).includes(ask.state ?? "")
    ? ask.state
    : "";
  const [list, counts] = await Promise.all([
    db
      .prepare(
        `SELECT * FROM (${STATED}) WHERE (?1 = '' OR state = ?1)
           AND (LOWER(name) LIKE ?2 OR LOWER(email) LIKE ?2)
         ORDER BY CASE state WHEN 'ending' THEN 0 WHEN 'paying' THEN 1 ELSE 2 END,
           CASE state WHEN 'ending' THEN ends ELSE '' END, since DESC, id LIMIT ?3 OFFSET ?4`,
      )
      .bind(state, like(ask.q), PAGE + 1, offset)
      .all<Subscription>(),
    db
      .prepare(`SELECT state, plan, COUNT(*) AS n FROM (${STATED}) GROUP BY state, plan`)
      .all<{ state: State; plan: string; n: number }>(),
  ]);
  const sum = (s: State, plan?: string) =>
    counts.results
      .filter((r) => r.state === s && (!plan || r.plan === plan))
      .reduce((n, r) => n + r.n, 0);
  const { rows, next_cursor } = paged(list.results, offset);
  return {
    subscriptions: rows,
    next_cursor,
    counts: {
      paying: sum("paying"),
      ending: sum("ending"),
      ended: sum("ended"),
      premium: sum("paying", "team") + sum("ending", "team"),
      solo: sum("paying", "solo") + sum("ending", "solo"),
    },
  };
}

// ---- teams --------------------------------------------------------------------------------------

export interface TeamRow {
  id: string;
  name: string;
  slug: string;
  plan: string;
  created: string;
  members: number;
  apps: number;
  work: number;
  account_id: string;
  owner: string;
}

export async function teams(db: D1Database, ask: { plan?: string; q?: string; cursor?: string }) {
  const offset = offsetOf(ask.cursor);
  const where = `WHERE (?1 = '' OR t.plan = ?1) AND (LOWER(t.name) LIKE ?2 OR LOWER(t.slug) LIKE ?2
    OR LOWER(COALESCE(o.email, '')) LIKE ?2)`;
  const from = `FROM team t LEFT JOIN account o ON o.id = ${OWNER}`;
  const args = [ask.plan ?? "", like(ask.q)];
  const [list, total] = await Promise.all([
    db
      .prepare(
        `SELECT t.id, t.name, t.slug, t.plan, t.created,
           (SELECT COUNT(*) FROM membership m WHERE m.team_id = t.id) AS members,
           (SELECT COUNT(*) FROM project p WHERE p.team_id = t.id) AS apps,
           (SELECT COUNT(*) FROM "work" w WHERE w.team_id = t.id) AS work,
           COALESCE(o.id, '') AS account_id, COALESCE(${NAME("o")}, '') AS owner
         ${from} ${where} ORDER BY t.created DESC, t.id LIMIT ?3 OFFSET ?4`,
      )
      .bind(...args, PAGE + 1, offset)
      .all<TeamRow>(),
    db
      .prepare(`SELECT COUNT(*) AS n ${from} ${where}`)
      .bind(...args)
      .first<{ n: number }>(),
  ]);
  const { rows, next_cursor } = paged(list.results, offset);
  return { teams: rows, next_cursor, total: total?.n ?? 0 };
}

// ---- what admins did ----------------------------------------------------------------------------

/** What each recorded thing reads as, after the admin's name and before whom it was done to. */
const DID: Record<string, string> = {
  signed_in: "signed in to superadmin",
  recovery: "signed in with a recovery code",
  second_set_up: "set up an authenticator app",
  second_changed: "took off their authenticator app to set up another",
  second_reset: "reset the authenticator app of",
  view: "viewed the hub of",
  signout: "signed out",
  suspend: "suspended",
  unsuspend: "lifted the suspension of",
  comp: "gave a plan to",
  delete: "deleted the account of",
  gift: "gave a plan to",
  gift_back: "took back a plan given",
  invoiced: "marked as paid by invoice the plan of",
  invoiced_off: "marked as given free the plan of",
  admin_add: "made an admin of",
  admin_new: "made an admin account for",
  admin_remove: "removed as an admin",
  mail_pause: "paused all email",
  mail_resume: "turned email back on",
  news_send: "sent product news",
  week_send: "sent the Monday email",
  week_one: "sent the Monday email to",
  support_times: "changed the support times",
};
export type AdminAct = keyof typeof DID & string;

export async function record(
  db: D1Database,
  e: {
    by: string;
    action: AdminAct;
    at: string;
    subject?: string;
    kind?: "account" | "team";
    detail?: string;
  },
): Promise<void> {
  await db
    .prepare(
      "INSERT INTO admin_event (at, by_account, action, kind, subject, detail) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(
      e.at,
      e.by,
      e.action,
      e.subject ? (e.kind ?? "account") : "",
      e.subject ?? "",
      (e.detail ?? "").slice(0, 400),
    )
    .run();
}

export interface AdminEvent {
  id: number;
  at: string;
  by: string;
  did: string;
  /** The account or team it was done to, '' when it was to none. */
  to: string;
  /** The account to open, '' when it was deleted or it is a team. */
  account_id: string;
  detail: string;
}

/** Newest first. `subject` is one account's, for its own page. */
export async function adminEvents(
  db: D1Database,
  ask: { cursor?: string; subject?: string },
): Promise<{ events: AdminEvent[]; next_cursor: string | null }> {
  const { results } = await db
    .prepare(
      `SELECT e.id, e.at, e.action, e.kind, e.subject, e.detail,
         CASE WHEN b.deleted_at = '' THEN ${NAME("b")} ELSE 'A deleted account' END AS by_name,
         CASE WHEN e.kind = 'team' THEN COALESCE(t.name, 'a deleted team')
           WHEN a.deleted_at = '' THEN ${NAME("a")} ELSE 'a deleted account' END AS to_name,
         COALESCE(a.deleted_at, 'gone') AS gone
       FROM admin_event e
       LEFT JOIN account b ON b.id = e.by_account
       LEFT JOIN account a ON a.id = e.subject AND e.kind = 'account'
       LEFT JOIN team t ON t.id = e.subject AND e.kind = 'team'
       WHERE (?1 = '' OR e.subject = ?1) AND (?2 = 0 OR e.id < ?2)
       ORDER BY e.id DESC LIMIT ?3`,
    )
    .bind(ask.subject ?? "", offsetOf(ask.cursor), PAGE + 1)
    .all<{
      id: number;
      at: string;
      action: string;
      kind: string;
      subject: string;
      detail: string;
      by_name: string;
      to_name: string;
      gone: string;
    }>();
  const rows = results.slice(0, PAGE);
  return {
    events: rows.map((r) => ({
      id: r.id,
      at: r.at,
      by: r.by_name,
      did: DID[r.action] ?? r.action,
      to: r.subject ? r.to_name : "",
      account_id: r.kind === "account" && r.gone === "" ? r.subject : "",
      detail: r.detail,
    })),
    next_cursor: results.length > PAGE ? String(rows.at(-1)?.id) : null,
  };
}
