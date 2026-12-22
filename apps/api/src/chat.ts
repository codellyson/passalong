/**
 * Website chat (docs/REQUESTS.md §4c): the script a business puts on its own website (chat.js in
 * apps/web/public), and what it calls. Every conversation is a request, so the team answers it in
 * Requests, builds from it and ships it like any other.
 *
 * Two doors. `/v1/chat/:chat/*` is the website's, open to a browser on the business's own address.
 * An `Origin` can be forged outside a browser, so it decides nothing about privacy: a visitor
 * reaches only the conversations their own secret token started, and a signed-in customer only
 * those of the id their business's server signed. `/v1/projects/:project/chat` is the hub's.
 *
 * Imports no sibling, like requests.ts; what it needs is handed in (`ChatDeps`).
 */
import { Hono, type Context as HonoContext } from "hono";

type Db = D1Database;
type Limiter = { limit(opts: { key: string }): Promise<{ success: boolean }> };
export type ChatEnv = {
  DB: D1Database;
  SHOTS?: R2Bucket;
  /** Per visitor address: everything the chat calls, what it writes, and new conversations. */
  CHAT_LIMIT?: Limiter;
  CHAT_SEND_LIMIT?: Limiter;
  CHAT_START_LIMIT?: Limiter;
};
type Context = { Bindings: ChatEnv; Variables: { account: string; client: string; chat: Chat } };
type C = HonoContext<Context>;
type Project = { id: string; title: string; team_id: string; created_by: string };
type Chat = {
  project_id: string;
  public_id: string;
  name: string;
  greeting: string;
  hours: string;
  site: string;
  color: string;
  secret: string;
  visited: string;
};
type File = { url: string; name: string };
/** Whose conversations a call reaches. `name` and `email` are a signed-in customer's. */
type Visitor = { key: string; id: string; name: string; email: string };
type Conversation = {
  id: string;
  title: string;
  text: string;
  files: string;
  created: string;
  state: "" | "open" | "waiting" | "resolved";
  chat_read: string;
  team_read: string;
  team_typing: string;
  status: string;
  reason: string;
  decided_at: string;
};

export type ChatDeps = {
  rand(n: number): string;
  sha256(s: string): Promise<string>;
  origin(c: C): string;
  findVisible(db: Db, account: string, project: string): Promise<Project | null>;
  manages(c: C, project: Project): Promise<boolean>;
  writable(c: C, project: Project): Promise<boolean>;
  /** Store a request, and have it labelled and the team told (requests.ts). */
  start(
    c: C,
    project: string,
    sent: Asked,
    chat: string,
  ): Promise<{ id: string; tell(): Promise<void> }>;
  /** The customer writes on one (requests.ts). */
  write(
    c: C,
    request: string,
    m: { text: string; files: File[]; sender: string },
  ): Promise<unknown>;
};
export type Asked = {
  id: string;
  text: string;
  title: string;
  from_id: string;
  from_name: string;
  from_email: string;
  type: string;
  priority: "normal";
  files: File[];
  url: string;
};

const now = () => new Date().toISOString();
const err = (c: C, status: number, message: string) => c.json({ message }, status as 400);

