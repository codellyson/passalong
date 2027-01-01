/**
 * Amazon SES, for emailing a team's customers from the team's own address (docs/REQUESTS.md §4b).
 * Cloudflare Email Service sends only from domains on our own account, so customer email goes
 * through SES. Each project is its own SES tenant: one sending badly is paused on its own.
 * Called over HTTPS with SigV4 (aws4fetch), no SDK. Ported from Kowa's sender.
 *
 * What it does with it: the address a project's emails come from (its settings routes), every team
 * reply and every decision emailed from the every-minute tick, and customers' replies taken back in
 * from SES receiving through SNS. Imports no sibling, so test/customer-email.test.mjs can import it;
 * what it needs from the app is handed in (`Deps`).
 */

import { AwsClient } from "aws4fetch";
import { Hono, type Context as HonoContext } from "hono";

export interface OutMail {
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  replyTo: string;
  headers: Record<string, string>;
}

export interface Ses {
  region: string;
  /** Start verifying a domain, or pick up the one already started: its DKIM tokens and their zone. */
  createIdentity(domain: string): Promise<{ tokens: string[]; zone: string; created: boolean }>;
  /** Whether SES may send for the domain yet. `created` is when we asked (the stand-in needs it). */
  status(domain: string, created: string): Promise<"pending" | "verified" | "failed">;
  /** Stop sending for the domain: its tenant, then the identity. Safe to repeat. */
  remove(tenant: string, domain: string): Promise<void>;
  /** The project as its own tenant, with the domain in it. Safe to repeat. */
  attach(tenant: string, domain: string): Promise<void>;
  /** The Message-ID the customer's mail client sees, without angle brackets. */
  send(m: OutMail, tenant: string): Promise<{ messageId: string }>;
}

export interface SesEnv {
  AWS_ACCESS_KEY_ID?: string;
  AWS_SECRET_ACCESS_KEY?: string;
  AWS_ACCOUNT_ID?: string;
  SES_REGION?: string;
  /** The configuration set whose bounces and complaints SNS posts to /v1/hooks/ses. */
  SES_CONFIGURATION_SET?: string;
  /** "1" on localhost only (apps/web/.dev.vars): a stand-in plays SES so the flow can be walked. */
  SES_STAND_IN?: string;
}

export class AwsError extends Error {
  readonly code: string;
  constructor(message: string, code: string) {
    super(message);
    this.code = code;
  }
}

/** The tenant name for a project: letters, digits and hyphens, as SES requires. */
export const tenantOf = (project: string) => `prj-${project.replace(/[^A-Za-z0-9-]/g, "")}`;

/** SES with our keys; the stand-in when asked for and there are none; else nothing. */
export function sesFor(env: SesEnv): Ses | null {
  if (env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY && env.AWS_ACCOUNT_ID) return realSes(env);
  return env.SES_STAND_IN === "1" ? standIn() : null;
}

function realSes(env: SesEnv): Ses {
  const region = env.SES_REGION || "eu-west-1";
  const aws = new AwsClient({
    accessKeyId: env.AWS_ACCESS_KEY_ID!,
    secretAccessKey: env.AWS_SECRET_ACCESS_KEY!,
    region,
    service: "ses",
  });
  const base = `https://email.${region}.amazonaws.com/v2/email`;
  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await aws.fetch(`${base}${path}`, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    const json = (text ? JSON.parse(text) : {}) as T & { message?: string; Message?: string };
    if (!res.ok) {
      const code = (res.headers.get("x-amzn-errortype") ?? String(res.status)).split(":")[0]!;
      throw new AwsError(json.message || json.Message || `SES answered ${res.status}`, code);
    }
    return json;
  }
  const ignore = (code: string) => (e: unknown) => {
    if ((e as AwsError).code !== code) throw e;
  };
  type Identity = {
    VerifiedForSendingStatus?: boolean;
    ConfigurationSetName?: string;
    DkimAttributes?: { Tokens?: string[]; SigningHostedZone?: string; Status?: string };
  };
  const dkim = (i: Identity) => ({
    tokens: i.DkimAttributes?.Tokens ?? [],
    zone: i.DkimAttributes?.SigningHostedZone || "dkim.amazonses.com",
  });
  const path = (domain: string) => `/identities/${encodeURIComponent(domain)}`;
  return {
    region,
    async createIdentity(domain) {
      try {
        return {
          ...dkim(await call<Identity>("POST", "/identities", { EmailIdentity: domain })),
          created: true,
        };
      } catch (e) {
        if ((e as AwsError).code !== "AlreadyExistsException") throw e;
        return { ...dkim(await call<Identity>("GET", path(domain))), created: false };
      }
    },
    async status(domain) {
      try {
        const i = await call<Identity>("GET", path(domain));
        if (i.VerifiedForSendingStatus) return "verified";
        return i.DkimAttributes?.Status === "FAILED" ? "failed" : "pending";
      } catch (e) {
        if ((e as AwsError).code === "NotFoundException") return "failed";
        throw e;
      }
    },
    async remove(tenant, domain) {
      // An identity still in a tenant can't be deleted, so the tenant goes first.
      await call("POST", "/tenants/delete", { TenantName: tenant }).catch(
        ignore("NotFoundException"),
      );
      await call("DELETE", path(domain)).catch(ignore("NotFoundException"));
    },
    async attach(tenant, domain) {
      await call("POST", "/tenants", { TenantName: tenant }).catch(
        ignore("AlreadyExistsException"),
      );
      const arn = `arn:aws:ses:${region}:${env.AWS_ACCOUNT_ID}`;
      // SES sends for a tenant only if everything the send uses belongs to it: the domain, the
      // domain's default configuration set when it has one, and ours, which reports bounces.
      const { ConfigurationSetName } = await call<Identity>("GET", path(domain));
      const sets = [...new Set([ConfigurationSetName, env.SES_CONFIGURATION_SET].filter(Boolean))];
      const arns = [
        `${arn}:identity/${domain}`,
        ...sets.map((s) => `${arn}:configuration-set/${s}`),
      ];
      for (const ResourceArn of arns)
        await call("POST", "/tenants/resources", { TenantName: tenant, ResourceArn }).catch(
          ignore("AlreadyExistsException"),
        );
    },
    async send(m, tenant) {
      const out = await call<{ MessageId: string }>("POST", "/outbound-emails", {
        FromEmailAddress: m.from,
        Destination: { ToAddresses: [m.to] },
        ReplyToAddresses: [m.replyTo],
        Content: {
          Simple: {
            Subject: { Data: m.subject, Charset: "UTF-8" },
            Body: {
              Text: { Data: m.text, Charset: "UTF-8" },
              Html: { Data: m.html, Charset: "UTF-8" },
            },
            Headers: Object.entries(m.headers).map(([Name, Value]) => ({ Name, Value })),
          },
        },
        TenantName: tenant,
        ...(env.SES_CONFIGURATION_SET ? { ConfigurationSetName: env.SES_CONFIGURATION_SET } : {}),
      });
      // SES names the message itself, on its own domain in the region.
      return { messageId: `${out.MessageId}@${region}.amazonses.com` };
    },
  };
}

