// The week in review: last week, mailed to each person on Monday morning. Which customers wrote in,
// how the week went in numbers, who is still waiting, and what got finished. week-mail.ts writes it.
//
// Finished work is told in its finisher's own words (the first sentence of their hand-in write-up, else
// the work's summary), never a sentence somebody else wrote for them: a summary written afterwards by
// something that was not there can say what nobody claimed. It owns no table, so it cannot disagree with
// the board: a piece of work is in it when it is Done with `outcome = 'finished'` and its standing proof
// is dated inside the week. A person sees what they could see in the hub: their own, and every team's
// they are in now. What customers wrote goes to confirmed addresses only.
//
// Imports no sibling: requests.ts is handed in as `WeekParts`, so test/week.test.mjs can run it against
// real SQLite with every migration.

import type { Askers, Said, Tally } from "./requests.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Monday 00:00 UTC of the week before the one `at` is in, and of the week `at` is in. */
export function lastWeek(at: string): { from: string; to: string } {
  const d = new Date(at);
  const today = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const to = today - ((d.getUTCDay() + 6) % 7) * DAY_MS;
  return { from: new Date(to - 7 * DAY_MS).toISOString(), to: new Date(to).toISOString() };
}

export interface Finished {
  id: string;
  title: string;
  /** Who handed it in: their name, else their handle, else ''. */
  by: string;
  at: string;
  /** What was done, in the finisher's words: the first sentence of the write-up, else the summary's. */
  said: string;
  /** The project it is filed in that this reader can see, '' for none. */
  project: string;
}

