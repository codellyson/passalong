/**
 * How businesses use customer support: visits, conversations, messages, replies and ratings, by business
 * and by app, for superadmin's Analytics page.
 *
 * Counts only, like admin-overview.ts: how many customers wrote in, never what they wrote or who they
 * are. Junk is in none of them. Imports no sibling `.ts`, so test/admin-analytics.test.mjs runs it as it is.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
export const SPANS = [7, 30, 90] as const;
/** What needs a look is from the last month: older than that, somebody has left rather than slipped. */
const LOOK_DAYS = 30;
const QUIET_DAYS = 7;

export interface Numbers {
  /** Arrivals on a website with the chat on it. null where nothing counts them: an app's own API. */
  visits: number | null;
  conversations: number;
  /** What customers and the team wrote, the first message of each conversation with them. */
  messages: number;
  /** Minutes to the team's first reply, for half of the new conversations that got one. */
  reply: number | null;
  /** Out of 5, on average. */
  rating: number | null;
}
export type Channel = "chat" | "api";

export interface Business extends Numbers {
  id: string;
  name: string;
  /** The account to open: whose it is, or who owns the team. '' when a team has no owner. */
  account_id: string;
  /** One for each way customers reach an app, so an app with a chat and the API is in here twice. */
  apps: (Numbers & { id: string; title: string; channel: Channel })[];
}

export interface Look {
  /** Customers waiting over a day, a chat whose visits stopped, or one never put on a website. */
  why: "waiting" | "quiet" | "unused";
  app: string;
  business: string;
  account_id: string;
  /** How many are waiting. */
  n: number;
  /** Since when: the longest wait, the last visit, or when the chat was made. */
  since: string;
}

export interface Analytics {
  days: number;
  /** The day visits were first counted, '' before any. */
  visits_since: string;
  now: Numbers;
  /** The same stretch of time just before. Its visits are null unless all of it was counted. */
  before: Numbers;
  /** Oldest first, none left out. Days are UTC, and the last one is today, still going. */
  by_day: { day: string; visits: number; conversations: number; messages: number }[];
  businesses: Business[];
  look: Look[];
}

const NAME = (a: string) =>
  `COALESCE(NULLIF(${a}.name, ''), NULLIF(${a}.handle, ''), NULLIF(${a}.email, ''), ${a}.id)`;
/** An app, whose it is and who to open. A person's own app is their own business. */
const APPS = `SELECT p.id, p.title, p.archived, CASE WHEN t.id IS NULL THEN p.created_by ELSE t.id END AS business_id,
    COALESCE(t.name, ${NAME("a")}, 'A deleted account') AS business,
    CASE WHEN t.id IS NULL THEN COALESCE(a.id, '') ELSE COALESCE((SELECT m.account_id FROM membership m
      WHERE m.team_id = t.id AND m.role = 'owner' ORDER BY m.joined LIMIT 1), '') END AS account_id
  FROM project p LEFT JOIN team t ON t.id = p.team_id AND p.team_id <> ''
    LEFT JOIN account a ON a.id = p.created_by AND a.deleted_at = ''`;
const KIND = "COALESCE(NULLIF(t.kind, ''), NULLIF(r.type, ''), r.kind, '')";
const ASKED = `SELECT r.*, CASE WHEN r.chat <> '' THEN 'chat' ELSE 'api' END AS channel
  FROM request r JOIN topic t ON t.id = r.topic_id WHERE ${KIND} <> 'junk'`;
/** Everything said, by customers and the team, each with when. */
const SAID = `SELECT project_id, channel, created AS at, 1 AS conversations FROM asked
  UNION ALL SELECT a.project_id, a.channel, m.created, 0 FROM request_message m JOIN asked a ON a.id = m.request_id`;
/**
 * The two stretches: this one from the start of its first day, and as much of the one before, so a day
 * only half gone is not held against a whole one. ?1 and ?3 bound the one before, ?2 starts this one.
 */
const WITHIN = (at: string) => `${at} >= ?1 AND (${at} >= ?2 OR ${at} < ?3)`;
const NOW = (at: string) => `CASE WHEN ${at} >= ?2 THEN 1 ELSE 0 END AS now`;
/** A conversation the team owes an answer, as WAITS in requests.ts has it, and since when. */
const WAITING = `SELECT a.project_id, COALESCE((SELECT MAX(m.created) FROM request_message m WHERE m.request_id = a.id), a.created) AS since
  FROM asked a JOIN topic t ON t.id = a.topic_id
  WHERE (a.state = 'open' AND COALESCE((SELECT m.author FROM request_message m WHERE m.request_id = a.id
      ORDER BY m.created DESC, m.rowid DESC LIMIT 1), CASE WHEN a.chat <> '' THEN 'requester' END) = 'requester')
    OR (a.chat = '' AND a.state = '' AND t.status = 'received'
      AND COALESCE(NULLIF(t.kind, ''), NULLIF(a.type, ''), a.kind, '') = 'question')`;

