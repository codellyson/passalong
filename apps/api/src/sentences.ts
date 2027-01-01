// What the letters Passalong writes say about a day (recap-mail.ts) and a week (week-mail.ts): facts
// put into fixed sentences. No model writes any of it. Names are whatever a stranger typed and these go
// in subject lines, so only a plain first name is ever used.
//
// Imports no sibling, so test/sentences.test.mjs can run it as it is.

import type { Askers, Tally } from "./requests.js";

/** "Thursday 31 December", from the day "2026-12-31". */
export function dayName(day: string): string {
  const say = (o: Intl.DateTimeFormatOptions) =>
    new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });
  return `${say({ weekday: "long" })} ${say({ day: "numeric", month: "long" })}`;
}

/** "21 to 27 December", "28 December to 3 January": Monday to Sunday, from two instants in UTC. */
export function weekName(from: string, to: string): string {
  const day = (t: number, month: boolean) =>
    new Date(t).toLocaleDateString("en-GB", {
      day: "numeric",
      ...(month ? { month: "long" } : {}),
      timeZone: "UTC",
    });
  const last = Date.parse(to) - 1;
  const across = new Date(from).getUTCMonth() !== new Date(last).getUTCMonth();
  return `${day(Date.parse(from), across)} to ${day(last, true)}`;
}

const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
/** "two customers", "14 customers". */
export const counted = (n: number, one: string, many: string) =>
  `${WORDS[n] ?? n} ${n === 1 ? one : many}`;
/** As a sentence starts. */
export const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Cut at a word, when it is longer than that. */
export const clip = (s: string, max: number) =>
  s.length > max ? `${s.slice(0, max).replace(/\s+\S*$/, "")}…` : s;

/** "a, b and c". */
export const listed = (xs: string[]) =>
  xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;

const NAMED = 3;
/** What to call someone in a sentence: their first name, or '' when what they gave isn't one. */
export function called(name: string): string {
  const first = name.trim().split(/\s+/)[0] ?? "";
  return first.length <= 20 && /^\p{L}[\p{L}\p{M}'’-]*\.?$/u.test(first) ? first : "";
}

/** Each customer once, with the name they gave in any of what they wrote. */
function customers(said: { who: string; name: string }[]): string[] {
  const people = new Map<string, string>();
  for (const m of said) people.set(m.who, people.get(m.who) || called(m.name));
  return [...people.values()];
}

/** "Maya, Tunde and Ngozi", or "four customers" when there are more, one gave no name, or two share one. */
function whoThey(names: string[]): string {
  const byName =
    names.length <= NAMED && names.every(Boolean) && new Set(names).size === names.length;
  if (byName) return listed(names);
  return names.length === 1 ? "a customer" : counted(names.length, "customer", "customers");
}

/**
 * A day or a week in one sentence, which is the email's subject and its heading: "Maya, Tunde and
 * Ngozi wrote in, and two things got finished." `when` is " last week" for a week.
 */
export function headline(
  r: { said: { who: string; name: string }[]; finished: unknown[]; asked?: boolean },
  when = "",
): string {
  const names = customers(r.said);
  const parts = [
    names.length ? `${whoThey(names)} wrote in` : "",
    r.finished.length ? `${counted(r.finished.length, "thing", "things")} got finished` : "",
  ].filter(Boolean);
  const all = parts.map((part, i) => (i ? part : part + when)).join(", and ");
  return `${sentence(all || (r.asked ? "an agent has a question for you" : "something new is waiting for you"))}.`;
}

/** Where the customers who wrote in stand: who is still waiting, and how the others fared. */
export function standing(
  said: { who: string; name: string; waits: boolean; answered: boolean }[],
): { names: string[]; waiting: string; answered: string } {
  const open = said.filter((m) => m.waits);
  const still = new Set(open.map((m) => m.who));
  const n = new Set(said.filter((m) => m.answered && !still.has(m.who)).map((m) => m.who)).size;
  const all = new Set(said.map((m) => m.who)).size;
  const names = customers(open);
  const others = still.size
    ? counted(n, "other customer", "other customers")
    : n < all
      ? counted(n, "customer", "customers")
      : all === 1
        ? "they"
        : "all of them";
  return {
    names,
    waiting: names.length
      ? `${sentence(whoThey(names))} ${names.length === 1 ? "is" : "are"} still waiting for a reply.`
      : "",
    answered: n ? `${sentence(others)} got an answer.` : "",
  };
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

/** "12 min", "3.5 h", "2 days": short enough for a third of a phone. Under a minute is 1. */
export function howLong(minutes: number): string {
  if (minutes < 59.5) return `${Math.max(1, Math.round(minutes))} min`;
  const days = minutes >= 48 * 60;
  const n = Math.round((minutes / (days ? 24 * 60 : 60)) * 2) / 2;
  return `${n} ${days ? "days" : "h"}`;
}

/** One number of the week's, and what it counts. */
export interface Count {
  value: string;
  label: string;
  warn?: boolean;
}

/**
 * The week in numbers, a row for each kind: who wrote, how they were answered, and everything else.
 * Customers are counted once each, as the heading counts them. The response rate is of those owed a
 * reply: what an app sends may wait for a decision instead, which is neither answered nor waiting.
 * What could not be measured is left out, never shown as 0.
 */
export function weekNumbers({
  said,
  tally,
}: {
  said: { who: string; waits: boolean; answered: boolean }[];
  tally: Tally | null;
}): Count[][] {
  if (!tally) return [];
  const count = (who: string[]) => new Set(who).size;
  const waits = new Set(said.filter((m) => m.waits).map((m) => m.who));
  const wrote = count(said.map((m) => m.who));
  const answered = count(said.filter((m) => m.answered && !waits.has(m.who)).map((m) => m.who));
  const { visits, requests, done, reply, rating } = tally;
  if (!wrote && !visits && !requests && !done && rating === null) return [];
  const n = (x: number) => x.toLocaleString("en-GB");
  const owed = answered + waits.size;
  const rate = owed && `${Math.round((answered / owed) * 100)}%`;
  return [
    [
      { value: n(wrote), label: "Wrote in" },
      { value: n(answered), label: "Answered" },
      { value: n(waits.size), label: "Still waiting", warn: waits.size > 0 },
    ],
    [
      ...(rate ? [{ value: rate, label: "Response rate" }] : []),
      ...(reply === null ? [] : [{ value: howLong(reply), label: "First reply" }]),
      ...(rating === null
        ? []
        : [{ value: String(Math.round(rating * 10) / 10), label: "Rating of 5" }]),
    ],
    [
      ...(visits === null ? [] : [{ value: n(visits), label: "Visits" }]),
      { value: n(requests), label: requests === 1 ? "New request" : "New requests" },
      { value: n(done), label: "Resolved" },
    ],
  ].filter((row) => row.length);
}
