/**
 * A plan given rather than bought: who gave it, to whom, until when, and why.
 *
 * Comping somebody was an UPDATE typed against production. It worked, and recorded nothing — so
 * "why does this account have Solo" had no answer a month later, and a comp meant to last a quarter
 * lasted until somebody happened to look. See migrations/0026_gifts.sql.
 *
 * THE ONE RULE THIS MODULE EXISTS TO KEEP: a gift never touches a subscription. Not when it is
 * given, and not when it is revoked. A paid plan belongs to the provider — it is the provider that
 * says when it starts and stops — and an operator's good intentions writing over `plan_until` would
 * end a plan somebody is being charged for. So both directions check `subscription_id` first.
 *
 * Imports no sibling `.ts`, like claims.ts and billing.ts: it is tested against a real SQLite with
 * the real migrations, and a value import of a sibling is what Node's type stripping cannot follow.
 *
 * A plan set here may also be one the customer pays for by invoice (`invoiced`, migration 0128). It
 * is given and ends the same way; only who is counted as paying, and what they are told, differ.
 *
 * `planNow()` in quota.ts is the reading half of the same feature and is deliberately separate —
 * every request reads a plan, and almost none of them give one away.
 */

/**
 * Whoever the deployment itself names in `ADMIN_ACCOUNTS`: the platform's owner.
 *
 * This is the only thing that can make or unmake a super. A super runs the product day to day —
 * comping accounts, reading what has been given — and cannot mint another one, so an admin session
 * somebody walks up to cannot leave a permanent second owner behind. Changing who may is changing
 * the deployment, by whoever already has that access.
 */
