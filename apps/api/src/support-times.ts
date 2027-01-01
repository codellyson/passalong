// How long customer support waits before each thing it does by itself. An admin sets them in superadmin
// (Support times), for every app at once. The database holds them and how they are used: the
// `quiet_request` view, emailVisitors and emailTeams (migration 0127, chat.ts). The hub imports this too.

/** All in minutes. */
export type SupportTimes = {
  /** After the team's reply: a first reminder, a second, and closing. */
  remind: number;
  again: number;
  close: number;
  /** After the team's last reply in a chat, before it is emailed to a customer who left. */
  reply: number;
  /** After a customer writes and nobody reads it, before the team is emailed. */
  alert: number;
};

const HOUR = 60;
const DAY = 24 * HOUR;
/** What a deployment starts with. The migration inserts the same. */
export const USUAL: SupportTimes = {
  remind: DAY,
  again: 3 * DAY,
  close: 7 * DAY,
  reply: 3,
  alert: 5,
};
export const NAMES: Record<keyof SupportTimes, string> = {
  remind: "First reminder",
  again: "Second reminder",
  close: "Close the conversation",
  reply: "Email a chat reply",
  alert: "Email the team",
};
const KEYS = Object.keys(USUAL) as (keyof SupportTimes)[];
/** The least and the most each can be. An alert about a wait over a day old is never sent (chat.ts). */
const LIMITS: Record<keyof SupportTimes, [number, number]> = {
  remind: [1, 30 * DAY],
  again: [1, 60 * DAY],
  close: [1, 90 * DAY],
  reply: [1, HOUR],
  alert: [1, 12 * HOUR],
};

/** "3 days", "1 hour", "90 minutes". */
export function span(minutes: number): string {
  const [n, unit] =
    minutes % DAY === 0
      ? [minutes / DAY, "day"]
      : minutes % HOUR === 0
        ? [minutes / HOUR, "hour"]
        : [minutes, "minute"];
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}

/** What was sent, or the sentence saying why it can't be saved. */
export function readTimes(body: unknown): SupportTimes | string {
  const sent = (body ?? {}) as Record<string, unknown>;
  const times = {} as SupportTimes;
  for (const k of KEYS) {
    const n = sent[k];
    const [least, most] = LIMITS[k];
    if (typeof n !== "number" || !Number.isInteger(n) || n < least || n > most)
      return `${NAMES[k]}: choose from ${span(least)} to ${span(most)}.`;
    times[k] = n;
  }
  if (times.remind <= times.reply)
    return "The first reminder has to come after a chat reply is emailed, or it arrives before the reply.";
  if (times.again <= times.remind) return "The second reminder has to come after the first.";
  if (times.close <= times.again)
    return "Closing has to come after the second reminder, which says when it happens.";
  return times;
}

export async function supportTimes(db: D1Database): Promise<SupportTimes> {
  const row = await db
    .prepare(
      `SELECT remind, again, "close", reply, alert FROM support_times ORDER BY id DESC LIMIT 1`,
    )
    .first<SupportTimes>();
  return row ?? USUAL;
}

/**
 * Save them, and say what changed, '' for nothing. Each save is a new row: a conversation goes by the
 * times its reply was written under, so a date a customer was already told still holds.
 */
export async function saveTimes(db: D1Database, times: SupportTimes, at: string): Promise<string> {
  const had = await supportTimes(db);
  const changed = KEYS.filter((k) => had[k] !== times[k]);
  if (!changed.length) return "";
  await db
    .prepare(
      `INSERT INTO support_times (since, remind, again, "close", reply, alert) VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(at, ...KEYS.map((k) => times[k]))
    .run();
  return changed.map((k) => `${NAMES[k]}: ${span(times[k])}, was ${span(had[k])}`).join(". ");
}
