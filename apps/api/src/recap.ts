// The nightly recap: one day, told to one person by email at 9 pm their time, for whoever turns it on.
// What customers wrote, what was finished and who had asked for it, and what waits. recap-mail.ts
// writes the email.
//
// A day runs from 9 pm to 9 pm where the person is, not midnight to midnight: the email goes out at
// the end of it, and an evening's last hours belong to the next one rather than to none.
//
// It owns no record of what happened. Each part is read by whoever owns it (needs.ts, requests.ts,
// week.ts) and handed in as `Parts`, so the recap cannot disagree with the pages it points at. That
// also leaves this file importing no sibling, so test/recap.test.mjs can run it as it is.

import type { NeedRow } from "./needs.js";
import type { Askers, Said, TeamWaits } from "./requests.js";
import type { Finished } from "./week.js";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** When the day ends and its email goes, on the person's own clock. */
export const RECAP_HOUR = 21;
/** How long after that a night can still be sent, when a deploy or a fault ate the minute it was due. */
const LATE_MS = 3 * HOUR_MS;
/** Emails one run sends, so a busy hour is spread over a few minutes. */
export const RECAPS_A_RUN = 20;

export function zoneOk(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return Boolean(zone);
  } catch {
    return false;
  }
}

/** The clock on the wall in `zone` at `t`, written as if it were UTC. */
function wall(t: number, zone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(t);
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second"));
}

const ymd = (t: number) => new Date(t).toISOString().slice(0, 10);
const shift = (day: string, days: number) => ymd(Date.parse(day) + days * DAY_MS);

/** The day it is in `zone`, like "2026-12-31". */
export const localDay = (at: string, zone: string) => ymd(wall(Date.parse(at), zone));

/** When `day` ends in `zone`. Asked twice, for the night the clocks change. */
function evening(day: string, zone: string): number {
  const want = Date.parse(day) + RECAP_HOUR * HOUR_MS;
  const first = want - (wall(want, zone) - want);
  return want - (wall(first, zone) - first);
}

export const dayWindow = (day: string, zone: string) => ({
  from: new Date(evening(shift(day, -1), zone)).toISOString(),
  to: new Date(evening(day, zone)).toISOString(),
});

/**
 * The day whose email is due, or '' when none is: its evening has come, and nothing has been sent,
 * or the email turned on, since.
 */
export function dueDay(at: string, zone: string, sent: string): string {
  const now = Date.parse(at);
  const today = localDay(at, zone);
  const day = evening(today, zone) <= now ? today : shift(today, -1);
  const end = evening(day, zone);
  return now - end < LATE_MS && (!sent || Date.parse(sent) < end) ? day : "";
}

/** The day's own name: "Thursday", and "Thursday 31 December". */
export function dayName(day: string): { week: string; full: string } {
  const at = new Date(day);
  const say = (o: Intl.DateTimeFormatOptions) =>
    at.toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });
  const week = say({ weekday: "long" });
  return { week, full: `${week} ${say({ day: "numeric", month: "long" })}` };
}

// ---- the sentences -------------------------------------------------------------------------------

const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
/** "two customers", "14 customers". */
export const counted = (n: number, one: string, many: string) =>
  `${WORDS[n] ?? n} ${n === 1 ? one : many}`;
/** As a sentence starts. */
export const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Cut at a word, when it is longer than that. */
export const clip = (s: string, max: number) =>
  s.length > max ? `${s.slice(0, max).replace(/\s+\S*$/, "")}…` : s;

