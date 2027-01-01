/**
 * An admin looking at a customer's hub as that customer sees it, to help with a problem.
 *
 * It is at an address of its own (hosts.ts), so it never mixes with the admin's own sign-in, and it
 * can only look. Three things hold that, each enough alone: the address takes reads and nothing else
 * (`viewRefuses`), its sign-in is refused everywhere but there, and the database it is given drops
 * every write (`readOnly`), which is also why looking marks nothing as seen.
 *
 * It starts with a reason, is opened once from superadmin, and ends by itself. It also ends the moment
 * the admin stops being one or signs out of superadmin. Imports no sibling `.ts`, for its test.
 */

/** How long a look lasts once opened, and how long the link to open it waits. */
export const VIEW_MS = 30 * 60 * 1000;
const TICKET_MS = 60 * 1000;

async function sha256(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const later = (at: string, ms: number) => new Date(Date.parse(at) + ms).toISOString();

export async function startView(
  db: D1Database,
  o: { id: string; ticket: string; admin: string; account: string; reason: string; at: string },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO support_view (id, admin_id, account_id, reason, created, ticket, expires)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(o.id, o.admin, o.account, o.reason, o.at, await sha256(o.ticket), later(o.at, TICKET_MS))
    .run();
}

/** Use the link, once. What comes back says whether `cookie` now opens the customer's hub. */
export async function enterView(
  db: D1Database,
  ticket: string,
  cookie: string,
  at: string,
): Promise<boolean> {
  const done = await db
    .prepare(
      "UPDATE support_view SET hash = ?, expires = ? WHERE ticket = ? AND hash = '' AND expires > ?",
    )
    .bind(await sha256(cookie), later(at, VIEW_MS), await sha256(ticket), at)
    .run();
  return done.meta.changes > 0;
}

export interface View {
  id: string;
  admin_id: string;
  account_id: string;
  name: string;
  expires: string;
}

/** The look a cookie opens, or null once it is over or the account is gone. */
export async function viewOf(db: D1Database, cookie: string, at: string): Promise<View | null> {
  if (!cookie) return null;
  return db
    .prepare(
      `SELECT v.id, v.admin_id, v.account_id, v.expires,
              COALESCE(NULLIF(a.name, ''), NULLIF(a.handle, ''), NULLIF(a.email, ''), a.id) AS name
         FROM support_view v
         JOIN account a ON a.id = v.account_id AND a.deleted_at = ''
         JOIN account me ON me.id = v.admin_id AND me.suspended_at = '' AND me.deleted_at = ''
        WHERE v.hash = ? AND v.expires > ?`,
    )
    .bind(await sha256(cookie), at)
    .first<View>();
}

export async function endView(db: D1Database, cookie: string, at: string): Promise<void> {
  await db
    .prepare("UPDATE support_view SET expires = ? WHERE hash = ? AND expires > ?")
    .bind(at, await sha256(cookie), at)
    .run();
}

/** What a dropped write answers: it ran, and changed nothing. */
const NOTHING = { success: true, results: [], meta: { changes: 0, last_row_id: 0, duration: 0 } };

/**
 * The database with every write dropped. Dropped and not refused, since some reads also note that they
 * happened (a work's pull count, the last time the list was seen), and the page is still wanted.
 */
export function readOnly<T extends object>(db: T): T {
  const reads = (sql: unknown) =>
    /^\s*(?:SELECT|WITH)\b/i.test(String(sql)) &&
    !/\b(?:INSERT|UPDATE|DELETE|REPLACE)\s/.test(String(sql).replace(/'[^']*'/g, "''"));
  const inert: object = {
    bind: () => inert,
    first: async () => null,
    all: async () => NOTHING,
    run: async () => NOTHING,
    raw: async () => [],
  };
  return new Proxy(db, {
    get(target, prop) {
      const value = Reflect.get(target, prop, target);
      if (typeof value !== "function") return value;
      if (prop === "prepare")
        return (sql: unknown) => (reads(sql) ? value.call(target, sql) : inert);
      if (prop === "batch")
        return async (statements: object[]) => {
          const kept = statements.filter((s) => s !== inert);
          const answers = kept.length ? await value.call(target, kept) : [];
          return statements.map((s) => (s === inert ? NOTHING : answers.shift()));
        };
      // `exec` runs raw text and `withSession`/`dump` hand out another way in. Nothing here uses them.
      return () => {
        throw new Error("Only reading is possible while viewing a customer's hub.");
      };
    },
  });
}