/**
 * Localhost only: plays SES. Its records are made up, a domain counts as verified 30 seconds after it
 * was asked for (as if the owner had added the records), and mail is printed, not sent.
 */
function standIn(): Ses {
  return {
    region: "eu-west-1",
    async createIdentity(domain) {
      const h = [...domain].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7).toString(16);
      const t = (i: number) => `${h}${i}`.padEnd(32, "0");
      return { tokens: [t(1), t(2), t(3)], zone: "dkim.amazonses.com", created: true };
    },
    async status(_domain, created) {
      return Date.now() - Date.parse(created) > 30_000 ? "verified" : "pending";
    },
    async remove() {},
    async attach() {},
    async send(m) {
      console.log(
        `ses stand-in: to ${m.to} from ${m.from} reply-to ${m.replyTo}\n${m.subject}\n\n${m.text}`,
      );
      return { messageId: `local-${crypto.randomUUID()}@eu-west-1.amazonses.com` };
    },
  };
}

/** A DNS record as the domain's owner types it at their DNS host. */
export type DnsRecord = {
  type: "CNAME" | "MX";
  name: string;
  value: string;
  purpose: "dkim" | "replies";
};

/** The subdomain customers' replies go to: its own, so the team's own mailbox is never touched. */
export const replyHost = (domain: string) => `reply.${domain}`;

/** Easy DKIM's three CNAMEs, then the MX that brings replies back. */
export function dnsRecords(
  domain: string,
  tokens: string[],
  zone: string,
  region: string,
): DnsRecord[] {
  return [
    ...tokens.map((t) => ({
      type: "CNAME" as const,
      name: `${t}._domainkey.${domain}`,
      value: `${t}.${zone}`,
      purpose: "dkim" as const,
    })),
    {
      type: "MX",
      name: replyHost(domain),
      value: `10 inbound-smtp.${region}.amazonaws.com`,
      purpose: "replies",
    },
  ];
}

/** Whether the reply subdomain's MX points at SES receiving, asked of a DNS-over-HTTPS resolver. */
export async function mxReady(domain: string, region: string, get = fetch): Promise<boolean> {
  try {
    const res = await get(
      `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(replyHost(domain))}&type=MX`,
      { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(5000) },
    );
    const { Answer = [] } = (await res.json()) as { Answer?: { data?: string }[] };
    const want = `inbound-smtp.${region}.amazonaws.com`;
    return Answer.some((a) => (a.data ?? "").toLowerCase().replace(/\.$/, "").endsWith(want));
  } catch {
    return false;
  }
}

// ---- reading what SES and SNS send back -------------------------------------------------------

/** SNS posts with the user and password of the subscription's URL; the password is our secret. */
export function snsAuthorized(
  authorization: string | null | undefined,
  secret: string | undefined,
): boolean {
  if (!secret || !authorization?.startsWith("Basic ")) return false;
  let pass: string;
  try {
    pass = atob(authorization.slice(6)).split(":").slice(1).join(":");
  } catch {
    return false;
  }
  if (pass.length !== secret.length) return false;
  let diff = 0;
  for (let i = 0; i < pass.length; i++) diff |= pass.charCodeAt(i) ^ secret.charCodeAt(i);
  return diff === 0;
}

/** Only ever follow a subscription link that really points at SNS in our region. */
export function isSnsUrl(url: string | undefined, region: string): boolean {
  try {
    const u = new URL(url ?? "");
    return u.protocol === "https:" && u.hostname === `sns.${region}.amazonaws.com`;
  } catch {
    return false;
  }
}

