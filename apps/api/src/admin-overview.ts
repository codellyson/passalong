/**
 * How Passalong is doing, for the first page of superadmin: counts, and sign-ups by day.
 *
 * Counts only. It says how many customers wrote in and never what they wrote: that is the business's,
 * and running Passalong is no reason to read it. Helping one customer is, with a reason kept on record:
 * see support-view.ts.
 *
 * Imports no sibling `.ts`, like admin-users.ts, so test/admin-overview.test.mjs runs it as it is.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** How many days of sign-ups the chart holds. */
export const SIGNUP_DAYS = 30;

export interface Overview {
  /** Accounts that exist, and how many were made in the last 7 days and the 7 before. */
  accounts: number;
  joined: number;
  joined_before: number;
  /** Did something in the last 7 days: signed in, used a connected tool, or worked on something. */
  active: number;
  /** Plans someone pays for, by card or by invoice, and plans given away, people and teams together. */
  paying: number;
  given: number;
  suspended: number;
  /** Apps with a website chat; what customers sent, and work finished, in the last 7 days. */
  chats: number;
  requests: number;
  finished: number;
  /** Oldest first, one a day with none left out. Days are UTC. The last one is today, still going. */
  signups: { day: string; n: number }[];
}

export async function overview(db: D1Database, at: string): Promise<Overview> {
  const ago = (days: number) => new Date(Date.parse(at) - days * DAY_MS).toISOString();
  const days = Array.from({ length: SIGNUP_DAYS }, (_, i) => ago(SIGNUP_DAYS - 1 - i).slice(0, 10));
  const [counts, signups] = await Promise.all([
    db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM account WHERE deleted_at = '') AS accounts,
           (SELECT COUNT(*) FROM account WHERE deleted_at = '' AND created >= ?1) AS joined,
           (SELECT COUNT(*) FROM account WHERE deleted_at = '' AND created >= ?2 AND created < ?1) AS joined_before,
           (SELECT COUNT(*) FROM account WHERE deleted_at = '' AND id IN (
              SELECT account_id FROM session WHERE created >= ?1
              UNION SELECT account_id FROM token WHERE last_used >= ?1
              UNION SELECT account_id FROM oauth_token WHERE last_used >= ?1
              UNION SELECT account_id FROM "work" WHERE created >= ?1
              UNION SELECT account_id FROM task_event WHERE at >= ?1)) AS active,
           (SELECT COUNT(*) FROM account WHERE deleted_at = '' AND plan = 'solo'
              AND (subscription_id <> '' OR (plan_invoiced = 1 AND plan_until > ?3)))
             + (SELECT COUNT(*) FROM team WHERE plan = 'team'
              AND (subscription_id <> '' OR (plan_invoiced = 1 AND plan_until > ?3))) AS paying,
           (SELECT COUNT(*) FROM account WHERE deleted_at = '' AND plan = 'solo' AND plan_until > ?3
              AND plan_invoiced = 0)
             + (SELECT COUNT(*) FROM team WHERE plan = 'team' AND plan_until > ?3
              AND plan_invoiced = 0) AS given,
           (SELECT COUNT(*) FROM account WHERE deleted_at = '' AND suspended_at <> '') AS suspended,
           (SELECT COUNT(DISTINCT project_id) FROM website_chat) AS chats,
           (SELECT COUNT(*) FROM request WHERE created >= ?1) AS requests,
           (SELECT COUNT(DISTINCT p.work_id) FROM proof p JOIN "work" w ON w.id = p.work_id
             WHERE p.at >= ?1 AND w.status = 'done' AND w.outcome = 'finished') AS finished`,
      )
      .bind(ago(7), ago(14), at)
      .first<Omit<Overview, "signups">>(),
    db
      .prepare(
        `SELECT SUBSTR(created, 1, 10) AS day, COUNT(*) AS n FROM account
          WHERE deleted_at = '' AND created >= ? GROUP BY day`,
      )
      .bind(days[0])
      .all<{ day: string; n: number }>(),
  ]);
  const made = new Map(signups.results.map((r) => [r.day, r.n]));
  return {
    ...(counts as Omit<Overview, "signups">),
    signups: days.map((day) => ({ day, n: made.get(day) ?? 0 })),
  };
}
