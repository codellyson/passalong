/**
 * Making a team: its slug, and the rows written with it.
 *
 * The slug is the name's, then the name's with a number, then with a few random letters. Until
 * 2027-01-01 it stopped at "-49" and inserted a slug it knew was taken, so the fiftieth "My team"
 * answered 500, and a sign-up was left with an account and no team.
 *
 * Imports no sibling, so `test/new-team.test.mjs` runs it against real SQLite.
 */

/** A slug is at most this long before its number, and `LONGEST` with one. */
const BASE = 30;
const LAST_NUMBER = 49;
const LONGEST = BASE + `-${LAST_NUMBER}`.length;
const LETTERS = 6;
/** Tries that look for a readable slug, then tries that take random letters without looking. */
const READABLE_TRIES = 2;
const TRIES = 5;

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, BASE);
}

/** Whether a write was refused because another row already has this value, as "table.column". */
export const isTaken = (e: unknown, column: string): boolean =>
  e instanceof Error && e.message.includes(`UNIQUE constraint failed: ${column}`);

/** "my-team", then "my-team-2" to "my-team-49": the first nobody has, or "" when all are taken. */
async function readableSlug(db: D1Database, base: string): Promise<string> {
  const wanted = [base];
  for (let i = 2; i <= LAST_NUMBER; i++) wanted.push(`${base}-${i}`);
  const { results } = await db
    .prepare("SELECT slug FROM team WHERE slug IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify(wanted))
    .all<{ slug: string }>();
  const taken = new Set(results.map((r) => r.slug));
  return wanted.find((slug) => !taken.has(slug)) ?? "";
}

/**
 * A new team with its maker as owner. `first` is written in the same transaction, before the team:
 * sign-up passes the account, so there is never one without its team.
 *
 * Another team can take the slug between the look and the write. The database refuses the second
 * one and keeps nothing of it, so the whole write is tried again with another slug.
 */
export async function newTeam(
  db: D1Database,
  team: { id: string; name: string; account: string; at: string },
  letters: (n: number) => string,
  first: D1PreparedStatement[] = [],
): Promise<string> {
  const base = slugify(team.name);
  for (let attempt = 1; ; attempt++) {
    const readable = attempt <= READABLE_TRIES ? await readableSlug(db, base) : "";
    const short = base.slice(0, LONGEST - LETTERS - 1).replace(/-+$/, "");
    const slug = readable || `${short}-${letters(LETTERS)}`;
    try {
      await db.batch([
        ...first,
        db
          .prepare(
            "INSERT INTO team (id, slug, name, created_by, created, review_first) VALUES (?, ?, ?, ?, ?, 1)",
          )
          .bind(team.id, slug, team.name, team.account, team.at),
        db
          .prepare(
            "INSERT INTO membership (team_id, account_id, role, joined) VALUES (?, ?, 'owner', ?)",
          )
          .bind(team.id, team.account, team.at),
      ]);
      return slug;
    } catch (e) {
      if (attempt >= TRIES || !isTaken(e, "team.slug")) throw e;
    }
  }
}