/** A bounce or complaint about one of our sends, or null for anything else. */
export function deliveryProblem(message: string): { messageId: string; reason: string } | null {
  let e: {
    eventType?: string;
    notificationType?: string;
    mail?: { messageId?: string };
    bounce?: { bounceType?: string; bounceSubType?: string };
    complaint?: unknown;
  };
  try {
    e = JSON.parse(message);
  } catch {
    return null;
  }
  const type = e.eventType ?? e.notificationType;
  const messageId = e.mail?.messageId;
  if (!messageId) return null;
  // A soft bounce (a full mailbox, a server busy for now) is retried by SES and stops nothing.
  if (type === "Bounce" && e.bounce?.bounceType === "Permanent")
    return {
      messageId,
      reason:
        e.bounce.bounceSubType === "OnAccountSuppressionList" ||
        e.bounce.bounceSubType === "Suppressed"
          ? "This address bounced or complained before, so it isn't emailed."
          : "This address doesn't exist or won't accept email.",
    };
  if (type === "Complaint" && e.complaint)
    return {
      messageId,
      reason: "The customer marked an email as spam, so they aren't emailed any more.",
    };
  return null;
}

/** One email SES received for us, from a receipt rule's SNS action, or null when it isn't one. */
export type Inbound = {
  /** SES's id for it: unique, so a retried notification adds nothing. */
  id: string;
  recipients: string[];
  /** The customer's own Message-ID, which our next email names so their client threads it. */
  messageId: string;
  /** SPF or DKIM passed, and neither the spam nor the virus check failed. */
  trusted: boolean;
  /** The raw message. */
  raw: Uint8Array;
};
export function inboundMail(message: string): Inbound | null {
  let e: {
    notificationType?: string;
    content?: string;
    mail?: { messageId?: string; commonHeaders?: { messageId?: string } };
    receipt?: {
      recipients?: string[];
      spfVerdict?: { status?: string };
      dkimVerdict?: { status?: string };
      spamVerdict?: { status?: string };
      virusVerdict?: { status?: string };
    };
  };
  try {
    e = JSON.parse(message);
  } catch {
    return null;
  }
  if (e.notificationType !== "Received" || !e.content || !e.mail?.messageId) return null;
  const r = e.receipt ?? {};
  const passed = (v?: { status?: string }) => v?.status === "PASS";
  let raw: Uint8Array;
  try {
    raw = Uint8Array.from(atob(e.content), (ch) => ch.charCodeAt(0));
  } catch {
    return null;
  }
  return {
    id: e.mail.messageId,
    recipients: (r.recipients ?? []).map((x) => x.toLowerCase()),
    messageId: (e.mail.commonHeaders?.messageId ?? "").replace(/^<|>$/g, ""),
    trusted:
      (passed(r.spfVerdict) || passed(r.dkimVerdict)) &&
      r.spamVerdict?.status !== "FAIL" &&
      r.virusVerdict?.status !== "FAIL",
    raw,
  };
}

// ---- writing and reading the mail itself ------------------------------------------------------

/**
 * The part of a reply the customer just wrote: everything above the first quoted block or
 * "On … wrote:" line. Mail clients quote the whole thread, and the thread already has it. `ours` are
 * the addresses our mail came from: the line introducing a quote names one in every language, and in
 * Outlook, which marks a quote no other way.
 */
