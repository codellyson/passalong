/**
 * Website chat (docs/REQUESTS.md §4c): the script a business puts on its own website (chat.js in
 * apps/web/public), and what it calls. Every conversation is a request, so the team answers it in
 * Requests, builds from it and ships it like any other.
 *
 * Two doors. `/v1/chat/:chat/*` is the website's, open to a browser on the business's own address
 * or on the chat's own page (`/chat/:slug`, or the business's domain).
 * An `Origin` can be forged outside a browser, so it decides nothing about privacy: a visitor
 * reaches only the conversations their own secret token started, and a signed-in customer only
 * those of the id their business's server signed. `/v1/projects/:project/chats/:chat` is the hub's. A project has as
 * many chats as it likes, and a conversation stays in the one it was started in.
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
  /** The request's `cf`: where its sender is, as Cloudflare places their address. */
  VISITOR?: { city?: unknown; country?: unknown; timezone?: unknown };
  /** Email Service. Without it nobody is emailed, and nothing says they will be. */
  EMAIL?: unknown;
  /** Businesses' own domains, through Cloudflare for SaaS (docs/DEPLOY.md). All three, or it isn't offered. */
  CHAT_DOMAIN_TARGET?: string;
  CLOUDFLARE_ZONE_ID?: string;
  CLOUDFLARE_HOSTNAMES_TOKEN?: string;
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
  look: string;
  /** When closing quiet conversations was turned on, '' while it is off (migration 0127). */
  closes: string;
  secret: string;
  visited: string;
  slug: string;
  domain: string;
  domain_asked: string;
  domain_found: string;
  domain_live: string;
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
  from_email: string;
  state: "" | "open" | "waiting" | "resolved";
  chat_read: string;
  team_read: string;
  team_typing: string;
  status: string;
  reason: string;
  decided_at: string;
};