/** Sums that can be added up across apps, and made into Numbers at the end. */
interface Sum {
  counted: boolean;
  visits: number;
  conversations: number;
  messages: number;
  stars: number;
  rated: number;
  waits: number[];
}
const none = (): Sum => ({
  counted: false,
  visits: 0,
  conversations: 0,
  messages: 0,
  stars: 0,
  rated: 0,
  waits: [],
});
function add(into: Sum, x: Sum) {
  into.counted ||= x.counted;
  into.visits += x.visits;
  into.conversations += x.conversations;
  into.messages += x.messages;
  into.stars += x.stars;
  into.rated += x.rated;
  for (const w of x.waits) into.waits.push(w);
}
function numbers(s: Sum): Numbers {
  const waits = [...s.waits].sort((x, y) => x - y);
  return {
    visits: s.counted ? s.visits : null,
    conversations: s.conversations,
    messages: s.messages,
    reply: waits[Math.floor((waits.length - 1) / 2)] ?? null,
    rating: s.rated ? s.stars / s.rated : null,
  };
}

type Row = { project_id: string; channel: Channel; now: number };
type App = { id: string; title: string; business_id: string; business: string; account_id: string };

export async function analytics(
  db: D1Database,
  asked: string | undefined,
  at: string,
): Promise<Analytics> {
  const days = SPANS.find((n) => String(n) === asked) ?? 30;
  const ago = (n: number) => new Date(Date.parse(at) - n * DAY_MS).toISOString();
  const first = (n: number) => `${ago(n).slice(0, 10)}T00:00:00.000Z`;
  const [from, start, until] = [first(2 * days - 1), first(days - 1), ago(days)];
  const all = <T>(sql: string, ...args: unknown[]) =>
    db
      .prepare(sql)
      .bind(...args)
      .all<T>()
      .then((r) => r.results);

  const [apps, said, replies, ratings, visits, saidByDay, visitsByDay, began, waiting, silent] =
    await Promise.all([
      all<App>(
        `${APPS} WHERE p.id IN (SELECT project_id FROM request UNION SELECT project_id FROM website_chat)`,
      ),
      all<Row & { conversations: number; messages: number }>(
        `WITH asked AS (${ASKED}), said AS (${SAID})
         SELECT project_id, channel, ${NOW("at")}, SUM(conversations) AS conversations, COUNT(*) AS messages
           FROM said WHERE ${WITHIN("at")} GROUP BY 1, 2, 3`,
        from,
        start,
        until,
      ),
      all<Row & { waits: string }>(
        `WITH asked AS (${ASKED}), replied AS (
           SELECT a.project_id, a.channel, a.created, MIN(m.created) AS at FROM asked a
             JOIN request_message m ON m.request_id = a.id AND m.author = 'team'
            WHERE ${WITHIN("a.created")} GROUP BY a.id)
         SELECT project_id, channel, ${NOW("created")},
                json_group_array((julianday(at) - julianday(created)) * 1440) AS waits
           FROM replied GROUP BY 1, 2, 3`,
        from,
        start,
        until,
      ),
      all<Row & { stars: number; rated: number }>(
        `WITH asked AS (${ASKED})
         SELECT a.project_id, a.channel, ${NOW("x.at")}, SUM(x.stars) AS stars, COUNT(*) AS rated
           FROM request_close x JOIN asked a ON a.id = x.request_id
          WHERE x.stars > 0 AND ${WITHIN("x.at")} GROUP BY 1, 2, 3`,
        from,
        start,
        until,
      ),
      // A day is the least that is kept of visits, so the one before is counted by whole days.
      all<{ project_id: string; now: number; visits: number }>(
        `SELECT w.project_id, CASE WHEN v.day >= ?2 THEN 1 ELSE 0 END AS now, SUM(v.n) AS visits
           FROM chat_visit v JOIN website_chat w ON w.public_id = v.chat_id WHERE v.day >= ?1 GROUP BY 1, 2`,
        from.slice(0, 10),
        start.slice(0, 10),
      ),
      all<{ day: string; conversations: number; messages: number }>(
        `WITH asked AS (${ASKED}), said AS (${SAID})
         SELECT SUBSTR(at, 1, 10) AS day, SUM(conversations) AS conversations, COUNT(*) AS messages
           FROM said WHERE at >= ?1 GROUP BY 1`,
        start,
      ),
      all<{ day: string; visits: number }>(
        "SELECT day, SUM(n) AS visits FROM chat_visit WHERE day >= ?1 GROUP BY 1",
        start.slice(0, 10),
      ),
      all<{ day: string | null }>("SELECT MIN(day) AS day FROM chat_visit"),
      all<Omit<Look, "why">>(
        `WITH asked AS (${ASKED}), apps AS (${APPS}), waiting AS (${WAITING})
         SELECT p.title AS app, p.business, p.account_id, COUNT(*) AS n, MIN(w.since) AS since
           FROM waiting w JOIN apps p ON p.id = w.project_id
          WHERE w.since < ?1 AND w.since >= ?2 AND p.archived = '' GROUP BY p.id ORDER BY since`,
        ago(1),
        ago(LOOK_DAYS),
      ),
      // `visited` is the first visit from the website itself. Somebody may use only the chat's own link,
      // which counts no visits, so a chat that customers still write in is left out.
      all<Look>(
        `WITH apps AS (${APPS}), chats AS (
           SELECT w.project_id, w.name, w.created, w.visited,
             (SELECT MAX(v.day) FROM chat_visit v WHERE v.chat_id = w.public_id) AS last FROM website_chat w)
         SELECT CASE WHEN c.visited = '' THEN 'unused' ELSE 'quiet' END AS why, c.name AS app,
                p.business, p.account_id, 0 AS n, CASE WHEN c.visited = '' THEN c.created ELSE c.last END AS since
           FROM chats c JOIN apps p ON p.id = c.project_id
          WHERE p.archived = '' AND CASE WHEN c.visited = '' THEN c.created ELSE c.last END BETWEEN ?2 AND ?1
            AND NOT EXISTS (SELECT 1 FROM request r WHERE r.project_id = c.project_id AND r.chat <> '' AND r.created >= ?1)
          ORDER BY why, since DESC`,
        ago(QUIET_DAYS).slice(0, 10),
        ago(LOOK_DAYS).slice(0, 10),
      ),
    ]);

  const app = new Map(apps.map((p) => [p.id, p]));
  /** By app and channel, this stretch and the one before. */
  const sums = new Map<string, { app: App; channel: Channel; now: Sum; before: Sum }>();
  const sum = (id: string, channel: Channel, now: number): Sum => {
    const p = app.get(id);
    if (!p) return none();
    const key = `${id} ${channel}`;
    const had = sums.get(key) ?? { app: p, channel, now: none(), before: none() };
    sums.set(key, had);
    return now ? had.now : had.before;
  };
  for (const r of said) {
    const s = sum(r.project_id, r.channel, r.now);
    s.conversations = r.conversations;
    s.messages = r.messages;
  }
  for (const r of replies) sum(r.project_id, r.channel, r.now).waits = JSON.parse(r.waits);
  for (const r of ratings) {
    const s = sum(r.project_id, r.channel, r.now);
    s.stars = r.stars;
    s.rated = r.rated;
  }
  for (const r of visits) sum(r.project_id, "chat", r.now).visits = r.visits;

  const since = began[0]?.day ?? "";
  const total = { now: none(), before: none() };
  const businesses = new Map<string, { of: App; sum: Sum; apps: Business["apps"] }>();
  for (const s of sums.values()) {
    // No visits to a chat is a number. Before they were counted, or to an app's own API, is not.
    s.now.counted = s.channel === "chat" && since !== "";
    s.before.counted = s.channel === "chat" && since !== "" && since <= from.slice(0, 10);
    add(total.now, s.now);
    add(total.before, s.before);
    const b = businesses.get(s.app.business_id) ?? { of: s.app, sum: none(), apps: [] };
    businesses.set(s.app.business_id, b);
    add(b.sum, s.now);
    b.apps.push({
      id: s.app.id,
      title: s.app.title,
      channel: s.channel,
      ...numbers(s.now),
    });
  }

  const saidOn = new Map(saidByDay.map((d) => [d.day, d]));
  const visitsOn = new Map(visitsByDay.map((d) => [d.day, d.visits]));
  return {
    days,
    visits_since: since,
    now: numbers(total.now),
    before: numbers(total.before),
    by_day: Array.from({ length: days }, (_, i) => {
      const day = ago(days - 1 - i).slice(0, 10);
      const on = saidOn.get(day);
      return {
        day,
        visits: visitsOn.get(day) ?? 0,
        conversations: on?.conversations ?? 0,
        messages: on?.messages ?? 0,
      };
    }),
    businesses: [...businesses.values()]
      .map((b) => ({
        id: b.of.business_id,
        name: b.of.business,
        account_id: b.of.account_id,
        ...numbers(b.sum),
        apps: b.apps.sort(
          (x, y) => y.conversations - x.conversations || x.title.localeCompare(y.title),
        ),
      }))
      .sort((x, y) => y.conversations - x.conversations || x.name.localeCompare(y.name)),
    look: [...waiting.map((w) => ({ why: "waiting" as const, ...w })), ...silent],
  };
}