export function freshText(body: string, ours: string[] = []): string {
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  const introduces = (line: string) => {
    const low = line.toLowerCase();
    return ours.some(
      (a) =>
        a &&
        low.includes(a.toLowerCase()) &&
        (/[<[(](mailto:)?[^\s@]+@/.test(low) ||
          /^\W*[^\s:]{1,20}\s?:/.test(low) ||
          /:\s*$/.test(low)),
    );
  };
  let cut = lines.findIndex(
    (line, i) =>
      /^\s*>/.test(line) ||
      /^On .+wrote:\s*$/.test(line) ||
      // Gmail sometimes wraps the "On … wrote:" line across two lines.
      (/^On .+/.test(line) && /wrote:\s*$/.test(lines[i + 1] ?? "")) ||
      /^-{2,}\s*Original Message\s*-{2,}/i.test(line) ||
      (/^_{8,}\s*$/.test(line) && /^From:/i.test(lines[i + 1] ?? "")) ||
      introduces(line),
  );
  if (cut < 0) cut = lines.length;
  // The date half of an introduction wrapped over two lines, in a language not known above.
  else if (introduces(lines[cut]!) && !/\b20\d\d\b/.test(lines[cut]!))
    if (/\b20\d\d\b/.test(lines[cut - 1] ?? "")) cut--;
  const own = (part: string[]) => {
    const sign = part.findIndex((line) => /^--\s*$/.test(line));
    const said = sign < 0 ? part : part.slice(0, sign);
    while (
      said.length &&
      /^\s*$|^_{8,}\s*$|^(sent from (my|outlook|yahoo|mail|proton|samsung)\b|get outlook for ).{0,60}$/i.test(
        said.at(-1)!,
      )
    )
      said.pop();
    return said.join("\n").trim();
  };
  // Nothing above the quote: some people answer beneath it.
  const last = lines.map((line) => /^\s*>/.test(line)).lastIndexOf(true);
  return own(lines.slice(0, cut)) || (last < 0 ? "" : own(lines.slice(last + 1)));
}

/**
 * The headers that keep our mail in the customer's own conversation: every Message-ID so far, oldest
 * first, in References, and the newest in In-Reply-To. At most 20, as a References header should be.
 */
export function threadHeaders(ids: string[]): Record<string, string> {
  const all = ids
    .filter(Boolean)
    .slice(-20)
    .map((m) => `<${m.replace(/^<|>$/g, "")}>`);
  const last = all.at(-1);
  return last ? { "In-Reply-To": last, References: all.join(" ") } : {};
}

/** The sender as an inbox lists it, quoted so a comma in the name is safe. */
export function fromLine(address: string, name: string): string {
  const clean = name.trim().replace(/["\\\r\n]/g, "");
  return clean ? `"${clean}" <${address}>` : address;
}

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);

/** Plain lines, and the same as simple HTML, with the one line that says who carried it. */
export function customerMail(
  lines: string[],
  origin: string,
  /** A website chat's "How did we do?", under everything else. */
  question?: { text: string; html: string } | null,
): { text: string; html: string } {
  const body = lines.join("\n").trim();
  const paragraphs = body
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 16px">${esc(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
  const link = `${origin}/?ref=customer-email`;
  return {
    text: `${body}${question ? `\n\n${question.text}` : ""}\n\n--\nPowered by Passalong: ${link}`,
    html: `<!doctype html><html><body style="font:15px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#1a1a1a;max-width:600px">${paragraphs}${question?.html ?? ""}<p style="margin:32px 0 0;font-size:12px;color:#8a8a8a">Powered by <a href="${esc(link)}" style="color:#8a8a8a">Passalong</a></p></body></html>`,
  };
}

/** Addresses anyone can make: a team can't send as gmail.com, and SES couldn't verify it. */
export const FREE_MAIL =
  /^(gmail|googlemail|yahoo|ymail|outlook|hotmail|live|msn|icloud|me|mac|aol|proton|protonmail|gmx|zoho|yandex|mail)\.[a-z.]+$/;

// ---- the address a project's emails come from -------------------------------------------------

type Db = D1Database;
export type CustomerEmailEnv = SesEnv & {
  DB: D1Database;
  PUBLIC_ORIGIN?: string;
  /** The password in the SNS subscription's URL. Unset: /v1/hooks/ses refuses everything. */
  SES_EVENTS_SECRET?: string;
};
type Context = { Bindings: CustomerEmailEnv; Variables: { account: string; client: string } };
type C = HonoContext<Context>;
type Project = { id: string; title: string };
type Row = {
  project_id: string;
  address: string;
  name: string;
  domain: string;
  records: string;
  dkim: "pending" | "verified" | "failed";
  replies: number;
  checked: string;
  verified_at: string;
  created: string;
};

export type Deps = {
  rand(n: number): string;
  findVisible(db: Db, account: string, project: string): Promise<Project | null>;
  manages(c: C, project: Project): Promise<boolean>;
  /** Read a raw email (inbound.ts): who sent it, its text, and whether a machine did. */
  parse(
    raw: Uint8Array,
    envelopeFrom: string,
  ): Promise<{ sender: string; text: string; automated: boolean }>;
  /** Tell the team a customer wrote on their request (notify.ts). */
  replied(env: CustomerEmailEnv, request: string): Promise<void>;
  /** Whether reply.<domain> points at SES. Handed in so tests need no DNS. */
  mx?: typeof mxReady;
};

const now = () => new Date().toISOString();
const ago = (at: string, ms: number) => new Date(Date.parse(at) - ms).toISOString();
const err = (c: C, status: number, message: string) => c.json({ message }, status as 400);
const ADDRESS = /^[^\s@"<>]{1,64}@((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63})$/;
const UNAVAILABLE = "Customer email isn't set up on this server yet.";
/** How long after a check another one is worth making when the page is opened. */
const RECHECK_MS = 20_000;

const view = (r: Row | null) =>
  r && {
    address: r.address,
    name: r.name,
    domain: r.domain,
    records: JSON.parse(r.records) as DnsRecord[],
    dkim: r.dkim,
    replies: Boolean(r.replies),
    verified: Boolean(r.verified_at),
    checked: r.checked,
  };

export function customerEmailRoutes(deps: Deps) {
  const app = new Hono<Context>();
  const mx = deps.mx ?? mxReady;
  const rowOf = (db: Db, project: string) =>
    db.prepare("SELECT * FROM customer_email WHERE project_id = ?").bind(project).first<Row>();

  /** The project, for someone who may change where its emails come from, or the answer refusing them. */
  async function managed(c: C): Promise<Project | Response> {
    if (c.get("client") !== "hub") return err(c, 403, "This is for a person signed in to the hub.");
    const project = await deps.findVisible(
      c.env.DB,
      c.get("account"),
      c.req.param("project") || "",
    );
    if (!project) return err(c, 404, "That app isn't available to you.");
    if (!(await deps.manages(c, project)))
      return err(c, 403, "Only the person who made this app or a team owner can change its email.");
    return project;
  }

  /** Ask SES about the domain and DNS about the reply MX, and keep what they said. */
  async function check(db: Db, ses: Ses, r: Row): Promise<Row> {
    const [dkim, replies] = await Promise.all([
      ses.status(r.domain, r.created),
      mx(r.domain, ses.region),
    ]);
    const at = now();
    const verified_at = r.verified_at || (dkim === "verified" && replies ? at : "");
    await db
      .prepare(
        "UPDATE customer_email SET dkim = ?, replies = ?, checked = ?, verified_at = ? WHERE project_id = ?",
      )
      .bind(dkim, replies ? 1 : 0, at, verified_at, r.project_id)
      .run();
    return { ...r, dkim, replies: replies ? 1 : 0, checked: at, verified_at };
  }

  const base = "/v1/projects/:project/customer-email";
  app.get(base, async (c) => {
    const project = await managed(c);
    if (project instanceof Response) return project;
    const ses = sesFor(c.env);
    let r = await rowOf(c.env.DB, project.id);
    if (ses && r && !r.verified_at && Date.now() - Date.parse(r.checked || r.created) > RECHECK_MS)
      r = await check(c.env.DB, ses, r).catch(() => r);
    return c.json({ available: Boolean(ses), email: view(r) });
  });

  app.put(base, async (c) => {
    const project = await managed(c);
    if (project instanceof Response) return project;
    const ses = sesFor(c.env);
    if (!ses) return err(c, 503, UNAVAILABLE);
    const b = ((await c.req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    const address = typeof b.address === "string" ? b.address.trim().toLowerCase() : "";
    const name = (typeof b.name === "string" ? b.name.trim() : "").slice(0, 80) || project.title;
    const domain = ADDRESS.exec(address)?.[1] ?? "";
    if (!domain)
      return err(c, 400, "Enter the address customers should see, like support@yourcompany.com.");
    if (FREE_MAIL.test(domain))
      return err(
        c,
        400,
        `Use an address on your company's own domain. Emails can't be sent as ${domain}.`,
      );
    const db = c.env.DB;
    const had = await rowOf(db, project.id);
    const taken = await db
      .prepare("SELECT 1 FROM customer_email WHERE domain = ? AND project_id <> ?")
      .bind(domain, project.id)
      .first();
    if (taken) return err(c, 409, `${domain} is already used by another app.`);
    const tenant = tenantOf(project.id);
    let records: DnsRecord[];
    try {
      const got = await ses.createIdentity(domain);
      // A domain someone else verified (or Passalong's own) must not become sendable by asking.
      if (!got.created && had?.domain !== domain)
        return err(c, 409, `${domain} can't be used here. Contact support if it's yours.`);
      await ses.attach(tenant, domain);
      records = dnsRecords(domain, got.tokens, got.zone, ses.region);
    } catch (e) {
      console.error("ses", (e as AwsError).code, (e as Error).message);
      return err(c, 502, "Amazon SES didn't accept the domain. Try again in a minute.");
    }
    const same = had?.domain === domain;
    const at = now();
    await db
      .prepare(
        `INSERT INTO customer_email (project_id, address, name, domain, records, created)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT (project_id) DO UPDATE SET address = ?2, name = ?3, domain = ?4, records = ?5,
           created = CASE WHEN ?7 THEN created ELSE ?6 END,
           dkim = CASE WHEN ?7 THEN dkim ELSE 'pending' END,
           replies = CASE WHEN ?7 THEN replies ELSE 0 END,
           checked = CASE WHEN ?7 THEN checked ELSE '' END,
           verified_at = CASE WHEN ?7 THEN verified_at ELSE '' END`,
      )
      .bind(project.id, address, name, domain, JSON.stringify(records), at, same ? 1 : 0)
      .run();
    if (had && !same)
      await ses.remove(tenant, had.domain).catch((e) => console.error("ses", (e as Error).message));
    return c.json({ available: true, email: view(await rowOf(db, project.id)) });
  });

  app.post(`${base}/check`, async (c) => {
    const project = await managed(c);
    if (project instanceof Response) return project;
    const ses = sesFor(c.env);
    if (!ses) return err(c, 503, UNAVAILABLE);
    const r = await rowOf(c.env.DB, project.id);
    if (!r) return err(c, 404, "Add an address first.");
    return c.json({ available: true, email: view(await check(c.env.DB, ses, r)) });
  });

  app.delete(base, async (c) => {
    const project = await managed(c);
    if (project instanceof Response) return project;
    const r = await rowOf(c.env.DB, project.id);
    if (r) {
      await c.env.DB.prepare("DELETE FROM customer_email WHERE project_id = ?")
        .bind(project.id)
        .run();
      await sesFor(c.env)
        ?.remove(tenantOf(project.id), r.domain)
        .catch((e) => console.error("ses", (e as Error).message));
    }
    return c.json({ removed: true });
  });

  // ---- what SES tells us: customers' replies, bounces, complaints ----------------------------

  app.post("/v1/hooks/ses", async (c) => {
    if (!snsAuthorized(c.req.header("authorization"), c.env.SES_EVENTS_SECRET)) {
      c.header("www-authenticate", 'Basic realm="ses"');
      return err(c, 401, "Not from our SNS subscription.");
    }
    const region = c.env.SES_REGION || "eu-west-1";
    // SNS sends JSON as text/plain.
    let sns: { Type?: string; TopicArn?: string; SubscribeURL?: string; Message?: string };
    try {
      sns = JSON.parse(await c.req.text());
    } catch {
      return err(c, 400, "Not an SNS message.");
    }
    if (
      !c.env.AWS_ACCOUNT_ID ||
      !sns.TopicArn?.startsWith(`arn:aws:sns:${region}:${c.env.AWS_ACCOUNT_ID}:`)
    )
      return err(c, 403, "Not one of our topics.");
    if (sns.Type === "SubscriptionConfirmation") {
      if (!isSnsUrl(sns.SubscribeURL, region)) return err(c, 400, "Not an SNS link.");
      return c.json({ confirmed: (await fetch(sns.SubscribeURL!)).ok });
    }
    if (sns.Type !== "Notification") return c.json({ ok: true });
    const message = sns.Message ?? "";
    const problem = deliveryProblem(message);
    if (problem) {
      const { meta } = await c.env.DB.prepare(
        "UPDATE request SET mail_stopped = ? WHERE mail_stopped = '' AND mail_ids LIKE ?",
      )
        .bind(problem.reason, `%"${problem.messageId.replace(/[%_"\\]/g, "")}@%`)
        .run();
      return c.json({ stopped: meta.changes });
    }
    const mail = inboundMail(message);
    return c.json({ kept: mail ? await takeReply(c.env, deps, mail) : false });
  });

  return app;
}

/** A customer's emailed reply, onto their request's thread. False for anything that isn't one. */
export async function takeReply(
  env: CustomerEmailEnv,
  deps: Pick<Deps, "rand" | "parse" | "replied">,
  mail: Inbound,
) {
  if (!mail.trusted) return false;
  const to = mail.recipients
    .map((x) => /^([a-z0-9]{16,64})@reply\.(.+)$/.exec(x))
    .find((m): m is RegExpExecArray => Boolean(m));
  if (!to) return false;
  const r = await env.DB.prepare(
    // Any of the same space's domains: a request can move to another app after its email went out.
    `SELECT r.id, r.from_email FROM request r JOIN project p ON p.id = r.project_id
      WHERE r.reply_token = ? AND EXISTS (
        SELECT 1 FROM customer_email e JOIN project o ON o.id = e.project_id
         WHERE e.domain = ? AND o.team_id = p.team_id AND (o.team_id <> '' OR o.created_by = p.created_by))`,
  )
    .bind(to[1], to[2])
    .first<{ id: string; from_email: string }>();
  if (!r) return false;
  const got = await deps.parse(mail.raw, "");
  // Only the customer the request is from. An auto-reply ("I'm away") is not a reply.
  if (got.automated || got.sender !== r.from_email.toLowerCase()) return false;
  const text = freshText(got.text).slice(0, 8000);
  if (!text) return false;
  const { meta } = await env.DB.prepare(
    `INSERT OR IGNORE INTO request_message (id, request_id, author, sender_id, text, created)
     VALUES (?, ?, 'requester', ?, ?, ?)`,
  )
    .bind(deps.rand(12), r.id, `ses:${mail.id}`, text, now())
    .run();
  if (!meta.changes) return true;
  await env.DB.prepare(
    `UPDATE request SET state = 'open',
       mail_ids = CASE WHEN ?1 = '' THEN mail_ids ELSE json_insert(mail_ids, '$[#]', ?1) END WHERE id = ?2`,
  )
    .bind(mail.messageId, r.id)
    .run();
  await deps
    .replied(env, r.id)
    .catch((e) => console.error("telling of a reply", (e as Error).message));
  return true;
}

// ---- emailing customers, from the every-minute tick -------------------------------------------

/** Long enough to undo a click; the same wait the app's webhook has (requests.ts). */
const SETTLE_MS = 30_000;
/** Past this, an email is stale news and is never sent. */
const GIVE_UP_MS = 3 * 24 * 60 * 60_000;
/** A chat that closed with nothing said waits this long, as the chat's own emails do (chat.ts). */
const CLOSED_MS = 3 * 60_000;
const A_RUN = 50;

/** How a chat went, asked once for each close (`askByEmail` in chat.ts), or null when there is nothing to ask. */
type Question = {
  text: string;
  html: string;
  undo(mailed: "" | "held"): Promise<unknown>;
} | null;

type Out = {
  id: string;
  project_id: string;
  title: string;
  from_email: string;
  reply_token: string;
  mail_ids: string;
  created: string;
  address: string;
  sender: string;
  domain: string;
};
const OUT = `r.id, r.project_id, COALESCE(NULLIF(r.title, ''), t.title) AS title, r.from_email, r.reply_token, r.mail_ids, r.created,
  e.address, e.name AS sender, e.domain`;
const READY = `JOIN customer_email e ON e.project_id = r.project_id AND e.verified_at <> ''`;
const TOLD = `r.from_email <> '' AND r.mail_stopped = ''`;

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
/** Throttling and network trouble are tried again next minute. Anything else SES said no to is final. */
const passing = (e: unknown) =>
  !(e instanceof AwsError) || /TooManyRequests|Throttl|ServiceUnavailable|Internal/.test(e.code);

/**
 * Email each customer what the team wrote and what was decided, from the project's own address.
 * Like the app's webhook, what to send is read from the requests themselves rather than queued, so
 * nothing that writes a reply or decides can forget to, and a send that failed for now is still there.
 */
export async function emailCustomers(
  env: CustomerEmailEnv,
  rand: (n: number) => string,
  at = now(),
  ses = sesFor(env),
  /** Whether an email may go: the pause and the hourly limit (allowMail in mail-send.ts). */
  allow: (to: string) => Promise<boolean> = async () => true,
  question: (request: string, at: string) => Promise<Question> = async () => null,
): Promise<number> {
  if (!ses) return 0;
  const db = env.DB;
  const origin = env.PUBLIC_ORIGIN || "https://passalong.dev";
  const settled = ago(at, SETTLE_MS);
  const oldest = ago(at, GIVE_UP_MS);
  let sent = 0;

  async function send(r: Out, lines: string[], auto: boolean, asking: Question) {
    // Not `passing`, so it is never tried again: a stopped email is not sent later.
    if (!(await allow(r.from_email))) throw new AwsError("Stopped by Passalong", "HELD");
    const token = r.reply_token || rand(24);
    const { text, html } = customerMail(lines, origin, asking);
    const { messageId } = await ses!.send(
      {
        from: fromLine(r.address, r.sender),
        to: r.from_email,
        subject: `Re: ${r.title || "your request"}`,
        text,
        html,
        replyTo: `${token}@${replyHost(r.domain)}`,
        headers: {
          ...threadHeaders(JSON.parse(r.mail_ids || "[]")),
          ...(auto ? { "Auto-Submitted": "auto-generated" } : {}),
        },
      },
      tenantOf(r.project_id),
    );
    await db
      .prepare(
        "UPDATE request SET reply_token = ?, mail_ids = json_insert(mail_ids, '$[#]', ?) WHERE id = ?",
      )
      .bind(token, messageId, r.id)
      .run();
    sent++;
  }
  /** What the team wrote goes whether or not the question can. */
  const ask = (request: string) =>
    question(request, at).catch((e) => {
      console.error("asking how it went", (e as Error).message);
      return null;
    });
  /** An email that did not go: ask in the next one, or never when Passalong stopped it. */
  const unask = async (e: unknown, asking: Question) => {
    const held = (e as AwsError).code === "HELD";
    if (held || passing(e)) await asking?.undo(held ? "held" : "");
  };
  /** Shipped or declined, and not emailed yet. ?2 is the oldest that goes. */
  const TO_TELL = `t.status IN ('shipped', 'declined') AND r.mailed_status <> t.status
    AND t.decided_at > MAX(e.verified_at, ?2)`;
  /** What is attached to a reply, as links under its words. */
  const fileLines = (files: string) =>
    (JSON.parse(files) as { url: string }[]).flatMap((f) => ["", `Attachment: ${f.url}`]);
  const signed = (r: Out, who = "") => ["", ...(who ? [who] : []), r.sender];

  const { results: replies } = await db
    .prepare(
      `SELECT ${OUT}, m.id AS message, m.text, m.files,
              -- The question goes in the last of the emails about to go.
              NOT (${TO_TELL}) AND NOT EXISTS (SELECT 1 FROM request_message n WHERE n.request_id = r.id
                AND n.author = 'team' AND n.mailed = '' AND (n.created, n.rowid) > (m.created, m.rowid)) AS last,
              CASE WHEN r.chat <> '' AND EXISTS (SELECT 1 FROM conversation_chat v JOIN website_chat w ON w.public_id = v.chat_id
                    WHERE v.request_id = r.id AND w.look ->> 'who' = 'business') THEN '' ELSE COALESCE(a.name, '') END AS writer
         FROM request_message m JOIN request r ON r.id = m.request_id
         JOIN topic t ON t.id = r.topic_id ${READY}
         LEFT JOIN account a ON a.id = m.account_id
        WHERE ${TOLD} AND m.author = 'team' AND m.mailed = ''
          AND m.created > e.verified_at AND m.created <= ?1 AND m.created > ?2
        ORDER BY m.created LIMIT ${A_RUN}`,
    )
    .bind(settled, oldest)
    .all<Out & { message: string; text: string; files: string; writer: string; last: number }>();
  for (const m of replies) {
    // shortcut: a send cut off mid-way stays 'sending' and is never retried; sweep old ones if it happens.
    const { meta } = await db
      .prepare("UPDATE request_message SET mailed = 'sending' WHERE id = ? AND mailed = ''")
      .bind(m.message)
      .run();
    if (!meta.changes) continue;
    let mailed = at;
    const asking = m.last ? await ask(m.id) : null;
    try {
      // A reply takes the token the request already has, so read it fresh: an earlier send may have made it.
      const fresh = await db
        .prepare("SELECT reply_token, mail_ids FROM request WHERE id = ?")
        .bind(m.id)
        .first<{ reply_token: string; mail_ids: string }>();
      await send(
        { ...m, ...fresh },
        [
          m.text,
          ...fileLines(m.files),
          ...signed(m, m.writer),
          "",
          `You asked ${m.sender} about this on ${day(m.created)}.`,
        ],
        false,
        asking,
      );
    } catch (e) {
      console.error("customer email", (e as AwsError).code ?? "", (e as Error).message);
      await unask(e, asking);
      mailed = passing(e) ? "" : (e as AwsError).code === "HELD" ? "held" : "failed";
    }
    await db
      .prepare("UPDATE request_message SET mailed = ? WHERE id = ?")
      .bind(mailed, m.message)
      .run();
  }

  const { results: decided } = await db
    .prepare(
      `SELECT ${OUT}, r.mailed_status, t.status, t.reason
         FROM request r JOIN topic t ON t.id = r.topic_id ${READY}
        WHERE ${TOLD} AND t.status IN ('shipped', 'declined') AND r.mailed_status <> t.status
          AND t.decided_at > e.verified_at AND t.decided_at <= ?1 AND t.decided_at > ?2
        ORDER BY t.decided_at LIMIT ${A_RUN}`,
    )
    .bind(settled, oldest)
    .all<Out & { mailed_status: string; status: "shipped" | "declined"; reason: string }>();
  for (const r of decided) {
    const { meta } = await db
      .prepare("UPDATE request SET mailed_status = ? WHERE id = ? AND mailed_status = ?")
      .bind(r.status, r.id, r.mailed_status)
      .run();
    if (!meta.changes) continue;
    const what = r.title || "what you asked for";
    const asking = await ask(r.id);
    try {
      await send(
        r,
        r.status === "shipped"
          ? [
              `This is now live: ${what}.`,
              "",
              "Reply to this email if anything isn't right.",
              ...signed(r),
            ]
          : [
              `We've decided not to do this for now: ${what}.`,
              ...(r.reason ? ["", r.reason] : []),
              "",
              "Reply to this email if you'd like to add anything.",
              ...signed(r),
            ],
        true,
        asking,
      );
    } catch (e) {
      console.error("customer email", (e as AwsError).code ?? "", (e as Error).message);
      await unask(e, asking);
      if (passing(e))
        await db
          .prepare("UPDATE request SET mailed_status = ? WHERE id = ?")
          .bind(r.mailed_status, r.id)
          .run();
    }
  }

  // A chat the team closed with nothing more to say. Not while an email above is still to go, which
  // asks then, nor when their reply never went out, nor when the customer saw it close in the chat.
  const { results: closed } = await db
    .prepare(
      `SELECT ${OUT}, k.quiet, r.chat, k.id AS close FROM close_to_ask q JOIN request_close k ON k.id = q.id JOIN request r ON r.id = q.request_id
         JOIN topic t ON t.id = r.topic_id ${READY}
        WHERE ${TOLD} AND q.answered AND q.at <= ?1 AND q.at > MAX(e.verified_at, r.chat_read, ?2)
          AND NOT (${TO_TELL}) AND NOT EXISTS (SELECT 1 FROM request_message n
            WHERE n.request_id = r.id AND n.author = 'team'
              AND n.mailed IN ('', 'sending', 'held', 'failed') AND n.created > MAX(e.verified_at, ?2))
        ORDER BY q.at LIMIT ${A_RUN}`,
    )
    .bind(ago(at, CLOSED_MS), oldest)
    .all<Out & { quiet: number; chat: string; close: number }>();
  const mark = (close: number, mailed: string) =>
    db.prepare("UPDATE request_close SET mailed = ? WHERE id = ?").bind(mailed, close).run();
  for (const r of closed) {
    // Only a chat asks how it went. A request an app sent is just told that it closed.
    const asking = r.chat ? await ask(r.id) : null;
    if (r.chat && !asking) continue;
    if (!r.chat) await mark(r.close, at);
    try {
      await send(
        r,
        [
          r.quiet
            ? "We haven't heard back from you, so we've closed this conversation."
            : "We've closed this conversation.",
          "",
          r.quiet
            ? "Reply to this email any time to open it again."
            : "If you need anything else, reply to this email.",
          ...signed(r),
          "",
          `You asked ${r.sender} about this on ${day(r.created)}.`,
        ],
        true,
        asking,
      );
    } catch (e) {
      console.error("customer email", (e as AwsError).code ?? "", (e as Error).message);
      await unask(e, asking);
      if (!r.chat && passing(e)) await mark(r.close, "");
    }
  }

  // Customers who haven't answered. A chat's are reminded as chat.ts does it (remindVisitors); one
  // who wrote through an app is marked as due by closeQuiet, since the app hears of it too.
  const { results: quiet } = await db
    .prepare(
      `SELECT ${OUT}, r.chat, r.reminded, r.reminders, r.reminder_mailed, r.chat_read, q.closes_at,
              CASE WHEN r.chat = '' THEN r.reminders > 1 ELSE q.last_at <= ?1 END AS last,
              (SELECT m.text FROM request_message m WHERE m.request_id = r.id AND m.author = 'team' AND m.created = q.said
                ORDER BY m.rowid DESC LIMIT 1) AS text
         FROM quiet_request q JOIN request r ON r.id = q.request_id JOIN topic t ON t.id = r.topic_id ${READY}
        WHERE ${TOLD} AND q.closes_at > ?1 AND q.said > e.verified_at
          AND CASE WHEN r.chat = '' THEN q.reminded > r.reminder_mailed ELSE q.due_at <> '' AND q.due_at <= ?1 END
        ORDER BY q.said LIMIT ${A_RUN}`,
    )
    .bind(at)
    .all<
      Out & {
        chat: string;
        reminder_mailed: string;
        reminded: string;
        reminders: number;
        chat_read: string;
        closes_at: string;
        last: number;
        text: string;
      }
    >();
  for (const r of quiet) {
    const claim = r.chat
      ? db
          .prepare(
            `UPDATE request SET reminded = ?, reminders = ?
              WHERE id = ? AND reminded = ? AND chat_read = ? AND state = 'waiting'`,
          )
          .bind(at, r.last ? 2 : 1, r.id, r.reminded, r.chat_read)
      : db
          .prepare(
            `UPDATE request SET reminder_mailed = reminded
              WHERE id = ? AND reminder_mailed = ? AND state = 'waiting'`,
          )
          .bind(r.id, r.reminder_mailed);
    const { meta } = await claim.run();
    if (!meta.changes) continue;
    try {
      await send(
        r,
        [
          r.last
            ? `We haven't heard back from you. If you don't need anything else, there's nothing to do: this conversation closes on ${day(r.closes_at)}${Date.parse(r.closes_at) - Date.parse(at) < 24 * 3600_000 ? ` at ${r.closes_at.slice(11, 16)} UTC` : ""}.`
            : "You may have missed our reply, so here it is again.",
          ...(r.text ? ["", r.text] : []),
          "",
          "Reply to this email to answer.",
          ...signed(r),
          "",
          `You asked ${r.sender} about this on ${day(r.created)}.`,
        ],
        true,
        null,
      );
    } catch (e) {
      console.error("customer email", (e as AwsError).code ?? "", (e as Error).message);
      if (passing(e))
        await (r.chat
          ? db
              .prepare(
                "UPDATE request SET reminded = ?, reminders = ? WHERE id = ? AND reminded = ?",
              )
              .bind(r.reminded, r.reminders, r.id, at)
          : db
              .prepare("UPDATE request SET reminder_mailed = ? WHERE id = ?")
              .bind(r.reminder_mailed, r.id)
        ).run();
    }
  }
  return sent;
}