export function isPlatformOwner(list: unknown, account: string): boolean {
  if (!account) return false;
  return String(list ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .includes(account);
}

/**
 * Whether this account runs the product.
 *
 * Two ways to be one: `role = 'super'` on the account (migrations/0027_super.sql), or the id in the
 * deployment's `ADMIN_ACCOUNTS`, which is the platform's owner and is a super by definition.
 *
 * Being a super is permission to run the product, not to decide who else may: isPlatformOwner() is
 * what the routes that hand out the role ask instead.
 */
export async function isAdmin(db: D1Database, list: unknown, account: string): Promise<boolean> {
  if (!account) return false;
  if (isPlatformOwner(list, account)) return true;
  const row = await db
    .prepare("SELECT role FROM account WHERE id = ?")
    .bind(account)
    .first<{ role: string }>();
  return row?.role === "super";
}

/** Give an account the role. Writing it twice is not an error: the second one is the same fact. */
export async function makeSuper(
  db: D1Database,
  { account, by, at }: { account: string; by: string; at: string },
): Promise<void> {
  await db
    .prepare("UPDATE account SET role = 'super', role_since = ?, role_by = ? WHERE id = ?")
    .bind(at, by, account)
    .run();
}

/**
 * Take the role back. The account is untouched — its work, its plan and its sign-in are its own,
 * and losing the power to comp somebody is not losing what you wrote.
 *
 * The last super cannot be removed, by themselves or by anybody. A product with no operator and no
 * way to make one is recoverable only by editing a secret and redeploying, which is exactly the
 * everyday answer this role exists to replace.
 */
export async function unSuper(
  db: D1Database,
  { account, by, at }: { account: string; by: string; at: string },
): Promise<Record<string, never> | Refusal> {
  const row = await db
    .prepare("SELECT role FROM account WHERE id = ?")
    .bind(account)
    .first<{ role: string }>();
  if (!row) return { status: 404, error: `no account ${account}` };
  if (row.role !== "super") return { status: 409, error: `${account} is not an admin` };
  const others = await db
    .prepare("SELECT COUNT(*) AS n FROM account WHERE role = 'super' AND id <> ?")
    .bind(account)
    .first<{ n: number }>();
  if (!Number(others?.n))
    return {
      status: 409,
      error: "that is the last admin: add another one first, or only the owner account can add one",
    };
  await db
    .prepare("UPDATE account SET role = '', role_since = ?, role_by = ? WHERE id = ?")
    .bind(at, by, account)
    .run();
  return {};
}

/**
 * People and teams matching what somebody has typed, for the field that asks who a gift is for.
 *
 * Because nobody remembers handles. The operator routes take `@handle`, `team/slug` or an account
 * id — all three exact — and an operator comping a customer knows a name, or half an email, and
 * was left guessing at the rest.
 *
 * Matching is a contains on the three things somebody might type: the name, the handle, the email.
 * The id is matched too, on the nose, so a support question quoting one still resolves. Ten of
 * each, which is a picker rather than a directory: a query that matches more than ten is a query
 * worth making narrower.
 */
export async function findPeople(
  db: D1Database,
  q: string,
): Promise<{
  people: { id: string; handle: string; name: string; email: string; role: string }[];
  teams: { slug: string; name: string }[];
}> {
  const said = String(q ?? "")
    .trim()
    .replace(/^@/, "")
    .toLowerCase();
  if (said.length < 2) return { people: [], teams: [] };
  const like = `%${said.replace(/[%_]/g, "")}%`;
  const [people, teams] = await Promise.all([
    db
      .prepare(
        `SELECT id, COALESCE(handle, '') AS handle, COALESCE(name, '') AS name,
                COALESCE(email, '') AS email, COALESCE(role, '') AS role
           FROM account
          WHERE id = ?1 OR LOWER(handle) LIKE ?2 OR LOWER(name) LIKE ?2 OR LOWER(email) LIKE ?2
          -- An exact handle first, then accounts somebody has filled in: a deployment collects
          -- anonymous ids over time, and ten of those is a list with the answer missing.
          ORDER BY (LOWER(handle) = ?1) DESC, (name <> '') DESC, (email <> '') DESC, handle
          LIMIT 10`,
      )
      .bind(said, like)
      .all<{ id: string; handle: string; name: string; email: string; role: string }>(),
    db
      .prepare(
        `SELECT slug, COALESCE(name, '') AS name FROM team
          WHERE LOWER(slug) LIKE ?1 OR LOWER(name) LIKE ?1 ORDER BY slug LIMIT 10`,
      )
      .bind(like)
      .all<{ slug: string; name: string }>(),
  ]);
  return { people: people.results, teams: teams.results };
}

/** Who runs the product, for the one listing there is. */
export async function superAccounts(
  db: D1Database,
): Promise<
  { id: string; name: string; email: string; since: string; by: string; second: boolean }[]
> {
  const { results } = await db
    .prepare(
      `SELECT id, COALESCE(NULLIF(name, ''), '@' || NULLIF(handle, ''), id) AS name,
              email, role_since, role_by,
              EXISTS (SELECT 1 FROM admin_second s WHERE s.account_id = account.id AND s.confirmed <> '') AS second
         FROM account WHERE role = 'super' ORDER BY role_since`,
    )
    .all<{
      id: string;
      name: string;
      email: string;
      role_since: string;
      role_by: string;
      second: number;
    }>();
  return results.map((r) => ({
    id: r.id,
    name: r.name,
    email: r.email || "",
    since: r.role_since,
    by: r.role_by,
    second: Boolean(r.second),
  }));
}

/** A refusal, in the words the operator reads. */
type Refusal = { error: string; status: 400 | 404 | 409 };

/** Who a gift is for: one person, or one team. */
export interface Subject {
  kind: "account" | "team";
  id: string;
  name: string;
}

/**
 * The person or team a reference names. `@handle` or a bare handle is a person; `team/slug` is a
 * team. Null when nothing matches, which the caller reports rather than guessing at.
 */
export async function findSubject(db: D1Database, ref: string): Promise<Subject | null> {
  const said = String(ref ?? "").trim();
  if (!said) return null;
  if (said.startsWith("team/")) {
    const slug = said.slice("team/".length).trim().toLowerCase();
    const row = await db
      .prepare("SELECT id, name FROM team WHERE slug = ?")
      .bind(slug)
      .first<{ id: string; name: string }>();
    return row ? { kind: "team", id: row.id, name: row.name || slug } : null;
  }
  const handle = said.replace(/^@/, "").trim().toLowerCase();
  const row = await db
    .prepare("SELECT id, name, handle FROM account WHERE handle = ? OR id = ?")
    .bind(handle, handle)
    .first<{ id: string; name: string; handle: string }>();
  if (!row) return null;
  return { kind: "account", id: row.id, name: row.name || `@${row.handle || row.id}` };
}

/** What a Premium plan paid by invoice holds when nobody said, as one bought by card does. Mirrors
 * TEAM_SEATS in billing.ts. */
const INVOICED_SEATS = 10;

const ISO = /^\d{4}-\d{2}-\d{2}(T[\d:.]+Z)?$/;

/**
 * Give a plan away. `until` is required and must be in the future, because the thing that makes
 * this a gift rather than a quiet second pricing tier is that it ends.
 *
 * A date with no time means the end of that day would be generous and the start of it is what a
 * bare ISO date sorts as, so `2027-09-23` becomes `2027-09-23T23:59:59.999Z`: nobody typing a date
 * means "and it stops at midnight as that day begins".
 */
export async function gift(
  db: D1Database,
  {
    to,
    until,
    why = "",
    seats = 0,
    invoiced = false,
    by,
    at,
  }: {
    to: string;
    until: string;
    why?: string;
    seats?: number;
    /** They pay for it by invoice, rather than being given it. */
    invoiced?: boolean;
    by: string;
    at: string;
  },
): Promise<{ id: string; subject: Subject; until: string; seats: number } | Refusal> {
  const said = String(until ?? "").trim();
  if (!said) return { status: 400, error: "say when it ends: a gift with no `until` never ends" };
  if (!ISO.test(said) || Number.isNaN(Date.parse(said)))
    return { status: 400, error: `"${said}" is not a date: use 2027-09-23, or a full ISO time` };
  const ends = said.includes("T") ? new Date(said).toISOString() : `${said}T23:59:59.999Z`;
  if (ends <= at) return { status: 400, error: `${ends.slice(0, 10)} is in the past` };

  const subject = await findSubject(db, to);
  if (!subject) return { status: 404, error: `no account or team called "${to}"` };

  const table = subject.kind === "account" ? "account" : "team";
  const holder = await db
    .prepare(`SELECT plan, subscription_id FROM ${table} WHERE id = ?`)
    .bind(subject.id)
    .first<{ plan: string; subscription_id: string }>();
  if (!holder) return { status: 404, error: `no account or team called "${to}"` };
  if (holder.subscription_id)
    return {
      status: 409,
      error: `${subject.name} is paying for a plan: cancel that with the provider first, or leave it alone`,
    };

  const plan = subject.kind === "account" ? "solo" : "team";
  // Seats left off means "the team as it is today", not "as many as it likes". Zero is the stored
  // value for a team that never bought seats, and seatsFull() reads it as no limit — which is the
  // right answer for a free team and the wrong one for a gift, where nobody chose it. So an
  // unstated count becomes the number of members it has, and the answer says which number that was.
  // Somebody paying by invoice gets what the plan holds when it is bought by card.
  const seatCount =
    subject.kind === "team"
      ? Math.max(
          1,
          Math.trunc(Number(seats) || 0) ||
            Math.max(await members(db, subject.id), invoiced ? INVOICED_SEATS : 0),
        )
      : 0;
  const paid = invoiced ? 1 : 0;
  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  await db.batch([
    subject.kind === "account"
      ? db
          .prepare(
            "UPDATE account SET plan = ?, plan_until = ?, plan_since = ?, plan_invoiced = ? WHERE id = ?",
          )
          .bind(plan, ends, at, paid, subject.id)
      : db
          .prepare(
            "UPDATE team SET plan = ?, seats = ?, plan_until = ?, plan_since = ?, plan_invoiced = ? WHERE id = ?",
          )
          .bind(plan, seatCount, ends, at, paid, subject.id),
    db
      .prepare(
        `INSERT INTO plan_grant (id, subject_kind, subject_id, plan, seats, until, why, by_account, at, invoiced)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        subject.kind,
        subject.id,
        plan,
        seatCount,
        ends,
        String(why ?? "")
          .trim()
          .slice(0, 400),
        by,
        at,
        paid,
      ),
  ]);
  return { id, subject, until: ends, seats: seatCount };
}

/**
 * Say that a plan already set by hand is paid for by invoice, or that it isn't after all. Nothing
 * about the plan itself changes. The holder is marked only while this is the plan they are on
 * (`plan_until` is its date), since an older one says nothing about a later one.
 */
export async function setInvoiced(
  db: D1Database,
  id: string,
  { invoiced, at }: { invoiced: boolean; at: string },
): Promise<{ subject_kind: "account" | "team"; subject_id: string } | Refusal> {
  const row = await db
    .prepare("SELECT subject_kind, subject_id, until, revoked_at FROM plan_grant WHERE id = ?")
    .bind(id)
    .first<{
      subject_kind: "account" | "team";
      subject_id: string;
      until: string;
      revoked_at: string;
    }>();
  if (!row) return { status: 404, error: "That plan isn't in the list any more." };
  if (row.revoked_at || row.until <= at)
    return { status: 409, error: "That plan is over, so this can't be changed." };
  const table = row.subject_kind === "account" ? "account" : "team";
  await db.batch([
    db.prepare("UPDATE plan_grant SET invoiced = ? WHERE id = ?").bind(invoiced ? 1 : 0, id),
    db
      .prepare(
        `UPDATE ${table} SET plan_invoiced = ? WHERE id = ? AND plan_until = ? AND subscription_id = ''`,
      )
      .bind(invoiced ? 1 : 0, row.subject_id, row.until),
  ]);
  return { subject_kind: row.subject_kind, subject_id: row.subject_id };
}

/** How many people are in a team right now. What an unstated seat count is taken to mean. */
async function members(db: D1Database, team: string): Promise<number> {
  const row = await db
    .prepare("SELECT COUNT(*) AS n FROM membership WHERE team_id = ?")
    .bind(team)
    .first<{ n: number }>();
  return Number(row?.n ?? 0);
}

/**
 * End a gift now.
 *
 * The plan goes back to `lapsed`, which is already the word for "had one, has not now" and already
 * falls back to whatever the account would have had anyway — its grandfathered ceiling, or nothing.
 * The record is marked rather than deleted: what was given and what happened to it are the same
 * question, and half of it is not an answer.
 *
 * If the subject has since bought a subscription, only the record is closed. Their plan is theirs.
 */
export async function revokeGift(
  db: D1Database,
  id: string,
  { at }: { at: string },
): Promise<{ subject_kind: string; subject_id: string } | Refusal> {
  const row = await db
    .prepare("SELECT subject_kind, subject_id, revoked_at FROM plan_grant WHERE id = ?")
    .bind(id)
    .first<{ subject_kind: string; subject_id: string; revoked_at: string }>();
  if (!row) return { status: 404, error: `no gift with id ${id}` };
  if (row.revoked_at)
    return {
      status: 409,
      error: `that gift was already taken back on ${row.revoked_at.slice(0, 10)}`,
    };

  const table = row.subject_kind === "account" ? "account" : "team";
  const holder = await db
    .prepare(`SELECT plan_until, subscription_id FROM ${table} WHERE id = ?`)
    .bind(row.subject_id)
    .first<{ plan_until: string; subscription_id: string }>();
  const theirs = !holder?.plan_until || Boolean(holder?.subscription_id);
  await db.batch([
    db.prepare("UPDATE plan_grant SET revoked_at = ? WHERE id = ?").bind(at, id),
    ...(theirs
      ? []
      : [
          db
            .prepare(
              `UPDATE ${table} SET plan = 'lapsed', plan_until = '', plan_since = ? WHERE id = ?`,
            )
            .bind(at, row.subject_id),
        ]),
  ]);
  return { subject_kind: row.subject_kind, subject_id: row.subject_id };
}

/** Every gift, newest first, in the words an operator reads them in. */
export async function gifts(
  db: D1Database,
  { at, limit = 100 }: { at: string; limit?: number },
): Promise<
  {
    id: string;
    to: string;
    kind: string;
    plan: string;
    seats: number;
    until: string;
    why: string;
    by: string;
    at: string;
    /** Paid for by invoice, rather than given free. */
    invoiced: boolean;
    /** Still doing something: not revoked, and not past its date. */
    live: boolean;
  }[]
> {
  const { results } = await db
    .prepare(
      `SELECT g.*,
              COALESCE(NULLIF(a.name, ''), '@' || NULLIF(a.handle, ''), a.id) AS to_person,
              COALESCE(NULLIF(t.name, ''), t.slug) AS to_team,
              COALESCE(NULLIF(b.name, ''), '@' || NULLIF(b.handle, ''), b.id) AS by_name
         FROM plan_grant g
         LEFT JOIN account a ON g.subject_kind = 'account' AND a.id = g.subject_id
         LEFT JOIN team t ON g.subject_kind = 'team' AND t.id = g.subject_id
         LEFT JOIN account b ON b.id = g.by_account
        ORDER BY g.at DESC LIMIT ?`,
    )
    .bind(limit)
    .all<{
      id: string;
      subject_kind: string;
      subject_id: string;
      plan: string;
      seats: number;
      until: string;
      why: string;
      at: string;
      revoked_at: string;
      invoiced: number;
      to_person: string;
      to_team: string;
      by_name: string;
    }>();
  return results.map((r) => ({
    id: r.id,
    to: (r.subject_kind === "account" ? r.to_person : r.to_team) || r.subject_id,
    kind: r.subject_kind,
    plan: r.plan,
    seats: r.seats,
    until: r.until,
    why: r.why,
    by: r.by_name || r.at,
    at: r.at,
    invoiced: Boolean(r.invoiced),
    live: !r.revoked_at && r.until > at,
  }));
}