const NAMED = 3;
/** What to call someone in a sentence: their first name, or '' when what they gave isn't one. */
function called(name: string): string {
  const first = name.trim().split(/\s+/)[0] ?? "";
  return first.length <= 20 && /^\p{L}[\p{L}\p{M}'’-]*\.?$/u.test(first) ? first : "";
}

/**
 * The day in one sentence, which is the email's subject and its heading: "Maya, Tunde and Ngozi wrote
 * in, and two things got finished." By name up to three customers, and by number when there are more,
 * one gave no name, or two share one.
 */
export function headline(r: Pick<Recap, "said" | "finished" | "waiting">): string {
  const people = new Map<string, string>();
  for (const m of r.said) people.set(m.who, people.get(m.who) || called(m.name));
  const names = [...people.values()];
  const byName =
    names.length <= NAMED && names.every(Boolean) && new Set(names).size === names.length;
  const wrote = !names.length
    ? ""
    : byName
      ? `${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ` : ""}${names.at(-1)} wrote in`
      : names.length === 1
        ? "a customer wrote in"
        : `${counted(names.length, "customer", "customers")} wrote in`;
  const done = r.finished.length
    ? `${counted(r.finished.length, "thing", "things")} got finished`
    : "";
  const day = [wrote, done].filter(Boolean).join(", and ");
  const asks = r.waiting.rows.some((n) => n.reason === "asking");
  return `${sentence(day || (asks ? "an agent has a question for you" : "something new is waiting for you"))}.`;
}

/** "Maya asked for this.", "Maya and 4 other customers asked for this." */
export function askedFor(a: Askers): string {
  const who = called(a.name);
  const others = a.customers - 1;
  if (!who) return `${sentence(counted(a.customers, "customer", "customers"))} asked for this.`;
  return others
    ? `${who} and ${counted(others, "other customer", "other customers")} asked for this.`
    : `${who} asked for this.`;
}

// ---- one day -------------------------------------------------------------------------------------

/** Where each part comes from. */
export interface Parts {
  needs(db: D1Database, account: string, at: string): Promise<{ rows: NeedRow[] }>;
  said(db: D1Database, account: string, from: string, to: string): Promise<Said[]>;
  waits(db: D1Database, account: string): Promise<TeamWaits>;
  finished(db: D1Database, account: string, from: string, to: string): Promise<Finished[]>;
  askers(db: D1Database, account: string, work: string[]): Promise<Map<string, Askers>>;
}

export interface Recap {
  day: string;
  /** Something happened in it, so it is worth an email. What has waited since before is not news. */
  news: boolean;
  /** What waits now. */
  waiting: { rows: NeedRow[]; replies: number; decide: number };
  said: Said[];
  finished: (Finished & { askers: Askers })[];
}

export async function recapOf(
  db: D1Database,
  account: string,
  day: string,
  zone: string,
  at: string,
  parts: Parts,
): Promise<Recap> {
  const { from, to } = dayWindow(day, zone);
  const [{ rows }, { replies, decide }, said, finished] = await Promise.all([
    parts.needs(db, account, at),
    parts.waits(db, account),
    parts.said(db, account, from, to),
    parts.finished(db, account, from, to),
  ]);
  const askers = finished.length
    ? await parts.askers(
        db,
        account,
        finished.map((w) => w.id),
      )
    : new Map<string, Askers>();
  return {
    day,
    news: Boolean(said.length || finished.length || rows.some((r) => r.since >= from)),
    waiting: { rows, replies, decide },
    said,
    finished: finished.map((w) => ({
      ...w,
      askers: askers.get(w.id) ?? { customers: 0, name: "" },
    })),
  };
}

/** On, in this person's time zone, or off with ''. Turned on after 9 pm, the first is the next night's. */
export async function setRecapZone(db: D1Database, account: string, zone: string, at: string) {
  await db
    .prepare("UPDATE account SET recap_zone = ?, recap_sent = ? WHERE id = ?")
    .bind(zone, zone ? at : "", account)
    .run();
}

export interface Due {
  id: string;
  email: string;
  zone: string;
  sent: string;
  day: string;
}

/** Everyone whose night has come. Only a confirmed address: a recap carries what customers wrote. */
// shortcut: reads everyone who turned it on, every minute; keep the next time on the row when that
// is more than a few thousand people.
export async function recapsDue(db: D1Database, at: string): Promise<Due[]> {
  const { results } = await db
    .prepare(
      `SELECT id, email, recap_zone AS zone, recap_sent AS sent FROM account
        WHERE recap_zone <> '' AND email <> '' AND email_verified <> ''
          AND suspended_at = '' AND deleted_at = ''
        ORDER BY recap_sent`,
    )
    .all<Omit<Due, "day">>();
  return results
    .map((r) => ({ ...r, day: dueDay(at, r.zone, r.sent) }))
    .filter((r) => r.day)
    .slice(0, RECAPS_A_RUN);
}

/**
 * Take a night before sending it, so two runs never both do. A send that then fails is not tried
 * again: a missed email costs one evening, and a repeated one is a flood.
 */
export async function takeRecap(db: D1Database, due: Due, at: string): Promise<boolean> {
  const { meta } = await db
    .prepare("UPDATE account SET recap_sent = ? WHERE id = ? AND recap_sent = ? AND recap_zone = ?")
    .bind(at, due.id, due.sent, due.zone)
    .run();
  return meta.changes > 0;
}
