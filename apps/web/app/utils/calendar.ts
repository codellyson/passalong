// Days as "2027-03-01", worked in UTC, so a day picked is the day saved wherever it is picked.

const DAY_MS = 24 * 60 * 60 * 1000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Today where the reader is, which is the day they mean by it. */
export function today(now = new Date()): string {
  return iso(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

export const addDays = (day: string, n: number) => iso(Date.parse(day) + n * DAY_MS);

/** The same date `n` months on, or that month's last day: 31 January and one month is 28 February. */
export function addMonths(day: string, n: number): string {
  const d = new Date(day);
  const [y, m] = [d.getUTCFullYear(), d.getUTCMonth() + n];
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return iso(Date.UTC(y, m, Math.min(d.getUTCDate(), last)));
}

/** The weeks that show a day's month, Monday first, filled out with the days either side. */
export function monthWeeks(day: string): string[][] {
  const first = `${day.slice(0, 7)}-01`;
  const start = addDays(first, -((new Date(first).getUTCDay() + 6) % 7));
  const weeks: string[][] = [];
  for (
    let at = start;
    weeks.length === 0 || at.slice(0, 7) === day.slice(0, 7);
    at = addDays(at, 7)
  )
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(at, i)));
  return weeks;
}