/** The first sentence of somebody's words, whitespace folded, cut at a word past 200 characters. */
export function firstSentence(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const end = /[.!?](?=\s|$)/.exec(flat);
  const one = end ? flat.slice(0, end.index + 1) : flat;
  if (one.length <= 200) return one;
  const cut = one.slice(0, 200);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 0 ? cut.lastIndexOf(" ") : 200)}…`;
}

export interface WeekMail {
  account_id: string;
  email: string;
  /** They confirmed it, so it may carry customers' names and words. */
  confirmed: boolean;
  work: Finished[];
}

type Row = {
  account_id: string;
  email: string;
  confirmed: number;
  id: string;
  title: string;
  summary: string;
  at: string;
  writeup: string;
  by: string;
  project: string;
};

/** What was finished from ?1 up to ?2 that each of `who` can see, oldest first. */
const finishedFor = (who: string) =>
  `SELECT a.id AS account_id, a.email, a.email_verified <> '' AS confirmed, w.id, w.title, w.summary, pr.at, pr.writeup,
          COALESCE(NULLIF(f.name, ''), NULLIF(f.handle, ''), '') AS by,
          -- Only a project this reader can see: the work's team's, or their own private one. Not
          -- General, which is no app (docs/APPS.md).
          COALESCE((SELECT p.title FROM project_work pw JOIN project p ON p.id = pw.project_id
                     WHERE pw.work_id = w.id AND p.auto <> 'default'
                       AND ((p.team_id <> '' AND p.team_id = w.team_id)
                            OR (p.team_id = '' AND p.created_by = a.id))
                     ORDER BY p.title LIMIT 1), '') AS project
     FROM account a
     JOIN work w ON w.account_id = a.id
                 OR (w.team_id <> '' AND w.team_id IN
                      (SELECT team_id FROM membership WHERE account_id = a.id))
     JOIN proof pr ON pr.work_id = w.id
     LEFT JOIN account f ON f.id = pr.account_id
    WHERE ${who}
      AND w.status = 'done' AND w.outcome = 'finished'
      AND pr.at >= ?1 AND pr.at < ?2
    ORDER BY a.id, pr.at`;

/** Adds a row, unless its work is listed: a piece with two people's proof is told once, by the first. */
function addTo(list: Finished[], r: Row) {
  if (list.some((w) => w.id === r.id)) return;
  list.push({
    id: r.id,
    title: r.title,
    by: r.by,
    at: r.at,
    said: firstSentence(r.writeup || r.summary || r.title),
    project: r.project,
  });
}

/** What was finished in a stretch of time that one person can see, for the nightly recap (recap.ts). */
export async function finishedBetween(
  db: D1Database,
  account: string,
  from: string,
  to: string,
): Promise<Finished[]> {
  const { results } = await db.prepare(finishedFor("a.id = ?3")).bind(from, to, account).all<Row>();
  const out: Finished[] = [];
  for (const r of results) addTo(out, r);
  return out;
}

/**
 * Everyone with an address who could see something finished last week, and what. Oldest first, so
 * the mail reads as the week went. Someone who saw nothing finished is left out: an empty mail is
 * noise. Nor anyone who has had that week, unless it is for `only` one person, whom an admin chose.
 */
export async function weekToMail(db: D1Database, at: string, only = ""): Promise<WeekMail[]> {
  const { from, to } = lastWeek(at);
  const { results } = await db
    .prepare(
      finishedFor(
        `a.email <> '' AND a.week_mail_off = '' AND a.suspended_at = '' AND a.deleted_at = ''
           AND CASE WHEN ?3 = '' THEN a.week_mailed <> ?1 ELSE a.id = ?3 END`,
      ),
    )
    .bind(from, to, only)
    .all<Row>();
  const out = new Map<string, WeekMail>();
  for (const r of results) {
    const m = out.get(r.account_id) ?? {
      account_id: r.account_id,
      email: r.email,
      confirmed: Boolean(r.confirmed),
      work: [],
    };
    addTo(m.work, r);
    out.set(r.account_id, m);
  }
  return [...out.values()];
}

/** Where the customers' half comes from (requests.ts). */
export interface WeekParts {
  heard(
    db: D1Database,
    from: string,
    to: string,
    only: string,
  ): Promise<{ id: string; email: string }[]>;
  said(db: D1Database, account: string, from: string, to: string): Promise<Said[]>;
  askers(db: D1Database, account: string, work: string[]): Promise<Map<string, Askers>>;
  tally(db: D1Database, account: string, from: string, to: string): Promise<Tally>;
}

export interface Week {
  email: string;
  from: string;
  to: string;
  said: Said[];
  /** The week's numbers. null for an address nobody confirmed. */
  tally: Tally | null;
  /** What customers had asked for first, then in the order it was finished. */
  finished: (Finished & { askers: Askers })[];
}

const NOBODY: Askers = { customers: 0, name: "" };

/** Everyone with a last week to be told: a customer wrote to them, or something they can see got finished. */
export async function weekPeople(
  db: D1Database,
  at: string,
  parts: WeekParts,
  only = "",
): Promise<WeekMail[]> {
  const { from, to } = lastWeek(at);
  const people = new Map((await weekToMail(db, at, only)).map((m) => [m.account_id, m]));
  for (const { id, email } of await parts.heard(db, from, to, only))
    if (!people.has(id)) people.set(id, { account_id: id, email, confirmed: true, work: [] });
  return [...people.values()];
}

/** One person's last week. */
export async function weekOf(
  db: D1Database,
  { account_id: id, email, confirmed, work }: WeekMail,
  at: string,
  parts: WeekParts,
): Promise<Week> {
  const { from, to } = lastWeek(at);
  const [said, askers, tally] = confirmed
    ? await Promise.all([
        parts.said(db, id, from, to),
        parts.askers(
          db,
          id,
          work.map((w) => w.id),
        ),
        parts.tally(db, id, from, to),
      ])
    : [[], new Map<string, Askers>(), null];
  const finished = work.map((w) => ({ ...w, askers: askers.get(w.id) ?? NOBODY }));
  return {
    email,
    from,
    to,
    said,
    tally,
    finished: [
      ...finished.filter((w) => w.askers.customers),
      ...finished.filter((w) => !w.askers.customers),
    ],
  };
}

/** Claimed before it is sent, so two runs never both send it. False when they have had this week. */
export async function takeWeek(db: D1Database, account: string, from: string): Promise<boolean> {
  const { meta } = await db
    .prepare("UPDATE account SET week_mailed = ?1 WHERE id = ?2 AND week_mailed <> ?1")
    .bind(from, account)
    .run();
  return meta.changes > 0;
}

/** Put back, when the mailer didn't take it, so it can be sent again. */
export async function returnWeek(db: D1Database, account: string): Promise<void> {
  await db.prepare("UPDATE account SET week_mailed = '' WHERE id = ?").bind(account).run();
}

/** On or off from Settings. Off records when. */
export async function setWeekMail(db: D1Database, account: string, on: boolean, at: string) {
  await db
    .prepare("UPDATE account SET week_mail_off = ? WHERE id = ?")
    .bind(on ? "" : at, account)
    .run();
}