const DEVICES: [RegExp, string][] = [
  [/iPhone/, "iPhone"],
  [/iPad/, "iPad"],
  [/Android/, "Android"],
  [/Windows/, "Windows"],
  [/Macintosh/, "Mac"],
  [/CrOS/, "Chromebook"],
  [/Linux/, "Linux"],
];
/** In this order: most of them also say Chrome, and nearly all of them say Safari. */
const BROWSERS: [RegExp, string][] = [
  [/Instagram/, "Instagram"],
  [/FBAN|FBAV/, "Facebook"],
  [/Edg(e|A|iOS)?\//, "Edge"],
  [/OPR\/|OPT\//, "Opera"],
  [/SamsungBrowser/, "Samsung Internet"],
  [/Firefox\/|FxiOS/, "Firefox"],
  [/Chrome\/|CriOS/, "Chrome"],
  [/Safari\//, "Safari"],
];

/** Where they are and what they use, kept once with the request, or "" when none of it is known. */
export function visitorOf(cf: ChatEnv["VISITOR"], agent = "") {
  const country = words(cf?.country);
  // XX is unknown and T1 is Tor, neither of them a place.
  const placed = /^[A-Z]{2}$/.test(country) && country !== "XX";
  let zone = words(cf?.timezone).slice(0, 60);
  try {
    if (zone) new Intl.DateTimeFormat("en", { timeZone: zone });
  } catch {
    zone = "";
  }
  const named = (list: [RegExp, string][]) => list.find(([is]) => is.test(agent))?.[1];
  const seen = {
    city: placed ? words(cf?.city).slice(0, 80) : "",
    country: placed ? country : "",
    zone: placed ? zone : "",
    device: [named(DEVICES), named(BROWSERS)].filter(Boolean).join(", "),
  };
  return Object.values(seen).some(Boolean) ? JSON.stringify(seen) : "";
}

export type ChatDeps = {
  rand(n: number): string;
  sha256(s: string): Promise<string>;
  origin(c: C): string;
  findVisible(db: Db, account: string, project: string): Promise<Project | null>;
  manages(c: C, project: Project): Promise<boolean>;
  writable(c: C, project: Project): Promise<boolean>;
  /** A project has one more website chat. Counted, without saying whose or what it is called. */
  added(c: C): void;
  titleFrom(text: string): string;
  /** Email somebody from Passalong, in its own template (mail-html.ts). False when it did not go. */
  mail(c: C, m: TeamMail): Promise<boolean>;
  kit: MailKit;
  /** A project's documents as guides customers read (guide.ts). */
  guides: {
    max: number;
    longest: number;
    read(
      title: string,
      body: string,
      others: { id: string; name: string }[],
      origin: string,
    ): unknown[];
    find<T extends { title: string; body: string }>(all: T[], q: string): T[];
  };
  /** Store a request, and have it labelled and the team told (requests.ts). */
  start(
    c: C,
    project: string,
    sent: Asked,
    chat: string,
    widget: string,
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
  visitor: string;
};

const now = () => new Date().toISOString();
const err = (c: C, status: number, message: string) => c.json({ message }, status as 400);

export const TEXT_MAX = 4000;
const PHOTO_MAX = 5 * 1024 * 1024;
const PHOTOS_A_MESSAGE = 4;
/** Per product, so a flood cannot fill the bucket or bury a team. */
export const PHOTOS_A_DAY = 500;
export const CHATS_A_DAY = 500;
/** `chat_photo.chat` of a business's own logo and header image: no visitor's key, which is a SHA-256. */
const LOOKS = "look";
const LOOKS_A_DAY = 50;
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

/** Where a call comes from. A browser leaves Origin out of a read only when the page is on this same host. */
const cameFrom = (c: { req: { header(name: string): string | undefined } }, here: string) =>
  c.req.header("origin") || here;

/** What runs a page without anybody looking at it. One that says so is not a visit. */
const ROBOT = /bot\b|crawl|spider|slurp|headless|lighthouse|preview/i;

/** Whether a browser on `origin` is on the business's website or one of its subdomains. */
export function onSite(origin: string, site: string): boolean {
  try {
    const { host, protocol } = new URL(origin);
    return (
      Boolean(site) && /^https?:$/.test(protocol) && (host === site || host.endsWith(`.${site}`))
    );
  } catch {
    return false;
  }
}

// ---- the chat's own page: a link, and a business's own domain -------------------------------------

type Paged = Pick<Chat, "slug" | "domain" | "domain_live">;
/** The address of the chat's own page: their domain once it works, else the link. '' when it has none. */
const pageOf = (w: Paged, origin: string) =>
  w.domain_live ? `https://${w.domain}/` : w.slug ? `${origin}/chat/${w.slug}` : "";
/** Whether `url` is one of the chat's own pages. */
function onPage(url: string, w: Paged, origin: string): boolean {
  if (w.slug && url === `${origin}/chat/${w.slug}`) return true;
  return (
    Boolean(w.domain_live) && (url === `https://${w.domain}` || url === `https://${w.domain}/`)
  );
}

/** Names that would read as Passalong's own page. */
const OURS =
  /^(passalong|support|help|admin|security|billing|login|signin|official|staff)(-|$)|passalong/;
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const slugFrom = (name: string) =>
  name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f'’]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 32)
    .replace(/^-|-$/g, "");

/** A subdomain as typed, or "". A CNAME can't stand on a bare domain, so "shop.com" isn't one. */
export function chatDomain(input: string): string {
  const s = input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/[/.]+$/, "");
  const labels = s.split(".");
  if (s.length > 200 || labels.length < 3 || /^\d+$/.test(labels.at(-1)!)) return "";
  if (!labels.every((x) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(x))) return "";
  return /(^|\.)(passalong\.dev|kreativekorna\.com|workers\.dev)$/.test(s) ? "" : s;
}

const offersDomains = (env: ChatEnv) =>
  Boolean(env.CHAT_DOMAIN_TARGET && env.CLOUDFLARE_ZONE_ID && env.CLOUDFLARE_HOSTNAMES_TOKEN);
/** What their CNAME names. It has the chat's id in it, so the record proves the domain is for this chat. */
const targetOf = (env: ChatEnv, publicId: string) => `${publicId}.${env.CHAT_DOMAIN_TARGET}`;

type Hostname = { id: string; status: string; ssl?: { status?: string } | null };
async function hostnames<T>(env: ChatEnv, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(
    `https://api.cloudflare.com/client/v4/zones/${env.CLOUDFLARE_ZONE_ID}/custom_hostnames${path}`,
    {
      ...init,
      signal: AbortSignal.timeout(10_000),
      headers: {
        authorization: `Bearer ${env.CLOUDFLARE_HOSTNAMES_TOKEN}`,
        "content-type": "application/json",
      },
    },
  );
  const got = (await res.json().catch(() => null)) as { result?: T; errors?: unknown } | null;
  if (!res.ok || !got?.result)
    throw new Error(`custom hostname: ${res.status} ${JSON.stringify(got?.errors ?? "")}`);
  return got.result;
}
const hostnameOf = async (env: ChatEnv, domain: string) =>
  (await hostnames<Hostname[]>(env, `?hostname=${encodeURIComponent(domain)}`))[0];

async function pointsAt(domain: string, target: string): Promise<boolean> {
  const res = await fetch(
    `https://cloudflare-dns.com/dns-query?type=CNAME&name=${encodeURIComponent(domain)}`,
    { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(5000) },
  );
  const got = (await res.json()) as { Answer?: { data: string }[] };
  return (got.Answer ?? []).some((a) => a.data.toLowerCase().replace(/\.$/, "") === target);
}

/** Takes a domain as far as it can go now: its DNS first, which says whose it is, then its certificate. */
async function connect(
  env: ChatEnv,
  w: Pick<Chat, "public_id" | "domain" | "domain_found">,
): Promise<boolean> {
  if (!(await pointsAt(w.domain, targetOf(env, w.public_id)))) return false;
  const at = now();
  if (!w.domain_found)
    await env.DB.prepare(
      "UPDATE website_chat SET domain_found = ? WHERE public_id = ? AND domain = ?",
    )
      .bind(at, w.public_id, w.domain)
      .run();
  const host =
    (await hostnameOf(env, w.domain)) ??
    (await hostnames<Hostname>(env, "", {
      method: "POST",
      body: JSON.stringify({ hostname: w.domain, ssl: { method: "http", type: "dv" } }),
    }));
  if (host.status !== "active" || host.ssl?.status !== "active") return false;
  await env.DB.batch([
    // It named another chat before. Its DNS says otherwise now.
    env.DB.prepare(
      `UPDATE website_chat SET domain = '', domain_asked = '', domain_found = '', domain_live = ''
        WHERE domain = ?1 AND domain_live <> '' AND public_id <> ?2
          AND EXISTS (SELECT 1 FROM website_chat w WHERE w.public_id = ?2 AND w.domain = ?1)`,
    ).bind(w.domain, w.public_id),
    env.DB.prepare(
      "UPDATE website_chat SET domain_live = ? WHERE public_id = ? AND domain = ?",
    ).bind(at, w.public_id, w.domain),
  ]);
  return true;
}

/** How long a domain is looked for after it was asked for. Pressing Check again starts it over. */
const LOOKING_MS = 3 * 24 * 3600_000;
/** From the every-minute tick: domains whose DNS or certificate was not there yet. */
export async function connectDomains(env: ChatEnv, at = Date.now()): Promise<number> {
  if (!offersDomains(env)) return 0;
  // shortcut: twenty a minute, chosen at random; a queue when more than that wait at once.
  const { results } = await env.DB.prepare(
    `SELECT public_id, domain, domain_found FROM website_chat
      WHERE domain <> '' AND domain_live = '' AND domain_asked > ? ORDER BY RANDOM() LIMIT 20`,
  )
    .bind(new Date(at - LOOKING_MS).toISOString())
    .all<Chat>();
  const done = await Promise.all(
    results.map((w) =>
      connect(env, w).catch((e) => {
        console.error(`connecting ${w.domain} failed`, e);
        return false;
      }),
    ),
  );
  return done.filter(Boolean).length;
}

/** Takes their hostname off our zone, unless another chat is live on it by now. */
async function disconnect(env: ChatEnv, w: Pick<Chat, "public_id" | "domain" | "domain_found">) {
  if (!w.domain || !w.domain_found || !offersDomains(env)) return;
  const other = await env.DB.prepare(
    "SELECT 1 FROM website_chat WHERE domain = ? AND domain_found <> '' AND public_id <> ?",
  )
    .bind(w.domain, w.public_id)
    .first();
  if (other) return;
  try {
    const host = await hostnameOf(env, w.domain);
    if (host) await hostnames(env, `/${host.id}`, { method: "DELETE" });
  } catch (e) {
    // It answers "not available" either way: only the row decides what a domain shows.
    console.error(`disconnecting ${w.domain} failed`, e);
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

/** Only the team adds these. The customer's side of the chat takes photos. */
const PDF = "application/pdf";
const photoKey = (id: string, type: string) =>
  `chat/${id}.${type === PDF ? "pdf" : (EXT[type] ?? "png")}`;
/** Where a kept file is read from. A PDF's link says so, because whoever draws it needs to know. */
export const fileUrl = (origin: string, f: { id: string; type: string }) =>
  `${origin}/v1/chat/photos/${f.id}${f.type === PDF ? ".pdf" : ""}`;
const isPdf = (f: File) => f.url.endsWith(".pdf");

/** Keeps a file sent as the body: a photo, or a PDF with `pdf`. `chat` says whose it is; past `max` a day the answer is `full`. */
async function receive(
  c: C,
  rand: (n: number) => string,
  project: string,
  chat: string,
  max: number,
  full: string,
  pdf = false,
) {
  const what = pdf ? "file" : "photo";
  const bucket = c.env.SHOTS;
  if (!bucket) return err(c, 501, `${pdf ? "Files" : "Photos"} can't be added right now.`);
  const type = (c.req.header("content-type") || "").split(";")[0]!.trim();
  if (!EXT[type] && !(pdf && type === PDF))
    return err(
      c,
      415,
      pdf
        ? "That file can't be attached. Use a PNG, JPEG, WebP, GIF or PDF."
        : "That file isn't a photo. Use a PNG, JPEG, WebP or GIF.",
    );
  if (Number(c.req.header("content-length") || 0) > PHOTO_MAX)
    return err(c, 413, `That ${what} is over 5 MB. Choose a smaller one.`);
  const bytes = await c.req.arrayBuffer();
  if (!bytes.byteLength) return err(c, 400, `That ${what} is empty. Choose it again.`);
  if (type === PDF && new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-")
    return err(c, 400, "That file isn't a PDF we can read. Choose another.");
  if (bytes.byteLength > PHOTO_MAX)
    return err(c, 413, `That ${what} is over 5 MB. Choose a smaller one.`);
  const count = await c.env.DB.prepare(
    `SELECT COUNT(*) AS n FROM chat_photo WHERE project_id = ? AND created >= ?
        AND (chat = '${LOOKS}') = ?`,
  )
    .bind(project, now().slice(0, 10), chat === LOOKS ? 1 : 0)
    .first<{ n: number }>();
  if ((count?.n ?? 0) >= max) return err(c, 429, full);
  const id = rand(28);
  let name = "";
  try {
    name = decodeURIComponent(c.req.header("x-photo-name") || "").slice(0, 120);
  } catch {}
  await bucket.put(photoKey(id, type), bytes, { httpMetadata: { contentType: type } });
  await c.env.DB.prepare(
    "INSERT INTO chat_photo (id, project_id, chat, name, type, bytes, created) VALUES (?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(id, project, chat, name, type, bytes.byteLength, now())
    .run();
  return c.json({ id }, 201);
}

/** A photo or PDF somebody on the team adds to a reply, kept until it is sent (requests.ts). */
export const teamFile = (c: C, rand: (n: number) => string, project: string, by: string) =>
  receive(
    c,
    rand,
    project,
    by,
    PHOTOS_A_DAY,
    "This app has used today's attachments. Send your reply without one.",
    true,
  );

/** Photos nobody sent within a day, those of conversations that were deleted, and logos no chat uses. */
export async function sweepPhotos(env: ChatEnv, at = Date.now()): Promise<number> {
  const { results } = await env.DB.prepare(
    `SELECT id, type FROM chat_photo WHERE (request_id = '' AND created < ?1 AND (chat <> '${LOOKS}'
          OR NOT EXISTS (SELECT 1 FROM website_chat w WHERE w.project_id = chat_photo.project_id
                AND chat_photo.id IN (w.look ->> 'logo', w.look ->> 'image', w.look ->> 'avatar'))))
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
/** The chat `r`'s conversation is in, as `w` (migration 0116). */
const IN_CHAT =
  "JOIN conversation_chat v ON v.request_id = r.id JOIN website_chat w ON w.public_id = v.chat_id";
const first = (name: string) => name.trim().split(/\s+/)[0]!.slice(0, 40);
/** Whether whoever made the project, or an owner of its team, proved their own address: `p` is the project. */
const CONFIRMED = `EXISTS (SELECT 1 FROM account a WHERE a.email_verified <> '' AND a.suspended_at = ''
  AND (a.id = p.created_by OR a.id IN (SELECT account_id FROM membership WHERE team_id = p.team_id AND role = 'owner')))`;
/** The project emails from its own address (customer-email.ts), which sends every reply itself. */
const OWN_ADDRESS =
  "EXISTS (SELECT 1 FROM customer_email e WHERE e.project_id = p.id AND e.verified_at <> '')";

/** Whether customers who left are emailed: `confirm` when nobody on the team has confirmed their email. */
async function emailing(env: ChatEnv, project: string): Promise<"on" | "confirm" | "off"> {
  const p = await env.DB.prepare(
    `SELECT ${OWN_ADDRESS} AS own, ${CONFIRMED} AS confirmed FROM project p WHERE p.id = ?`,
  )
    .bind(project)
    .first<{ own: number; confirmed: number }>();
  if (p?.own) return "on";
  return !env.EMAIL ? "off" : p?.confirmed ? "on" : "confirm";
}
const filesOf = (json: string): File[] => {
  try {
    return JSON.parse(json || "[]");
  } catch {
    return [];
  }
};

// ---- what a business chooses about its chat, drawn by chat.js -------------------------------------

const words = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const TYPES = ["question", "bug", "feature"];
/** The icons a row can have. Their shapes are in chat.js. */
export const ROW_ICONS = [
  "question",
  "bug",
  "feature",
  "chat",
  "order",
  "calendar",
  "card",
  "phone",
  "book",
  "tag",
  "user",
  "pin",
];
export const ROWS_MAX = 5;

type Row = {
  title: string;
  line: string;
  icon: string;
  /** Starts a conversation, or opens `url`. */
  does: "chat" | "link";
  /** A conversation's label in Requests. Customers never see it. */
  type: string;
  /** What the message box says before they write. */
  hint: string;
  url: string;
};
export type Look = {
  /** The words on the business's colour. `auto` is whichever of the two reads better. */
  text: "auto" | "white" | "black";
  theme: "light" | "dark" | "auto";
  header: "solid" | "gradient" | "image";
  corners: "rounded" | "square";
  side: "right" | "left";
  /** Who customers hear from: the team by first name, or only the business. */
  who: "team" | "business";
  /** Played for a reply the customer isn't looking at. */
  sound: "on" | "off";
  /** Of the button that opens the chat. */
  size: "large" | "medium" | "small";
  /** Words on the button that opens the chat; '' for the icon alone. */
  label: string;
  /** Photo ids, or ''. */
  logo: string;
  image: string;
  /** Beside the business's name, where nobody on the team is named. */
  avatar: string;
  rows: Row[];
};

const starts = (type: string, title: string, line: string, hint: string): Row => ({
  title,
  line,
  icon: type,
  does: "chat",
  type,
  hint,
  url: "",
});
export const LOOK: Look = {
  text: "auto",
  theme: "light",
  header: "solid",
  corners: "rounded",
  side: "right",
  who: "team",
  sound: "on",
  size: "medium",
  label: "",
  logo: "",
  image: "",
  avatar: "",
  rows: [
    starts(
      "question",
      "Ask a question",
      "Get an answer from our team",
      "What would you like to know?",
    ),
    starts("bug", "Report a problem", "Something broke or looks wrong", "What went wrong?"),
    starts(
      "feature",
      "Suggest an idea",
      "Something we should make or change",
      "What should we make or change?",
    ),
  ],
};

const lookOf = (json: string | undefined): Look => {
  try {
    return { ...LOOK, ...JSON.parse(json || "{}") };
  } catch {
    return LOOK;
  }
};

/** The name a customer sees on a reply. */
const signer = (w: { name: string; look: string }, by: string) =>
  lookOf(w.look).who === "business" ? w.name : first(by);

/** A web address as a link: "shop.com/help" gains its https. '' for anything that isn't one. */
function webAddress(input: string): string {
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(input) ? input : `https://${input}`);
    return /^https?:$/.test(url.protocol) && url.hostname.includes(".") ? url.href : "";
  } catch {
    return "";
  }
}

/** What the hub sent as a look, or the sentence saying what to change. */
export function readLook(raw: unknown): Look | string {
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const pick = <T extends string>(key: string, all: readonly T[]): T =>
    all.find((x) => x === b[key]) ?? all[0]!;
  const look: Look = {
    text: pick("text", ["auto", "white", "black"] as const),
    theme: pick("theme", ["light", "dark", "auto"] as const),
    header: pick("header", ["solid", "gradient", "image"] as const),
    corners: pick("corners", ["rounded", "square"] as const),
    side: pick("side", ["right", "left"] as const),
    who: pick("who", ["team", "business"] as const),
    sound: pick("sound", ["on", "off"] as const),
    size: pick("size", ["medium", "large", "small"] as const),
    label: words(b.label),
    logo: words(b.logo),
    image: words(b.image),
    avatar: words(b.avatar),
    rows: [],
  };
  if (look.label.length > 24) return "Keep the button's words under 25 characters.";
  if (look.header === "image" && !look.image)
    return "Add a header image, or choose another header style.";
  const rows = Array.isArray(b.rows) ? b.rows : [];
  if (rows.length > ROWS_MAX) return `Keep up to ${ROWS_MAX} choices for customers.`;
  for (const x of rows as Record<string, unknown>[]) {
    const title = words(x?.title);
    const line = words(x?.line);
    const hint = words(x?.hint);
    if (!title || title.length > 40) return "Give each choice a title of up to 40 characters.";
    if (line.length > 60) return `Keep the line under “${title}” to 60 characters.`;
    if (hint.length > 80) return `Keep the message box hint for “${title}” to 80 characters.`;
    const link = x.does === "link";
    const url = link ? webAddress(words(x.url).slice(0, 1000)) : "";
    if (link && !url) return `Enter a web address for “${title}”, like https://example.com/help.`;
    look.rows.push({
      title,
      line,
      icon: ROW_ICONS.includes(words(x.icon)) ? words(x.icon) : "question",
      does: link ? "link" : "chat",
      type: TYPES.includes(words(x.type)) ? words(x.type) : "question",
      hint: link ? "" : hint,
      url,
    });
  }
  if (!look.rows.some((x) => x.does === "chat"))
    return "Keep at least one choice that starts a conversation.";
  return look;
}

// ---- emailing a customer who left the page, from the every-minute tick --------------------------

/** In minutes, as an admin last set it: support-times.ts says what each is. */
const timeOf = async (env: ChatEnv, which: "reply" | "alert") =>
  (await env.DB.prepare(`SELECT ${which} AS n FROM support_times ORDER BY id DESC LIMIT 1`).first<{
    n: number;
  }>())!.n * 60_000;
/**
 * Sent once the team has been quiet for the `reply` time, so replies close together are one email, and
 * no later than this many times that after the first of them.
 */
const LONGEST = 5;
/** Past this, an email is stale news and is never sent. */
const STALE_MS = 3 * 24 * 3600_000;
/** How long the link in an email opens the conversation. The one that stops emails works for twice that. */
const LINK_MS = 30 * 24 * 3600_000;
/** Per product. They leave from our own address, which everyone's sign-in email depends on. */
export const EMAILS_A_DAY = 200;

export type ChatMail = {
  to: string;
  /** Where Reply goes: this conversation's own address. "" on a server that receives no email. */
  replyTo: string;
  fromName: string;
  subject: string;
  lines: string[];
  html: string;
  headers: Record<string, string>;
};
export type ChatMailDeps = {
  rand(n: number): string;
  sha256(s: string): Promise<string>;
  titleFrom(text: string): string;
  origin: string;
  /** The domain that receives email, "" for none. */
  inbox: string;
  /** The headers that join an email to the ones before it, from their Message-IDs. */
  threadHeaders(ids: string[]): Record<string, string>;
  /** `failed` is "" when it went out, else the service's error code or "unknown". */
  send(m: ChatMail): Promise<{ failed: string; id: string }>;
};

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);
const and = (names: string[]) =>
  names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]!;

/** How light a colour is, from 0 to 1, as WCAG contrast counts it. */
const lightness = (color: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = Number.parseInt(color.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** The colour for words on white, or ink when it is too light to read there (4.5:1). */
export const wordsIn = (color: string) => (lightness(color) <= 0.183 ? color : INK);
const INK = "#1d2321";

/** A chat's name, colour and logo, as its emails wear them. */
const brandOf = (w: { name: string; color: string; look: string }, origin: string): Brand => {
  const { logo } = lookOf(w.look);
  return {
    business: w.name,
    color: w.color,
    logo: logo && `${origin}/v1/chat/photos/${logo}`,
  };
};
type Brand = { business: string; color: string; logo: string };

const GREY = "#646c69";
const mailLink = (url: string, text: string, color = GREY) =>
  `<a href="${esc(url)}" style="color:${color};text-decoration:underline">${esc(text)}</a>`;
const para = (html: string, more = "") =>
  `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;word-break:break-word;${more}">${html}</p>`;

/**
 * An email that reads as a letter from the business: its name or logo, then plain words on white. No
 * hidden preview text, no banner and no button, so it looks like the person's reply it is. Tables and
 * inline styles, because Outlook on Windows reads little else, and light on purpose, as every email
 * here is (mail-html.ts). A logo stands on the white as it is: a colour behind it hid logos of that colour.
 */
function letter(o: Brand & { title: string; body: string; foot: string; home: string }): string {
  const head = o.logo
    ? `<img src="${esc(o.logo)}" alt="${esc(o.business)}" height="40" style="display:block;height:40px;max-width:200px;border:0;font-size:16px;font-weight:600;color:${INK}">`
    : `<span style="font-size:16px;font-weight:600;line-height:1.4;color:${wordsIn(o.color)}">${esc(o.business)}</span>`;
  return page({
    ...o,
    head,
    foot: `${o.foot}Powered by ${mailLink(o.home, "Passalong")}`,
  });
}
/** The page under every one of these: white, one narrow column. */
function page(o: { title: string; head: string; body: string; foot: string }): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light"><title>${esc(o.title)}</title></head><body style="margin:0;padding:0;background:#ffffff"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="background:#ffffff"><tr><td align="center" style="padding:36px 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:${INK};text-align:left"><tr><td style="padding-bottom:28px">${o.head}</td></tr><tr><td>${o.body}</td></tr><tr><td style="padding-top:16px;font-size:12px;line-height:1.7;color:${GREY}">${o.foot}</td></tr></table></td></tr></table></body></html>`;
}

/** The answers to "How did we do?", 1 to 5, worded as the chat's own form words them (chat.js). */
const ANSWERS = ["Poor", "Not great", "Okay", "Good", "Great"];
/** Above each answer, in an email and in the chat. The word stays, because every device draws these its own way. */
const FACES = ["😠", "🙁", "😐", "🙂", "🤩"];
const HOW = "How did we do?";
const HOW_TO = "Choose an answer to open the chat and send it.";

/**
 * How it went, asked in an email. An answer opens the conversation with that choice filled in, and
 * the customer sends it there: mail scanners open every link, so opening one must record nothing.
 */
function question(open: string, color: string): { text: string; html: string } {
  const links = ANSWERS.map((a, i) => ({ a, url: `${open}&rate=${i + 1}` }));
  return {
    text: [`${HOW} ${HOW_TO}`, ...links.map((l) => `${l.a}: ${l.url}`)].join("\n"),
    // Five equal columns, so they stay on one line on a phone.
    html: `<p style="margin:0;font-size:16px;line-height:1.6;font-weight:600">${HOW}</p><p style="margin:0 0 8px;font-size:14px;line-height:1.6;color:${GREY}">${HOW_TO}</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:340px;margin:0 0 24px;table-layout:fixed"><tr>${links
      .map(
        (l, i) =>
          `<td width="20%" align="center" style="padding:0"><a href="${esc(l.url)}" style="display:block;padding:8px 0;font-size:13px;line-height:1.4;color:${wordsIn(color)};text-decoration:none"><span aria-hidden="true" style="font-size:28px;line-height:1.3">${FACES[i]}</span><br><span style="text-decoration:underline">${l.a}</span></a></td>`,
      )
      .join("")}</tr></table>`,
  };
}

/** Words of theirs an email repeats: long ones end early, because the whole message is in the chat. */
const QUOTE_MAX = 280;

/** What a customer who left gets: the replies, the decision or that it closed, signed, then what they had asked. */
export function chatMail(
  o: Brand & {
    to: string;
    customer: string;
    site: string;
    title: string;
    /** What they last wrote, and when. */
    asked: string;
    askedAt: string;
    replies: { by: string; text: string; files: File[] }[];
    decision: string;
    reason: string;
    /** It is closed and they haven't said how it went, so this asks. */
    ask: boolean;
    /** Why this is sent when it isn't news: a reminder, or that it closed by itself. */
    lead?: { title: string; text: string };
    open: string;
    stop: string;
    replyTo: string;
    origin: string;
  },
): ChatMail {
  const by = o.replies.length ? and([...new Set(o.replies.map((m) => m.by || o.business))]) : "";
  const shipped = o.decision === "shipped";
  const declined = o.decision === "declined";
  const news = o.lead
    ? o.lead.text
    : shipped
      ? "What you asked for is ready. You can use it from today."
      : declined
        ? "We've decided not to do this for now."
        : o.replies.length
          ? ""
          : "We've closed this conversation.";
  const reason = declined ? o.reason : "";
  const how = o.ask ? question(o.open, o.color) : null;
  // After a close there may be nothing to answer.
  const [reply, answer] = how
    ? ["If you need anything else, reply to this email", "If you need anything else"]
    : ["Reply to this email", "To answer"];
  const why = `Sent because you wrote to ${o.business}`;
  const home = `${o.origin}/?ref=chat-email`;
  const asked = o.asked.length > QUOTE_MAX ? `${o.asked.slice(0, QUOTE_MAX).trimEnd()}…` : o.asked;

  const day = new Date(o.askedAt).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  const html = (s: string) => esc(s).replace(/\n/g, "<br>");
  // Each person's messages run on as one letter, signed once at its end.
  const signed = (name: string) => {
    const person = name && name !== o.business;
    return `<p style="margin:8px 0 28px;font-size:16px;line-height:1.5"><b style="font-weight:600">${esc(person ? name : o.business)}</b>${person ? `<br><span style="font-size:14px;color:${GREY}">${esc(o.business)}</span>` : ""}</p>`;
  };
  const body = [
    para(o.customer ? `Hello ${esc(o.customer)},` : "Hello,"),
    ...(news ? [para(esc(news)), ...(reason ? [para(html(reason))] : [])] : []),
    ...(news && !o.replies.length ? [signed("")] : []),
    ...o.replies.flatMap((m, i) => {
      const words = m.text || m.files.length ? html(m.text) : "Sent a photo";
      return [
        ...(words ? [para(words)] : []),
        ...m.files.map((f) =>
          isPdf(f)
            ? para(mailLink(f.url, f.name || "Attachment", wordsIn(o.color)))
            : `<img src="${esc(f.url)}" alt="Photo from ${esc(m.by || o.business)}" width="320" style="display:block;width:320px;max-width:100%;height:auto;border:0;border-radius:8px;margin:0 0 16px">`,
        ),
        ...(o.replies[i + 1]?.by === m.by ? [] : [signed(m.by)]),
      ];
    }),
    ...(asked
      ? [
          `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 28px"><tr><td style="padding:2px 0 2px 14px;border-left:3px solid ${o.color};font-size:14px;line-height:1.6;color:${GREY};word-break:break-word">You wrote on ${day}<br><span style="color:${INK}">${html(asked)}</span></td></tr></table>`,
        ]
      : []),
    ...(how ? [how.html] : []),
    para(
      o.replyTo
        ? `${reply}, or ${mailLink(o.open, "continue in the chat", wordsIn(o.color))}.`
        : `${answer}, ${mailLink(o.open, "continue in the chat", wordsIn(o.color))}. Replies to this email aren't read.`,
      "font-size:15px;",
    ),
  ].join("");
  return {
    to: o.to,
    replyTo: o.replyTo,
    fromName: o.business,
    // The same every time: Gmail starts a new thread when the subject changes.
    subject: `Re: ${o.title}`,
    lines: [
      ...[
        o.customer ? `Hello ${o.customer},` : "Hello,",
        ...(news ? [news] : []),
        ...(reason ? [reason] : []),
        ...(news && !o.replies.length ? [o.business] : []),
        ...o.replies.flatMap((m, i) => [
          m.text || (m.files.some(isPdf) ? "Sent a file" : "Sent a photo"),
          ...m.files.filter(isPdf).map((f) => `Attachment: ${f.url}`),
          ...(o.replies[i + 1]?.by === m.by
            ? []
            : [m.by && m.by !== o.business ? `${m.by}\n${o.business}` : o.business]),
        ]),
        ...(asked ? [`You wrote on ${day}: ${asked}`] : []),
        ...(how ? [how.text] : []),
        o.replyTo
          ? `${reply}, or continue in the chat: ${o.open}`
          : `${answer}, continue in the chat: ${o.open}\nReplies to this email aren't read.`,
      ].flatMap((s) => [s, ""]),
      "--",
      `${why}${o.site && ` on ${o.site}`}.`,
      `Stop these emails: ${o.stop}`,
      `Powered by Passalong: ${home}`,
    ],
    html: letter({
      ...o,
      title: o.lead
        ? o.lead.title
        : shipped
          ? "It is ready"
          : declined
            ? "About your request"
            : by
              ? `${by} replied`
              : "Your conversation is closed",
      body,
      foot: `${esc(why)}${o.site && ` on ${mailLink(`https://${o.site}`, o.site)}`}.<br>${mailLink(o.stop, "Stop these emails")} &middot; `,
      home,
    }),
    // The header takes only https, so a local server leaves it out.
    headers: {
      "Auto-Submitted": "auto-generated",
      ...(o.stop.startsWith("https://") && {
        "List-Unsubscribe": `<${o.stop}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      }),
    },
  };
}

/** The links in an email about `r`: back to the conversation, and the one that stops the emails. */
async function linksTo(
  env: ChatEnv,
  deps: Pick<ChatMailDeps, "rand" | "sha256" | "origin">,
  r: Paged & { id: string; project_id: string; url: string; site: string },
  at: string,
) {
  const [code, stop] = [deps.rand(40), deps.rand(40)];
  const hash = await deps.sha256(code);
  await env.DB.prepare(
    "INSERT INTO chat_link (hash, stop, request_id, project_id, created) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(hash, await deps.sha256(stop), r.id, r.project_id, at)
    .run();
  // Back to the page they wrote from. After the #, so the code never reaches a server's logs.
  const wrote = onSite(r.url, r.site);
  const page = new URL(wrote ? r.url : pageOf(r, deps.origin) || `https://${r.site}/`);
  page.search = "";
  page.hash = `website-chat=${code}`;
  return {
    open: page.href,
    stop: `${deps.origin}/v1/chat/stop/${stop}`,
    /** The website they wrote from, "" when it was the chat's own page here. */
    site: wrote ? r.site : r.domain_live ? r.domain : "",
    /** For an email that never went. */
    undo: () => env.DB.prepare("DELETE FROM chat_link WHERE hash = ?").bind(hash),
  };
}

/** The close an email sent now asks about, marked so no other email does. Null when there is none. */
const claimClose = (env: ChatEnv, request: string, at: string) =>
  env.DB.prepare(
    `UPDATE request_close SET mailed = ?
      WHERE id = (SELECT id FROM close_to_ask WHERE request_id = ?) RETURNING id, quiet`,
  )
    .bind(at, request)
    .first<{ id: number; quiet: number }>();
const markClose = (env: ChatEnv, close: number, mailed: "" | "held") =>
  env.DB.prepare("UPDATE request_close SET mailed = ? WHERE id = ?").bind(mailed, close);

/**
 * The same question, for an email from the project's own address (customer-email.ts). Null when there
 * is nothing to ask about. `undo` is for an email that did not go: "" asks again next time.
 */
export async function askByEmail(
  env: ChatEnv,
  deps: Pick<ChatMailDeps, "rand" | "sha256" | "origin">,
  request: string,
  at: string,
) {
  const r = await env.DB.prepare(
    `SELECT r.id, r.project_id, r.url, w.site, w.color, w.slug, w.domain, w.domain_live
       FROM request r ${IN_CHAT} WHERE r.id = ?`,
  )
    .bind(request)
    .first<Paged & { id: string; project_id: string; url: string; site: string; color: string }>();
  const close = r && (await claimClose(env, request, at));
  if (!close) return null;
  const links = await linksTo(env, deps, r, at);
  return {
    ...question(links.open, r.color),
    undo: (mailed: "" | "held") => env.DB.batch([links.undo(), markClose(env, close.id, mailed)]),
  };
}

/** Where a reply to an email about `r` goes: one address for the whole conversation, so an old email still works. */
async function repliesTo(
  env: ChatEnv,
  deps: Pick<ChatMailDeps, "rand" | "inbox">,
  r: { id: string; reply_token: string },
): Promise<string> {
  if (!deps.inbox) return "";
  const token = r.reply_token || deps.rand(24);
  if (!r.reply_token)
    await env.DB.prepare("UPDATE request SET reply_token = ? WHERE id = ?").bind(token, r.id).run();
  return `chat+${token}@${deps.inbox}`;
}

const CLOSED_ITSELF = {
  title: "Your conversation is closed",
  text: "We haven't heard back from you, so we've closed this conversation. You can open it again any time.",
};

/**
 * Email customers what they have not seen: the team's replies, shipped or declined, and that it
 * closed. The first email after a close asks how it went. Read from the conversations rather than
 * queued, so nothing that writes a reply can forget to. A project that emails from its own address
 * does it there instead (customer-email.ts).
 */
export async function emailVisitors(
  env: ChatEnv,
  deps: ChatMailDeps,
  at = Date.now(),
): Promise<number> {
  const before = (ms: number) => new Date(at - ms).toISOString();
  const quiet = await timeOf(env, "reply");
  const { results } = await env.DB.prepare(
    `WITH news AS (
       SELECT request_id, created AS at FROM request_message
        WHERE author = 'team' AND mailed = '' AND created > ?1
       UNION ALL
       SELECT r.id, t.decided_at FROM request r JOIN topic t ON t.id = r.topic_id
        WHERE r.chat <> '' AND t.status IN ('shipped', 'declined') AND t.decided_at > ?1
          AND r.mailed_status <> t.status
       UNION ALL
       SELECT request_id, at FROM close_to_ask WHERE answered AND at > ?1)
     SELECT r.id, r.project_id, r.text, r.created, r.url, r.from_name, r.from_email, r.chat_read, r.chat_mailed, r.reply_token, r.mail_ids,
            t.status, t.reason, t.decided_at, w.name, w.site, w.color, w.look, w.slug, w.domain, w.domain_live,
            MIN(n.at) AS since, MAX(n.at) AS latest
       FROM news n JOIN request r ON r.id = n.request_id JOIN topic t ON t.id = r.topic_id
       JOIN project p ON p.id = r.project_id ${IN_CHAT}
      WHERE r.chat <> '' AND r.from_email <> '' AND r.mail_stopped = ''
        AND n.at > MAX(r.chat_read, r.chat_mailed)
        AND ${CONFIRMED} AND NOT ${OWN_ADDRESS}
        AND (SELECT COUNT(*) FROM chat_link l WHERE l.project_id = p.id AND l.created >= ?4) < ${EMAILS_A_DAY}
      GROUP BY r.id HAVING latest <= ?2 OR since <= ?3
      ORDER BY since LIMIT 50`,
  )
    .bind(before(STALE_MS), before(quiet), before(LONGEST * quiet), before(0).slice(0, 10))
    .all<{
      id: string;
      project_id: string;
      text: string;
      created: string;
      url: string;
      from_name: string;
      from_email: string;
      chat_read: string;
      chat_mailed: string;
      reply_token: string;
      mail_ids: string;
      status: string;
      reason: string;
      decided_at: string;
      name: string;
      site: string;
      color: string;
      look: string;
      slug: string;
      domain: string;
      domain_live: string;
      latest: string;
    }>();
  let sent = 0;
  for (const r of results) {
    // Claimed first, and not if they came back since, so two runs never both send it.
    const { meta } = await env.DB.prepare(
      "UPDATE request SET chat_mailed = ? WHERE id = ? AND chat_mailed = ? AND chat_read = ?",
    )
      .bind(r.latest, r.id, r.chat_mailed, r.chat_read)
      .run();
    if (!meta.changes) continue;
    const from = [r.chat_read, r.chat_mailed].sort()[1]!;
    const { results: replies } = await env.DB.prepare(
      `SELECT m.text, m.files, m.created, COALESCE(NULLIF(a.name, ''), a.handle, '') AS by
         FROM request_message m LEFT JOIN account a ON a.id = m.account_id
        WHERE m.request_id = ? AND m.author = 'team' AND m.created > ? AND m.created <= ?
        ORDER BY m.created, m.rowid`,
    )
      .bind(r.id, from, r.latest)
      .all<{ text: string; files: string; created: string; by: string }>();
    const decision =
      r.decided_at > from && ["shipped", "declined"].includes(r.status) ? r.status : "";
    const close = await claimClose(env, r.id, before(0));
    // It had only closed, and since then they rated it or it was opened again.
    if (!replies.length && !decision && !close) continue;
    // What the first of them answers; the request itself when they wrote nothing since.
    const asked = await env.DB.prepare(
      `SELECT text, created FROM request_message WHERE request_id = ? AND author = 'requester' AND text <> ''
          AND created <= ? ORDER BY created DESC, rowid DESC LIMIT 1`,
    )
      .bind(r.id, replies[0]?.created ?? r.latest)
      .first<{ text: string; created: string }>();
    const wroteLast = (replies.length && asked) || r;
    const links = await linksTo(env, deps, r, before(0));
    const replyTo = await repliesTo(env, deps, r);
    const mail = chatMail({
      to: r.from_email,
      customer: first(r.from_name),
      site: links.site,
      ...brandOf(r, deps.origin),
      title: deps.titleFrom(r.text),
      asked: wroteLast.text,
      askedAt: wroteLast.created,
      replies: replies.map((m) => ({
        by: signer(r, m.by),
        text: m.text,
        files: filesOf(m.files),
      })),
      decision,
      reason: r.reason,
      ask: Boolean(close),
      ...(close?.quiet && !replies.length && !decision && { lead: CLOSED_ITSELF }),
      open: links.open,
      stop: links.stop,
      replyTo,
      origin: deps.origin,
    });
    // shortcut: the last five, so the header stays well inside a mail service's length limit.
    Object.assign(mail.headers, deps.threadHeaders(JSON.parse(r.mail_ids).slice(-5)));
    const { failed, id } = await deps.send(mail);
    if (!failed) {
      await joinThread(env, r.id, id);
      sent++;
      continue;
    }
    const undo = [links.undo()];
    // Refused for good. Anything else is ours or passing, and is tried again next minute.
    if (failed === "E_RECIPIENT_SUPPRESSED" || failed === "E_VALIDATION_ERROR")
      undo.push(
        env.DB.prepare(
          "UPDATE request SET mail_stopped = 'Their address does not accept our emails.' WHERE id = ?",
        ).bind(r.id),
      );
    else {
      if (close) undo.push(markClose(env, close.id, failed === "HELD" ? "held" : ""));
      // Stopped by us (allowMail) is final too, but not sent: the thread must not say it was.
      if (failed === "HELD")
        undo.push(
          env.DB.prepare(
            `UPDATE request_message SET mailed = 'held'
              WHERE request_id = ? AND author = 'team' AND created > ? AND created <= ?`,
          ).bind(r.id, from, r.latest),
          ...(r.decided_at > from
            ? [
                env.DB.prepare("UPDATE request SET mailed_status = ? WHERE id = ?").bind(
                  r.status,
                  r.id,
                ),
              ]
            : []),
        );
      undo.push(
        env.DB.prepare("UPDATE request SET chat_mailed = ? WHERE id = ?").bind(r.chat_mailed, r.id),
      );
    }
    await env.DB.batch(undo);
  }
  return sent;
}

/**
 * Remind customers who haven't answered: once when they haven't opened the reply, and once more to
 * say when the conversation closes (the `quiet_request` view says who and when; closeQuiet in
 * requests.ts closes them). A project that emails from its own address does it there instead.
 */
export async function remindVisitors(
  env: ChatEnv,
  deps: ChatMailDeps,
  time = Date.now(),
): Promise<number> {
  const at = new Date(time).toISOString();
  const { results } = await env.DB.prepare(
    `SELECT r.id, r.project_id, r.text, r.created, r.url, r.from_name, r.from_email, r.chat_read, r.reply_token, r.mail_ids,
            r.reminded, r.reminders, q.said, q.closes_at, q.last_at <= ?1 AS last,
            w.name, w.site, w.color, w.look, w.slug, w.domain, w.domain_live
       FROM quiet_request q JOIN request r ON r.id = q.request_id JOIN project p ON p.id = r.project_id ${IN_CHAT}
      WHERE q.due_at <> '' AND q.due_at <= ?1 AND q.closes_at > ?1
        AND r.from_email <> '' AND r.mail_stopped = '' AND ${CONFIRMED} AND NOT ${OWN_ADDRESS}
        AND (SELECT COUNT(*) FROM chat_link l WHERE l.project_id = p.id AND l.created >= ?2) < ${EMAILS_A_DAY}
      ORDER BY q.due_at LIMIT 50`,
  )
    .bind(at, at.slice(0, 10))
    .all<
      Paged & {
        id: string;
        project_id: string;
        text: string;
        created: string;
        url: string;
        from_name: string;
        from_email: string;
        chat_read: string;
        reply_token: string;
        mail_ids: string;
        reminded: string;
        reminders: number;
        said: string;
        closes_at: string;
        last: number;
        name: string;
        site: string;
        color: string;
        look: string;
      }
    >();
  let sent = 0;
  for (const r of results) {
    // Claimed first, and not if they answered or came back since.
    const { meta } = await env.DB.prepare(
      `UPDATE request SET reminded = ?, reminders = ?
        WHERE id = ? AND reminded = ? AND chat_read = ? AND state = 'waiting'`,
    )
      .bind(at, r.last ? 2 : 1, r.id, r.reminded, r.chat_read)
      .run();
    if (!meta.changes) continue;
    const asked =
      (await env.DB.prepare(
        `SELECT text, created FROM request_message WHERE request_id = ? AND author = 'requester'
            AND text <> '' ORDER BY created DESC, rowid DESC LIMIT 1`,
      )
        .bind(r.id)
        .first<{ text: string; created: string }>()) ?? r;
    // What they have not answered: the last few things said since they wrote.
    const { results: replies } = await env.DB.prepare(
      `SELECT * FROM (SELECT m.text, m.files, m.created, m.rowid AS n, COALESCE(NULLIF(a.name, ''), a.handle, '') AS by
         FROM request_message m LEFT JOIN account a ON a.id = m.account_id
        WHERE m.request_id = ?1 AND m.author = 'team' AND m.created > COALESCE(
            (SELECT MAX(x.created) FROM request_message x WHERE x.request_id = ?1 AND x.author = 'requester'), '')
        ORDER BY m.created DESC, m.rowid DESC LIMIT 3) ORDER BY created, n`,
    )
      .bind(r.id)
      .all<{ text: string; files: string; by: string }>();
    const links = await linksTo(env, deps, r, at);
    const mail = chatMail({
      to: r.from_email,
      customer: first(r.from_name),
      site: links.site,
      ...brandOf(r, deps.origin),
      title: deps.titleFrom(r.text),
      asked: asked.text,
      askedAt: asked.created,
      replies: replies.map((m) => ({
        by: signer(r, m.by),
        text: m.text,
        files: filesOf(m.files),
      })),
      decision: "",
      reason: "",
      ask: false,
      lead: reminder(Boolean(r.last), r.closes_at, time),
      open: links.open,
      stop: links.stop,
      replyTo: await repliesTo(env, deps, r),
      origin: deps.origin,
    });
    Object.assign(mail.headers, deps.threadHeaders(JSON.parse(r.mail_ids).slice(-5)));
    const { failed, id } = await deps.send(mail);
    if (!failed) {
      await joinThread(env, r.id, id);
      sent++;
      continue;
    }
    const undo = [links.undo()];
    if (failed === "E_RECIPIENT_SUPPRESSED" || failed === "E_VALIDATION_ERROR")
      undo.push(
        env.DB.prepare(
          "UPDATE request SET mail_stopped = 'Their address does not accept our emails.' WHERE id = ?",
        ).bind(r.id),
      );
    // Stopped by us is final. Anything else is tried again next minute.
    else if (failed !== "HELD")
      undo.push(
        env.DB.prepare(
          "UPDATE request SET reminded = ?, reminders = ? WHERE id = ? AND reminded = ?",
        ).bind(r.reminded, r.reminders, r.id, at),
      );
    await env.DB.batch(undo);
  }
  return sent;
}
/** The day, and the time as well when it is less than a day away. customer-email.ts says it the same. */
const closingOn = (closes: string, time: number) =>
  new Date(closes).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" }) +
  (Date.parse(closes) - time < 24 * 3600_000 ? ` at ${closes.slice(11, 16)} UTC` : "");
/** What a reminder says above the reply. customer-email.ts says the same. */
const reminder = (last: boolean, closes: string, time: number) =>
  last
    ? {
        title: "Do you still need help?",
        text: `We haven't heard back from you. If you don't need anything else, there's nothing to do: this conversation closes on ${closingOn(closes, time)}.`,
      }
    : {
        title: "A reminder of our reply",
        text: "You may have missed our reply, so here it is again.",
      };

// ---- emailing the team about a customer nobody has read, from the same tick ----------------------

/** A wait older than this is not news: the feed and Needs you have it. */
const WAIT_STALE_MS = 24 * 3600_000;
/** Conversations per product, so a flood of chats cannot fill the team's inboxes. */
export const WAITS_A_DAY = 50;

/** Messages the email shows; the rest are counted, because the whole of it is in the chat. */
const WAIT_SHOWN = 5;

export type TeamMail = { to: string; subject: string; lines: string[]; html: string };

/** Passalong's own template and its parts, handed in so the tests can run this file without siblings. */
export type MailKit = Pick<
  typeof import("./mail-html.js"),
  "shell" | "button" | "faces" | "p" | "quote" | "footnote" | "footLink"
>;

/** What the team gets: the customer's own words and when they wrote them, who they are, one button. */
export function waitingMail(o: {
  to: string;
  business: string;
  /** They wrote in the business's own app, not a website chat. */
  app: boolean;
  customer: string;
  /** Their email address and the page they wrote from, "" for none. */
  email: string;
  page: string;
  minutes: number;
  said: { at: string; text: string }[];
  open: string;
  origin: string;
  /** For an address the project chose: the link that stops these. "" for somebody on the team. */
  stop: string;
  kit: MailKit;
}): TeamMail {
  const { kit } = o;
  const who = o.customer || "A customer";
  const [n, unit] = o.minutes < 60 ? [o.minutes, "minute"] : [Math.floor(o.minutes / 60), "hour"];
  const waited = `${who} has waited ${n} ${unit}${n === 1 ? "" : "s"} for an answer`;
  const said = o.said.slice(0, WAIT_SHOWN).map((m) => ({
    time: `${m.at.slice(11, 16)} UTC`,
    text:
      (m.text.length > 600 ? `${m.text.slice(0, 600).trimEnd()}…` : m.text) ||
      (o.app ? "Sent a file" : "Sent a photo"),
  }));
  const more = o.said.length - said.length;
  const rest = more ? `And ${more} more in ${o.app ? "Passalong" : "the chat"}.` : "";
  const place = o.app ? `${o.business} app` : `${o.business} chat`;
  const about = [o.email, o.page && `writing from ${o.page}`].filter(Boolean).join(", ");
  const answer = `Answer ${first(o.customer) || "them"}`;
  const why = o.stop
    ? `Sent because ${o.business} chose this address for its customer alerts. Answering opens Passalong, for people on its team.`
    : `Sent because nobody on your team has read this ${o.app ? "request" : "chat"}.`;
  const off = o.stop || `${o.origin}/hub/settings/notifications`;
  const opening = said[0]!.text.replace(/\s+/g, " ");
  return {
    to: o.to,
    subject: `${who}: ${opening.length > 70 ? `${opening.slice(0, 70).trimEnd()}…` : opening}`,
    lines: [
      `${waited} in the ${place}.`,
      "",
      ...said.flatMap((m) => [m.text, m.time, ""]),
      ...(rest ? [rest, ""] : []),
      `${answer}: ${o.open}`,
      "",
      ...(about ? [about, ""] : []),
      "--",
      why,
      `Turn these emails off: ${off}`,
    ],
    html: kit.shell({
      origin: o.origin,
      preview: opening,
      eyebrow: place,
      heading: waited,
      panel: "needs",
      body: [
        kit.faces([o.customer]),
        ...said.map((m) => kit.quote(m.text, { by: m.time, needs: true })),
        ...(rest ? [kit.p(rest, GREY)] : []),
        kit.button(answer, o.open),
        ...(about ? [kit.p(esc(about), GREY)] : []),
      ],
      foot: [
        kit.footnote(esc(why)),
        kit.footnote(`${kit.footLink("Turn these emails off", off)}.`),
      ],
    }),
  };
}

// ---- the addresses a project chose for those emails ----------------------------------------------

/** Per project. */
export const ALERTS_MAX = 5;
/** New addresses one person can add in a day, and confirmation emails one address is ever sent: they go to strangers. */
export const ALERTS_A_DAY = 10;
const ASKS_MAX = 5;
/** Between two confirmation emails to one address. */
const ASK_AGAIN_MS = 5 * 60_000;
/** How long the link in one confirms the address. The one that stops the alerts always works. */
const ASK_MS = 7 * 24 * 3600_000;
/** How long an address taken off is remembered, for the limits above. */
const REMOVED_MS = 30 * 24 * 3600_000;

type Alert = {
  project_id: string;
  email: string;
  code: string;
  asked: string;
  asks: number;
  confirmed: string;
  stopped: string;
  removed: string;
};

const alertLink = (origin: string, code: string) => `${origin}/v1/chat/alerts/${code}`;

/** What an address is asked before it is sent any customer's words. */
export function alertAskMail(o: {
  to: string;
  by: string;
  project: string;
  open: string;
  origin: string;
  kit: MailKit;
}): TeamMail {
  const { kit } = o;
  const title = `Get customer alerts for ${o.project}?`;
  const asked = `${o.by} chose this address for customer alerts from ${o.project}.`;
  const what =
    "When a customer waits and nobody has read their message, it is emailed here with their name and email address.";
  const not = "If you weren't expecting this, ignore it. Nothing is sent until you confirm.";
  return {
    to: o.to,
    subject: title,
    lines: [asked, "", what, "", `Confirm this address: ${o.open}`, "", "--", not],
    html: kit.shell({
      origin: o.origin,
      preview: asked,
      heading: title,
      body: [kit.p(esc(asked)), kit.p(what), kit.button("Confirm this address", o.open)],
      foot: [kit.footnote(not)],
    }),
  };
}

/** Who on the project's team is emailed: at an address they confirmed, unless they turned it off in Settings. */
const teamMailed = async (db: Db, project: { team_id: string; created_by: string }) =>
  (
    await db
      .prepare(
        `SELECT a.id, a.email FROM account a
          WHERE a.email <> '' AND a.email_verified <> '' AND a.suspended_at = ''
            AND instr(',' || a.notify_off || ',', ',requests:email,') = 0
            AND instr(',' || a.notify_off || ',', ',requests:feed,') = 0
            AND CASE WHEN ?1 = '' THEN a.id = ?2
                     ELSE a.id IN (SELECT account_id FROM membership WHERE team_id = ?1) END`,
      )
      .bind(project.team_id, project.created_by)
      .all<{ id: string; email: string }>()
  ).results;

/**
 * Email the team about each customer who has waited the `alert` time with nobody reading or answering,
 * in a website chat or on a request from the business's own app: once a wait, however much they write, and again only after somebody has read it. Told are the addresses
 * the project chose, once confirmed. Without one that can be reached, it is whoever decided on the
 * request, or everyone when nobody has or that person cannot be emailed.
 */
export async function emailTeams(
  env: ChatEnv,
  deps: {
    origin: string;
    kit: MailKit;
    send(m: TeamMail): Promise<{ failed: string }>;
  },
  at = Date.now(),
): Promise<number> {
  const before = (ms: number) => new Date(at - ms).toISOString();
  const { results } = await env.DB.prepare(
    `WITH said AS (
       SELECT id AS request_id, created AS at, text FROM request WHERE created > ?1
       UNION ALL
       SELECT request_id, created, text FROM request_message WHERE author = 'requester' AND created > ?1)
     SELECT r.id, r.project_id, r.topic_id, r.from_name, r.from_email, r.url, r.team_mailed, r.chat = '' AS app,
            COALESCE(w.name, p.title) AS name, COALESCE(w.site, '') AS site, t.decided_by, p.team_id, p.created_by,
            MIN(s.at) AS since, json_group_array(json_array(s.at, s.text)) AS texts
       FROM said s JOIN request r ON r.id = s.request_id JOIN topic t ON t.id = r.topic_id
       JOIN project p ON p.id = r.project_id
       LEFT JOIN conversation_chat v ON v.request_id = r.id
       LEFT JOIN website_chat w ON w.public_id = v.chat_id
      WHERE (r.chat = '' OR w.public_id IS NOT NULL) AND r.state <> 'resolved' AND s.at > r.team_read AND s.at > t.decided_at
        AND COALESCE(NULLIF(t.kind, ''), NULLIF(r.type, ''), r.kind) <> 'junk'
        AND NOT EXISTS (SELECT 1 FROM request_message m
                         WHERE m.request_id = r.id AND m.author = 'team' AND m.created >= s.at)
        AND (SELECT COUNT(*) FROM request d WHERE d.project_id = p.id AND d.team_mailed >= ?3) < ${WAITS_A_DAY}
      GROUP BY r.id HAVING since <= ?2 AND since > r.team_mailed
      ORDER BY since LIMIT 50`,
  )
    .bind(before(WAIT_STALE_MS), before(await timeOf(env, "alert")), before(0).slice(0, 10))
    .all<{
      id: string;
      project_id: string;
      topic_id: string;
      from_name: string;
      from_email: string;
      url: string;
      team_mailed: string;
      app: number;
      name: string;
      site: string;
      decided_by: string;
      team_id: string;
      created_by: string;
      since: string;
      texts: string;
    }>();
  let sent = 0;
  for (const r of results) {
    const team = await teamMailed(env.DB, r);
    const decider = team.filter((a) => a.id === r.decided_by);
    const people = (decider.length ? decider : team).map((a) => ({ email: a.email, code: "" }));
    const { results: chosen } = await env.DB.prepare(
      `SELECT email, code FROM chat_alert
        WHERE project_id = ? AND confirmed <> '' AND stopped = '' AND removed = ''`,
    )
      .bind(r.project_id)
      .all<{ email: string; code: string }>();
    // The team is next, for when none of the chosen addresses can be reached: a customer must not be missed.
    const turns = [chosen, people].filter((to) => to.length);
    if (!turns.length) continue;
    // Claimed first, so two runs never both send it.
    const { meta } = await env.DB.prepare(
      "UPDATE request SET team_mailed = ? WHERE id = ? AND team_mailed = ?",
    )
      .bind(before(0), r.id, r.team_mailed)
      .run();
    if (!meta.changes) continue;
    const said = (JSON.parse(r.texts) as [string, string][])
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([when, text]) => ({ at: when, text }));
    // Theirs to say, so only a page of the business's own website is repeated.
    const from = r.site && onSite(r.url, r.site) ? new URL(r.url) : null;
    let went = false;
    let again = false;
    for (const to of turns) {
      for (const { email, code } of to) {
        const { failed } = await deps.send(
          waitingMail({
            to: email,
            business: r.name,
            app: Boolean(r.app),
            customer: r.from_name.replace(/\s+/g, " ").trim(),
            email: r.from_email,
            page: from ? `${from.host}${from.pathname.replace(/\/$/, "")}`.slice(0, 120) : "",
            minutes: Math.floor((at - Date.parse(r.since)) / 60_000),
            said,
            open: `${deps.origin}/hub/inbox?id=${r.topic_id}&who=${r.id}`,
            origin: deps.origin,
            stop: code && alertLink(deps.origin, code),
            kit: deps.kit,
          }),
        );
        if (!failed) went = true;
        else if (!["HELD", "E_RECIPIENT_SUPPRESSED", "E_VALIDATION_ERROR"].includes(failed))
          again = true;
      }
      if (went || again) break;
    }
    if (went) sent++;
    else if (again)
      await env.DB.prepare("UPDATE request SET team_mailed = ? WHERE id = ?")
        .bind(r.team_mailed, r.id)
        .run();
  }
  return sent;
}

// ---- a customer answering that email ------------------------------------------------------------

/**
 * Remember an email in this conversation, so the next one lands in the same thread. A customer's
 * mail app writes its own Message-ID, and one that is not well formed would get our email refused.
 */
async function joinThread(env: ChatEnv, request: string, messageId: string) {
  if (!/^<?[\w.+=$-]+@[\w.-]+>?$/.test(messageId) || messageId.length > 200) return;
  await env.DB.prepare(
    "UPDATE request SET mail_ids = json_insert(mail_ids, '$[#]', ?) WHERE id = ?",
  )
    .bind(messageId.replace(/^<|>$/g, ""), request)
    .run();
}

/** The conversation an address belongs to (`replyTo` above), or "" when it is not one. */
export function conversationAt(to: string, inbox: string): string {
  const m = /^chat\+([a-z0-9]{24})@([^@\s]+)$/.exec(to.trim().toLowerCase());
  return m && inbox && m[2] === inbox ? m[1]! : "";
}

/** A picture this small set in the text is a signature's logo, not a photo somebody sent. */
const LOGO_MAX = 30 * 1024;

export type EmailedReply = {
  id: string;
  sender: string;
  automated: boolean;
  /** Without the thread quoted beneath it. */
  text: string;
  files: { name: string; type: string; bytes: Uint8Array; inline: boolean }[];
};

/**
 * An email to a conversation's address, onto the conversation. Only the address the customer gave
 * may write: anyone the email was forwarded to has the address too. Somebody refused is told, once a
 * day for each conversation, because their words are going nowhere. `mail` is null when it was too
 * big to read. The answer is what happened, for the log.
 */
export async function takeEmail(
  env: ChatEnv,
  deps: Pick<ChatMailDeps, "rand" | "origin" | "send"> & {
    write(request: string, m: { text: string; files: File[]; sender: string }): Promise<unknown>;
  },
  token: string,
  from: string,
  mail: EmailedReply | null,
): Promise<string> {
  if (mail?.automated) return "written by a machine";
  const r = await env.DB.prepare(
    `SELECT r.id, r.project_id, r.from_email, w.name, w.site, w.color, w.look, w.slug, w.domain,
            w.domain_live
       FROM request r ${IN_CHAT}
      WHERE r.reply_token = ? AND r.chat <> ''`,
  )
    .bind(token)
    .first<{
      id: string;
      project_id: string;
      from_email: string;
      name: string;
      site: string;
      color: string;
      look: string;
      slug: string;
      domain: string;
      domain_live: string;
    }>();
  if (!r) return "no such conversation";
  const theirs = mail?.sender === r.from_email.trim().toLowerCase();
  if (!mail || !theirs) {
    // Written as itself, never a SHA-256, so no code in a link can match it (chat_link.hash).
    const once = `refused:${r.id}:${now().slice(0, 10)}`;
    const { meta } = await env.DB.prepare(
      `INSERT OR IGNORE INTO chat_link (hash, stop, request_id, project_id, created)
       SELECT ?1, ?1, ?2, ?3, ?4 WHERE
         (SELECT COUNT(*) FROM chat_link WHERE project_id = ?3 AND created >= ?5) < ${EMAILS_A_DAY}`,
    )
      .bind(once, r.id, r.project_id, now(), now().slice(0, 10))
      .run();
    if (meta.changes)
      await deps.send(
        refusedMail({
          to: mail?.sender || from,
          ...brandOf(r, deps.origin),
          why: mail
            ? "it came from a different email address than the one used in the chat. Send it from that address"
            : "it is too large. Send it again with smaller photos",
          open: pageOf(r, deps.origin) || `https://${r.site}/`,
          origin: deps.origin,
        }),
      );
    return mail ? "not the customer's address" : "too big";
  }
  const sender = mail.id && `mail:${mail.id}`.slice(0, 200);
  const had =
    sender &&
    (await env.DB.prepare("SELECT 1 FROM request_message WHERE request_id = ? AND sender_id = ?")
      .bind(r.id, sender)
      .first());
  if (had) return "already here";
  await joinThread(env, r.id, mail.id);

  const count = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM chat_photo WHERE project_id = ? AND created >= ? AND chat <> '${LOOKS}'`,
  )
    .bind(r.project_id, now().slice(0, 10))
    .first<{ n: number }>();
  const room = Math.min(PHOTOS_A_MESSAGE, PHOTOS_A_DAY - (count?.n ?? 0));
  const files: File[] = [];
  const left: string[] = [];
  for (const f of mail.files) {
    const size = f.bytes.byteLength;
    if (!size || (f.inline && size < LOGO_MAX)) continue;
    if (!env.SHOTS || !EXT[f.type] || size > PHOTO_MAX || files.length >= room) {
      left.push(f.name || "a file");
      continue;
    }
    const id = deps.rand(28);
    await env.SHOTS.put(photoKey(id, f.type), f.bytes, { httpMetadata: { contentType: f.type } });
    await env.DB.prepare(
      "INSERT INTO chat_photo (id, project_id, chat, request_id, name, type, bytes, created) VALUES (?, ?, 'mail', ?, ?, ?, ?, ?)",
    )
      .bind(id, r.project_id, r.id, f.name, f.type, size, now())
      .run();
    files.push({ url: `${deps.origin}/v1/chat/photos/${id}`, name: f.name });
  }
  const text = [
    mail.text,
    left.length
      ? `Not kept from this email: ${left.join(", ")}. The chat takes photos up to 5 MB.`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  if (!text && !files.length) return "nothing written";
  await deps.write(r.id, { text, files, sender });
  return "a customer's reply";
}

function refusedMail(
  o: Brand & { to: string; why: string; open: string; origin: string },
): ChatMail {
  const said = `Your email to ${o.business} did not reach them, because ${o.why}, or write in the chat.`;
  const home = `${o.origin}/?ref=chat-email`;
  return {
    to: o.to,
    replyTo: "",
    fromName: o.business,
    subject: `Your email to ${o.business} was not delivered`,
    lines: [
      "Hello,",
      "",
      said,
      "",
      `Open the chat: ${o.open}`,
      "",
      "--",
      `Powered by Passalong: ${home}`,
    ],
    html: letter({
      ...o,
      title: "Your email was not delivered",
      body:
        para("Hello,") +
        para(esc(said)) +
        para(mailLink(o.open, "Open the chat", wordsIn(o.color))),
      foot: "",
      home,
    }),
    headers: { "Auto-Submitted": "auto-replied" },
  };
}

/** Links from emails too old to open anything or stop anything, and alert addresses taken off long ago. */
export async function sweepLinks(env: ChatEnv, at = Date.now()) {
  const before = (ms: number) => new Date(at - ms).toISOString();
  await env.DB.prepare("DELETE FROM chat_alert WHERE removed <> '' AND removed < ?")
    .bind(before(REMOVED_MS))
    .run();
  return env.DB.prepare("DELETE FROM chat_link WHERE created < ?")
    .bind(before(2 * LINK_MS))
    .run();
}

export function chatRoutes(deps: ChatDeps) {
  const app = new Hono<Context>();
  const BASE = "/v1/chat/:chat";

  // ---- the website's door -----------------------------------------------------------------------

  // Before the routes below it, which would read "photos" as a chat. The id is the secret.
  app.get("/v1/chat/photos/:id", async (c) => {
    const id = c.req.param("id").replace(/\.pdf$/, "");
    const p =
      await c.env.DB.prepare(`SELECT type, name FROM chat_photo WHERE id = ? AND (request_id = ''
         OR EXISTS (SELECT 1 FROM request r WHERE r.id = chat_photo.request_id))`)
        .bind(id)
        .first<{ type: string; name: string }>();
    const object = p && (await c.env.SHOTS?.get(photoKey(id, p.type)));
    if (!object) return c.notFound();
    return new Response(object.body, {
      headers: {
        "content-type": p.type,
        // Saved rather than opened: the sandbox below stops a browser's PDF viewer.
        ...(p.type === PDF && {
          "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(p.name || "file.pdf").replace(/['()*]/g, (x) => `%${x.charCodeAt(0).toString(16)}`)}`,
        }),
        "cache-control": "private, max-age=31536000, immutable",
        "content-security-policy": "default-src 'none'; sandbox",
        "x-content-type-options": "nosniff",
        "x-robots-tag": "noindex",
      },
    });
  });

  // The link that stops the emails. Opening it only asks, because mail scanners open every link; a
  // mail app's own Unsubscribe button posts to it (RFC 8058). It says yes to a link already used.
  const STOP = "/v1/chat/stop/:code";
  const stopping = async (c: C) => {
    if (!(await allowed(c.env.CHAT_LIMIT, `stop:${c.req.header("cf-connecting-ip") || ""}`)))
      return null;
    return c.env.DB.prepare(
      `SELECT r.project_id, r.from_email, COALESCE(w.name, p.title) AS name FROM chat_link l
         JOIN request r ON r.id = l.request_id JOIN project p ON p.id = r.project_id
         LEFT JOIN conversation_chat v ON v.request_id = r.id
         LEFT JOIN website_chat w ON w.public_id = v.chat_id WHERE l.stop = ?`,
    )
      .bind(await deps.sha256(c.req.param("code") || ""))
      .first<{ project_id: string; from_email: string; name: string }>();
  };
  const page = (c: C, title: string, more: string, status: 200 | 404 = 200) =>
    c.html(
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 system-ui,sans-serif;color:#1b1f33;background:#f3f4f8}main{box-sizing:border-box;width:min(100%,26rem);padding:32px;background:#fff;border-radius:20px}h1{margin:0 0 8px;font-size:22px;line-height:1.25}p{margin:0;color:#5b6075}button{margin-top:24px;padding:12px 20px;border:0;border-radius:12px;font:inherit;font-weight:600;color:#fff;background:#1b1f33;cursor:pointer}</style></head><body><main><h1>${title}</h1>${more}</main></body></html>`,
      status,
      {
        "cache-control": "no-store",
        "content-security-policy":
          "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
        "referrer-policy": "no-referrer",
        "x-robots-tag": "noindex",
      },
    );
  const GONE = [
    "This link has expired",
    "<p>Use the link in the newest email you have.</p>",
  ] as const;
  app.get(STOP, async (c) => {
    const l = await stopping(c);
    if (!l) return page(c, ...GONE);
    return page(
      c,
      `Stop emails from ${esc(l.name)}?`,
      `<p>We won't email ${esc(l.from_email)} about replies any more. You can still read them in the chat.</p><form method="post"><button>Stop emails</button></form>`,
    );
  });
  app.post(STOP, async (c) => {
    const l = await stopping(c);
    if (!l) return page(c, ...GONE);
    await c.env.DB.prepare(
      `UPDATE request SET mail_stopped = 'They stopped these emails.'
        WHERE project_id = ? AND from_email = ? COLLATE NOCASE AND chat <> '' AND mail_stopped = ''`,
    )
      .bind(l.project_id, l.from_email)
      .run();
    return page(
      c,
      "Emails stopped",
      `<p>${esc(l.name)} won't email you about these conversations.</p>`,
    );
  });

  // An address chosen for customer alerts says yes here, and later stops them or has them back. Opening it
  // changes nothing: mail scanners open every link.
  const ALERT = "/v1/chat/alerts/:code";
  const alerting = (c: C) =>
    c.env.DB.prepare(
      `SELECT a.*, p.title FROM chat_alert a JOIN project p ON p.id = a.project_id
        WHERE a.code = ?1 AND a.removed = '' AND (a.confirmed <> '' OR a.asked > ?2)`,
    )
      .bind(c.req.param("code") || "", new Date(Date.now() - ASK_MS).toISOString())
      .first<Alert & { title: string }>();
  app.get(ALERT, async (c) => {
    const a = await alerting(c);
    if (!a) return page(c, ...GONE);
    const [to, project] = [esc(a.email), esc(a.title)];
    const form = (does: string, label: string) =>
      `<form method="post"><input type="hidden" name="does" value="${does}"><button>${label}</button></form>`;
    if (!a.confirmed)
      return page(
        c,
        `Get customer alerts for ${project}?`,
        `<p>When a customer waits and nobody has read their message, ${to} gets it by email, with their name and email address.</p>${form("start", "Confirm")}`,
      );
    if (a.stopped)
      return page(
        c,
        "Customer alerts are off",
        `<p>${to} gets no customer alerts for ${project}.</p>${form("start", "Turn them back on")}`,
      );
    return page(
      c,
      `Stop customer alerts for ${project}?`,
      `<p>${to} won't be told when a customer is waiting.</p>${form("stop", "Stop alerts")}`,
    );
  });
  app.post(ALERT, async (c) => {
    const a = await alerting(c);
    if (!a) return page(c, ...GONE);
    const { does } = await c.req.parseBody();
    if (does !== "start" && does !== "stop") return page(c, ...GONE);
    await c.env.DB.prepare(
      does === "stop"
        ? "UPDATE chat_alert SET stopped = ?1 WHERE code = ?2 AND confirmed <> ''"
        : "UPDATE chat_alert SET stopped = '', confirmed = ?1 WHERE code = ?2",
    )
      .bind(now(), a.code)
      .run();
    const [to, project] = [esc(a.email), esc(a.title)];
    return does === "stop"
      ? page(
          c,
          "Customer alerts stopped",
          `<p>${to} gets no more customer alerts for ${project}.</p>`,
        )
      : page(
          c,
          "Address confirmed",
          `<p>${to} gets customer alerts for ${project}. Each one has a link to stop them.</p>`,
        );
  });

  // The chat with a page to itself. The script draws it, as it does the window on a website.
  const alone = (c: C, w: (Chat & { suspended_at: string | null }) | null) => {
    if (!w || w.suspended_at)
      return page(
        c,
        "This chat isn't available",
        "<p>Check the link with whoever sent it.</p>",
        404,
      );
    const origin = deps.origin(c);
    const { logo, theme } = lookOf(w.look);
    const picture = logo ? `${origin}/v1/chat/photos/${logo}` : "";
    const title = `Chat with ${esc(w.name)}`;
    return c.html(
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${title}</title><meta name="description" content="${esc(w.greeting)}"><meta property="og:title" content="${title}"><meta property="og:description" content="${esc(w.greeting)}">${picture && `<meta property="og:image" content="${picture}">`}<link rel="icon" href="${picture || "data:,"}"><meta name="theme-color" content="${w.color}"><style>:root{color-scheme:${theme === "auto" ? "light dark" : theme}}body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 system-ui,sans-serif}</style></head><body><p role="status">Opening the chat…</p><noscript>Turn on JavaScript to use this chat.</noscript><script src="${origin}/chat.js" data-id="${w.public_id}" data-page></script></body></html>`,
      200,
      {
        "cache-control": "no-store",
        "content-security-policy": `default-src 'none'; script-src ${origin}; connect-src ${origin}; img-src ${origin} blob: data:; font-src ${origin}; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
        "referrer-policy": "no-referrer",
        "x-content-type-options": "nosniff",
        "x-robots-tag": "noindex",
      },
    );
  };
  const paged = (c: C, where: string, value: string) =>
    c.env.DB.prepare(
      `SELECT w.*, a.suspended_at FROM website_chat w JOIN project p ON p.id = w.project_id
         LEFT JOIN account a ON a.id = p.created_by AND p.team_id = '' WHERE ${where}`,
    )
      .bind(value)
      .first<Chat & { suspended_at: string | null }>();
  app.get("/chat/:slug", async (c) =>
    alone(c, await paged(c, "w.slug = ? AND w.slug <> ''", c.req.param("slug").toLowerCase())),
  );
  // What a business's own domain is answered with (server/middleware/1.api.ts in apps/web).
  app.get("/chat-domain/:host", async (c) =>
    alone(c, await paged(c, "w.domain = ? AND w.domain_live <> ''", c.req.param("host"))),
  );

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
    // A browser leaves Origin out only when the page is on this same host, so without one it is the
    // link, or Passalong's own website, which is on this host too.
    const page = !from || from === deps.origin(c) ? chat.slug : onPage(from, chat, deps.origin(c));
    if (!page && !onSite(cameFrom(c, deps.origin(c)), chat.site))
      return err(c, 403, `This website chat only works on ${chat.site || "its own link"}.`);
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

  /**
   * Theirs: started by them, or opened by them from its email, and in this chat: another chat of the
   * same project signs its customers with its own secret. ?1 is the project, ?2 who they are, ?3 the chat.
   */
  const THEIRS = `r.project_id = ?1 AND r.id IN (
      SELECT id FROM request WHERE project_id = ?1 AND chat = ?2 AND chat <> ''
      UNION ALL SELECT request_id FROM chat_access WHERE key = ?2)
    AND (SELECT v.chat_id FROM conversation_chat v WHERE v.request_id = r.id) = ?3`;
  const ROW = `SELECT r.*, t.status, t.reason, t.decided_at FROM request r JOIN topic t ON t.id = r.topic_id
    WHERE ${THEIRS}`;
  async function mine(c: C): Promise<Conversation | Response> {
    const who = await visitor(c);
    const r =
      who &&
      (await c.env.DB.prepare(`${ROW} AND r.id = ?4`)
        .bind(c.get("chat").project_id, who.key, c.get("chat").public_id, c.req.param("id") || "")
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
      c.env.DB.prepare(
        "SELECT at, stars, quiet FROM request_close WHERE request_id = ? ORDER BY id",
      )
        .bind(r.id)
        .all<{ at: string; stars: number; quiet: number }>(),
    ]);
    return {
      id: r.id,
      // Their own words: the stored title may be the classifier's, written for the team.
      title: deps.titleFrom(r.text),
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
          by: m.author === "team" ? signer(c.get("chat"), m.by) : "",
          text: m.text,
          files: filesOf(m.files),
          at: m.created,
        })),
      ],
    };
  }

  // ---- guides: the same for every visitor, so they ask for no token

  /** The guides a project shows, in the order they were first shown, each as the version chosen. */
  const guidesOf = async (db: Db, project: string) =>
    (
      await db
        .prepare(
          `SELECT g.document_id AS id, g.title FROM chat_guide g JOIN document d ON d.id = g.document_id
            WHERE d.project_id = ? ORDER BY g.created, g.rowid`,
        )
        .bind(project)
        .all<{ id: string; title: string }>()
    ).results;
  const GUIDE = `SELECT g.document_id AS id, g.title, g.updated, r.body,
        COALESCE(NULLIF(a.name, ''), a.handle, '') AS by
      FROM chat_guide g JOIN document d ON d.id = g.document_id
      JOIN document_revision r ON r.document_id = g.document_id AND r.version = g.version
      LEFT JOIN account a ON a.id = r.saved_by
     WHERE d.project_id = ?`;
  type Guide = { id: string; title: string; updated: string; body: string; by: string };
  app.get(`${BASE}/guides`, async (c) => {
    const { results } = await c.env.DB.prepare(`${GUIDE} ORDER BY g.created, g.rowid`)
      .bind(c.get("chat").project_id)
      .all<Guide>();
    const found = deps.guides.find(results, c.req.query("q") || "");
    return c.json({ guides: found.slice(0, 10).map(({ id, title }) => ({ id, title })) });
  });
  app.get(`${BASE}/guides/:id`, async (c) => {
    const project = c.get("chat").project_id;
    const [g, all] = await Promise.all([
      c.env.DB.prepare(`${GUIDE} AND g.document_id = ?`)
        .bind(project, c.req.param("id"))
        .first<Guide>(),
      // Links name documents, which may since have been called something else for customers.
      c.env.DB.prepare(
        `SELECT d.id, d.name FROM chat_guide g JOIN document d ON d.id = g.document_id
          WHERE d.project_id = ?`,
      )
        .bind(project)
        .all<{ id: string; name: string }>(),
    ]);
    if (!g) return err(c, 404, "This guide isn't available any more.");
    return c.json({
      id: g.id,
      title: g.title,
      /** Named as a reply is: by first name, or as the business where the team isn't named. */
      by: signer(c.get("chat"), g.by),
      at: g.updated,
      body: deps.guides.read(g.title, g.body, all.results, deps.origin(c)),
    });
  });

  // What the window opens with: the business, and this visitor's own conversations.
  app.get(BASE, async (c) => {
    const chat = c.get("chat");
    const who = await visitor(c);
    const [people, emails, guides, { results }] = await Promise.all([
      peopleOn(c.env.DB, chat.project_id),
      emailing(c.env, chat.project_id),
      guidesOf(c.env.DB, chat.project_id),
      who
        ? c.env.DB.prepare(
            `SELECT r.id, r.text AS asked, r.state, r.created, r.chat_read,
                    m.author, m.text, COALESCE(NULLIF(a.name, ''), a.handle, '') AS by,
                    EXISTS (SELECT 1 FROM request_message u WHERE u.request_id = r.id
                       AND u.author = 'team' AND u.created > r.chat_read)
                      OR (${TOLD} AND t.decided_at > r.chat_read) AS unread,
                    CASE WHEN ${TOLD} AND t.decided_at >= COALESCE(m.created, r.created) THEN t.status ELSE '' END AS step,
                    MAX(t.decided_at, COALESCE(m.created, r.created)) AS latest, t.reason
               FROM request r JOIN topic t ON t.id = r.topic_id LEFT JOIN request_message m ON m.rowid = (SELECT x.rowid FROM request_message x
                      WHERE x.request_id = r.id ORDER BY x.created DESC, x.rowid DESC LIMIT 1)
               LEFT JOIN account a ON a.id = m.account_id
              WHERE ${THEIRS} ORDER BY latest DESC LIMIT 20`,
          )
            .bind(chat.project_id, who.key, chat.public_id)
            .all<{
              id: string;
              asked: string;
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
    if (!chat.visited && onSite(cameFrom(c, deps.origin(c)), chat.site))
      await c.env.DB.prepare("UPDATE website_chat SET visited = ? WHERE public_id = ?")
        .bind(now(), chat.public_id)
        .run();
    // Only the website itself, never the chat's own link. A count that fails must not cost them the chat.
    if (
      c.req.query("visit") === "1" &&
      onSite(cameFrom(c, deps.origin(c)), chat.site) &&
      !ROBOT.test(c.req.header("user-agent") || "")
    )
      await c.env.DB.prepare(
        `INSERT INTO chat_visit (chat_id, day, n) VALUES (?, ?, 1)
           ON CONFLICT (chat_id, day) DO UPDATE SET n = n + 1`,
      )
        .bind(chat.public_id, now().slice(0, 10))
        .run()
        .catch((e: Error) => console.error("chat visit", e.message));
    return c.json({
      name: chat.name,
      greeting: chat.greeting,
      hours: chat.hours,
      color: chat.color,
      look: lookOf(chat.look),
      people: lookOf(chat.look).who === "business" ? [] : people,
      emails: emails === "on",
      guides,
      customer: who?.id ? { name: who.name, email: who.email } : null,
      conversations: results.map((r) => ({
        id: r.id,
        title: deps.titleFrom(r.asked),
        closed: r.state === "resolved",
        unread: Boolean(r.unread),
        by: r.author === "team" ? signer(chat, r.by) : "",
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

  app.post(`${BASE}/conversations`, async (c) => {
    const chat = c.get("chat");
    const b = await body(c);
    const who = await visitor(c);
    if (!who) return err(c, 401, EXPIRED);
    const text = words(b.text);
    const name = who.name || words(b.name).slice(0, 120);
    const email = who.email || words(b.email).slice(0, 200);
    if (!text) return err(c, 400, "Add your message.");
    // Always asked for: without one, whoever leaves before the reply is lost.
    if (!EMAIL.test(email)) return err(c, 400, "Enter a valid email address.");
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
      c.env.DB.prepare(`${ROW} AND r.sender_id = ?4`)
        .bind(chat.project_id, who.key, chat.public_id, id)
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
        url:
          page.length <= 2000 && (onSite(page, chat.site) || onPage(page, chat, deps.origin(c)))
            ? page
            : "",
        visitor: visitorOf(c.env.VISITOR, c.req.header("user-agent")),
      },
      who.key,
      chat.public_id,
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
    // A close counts: whoever saw it saw the rating too, so it isn't emailed to them.
    const last = [
      got.messages.filter((m) => !m.mine).at(-1)?.at ?? "",
      r.decided_at,
      got.closes.at(-1)?.at ?? "",
    ].sort()[2]!;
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

  // The link in an email: this browser may read that conversation from now on. It works again on
  // another device, and mail scanners that follow links would use up one that worked once.
  app.post(`${BASE}/open`, async (c) => {
    const who = await visitor(c);
    if (!who) return err(c, 401, EXPIRED);
    const r = await c.env.DB.prepare(
      `SELECT r.id, r.chat FROM chat_link l JOIN request r ON r.id = l.request_id
         JOIN conversation_chat v ON v.request_id = r.id
        WHERE l.hash = ? AND l.created > ? AND v.chat_id = ?`,
    )
      .bind(
        await deps.sha256(words((await body(c)).code)),
        new Date(Date.now() - LINK_MS).toISOString(),
        c.get("chat").public_id,
      )
      .first<{ id: string; chat: string }>();
    if (!r) return err(c, 404, "That link has expired. Write to us here instead.");
    if (r.chat !== who.key)
      await c.env.DB.prepare("INSERT OR IGNORE INTO chat_access (key, request_id) VALUES (?, ?)")
        .bind(who.key, r.id)
        .run();
    return c.json({ id: r.id });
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
    if (![1, 2, 3, 4, 5].includes(b.stars as number))
      return err(c, 400, "Choose one of the five answers.");
    // Open again or not: an answer to the email often comes after they, or the team, have written more.
    const closed = await c.env.DB.prepare("SELECT 1 FROM request_close WHERE request_id = ?")
      .bind(r.id)
      .first();
    if (!closed) return err(c, 409, "This conversation hasn't been closed yet.");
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
    return receive(
      c,
      deps.rand,
      c.get("chat").project_id,
      who.key,
      PHOTOS_A_DAY,
      "We can't take more photos here today. Send your message without one.",
    );
  });

  // ---- setting it up, in the hub ----------------------------------------------------------------

  /** One chat of a project, "new" for one not saved yet. Without an id it is the project's first. */
  const SETUP = (more = "") => [
    `/v1/projects/:project/chats/:chat${more}`,
    `/v1/projects/:project/chat${more}`,
  ];
  /** The project, for someone who may set its chat up, or the answer refusing them. */
  async function owned(c: C, writing = false, what = "website chat"): Promise<Project | Response> {
    if (c.get("client") !== "hub")
      return err(c, 403, "This is for a person signed in to the hub, not a token or an agent.");
    const project = await deps.findVisible(
      c.env.DB,
      c.get("account"),
      c.req.param("project") || "",
    );
    if (!project) return err(c, 404, "That app isn't available to you.");
    if (!(await deps.manages(c, project)))
      return err(
        c,
        403,
        `Only the person who made this app or a team owner can set up its ${what}.`,
      );
    if (writing && !(await deps.writable(c, project)))
      return err(c, 402, `This team's plan has lapsed. Its ${what} can't be changed.`);
    return project;
  }

  // One of the project's documents, shown to customers as a guide: the version named, until a person
  // names a newer one. An agent can write the document but never show it.
  const SHOW = "/v1/projects/:project/documents/:document/guide";
  app.put(SHOW, async (c) => {
    const project = await owned(c, true);
    if (project instanceof Response) return project;
    const id = c.req.param("document");
    const { version } = await body(c);
    const d = await c.env.DB.prepare(
      `SELECT d.name, r.body FROM document d JOIN document_revision r ON r.document_id = d.id
        WHERE d.project_id = ? AND d.id = ? AND r.version = ?`,
    )
      .bind(project.id, id, Number.isInteger(version) ? Number(version) : 0)
      .first<{ name: string; body: string }>();
    if (!d) return err(c, 404, "That document isn't in this app.");
    const { longest, max } = deps.guides;
    if (d.body.length > longest)
      return err(
        c,
        400,
        `This is too long for the chat. Keep it under ${longest.toLocaleString("en")} characters, or split it into several guides.`,
      );
    if (!deps.guides.read(d.name, d.body, [], deps.origin(c)).length)
      return err(c, 400, "Write something in this document first.");
    const shown = await guidesOf(c.env.DB, project.id);
    if (shown.length >= max && !shown.some((g) => g.id === id))
      return err(c, 409, `You can show up to ${max} guides. Stop showing one to add another.`);
    await c.env.DB.prepare(
      `INSERT INTO chat_guide (document_id, version, title, created, updated) VALUES (?1, ?2, ?3, ?4, ?4)
       ON CONFLICT (document_id) DO UPDATE SET version = ?2, title = ?3, updated = ?4`,
    )
      .bind(id, version, d.name, now())
      .run();
    return c.json({ version, title: d.name });
  });
  // Allowed on a lapsed plan: taking something back from customers never waits for a payment.
  app.delete(SHOW, async (c) => {
    const project = await owned(c);
    if (project instanceof Response) return project;
    await c.env.DB.prepare(
      `DELETE FROM chat_guide WHERE document_id = ?
          AND EXISTS (SELECT 1 FROM document d WHERE d.id = document_id AND d.project_id = ?)`,
    )
      .bind(c.req.param("document"), project.id)
      .run();
    return c.json({ version: 0, title: "" });
  });

  const rowOf = (c: C, id: string) =>
    c.env.DB.prepare("SELECT * FROM website_chat WHERE public_id = ?").bind(id).first<Chat>();
  /** The project and its chat this call is about, null when that is not saved yet, or the refusal. */
  async function chosen(
    c: C,
    writing = false,
  ): Promise<{ project: Project; w: Chat | null } | Response> {
    const project = await owned(c, writing);
    if (project instanceof Response) return project;
    const id = c.req.param("chat");
    if (id === "new") return { project, w: null };
    const w = await c.env.DB.prepare(
      `SELECT * FROM website_chat WHERE project_id = ?1 AND (?2 = '' OR public_id = ?2)
        ORDER BY created, public_id LIMIT 1`,
    )
      .bind(project.id, id ?? "")
      .first<Chat>();
    return id && !w ? err(c, 404, "That chat was turned off.") : { project, w };
  }
  /** A link from the business's name, with a few letters after it when that one is taken. */
  async function freeSlug(c: C, name: string): Promise<string> {
    const slug = slugFrom(name);
    const taken =
      slug.length < 3 ||
      OURS.test(slug) ||
      (await c.env.DB.prepare("SELECT 1 FROM website_chat WHERE slug = ?").bind(slug).first());
    return taken ? `${OURS.test(slug) || !slug ? "chat" : slug}-${deps.rand(6)}` : slug;
  }
  const setup = async (c: C, project: string, chat = "") => {
    const emails = await emailing(c.env, project);
    const w = chat ? await rowOf(c, chat) : null;
    return {
      people: await peopleOn(c.env.DB, project),
      emails,
      look: lookOf(w?.look),
      guides: await guidesOf(c.env.DB, project),
      /** The rest of the project's documents, any of which could be one. */
      documents: (
        await c.env.DB.prepare(
          `SELECT id, name FROM document d WHERE project_id = ? AND body <> ''
              AND NOT EXISTS (SELECT 1 FROM chat_guide g WHERE g.document_id = d.id)
            ORDER BY name COLLATE NOCASE`,
        )
          .bind(project)
          .all<{ id: string; name: string }>()
      ).results,
      chat: w && {
        id: w.public_id,
        name: w.name,
        greeting: w.greeting,
        hours: w.hours,
        site: w.site,
        color: w.color,
        closes: Boolean(w.closes),
        visited: w.visited,
        signs: Boolean(w.secret),
        slug: w.slug,
        link: w.slug && `${deps.origin(c)}/chat/${w.slug}`,
      },
      domain: offersDomains(c.env)
        ? {
            name: w?.domain ?? "",
            step: w?.domain_live
              ? "live"
              : Date.now() - Date.parse(w?.domain_asked || now()) > LOOKING_MS
                ? "stopped"
                : w?.domain_found
                  ? "certificate"
                  : "dns",
            target: w ? targetOf(c.env, w.public_id) : "",
          }
        : null,
    };
  };

  app.on("GET", SETUP(), async (c) => {
    const at = await chosen(c);
    return at instanceof Response ? at : c.json(await setup(c, at.project.id, at.w?.public_id));
  });
  app.on("PUT", SETUP(), async (c) => {
    const at = await chosen(c, true);
    if (at instanceof Response) return at;
    const { project, w: had } = at;
    const b = await body(c);
    const name = words(b.name);
    const greeting = words(b.greeting);
    const hours = words(b.hours);
    const site = siteHost(words(b.site));
    if (!name || name.length > 60) return err(c, 400, "Enter a name of up to 60 characters.");
    if (!greeting || greeting.length > 80)
      return err(c, 400, "Enter a greeting of up to 80 characters.");
    if (hours.length > 60) return err(c, 400, "Keep when you reply under 60 characters.");
    if (words(b.site) && !site)
      return err(c, 400, "Enter your website's address, like example.com, or leave it empty.");
    if (!site && had && !had.slug && !had.domain_live)
      return err(c, 400, "Enter your website's address, or turn on the chat's link first.");
    // It goes into the email's HTML and the widget's styles, so nothing but a hex colour gets in.
    const color = words(b.color).toLowerCase();
    if (!/^#[0-9a-f]{6}$/.test(color)) return err(c, 400, "Enter a hex colour, like #0f62fe.");
    // Left out, the look stays as it is.
    const look = b.look === undefined ? null : readLook(b.look);
    if (typeof look === "string") return err(c, 400, look);
    const images = look ? [...new Set([look.logo, look.image, look.avatar].filter(Boolean))] : [];
    const kept = await c.env.DB.prepare(
      `SELECT COUNT(*) AS n FROM chat_photo WHERE project_id = ? AND chat = '${LOOKS}'
          AND id IN (SELECT value FROM json_each(?))`,
    )
      .bind(project.id, JSON.stringify(images))
      .first<{ n: number }>();
    if (kept?.n !== images.length) return err(c, 400, "An image is missing. Add it again.");
    // Left out, it stays as it is, and a new chat starts with it on. Turned on again, it starts over.
    const closes =
      b.closes === undefined ? (had ? had.closes : now()) : b.closes ? had?.closes || now() : "";
    const id = had?.public_id ?? deps.rand(16);
    await c.env.DB.prepare(
      `INSERT INTO website_chat (project_id, public_id, name, greeting, hours, site, color, created, look, slug, closes)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, COALESCE(?9, '{}'), ?10, ?11)
       ON CONFLICT (public_id) DO UPDATE SET name = excluded.name, greeting = excluded.greeting,
         hours = excluded.hours, color = excluded.color, look = COALESCE(?9, look), closes = excluded.closes,
         visited = CASE WHEN site = excluded.site THEN visited ELSE '' END, site = excluded.site`,
    )
      .bind(
        project.id,
        id,
        name,
        greeting,
        hours,
        site,
        color,
        now(),
        look && JSON.stringify(look),
        had ? "" : await freeSlug(c, name),
        closes,
      )
      .run();
    if (!had) deps.added(c);
    return c.json(await setup(c, project.id, id));
  });
  app.on("DELETE", SETUP(), async (c) => {
    const at = await chosen(c);
    if (at instanceof Response) return at;
    if (at.w) {
      await c.env.DB.prepare("DELETE FROM website_chat WHERE public_id = ?")
        .bind(at.w.public_id)
        .run();
      await disconnect(c.env, at.w);
    }
    return c.json(await setup(c, at.project.id));
  });
  // The link: its name, "" for one made from the chat's name, or null to turn it off.
  app.on("PUT", SETUP("/link"), async (c) => {
    const at = await chosen(c, true);
    if (at instanceof Response) return at;
    const { project, w } = at;
    if (!w) return err(c, 404, "Save the website chat first.");
    const { slug: given } = await body(c);
    let slug = "";
    if (given === null) {
      if (!w.site && !w.domain_live)
        return err(c, 400, "Add your website first. Without it, customers reach you only here.");
    } else if (!words(given)) slug = await freeSlug(c, w.name);
    else {
      slug = words(given).toLowerCase();
      if (slug.length < 3 || slug.length > 40 || !SLUG.test(slug))
        return err(c, 400, "Use 3 to 40 letters, numbers and hyphens, like halden-lamps.");
      if (OURS.test(slug)) return err(c, 400, "That link is reserved. Try your business's name.");
    }
    // One statement, so two asking at once can't both have it.
    const { meta } = await c.env.DB.prepare(
      `UPDATE OR IGNORE website_chat SET slug = ? WHERE public_id = ?`,
    )
      .bind(slug, w.public_id)
      .run();
    if (!meta.changes) return err(c, 409, "Another business has that link. Try another.");
    return c.json(await setup(c, project.id, w.public_id));
  });
  // Their own domain, or "" to stop using it. Sent again, it is looked for again.
  app.on("PUT", SETUP("/domain"), async (c) => {
    const at = await chosen(c, true);
    if (at instanceof Response) return at;
    const { project, w } = at;
    if (!offersDomains(c.env)) return err(c, 501, "Your own domain can't be added right now.");
    if (!w) return err(c, 404, "Save the website chat first.");
    const given = words((await body(c)).domain);
    const domain = chatDomain(given);
    if (given && !domain)
      return err(c, 400, "Enter a subdomain of your own domain, like chat.example.com.");
    if (!domain && !w.site && !w.slug)
      return err(c, 400, "Turn on the chat's link first, so customers can still reach you.");
    if (domain !== w.domain) {
      await c.env.DB.prepare(
        `UPDATE website_chat SET domain = ?, domain_asked = ?, domain_found = '', domain_live = ''
          WHERE public_id = ?`,
      )
        .bind(domain, domain && now(), w.public_id)
        .run();
      await disconnect(c.env, w);
    } else if (domain && !w.domain_live)
      await c.env.DB.prepare("UPDATE website_chat SET domain_asked = ? WHERE public_id = ?")
        .bind(now(), w.public_id)
        .run();
    const next = await rowOf(c, w.public_id);
    if (next?.domain && !next.domain_live)
      await connect(c.env, next).catch((e) => console.error(`connecting ${domain} failed`, e));
    return c.json(await setup(c, project.id, w.public_id));
  });
  // Who is emailed when a customer waits, when not everyone on the team. One list for the project's
  // chats and its connected app, so it is set from either.
  const ALERTS = "/v1/projects/:project/alerts";
  const alertsOf = async (c: C, project: string) =>
    (
      await c.env.DB.prepare(
        "SELECT * FROM chat_alert WHERE project_id = ? AND removed = '' ORDER BY created, email",
      )
        .bind(project)
        .all<Alert>()
    ).results.map((a) => ({
      email: a.email,
      state: a.stopped ? "stopped" : a.confirmed ? "on" : "waiting",
    }));
  const alerted = async (c: C, project: Project) =>
    c.json({
      sends: Boolean(c.env.EMAIL),
      /** The project has no team, so its maker is who is told. */
      alone: !project.team_id,
      /** Somebody on the team is emailed when no address here is. */
      reached: (await teamMailed(c.env.DB, project)).length > 0,
      alerts: await alertsOf(c, project.id),
    });
  app.get(ALERTS, async (c) => {
    const project = await owned(c, false, "alerts");
    return project instanceof Response ? project : alerted(c, project);
  });
  app.post(ALERTS, async (c) => {
    const project = await owned(c, true, "alerts");
    if (project instanceof Response) return project;
    if (!c.env.EMAIL) return err(c, 501, "Email can't be sent right now.");
    const email = words((await body(c)).email).toLowerCase();
    if (!EMAIL.test(email) || email.length > 200)
      return err(c, 400, "Enter an email address, like support@example.com.");
    const me = c.get("account");
    const had = await c.env.DB.prepare(
      "SELECT * FROM chat_alert WHERE project_id = ? AND email = ?",
    )
      .bind(project.id, email)
      .first<Alert>();
    const listed = await alertsOf(c, project.id);
    if ((!had || had.removed) && listed.length >= ALERTS_MAX)
      return err(c, 409, `An app can have up to ${ALERTS_MAX} addresses. Remove one first.`);
    if (had?.stopped)
      return err(
        c,
        409,
        `${email} turned these emails off. They can turn them on again from the link in one.`,
      );
    const by = await c.env.DB.prepare(
      "SELECT name, email, email_verified FROM account WHERE id = ?",
    )
      .bind(me)
      .first<{ name: string; email: string; email_verified: string }>();
    // Their own address, which they have confirmed to Passalong already.
    const own = Boolean(by?.email_verified) && by?.email.toLowerCase() === email;
    if (!had) {
      const day = await c.env.DB.prepare(
        "SELECT COUNT(*) AS n FROM chat_alert WHERE added_by = ? AND created > ?",
      )
        .bind(me, new Date(Date.now() - 24 * 3600_000).toISOString())
        .first<{ n: number }>();
      if ((day?.n ?? 0) >= ALERTS_A_DAY)
        return err(c, 429, "That's a lot of addresses for one day. Try again tomorrow.");
    }
    await c.env.DB.prepare(
      `INSERT INTO chat_alert (project_id, email, code, added_by, created, confirmed) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       ON CONFLICT (project_id, email) DO UPDATE SET removed = '',
         confirmed = CASE WHEN confirmed = '' THEN excluded.confirmed ELSE confirmed END`,
    )
      .bind(project.id, email, deps.rand(32), me, now(), own ? now() : "")
      .run();
    if (own || had?.confirmed) return alerted(c, project);
    // Claimed first, so pressing twice sends one.
    const { meta } = await c.env.DB.prepare(
      `UPDATE chat_alert SET asked = ?1, asks = asks + 1
        WHERE project_id = ?2 AND email = ?3 AND asks < ${ASKS_MAX} AND asked < ?4`,
    )
      .bind(now(), project.id, email, new Date(Date.now() - ASK_AGAIN_MS).toISOString())
      .run();
    if (!meta.changes) {
      if ((had?.asks ?? 0) >= ASKS_MAX)
        return err(
          c,
          409,
          `${email} was sent ${ASKS_MAX} emails and hasn't confirmed. Check the address, or use another.`,
        );
      return had?.removed
        ? alerted(c, project)
        : err(
            c,
            429,
            "An email went there a few minutes ago. Check the spam folder, then try again.",
          );
    }
    const row = await c.env.DB.prepare(
      "SELECT code FROM chat_alert WHERE project_id = ? AND email = ?",
    )
      .bind(project.id, email)
      .first<{ code: string }>();
    const origin = deps.origin(c);
    const went = await deps.mail(
      c,
      alertAskMail({
        to: email,
        by: first(by?.name ?? "") || "Someone on the team",
        project: project.title,
        open: alertLink(origin, row!.code),
        origin,
        kit: deps.kit,
      }),
    );
    if (went) return alerted(c, project);
    await c.env.DB.prepare(
      "UPDATE chat_alert SET asked = ?, asks = asks - 1 WHERE project_id = ? AND email = ?",
    )
      .bind(had?.asked ?? "", project.id, email)
      .run();
    return err(
      c,
      502,
      `The email to ${email} couldn't be sent. Check the address, then send it again.`,
    );
  });
  // Allowed on a lapsed plan: customers' words can always be kept from going somewhere.
  app.delete(ALERTS, async (c) => {
    const project = await owned(c, false, "alerts");
    if (project instanceof Response) return project;
    await c.env.DB.prepare(
      "UPDATE chat_alert SET removed = ? WHERE project_id = ? AND email = ? AND removed = ''",
    )
      .bind(now(), project.id, words((await body(c)).email).toLowerCase())
      .run();
    return alerted(c, project);
  });
  /** Every chat this person can see, with its public address or ''. */
  app.get("/v1/chats", async (c) => {
    if (c.get("client") !== "hub") return err(c, 403, "This is for the hub.");
    const { results } = await c.env.DB.prepare(
      `SELECT w.public_id, w.name, w.slug, w.domain, w.domain_live, p.id, p.title, p.color FROM website_chat w JOIN project p ON p.id = w.project_id
        WHERE (p.team_id = '' AND p.created_by = ?1)
           OR p.team_id IN (SELECT team_id FROM membership WHERE account_id = ?1)
        ORDER BY p.title COLLATE NOCASE, p.id, w.created, w.public_id`,
    )
      .bind(c.get("account"))
      .all<Paged & { public_id: string; name: string; id: string; title: string; color: string }>();
    return c.json({
      chats: results.map((w) => ({
        id: w.public_id,
        name: w.name,
        url: pageOf(w, deps.origin(c)),
        project: { id: w.id, title: w.title, color: w.color },
      })),
    });
  });
  // The logo or header image, before it is saved with the rest. Unsaved ones are swept after a day.
  app.on("POST", SETUP("/image"), async (c) => {
    const project = await owned(c, true);
    if (project instanceof Response) return project;
    return receive(
      c,
      deps.rand,
      project.id,
      LOOKS,
      LOOKS_A_DAY,
      "That's a lot of images for one day. Try again tomorrow.",
    );
  });
  // Shown once. Making another stops every token the old one signed.
  app.on("POST", SETUP("/secret"), async (c) => {
    const at = await chosen(c, true);
    if (at instanceof Response) return at;
    if (!at.w) return err(c, 404, "Save the website chat first.");
    const secret = `cs_${deps.rand(40)}`;
    await c.env.DB.prepare("UPDATE website_chat SET secret = ? WHERE public_id = ?")
      .bind(secret, at.w.public_id)
      .run();
    return c.json({ ...(await setup(c, at.project.id, at.w.public_id)), secret }, 201);
  });

  return app;
}