export const COLORS = ["#f6b941", "#3f55b8", "#1f7a57", "#b3261e", "#111318"];
export const TEXT_MAX = 4000;
const PHOTO_MAX = 5 * 1024 * 1024;
const PHOTOS_A_MESSAGE = 4;
/** Per product, so a flood cannot fill the bucket or bury a team. */
export const PHOTOS_A_DAY = 500;
export const CHATS_A_DAY = 500;
const TYPES = ["question", "bug", "feature"];
const EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};
const TYPING_MS = 6000;
/** Decisions a customer hears about. `t` is the topic. */
const TOLD = "t.status IN ('planned', 'started', 'shipped', 'declined')";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** What someone typed as their website, as the host the chat compares: "https://www.shop.com/x" is "shop.com". */
export function siteHost(input: string): string {
  const s = input.trim().toLowerCase();
  try {
    const { host, hostname } = new URL(/^https?:\/\//.test(s) ? s : `https://${s}`);
    if (!hostname.includes(".") && hostname !== "localhost") return "";
    return host.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** Whether a browser on `origin` is on the business's website or one of its subdomains. */
export function onSite(origin: string, site: string): boolean {
  try {
    const { host, protocol } = new URL(origin);
    return /^https?:$/.test(protocol) && (host === site || host.endsWith(`.${site}`));
  } catch {
    return false;
  }
}

const bytesOf = (b64url: string) =>
  Uint8Array.from(atob(b64url.replace(/-/g, "+").replace(/_/g, "/")), (ch) => ch.charCodeAt(0));

/**
 * Who a business's server says is signed in: a standard HS256 JWT with `sub`, `exp`, and `name` and
 * `email` when it has them. Null for anything not signed with this chat's secret, or expired.
 */
export async function readCustomer(token: string, secret: string, at = Date.now()) {
  try {
    const [head, body, mark, more] = token.split(".") as [string, string, string, string?];
    if (!secret || !mark || more !== undefined) return null;
    if (JSON.parse(new TextDecoder().decode(bytesOf(head))).alg !== "HS256") return null;
    const utf8 = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      utf8.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"],
    );
    if (!(await crypto.subtle.verify("HMAC", key, bytesOf(mark), utf8.encode(`${head}.${body}`))))
      return null;
    const said = JSON.parse(new TextDecoder().decode(bytesOf(body)));
    if (typeof said.exp !== "number" || said.exp * 1000 <= at) return null;
    const id = typeof said.sub === "number" ? String(said.sub) : said.sub;
    if (typeof id !== "string" || !id || id.length > 100) return null;
    const words = (v: unknown, max: number) =>
      typeof v === "string" ? v.trim().slice(0, max) : "";
    const email = words(said.email, 200);
    return { id, name: words(said.name, 120), email: EMAIL.test(email) ? email : "" };
  } catch {
    return null;
  }
}

const photoKey = (id: string, type: string) => `chat/${id}.${EXT[type] ?? "png"}`;

/** Photos nobody sent within a day, and those of conversations that were deleted. */
export async function sweepPhotos(env: ChatEnv, at = Date.now()): Promise<number> {
  const { results } = await env.DB.prepare(
    `SELECT id, type FROM chat_photo WHERE (request_id = '' AND created < ?)
        OR (request_id <> '' AND NOT EXISTS (SELECT 1 FROM request r WHERE r.id = chat_photo.request_id))
      LIMIT 500`,
  )
    .bind(new Date(at - 24 * 3600_000).toISOString())
    .all<{ id: string; type: string }>();
  if (!results.length || !env.SHOTS) return 0;
  // Bytes first: a row left behind is swept again, bytes left behind are lost track of.
  await env.SHOTS.delete(results.map((p) => photoKey(p.id, p.type)));
  await env.DB.prepare("DELETE FROM chat_photo WHERE id IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify(results.map((p) => p.id)))
    .run();
  return results.length;
}

/** Up to two of the people who answer, by first name: whoever replied last, then who made the project. */
async function peopleOn(db: Db, project: string): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT COALESCE(NULLIF(a.name, ''), a.handle) AS name FROM project p
         JOIN account a ON (p.team_id = '' AND a.id = p.created_by)
           OR (p.team_id <> '' AND a.id IN (SELECT account_id FROM membership WHERE team_id = p.team_id))
        WHERE p.id = ?1
        ORDER BY (SELECT MAX(m.created) FROM request_message m JOIN request r ON r.id = m.request_id
                   WHERE r.project_id = ?1 AND r.chat <> '' AND m.account_id = a.id) DESC,
                 a.id = p.created_by DESC, a.id LIMIT 2`,
    )
    .bind(project)
    .all<{ name: string | null }>();
  return results.map((p) => first(p.name ?? "")).filter(Boolean);
}
const first = (name: string) => name.trim().split(/\s+/)[0]!.slice(0, 40);
const filesOf = (json: string): File[] => {
  try {
    return JSON.parse(json || "[]");
  } catch {
    return [];
  }
};

export function chatRoutes(deps: ChatDeps) {
  const app = new Hono<Context>();
  const BASE = "/v1/chat/:chat";

  // ---- the website's door -----------------------------------------------------------------------

  // Before the routes below it, which would read "photos" as a chat. The id is the secret.
  app.get("/v1/chat/photos/:id", async (c) => {
    const id = c.req.param("id");
    const p = await c.env.DB.prepare("SELECT type FROM chat_photo WHERE id = ?")
      .bind(id)
      .first<{ type: string }>();
    const object = p && (await c.env.SHOTS?.get(photoKey(id, p.type)));
    if (!object) return c.notFound();
    return new Response(object.body, {
      headers: {
        "content-type": p.type,
        "cache-control": "private, max-age=31536000, immutable",
        "content-security-policy": "default-src 'none'; sandbox",
        "x-content-type-options": "nosniff",
        "x-robots-tag": "noindex",
      },
    });
  });

  app.use(`${BASE}/*`, (c, next) => gate(c, next));
  /** Every call from a website: its browser may read the answer, it is on the right address, and not too fast. */
  async function gate(c: C, next: () => Promise<void>) {
    const from = c.req.header("origin") || "";
    // Any origin may read a refusal, so the script can say in the console what is wrong.
    c.header("access-control-allow-origin", from || "null");
    c.header("vary", "Origin");
    c.header("cache-control", "no-store");
    if (c.req.method === "OPTIONS") {
      c.header("access-control-allow-methods", "GET, POST");
      c.header("access-control-allow-headers", "authorization, content-type, x-photo-name");
      c.header("access-control-max-age", "86400");
      return c.body(null, 204);
    }
    const id = c.req.param("chat") || "";
    const who = `${id}:${c.req.header("cf-connecting-ip") || ""}`;
    if (!(await allowed(c.env.CHAT_LIMIT, who))) return slow(c);
    const chat = await c.env.DB.prepare(
      `SELECT w.*, a.suspended_at FROM website_chat w JOIN project p ON p.id = w.project_id
         LEFT JOIN account a ON a.id = p.created_by AND p.team_id = '' WHERE w.public_id = ?`,
    )
      .bind(id)
      .first<Chat & { suspended_at: string | null }>();
    if (!chat || chat.suspended_at) return err(c, 404, "This website chat was turned off.");
    if (!onSite(from, chat.site))
      return err(c, 403, `This website chat only works on ${chat.site}.`);
    if (c.req.method === "POST" && !/\/typing$/.test(c.req.path))
      if (!(await allowed(c.env.CHAT_SEND_LIMIT, who))) return slow(c);
    c.set("chat", chat);
    return next();
  }
  const allowed = async (limit: Limiter | undefined, key: string) =>
    !limit || (await limit.limit({ key })).success;
  const slow = (c: C) => {
    c.header("retry-after", "60");
    return err(c, 429, "Too many messages at once. Try again in a minute.");
  };

  /**
   * Whose conversations this call may reach. A visitor's token is made in their browser, so pressing
   * Send again after a dropped answer is still them; only its hash is kept here.
   */
  async function visitor(c: C): Promise<Visitor | null> {
    const given = /^Bearer (\S+)$/.exec(c.req.header("authorization") || "")?.[1] ?? "";
    if (/^cv_[a-z0-9]{40}$/.test(given))
      return { key: await deps.sha256(given), id: "", name: "", email: "" };
    const customer = given && (await readCustomer(given, c.get("chat").secret));
    // "customer:" can never be a visitor's token, so neither kind can stand in for the other.
    return customer ? { ...customer, key: await deps.sha256(`customer:${customer.id}`) } : null;
  }

  const ROW = `SELECT r.*, t.status, t.reason, t.decided_at FROM request r JOIN topic t ON t.id = r.topic_id
    WHERE r.project_id = ? AND r.chat = ?`;
  async function mine(c: C): Promise<Conversation | Response> {
    const who = await visitor(c);
    const r =
      who &&
      (await c.env.DB.prepare(`${ROW} AND r.id = ?`)
        .bind(c.get("chat").project_id, who.key, c.req.param("id") || "")
        .first<Conversation>());
    return r || err(c, 404, "This conversation isn't available any more.");
  }

  /** One conversation as its customer sees it: nothing about how the team works on it. */
  async function shown(c: C, r: Conversation) {
    const [{ results: messages }, { results: closes }] = await Promise.all([
      // shortcut: the newest 200 messages; page back when a conversation has more.
      c.env.DB.prepare(
        `SELECT * FROM (SELECT COALESCE(NULLIF(m.sender_id, ''), m.id) AS id, m.author, m.text, m.files, m.created, m.rowid AS n,
                COALESCE(NULLIF(a.name, ''), a.handle, '') AS by
           FROM request_message m LEFT JOIN account a ON a.id = m.account_id
          WHERE m.request_id = ? ORDER BY m.created DESC, m.rowid DESC LIMIT 200) ORDER BY created, n`,
      )
        .bind(r.id)
        .all<{
          id: string;
          author: string;
          text: string;
          files: string;
          created: string;
          by: string;
        }>(),
      c.env.DB.prepare("SELECT at, stars FROM request_close WHERE request_id = ? ORDER BY id")
        .bind(r.id)
        .all<{ at: string; stars: number }>(),
    ]);
    return {
      id: r.id,
      title: r.title,
      closed: r.state === "resolved",
      status: r.status,
      reason: r.status === "declined" ? r.reason : "",
      decided: r.decided_at,
      seen: r.team_read,
      typing: Date.now() - Date.parse(r.team_typing || "0") < TYPING_MS,
      closes,
      messages: [
        { id: "ask", mine: true, by: "", text: r.text, files: filesOf(r.files), at: r.created },
        ...messages.map((m) => ({
          id: m.id,
          mine: m.author === "requester",
          by: m.author === "team" ? first(m.by) : "",
          text: m.text,
          files: filesOf(m.files),
          at: m.created,
        })),
      ],
    };
  }

  // What the window opens with: the business, and this visitor's own conversations.
  app.get(BASE, async (c) => {
    const chat = c.get("chat");
    const who = await visitor(c);
    const [people, { results }] = await Promise.all([
      peopleOn(c.env.DB, chat.project_id),
      who
        ? c.env.DB.prepare(
            `SELECT r.id, r.title, r.state, r.created, r.chat_read,
                    m.author, m.text, COALESCE(NULLIF(a.name, ''), a.handle, '') AS by,
                    EXISTS (SELECT 1 FROM request_message u WHERE u.request_id = r.id
                       AND u.author = 'team' AND u.created > r.chat_read)
                      OR (${TOLD} AND t.decided_at > r.chat_read) AS unread,
                    CASE WHEN ${TOLD} AND t.decided_at >= COALESCE(m.created, r.created) THEN t.status ELSE '' END AS step,
                    MAX(t.decided_at, COALESCE(m.created, r.created)) AS latest, t.reason
               FROM request r JOIN topic t ON t.id = r.topic_id LEFT JOIN request_message m ON m.rowid = (SELECT x.rowid FROM request_message x
                      WHERE x.request_id = r.id ORDER BY x.created DESC, x.rowid DESC LIMIT 1)
               LEFT JOIN account a ON a.id = m.account_id
              WHERE r.project_id = ? AND r.chat = ? ORDER BY latest DESC LIMIT 20`,
          )
            .bind(chat.project_id, who.key)
            .all<{
              id: string;
              title: string;
              state: string;
              created: string;
              author: string | null;
              text: string | null;
              by: string;
              unread: number;
              step: string;
              latest: string;
              reason: string;
            }>()
        : { results: [] },
    ]);
    if (!chat.visited)
      await c.env.DB.prepare("UPDATE website_chat SET visited = ? WHERE project_id = ?")
        .bind(now(), chat.project_id)
        .run();
    return c.json({
      name: chat.name,
      greeting: chat.greeting,
      hours: chat.hours,
      color: chat.color,
      people,
      customer: who?.id ? { name: who.name, email: who.email } : null,
      conversations: results.map((r) => ({
        id: r.id,
        title: r.title,
        closed: r.state === "resolved",
        unread: Boolean(r.unread),
        by: r.author === "team" ? first(r.by) : "",
        text: r.author === "team" ? r.text : "",
        /** What was decided, when that is the latest there is. */
        step: r.step,
        reason: r.step === "declined" ? r.reason : "",
        at: r.latest,
      })),
    });
  });

  /** Photos this visitor uploaded, as links, or null when one is not theirs or was sent already. */
  async function photos(c: C, who: Visitor, raw: unknown): Promise<File[] | null> {
    if (raw === undefined) return [];
    if (!Array.isArray(raw) || raw.length > PHOTOS_A_MESSAGE) return null;
    if (!raw.length) return [];
    const { results } = await c.env.DB.prepare(
      `SELECT id, name FROM chat_photo WHERE project_id = ? AND chat = ? AND request_id = ''
          AND id IN (SELECT value FROM json_each(?))`,
    )
      .bind(c.get("chat").project_id, who.key, JSON.stringify(raw))
      .all<{ id: string; name: string }>();
    if (results.length !== new Set(raw).size) return null;
    return results.map((p) => ({ url: `${deps.origin(c)}/v1/chat/photos/${p.id}`, name: p.name }));
  }
  const keep = (c: C, files: File[], request: string) =>
    c.env.DB.prepare(
      "UPDATE chat_photo SET request_id = ? WHERE id IN (SELECT value FROM json_each(?))",
    )
      .bind(request, JSON.stringify(files.map((f) => f.url.split("/").pop())))
      .run();
  const today = () => now().slice(0, 10);
  const EXPIRED = "Reload this page to carry on.";
  const PHOTOS = "A photo didn't upload. Remove it and add it again.";
  const body = async (c: C) => (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const words = (v: unknown) => (typeof v === "string" ? v.trim() : "");

  app.post(`${BASE}/conversations`, async (c) => {
    const chat = c.get("chat");
    const b = await body(c);
    const who = await visitor(c);
    if (!who) return err(c, 401, EXPIRED);
    const text = words(b.text);
    const name = who.name || words(b.name).slice(0, 120);
    const email = who.email || words(b.email).slice(0, 200);
    if (!text || !name || !EMAIL.test(email))
      return err(c, 400, "Add your message, your name and a valid email.");
    if (text.length > TEXT_MAX)
      return err(c, 400, `Your message is over ${TEXT_MAX.toLocaleString("en")} characters.`);
    if (
      !(await allowed(
        c.env.CHAT_START_LIMIT,
        `${chat.public_id}:${c.req.header("cf-connecting-ip") || ""}`,
      ))
    )
      return slow(c);
    // The second press of Send finds the conversation the first one made.
    const sender = words(b.id).slice(0, 60);
    const id = `chat-${await deps.sha256(`${who.key}:${sender || deps.rand(12)}`)}`;
    const find = () =>
      c.env.DB.prepare(`${ROW} AND r.sender_id = ?`)
        .bind(chat.project_id, who.key, id)
        .first<Conversation>();
    const had = await find();
    if (had) return c.json(await shown(c, had));
    const count = await c.env.DB.prepare(
      "SELECT COUNT(*) AS n FROM request WHERE project_id = ? AND chat <> '' AND created >= ?",
    )
      .bind(chat.project_id, today())
      .first<{ n: number }>();
    if ((count?.n ?? 0) >= CHATS_A_DAY)
      return err(c, 429, "We can't take more messages here today. Try again tomorrow.");
    const files = await photos(c, who, b.photos);
    if (!files) return err(c, 400, PHOTOS);
    const page = words(b.page);
    const started = await deps.start(
      c,
      chat.project_id,
      {
        id,
        text,
        title: "",
        from_id: who.id,
        from_name: name,
        from_email: email,
        type: TYPES.includes(words(b.type)) ? words(b.type) : "",
        priority: "normal",
        files,
        url: page.length <= 2000 && onSite(page, chat.site) ? page : "",
      },
      who.key,
    );
    if (files.length) await keep(c, files, started.id);
    const conversation = await shown(c, (await find())!);
    await started.tell();
    return c.json(conversation, 201);
  });

  // `?reading=1` while the customer has it in front of them, which is what makes a reply read.
  app.get(`${BASE}/conversations/:id`, async (c) => {
    const r = await mine(c);
    if (r instanceof Response) return r;
    const got = await shown(c, r);
    const last = [got.messages.filter((m) => !m.mine).at(-1)?.at ?? "", r.decided_at].sort()[1]!;
    if (c.req.query("reading") && last > r.chat_read)
      await c.env.DB.prepare("UPDATE request SET chat_read = ? WHERE id = ?")
        .bind(last, r.id)
        .run();
    return c.json(got);
  });

  app.post(`${BASE}/conversations/:id/messages`, async (c) => {
    const r = await mine(c);
    if (r instanceof Response) return r;
    const b = await body(c);
    const text = words(b.text);
    const who = (await visitor(c))!;
    const sender = words(b.id).slice(0, 60);
    const again = sender
      ? await c.env.DB.prepare(
          "SELECT 1 FROM request_message WHERE request_id = ? AND sender_id = ?",
        )
          .bind(r.id, sender)
          .first()
      : null;
    if (!again) {
      const files = await photos(c, who, b.photos);
      if (!files) return err(c, 400, PHOTOS);
      if (!text && !files.length) return err(c, 400, "Write a message first.");
      if (text.length > TEXT_MAX)
        return err(c, 400, `Your message is over ${TEXT_MAX.toLocaleString("en")} characters.`);
      await deps.write(c, r.id, { text, files, sender });
      if (files.length) await keep(c, files, r.id);
    }
    return c.json(await shown(c, (await mine(c)) as Conversation), 201);
  });

  // They are writing. Only that, never what.
  app.post(`${BASE}/conversations/:id/typing`, async (c) => {
    const r = await mine(c);
    if (r instanceof Response) return r;
    await c.env.DB.prepare("UPDATE request SET chat_typing = ? WHERE id = ?")
      .bind(now(), r.id)
      .run();
    return c.body(null, 204);
  });

  // How it went, once for each time it was closed.
  app.post(`${BASE}/conversations/:id/rating`, async (c) => {
    const r = await mine(c);
    if (r instanceof Response) return r;
    const b = await body(c);
    if (![1, 2, 3, 4, 5].includes(b.stars as number)) return err(c, 400, "Choose 1 to 5 stars.");
    if (r.state !== "resolved") return err(c, 409, "This conversation is open again.");
    await c.env.DB.prepare(
      `UPDATE request_close SET stars = ?, comment = ? WHERE stars = 0
          AND id = (SELECT MAX(id) FROM request_close WHERE request_id = ?)`,
    )
      .bind(b.stars, words(b.comment).slice(0, 1000), r.id)
      .run();
    return c.json(await shown(c, r));
  });

  app.post(`${BASE}/photos`, async (c) => {
    const who = await visitor(c);
    if (!who) return err(c, 401, EXPIRED);
    const bucket = c.env.SHOTS;
    if (!bucket) return err(c, 501, "Photos can't be added right now.");
    const type = (c.req.header("content-type") || "").split(";")[0]!.trim();
    if (!EXT[type]) return err(c, 415, "That file isn't a photo. Use a PNG, JPEG, WebP or GIF.");
    if (Number(c.req.header("content-length") || 0) > PHOTO_MAX)
      return err(c, 413, "That photo is over 5 MB. Choose a smaller one.");
    const bytes = await c.req.arrayBuffer();
    if (!bytes.byteLength) return err(c, 400, "That photo is empty. Choose it again.");
    if (bytes.byteLength > PHOTO_MAX)
      return err(c, 413, "That photo is over 5 MB. Choose a smaller one.");
    const { project_id } = c.get("chat");
    const count = await c.env.DB.prepare(
      "SELECT COUNT(*) AS n FROM chat_photo WHERE project_id = ? AND created >= ?",
    )
      .bind(project_id, today())
      .first<{ n: number }>();
    if ((count?.n ?? 0) >= PHOTOS_A_DAY)
      return err(c, 429, "We can't take more photos here today. Send your message without one.");
    const id = deps.rand(28);
    let name = "";
    try {
      name = decodeURIComponent(c.req.header("x-photo-name") || "").slice(0, 120);
    } catch {}
    await bucket.put(photoKey(id, type), bytes, { httpMetadata: { contentType: type } });
    await c.env.DB.prepare(
      "INSERT INTO chat_photo (id, project_id, chat, name, type, bytes, created) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(id, project_id, who.key, name, type, bytes.byteLength, now())
      .run();
    return c.json({ id }, 201);
  });

  // ---- setting it up, in the hub ----------------------------------------------------------------

  const SETUP = "/v1/projects/:project/chat";
  /** The project, for someone who may set its chat up, or the answer refusing them. */
  async function owned(c: C, writing = false): Promise<Project | Response> {
    if (c.get("client") !== "hub")
      return err(c, 403, "This is for a person signed in to the hub, not a token or an agent.");
    const project = await deps.findVisible(
      c.env.DB,
      c.get("account"),
      c.req.param("project") || "",
    );
    if (!project) return err(c, 404, "That project isn't available to you.");
    if (!(await deps.manages(c, project)))
      return err(
        c,
        403,
        "Only the person who made this project or a team owner can set up its website chat.",
      );
    if (writing && !(await deps.writable(c, project)))
      return err(c, 402, "This team's plan has lapsed. Its website chat can't be changed.");
    return project;
  }
  const setup = async (c: C, project: string) => {
    const w = await c.env.DB.prepare("SELECT * FROM website_chat WHERE project_id = ?")
      .bind(project)
      .first<Chat>();
    return {
      people: await peopleOn(c.env.DB, project),
      chat: w && {
        id: w.public_id,
        name: w.name,
        greeting: w.greeting,
        hours: w.hours,
        site: w.site,
        color: w.color,
        visited: w.visited,
        signs: Boolean(w.secret),
      },
    };
  };

  app.get(SETUP, async (c) => {
    const project = await owned(c);
    return project instanceof Response ? project : c.json(await setup(c, project.id));
  });
  app.put(SETUP, async (c) => {
    const project = await owned(c, true);
    if (project instanceof Response) return project;
    const b = await body(c);
    const name = words(b.name);
    const greeting = words(b.greeting);
    const hours = words(b.hours);
    const site = siteHost(words(b.site));
    if (!name || name.length > 60) return err(c, 400, "Enter a name of up to 60 characters.");
    if (!greeting || greeting.length > 80)
      return err(c, 400, "Enter a greeting of up to 80 characters.");
    if (hours.length > 60) return err(c, 400, "Keep when you reply under 60 characters.");
    if (!site) return err(c, 400, "Enter your website's address, like example.com.");
    if (!COLORS.includes(words(b.color))) return err(c, 400, "Choose one of the colours.");
    await c.env.DB.prepare(
      `INSERT INTO website_chat (project_id, public_id, name, greeting, hours, site, color, created)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (project_id) DO UPDATE SET name = excluded.name, greeting = excluded.greeting,
         hours = excluded.hours, color = excluded.color,
         visited = CASE WHEN site = excluded.site THEN visited ELSE '' END, site = excluded.site`,
    )
      .bind(project.id, deps.rand(16), name, greeting, hours, site, words(b.color), now())
      .run();
    return c.json(await setup(c, project.id));
  });
  app.delete(SETUP, async (c) => {
    const project = await owned(c);
    if (project instanceof Response) return project;
    await c.env.DB.prepare("DELETE FROM website_chat WHERE project_id = ?").bind(project.id).run();
    return c.json(await setup(c, project.id));
  });
  // Shown once. Making another stops every token the old one signed.
  app.post(`${SETUP}/secret`, async (c) => {
    const project = await owned(c, true);
    if (project instanceof Response) return project;
    const secret = `cs_${deps.rand(40)}`;
    const { meta } = await c.env.DB.prepare(
      "UPDATE website_chat SET secret = ? WHERE project_id = ?",
    )
      .bind(secret, project.id)
      .run();
    if (!meta.changes) return err(c, 404, "Save the website chat first.");
    return c.json({ ...(await setup(c, project.id)), secret }, 201);
  });

  return app;
}
