// Passalong sync API + web view. A Hono app on a Worker with one D1 database.
//
//   POST   /v1/accounts               mint an anonymous account + its first token
//   POST   /v1/auth/signup             { email, password, name? } → account + session cookie
//   POST   /v1/auth/login              { email, password } → session cookie
//   POST   /v1/auth/logout             end this session
//   POST   /v1/auth/password           { email?, password } claim an account, or change it
//   POST   /v1/auth/forgot             { email } → emailed reset link (always answers the same)
//   POST   /v1/auth/reset              { code, password } → new password + session
//   GET    /v1/tokens                  CLI/MCP credentials on this account
//   POST   /v1/tokens                  { name } → a new token, shown once
//   DELETE /v1/tokens/:id              revoke one
//   GET    /v1/me                      identity, teams, counts
//   PATCH  /v1/me                      { handle, name, email }
//   POST   /v1/news/off                { token } or ?t= → stop product news (a mail's link; no sign-in)
//   PUT    /v1/me/setup                { step, as: done|skipped } or { dismissed } (first-run setup)
//   POST   /v1/teams                   { name } → create a team (you become owner)
//   GET    /v1/teams                   teams you belong to
//   GET    /v1/teams/:slug             one team with members (members only)
//   POST   /v1/teams/:slug/invites     { email? } → invite link (mailed when an email is given)
//   POST   /v1/invites/:code/accept    join the team behind an invite
//   GET    /v1/work?q=&scope=        list/search: scope=all (default) | mine | <team slug>
//   GET    /v1/board                   the queues: waiting, in flight, landed
//   GET    /v1/needs                   what waits on you, ranked, with recent closes
//   GET    /v1/log?repo=&since=       what you did, newest first
//   GET    /v1/notifications?unread=   what happened while you were away
//   POST   /v1/notifications/read      { ids?, work? } → mark read (everything unread when both omitted)
//   GET    /v1/events                  live notifications and work changes, as Server-Sent Events
//   GET    /v1/push                    push set up here?, its key, and your devices
//   POST   /v1/push/subscriptions      { endpoint, keys, label?, private? } turn push on for a device
//   PATCH  /v1/push/subscriptions/:id  { private } · DELETE removes it · POST …/test sends a test
//   PUT    /v1/work/:id              upsert a piece of work (body: text/markdown; frontmatter team/to)
//   GET    /v1/work/:id?peek=        work as markdown (owner or team member); records a pull unless peek=1
//   GET    /v1/work/:id/context      everything around a piece of work, for the hub; records no pull
//   GET    /v1/export?after=           every piece of work you can read, as markdown, a page at a time; no pull
//   PATCH  /v1/work/:id/title        { title }   owner or team member
//   PATCH  /v1/work/:id/status       { status }  owner: any; team member: draft/ready
//   DELETE /v1/work/:id              owner only
//   GET    /v1/tasks                   all work you can see, with its column and its claim
//   POST   /v1/tasks/next              { agent, host, repo, worktree, any } → take work, or null
//   POST   /v1/take                    { agent, id?, project? } take one piece of work, or the next one
//   PUT    /v1/work/:id/progress     { agent, note? }  renew the lease, set the board's line
//   POST   /v1/work/:id/hand_in      { agent, note, evidence|checks, writeup? } → done
//   POST   /v1/work/:id/pass         { agent, why }  not mine, with the reason
//   POST   /v1/work/:id/release      take it back from whoever holds it, with where it was left
//   POST   /v1/work/:id/reopen       { why }  finished work back to Ready
//   POST   /v1/work/:id/share        make a public link (author or team owner) · DELETE ends it
//   GET    /w/:id/:key.md              a piece of work's raw markdown (share link); records a pull
//   GET    /w/:id/:key/og.png          the unfurl card for that link
//   GET    /health                     what CI waits on after a deploy
//
// **This app is not deployed on its own.** apps/web mounts it — see
// apps/web/server/middleware/1.api.ts — so everything above is served from the Nuxt Worker, on the
// same origin as the pages. That is what lets one middleware accept either credential without the
// browser ever making a cross-origin call.
//
// Every page a person looks at is apps/web's: `/`, the work page at `/w/:id/:key`, `/hub`,
// `/join/:code`, `/reset`, and the 404. What is left here is the machine surface, plus the two
// `/w/**` routes that stayed because a crawler and an agent fetch them, not a browser — and
// because `workers-og` is ~1.7MB of wasm that only the card should ever pay for.
import { type Context, Hono } from "hono";
import { analytics } from "./admin-analytics.js";
import { type AdminAct, adminEvents, record, subscriptions, teams } from "./admin-lists.js";
import { overview } from "./admin-overview.js";
import {
  adminAction,
  adminActivity,
  adminUser,
  adminUsers,
  hubAllowed,
  MANIFEST,
  SUSPENDED,
  verifyHubRequest,
} from "./admin-users.js";
import { alertAdmins, alertPeople, sendWeek, sendWeekTo, weekLeft } from "./alerts.js";
import { type AnalyticsEnv, type Props, track } from "./analytics.js";
import {
  announcement,
  announcements,
  audience,
  campaign,
  campaignAudience,
  campaignDraft,
  campaigns,
  claim,
  createAnnouncement,
  deleteAnnouncement,
  dequeue,
  draft,
  keepOffLink,
  left,
  markSent,
  nextRecipients,
  queued,
  sendCampaign,
  setNewsMail,
  startSending,
  turnOffByLink,
  updateAnnouncement,
} from "./announcements.js";
import {
  ATTACH_MAX,
  ATTACH_OPEN_MAX,
  attachmentIds,
  attachmentKey,
  holdAttachments,
  safeName,
  sniffAttachment,
} from "./attachments.js";
import {
  clearCookie,
  decoyHash,
  EMAIL_RE,
  hashPassword,
  isBreached,
  passwordProblem,
  rand,
  readCookie,
  SESSION_COOKIE,
  sessionCookie,
  sessionExpiry,
  sha256,
  verifyPassword,
} from "./auth.js";
import {
  BillingError,
  fromBachs,
  modeOf,
  portalSession,
  startCheckout,
  TEAM_SEATS,
  verifyWebhook,
  yearlyOn,
} from "./billing.js";
import { type BoardClaim, boardPlace, lanesOf, type WorkListScope, workList } from "./board.js";
import {
  askByEmail,
  type ChatMail,
  chatRoutes,
  connectDomains,
  conversationAt,
  emailTeams,
  emailVisitors,
  fileUrl,
  remindVisitors,
  takeEmail,
  teamFile,
} from "./chat.js";
import * as claims from "./claims.js";
import { CLIENT_HEADER, tooOld, writtenBy } from "./clients.js";
import {
  branchFor,
  CODE_MATCH_VERSION,
  checksSay,
  isPush,
  isReviewNoise,
  readChange,
  readPush,
  readReview,
  readRunChecks,
  refsOf,
} from "./code.js";
import { columnPatch, columnsOf } from "./columns.js";
import { halfSet } from "./config.js";
import {
  type CodeEnv,
  changeAt,
  changesIn,
  cleanHost,
  GITLAB_COM,
  GITLAB_HOOK_VERSION,
  githubAppToken,
  githubChange,
  githubComment,
  githubInstallations,
  githubInstallUrl,
  githubPast,
  githubReady,
  githubReviewComments,
  githubRunLog,
  githubSigned,
  githubSignInUrl,
  githubUser,
  gitlabAddHook,
  gitlabAuthorizeUrl,
  gitlabChange,
  gitlabComment,
  gitlabComReady,
  gitlabEditHook,
  gitlabPast,
  gitlabPipelineLog,
  gitlabProjects,
  gitlabReady,
  gitlabRemoveHook,
  gitlabStats,
  gitlabToken,
  gitlabUser,
  gitlabUserNamed,
  type PastChange,
  randomToken,
  sameToken,
  seal,
  unseal,
} from "./connect.js";
import { customerEmailRoutes, emailCustomers, freshText, threadHeaders } from "./customer-email.js";
import { deleteAccount } from "./delete-account.js";
import {
  type MailEnv,
  newsMail,
  sendArchived,
  sendAsked,
  sendDeleted,
  sendInvite,
  sendMail,
  sendNews,
  sendOpened,
  sendReplied,
  sendReset,
  sendSentToYou,
  sendSuspended,
  sendVerify,
} from "./email.js";
import { eventStream, startAt } from "./events.js";
import {
  findPeople,
  findSubject,
  gift,
  gifts,
  isAdmin,
  isPlatformOwner,
  makeSuper,
  revokeGift,
  setInvoiced,
  superAccounts,
  unSuper,
} from "./gifts.js";
import { findGuides, GUIDE_MAX, GUIDES_MAX, readGuide } from "./guide.js";
import { isSuperadminHost, isViewHost, mintOrigin, superadminOrigin, viewOrigin } from "./hosts.js";
import {
  ANYTHING,
  addressOf,
  emailBody,
  fingerprint,
  GMAIL_CHECK,
  hookPrint,
  NOTE_EVERY_MS,
  parseEmail,
  passedRun,
  quotedBody,
  readHook,
  SOURCE_NAMES,
  titleFromWriting,
  titleOf,
  withPictures,
} from "./inbound.js";
import { addToJob, findJob, jobRoutes, partOf } from "./jobs.js";
import { logFeed, summary as logSummary, SINCE_RE } from "./log.js";
import * as mailKit from "./mail-html.js";
import { allowMail, fromLine, mailState, pauseMail } from "./mail-send.js";
import { handleMcp } from "./mcp-http.js";
import { type MetaEnv, type MetaEvent, metaEvent } from "./meta.js";
import { IS_APP, marksOf, NOT_GENERAL, needs, projectsOf } from "./needs.js";
import { isTaken, newTeam, slugify } from "./new-team.js";
import { newsFor } from "./news.js";
import {
  announce,
  cleanNotifyOff,
  displayName,
  feed,
  feedSince,
  flushNotices as flushOutbox,
  forgetWork,
  line,
  markRead,
  summary as notifSummary,
  notify,
  notifyAll,
  notifyCells,
  openIsNews,
  type PushMessage,
  post,
  requestArrived,
  requestReplied,
  setNotifyOff,
  unreadCount,
  webhookAllowed,
} from "./notify.js";
import {
  authorizationServerMetadata,
  CONNECT_SCOPE,
  clientRefusal,
  connectTarget,
  DYNAMIC_TTL_MS,
  errorRedirect,
  invalidClient,
  MCP_SCOPE,
  pickRedirect,
  pkceMatches,
  protectedResourceMetadata,
  redirectHost,
  registrationResponse,
  timingSafeEqual,
  validateRegistration,
} from "./oauth.js";
import {
  clearRefusal,
  disconnect,
  findClient,
  listConnectors,
  recordApproval,
  recordRefusal,
  registrationCutoff,
  saveRegistration,
  sweepRegistrations,
  tokenClient,
} from "./oauth-clients.js";
import { grantFor, issueCode, issueTokens } from "./oauth-store.js";
import { renderOgImage } from "./og.js";
import { openapi } from "./openapi.js";
import { type PostHogEnv, reportStep } from "./posthog.js";
import { contextFor, findVisible } from "./project-tree.js";
import projectRoutes, {
  fileKey,
  manages,
  projectFileType,
  storeProjectFile,
  visible as visibleProject,
  writable as writableProject,
} from "./projects.js";
import {
  acceptsNewWork,
  type Ceiling,
  ceilingFor,
  isFull,
  limitReached,
  planNow,
  roomOf,
  STARTER_SEATS,
  STARTER_WORK,
  seatsFull,
  takesMembers,
} from "./quota.js";
import {
  askDraft,
  askFinishNote,
  askReader,
  askSorted,
  READER_IMAGES,
  type ReaderImage,
  readerReady,
} from "./reader.js";
import { setRecapZone, zoneOk } from "./recap.js";
import {
  closeQuiet,
  customerWrites,
  followWork,
  type NewWork,
  type Deps as RequestDeps,
  requestRoutes,
  saidFor,
  startRequest,
  tellProducts,
  titleFrom,
} from "./requests.js";
import { checkSecond, dropSecond, secondState, startSecond, stillPassed } from "./second-factor.js";
import { sizeProblem } from "./sections.js";
import { weekName } from "./sentences.js";
import { getSetup, type SetupChange, saveSetup, setupProblem } from "./setup.js";
import {
  conversationOn,
  evidenceOn,
  holdShots,
  proofExpiry,
  SHOT_TYPES,
  shotKey,
} from "./shots.js";
import { readTimes, saveTimes, supportTimes } from "./support-times.js";
import { endView, enterView, startView, viewOf } from "./support-view.js";
import {
  checkTurnstile,
  NOT_VERIFIED,
  TOKEN_FIELD,
  type TurnstileAction,
  type TurnstileEnv,
} from "./turnstile.js";
import { cachedPreview, previewOf, unfurlTarget } from "./unfurl.js";
import {
  isUploadToken,
  publicUpload,
  sniffImage,
  UPLOAD_OPEN_MAX,
  UPLOAD_PREFIX,
  UPLOAD_TTL_MS,
} from "./uploads.js";
import { type Sent, sendPush, type Vapid } from "./webpush.js";
import { lastWeek, setWeekMail } from "./week.js";
import { sampleWeek, weekMail } from "./week-mail.js";
import {
  clipFollowUp,
  dropField,
  type Meta,
  parseMeta,
  publishProblem,
  retiredFields,
  STATUSES,
  SUMMARY_MAX,
  setField,
  setList,
  shotIds,
  summaryProblem,
  tag,
  tagList,
  unarchiveProblem,
  unheldFields,
  unreachableImages,
} from "./work.js";
import { eventBody, eventFor, signature, takesNext, type WorkEvent } from "./work-events.js";
import { workPreview } from "./work-preview.js";

type RateLimiter = { limit(opts: { key: string }): Promise<{ success: boolean }> };

type Env = MailEnv &
  CodeEnv &
  AnalyticsEnv &
  MetaEnv &
  PostHogEnv &
  TurnstileEnv & {
    DB: D1Database;
    ASSETS: Fetcher;
    /** Screenshot bytes. Optional: a deployment without the bucket refuses uploads and serves
        every other route exactly as before. */
    SHOTS?: R2Bucket;
    /** Web Push (webpush.ts). All three or none: without them the hub says push is not set up. */
    VAPID_PUBLIC_KEY?: string;
    VAPID_PRIVATE_KEY?: string;
    VAPID_SUBJECT?: string;
    ACCOUNT_LIMIT?: RateLimiter;
    /** Per-IP throttle on OAuth dynamic client registration, the other unauthenticated write. */
    OAUTH_REGISTER_LIMIT?: RateLimiter;
    /** Per product, on what its app sends and reads (requests.ts). */
    REQUESTS_LIMIT?: RateLimiter;
    /** Per visitor address on a website chat: every call, what it sends, and new conversations (chat.ts). */
    CHAT_LIMIT?: RateLimiter;
    CHAT_SEND_LIMIT?: RateLimiter;
    CHAT_START_LIMIT?: RateLimiter;
    /** "0" closes the free ceiling to new accounts. Unset means it is still open — see quota.ts. */
    FREE_SIGNUP?: string;
    /** Billing. Optional, like every other integration here: without them a deployment runs
        exactly as before and every webhook is refused rather than trusted. */
    BACHS_SECRET?: string;
    BACHS_WEBHOOK_SECRET?: string;
    BACHS_TEAM_PRODUCT?: string;
    BACHS_TEAM_YEARLY_PRODUCT?: string;
    /** Shared with the owner's admin hub; unset means `GET /v1/admin-hub/users` refuses everyone. */
    ADMIN_SECRET?: string;
    /** Signs the hub's writes (POST …/actions/:action). Separate, so the read secret changes nothing. */
    ADMIN_WRITE_SECRET?: string;
    FREE_SYNC_LIMIT: string;
    /**
     * Who may give a plan away: account ids, comma-separated. Empty — the default — means nobody,
     * so a deployment that has not been told who the operator is has no admin routes at all rather
     * than a guessable one. A secret and not a column on purpose: an admin flag in the database is
     * reachable by every bug that can write a row, and this list is changed where the deployment
     * is, by whoever already has that access.
     */
    ADMIN_ACCOUNTS?: string;
    /**
     * Who product news is from (src/announcements.ts), on a domain onboarded to Email Service.
     * Unset sends it from EMAIL_FROM like everything else.
     */
    NEWS_FROM?: string;
    /** The address website chat emails come from, as NEWS_FROM: their complaints then land apart from sign-in email. */
    CHAT_FROM?: string;
    /** Businesses' own domains for their chat page (chat.ts, docs/DEPLOY.md). Unset, it isn't offered. */
    CHAT_DOMAIN_TARGET?: string;
    CLOUDFLARE_ZONE_ID?: string;
    CLOUDFLARE_HOSTNAMES_TOKEN?: string;
    /**
     * "1" turns on the one-click demo sign-in at POST /v1/auth/demo, for working on the hub
     * without an account. Unset — the default, and what every wrangler.jsonc ships — means the
     * route does not exist, and it is absent from both of them on purpose: a var that has to be
     * added to turn this on cannot be left on by forgetting to remove it.
     *
     * The same shape as ADMIN_ACCOUNTS and for the same reason. A deployment that has not been
     * told to open a door has no door, rather than one with a guessable lock.
     */
    DEMO_LOGIN?: string;
    ENVIRONMENT: string;
    PUBLIC_ORIGIN?: string;
    /** The domain Email Routing sends work to (inbound.ts). Unset: Settings says it is not set up. */
    INBOUND_DOMAIN?: string;
    /** Customer email through Amazon SES (customer-email.ts). Without the keys, Requests offers none. */
    AWS_ACCESS_KEY_ID?: string;
    AWS_SECRET_ACCESS_KEY?: string;
    AWS_ACCOUNT_ID?: string;
    SES_REGION?: string;
    SES_CONFIGURATION_SET?: string;
    SES_STAND_IN?: string;
    /** The password in the SNS subscription's URL for /v1/hooks/ses. */
    SES_EVENTS_SECRET?: string;
    /** The reader (reader.ts): provider, its key (a secret), the model, and an address if needed. */
    READER_PROVIDER?: string;
    READER_URL?: string;
    READER_KEY?: string;
    READER_MODEL?: string;
  };
/** `client` is what the credential says wrote this request — see `writtenBy` in clients.ts. */
/** `second` is when this sign-in last gave a code (second-factor.ts); only a session has one. */
type Vars = { account: string; client: string; second?: string };
type Ctx = { env: Env; req: { url: string }; get: (k: "account") => string };

type HonoCtx = Context<{ Bindings: Env; Variables: Vars }>;

const app = new Hono<{ Bindings: Env; Variables: Vars }>();

// The `www` → apex redirect used to be the first middleware here. It now lives in
// apps/web/server/middleware/0.canonical.ts, because this app only ever sees `/v1/*`, `/health`
// and the two machine routes — a page request to www would never have reached it. `hosts.ts` and
// its test stay put; only the caller moved.

const ID_RE = /^[a-z0-9]{6,12}$/;
const HANDLE_RE = /^[a-z0-9][a-z0-9-]{1,30}$/;
// Ids people read out loud: no lookalike characters. Secrets use auth.ts's wider alphabet.
const ID_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const rid = (n: number) => rand(n, ID_ALPHABET);

const now = () => new Date().toISOString();

/**
 * Fire an analytics event off the response path. Categorical props only — see analytics.ts for
 * why nothing identifying is allowed through here.
 */
function count(
  c: { env: Env; executionCtx?: { waitUntil(p: Promise<unknown>): void } },
  name: string,
  props: Props = {},
) {
  try {
    // Accessing executionCtx throws where there is none, which is why this is inside the try.
    c.executionCtx?.waitUntil(track(c.env, name, props));
  } catch {
    // No execution context (tests, some local paths): drop it rather than block.
  }
}

/** Tell Meta about a sign-up, checkout or paid plan, off the response path. See meta.ts. */
function measure(
  c: { env: Env; executionCtx?: { waitUntil(p: Promise<unknown>): void } },
  e: MetaEvent,
) {
  try {
    c.executionCtx?.waitUntil(metaEvent(c.env, e));
  } catch {
    // No execution context: drop it, as count() does.
  }
}

/**
 * A plan has just started being paid for. The webhook carries no browser, so Meta matches on the
 * payer's email alone, and the subscription id keeps a re-delivered webhook from counting twice.
 */
function startedPaying(
  c: { env: Env; executionCtx?: { waitUntil(p: Promise<unknown>): void } },
  account: string,
  subscription: string,
) {
  try {
    c.executionCtx?.waitUntil(
      c.env.DB.prepare("SELECT email FROM account WHERE id = ?")
        .bind(account)
        .first<{ email: string }>()
        .then((row) =>
          row?.email
            ? metaEvent(c.env, {
                name: "Subscribe",
                email: row.email,
                id: `subscribe-${subscription}`,
              })
            : undefined,
        )
        .catch((e) => console.error("meta subscribe", (e as Error).message)),
    );
  } catch {
    // No execution context: drop it, as count() does.
  }
}

/** The browser that caused an event, for Meta to match it to an ad click. */
const browserOf = (c: { req: { header(name: string): string | undefined } }) => ({
  ip: c.req.header("cf-connecting-ip"),
  ua: c.req.header("user-agent"),
});

/**
 * A refusal, as `{ message }`. The hub prints `message` verbatim, so every one a person can reach
 * says what happened in their terms and what to do next: names rather than slugs or ids, and no
 * field names, endpoints or HTTP verbs. Refusals only an agent or the CLI can reach may carry more
 * detail, but are still sentences.
 */
const err = (c: { json: (o: unknown, s: number) => Response }, status: number, message: string) =>
  c.json({ message }, status);

const WORK_GONE =
  "This work isn't available any more. It may have been deleted or moved to a team you're not in.";
const NOT_AN_EMAIL = "That doesn't look like an email address. Check it and try again.";

// Share links are built from the request origin. Under `wrangler dev` a custom-domain route makes
// requests look like they came from production, so local dev overrides it via .dev.vars.
const origin = (c: { env: Env; req: { url: string } }) =>
  mintOrigin(c.env.PUBLIC_ORIGIN, c.req.url);

interface AccountRow {
  id: string;
  handle: string;
  name: string;
  email: string;
}
interface TeamRow {
  id: string;
  work_made?: number;
  slug: string;
  name: string;
  created_by: string;
  created: string;
  /** "free", "team" or "lapsed" — see migrations/0015_plans.sql and quota.ts. */
  plan: string;
  seats: number;
  subscription_id: string;
  plan_since: string;
  /** When a cancelled plan stops; '' when nothing is ending (migration 0055). */
  plan_ends: string;
  /** When a given plan stops; '' for a bought one (migration 0026). */
  plan_until?: string;
  /** A plan set by hand is paid for by invoice, not given (migration 0128). */
  plan_invoiced?: number;
  /** What it calls its board's columns, as JSON (migration 0100, columns.ts). */
  columns?: string;
  /** Finished work waits for review (migration 0112). */
  review_first?: number;
}
interface WorkRow {
  id: string;
  account_id: string;
  share_key: string;
  title: string;
  status: string;
  source_context: string;
  tags: string;
  stack: string;
  markdown: string;
  created: string;
  updated: string;
  pulls: number;
  team_id: string;
  to_account_id: string;
  /** A group inside the team, when the work was handed to one. See migrations/0014_groups.sql. */
  to_group_id: string;
  /** The work this came out of. See migrations/0015_lineage.sql. */
  parent_id: string;
  /** The repo it is for, as repoKey writes it; '' for work tied to no repo. */
  target: string;
  /** What last wrote it: `cli@<version>`, `mcp`, `hub`, `api`, or "" from before 0035. */
  client: string;
  /** What it says to a person. See migrations/0041_summary.sql. Empty on a piece of work from before it. */
  summary: string;
  /** How it reached Done: 'finished', 'archived', or '' (0054_outcome.sql). */
  outcome?: string;
}
interface PullRow {
  work_id: string;
  account_id: string;
  via: string;
  at: string;
  handle: string;
}

/**
 * Where a person reads a piece of work: its hub page, behind sign-in. Every link the product hands
 * out — mail, chat, notifications, answers to agents, the document's own `url:` — is this one.
 */
const workUrl = (base: string, row: Pick<WorkRow, "id">) => `${base}/hub/w/${row.id}`;
/**
 * The public link, only when someone chose to share it (`POST /v1/work/:id/share`); '' otherwise.
 * Work is private until then: the key used to be minted with the work, so every piece of work was
 * readable by anyone who saw its link, which nobody had chosen (2026-11-22).
 */
const publicUrl = (base: string, row: Pick<WorkRow, "id" | "share_key">) =>
  row.share_key ? `${base}/w/${row.id}/${row.share_key}` : "";

// ---- lookups ----------------------------------------------------------------------------

const db = (c: { env: Env }) => c.env.DB;

/**
 * A team as it stands now: a plan that was given (migrations/0026_gifts.sql) stops on its date.
 *
 * Applied in the two helpers every caller already goes through, rather than at each of them. A
 * plan is read on nearly every request — the ceiling, the seat check, what may be addressed to the
 * team — and an expiry that had to be remembered at each of those is one that will be forgotten at
 * one of them, which is the reading where a gift never ends.
 */
const asItStands = <T extends { plan: string; plan_until?: string }>(row: T, at: string): T => ({
  ...row,
  plan: planNow(row.plan, row.plan_until, at),
});

async function myTeams(c: Ctx): Promise<(TeamRow & { role: string })[]> {
  const { results } = await db(c)
    .prepare(
      `SELECT t.*, m.role FROM team t JOIN membership m ON m.team_id = t.id
       WHERE m.account_id = ? ORDER BY t.created`,
    )
    .bind(c.get("account"))
    .all<TeamRow & { role: string }>();
  const at = now();
  return results.map((t) => asItStands(t, at));
}

/** Resolve a hub filter once at the boundary, before it reaches any list query. */
async function workScope(c: Ctx, value: string): Promise<claims.WorkScope | null> {
  const scope = value.trim() || "all";
  if (scope === "all" || scope === "mine") return { kind: scope };
  const team = (await myTeams(c)).find((t) => t.slug === scope);
  return team ? { kind: "team", id: team.id } : null;
}

async function teamBySlug(c: Ctx, slug: string): Promise<(TeamRow & { role: string }) | null> {
  const row = await db(c)
    .prepare(
      `SELECT t.*, m.role FROM team t JOIN membership m ON m.team_id = t.id
       WHERE t.slug = ? AND m.account_id = ?`,
    )
    .bind(slug, c.get("account"))
    .first<TeamRow & { role: string }>();
  return row ? asItStands(row, now()) : null;
}

/**
 * Who can fix a team's plan, by name, for the refusal that needs them. Looked up only on the way to
 * refusing, so an invite that works costs nothing extra.
 */
async function ownerName(c: { env: Env }, teamId: string): Promise<string> {
  const owner = await db(c)
    .prepare(
      `SELECT a.id, a.handle, a.name FROM membership m JOIN account a ON a.id = m.account_id
       WHERE m.team_id = ? AND m.role = 'owner' ORDER BY m.joined LIMIT 1`,
    )
    .bind(teamId)
    .first<{ id: string; handle: string; name: string }>();
  return owner ? `the team owner, ${displayName(owner)},` : "the team owner";
}

/**
 * D1 refuses a statement binding more than 100 parameters ("too many SQL variables"), and a page of
 * work is up to 200 rows, so every `IN (?, …)` over a page runs in slices and the results are
 * joined. `extra` is how many parameters the statement binds besides the ids. A LIMIT in the
 * statement applies per slice, which only ever returns more, never less.
 */
const D1_MAX_PARAMS = 100;
async function inSlices<T>(
  ids: string[],
  extra: number,
  run: (slice: string[], marks: string) => Promise<T[]>,
): Promise<T[]> {
  const size = D1_MAX_PARAMS - extra;
  const slices: string[][] = [];
  for (let i = 0; i < ids.length; i += size) slices.push(ids.slice(i, i + size));
  const results = await Promise.all(slices.map((s) => run(s, s.map(() => "?").join(","))));
  return results.flat();
}

async function accounts(c: { env: Env }, ids: string[]): Promise<Map<string, AccountRow>> {
  const map = new Map<string, AccountRow>();
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return map;
  const results = await inSlices(
    unique,
    0,
    async (slice, marks) =>
      (
        await db(c)
          .prepare(`SELECT id, handle, name, email FROM account WHERE id IN (${marks})`)
          .bind(...slice)
          .all<AccountRow>()
      ).results,
  );
  for (const a of results) map.set(a.id, a);
  return map;
}

/** Last few pulls per work, excluding the owner's own, with the puller's handle. */
async function recentPulls(c: { env: Env }, rows: WorkRow[]): Promise<Map<string, PullRow[]>> {
  const map = new Map<string, PullRow[]>();
  if (!rows.length) return map;
  const results = await inSlices(
    rows.map((r) => r.id),
    0,
    async (slice, marks) =>
      (
        await db(c)
          .prepare(
            `SELECT p.work_id, p.account_id, p.via, p.at, COALESCE(a.handle, '') AS handle
             FROM pull p LEFT JOIN account a ON a.id = p.account_id
             WHERE p.work_id IN (${marks})
             ORDER BY p.at DESC LIMIT 500`,
          )
          .bind(...slice)
          .all<PullRow>()
      ).results,
  );
  const owner = new Map(rows.map((r) => [r.id, r.account_id]));
  for (const p of results) {
    if (p.account_id && p.account_id === owner.get(p.work_id)) continue;
    const list = map.get(p.work_id) || [];
    if (list.length < 5) list.push(p);
    map.set(p.work_id, list);
  }
  return map;
}

/**
 * A person by id, as a sentence names them — see `displayName`. '' when there is no id at all, so
 * an unaddressed work reads as unaddressed. An id whose account row is gone still names somebody.
 */
function nameOf(people: Map<string, AccountRow>, id: string): string {
  if (!id) return "";
  const a = people.get(id);
  return displayName({ id, handle: a?.handle, name: a?.name });
}

async function summaries(c: Ctx, rows: WorkRow[]) {
  const me = c.get("account");
  const base = origin(c);
  const ids = rows.map((r) => r.id);
  // One lookup for the page, not one per row. A piece of work handed to a group has to say which one, or
  // its row reads as a team-wide share and nobody treats it as theirs.
  const groupIds = [...new Set(rows.map((r) => r.to_group_id).filter(Boolean))];
  const parentIds = [...new Set(rows.map((r) => r.parent_id).filter(Boolean))];
  // Work that came out of other work says so by name: "follows Migrating the worker" is a link
  // somebody follows, and eight characters are not. Both lookups
  // are scoped to what this caller can read. A follow-up published into a team you are in must not
  // hand you the title of a parent from a team you are not in, and a count of children you cannot
  // open is a number about things you are not allowed to see.
  const readable =
    "(account_id = ? OR team_id IN (SELECT team_id FROM membership WHERE account_id = ?))";
  // Every lookup below needs only the rows, so they are asked at once: one after another they were
  // fourteen round trips to D1 for every list and every work page (2026-11-11).
  const [
    teamRows,
    people,
    pulls,
    shotRows,
    groupRows,
    memberRows,
    claimRows,
    marks,
    myGroupRows,
    elsewhereRows,
    parentRows,
    childRows,
    proofEndRows,
  ] = await Promise.all([
    myTeams(c),
    accounts(
      c,
      rows.flatMap((r) => [r.account_id, r.to_account_id]),
    ),
    recentPulls(c, rows),
    // A row can show the first image the work carries without sending its document to the hub.
    // Check the shot's work_id, so a pasted URL for somebody else's image is never a preview.
    inSlices(
      ids,
      0,
      async (slice, marks) =>
        (
          await c.env.DB.prepare(
            `SELECT work_id, id, name FROM shot WHERE work_id IN (${marks}) ORDER BY created ASC`,
          )
            .bind(...slice)
            .all<{ work_id: string; id: string; name: string }>()
        ).results,
    ),
    inSlices(
      groupIds,
      0,
      async (slice, marks) =>
        (
          await c.env.DB.prepare(`SELECT id, slug, name FROM team_group WHERE id IN (${marks})`)
            .bind(...slice)
            .all<{ id: string; slug: string; name: string }>()
        ).results,
    ),
    // Who is in each of those groups, for the board's rows by person.
    inSlices(
      groupIds,
      0,
      async (slice, marks) =>
        (
          await c.env.DB.prepare(
            `SELECT group_id, account_id FROM group_member WHERE group_id IN (${marks})`,
          )
            .bind(...slice)
            .all<{ group_id: string; account_id: string }>()
        ).results,
    ),
    // Who holds each piece of work and how far it got, so the board can place it in one column that is the
    // same for everyone who opens it.
    inSlices(
      ids,
      0,
      async (slice, marks) =>
        (
          await c.env.DB.prepare(
            `SELECT c.work_id, c.account_id, c.state, c.agent_id, c.lease_until, c.updated, c.note,
                    COALESCE(NULLIF(a.name, ''), NULLIF(a.handle, ''), '') AS name,
                    ${claims.ASKING} IS NOT NULL AS asking
               FROM claim c LEFT JOIN account a ON a.id = c.account_id
              WHERE c.work_id IN (${marks})`,
          )
            .bind(...slice)
            .all<BoardClaim & { work_id: string }>()
        ).results,
    ),
    marksOf(c.env.DB, me, ids),
    c.env.DB.prepare("SELECT group_id FROM group_member WHERE account_id = ?")
      .bind(me)
      .all<{ group_id: string }>(),
    inSlices(
      ids,
      5,
      async (slice, marks) =>
        (
          await c.env.DB.prepare(
            `SELECT id FROM work WHERE id IN (${marks}) AND ${claims.ANSWERED_ELSEWHERE}`,
          )
            .bind(...slice, ...claims.answeredBinds(me))
            .all<{ id: string }>()
        ).results,
    ),
    inSlices(
      parentIds,
      2,
      async (slice, marks) =>
        (
          await c.env.DB.prepare(
            `SELECT id, title, share_key FROM work WHERE id IN (${marks}) AND ${readable}`,
          )
            .bind(...slice, me, me)
            .all<{ id: string; title: string; share_key: string }>()
        ).results,
    ),
    inSlices(
      ids,
      2,
      async (slice, marks) =>
        (
          await c.env.DB.prepare(
            `SELECT parent_id, COUNT(*) AS n FROM work
              WHERE parent_id IN (${marks}) AND status <> 'draft' AND ${readable}
              GROUP BY parent_id`,
          )
            .bind(...slice, me, me)
            .all<{ parent_id: string; n: number }>()
        ).results,
    ),
    // When a piece of work's proof screenshots will be tidied away by themselves, from the conditions the
    // sweep deletes on.
    inSlices(ids, 0, async (slice) => [...(await proofExpiry(c.env.DB, slice))]),
  ]);
  const teams = new Map(teamRows.map((t) => [t.id, t]));
  const ownedShots = new Map<string, { id: string; name: string }[]>();
  for (const shot of shotRows)
    ownedShots.set(shot.work_id, [...(ownedShots.get(shot.work_id) || []), shot]);
  const groups = new Map<string, { slug: string; name: string }>();
  for (const g of groupRows) groups.set(g.id, { slug: g.slug, name: g.name.trim() || g.slug });
  const members = new Map<string, string[]>();
  for (const m of memberRows)
    members.set(m.group_id, [...(members.get(m.group_id) || []), m.account_id]);
  const held = new Map<string, BoardClaim[]>();
  for (const k of claimRows) held.set(k.work_id, [...(held.get(k.work_id) || []), k]);
  const at = now();
  const myGroups = new Set(myGroupRows.results.map((r) => r.group_id));
  const elsewhere = new Set(elsewhereRows.map((r) => r.id));
  // The address as well as the title. "follows Migrating the worker" was a link into a hub search
  // for the parent's id, which finds it only when it happens to be in the list already loaded —
  // so from an inbox row, where the parent usually is not, it found nothing at all.
  const parentTitles = new Map<string, string>();
  const parentUrls = new Map<string, string>();
  for (const row of parentRows) {
    parentTitles.set(row.id, row.title);
    parentUrls.set(row.id, workUrl(base, row));
  }
  const childCounts = new Map<string, number>();
  for (const row of childRows) childCounts.set(row.parent_id, Number(row.n));
  const proofEnds = new Map<string, string>(proofEndRows);
  return rows.map((r) => {
    const shots = ownedShots.get(r.id) || [];
    const image = workPreview(shotIds(r.markdown), shots);
    return {
      id: r.id,
      title: r.title,
      status: r.status,
      // How it reached Done: finished (a hand-in) or archived. '' while not done.
      outcome: r.outcome || "",
      created: r.created,
      updated: r.updated,
      source_context: r.source_context,
      // Normalised on the way out as well as the way in: a piece of work stored before there was a rule
      // has its old spelling in the column until its author publishes it again.
      tags: tagList(JSON.parse(r.tags)),
      stack_assumptions: JSON.parse(r.stack) as string[],
      pulls: r.pulls,
      url: workUrl(base, r),
      share_url: publicUrl(base, r),
      mine: r.account_id === me,
      // Its author, or the owner of its team: may archive, reassign or delete it.
      manage: r.account_id === me || teams.get(r.team_id)?.role === "owner",
      from: people.get(r.account_id)?.handle || "",
      from_name: nameOf(people, r.account_id),
      team: teams.get(r.team_id)?.slug || "",
      team_name: teams.get(r.team_id)?.name || "",
      to: people.get(r.to_account_id)?.handle || "",
      to_name: nameOf(people, r.to_account_id),
      // The group it was handed to, by name. A deleted group keeps its id on the row rather than
      // rewriting history to say it went nowhere, so this can be empty while the id is not.
      to_group: groups.get(r.to_group_id)?.slug || "",
      to_group_name: groups.get(r.to_group_id)?.name || "",
      // Addressed to you: by handle, or to a group you are in.
      for_me: r.to_account_id === me || (r.to_group_id !== "" && myGroups.has(r.to_group_id)),
      answered_elsewhere: elsewhere.has(r.id),
      ...boardPlace(r, held.get(r.id) || [], me, at),
      lanes: lanesOf(r, held.get(r.id) || [], groups, members),
      // The project it is linked into, and what changed on it since you last looked ('' if nothing).
      ...marks.get(r.id),
      parent: r.parent_id || "",
      parent_title: parentTitles.get(r.parent_id) || "",
      parent_url: parentUrls.get(r.parent_id) || "",
      children: childCounts.get(r.id) || 0,
      // What it says to a person: the line a list shows in place of the document.
      summary: r.summary || "",
      preview_image: image,
      // When its proof screenshots are deleted by themselves, or "".
      proof_expires: proofEnds.get(r.id) || "",
      // Which release wrote it, for tracing a malformed work back. Empty from before 0035.
      client: r.client || "",
      pulled_by: (pulls.get(r.id) || []).map((p) => ({
        handle: p.handle,
        via: p.via,
        at: p.at,
      })),
    };
  });
}

// ---- auth -------------------------------------------------------------------------------

// Open routes: creating an account, and the three that exist precisely because you cannot
// authenticate yet.
const PUBLIC = new Set([
  // SES's replies, bounces and complaints through SNS (customer-email.ts): the subscription URL's
  // password is the credential, checked there along with the topic.
  "POST /v1/hooks/ses",
  // A question's option picked from its email (0074_choice_link.sql): the token in the body is the
  // credential, for that one question, once. No sign-in, as with a password reset.
  "POST /v1/choose/read",
  "POST /v1/choose/pick",
  // Stopping product news from the link in one (0075_announcements.sql). The token is the
  // credential, as above, and it only ever turns news off. A mail provider's one-click request
  // (RFC 8058) arrives here too, with the token in the query and nobody signed in.
  "POST /v1/news/off",
  // A description of the API is not a use of it, and an agent platform fetches this before it has
  // anywhere to put a credential.
  "GET /v1/openapi.json",
  // The token endpoint proves the client to itself, with PKCE or a client secret. It cannot sit
  // behind the credential it exists to issue.
  "POST /v1/oauth/token",
  // RFC 7009: a client handing a credential back must never be refused for not having one. Being
  // told no here would leave the token live, which is the opposite of what was asked for.
  "POST /v1/oauth/revoke",
  // RFC 7591: a client registers before anyone has a credential to give it. What it registers
  // grants nothing until a signed-in person approves it; see the route.
  "POST /v1/oauth/register",
  "POST /v1/accounts",
  // A CLI asking to be signed in from the browser. It cannot hold a credential yet, and what it
  // is given is checked against a secret only it knows; see the routes.
  "POST /v1/device/start",
  "POST /v1/device/poll",
  "POST /v1/auth/signup",
  "POST /v1/auth/login",
  "POST /v1/auth/forgot",
  "POST /v1/auth/reset",
  // Open for the same reason as the two above — it exists to hand out a session, so it cannot ask
  // for one. It is the only entry here that does not exist in production: the route itself answers
  // 404 unless DEMO_LOGIN is "1" and the request is for localhost, so listing it costs nothing
  // where it is off.
  "POST /v1/auth/demo",
]);

/**
 * Reading one screenshot, which cannot be in `PUBLIC` because the path carries an id.
 *
 * A screenshot is evidence inside a piece of work, and a piece of work travels as markdown to anyone holding its
 * share key. An image behind a login does not render in the document it was pasted into — it
 * renders as a broken image, for the reader the evidence was for. The id is the secret, which is
 * the same bargain the share key already makes.
 */
/** A verification link is opened from a mail, often in a browser that is not signed in. The code is the credential. */
const publicVerify = (method: string, path: string) =>
  method === "GET" && /^\/v1\/auth\/verify\/[A-Za-z0-9_-]+$/.test(path);

/**
 * The admin hub's reads and its signed writes (admin-users.ts, announcements.ts's campaigns). A
 * pattern rather than PUBLIC entries because the paths carry ids; exactly these methods and shapes,
 * so nothing else under the prefix is ever let past. The hub is a server, not a session: every
 * read checks the read secret and every write a signature made with the write secret, first.
 */
const HUB_READ = /^\/v1\/admin-hub(\/users(\/[^/]+(\/activity)?)?|\/campaigns(\/[^/]+)?)?$/;
const HUB_WRITE = /^\/v1\/admin-hub\/(users\/[^/]+\/actions\/[^/]+|campaigns(\/(test|preview))?)$/;
const publicAdminHub = (method: string, path: string) =>
  (method === "GET" && HUB_READ.test(path)) || (method === "POST" && HUB_WRITE.test(path));

const publicShot = (method: string, path: string) =>
  method === "GET" && /^\/v1\/shots\/[a-z0-9]+$/.test(path);

/**
 * Every billing webhook path, including the ones naming a provider we do not have.
 *
 * A prefix rather than the two exact paths in PUBLIC, because a webhook pointed at the wrong URL is
 * a real thing that happens while somebody is setting this up, and the middleware answering it with
 * "not signed in — sign in at /hub" sends whoever is reading the provider's delivery log to a
 * screen that has nothing to do with the problem. Letting it through costs nothing: the route
 * refuses an unknown provider, and a known one still has to carry a valid signature.
 */
/** Webhooks into Email in (`/v1/in/<key>`): the key in the path is the credential. */
const publicIntake = (method: string, path: string) =>
  method === "POST" && path.startsWith("/v1/in/");
/**
 * Connecting GitHub or GitLab (connect.ts): the browser coming back from them, which carries a
 * one-time state instead of a session, and their webhooks, each checked by signature or secret.
 */
/** A team's own app sending its customers' requests (requests.ts): a product key opens it, checked there. */
const publicRequests = (path: string) => /^\/v1\/requests(\/|$)/.test(path);
/** A business's website chat (chat.ts): the visitor's own token opens their conversations, checked there. */
const publicChat = (path: string) => path.startsWith("/v1/chat/");
const publicCode = (method: string, path: string) =>
  (method === "GET" && (path === "/v1/code/github/back" || path === "/v1/code/gitlab/back")) ||
  (method === "POST" &&
    (path === "/v1/code/github/hook" || path.startsWith("/v1/code/gitlab/hook/")));
const publicWebhook = (method: string, path: string) =>
  method === "POST" && path.startsWith("/v1/billing/webhook/");

/**
 * How the app tells its own dispatch apart from a request off the wire.
 *
 * The MCP tools work by calling this app's routes — one implementation of every rule, and it is
 * the route — but those calls are not new requests from a client. The caller was authenticated at
 * `/v1/mcp` before any tool ran, and re-presenting their credential on the inner call meant a
 * connector's token, scoped to the MCP endpoint, was refused by the scope check the moment a tool
 * reached `/v1/inbox`. Which is to say: with a connector, every tool failed.
 *
 * A symbol on the Request object, not a header. A header can be sent by anyone; a module-local
 * symbol cannot cross an HTTP boundary at all — the only way to have it is to be the code that put
 * it there.
 */
const INTERNAL = Symbol("passalong.internal.account");
/** What wrote it, when that is not the MCP server: a piece of work from email is `email`. */
const INTERNAL_CLIENT = Symbol("passalong.internal.client");
/** The app new work was made for. */
const INTERNAL_PROJECT = Symbol("passalong.internal.project");

type Marked = Record<symbol, unknown>;

/** Dispatch a request as an account this app has already authenticated. */
function asAccount(request: Request, account: string, client?: string, project?: string): Request {
  (request as unknown as Marked)[INTERNAL] = account;
  if (client) (request as unknown as Marked)[INTERNAL_CLIENT] = client;
  if (project) (request as unknown as Marked)[INTERNAL_PROJECT] = project;
  return request;
}

/**
 * A 401 that says which authorization server can fix it.
 *
 * RFC 9728: without this header a client that has no token knows only that it was refused. With
 * it, it can find the metadata, discover the endpoints and start a flow — which is what turns the
 * MCP endpoint into something a connector can be pointed at rather than something that has to be
 * explained.
 */
function unauthorizedResource(base: string, error: string, description: string): Response {
  return new Response(JSON.stringify({ message: description }), {
    status: 401,
    headers: {
      "content-type": "application/json",
      "www-authenticate":
        `Bearer realm="passalong", error="${error}", error_description="${description}", ` +
        `resource_metadata="${base}/.well-known/oauth-protected-resource"`,
    },
  });
}

/** JSON-RPC methods that describe the MCP server and touch no account. */
const DESCRIBES = new Set(["initialize", "notifications/initialized", "ping", "tools/list"]);

/** True when every message in an MCP POST only asks what the server is. Reads a clone. */
async function onlyDescribes(request: Request): Promise<boolean> {
  if (request.method !== "POST") return false;
  try {
    const body = await request.clone().json();
    const messages = Array.isArray(body) ? body : [body];
    return (
      messages.length > 0 &&
      messages.every(
        (m) =>
          m && typeof m === "object" && DESCRIBES.has((m as { method?: unknown }).method as string),
      )
    );
  } catch {
    return false;
  }
}

const hostOf = (c: { req: { header(n: string): string | undefined; url: string } }) =>
  c.req.header("host") || new URL(c.req.url).host;
const VIEW_OVER = "This look at a customer's hub is over. Open it again from superadmin.";

/** Either credential proves the same thing, so every route below is unchanged by having two. */
app.use("/v1/*", async (c, next) => {
  // The app calling itself for someone it already authenticated. Checked first, because there is
  // nothing left to check: the credential was verified at the boundary this came from.
  const internal = (c.req.raw as unknown as Marked)[INTERNAL];
  if (typeof internal === "string" && internal) {
    // The one check repeated here: a choice link's pick and email in act as an account without
    // any credential of its own, so a suspension has to stop them at this door too.
    const held = await c.env.DB.prepare("SELECT suspended_at FROM account WHERE id = ?")
      .bind(internal)
      .first<{ suspended_at: string }>();
    if (held?.suspended_at) return err(c, 403, SUSPENDED);
    c.set("account", internal);
    const via = (c.req.raw as unknown as Marked)[INTERNAL_CLIENT];
    c.set("client", typeof via === "string" ? via : writtenBy("internal"));
    return next();
  }
  if (PUBLIC.has(`${c.req.method} ${c.req.path}`)) return next();
  if (publicShot(c.req.method, c.req.path)) return next();
  if (publicAdminHub(c.req.method, c.req.path)) return next();
  if (publicVerify(c.req.method, c.req.path)) return next();
  if (publicUpload(c.req.method, c.req.path)) return next();
  if (publicWebhook(c.req.method, c.req.path)) return next();
  if (publicIntake(c.req.method, c.req.path)) return next();
  if (publicCode(c.req.method, c.req.path)) return next();
  if (publicRequests(c.req.path)) return next();
  if (publicChat(c.req.path)) return next();
  // The link superadmin opens. Its ticket is the credential, and makes the sign-in.
  if (c.req.method === "GET" && c.req.path === "/v1/view/enter") return next();

  const auth = c.req.header("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";

  // An OAuth access token, held by a connector rather than pasted by a person. It reaches what its
  // scope names and nothing else — which is the whole reason a connector gets one of these instead
  // of a copy of your API token.
  if (token.startsWith("pa_at_")) {
    const grant = await grantFor(c.env.DB, token);
    if (!grant) return unauthorizedResource(origin(c), "invalid_token", "token expired or revoked");
    if (grant.suspended_at) return err(c, 403, SUSPENDED);
    if (grant.scope !== MCP_SCOPE || c.req.path !== "/v1/mcp") {
      return unauthorizedResource(
        origin(c),
        "insufficient_scope",
        `this grant reaches ${grant.scope} only`,
      );
    }
    c.executionCtx.waitUntil(
      c.env.DB.prepare("UPDATE oauth_token SET last_used = ? WHERE access_hash = ?")
        .bind(now(), grant.access_hash)
        .run()
        .then(
          () => {},
          () => {},
        ),
    );
    c.set("account", grant.account_id);
    return next();
  }

  if (token) {
    const row = await c.env.DB.prepare(
      `SELECT t.id, t.account_id, a.suspended_at FROM token t JOIN account a ON a.id = t.account_id
       WHERE t.hash = ? AND t.revoked = ''`,
    )
      .bind(await sha256(token))
      .first<{ id: string; account_id: string; suspended_at: string }>();
    if (!row) {
      return c.req.path === "/v1/mcp"
        ? unauthorizedResource(origin(c), "invalid_token", "token not recognized, or revoked")
        : err(
            c,
            401,
            "That token isn't recognized, or it was revoked. Make a new one in your hub.",
          );
    }
    if (row.suspended_at) return err(c, 403, SUSPENDED);
    // A CLI too old to follow today's rules is refused here, on every call, because the refusal
    // is the one text its agent is sure to read (clients.ts). `/v1/mcp` is the hosted server,
    // which a token can also reach and which has no package to update.
    if (c.req.path !== "/v1/mcp") {
      const stale = tooOld(c.req.header(CLIENT_HEADER));
      if (stale) return err(c, 426, stale);
    }
    c.set("account", row.account_id);
    c.set("client", writtenBy("token", c.req.header(CLIENT_HEADER)));
    // Best effort, off the response path: knowing a token is unused is what makes it safe to
    // revoke. `executionCtx` throws where there is none, so this never speaks for itself.
    try {
      c.executionCtx.waitUntil(
        c.env.DB.prepare("UPDATE token SET last_used = ? WHERE id = ?").bind(now(), row.id).run(),
      );
    } catch {}
    return next();
  }

  const sid = readCookie(c.req.header("cookie"), SESSION_COOKIE);
  // Looking at a customer's hub: its own sign-in, good at its own address alone, and never another's.
  if (isViewHost(hostOf(c))) {
    const view = await viewOf(c.env.DB, sid, now());
    if (!view || !(await isAdmin(c.env.DB, c.env.ADMIN_ACCOUNTS, view.admin_id)))
      return err(c, 401, VIEW_OVER);
    if (c.req.method !== "GET" && c.req.path !== "/v1/view/leave")
      return err(c, 403, "You're only looking, so nothing was changed.");
    c.set("account", view.account_id);
    c.set("client", writtenBy("session"));
    return next();
  }
  if (sid) {
    const row = await c.env.DB.prepare(
      `SELECT s.account_id, s.second, a.suspended_at FROM session s JOIN account a ON a.id = s.account_id
       WHERE s.hash = ? AND s.expires > ?`,
    )
      .bind(await sha256(sid), now())
      .first<{ account_id: string; second: string; suspended_at: string }>();
    if (!row) return err(c, 401, "Your session has ended. Sign in again to carry on.");
    if (row.suspended_at) return err(c, 403, SUSPENDED);
    c.set("account", row.account_id);
    c.set("second", row.second);
    c.set("client", writtenBy("session"));
    return next();
  }
  // A client with no credential at all is the ordinary first request to an MCP endpoint. Answering
  // it with a bare 401 tells it only that it was refused; answering with the challenge tells it
  // which authorization server can fix that, which is the whole point of publishing the metadata.
  if (c.req.path === "/v1/mcp") {
    // What the server is and which tools it has are not anyone's data, so a client may read them
    // before signing in, as the MCP spec allows: a directory or an agent choosing a server can see
    // what it does. Every tool call still needs a credential (2026-11-18).
    if (await onlyDescribes(c.req.raw)) return next();
    return unauthorizedResource(origin(c), "invalid_request", "authorization required");
  }
  return err(c, 401, "You're not signed in. Sign in to carry on, or use a token from your hub.");
});

/**
 * Running Passalong: an admin, signed in at superadmin's own address (hosts.ts), who has given a code
 * from their authenticator app. One gate for every route under it, so none can be added without it.
 *
 * Some of these used to answer at passalong.dev too, for the command line. A password alone could then
 * make a new admin, who would set up their own app, and the code would have protected nothing.
 */
app.use("/v1/admin/*", async (c, next) => {
  const by = await operator(c);
  if (!by) return err(c, 404, "Not found.");
  if (!isSuperadminHost(hostOf(c)) || c.get("client") !== "hub")
    return err(
      c,
      403,
      `Running Passalong is done in superadmin: ${superadminOrigin(c.req.url) ?? "superadmin.passalong.dev"}`,
    );
  if (c.req.path.startsWith("/v1/admin/second") || stillPassed(c.get("second") ?? "", now()))
    return next();
  return err(c, 403, "Superadmin needs the code from your authenticator app.");
});

/** Tell each product's app which of its customers' requests changed, from the every-minute tick. */
export const tellRequestApps = (env: Env) => tellProducts(env.DB, signature);

/** Email each customer the team's replies and decisions from their project's own address (customer-email.ts). */
export const emailRequestCustomers = (env: Env) =>
  emailCustomers(
    env,
    rid,
    undefined,
    undefined,
    (to) => allowMail(env.DB, to),
    (request, at) => askByEmail(env, chatMailer(env), request, at),
  );

/** Look again for the domains businesses pointed at their chat (chat.ts). */
export const connectChatDomains = (env: Env) => connectDomains(env);

/** What the chat's emails go out with. */
const chatMailer = (env: Env) => ({
  rand: rid,
  sha256,
  titleFrom,
  threadHeaders,
  origin: (env.PUBLIC_ORIGIN || "https://passalong.dev").replace(/\/$/, ""),
  inbox: inboundDomain(env),
  async send(m: ChatMail) {
    let failed = "";
    let id = "";
    const from = env.CHAT_FROM ? { ...env, EMAIL_FROM: env.CHAT_FROM } : env;
    const went = await sendMail(from, m.to, m.subject, m.lines, m.html, {
      fromName: m.fromName,
      replyTo: m.replyTo,
      headers: m.headers,
      failed: (code) => {
        failed = code;
      },
      sent: (messageId) => {
        id = messageId;
      },
    });
    return { failed: went ? "" : failed || "unknown", id };
  },
});

/** Email website chat customers who left before the team answered (chat.ts). */
export const emailChatCustomers = async (env: Env): Promise<number> =>
  env.EMAIL ? emailVisitors(env, chatMailer(env)) : 0;

/** Remind website chat customers who haven't answered (chat.ts). */
export const remindChatCustomers = async (env: Env): Promise<number> =>
  env.EMAIL ? remindVisitors(env, chatMailer(env)) : 0;

/** Close website chats whose customer never answered (requests.ts). */
export const closeQuietChats = (env: Env) => closeQuiet(env.DB);

/** Email teams about website chat customers nobody has read (chat.ts). */
export const emailWaitingTeams = async (env: Env): Promise<number> =>
  env.EMAIL
    ? emailTeams(env, {
        kit: mailKit,
        origin: (env.PUBLIC_ORIGIN || "https://passalong.dev").replace(/\/$/, ""),
        async send(m) {
          let failed = "";
          const went = await sendMail(env, m.to, m.subject, m.lines, m.html, {
            failed: (code) => {
              failed = code;
            },
          });
          return { failed: went ? "" : failed || "unknown" };
        },
      })
    : 0;

/** The customer requests this work was made from follow it. Never fails the write that moved it. */
const requestsFollow = (env: Env, work: string) =>
  followWork(env.DB, now(), work).catch((e) => console.error("requests", (e as Error).message));

/**
 * A piece of work made from another reached Done, so the one it came from wakes up (docs/LOOP.md step 3).
 * After every write to one piece of work, rather than in each of the six routes that can finish one: a new
 * way to finish would otherwise be a parent that never hears. `wakeParent` writes once per child.
 */
app.use("/v1/work/:id/*", async (c, next) => {
  await next();
  if (c.req.method === "GET" || !c.res.ok) return;
  await requestsFollow(c.env, c.req.param("id") || "");
  await wakeFrom(c.env, c.req.param("id") || "", c.get("account") || "");
  tellApps(c, c.req.param("id") || "");
});
app.use("/v1/tasks/:id/*", async (c, next) => {
  await next();
  if (c.req.method === "GET" || !c.res.ok) return;
  await requestsFollow(c.env, c.req.param("id") || "");
  await wakeFrom(c.env, c.req.param("id") || "", c.get("account") || "");
  tellApps(c, c.req.param("id") || "");
});
// Taking the next piece names no work in the path; the id is in the answer.
app.use("/v1/*", async (c, next) => {
  await next();
  if (!takesNext(c.req.method, c.req.path) || !c.res.ok) return;
  type Took = { id?: string; resumed?: boolean } | null;
  const got = (await c.res
    .clone()
    .json()
    .catch(() => null)) as { work?: Took; task?: Took } | null;
  const took = got?.work ?? got?.task;
  // A resume is the same holder picking its work back up after an answer: not news.
  if (took?.id && !took.resumed) {
    await requestsFollow(c.env, took.id);
    tellApps(c, took.id);
  }
});

/**
 * Tell a team's app channels that one of its pieces of work moved (work-events.ts). After the
 * write, like wakeFrom, so no route can move work without apps hearing; sent after the answer
 * through waitUntil, so a slow receiver never slows the person or agent who made the change.
 *
 * shortcut: only moves made through a route are sent; work the reader finishes on its own in the
 * background is not, so a receiver should re-read the work after `handed_in`. Send from claims.ts
 * if receivers need that one too.
 */
function tellApps(
  c: {
    env: Env;
    req: { method: string; path: string; url: string };
    executionCtx: { waitUntil(p: Promise<unknown>): void };
  },
  id: string,
): void {
  const event = eventFor(c.req.method, c.req.path);
  if (!id || !event) return;
  c.executionCtx.waitUntil(sendWorkEvent(c.env, id, event, origin(c)));
  c.executionCtx.waitUntil(codeComments(c.env, id, origin(c)));
}

async function sendWorkEvent(env: Env, id: string, event: WorkEvent, base: string): Promise<void> {
  try {
    const work = await env.DB.prepare("SELECT id, status, team_id FROM work WHERE id = ?")
      .bind(id)
      .first<{ id: string; status: string; team_id: string | null }>();
    if (!work?.team_id) return;
    const { results } = await env.DB.prepare(
      "SELECT id, url, failures, secret FROM team_channel WHERE team_id = ? AND kind = 'app' ORDER BY created LIMIT 8",
    )
      .bind(work.team_id)
      .all<{ id: string; url: string; failures: number; secret: string }>();
    if (!results.length) return;
    const body = eventBody({
      event,
      work: work.id,
      status: work.status,
      team: work.team_id,
      url: workUrl(base, work),
      at: now(),
    });
    await Promise.all(results.map((ch) => postSigned(env, ch, body, event)));
  } catch (e) {
    console.error("work event", event, (e as Error).message);
  }
}

async function postSigned(
  env: Env,
  channel: { id: string; url: string; failures: number; secret: string },
  body: string,
  event: string,
) {
  const sig = await signature(channel.secret, Math.floor(Date.now() / 1000), body);
  return post(env, channel, "", undefined, {
    body,
    headers: { "passalong-event": event, "passalong-signature": sig },
  });
}

/**
 * When `id` is Done and was made from another work that is not, tell that parent: a note on its
 * thread, and its author and holders in the feed. Never throws: it must not fail the write that
 * finished the child.
 */
async function wakeFrom(env: Env, id: string, account: string): Promise<void> {
  try {
    if (!id || !account) return;
    const child = await env.DB.prepare(
      `SELECT g.id, g.parent_id, g.title, g.outcome, p.account_id AS author, p.team_id
         FROM work g JOIN work p ON p.id = g.parent_id
        WHERE g.id = ? AND g.status = 'done' AND p.status <> 'done'`,
    )
      .bind(id)
      .first<{
        id: string;
        parent_id: string;
        title: string;
        outcome: string;
        author: string;
        team_id: string;
      }>();
    if (!child) return;
    if (!(await claims.wakeParent(env.DB, child, { account, at: now() }))) return;
    const { results: holders } = await env.DB.prepare(
      "SELECT DISTINCT account_id FROM claim WHERE work_id = ?",
    )
      .bind(child.parent_id)
      .all<{ account_id: string }>();
    const done = child.outcome === "archived" ? "was closed without being done" : "is done";
    const note = `"${child.title}" ${done}`;
    for (const to of new Set([child.author, ...holders.map((h) => h.account_id)]))
      await notify(env, {
        to,
        kind: "child_done",
        work_id: child.parent_id,
        actor_id: "",
        team_id: child.team_id,
        note,
      });
  } catch (e) {
    console.error("wake parent", (e as Error).message);
  }
}

async function startSession(c: Ctx, account: string): Promise<string> {
  const sid = rand(40);
  await db(c)
    .prepare("INSERT INTO session (hash, account_id, created, expires) VALUES (?, ?, ?, ?)")
    .bind(await sha256(sid), account, now(), sessionExpiry())
    .run();
  return sessionCookie(sid, c.req.url);
}

app.post("/v1/accounts", async (c) => {
  if (c.env.ACCOUNT_LIMIT) {
    const ip = c.req.header("cf-connecting-ip") || "unknown";
    const { success } = await c.env.ACCOUNT_LIMIT.limit({ key: ip });
    if (!success)
      return err(c, 429, "Too many accounts were made from this address. Try again in a minute.");
  }
  // Only an invite page mints an account without an email. An invite link is not used up by the
  // first person through it — accepting never checked, so one link in a group chat brings in the
  // whole group — so the gate is that the code is a real one, not that nobody has used it yet.
  // Anything else posting here made accounts
  // nobody could reach and nobody could write to: 96 of them in two days, none ever used.
  const { invite } = (await c.req.json().catch(() => ({}))) as { invite?: unknown };
  const open = await c.env.DB.prepare("SELECT 1 FROM invite WHERE code = ?")
    .bind(typeof invite === "string" ? invite : "")
    .first();
  if (!open)
    return err(
      c,
      400,
      "Accounts are made with an email and a password: run `passalong login`, or sign up at " +
        `${origin(c)}/hub. This route is only for a valid team invite link.`,
    );
  const id = rid(10);
  const token = `pa_${rand(32)}`;
  await c.env.DB.batch([
    // token_hash is the retired identity column: NOT NULL UNIQUE, read by nothing. See 0005.
    c.env.DB.prepare("INSERT INTO account (id, created, token_hash) VALUES (?, ?, ?)").bind(
      id,
      now(),
      `retired:${rid(24)}`,
    ),
    c.env.DB.prepare(
      "INSERT INTO token (id, account_id, name, hash, created) VALUES (?, ?, ?, ?, ?)",
    ).bind(rid(10), id, "first token", await sha256(token), now()),
  ]);
  count(c, "account_created", { kind: "anonymous" });
  return c.json({ account: id, token }, 201);
});

// ---- signing in -------------------------------------------------------------------------

const cred = async (c: { req: { json: () => Promise<unknown> } }) => {
  const b = (await c.req.json().catch(() => ({}))) as {
    email?: string;
    password?: string;
    name?: string;
  };
  return {
    email: (b.email || "").trim().toLowerCase(),
    password: b.password || "",
    name: typeof b.name === "string" ? b.name.trim().slice(0, 80) : "",
  };
};

/**
 * The @name a new account starts with, from the name it signed up with: "Leo Carter" → "leo-carter",
 * then "leo-carter-2" and on when that is taken. "" when nothing usable comes of it, and the account
 * goes by its name alone until it picks one. Mirrors handleFrom() in apps/web/app/utils/people.ts.
 */
async function handleForName(db: D1Database, name: string): Promise<string> {
  const base = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 28)
    .replace(/-+$/g, "");
  if (!HANDLE_RE.test(base)) return "";
  for (const h of [base, ...[2, 3, 4, 5, 6, 7, 8, 9].map((n) => `${base}-${n}`)]) {
    const taken = await db.prepare("SELECT 1 FROM account WHERE handle = ?").bind(h).first();
    if (!taken) return h;
  }
  return "";
}

/** Same shape whatever went wrong: which half of a login failed is not the caller's business. */
const BAD_LOGIN =
  "That email and password don't match. Try again, or use Forgot your password? to set a new one.";

/** Every place a password is set runs the same two checks: long enough, and not already public. */
async function passwordRefusal(password: string): Promise<string | null> {
  const problem = passwordProblem(password);
  if (problem) return problem;
  if (await isBreached(password))
    return "That password has shown up in a public list of leaked passwords. Choose a different one.";
  return null;
}

/**
 * The Turnstile check in front of signing up, signing in and asking for a reset (turnstile.ts):
 * a refusal to answer with, or null to carry on. Off until `TURNSTILE_SECRET` is set. Hono keeps
 * the parsed body, so the route reading it again after this costs nothing.
 */
async function notAPerson(
  c: Context<{ Bindings: Env; Variables: Vars }>,
  action: TurnstileAction,
): Promise<Response | null> {
  if (!c.env.TURNSTILE_SECRET) return null;
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const check = await checkTurnstile(c.env, {
    token: body[TOKEN_FIELD],
    action,
    url: c.req.url,
    ip: c.req.header("cf-connecting-ip"),
  });
  if (check.ok) return null;
  count(c, "turnstile_refused", { action, reason: check.reason });
  return err(c, 403, NOT_VERIFIED);
}

app.post("/v1/auth/signup", async (c) => {
  if (c.env.ACCOUNT_LIMIT) {
    const ip = c.req.header("cf-connecting-ip") || "unknown";
    const { success } = await c.env.ACCOUNT_LIMIT.limit({ key: ip });
    if (!success) return err(c, 429, "Too many sign-ups from this address. Try again in a minute.");
  }
  const refused = await notAPerson(c, "signup");
  if (refused) return refused;
  const { email, password, name } = await cred(c);
  if (!EMAIL_RE.test(email)) return err(c, 400, NOT_AN_EMAIL);
  // Hashed while the leaked-password list is asked, not after: that lookup is a round trip to
  // another service, the slowest part of signing up (2026-11-07). A refused password's hash is
  // thrown away.
  const hashed = hashPassword(password);
  hashed.catch(() => {});
  const refusal = await passwordRefusal(password);
  if (refusal) return err(c, 400, refusal);
  const taken = await c.env.DB.prepare("SELECT id FROM account WHERE email = ?")
    .bind(email)
    .first();
  if (taken)
    return err(
      c,
      409,
      "There's already an account with that email. Sign in with it instead, or use a different email.",
    );

  const id = rid(10);
  // Named from the start (2026-11-07): an account with no name went by its random id ("@e5y5bg3q6w")
  // on everything it did until setup's team step asked, and its agent's work came before that.
  const handle = name ? await handleForName(c.env.DB, name) : "";
  const passwordHash = await hashed;
  // Everyone starts in a Starter team (2026-12-17): nobody runs agentic project management alone.
  // Renamed in setup's second step. An invite's account is made elsewhere and joins theirs instead.
  const first = (name || "").trim().split(/\s+/)[0] ?? "";
  const team = slugify(first).length >= 2 ? `${first}'s team` : "My team";
  // Both or neither (2027-01-01): an account left behind by a team that failed kept its email, so
  // trying again was refused.
  const create = (handle: string) =>
    makeTeam(c, id, team, [
      c.env.DB.prepare(
        `INSERT INTO account (id, created, email, password_hash, token_hash, name, handle)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).bind(id, now(), email, passwordHash, `retired:${rid(24)}`, name, handle),
    ]);
  await create(handle).catch((e) => {
    // Somebody of the same name signed up in the same moment and has the @name. Setup asks for one.
    if (!isTaken(e, "account.handle")) throw e;
    return create("");
  });
  count(c, "account_created", { kind: "password" });
  signedUp(c, id, email);
  return c.json({ account: id, email }, 201, { "set-cookie": await startSession(c, id) });
});

app.post("/v1/auth/login", async (c) => {
  const refused = await notAPerson(c, "login");
  if (refused) return refused;
  const { email, password } = await cred(c);
  const row = await c.env.DB.prepare(
    "SELECT id, password_hash, suspended_at FROM account WHERE email = ? AND password_hash <> ''",
  )
    .bind(email)
    .first<{ id: string; password_hash: string; suspended_at: string }>();
  // Hash anyway when there is no such account, so a missing email is not faster than a wrong
  // password.
  const ok = await verifyPassword(password, row ? row.password_hash : await decoyHash());
  if (!row || !ok) return err(c, 401, BAD_LOGIN);
  // After the password, so only someone who already knows it learns the account is suspended.
  if (row.suspended_at) return err(c, 403, SUSPENDED);
  // No session is made at superadmin for somebody who doesn't run Passalong.
  if (
    isSuperadminHost(c.req.header("host") || new URL(c.req.url).host) &&
    !(await isAdmin(c.env.DB, c.env.ADMIN_ACCOUNTS, row.id))
  )
    return err(c, 403, "This account doesn't run Passalong. Your work is at passalong.dev.");
  return c.json({ account: row.id }, 200, { "set-cookie": await startSession(c, row.id) });
});

/**
 * A signed-in account in one click, for working on the hub locally without making one.
 *
 * Two gates, and both have to hold. `DEMO_LOGIN` must be "1", and it is in no wrangler.jsonc, so
 * production has no such route to reach. The request must also be for localhost, so the var alone
 * is not enough if it ever escapes a .dev.vars into somewhere real. Either one missing answers 404
 * rather than 403: a door that is not open should not announce that it exists.
 *
 * Every call mints a NEW empty account. It is a scratch account and the point of it is starting
 * from nothing — reusing one would accumulate whatever the last session was testing, which is the
 * thing it exists to avoid. They pile up in the local database, which is local.
 *
 * The account has no email and no password: the session cookie is the whole of it, and nothing
 * can sign in as it again once that cookie is gone. It is the only thing left that makes one —
 * `passalong login` asks for an email and a password now, and so does the invite page.
 */
app.post("/v1/auth/demo", async (c) => {
  const host = new URL(c.req.url).hostname;
  const local = host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host === "::1";
  if (c.env.DEMO_LOGIN !== "1" || !local) return c.notFound();
  const id = rid(10);
  await c.env.DB.prepare("INSERT INTO account (id, created, token_hash) VALUES (?, ?, ?)")
    .bind(id, now(), `retired:${rid(24)}`)
    .run();
  return c.json({ account: id, demo: true }, 201, { "set-cookie": await startSession(c, id) });
});

// ---- looking at a customer's hub (support-view.ts) ----------------------------------------------

/** Where superadmin's link lands: it works once, and becomes this address's own sign-in. */
app.get("/v1/view/enter", async (c) => {
  if (!isViewHost(hostOf(c))) return err(c, 404, "Not found.");
  const sid = rand(40);
  const open = await enterView(c.env.DB, c.req.query("ticket") || "", sid, now());
  c.header("cache-control", "no-store");
  c.header("referrer-policy", "no-referrer");
  c.header("set-cookie", open ? sessionCookie(sid, c.req.url) : clearCookie(c.req.url));
  return c.redirect("/hub", 302);
});

app.get("/v1/view", async (c) => {
  const view = isViewHost(hostOf(c))
    ? await viewOf(c.env.DB, readCookie(c.req.header("cookie"), SESSION_COOKIE), now())
    : null;
  return view
    ? c.json({ name: view.name, until: view.expires })
    : err(c, 404, "Nobody's hub is being viewed.");
});

app.post("/v1/view/leave", async (c) => {
  await endView(c.env.DB, readCookie(c.req.header("cookie"), SESSION_COOKIE), now());
  return c.json({ ok: true }, 200, { "set-cookie": clearCookie(c.req.url) });
});

app.post("/v1/auth/logout", async (c) => {
  const sid = readCookie(c.req.header("cookie"), SESSION_COOKIE);
  // Signing out of superadmin ends any customer's hub still open from it.
  if (sid && isSuperadminHost(hostOf(c)))
    await c.env.DB.prepare(
      `UPDATE support_view SET expires = ?1 WHERE expires > ?1
        AND admin_id = (SELECT account_id FROM session WHERE hash = ?2)`,
    )
      .bind(now(), await sha256(sid))
      .run();
  if (sid)
    await c.env.DB.prepare("DELETE FROM session WHERE hash = ?")
      .bind(await sha256(sid))
      .run();
  return c.json({ ok: true }, 200, { "set-cookie": clearCookie(c.req.url) });
});

/**
 * Claiming an account, or changing the password on one. Anonymous accounts — the ones `passalong
 * login` and invite links used to create — start with no email and no password; this is how they
 * become something you can sign in to. Both ask up front now, so what is left here is the accounts
 * made before that, which still need a way in.
 */
app.post("/v1/auth/password", async (c) => {
  const account = c.get("account");
  const { email, password } = await cred(c);
  const me = await c.env.DB.prepare("SELECT email, password_hash FROM account WHERE id = ?")
    .bind(account)
    .first<{ email: string; password_hash: string }>();
  const refusal = await passwordRefusal(password);
  if (refusal) return err(c, 400, refusal);
  const address = email || me?.email || "";
  if (!EMAIL_RE.test(address))
    return err(c, 400, "Add an email address so you can sign in with your password.");
  if (address !== me?.email) {
    const taken = await c.env.DB.prepare("SELECT id FROM account WHERE email = ? AND id <> ?")
      .bind(address, account)
      .first();
    if (taken)
      return err(
        c,
        409,
        "Another account already uses that email. Sign in with that email instead, or use a different one.",
      );
  }
  // A changed address is an unproven one: what was verified was the old address.
  await c.env.DB.prepare(
    "UPDATE account SET email = ?, password_hash = ?, email_verified = CASE WHEN email = ? THEN email_verified ELSE '' END WHERE id = ?",
  )
    .bind(address, await hashPassword(password), address, account)
    .run();
  // An anonymous account (an invite link's) getting its first password is someone signing up.
  if (!me?.password_hash) signedUp(c, account, address);
  else if (address !== me?.email) later(c)?.(startVerify(c, account, address).catch(() => {}));
  // Changing a password ends every other session; a stolen one should not outlive the change.
  await c.env.DB.prepare("DELETE FROM session WHERE account_id = ?").bind(account).run();
  return c.json({ email: address }, 200, { "set-cookie": await startSession(c, account) });
});

app.post("/v1/auth/forgot", async (c) => {
  // Before the lookup, so a refusal says nothing about whether the address has an account.
  const refused = await notAPerson(c, "forgot");
  if (refused) return refused;
  const { email } = await cred(c);
  const row = await c.env.DB.prepare(
    "SELECT id FROM account WHERE email = ? AND email <> '' AND suspended_at = ''",
  )
    .bind(email)
    .first<{ id: string }>();
  // A suspended account is sent no link, and the answer below stays the same either way.
  if (row) {
    const code = rand(40);
    await c.env.DB.prepare(
      "INSERT INTO reset (hash, account_id, created, expires) VALUES (?, ?, ?, ?)",
    )
      .bind(
        await sha256(code),
        row.id,
        now(),
        new Date(Date.now() + 3600e3).toISOString(), // an hour is long enough to read an email
      )
      .run();
    await sendReset(c.env, { to: email, url: `${origin(c)}/reset#${code}` });
  }
  // Always the same answer: this endpoint must not say whether an address has an account.
  return c.json({ sent: true });
});

app.post("/v1/auth/reset", async (c) => {
  const b = (await c.req.json().catch(() => ({}))) as { code?: string; password?: string };
  const refusal = await passwordRefusal(b.password || "");
  if (refusal) return err(c, 400, refusal);
  const hash = await sha256(b.code || "");
  const row = await c.env.DB.prepare(
    `SELECT r.account_id, a.suspended_at FROM reset r JOIN account a ON a.id = r.account_id
     WHERE r.hash = ? AND r.used = '' AND r.expires > ?`,
  )
    .bind(hash, now())
    .first<{ account_id: string; suspended_at: string }>();
  if (!row)
    return err(
      c,
      400,
      "That reset link has expired or was already used. Ask for a new one from the sign-in page.",
    );
  if (row.suspended_at) return err(c, 403, SUSPENDED);
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE account SET password_hash = ? WHERE id = ?").bind(
      await hashPassword(b.password as string),
      row.account_id,
    ),
    c.env.DB.prepare("UPDATE reset SET used = ? WHERE hash = ?").bind(now(), hash),
    // The link reached them, which proves the address as well as a verification link would.
    c.env.DB.prepare(
      "UPDATE account SET email_verified = ? WHERE id = ? AND email_verified = ''",
    ).bind(now(), row.account_id),
    // Whoever was signed in before the reset should not still be.
    c.env.DB.prepare("DELETE FROM session WHERE account_id = ?").bind(row.account_id),
  ]);
  return c.json({ ok: true }, 200, { "set-cookie": await startSession(c, row.account_id) });
});

/**
 * Email verification (migrations/0050_email_verify.sql). A link is sent on every signup and every
 * change of address; opening it marks the address proven. Nothing is refused to an unverified
 * account — this records that the address reaches its owner, it does not gate the product.
 */
async function startVerify(c: { env: Env; req: { url: string } }, account: string, email: string) {
  const code = rand(40);
  await c.env.DB.prepare(
    "INSERT INTO email_verify (hash, account_id, email, created, expires) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(
      await sha256(code),
      account,
      email,
      now(),
      new Date(Date.now() + 7 * 86400e3).toISOString(),
    )
    .run();
  await sendVerify(c.env, { to: email, url: `${origin(c)}/v1/auth/verify/${code}` });
}

/** Everything a new account sets off: its verification mail, the admins' alert, Meta's sign-up and PostHog's. Off the response path. */
function signedUp(
  c: {
    env: Env;
    req: { url: string; header(name: string): string | undefined };
    executionCtx: { waitUntil(p: Promise<unknown>): void };
  },
  account: string,
  email: string,
) {
  reportStep(c, "signed_up", account);
  const run = later(c);
  const work = Promise.all([
    startVerify(c, account, email).catch((e) => console.error("verify mail", (e as Error).message)),
    alertAdmins(c.env, { kind: "signed_up", actor_id: account, note: email }),
    metaEvent(c.env, {
      name: "CompleteRegistration",
      email,
      ...browserOf(c),
      url: `${origin(c)}/hub`,
      id: `signup-${account}`,
    }),
  ]);
  if (run) run(work);
}

app.get("/v1/auth/verify/:code", async (c) => {
  const hash = await sha256(c.req.param("code"));
  const row = await c.env.DB.prepare(
    `SELECT v.account_id FROM email_verify v JOIN account a ON a.id = v.account_id
     WHERE v.hash = ? AND v.used = '' AND v.expires > ? AND a.email = v.email`,
  )
    .bind(hash, now())
    .first<{ account_id: string }>();
  if (!row) return c.redirect(`${origin(c)}/hub?verified=expired`, 302);
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE email_verify SET used = ? WHERE hash = ?").bind(now(), hash),
    c.env.DB.prepare("UPDATE account SET email_verified = ? WHERE id = ?").bind(
      now(),
      row.account_id,
    ),
  ]);
  return c.redirect(`${origin(c)}/hub?verified=1`, 302);
});

/** Another link, for someone whose first one expired or never arrived. */
app.post("/v1/auth/verify", async (c) => {
  const account = c.get("account");
  const me = await c.env.DB.prepare("SELECT email, email_verified FROM account WHERE id = ?")
    .bind(account)
    .first<{ email: string; email_verified: string }>();
  if (!me?.email) return err(c, 400, "Add an email address first.");
  if (me.email_verified) return c.json({ verified: true });
  await startVerify(c, account, me.email);
  return c.json({ sent: true });
});

// ---- tokens -----------------------------------------------------------------------------

// A token is a credential for one CLI or MCP server, not the account. Named so you can tell them
// apart, and revocable so a leaked laptop does not cost you everything.
app.get("/v1/tokens", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT id, name, created, last_used FROM token
     WHERE account_id = ? AND revoked = '' ORDER BY created DESC`,
  )
    .bind(c.get("account"))
    .all();
  return c.json({ tokens: results });
});

app.post("/v1/tokens", async (c) => {
  const { name } = (await c.req.json().catch(() => ({}))) as { name?: string };
  const label = (name || "").trim().slice(0, 60) || "untitled";
  const token = `pa_${rand(32)}`;
  const id = rid(10);
  await c.env.DB.prepare(
    "INSERT INTO token (id, account_id, name, hash, created) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(id, c.get("account"), label, await sha256(token), now())
    .run();
  // The only time the plaintext exists outside the caller's machine.
  return c.json({ id, name: label, token }, 201);
});

// ---- signing the CLI in from the browser (migrations/0043_device_login.sql) ---------------------
//
// start: the CLI says who it is and sends the sha256 of a secret it keeps. approve: a signed-in
// person, shown the same short code the terminal shows, says yes. poll: the CLI proves it holds the
// secret and is handed a token, once. Nothing here stores a credential: the token is made at poll.

/** No vowels and nothing that looks like another character, because a person reads this aloud. */
const DEVICE_CODE_ALPHABET = "BCDFGHJKMNPQRSTVWXZ23456789";
const DEVICE_MINUTES = 10;
const DEVICE_INTERVAL = 2;

const deviceCode = (raw: unknown) =>
  String(raw ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 8);

app.post("/v1/device/start", async (c) => {
  if (c.env.ACCOUNT_LIMIT) {
    const ip = c.req.header("cf-connecting-ip") || "unknown";
    const { success } = await c.env.ACCOUNT_LIMIT.limit({ key: `device:${ip}` });
    if (!success)
      return err(c, 429, "Too many sign-in attempts from this address. Try again in a minute.");
  }
  const body = (await c.req.json().catch(() => ({}))) as { challenge?: unknown; label?: unknown };
  const challenge = typeof body.challenge === "string" ? body.challenge.toLowerCase() : "";
  if (!/^[0-9a-f]{64}$/.test(challenge))
    return err(c, 400, "send `challenge`: the sha256, in hex, of a secret you keep");
  const label =
    (typeof body.label === "string" ? body.label.trim() : "").slice(0, 60) || "a terminal";
  const created = now();
  const expires = new Date(Date.parse(created) + DEVICE_MINUTES * 60_000).toISOString();
  // Anything past its time is dead weight; clearing it here means no job has to.
  await c.env.DB.prepare("DELETE FROM device_login WHERE expires < ?").bind(created).run();
  const id = rid(24);
  const code = rand(8, DEVICE_CODE_ALPHABET);
  await c.env.DB.prepare(
    "INSERT INTO device_login (id, code, challenge, label, created, expires) VALUES (?, ?, ?, ?, ?, ?)",
  )
    .bind(id, code, challenge, label, created, expires)
    .run();
  const shown = `${code.slice(0, 4)}-${code.slice(4)}`;
  return c.json(
    {
      id,
      code: shown,
      url: `${origin(c)}/device?code=${shown}`,
      interval: DEVICE_INTERVAL,
      expires_in: DEVICE_MINUTES * 60,
    },
    201,
  );
});

/** What the approval page shows: who is asking, so a person can tell it from somebody else's. */
app.get("/v1/device/:code", async (c) => {
  const row = await c.env.DB.prepare(
    "SELECT label, expires, account_id FROM device_login WHERE code = ? AND expires > ?",
  )
    .bind(deviceCode(c.req.param("code")), now())
    .first<{ label: string; expires: string; account_id: string }>();
  if (!row) return err(c, 404, "This sign-in link has expired. Run `passalong login` again.");
  return c.json({ label: row.label, expires: row.expires, approved: Boolean(row.account_id) });
});

app.post("/v1/device/approve", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { code?: unknown };
  const res = await c.env.DB.prepare(
    "UPDATE device_login SET account_id = ? WHERE code = ? AND expires > ? AND account_id = ''",
  )
    .bind(c.get("account"), deviceCode(body.code), now())
    .run();
  if (!res.meta.changes)
    return err(
      c,
      404,
      "This sign-in link has expired or was already used. Run `passalong login` again.",
    );
  reportStep(c, "agent_connected", c.get("account"), { from: "computer" });
  return c.json({ approved: true });
});

app.post("/v1/device/poll", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { id?: unknown; verifier?: unknown };
  const row = await c.env.DB.prepare(
    "SELECT challenge, label, expires, account_id FROM device_login WHERE id = ?",
  )
    .bind(typeof body.id === "string" ? body.id : "")
    .first<{ challenge: string; label: string; expires: string; account_id: string }>();
  const verifier = typeof body.verifier === "string" ? body.verifier : "";
  if (!row || row.expires <= now() || (await sha256(verifier)) !== row.challenge)
    return err(c, 410, "This sign-in expired. Run `passalong login` again.");
  if (!row.account_id) return c.json({ pending: true }, 202);
  // Deleted first and made only if that won: two polls cannot both be handed a token.
  const won = await c.env.DB.prepare("DELETE FROM device_login WHERE id = ?")
    .bind(String(body.id))
    .run();
  if (!won.meta.changes) return err(c, 410, "This sign-in was already collected.");
  const token = `pa_${rand(32)}`;
  await c.env.DB.prepare(
    "INSERT INTO token (id, account_id, name, hash, created) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(rid(10), row.account_id, row.label, await sha256(token), now())
    .run();
  count(c, "device_login", {});
  return c.json({ account: row.account_id, token });
});

app.delete("/v1/tokens/:id", async (c) => {
  const { meta } = await c.env.DB.prepare(
    "UPDATE token SET revoked = ? WHERE id = ? AND account_id = ? AND revoked = ''",
  )
    .bind(now(), c.req.param("id"), c.get("account"))
    .run();
  if (!meta.changes) return err(c, 404, "That token doesn't exist or was already revoked.");
  return c.json({ id: c.req.param("id"), revoked: true });
});

// ---- the owner's admin hub (admin-users.ts says why it is not operator-only) -------------------
// The read secret is checked in each route, not a middleware on the prefix: the hub's writes will
// be signed with a different secret, and a prefix gate would refuse them for not carrying this one.
const hubRead = (c: { req: { header(n: string): string | undefined }; env: Env }) =>
  hubAllowed(c.req.header("authorization") || "", c.env.ADMIN_SECRET);

app.get("/v1/admin-hub", async (c) => {
  if (!(await hubRead(c))) return err(c, 401, "Unauthorized.");
  // Without a mailer there is nothing to send campaigns with, so the hub is not offered them.
  const manifest = { ...MANIFEST, brand: mailKit.BRAND };
  if (!c.env.EMAIL) return c.json(manifest);
  const from = fromLine(
    c.env.NEWS_FROM || c.env.EMAIL_FROM || "no-reply@passalong.dev",
    c.env.EMAIL_FROM_NAME ?? "Passalong",
  );
  return c.json({ ...manifest, campaigns: { from } });
});

app.get("/v1/admin-hub/users", async (c) => {
  if (!(await hubRead(c))) return err(c, 401, "Unauthorized.");
  return c.json(await adminUsers(c.env.DB, c.req.query()));
});

app.get("/v1/admin-hub/users/:id", async (c) => {
  if (!(await hubRead(c))) return err(c, 401, "Unauthorized.");
  const body = await adminUser(c.env.DB, c.req.param("id"));
  return body ? c.json(body) : err(c, 404, "No such account.");
});

app.get("/v1/admin-hub/users/:id/activity", async (c) => {
  if (!(await hubRead(c))) return err(c, 401, "Unauthorized.");
  const body = await adminActivity(c.env.DB, c.req.param("id"), c.req.query("cursor"));
  return body ? c.json(body) : err(c, 404, "No such account.");
});

/**
 * A write signed by the hub with `ADMIN_WRITE_SECRET` over the raw body, which is why the body is
 * read as text and parsed only after the signature holds. The operator and the body, or the answer.
 */
async function hubWrite(c: {
  env: Env;
  req: { raw: Request; text(): Promise<string> };
}): Promise<{ operator: string; input: Record<string, unknown> } | Response> {
  const raw = await c.req.text();
  const operator = await verifyHubRequest(c.req.raw, raw, c.env.ADMIN_WRITE_SECRET);
  if (!operator) return Response.json({ message: "Unauthorized." }, { status: 401 });
  let input: unknown = {};
  try {
    input = raw ? JSON.parse(raw) : {};
  } catch {}
  if (!input || typeof input !== "object" || Array.isArray(input))
    return Response.json({ ok: false, error: "The body must be a JSON object." }, { status: 400 });
  return { operator, input: input as Record<string, unknown> };
}

/** One action on one account, from the owner's admin hub or from superadmin. */
async function actOn(
  c: HonoCtx,
  id: string,
  action: string,
  operator: string,
  input: Record<string, unknown>,
): Promise<Response> {
  if (action === "delete") {
    const gone = await deleteAccount(c.env.DB, id, {
      at: now(),
      owners: c.env.ADMIN_ACCOUNTS,
      bucket: c.env.SHOTS,
      keys: { shot: shotKey, attachment: attachmentKey, file: fileKey },
    });
    if ("error" in gone) return c.json({ ok: false, error: gone.error }, gone.status);
    // Best effort: the account is gone whether or not the mail goes.
    if (gone.email) await sendDeleted(c.env, { to: gone.email }).catch(() => {});
    return c.json({ ok: true, user: null });
  }
  const done = await adminAction(c.env.DB, id, action, input, {
    operator,
    at: now(),
    owners: c.env.ADMIN_ACCOUNTS,
    give: gift,
  });
  if ("error" in done) return c.json({ ok: false, error: done.error }, done.status);
  // Best effort: the suspension stands whether or not the mail goes.
  if (action === "suspend" && input.notify === true && done.user.email)
    await sendSuspended(c.env, { to: done.user.email }).catch(() => {});
  return c.json(done);
}

app.post("/v1/admin-hub/users/:id/actions/:action", async (c) => {
  const w = await hubWrite(c);
  if (w instanceof Response) return w;
  return actOn(c, c.req.param("id"), c.req.param("action"), w.operator, w.input);
});

// Campaigns (CONTRACT.md "Campaigns"): product news written in the hub and sent by this app, with
// its own template, stop links and audience. The hub never sees an address.

app.get("/v1/admin-hub/campaigns/audience", async (c) => {
  if (!(await hubRead(c))) return err(c, 401, "Unauthorized.");
  return c.json(await campaignAudience(c.env.DB));
});

app.get("/v1/admin-hub/campaigns", async (c) => {
  if (!(await hubRead(c))) return err(c, 401, "Unauthorized.");
  return c.json({ campaigns: await campaigns(c.env.DB) });
});

app.get("/v1/admin-hub/campaigns/:id", async (c) => {
  if (!(await hubRead(c))) return err(c, 401, "Unauthorized.");
  const one = await campaign(c.env.DB, c.req.param("id"));
  return one ? c.json(one) : err(c, 404, "No such campaign.");
});

/**
 * One copy to the operator, as everyone will get it. Its stop links point at no token, so pressing
 * them changes nothing, and nothing is recorded. The greeting is the operator's own name here, if
 * they have an account under that email.
 */
app.post("/v1/admin-hub/campaigns/test", async (c) => {
  const w = await hubWrite(c);
  if (w instanceof Response) return w;
  const d = campaignDraft(w.input);
  if ("error" in d) return c.json({ ok: false, error: d.error }, d.status);
  const no = await newsRefusal(c.env);
  if (no) return c.json({ ok: false, error: no }, 503);
  const me = await c.env.DB.prepare(
    "SELECT name FROM account WHERE lower(email) = lower(?) AND deleted_at = ''",
  )
    .bind(w.operator)
    .first<{ name: string }>();
  const ok = await sendNews(c.env, {
    to: w.operator,
    ...d,
    name: me?.name,
    off: `${origin(c)}/news/off`,
    oneClick: `${origin(c)}/v1/news/off`,
    replyTo: NEWS_REPLY_TO,
  });
  return ok
    ? c.json({ ok: true })
    : c.json({ ok: false, error: "The mailer didn't take it. The server log says why." }, 502);
});

/**
 * The mail as recipients get it, greeted as `first_name` (else "there"), for the hub to show.
 * Nothing is sent or recorded, and its stop links point at no token.
 */
app.post("/v1/admin-hub/campaigns/preview", async (c) => {
  const w = await hubWrite(c);
  if (w instanceof Response) return w;
  const d = campaignDraft(w.input);
  if ("error" in d) return c.json({ ok: false, error: d.error }, d.status);
  const m = newsMail(c.env, {
    ...d,
    name: w.input.first_name,
    off: `${origin(c)}/news/off`,
    oneClick: "",
  });
  return c.json({ subject: m.subject, html: m.html });
});

/** Record it and queue everyone it reaches; the once-a-minute cron sends (`sendCampaigns`). */
app.post("/v1/admin-hub/campaigns", async (c) => {
  const w = await hubWrite(c);
  if (w instanceof Response) return w;
  const no = await newsRefusal(c.env);
  if (no) return c.json({ ok: false, error: no }, 503);
  const r = await sendCampaign(c.env.DB, w.input, { id: rid(10), by: w.operator, at: now() });
  if ("error" in r) return c.json({ ok: false, error: r.error }, r.status);
  return c.json(r);
});

// ---- giving a plan away (migrations/0026_gifts.sql) --------------------------------------------
//
// The operator's own routes, and the only ones in the product that are not about work. They are
// here rather than in a separate admin service because there is one deployment and one database,
// and a second Worker to run three statements would be a system to maintain for the rest of time.
//
// `ADMIN_ACCOUNTS` is the whole of the gate. Unset — which is what every deployment that has not
// been told otherwise has — means these routes answer 404 to everyone, so nothing about them is
// discoverable on a deployment that does not use them.

/** 404, not 403: an operator route nobody is the operator of does not exist as far as callers go. */
async function operator(c: Ctx & { env: Env }): Promise<string | null> {
  const account = c.get("account");
  return (await isAdmin(c.env.DB, c.env.ADMIN_ACCOUNTS, account)) ? account : null;
}

/**
 * Who the role itself answers to: only an account the deployment names in `ADMIN_ACCOUNTS`.
 *
 * A super runs the product and cannot decide who else may, so an admin session left open cannot
 * leave a permanent second owner behind. Changing that list is changing the deployment, which is
 * the point: it is the one act in the product that no session can perform.
 *
 * A super who is not the owner is told why; anybody else still gets the 404 that says nothing.
 */
async function platformOwner(
  c: Ctx & { env: Env },
): Promise<{ id: string } | { refuse: 403 | 404 }> {
  const account = c.get("account");
  if (isPlatformOwner(c.env.ADMIN_ACCOUNTS, account)) return { id: account };
  return { refuse: (await operator(c)) ? 403 : 404 };
}

// What happened and what to do about it. Why it works this way is in platformOwner() above; an
// error is not where somebody wants the reasoning.
const NOT_THE_OWNER =
  "Only the owner account can add or remove an admin. Add your id to ADMIN_ACCOUNTS on the " +
  "deployment, or ask whoever can.";

/**
 * Make an account that exists to run the product, and hand back the two ways into it.
 *
 * A separate account on purpose: admin work is then never done by the account that also publishes
 * work, so a compromised working session cannot comp anybody, and the log of who did what says
 * which hat was on. It signs in like any other account — that is the whole point of the role being
 * a column — so nothing new is issued and nothing new can leak: a token for the CLI, and a link to
 * set a password for the hub, each shown exactly once.
 *
 * The link is the existing password-reset link, because "set your first password" and "set a new
 * one" are the same act against the same table, and a second one-time-code path is a second place
 * for an expiry bug to live.
 */
app.post("/v1/admin/accounts", async (c) => {
  const owner = await platformOwner(c);
  if ("refuse" in owner)
    return err(c, owner.refuse, owner.refuse === 403 ? NOT_THE_OWNER : "Not found.");
  const by = owner.id;
  const { email } = (await c.req.json().catch(() => ({}))) as { email?: string };
  const address = (email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(address)) return err(c, 400, NOT_AN_EMAIL);
  const taken = await c.env.DB.prepare("SELECT id FROM account WHERE email = ?")
    .bind(address)
    .first();
  if (taken)
    return err(
      c,
      409,
      "There's already an account with that email. Make the existing one a super instead.",
    );

  const id = rid(10);
  const code = rand(40);
  const at = now();
  await c.env.DB.batch([
    // token_hash is the retired identity column, as in POST /v1/accounts. See migration 0005.
    c.env.DB.prepare(
      `INSERT INTO account (id, created, token_hash, email, role, role_since, role_by)
       VALUES (?, ?, ?, ?, 'super', ?, ?)`,
    ).bind(id, at, `retired:${rid(24)}`, address, at, by),
    c.env.DB.prepare(
      "INSERT INTO reset (hash, account_id, created, expires) VALUES (?, ?, ?, ?)",
    ).bind(await sha256(code), id, at, new Date(Date.now() + 24 * 3600e3).toISOString()),
  ]);
  // Mailed as well when the deployment can send, so the person it is for gets it without the
  // operator copying a link out of a terminal into a chat window.
  await sendReset(c.env, { to: address, url: `${origin(c)}/reset#${code}` }).catch(() => {});
  count(c, "account_created", { kind: "super" });
  await did(c, "admin_new", { subject: id });
  return c.json(
    {
      account: id,
      email: address,
      role: "super",
      // A day, not an hour: this one is handed over rather than clicked on the spot.
      password_url: `${origin(c)}/reset#${code}`,
      expires: new Date(Date.now() + 24 * 3600e3).toISOString(),
    },
    201,
  );
});

/**
 * Who somebody might mean, for the fields that ask for a person or a team.
 *
 * Operator-only like the rest: this searches every account on the deployment, which is nobody
 * else's business. It is deliberately not the team picker — a plan is given to a customer, who is
 * in no team of yours.
 */
app.get("/v1/admin/people", async (c) => {
  return c.json(await findPeople(c.env.DB, c.req.query("q") || ""));
});

// ---- the authenticator app -------------------------------------------------------------------

/** Encrypted with the deployment's key, and a label, so nothing sealed elsewhere opens as one. */
function sealer(env: Env) {
  const key = `${env.CODE_KEY}:second`;
  return { seal: (t: string) => seal(key, t), open: (t: string) => unseal(key, t) };
}
const NO_CODE_KEY =
  "This server can't keep an authenticator app yet: CODE_KEY isn't set (docs/DEPLOY.md).";

/** Write down what an admin did. Never the reason it failed: the thing itself is already done. */
const did = (
  c: HonoCtx,
  action: AdminAct,
  more: { subject?: string; kind?: "account" | "team"; detail?: string } = {},
) =>
  record(c.env.DB, { by: c.get("account"), action, at: now(), ...more }).catch((e) =>
    console.error("admin event not recorded", action, e),
  );

app.get("/v1/admin/second", async (c) =>
  c.json(await secondState(c.env.DB, c.get("account"), c.get("second") ?? "", now())),
);

/** A secret to scan. Refused once an app is set up, so a password alone can't put another in its place. */
app.post("/v1/admin/second/setup", async (c) => {
  if (!c.env.CODE_KEY) return err(c, 409, NO_CODE_KEY);
  const me = await c.env.DB.prepare("SELECT email FROM account WHERE id = ?")
    .bind(c.get("account"))
    .first<{ email: string }>();
  const made = await startSecond(
    c.env.DB,
    c.get("account"),
    me?.email || c.get("account"),
    now(),
    sealer(c.env),
  );
  return made ? c.json(made) : err(c, 409, "An authenticator app is already set up.");
});

/** The code that lets this sign-in in. The first one ever also answers with the recovery codes. */
app.post("/v1/admin/second", async (c) => {
  if (!c.env.CODE_KEY) return err(c, 409, NO_CODE_KEY);
  const { code } = (await c.req.json().catch(() => ({}))) as { code?: unknown };
  const r = await checkSecond(c.env.DB, c.get("account"), String(code ?? ""), now(), sealer(c.env));
  if (!r.ok) return err(c, r.status, r.error);
  await c.env.DB.prepare("UPDATE session SET second = ? WHERE hash = ?")
    .bind(now(), await sha256(readCookie(c.req.header("cookie"), SESSION_COOKIE)))
    .run();
  await did(
    c,
    r.how === "set_up" ? "second_set_up" : r.how === "recovery" ? "recovery" : "signed_in",
  );
  return c.json({ passed: true, recovery: r.recovery ?? null });
});

/** Take the app off, to set up another. It asks for a code again, for a screen left open. */
app.post("/v1/admin/second/change", async (c) => {
  if (!stillPassed(c.get("second") ?? "", now())) return err(c, 403, "Give a code first.");
  const { code } = (await c.req.json().catch(() => ({}))) as { code?: unknown };
  const r = await checkSecond(c.env.DB, c.get("account"), String(code ?? ""), now(), sealer(c.env));
  if (!r.ok) return err(c, r.status, r.error);
  await dropSecond(c.env.DB, c.get("account"));
  await did(c, "second_changed");
  return c.json({ ok: true });
});

/** How Passalong is doing. Whether email is paused comes with it, because nobody may miss that. */
app.get("/v1/admin/overview", async (c) => {
  const [counts, mail] = await Promise.all([overview(c.env.DB, now()), mailState(c.env.DB)]);
  return c.json({ ...counts, mail_paused: mail.paused, mail_stopped: mail.stopped.length });
});

/** How businesses use support, for ?days= 7, 30 or 90. Counts only (admin-analytics.ts). */
app.get("/v1/admin/analytics", async (c) =>
  c.json(await analytics(c.env.DB, c.req.query("days"), now())),
);

app.get("/v1/admin/users", async (c) => {
  return c.json(await adminUsers(c.env.DB, c.req.query()));
});

/** One account, and whether it runs Passalong, which decides what can be done to it. */
app.get("/v1/admin/users/:id", async (c) => {
  const id = c.req.param("id");
  const body = await adminUser(c.env.DB, id);
  if (!body) return err(c, 404, "There's no account here. It may have been deleted.");
  return c.json({ ...body, admin: await isAdmin(c.env.DB, c.env.ADMIN_ACCOUNTS, id) });
});

app.get("/v1/admin/users/:id/activity", async (c) => {
  const body = await adminActivity(c.env.DB, c.req.param("id"), c.req.query("cursor"));
  return body ? c.json(body) : err(c, 404, "There's no account here. It may have been deleted.");
});

/**
 * Sign out, suspend, unsuspend, give a plan, delete. Never an admin's account: the role comes off
 * first, so one admin cannot shut another out, or themself. Deleting names the account again in
 * `confirm`, since nothing brings it back.
 */
app.post("/v1/admin/users/:id/actions/:action", async (c) => {
  const by = c.get("account");
  const { id, action } = c.req.param();
  const input = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!input || typeof input !== "object" || Array.isArray(input))
    return err(c, 400, "The body must be a JSON object.");
  const who = await c.env.DB.prepare("SELECT email FROM account WHERE id = ? AND deleted_at = ''")
    .bind(id)
    .first<{ email: string }>();
  if (!who) return err(c, 404, "There's no account here. It may have been deleted.");
  if (
    !["comp", "unsuspend"].includes(action) &&
    (await isAdmin(c.env.DB, c.env.ADMIN_ACCOUNTS, id))
  )
    return err(c, 409, "This account runs Passalong. Remove it from Admins first.");
  if (action === "delete" && input.confirm !== (who.email || id))
    return err(c, 400, `Type ${who.email ? "their email" : "the account id"} to delete it.`);
  const me = await c.env.DB.prepare("SELECT email FROM account WHERE id = ?")
    .bind(by)
    .first<{ email: string }>();
  console.log("superadmin", action, id, "by", by);
  const res = await actOn(c, id, action, me?.email || by, input);
  if (res.ok) {
    await did(c, action as AdminAct, {
      subject: id,
      detail: typeof input.reason === "string" ? input.reason.trim() : "",
    });
    return res;
  }
  const { error } = (await res.json()) as { error: string };
  return err(c, res.status as 400 | 404 | 409, error);
});

/**
 * Look at a customer's hub as they see it (support-view.ts): the link to open, once, within a minute.
 * Never an admin's, like every other action on an account.
 */
app.post("/v1/admin/users/:id/view", async (c) => {
  const id = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as { reason?: unknown };
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 400) : "";
  if (!reason) return err(c, 400, "Say why you need to look.");
  if (!(await adminUser(c.env.DB, id)))
    return err(c, 404, "There's no account here. It may have been deleted.");
  if (await isAdmin(c.env.DB, c.env.ADMIN_ACCOUNTS, id))
    return err(c, 409, "This account runs Passalong, so its hub can't be viewed.");
  const ticket = rand(40);
  // Written down first and not best effort: nobody looks without a record of it.
  await record(c.env.DB, {
    by: c.get("account"),
    action: "view",
    at: now(),
    subject: id,
    detail: reason,
  });
  await startView(c.env.DB, {
    id: rid(12),
    ticket,
    admin: c.get("account"),
    account: id,
    reason,
    at: now(),
  });
  const at = viewOrigin(`${new URL(c.req.url).protocol}//${hostOf(c)}`);
  return c.json({ url: `${at}/v1/view/enter?ticket=${ticket}` }, 201, {
    "cache-control": "no-store",
  });
});

app.get("/v1/admin/subscriptions", async (c) =>
  c.json({
    ...(await subscriptions(c.env.DB, c.req.query())),
    mode: modeOf(c.env.BACHS_SECRET || ""),
  }),
);

app.get("/v1/admin/teams", async (c) => c.json(await teams(c.env.DB, c.req.query())));

/** What admins did, newest first, or what was done to one account (`subject`). */
app.get("/v1/admin/events", async (c) => c.json(await adminEvents(c.env.DB, c.req.query())));

/** Outgoing email: whether it is paused, and who has reached the hourly limit (mail-send.ts). */
app.get("/v1/admin/mail", async (c) => {
  return c.json(await mailState(c.env.DB));
});

/** Pause all email but password resets and confirmations, or turn it back on: `{ paused }`. */
app.put("/v1/admin/mail", async (c) => {
  const by = c.get("account");
  const { paused } = (await c.req.json().catch(() => ({}))) as { paused?: unknown };
  if (typeof paused !== "boolean") return err(c, 400, "`paused` is true or false.");
  await pauseMail(c.env.DB, paused, by, now());
  await did(c, paused ? "mail_pause" : "mail_resume");
  return c.json(await mailState(c.env.DB));
});

/** Who runs the product. */
app.get("/v1/admin/accounts", async (c) => {
  return c.json({ supers: await superAccounts(c.env.DB) });
});

/** Make an account that already exists a super. */
app.put("/v1/admin/accounts/:id", async (c) => {
  const owner = await platformOwner(c);
  if ("refuse" in owner)
    return err(c, owner.refuse, owner.refuse === 403 ? NOT_THE_OWNER : "Not found.");
  const by = owner.id;
  const who = await findSubject(c.env.DB, c.req.param("id"));
  if (!who || who.kind !== "account") return err(c, 404, `no account "${c.req.param("id")}"`);
  await makeSuper(c.env.DB, { account: who.id, by, at: now() });
  await did(c, "admin_add", { subject: who.id });
  return c.json({ account: who.id, name: who.name, role: "super" });
});

/** Take the role back. The account keeps everything else it has. */
app.delete("/v1/admin/accounts/:id", async (c) => {
  const owner = await platformOwner(c);
  if ("refuse" in owner)
    return err(c, owner.refuse, owner.refuse === 403 ? NOT_THE_OWNER : "Not found.");
  const by = owner.id;
  const who = await findSubject(c.env.DB, c.req.param("id"));
  if (!who || who.kind !== "account") return err(c, 404, `no account "${c.req.param("id")}"`);
  const r = await unSuper(c.env.DB, { account: who.id, by, at: now() });
  if ("error" in r) return err(c, r.status, r.error);
  await did(c, "admin_remove", { subject: who.id });
  return c.json({ account: who.id, name: who.name, role: "" });
});

/**
 * Take off an admin's authenticator app, for somebody who lost their phone and their recovery codes.
 * They set up another the next time they sign in. The owner's to do, like the role, and not for
 * themself: an open screen is not proof of a phone.
 */
app.delete("/v1/admin/accounts/:id/second", async (c) => {
  const owner = await platformOwner(c);
  if ("refuse" in owner) return err(c, 403, "Only the owner account can do that.");
  const id = c.req.param("id");
  if (id === owner.id) return err(c, 409, "Change your own from Security, with a code.");
  if (!(await isAdmin(c.env.DB, c.env.ADMIN_ACCOUNTS, id)))
    return err(c, 404, "That account isn't an admin.");
  if (!(await dropSecond(c.env.DB, id)))
    return err(c, 409, "They haven't set up an authenticator app.");
  await did(c, "second_reset", { subject: id });
  return c.json({ ok: true });
});

/** Give Solo to a person or Premium to a team, until a date. */
app.post("/v1/admin/gifts", async (c) => {
  const by = c.get("account");
  const body = (await c.req.json().catch(() => ({}))) as {
    to?: string;
    until?: string;
    why?: string;
    seats?: number;
    invoiced?: boolean;
  };
  const invoiced = body.invoiced === true;
  const given = await gift(c.env.DB, {
    to: String(body.to ?? ""),
    until: String(body.until ?? ""),
    why: String(body.why ?? ""),
    seats: Number(body.seats ?? 0),
    invoiced,
    by,
    at: now(),
  });
  if ("error" in given) return err(c, given.status, given.error);
  count(c, "plan_gifted", { kind: given.subject.kind, invoiced });
  await did(c, "gift", {
    subject: given.subject.id,
    kind: given.subject.kind,
    detail:
      `${invoiced ? "Paid by invoice, until" : "Until"} ${given.until.slice(0, 10)}. ${String(body.why ?? "").trim()}`.trim(),
  });
  return c.json({
    id: given.id,
    to: given.subject.name,
    kind: given.subject.kind,
    plan: given.subject.kind === "account" ? "solo" : "team",
    until: given.until,
    seats: given.seats,
  });
});

/** What has been given, newest first, and whether each one is still doing anything. */
app.get("/v1/admin/gifts", async (c) => {
  return c.json({ gifts: await gifts(c.env.DB, { at: now() }) });
});

/** Mark one as paid for by invoice, or as given free. The plan itself stays as it is. */
app.patch("/v1/admin/gifts/:id", async (c) => {
  const { invoiced } = (await c.req.json().catch(() => ({}))) as { invoiced?: unknown };
  if (typeof invoiced !== "boolean") return err(c, 400, "Say whether it's paid by invoice.");
  const r = await setInvoiced(c.env.DB, c.req.param("id"), { invoiced, at: now() });
  if ("error" in r) return err(c, r.status, r.error);
  await did(c, invoiced ? "invoiced" : "invoiced_off", {
    subject: r.subject_id,
    kind: r.subject_kind,
  });
  return c.json({ id: c.req.param("id"), invoiced });
});

/** Take one back. The plan goes to `lapsed`; a subscription bought since is left alone. */
app.delete("/v1/admin/gifts/:id", async (c) => {
  const given = await c.env.DB.prepare(
    "SELECT subject_id AS subject, subject_kind AS kind FROM plan_grant WHERE id = ?",
  )
    .bind(c.req.param("id"))
    .first<{ subject: string; kind: "account" | "team" }>();
  const r = await revokeGift(c.env.DB, c.req.param("id"), { at: now() });
  if ("error" in r) return err(c, r.status, r.error);
  count(c, "plan_gift_revoked", {});
  await did(c, "gift_back", { subject: given?.subject, kind: given?.kind });
  return c.json({ id: c.req.param("id"), revoked: true });
});

// ---- product news ------------------------------------------------------------------------
//
// What changed in Passalong, mailed to everybody who can be reached and has not said no
// (src/announcements.ts, migrations/0075_announcements.sql). Written and sent from superadmin. A send
// is a series of batches the hub asks for until none are left, so it never meets a request's limit
// on calls, and stopping halfway (a closed tab) loses nothing: the next batch carries on.

/** Where a reader's "just reply" goes. Never no-reply@: a reply to news is somebody talking to us. */
const NEWS_REPLY_TO = "support@passalong.dev";
const NO_SUCH_NEWS = "There's no announcement with that id. It may have been deleted.";
const NO_MAIL =
  "Mail isn't set up on this deployment (no EMAIL binding), so nothing can be sent from here.";
const MAIL_PAUSED =
  "All email is paused, so nothing was sent. Turn it back on in Outgoing email first.";

/**
 * Why news cannot be sent now, or "". Asked before anybody is marked as sent it: a stopped email is
 * never sent later, so starting during a pause would use the announcement up on nobody.
 */
const newsRefusal = async (env: Env): Promise<string> =>
  !env.EMAIL ? NO_MAIL : (await mailState(env.DB)).paused ? MAIL_PAUSED : "";

/**
 * One person's copy, with a stop link made for them. The token goes only into this mail; its
 * sha256 is kept, so the link works from any old mail and nothing stored can be used as one.
 */
async function mailNews(
  c: { env: Env; req: { url: string } },
  a: { subject: string; body: string },
  to: { id: string; email: string; name?: string },
): Promise<boolean> {
  const token = rand(32);
  await keepOffLink(c.env.DB, await sha256(token), to.id, now());
  return sendNews(c.env, {
    to: to.email,
    subject: a.subject,
    body: a.body,
    name: to.name,
    off: `${origin(c)}/news/off#t=${token}`,
    oneClick: `${origin(c)}/v1/news/off?t=${token}`,
    replyTo: NEWS_REPLY_TO,
  });
}

/** Every announcement, newest first, how far each got, and who a send would reach now. */
app.get("/v1/admin/announcements", async (c) => {
  return c.json({
    announcements: await announcements(c.env.DB),
    audience: await audience(c.env.DB),
    // Whether anything can be sent at all, so the page says so before somebody writes a mail.
    mail: Boolean(c.env.EMAIL),
  });
});

/** Write one. It is a draft until the first real send. */
app.post("/v1/admin/announcements", async (c) => {
  const by = c.get("account");
  const d = draft((await c.req.json().catch(() => ({}))) as Record<string, unknown>);
  if ("error" in d) return err(c, d.status, d.error);
  const id = rid(10);
  await createAnnouncement(c.env.DB, { id, ...d, by, at: now() });
  return c.json(await announcement(c.env.DB, id), 201);
});

app.put("/v1/admin/announcements/:id", async (c) => {
  const d = draft((await c.req.json().catch(() => ({}))) as Record<string, unknown>);
  if ("error" in d) return err(c, d.status, d.error);
  const r = await updateAnnouncement(c.env.DB, c.req.param("id"), d);
  if ("error" in r) return err(c, r.status, r.error);
  return c.json(await announcement(c.env.DB, c.req.param("id")));
});

app.delete("/v1/admin/announcements/:id", async (c) => {
  const r = await deleteAnnouncement(c.env.DB, c.req.param("id"));
  if ("error" in r) return err(c, r.status, r.error);
  return c.json({ id: c.req.param("id"), deleted: true });
});

/**
 * A mail's HTML as a page for superadmin to frame (0.canonical.ts lets it). A page of its own because
 * superadmin's policy refuses the styles a mail carries on each element; this one allows those and the
 * mail's own pictures, and nothing that runs.
 */
const framed = (c: HonoCtx, html: string) =>
  c.html(html, 200, {
    "content-security-policy": `default-src 'none'; style-src 'unsafe-inline'; img-src ${origin(c)}; frame-ancestors 'self'`,
  });

/** One as it will arrive: the page to look at, or its plain-text half with `?as=text`. */
app.get("/v1/admin/announcements/:id/preview", async (c) => {
  const a = await announcement(c.env.DB, c.req.param("id"));
  if (!a) return err(c, 404, NO_SUCH_NEWS);
  const { subject, body } = a;
  const m = newsMail(c.env, { subject, body, off: `${origin(c)}/news/off`, oneClick: "" });
  return c.req.query("as") === "text"
    ? c.json({ text: m.text.join("\n") })
    : framed(c, m.html ?? "");
});

// ---- the Monday email, sent by hand ------------------------------------------------------------

/** How long support waits before each thing it does by itself, for every app (support-times.ts). */
app.get("/v1/admin/support-times", async (c) => c.json(await supportTimes(c.env.DB)));
app.put("/v1/admin/support-times", async (c) => {
  const times = readTimes(await c.req.json().catch(() => null));
  if (typeof times === "string") return err(c, 400, times);
  const changed = await saveTimes(c.env.DB, times, now());
  if (changed) await did(c, "support_times", { detail: changed });
  return c.json(times);
});
/** The same, for the hub to say in its settings. */
app.get("/v1/support-times", async (c) => c.json(await supportTimes(c.env.DB)));

/** People in one request: each is about ten calls, and one request can only make so many. */
const WEEK_BATCH = 25;

/** The week, and who is still to have it. */
app.get("/v1/admin/week", async (c) => {
  const at = now();
  const { from, to } = lastWeek(at);
  const [left, no] = await Promise.all([weekLeft(c.env, at), newsRefusal(c.env)]);
  return c.json({ from, name: weekName(from, to), left, refused: no });
});

/** How the letter looks, with made-up numbers. */
app.get("/v1/admin/week/preview", (c) => {
  const { from, to } = lastWeek(now());
  return framed(c, weekMail(sampleWeek(from, to), origin(c)).html);
});

/** The same made-up letter, to the admin's own address. Nothing is recorded. */
app.post("/v1/admin/week/test", async (c) => {
  const no = await newsRefusal(c.env);
  if (no) return err(c, 503, no);
  const me = await c.env.DB.prepare("SELECT email FROM account WHERE id = ?")
    .bind(c.get("account"))
    .first<{ email: string }>();
  if (!me?.email) return err(c, 400, "Your account has no email. Add one in Settings first.");
  const { from, to } = lastWeek(now());
  const m = weekMail(sampleWeek(from, to), origin(c));
  if (!(await sendMail(c.env, me.email, `[Test] ${m.subject}`, m.lines, m.html)))
    return err(c, 502, "The mailer didn't take it. The server log says why.");
  return c.json({ to: me.email });
});

/**
 * The real one. `{ to }` sends one person theirs, again if they have had it. `{ from }` sends the next
 * batch of everyone who has not, and names the week, so a page left open over a weekend can't send one
 * it never showed.
 */
app.post("/v1/admin/week/send", async (c) => {
  const no = await newsRefusal(c.env);
  if (no) return err(c, 503, no);
  const body = (await c.req.json().catch(() => ({}))) as { to?: unknown; from?: unknown };
  const at = now();
  const { from, to } = lastWeek(at);
  if (typeof body.to === "string" && body.to.trim()) {
    const who = await findSubject(c.env.DB, body.to);
    if (who?.kind !== "account") return err(c, 404, "Choose one person's account.");
    const ok = await sendWeekTo(c.env, who.id, at);
    if (ok === null)
      return err(
        c,
        409,
        `${who.name} has nothing to be told about last week, or has turned this email off.`,
      );
    if (!ok) return err(c, 502, "The mailer didn't take it. The server log says why.");
    await did(c, "week_one", { subject: who.id });
    return c.json({ sent: 1, name: who.name });
  }
  if (body.from !== from) return err(c, 409, "A new week has begun. Reload the page first.");
  const r = await sendWeek(c.env, at, WEEK_BATCH);
  if (r.sent)
    await did(c, "week_send", {
      detail: `${weekName(from, to)}, to ${r.sent} ${r.sent === 1 ? "person" : "people"}`,
    });
  return c.json(r);
});

/** Send it to yourself first. Your own address, whatever your news setting; nothing is recorded. */
app.post("/v1/admin/announcements/:id/test", async (c) => {
  const by = c.get("account");
  const a = await announcement(c.env.DB, c.req.param("id"));
  if (!a) return err(c, 404, NO_SUCH_NEWS);
  const no = await newsRefusal(c.env);
  if (no) return err(c, 503, no);
  const me = await c.env.DB.prepare("SELECT id, email, name FROM account WHERE id = ?")
    .bind(by)
    .first<{ id: string; email: string; name: string }>();
  if (!me?.email) return err(c, 400, "Your account has no email. Add one in Settings first.");
  const ok = await mailNews(c, { subject: `[Test] ${a.subject}`, body: a.body }, me);
  if (!ok) return err(c, 502, "The mailer didn't take it. The server log says why.");
  return c.json({ to: me.email });
});

/**
 * The next batch of the real send: up to `BATCH` people who can be reached and have not had it.
 * The first one freezes the text. `{ retry: true }` puts back whoever the mailer refused, so they
 * are tried again. Answers with what this batch did and how many are left.
 */
app.post("/v1/admin/announcements/:id/send", async (c) => {
  const by = c.get("account");
  const id = c.req.param("id");
  const a = await announcement(c.env.DB, id);
  if (!a) return err(c, 404, NO_SUCH_NEWS);
  const no = await newsRefusal(c.env);
  if (no) return err(c, 503, no);
  const body = (await c.req.json().catch(() => ({}))) as { retry?: boolean };
  if (body.retry)
    await c.env.DB.prepare("DELETE FROM announcement_sent WHERE announcement_id = ? AND ok = 0")
      .bind(id)
      .run();
  await startSending(c.env.DB, id, by, now());
  if (!a.started) await did(c, "news_send", { detail: a.subject });
  let sent = 0;
  let failed = 0;
  for (const to of await nextRecipients(c.env.DB, id)) {
    // Another batch already has them: theirs is the one that sends.
    if (!(await claim(c.env.DB, id, to.id, now()))) continue;
    const ok = await mailNews(c, a, to);
    await markSent(c.env.DB, id, to.id, ok);
    if (ok) sent++;
    else failed++;
  }
  if (sent) count(c, "news_sent", { n: sent });
  return c.json({ sent, failed, left: await left(c.env.DB, id) });
});

const PAST_DAYS = 14;

/**
 * Link the recent changes a connection's webhook brought before Passalong could read how they name
 * work (CODE_MATCH_VERSION): once per connection and version, from the hourly sweep. Also a new
 * connection's first look at what is already there. A connection GitHub or GitLab refuses is tried
 * again next hour. Returns how many links were made.
 */
export async function linkPastChanges(env: Env): Promise<number> {
  if (!env.CODE_KEY) return 0;
  const { results } = await env.DB.prepare(
    "SELECT * FROM code_connection WHERE matched < ? LIMIT 20",
  )
    .bind(CODE_MATCH_VERSION)
    .all<CodeConnection>();
  const since = new Date(Date.now() - PAST_DAYS * 24 * 60 * 60 * 1000).toISOString();
  let made = 0;
  for (const k of results) {
    let lists: (PastChange[] | null)[];
    if (k.provider === "github") {
      const token = await githubAppToken(env, k.external_id).catch(() => "");
      lists = [
        token ? await githubPast(token, k.name, since.slice(0, 10)).catch(() => null) : null,
      ];
    } else {
      const token = await gitlabAccess(env, k).catch(() => "");
      const repos = await env.DB.prepare(
        "SELECT project_id, path FROM code_repo WHERE connection_id = ?",
      )
        .bind(k.id)
        .all<{ project_id: string; path: string }>();
      // No projects picked yet: nothing to look through, so it is looked at again once there are.
      if (!repos.results.length) continue;
      lists = await Promise.all(
        repos.results.map((r) =>
          gitlabPast(k.host, token, r.project_id, r.path, since).catch(() => null),
        ),
      );
    }
    for (const list of lists)
      made += await claims.linkPast(
        env.DB,
        k.account_id,
        k.id,
        (list ?? []).map((p) => ({
          ...p,
          provider: k.provider,
          refs: refsOf(p.branch, `${p.title}\n${p.text}`),
        })),
      );
    if (lists.every(Boolean))
      await env.DB.prepare("UPDATE code_connection SET matched = ? WHERE id = ?")
        .bind(CODE_MATCH_VERSION, k.id)
        .run();
  }
  return made;
}

/**
 * GitLab webhooks made before today's events (GITLAB_HOOK_VERSION), given them in place. Hourly,
 * from the sweep; a hook GitLab refuses to change (a token since revoked) is tried again next hour.
 * Returns how many were brought up to date.
 */
export async function updateGitlabHooks(env: Env): Promise<number> {
  if (!env.CODE_KEY) return 0;
  const { results } = await env.DB.prepare(
    `SELECT r.project_id, r.hook_id, k.* FROM code_repo r JOIN code_connection k ON k.id = r.connection_id
      WHERE r.events < ? LIMIT 50`,
  )
    .bind(GITLAB_HOOK_VERSION)
    .all<CodeConnection & { project_id: string; hook_id: string }>();
  let done = 0;
  for (const r of results) {
    const token = await gitlabAccess(env, r).catch(() => "");
    const ok =
      token &&
      (await gitlabEditHook(r.host, token, r.project_id, r.hook_id, r.secret).catch(() => false));
    if (!ok) continue;
    await env.DB.prepare(
      "UPDATE code_repo SET events = ? WHERE connection_id = ? AND project_id = ?",
    )
      .bind(GITLAB_HOOK_VERSION, r.id, r.project_id)
      .run();
    done++;
  }
  return done;
}

/**
 * A batch of the hub's campaigns from the queue, the same claim, mail and mark as a batch above.
 * Called by the once-a-minute cron (apps/web/server/plugins/notices.ts). Returns how many went.
 */
export async function sendCampaigns(env: Env): Promise<number> {
  if (!env.EMAIL) return 0;
  // No request here: the mail's links are built from the deployment's own address.
  const c = { env, req: { url: env.PUBLIC_ORIGIN || "http://localhost" } };
  const texts = new Map<string, { subject: string; body: string } | null>();
  let sent = 0;
  for (const to of await queued(env.DB)) {
    if (!texts.has(to.announcement))
      texts.set(to.announcement, await announcement(env.DB, to.announcement));
    const a = texts.get(to.announcement);
    // Claimed already means superadmin's send reached them first, or an earlier tick died mid-mail.
    if (a && (await claim(env.DB, to.announcement, to.id, now()))) {
      const ok = await mailNews(c, a, to);
      await markSent(env.DB, to.announcement, to.id, ok);
      if (ok) sent++;
    }
    await dequeue(env.DB, to.announcement, to.id);
  }
  if (sent) await track(env, "news_sent", { n: sent }).catch(() => {});
  return sent;
}

/**
 * Stop product news, from a mail's link (the page at /news/off, token in the body) or a mail
 * provider's one-click request (token in the query, RFC 8058). Says yes to a link already used.
 */
app.post("/v1/news/off", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { token?: unknown };
  const token = String(
    typeof body.token === "string" ? body.token : (c.req.query("t") ?? ""),
  ).slice(0, 64);
  if (!token || !(await turnOffByLink(c.env.DB, await sha256(token), now())))
    return err(c, 404, "That link isn't one of ours. Turn product news off in Settings instead.");
  return c.json({ news_mail: false });
});

// ---- identity ---------------------------------------------------------------------------

/**
 * A link's preview, read from the Open Graph tags of the page it points at (unfurl.ts), for the
 * hub's hover card. Signed in only, so this is not a fetcher for anyone on the internet. Kept in the
 * edge cache a day (an empty answer an hour), keyed by a hash of the URL, so a link hovered by a
 * whole team is fetched once; the key's path is never routed, so nothing else can read an entry.
 */
app.get("/v1/unfurl", async (c) => {
  const raw = c.req.query("url") || "";
  const url = new URL(c.req.url);
  const own = [url.hostname];
  if (!unfurlTarget(raw, own)) return c.json({ title: "", description: "", site: "" });
  let later: ((p: Promise<unknown>) => void) | undefined;
  try {
    const ctx = c.executionCtx;
    later = (p) => ctx.waitUntil(p);
  } catch {}
  // Says whether the edge cache answered, so whether previews are being kept can be checked.
  const hit = await cachedPreview(url.origin, raw);
  if (hit) return c.json(hit, 200, { "x-preview": "cached" });
  return c.json(await previewOf(url.origin, raw, own, later), 200, { "x-preview": "read" });
});

app.get("/v1/me", async (c) => {
  const account = c.get("account");
  const me = await c.env.DB.prepare(
    "SELECT id, handle, name, email, email_verified, password_hash, plan, plan_until, plan_invoiced, plan_ends, role, news_mail_off, week_mail_off, recap_zone, notify_off, columns FROM account WHERE id = ?",
  )
    .bind(account)
    .first<
      AccountRow & {
        password_hash: string;
        email_verified: string;
        plan: string;
        plan_until: string;
        plan_invoiced: number;
        plan_ends: string;
        role: string;
        news_mail_off: string;
        week_mail_off: string;
        recap_zone: string;
        notify_off: string;
        columns: string;
      }
    >();
  // A gift that has run out is `lapsed` here too, so the hub says what the ceiling already does.
  const ownPlan = planNow(me?.plan || "free", me?.plan_until, now());
  const mine = await myTeams(c);
  // In a Starter team, its count is the one that limits what this person makes.
  const starter = mine.find((t) => t.plan === "free");
  const room = await quota(c, account, starter?.id ?? "");
  // The plan rides along with the team it belongs to. Without it the hub would have to fetch every
  // team to find out why a limit vanished, and the banner that explains the ceiling is drawn before
  // any team has been opened.
  const teams = mine.map((t) => ({
    slug: t.slug,
    name: t.name,
    role: t.role,
    plan: t.plan,
    columns: columnsOf(t.columns),
    review_first: Boolean(t.review_first),
    // When a plan that won't renew ends, for whoever can renew it: the hub's last-week banner.
    ...(t.role === "owner" && t.plan === "team"
      ? {
          plan_until: t.plan_until || "",
          plan_invoiced: Boolean(t.plan_invoiced),
          plan_ends: t.plan_ends || "",
        }
      : {}),
  }));
  return c.json({
    account,
    handle: me?.handle || "",
    name: me?.name || "",
    display: displayName({ id: account, handle: me?.handle, name: me?.name }),
    email: me?.email || "",
    teams,
    // Its names for the board's columns, for work in no team (columns.ts).
    columns: columnsOf(me?.columns),
    // What is counted: every piece of work ever made, except what a paying team covered (`work_made`),
    // or a Starter team's own count when this person is in one (`starter`).
    work: room.used,
    limit: room.limit,
    starter: Boolean(room.starter),
    // The name, because the number alone cannot say the difference between "no ceiling" and "may
    // sync nothing" — both of which would be a falsy `limit` to anything reading this.
    sync: room.plan,
    // This account's own subscription. Only it lifts the ceiling above: a paid team covers the work
    // sent to it, which `work` leaves out, and nothing else (quota.ts roomOf).
    plan: ownPlan,
    // When it stops, and only for a plan that was given: a bought one ends when the provider says.
    plan_until: me?.plan_until || "",
    // Whether that plan is paid for by invoice, so it is never called a gift (migration 0128).
    plan_invoiced: Boolean(me?.plan_invoiced),
    // When a bought plan that was cancelled stops — it is paid until then (migration 0055).
    plan_ends: me?.plan_ends || "",
    // '' for everybody who uses Passalong, 'super' for whoever runs it (migrations/0027_super.sql).
    // The hub draws the operator section from this; the routes check the database, not this field.
    role: (await isAdmin(c.env.DB, c.env.ADMIN_ACCOUNTS, account)) ? "super" : me?.role || "",
    // Whether this account may make or remove a super, which only the deployment's own list may
    // do. Named for what it permits rather than "owner", which already means something on a team.
    can_make_supers: isPlatformOwner(c.env.ADMIN_ACCOUNTS, account),
    unread: await unreadCount(c.env, account),
    // Whether this account can be signed in to, so the hub can offer to claim an anonymous one.
    // Never the hash itself.
    has_password: Boolean(me?.password_hash),
    // Whether the email on the account was proven to reach its owner. See migrations/0050.
    email_verified: Boolean(me?.email_verified),
    // Whether product news is mailed to this account (0075_announcements.sql). Settings → Notifications.
    news_mail: !me?.news_mail_off,
    // Whether last week's finished work is mailed on Mondays (week.ts). Settings → Notifications.
    week_mail: !me?.week_mail_off,
    // Whose 9 pm the nightly recap is mailed at, like "Africa/Lagos"; '' while it is off (recap.ts).
    recap_zone: me?.recap_zone || "",
    // Settings › Notifications: the `group:channel` pairs turned off, and which channels each group
    // can reach at all, so the grid offers a box only where it does something.
    notify_off: (me?.notify_off || "").split(",").filter(Boolean),
    notify_cells: notifyCells(),
    // Where first-run setup got to (migration 0066, src/setup.ts), so the hub resumes it anywhere.
    setup: await getSetup(c.env.DB, account),
  });
});

/** One setup step done or skipped, or setup put away: `{ step, as }` or `{ dismissed }`. */
app.put("/v1/me/setup", async (c) => {
  const change = await c.req.json().catch(() => ({}));
  const problem = setupProblem(change);
  if (problem) return err(c, 400, problem);
  return c.json({ setup: await saveSetup(c.env.DB, c.get("account"), change as SetupChange) });
});

/**
 * What this account has used of the free tier, and its ceiling.
 *
 * One function, two callers — `/v1/me`, which draws the warning, and the publish path, which
 * refuses the share. They were separate queries counting different things, so the interface
 * warned at a number the server did not enforce.
 */
/**
 * Why new work can't be made: the account is full (`isFull`). Two wordings, because they are fixed
 * differently: the free plan is one piece of work to try Passalong (2026-11-20), used up by making
 * it and not given back by deleting it, so only a plan makes room; no plan at all is the same
 * answer said plainly. Nothing already kept is taken. An agent is asked to say it to the person,
 * who may never open the hub.
 */
function limitRefusal(
  client: string | undefined,
  room: { used: number; starter?: boolean } & Ceiling,
): string {
  const said =
    room.plan === "none"
      ? "Sending work needs a plan. Choose one in Settings."
      : room.starter
        ? `This team has made the Starter plan's ${room.limit} pieces of work, so new work needs ` +
          "Premium. Its owner can choose it in Settings. Everything you have stays: you can " +
          "still read, finish, archive and delete it."
        : `You've used the free plan's ${room.limit === 1 ? "one piece" : `${room.limit} pieces`} ` +
          "of work, so new work needs a plan. Choose one in Settings. Everything you have stays: " +
          "you can still read, finish, archive and delete it.";
  return fromAgent(client)
    ? `${said} Agents: tell the person this in your reply, in these words, and stop: choosing a ` +
        "plan is theirs to do."
    : said;
}

/** Whether a request came from an agent — the CLI, or an MCP server — rather than a person. */
function fromAgent(client: string | undefined): boolean {
  const by = client || "";
  return by === "mcp" || by.startsWith("cli@");
}

/**
 * Said the moment `account`'s work reaches the free plan's warning line or its limit
 * (`limitReached` in quota.ts): by feed, push and mail, to the account, and at the limit also to
 * the owners of its teams that aren't paying, because a Premium plan would cover the work it sends
 * them and is theirs to buy. A paying team's owners can do nothing about work outside it, so they
 * are not told. Called only right after an act that made one more of this account's work count
 * (`into` is the team it went to), so it says each moment once. The wall itself only ever spoke to
 * whoever hit it — most often an agent, mid task — while the person who could pay never opened the
 * hub where the banner is.
 *
 * Never throws: a notice is not worth failing the act that caused it.
 */
async function tellIfLimitReached(c: Ctx, account: string, into = ""): Promise<void> {
  try {
    const room = await quota(c, account, into);
    const kind = limitReached(room.used, room);
    if (!kind) return;
    const note = `${room.used} of ${room.limit}`;
    const base = origin(c);
    // Plans only where there are plans to choose: a page saying "Paid plans aren't available yet"
    // is a dead end to send anybody to.
    const paying = modeOf(c.env.BACHS_SECRET || "") !== "unset";
    // A Starter team's work is the team's: whoever made the piece that reached the line, and its
    // owners, who can choose Premium.
    if (room.starter) {
      const { results } = await c.env.DB.prepare(
        "SELECT account_id FROM membership WHERE team_id = ? AND (role = 'owner' OR account_id = ?)",
      )
        .bind(into, account)
        .all<{ account_id: string }>();
      await alertPeople(
        c.env,
        results.map((r) => r.account_id),
        { kind, actor_id: "", team_id: into, note },
        kind === "at_limit"
          ? "Your team has made Starter's work"
          : "Your team is close to Starter's limit",
        "",
        {
          everyTime: true,
          ...(paying ? { link: { url: `${base}/hub/settings/teams`, label: "See Premium" } } : {}),
          more: "Every piece of work made in the team counts, and deleting one doesn't give it back.",
        },
      );
      return;
    }
    await alertPeople(
      c.env,
      [account],
      { kind, actor_id: "", note },
      kind === "at_limit" ? "You've used your free try" : "You're close to the free plan's limit",
      "",
      {
        everyTime: true,
        ...(paying ? { link: { url: `${base}/hub/settings/plan`, label: "See plans" } } : {}),
        more: "Every piece of work you make counts, and deleting one doesn't give it back.",
      },
    );
    if (kind !== "at_limit") return;
    const { results } = await c.env.DB.prepare(
      `SELECT m.account_id, m.team_id FROM membership m JOIN team t ON t.id = m.team_id
        WHERE m.role = 'owner' AND m.account_id <> ?
          AND m.team_id IN (SELECT team_id FROM membership WHERE account_id = ?)
          AND NOT (t.plan = 'team' AND (t.plan_until = '' OR t.plan_until > ?))`,
    )
      .bind(account, account, now())
      .all<{ account_id: string; team_id: string }>();
    for (const team of new Set(results.map((r) => r.team_id)))
      await alertPeople(
        c.env,
        results.filter((r) => r.team_id === team).map((r) => r.account_id),
        { kind, actor_id: account, team_id: team, note },
        "A teammate has used their free try",
        "",
        {
          everyTime: true,
          link: {
            url: `${base}/hub/settings/teams`,
            label: paying ? "See Premium" : "Open the team",
          },
          more: "Work sent to a team on a paid plan doesn't count toward anyone's free limit.",
        },
      );
  } catch (err) {
    console.error("limit notice", (err as Error).message);
  }
}

/**
 * `account`'s room, for work going to `team` ("" for none, or the account as a whole): roomOf().
 * Work going to a Starter team counts on the team, against STARTER_WORK (`starter`), unless the
 * person's own Solo covers it.
 */
async function quota(
  c: Ctx,
  account: string,
  team = "",
): Promise<{ used: number; starter?: boolean } & Ceiling> {
  const at = now();
  const row = await roomOf(c.env.DB, account, team, at);
  const ceiling = ceilingFor(
    row?.covered,
    row?.own,
    c.env.FREE_SYNC_LIMIT,
    row?.old,
    c.env.FREE_SIGNUP,
    planNow(row?.own_plan ?? "free", row?.own_until, at),
  );
  if (row && row.team_used !== null && ceiling.plan !== "unlimited")
    return { used: row.team_used, plan: "free", limit: STARTER_WORK, starter: true };
  return {
    used: row?.used ?? 0,
    ...ceilingFor(
      row?.covered,
      row?.own,
      c.env.FREE_SYNC_LIMIT,
      row?.old,
      c.env.FREE_SIGNUP,
      // The mirror of planNow(), because this one is a COUNT and cannot be done in TS: a team whose
      // gift has run out is not a team that is paying.
      planNow(row?.own_plan ?? "free", row?.own_until, at),
    ),
  };
}

app.patch("/v1/me", async (c) => {
  const account = c.get("account");
  const patch = (await c.req.json().catch(() => ({}))) as {
    handle?: string;
    name?: string;
    email?: string;
    news_mail?: boolean;
    week_mail?: boolean;
    recap_zone?: string;
    notify_off?: unknown;
  };
  // Product news is its own column with its own rule (announcements.ts), so it is saved on its own
  // and may be the only thing in the patch.
  if (typeof patch.news_mail === "boolean")
    await setNewsMail(c.env.DB, account, patch.news_mail, now());
  if (typeof patch.week_mail === "boolean")
    await setWeekMail(c.env.DB, account, patch.week_mail, now());
  if (typeof patch.recap_zone === "string") {
    const zone = patch.recap_zone.trim();
    if (zone && !zoneOk(zone)) return err(c, 400, "That isn't a time zone.");
    if (zone) {
      const who = await c.env.DB.prepare("SELECT email, email_verified FROM account WHERE id = ?")
        .bind(account)
        .first<{ email: string; email_verified: string }>();
      if (!who?.email) return err(c, 400, "Add your email address first.");
      // It carries what customers wrote, so only to an address that reaches its owner.
      if (!who.email_verified) return err(c, 400, "Confirm your email address first.");
    }
    await setRecapZone(c.env.DB, account, zone, now());
  }
  const off = patch.notify_off === undefined ? null : cleanNotifyOff(patch.notify_off);
  if (patch.notify_off !== undefined && off === null)
    return err(c, 400, "notify_off is a list of group:channel pairs.");
  if (off !== null) await setNotifyOff(c.env.DB, account, off);
  const mail = {
    ...(typeof patch.news_mail === "boolean" ? { news_mail: patch.news_mail } : {}),
    ...(typeof patch.week_mail === "boolean" ? { week_mail: patch.week_mail } : {}),
    ...(typeof patch.recap_zone === "string" ? { recap_zone: patch.recap_zone.trim() } : {}),
    ...(off !== null ? { notify_off: off.split(",").filter(Boolean) } : {}),
  };
  if (
    Object.keys(mail).length &&
    patch.handle === undefined &&
    patch.name === undefined &&
    patch.email === undefined
  )
    return c.json(mail);
  const sets: string[] = [];
  const binds: unknown[] = [];
  if (patch.handle !== undefined) {
    const h = patch.handle.trim().toLowerCase().replace(/^@/, "");
    if (!HANDLE_RE.test(h))
      return err(
        c,
        400,
        "Choose 2 to 31 letters, numbers or dashes, starting with a letter or number.",
      );
    const taken = await c.env.DB.prepare("SELECT id FROM account WHERE handle = ? AND id <> ?")
      .bind(h, account)
      .first();
    if (taken) return err(c, 409, `@${h} is already taken. Try another.`);
    sets.push("handle = ?");
    binds.push(h);
  }
  if (patch.name !== undefined) {
    sets.push("name = ?");
    binds.push(patch.name.trim().slice(0, 80));
  }
  let newEmail = "";
  if (patch.email !== undefined) {
    const e = patch.email.trim().toLowerCase();
    if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return err(c, 400, NOT_AN_EMAIL);
    const was = await c.env.DB.prepare("SELECT email FROM account WHERE id = ?")
      .bind(account)
      .first<{ email: string }>();
    // Addresses are unique (account_email): checked here so a taken one is a reason, not a 500.
    if (e && e !== was?.email) {
      const taken = await c.env.DB.prepare("SELECT id FROM account WHERE email = ? AND id <> ?")
        .bind(e, account)
        .first();
      if (taken)
        return err(
          c,
          409,
          "Another account already uses that email. Sign in with that email instead, or use a different one.",
        );
    }
    sets.push("email = ?");
    binds.push(e);
    // A changed address is an unproven one.
    if (e !== was?.email) {
      sets.push("email_verified = ''");
      newEmail = e;
    }
  }
  if (!sets.length)
    return err(c, 400, "There was nothing to save. Change your handle, name or email first.");
  await c.env.DB.prepare(`UPDATE account SET ${sets.join(", ")} WHERE id = ?`)
    .bind(...binds, account)
    .run();
  if (newEmail) later(c)?.(startVerify(c, account, newEmail).catch(() => {}));
  const me = await c.env.DB.prepare("SELECT id, handle, name, email FROM account WHERE id = ?")
    .bind(account)
    .first<AccountRow>();
  return c.json(me);
});

/** What this account calls the board's columns, for its work in no team. As a team's, below. */
app.patch("/v1/me/columns", async (c) => {
  const account = c.get("account");
  const had = await c.env.DB.prepare("SELECT columns FROM account WHERE id = ?")
    .bind(account)
    .first<{ columns: string }>();
  const patch = columnPatch(await c.req.json().catch(() => null), columnsOf(had?.columns));
  if (typeof patch === "string") return err(c, 400, patch);
  const row = await c.env.DB.prepare(
    "UPDATE account SET columns = json_patch(columns, ?) WHERE id = ? RETURNING columns",
  )
    .bind(JSON.stringify(patch), account)
    .first<{ columns: string }>();
  return c.json({ columns: columnsOf(row?.columns) });
});

// ---- teams ------------------------------------------------------------------------------

/**
 * A new team with its maker as owner. The name is checked by the caller. `first` is written with
 * it, both or neither: sign-up's account.
 */
async function makeTeam(c: Ctx, account: string, clean: string, first: D1PreparedStatement[] = []) {
  const id = rid(10);
  const slug = await newTeam(
    c.env.DB,
    { id, name: clean, account, at: now() },
    (n) => rid(n),
    first,
  );
  count(c, "team_created");
  return { id, slug, name: clean, role: "owner" };
}

app.post("/v1/teams", async (c) => {
  const account = c.get("account");
  const { name } = (await c.req.json().catch(() => ({}))) as { name?: string };
  const clean = (name || "").trim().slice(0, 60);
  if (clean.length < 2) return err(c, 400, "Give the team a name at least 2 characters long.");
  if (slugify(clean).length < 2)
    return err(c, 400, "A team name needs some letters or numbers in it.");
  return c.json(await makeTeam(c, account, clean), 201);
});

app.get("/v1/teams", async (c) => {
  const teams = await myTeams(c);
  return c.json({ teams: teams.map((t) => ({ slug: t.slug, name: t.name, role: t.role })) });
});

/** Rename a team: its owner only, the name and nothing else, so every link to its slug still works. */
app.patch("/v1/teams/:slug", async (c) => {
  const team = await teamBySlug(c, c.req.param("slug"));
  if (!team) return err(c, 404, "You're not in that team any more, or it was deleted.");
  if (team.role !== "owner") return err(c, 403, "Only the team's owner can rename it.");
  const { name } = (await c.req.json().catch(() => ({}))) as { name?: string };
  const clean = (name || "").trim().slice(0, 60);
  if (clean.length < 2) return err(c, 400, "Give the team a name at least 2 characters long.");
  await c.env.DB.prepare("UPDATE team SET name = ? WHERE id = ?").bind(clean, team.id).run();
  return c.json({ slug: team.slug, name: clean });
});

app.get("/v1/teams/:slug", async (c) => {
  const team = await teamBySlug(c, c.req.param("slug"));
  if (!team) return err(c, 404, "You're not in that team any more, or it was deleted.");
  const { results: members } = await c.env.DB.prepare(
    `SELECT a.id, a.handle, a.name, m.role, m.joined FROM membership m JOIN account a ON a.id = m.account_id
     WHERE m.team_id = ? ORDER BY m.joined`,
  )
    .bind(team.id)
    .all<{ id: string; handle: string; name: string; role: string; joined: string }>();
  const n = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM work WHERE team_id = ?")
    .bind(team.id)
    .first<{ n: number }>();
  const chCount = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM team_channel WHERE team_id = ?")
    .bind(team.id)
    .first<{ n: number }>();
  return c.json({
    slug: team.slug,
    name: team.name,
    role: team.role,
    created: team.created,
    // `display` is what a sentence calls them; the id is already what it falls back to.
    members: members.map((m) => ({
      ...m,
      display: displayName(m),
      // The one who made the team: never demoted or removed, so a team cannot be taken from them.
      creator: m.id === team.created_by,
    })),
    work: n?.n ?? 0,
    channels: chCount?.n ?? 0,
    plan: team.plan,
    // A Starter team's work made, against STARTER_WORK (migration 0104).
    made: team.work_made ?? 0,
    // Zero seats on a free plan is not "no room" — seats are simply not what limits that team, so
    // the client reads the plan first. Never the subscription id: it is the provider's handle on a
    // paying customer and nothing in a browser needs it. Whether one exists is enough to offer
    // the billing page, which a given plan has none of.
    seats: team.seats,
    subscribed: !!team.subscription_id,
    plan_ends: team.plan_ends || "",
    plan_until: team.plan_until || "",
    plan_invoiced: Boolean(team.plan_invoiced),
    members_count: members.length,
  });
});

/** What the team calls its board's columns: `{ todo: "Up next" }`, "" for the column's own name. */
app.patch("/v1/teams/:slug/columns", async (c) => {
  const team = await teamBySlug(c, c.req.param("slug"));
  if (!team) return err(c, 404, "You're not in that team any more, or it was deleted.");
  if (team.role !== "owner")
    return err(c, 403, "Only an admin of the team can rename its columns.");
  const patch = columnPatch(await c.req.json().catch(() => null), columnsOf(team.columns));
  if (typeof patch === "string") return err(c, 400, patch);
  // Merged in the database, so two admins naming two columns at once both keep theirs.
  const row = await c.env.DB.prepare(
    "UPDATE team SET columns = json_patch(columns, ?) WHERE id = ? RETURNING columns",
  )
    .bind(JSON.stringify(patch), team.id)
    .first<{ columns: string }>();
  return c.json({ columns: columnsOf(row?.columns) });
});

/** Whether what agents finish in the team waits In review for a person (claims.ts inReview). */
app.patch("/v1/teams/:slug/review", async (c) => {
  const team = await teamBySlug(c, c.req.param("slug"));
  if (!team) return err(c, 404, "You're not in that team any more, or it was deleted.");
  if (team.role !== "owner") return err(c, 403, "Only an admin of the team can change this.");
  const { on } = (await c.req.json().catch(() => ({}))) as { on?: unknown };
  if (typeof on !== "boolean") return err(c, 400, "Send `on` as true or false.");
  await c.env.DB.prepare("UPDATE team SET review_first = ? WHERE id = ?")
    .bind(on ? 1 : 0, team.id)
    .run();
  return c.json({ review_first: on });
});

/**
 * Who is an admin of a team. Stored as `owner`, called admin where a person reads it.
 *
 * Every owner may promote and demote the others and remove members — they are equal — except the
 * person who made the team, who can be neither demoted nor removed: the team is theirs to delete,
 * and an admin they appointed must not be able to take it away from them. A member may always leave.
 */
async function memberOf(c: Ctx, teamId: string, ref: string) {
  const handle = ref.replace(/^@/, "").toLowerCase();
  return c.env.DB.prepare(
    `SELECT a.id, a.handle, m.role FROM membership m JOIN account a ON a.id = m.account_id
      WHERE m.team_id = ?1 AND (a.handle = ?2 OR a.id = ?2)`,
  )
    .bind(teamId, handle)
    .first<{ id: string; handle: string; role: string }>();
}

app.patch("/v1/teams/:slug/members/:who", async (c) => {
  const team = await teamBySlug(c, c.req.param("slug"));
  if (!team) return err(c, 404, "You're not in that team any more, or it was deleted.");
  if (team.role !== "owner") return err(c, 403, "Only an admin of the team can change roles.");
  const body = (await c.req.json().catch(() => ({}))) as { role?: unknown };
  const role =
    body.role === "admin" || body.role === "owner"
      ? "owner"
      : body.role === "member"
        ? "member"
        : "";
  if (!role) return err(c, 400, 'Say which role: "admin" or "member".');
  const who = await memberOf(c, team.id, c.req.param("who"));
  if (!who) return err(c, 404, `${c.req.param("who")} isn't in ${team.name}.`);
  if (who.id === team.created_by && role !== "owner")
    return err(c, 403, `${team.name} was made by this person, so they stay an admin.`);
  if (who.role === role)
    return c.json({ id: who.id, role: who.role === "owner" ? "admin" : "member" });
  await c.env.DB.prepare("UPDATE membership SET role = ? WHERE team_id = ? AND account_id = ?")
    .bind(role, team.id, who.id)
    .run();
  if (role === "owner")
    await notify(c.env, {
      to: who.id,
      kind: "made_admin",
      actor_id: c.get("account"),
      team_id: team.id,
    });
  count(c, role === "owner" ? "member_made_admin" : "member_demoted", {});
  return c.json({ id: who.id, role: role === "owner" ? "admin" : "member" });
});

/** Leave a team, or — for an admin — take somebody out of it. */
app.delete("/v1/teams/:slug/members/:who", async (c) => {
  const team = await teamBySlug(c, c.req.param("slug"));
  if (!team) return err(c, 404, "You're not in that team any more, or it was deleted.");
  const me = c.get("account");
  const who = await memberOf(c, team.id, c.req.param("who"));
  if (!who) return err(c, 404, `${c.req.param("who")} isn't in ${team.name}.`);
  const leaving = who.id === me;
  if (!leaving && team.role !== "owner")
    return err(c, 403, "Only an admin of the team can remove somebody from it.");
  if (who.id === team.created_by)
    return err(
      c,
      403,
      `${team.name} was made by this person. They can delete the team, not leave it.`,
    );
  // What they were holding in this team goes back to waiting, and they leave its groups; what they
  // wrote stays, in the team, where its readers still need it.
  const { results: held } = await c.env.DB.prepare(
    `SELECT c.work_id FROM claim c JOIN work g ON g.id = c.work_id
      WHERE c.account_id = ? AND g.team_id = ?`,
  )
    .bind(who.id, team.id)
    .all<{ work_id: string }>();
  await c.env.DB.batch([
    c.env.DB.prepare(
      "DELETE FROM claim WHERE account_id = ? AND work_id IN (SELECT id FROM work WHERE team_id = ?)",
    ).bind(who.id, team.id),
    c.env.DB.prepare(
      "DELETE FROM group_member WHERE account_id = ? AND group_id IN (SELECT id FROM team_group WHERE team_id = ?)",
    ).bind(who.id, team.id),
    c.env.DB.prepare("DELETE FROM membership WHERE team_id = ? AND account_id = ?").bind(
      team.id,
      who.id,
    ),
  ]);
  if (!leaving)
    await notify(c.env, { to: who.id, kind: "removed", actor_id: me, team_id: team.id });
  count(c, leaving ? "member_left" : "member_removed", {});
  return c.json({ id: who.id, removed: true, released: held.length });
});

/**
 * A team's channels. Owners only, because a channel is a credential for a room.
 *
 * The URL is never read back — anyone holding it can post there, so it is written and then only
 * ever named. What the screen gets instead is whether each one is currently failing, which is the
 * question a list of channels actually has to answer.
 */
app.get("/v1/teams/:slug/channels", async (c) => {
  const team = await teamBySlug(c, c.req.param("slug"));
  if (!team) return err(c, 404, "You're not in that team any more, or it was deleted.");
  const { results } = await c.env.DB.prepare(
    `SELECT id, name, kind, created, failures, last_error, substr(url, 1, 40) AS hint
     FROM team_channel WHERE team_id = ? ORDER BY created`,
  )
    .bind(team.id)
    .all();
  // A leading fragment, not the URL: enough to tell two channels apart at a glance, far short of
  // enough to post to either.
  return c.json({
    channels: results.map((r) => {
      const row = r as Record<string, unknown>;
      const hint = String(row.hint || "");
      let host = "";
      try {
        host = new URL(`${hint}`).hostname;
      } catch {
        host = "";
      }
      return { ...row, hint: undefined, host };
    }),
  });
});

app.post("/v1/teams/:slug/channels", async (c) => {
  const team = await teamBySlug(c, c.req.param("slug"));
  if (!team) return err(c, 404, "You're not in that team any more, or it was deleted.");
  if (team.role !== "owner")
    return err(c, 403, "Only the team's owner can change its channels. Ask them to do it.");
  const body = await c.req
    .json<{ name?: string; url?: string; kind?: string }>()
    .catch(() => ({}) as { name?: string; url?: string; kind?: string });

  // An app gets every move on the team's work as signed JSON (work-events.ts); a room gets news.
  const kind = body.kind === "app" ? "app" : "room";
  const url = String(body.url ?? "").trim();
  if (!webhookAllowed(url)) {
    return err(
      c,
      400,
      kind === "app"
        ? "Paste the full address your app receives events at. It should start with https://."
        : "Paste the full webhook address from Slack, Discord or Google Chat. It should start with https://.",
    );
  }
  const { n } = (await c.env.DB.prepare("SELECT COUNT(*) AS n FROM team_channel WHERE team_id = ?")
    .bind(team.id)
    .first<{ n: number }>()) ?? { n: 0 };
  if (n >= 8) return err(c, 400, "A team can have up to 8 channels. Remove one to add another.");

  const id = rid(12);
  // Shown once, in this answer, like a token: the app needs it to check each post is ours.
  const secret = kind === "app" ? `whsec_${rand(40)}` : "";
  await c.env.DB.prepare(
    "INSERT INTO team_channel (id, team_id, name, url, created, created_by, kind, secret) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(
      id,
      team.id,
      String(body.name || "").slice(0, 60),
      url,
      now(),
      c.get("account"),
      kind,
      secret,
    )
    .run();
  return c.json(
    { channel: { id, name: body.name || "", kind }, ...(secret ? { secret } : {}) },
    201,
  );
});

app.delete("/v1/teams/:slug/channels/:id", async (c) => {
  const team = await teamBySlug(c, c.req.param("slug"));
  if (!team) return err(c, 404, "You're not in that team any more, or it was deleted.");
  if (team.role !== "owner")
    return err(c, 403, "Only the team's owner can change its channels. Ask them to do it.");
  const { meta } = await c.env.DB.prepare("DELETE FROM team_channel WHERE id = ? AND team_id = ?")
    .bind(c.req.param("id"), team.id)
    .run();
  if (!meta.changes)
    return err(c, 404, "That channel has already been removed. Refresh to see the current list.");
  return c.json({ id: c.req.param("id"), removed: true });
});

/** Post a line to one channel so someone can watch it arrive. Owners only. */
app.post("/v1/teams/:slug/channels/:id/test", async (c) => {
  const team = await teamBySlug(c, c.req.param("slug"));
  if (!team) return err(c, 404, "You're not in that team any more, or it was deleted.");
  if (team.role !== "owner") return err(c, 403, "Only the team's owner can test its channels.");
  const channel = await c.env.DB.prepare(
    "SELECT id, url, failures, kind, secret FROM team_channel WHERE id = ? AND team_id = ?",
  )
    .bind(c.req.param("id"), team.id)
    .first<{ id: string; url: string; failures: number; kind: string; secret: string }>();
  if (!channel)
    return err(c, 404, "That channel has already been removed. Refresh to see the current list.");
  if (channel.kind === "app") {
    const body = eventBody({
      event: "test",
      work: "",
      status: "",
      team: team.id,
      url: "",
      at: now(),
    });
    const sent = await postSigned(c.env, channel, body, "test");
    return c.json({ delivered: sent.ok, status: sent.status, error: sent.error });
  }
  const result = await post(
    c.env,
    channel,
    `Passalong is connected to ${team.name}. You'll see work being sent and finished here.`,
  );
  // The channel's own answer, because "it did not arrive" is otherwise unattributable.
  return c.json({ delivered: result.ok, status: result.status, error: result.error });
});

/**
 * A team's groups: the people who do a thing, addressable as one.
 *
 * Readable by any member, because everyone needs to know who `#frontend` is before handing
 * something to it. Changed by owners only, for the same reason the member list is theirs — an
 * address that anyone can redirect is not an address.
 */
app.get("/v1/teams/:slug/groups", async (c) => {
  const team = await teamBySlug(c, c.req.param("slug"));
  if (!team) return err(c, 404, "You're not in that team any more, or it was deleted.");
  const { results } = await c.env.DB.prepare(
    `SELECT g.id, g.slug, g.name, g.created, COALESCE(a.handle, '') AS handle
     FROM team_group g
     LEFT JOIN group_member gm ON gm.group_id = g.id
     LEFT JOIN account a ON a.id = gm.account_id
     WHERE g.team_id = ? AND g.slug NOT LIKE '~%' ORDER BY g.slug, a.handle`,
  )
    .bind(team.id)
    .all<{ id: string; slug: string; name: string; created: string; handle: string }>();
  // One row per membership comes back; the screen wants one row per group with its people on it.
  const byId = new Map<
    string,
    { id: string; slug: string; name: string; created: string; members: string[] }
  >();
  for (const r of results) {
    const g = byId.get(r.id) ?? {
      id: r.id,
      slug: r.slug,
      name: r.name,
      created: r.created,
      members: [],
    };
    if (r.handle) g.members.push(r.handle);
    byId.set(r.id, g);
  }
  return c.json({ groups: [...byId.values()] });
});

app.post("/v1/teams/:slug/groups", async (c) => {
  const team = await teamBySlug(c, c.req.param("slug"));
  if (!team) return err(c, 404, "You're not in that team any more, or it was deleted.");
  if (team.role !== "owner")
    return err(c, 403, "Only the team's owner can change its groups. Ask them to do it.");
  const body = await c.req
    .json<{ slug?: string; name?: string }>()
    .catch(() => ({}) as { slug?: string; name?: string });
  // The same normalisation a tag gets, because this is written by hand in frontmatter and two
  // spellings of one group is two addresses that look like one.
  const wanted = tag(body.slug ?? "");
  if (!wanted) return err(c, 400, "Give the group a name using letters, numbers and dashes.");
  const { n } = (await c.env.DB.prepare(
    "SELECT COUNT(*) AS n FROM team_group WHERE team_id = ? AND slug NOT LIKE '~%'",
  )
    .bind(team.id)
    .first<{ n: number }>()) ?? { n: 0 };
  if (n >= 20) return err(c, 400, "A team can have up to 20 groups. Remove one to add another.");
  const id = rid(12);
  const made = await c.env.DB.prepare(
    "INSERT INTO team_group (id, team_id, slug, name, created) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING",
  )
    .bind(id, team.id, wanted, String(body.name || "").slice(0, 60), now())
    .run();
  if (!made.meta.changes)
    return err(
      c,
      409,
      `${team.name} already has a group called #${wanted}. Choose a different name.`,
    );
  return c.json({ group: { id, slug: wanted, name: body.name || "", members: [] } }, 201);
});

/**
 * Replace a group's membership in one call.
 *
 * Set semantics rather than add/remove: "who is in #frontend" is a list somebody edits, and two
 * endpoints racing over one list is how a person ends up half-added.
 */
app.put("/v1/teams/:slug/groups/:id/members", async (c) => {
  const team = await teamBySlug(c, c.req.param("slug"));
  if (!team) return err(c, 404, "You're not in that team any more, or it was deleted.");
  if (team.role !== "owner")
    return err(c, 403, "Only the team's owner can change its groups. Ask them to do it.");
  const group = await c.env.DB.prepare("SELECT id FROM team_group WHERE id = ? AND team_id = ?")
    .bind(c.req.param("id"), team.id)
    .first<{ id: string }>();
  if (!group) return err(c, 404, "That group has been removed. Refresh to see the current groups.");
  const body = await c.req
    .json<{ handles?: string[] }>()
    .catch(() => ({}) as { handles?: string[] });
  const handles = [
    ...new Set((body.handles ?? []).map((h: string) => String(h).replace(/^@/, "").toLowerCase())),
  ].slice(0, 100);

  // Only people already in the team. A group is a subset of a team, never a way into one.
  const found = handles.length
    ? (
        await c.env.DB.prepare(
          `SELECT a.id, a.handle FROM account a JOIN membership m ON m.account_id = a.id
           WHERE m.team_id = ? AND a.handle IN (${handles.map(() => "?").join(",")})`,
        )
          .bind(team.id, ...handles)
          .all<{ id: string; handle: string }>()
      ).results
    : [];
  const missing = handles.filter((h) => !found.some((f) => f.handle === h));
  if (missing.length)
    return err(
      c,
      400,
      `${missing.map((h) => `@${h}`).join(", ")} ${missing.length === 1 ? "isn't" : "aren't"} ` +
        `in ${team.name}. Invite them to the team first.`,
    );

  const writes = [c.env.DB.prepare("DELETE FROM group_member WHERE group_id = ?").bind(group.id)];
  for (const f of found) {
    writes.push(
      c.env.DB.prepare("INSERT INTO group_member (group_id, account_id) VALUES (?, ?)").bind(
        group.id,
        f.id,
      ),
    );
  }
  await c.env.DB.batch(writes);
  return c.json({ id: group.id, members: found.map((f) => f.handle) });
});

app.delete("/v1/teams/:slug/groups/:id", async (c) => {
  const team = await teamBySlug(c, c.req.param("slug"));
  if (!team) return err(c, 404, "You're not in that team any more, or it was deleted.");
  if (team.role !== "owner")
    return err(c, 403, "Only the team's owner can change its groups. Ask them to do it.");
  // Work already handed to it keep the id: the row says who it went to, and rewriting history
  // to say it went to nobody is a worse answer than naming a group that no longer exists.
  await c.env.DB.prepare("DELETE FROM team_group WHERE id = ? AND team_id = ?")
    .bind(c.req.param("id"), team.id)
    .run();
  return c.json({ id: c.req.param("id"), deleted: true });
});

app.post("/v1/teams/:slug/invites", async (c) => {
  const account = c.get("account");
  const team = await teamBySlug(c, c.req.param("slug"));
  if (!team) return err(c, 404, "You're not in that team any more, or it was deleted.");
  const room = await c.env.DB.prepare(
    "SELECT seats, (SELECT COUNT(*) FROM membership WHERE team_id = ?) AS members FROM team WHERE id = ?",
  )
    .bind(team.id, team.id)
    .first<{ seats: number; members: number }>();
  if (!takesMembers(team.plan) || seatsFull(team.plan, room?.seats, room?.members))
    return err(
      c,
      402,
      team.plan === "free"
        ? team.role === "owner"
          ? `A Starter team holds ${STARTER_SEATS} people, and ${team.name} has ${room?.members}. Choose Premium in Settings for up to ${TEAM_SEATS}.`
          : `${team.name} is full on its Starter plan. Ask ${await ownerName(c, team.id)} to choose Premium.`
        : team.role === "owner"
          ? `${team.name} can't take more people on its plan. Renew it or add a seat in Settings, then invite them.`
          : `${team.name} can't take more people right now. Ask ${await ownerName(c, team.id)} about its plan.`,
    );
  const { email } = (await c.req.json().catch(() => ({}))) as { email?: string };
  const to = (email || "").trim().toLowerCase();
  if (to && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return err(c, 400, NOT_AN_EMAIL);
  const code = rid(12);
  await c.env.DB.prepare(
    "INSERT INTO invite (code, team_id, email, created_by, created) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(code, team.id, to, account, now())
    .run();
  const url = `${origin(c)}/join/${code}`;
  let mailed = false;
  if (to) {
    const me = (await accounts(c, [account])).get(account);
    mailed = await sendInvite(c.env, {
      to,
      team: team.name,
      by: displayName({ id: account, handle: me?.handle, name: me?.name }),
      url,
    });
  }
  return c.json({ code, url, email: to, mailed }, 201);
});

app.post("/v1/invites/:code/accept", async (c) => {
  const account = c.get("account");
  const code = c.req.param("code");
  const inv = await c.env.DB.prepare(
    "SELECT i.*, t.slug, t.name FROM invite i JOIN team t ON t.id = i.team_id WHERE i.code = ?",
  )
    .bind(code)
    .first<{
      team_id: string;
      slug: string;
      name: string;
      used_by: string;
      created_by: string;
    }>();
  if (!inv)
    return err(c, 404, "This invite doesn't work any more. Ask whoever sent it for a new link.");
  const already = await c.env.DB.prepare(
    "SELECT role FROM membership WHERE team_id = ? AND account_id = ?",
  )
    .bind(inv.team_id, account)
    .first<{ role: string }>();
  if (!already) {
    // Seats are counted where somebody joins, not where somebody pays. A count taken at checkout
    // is a count that drifts the first time a member leaves, and the drift is invisible until it
    // has been wrong for a month. An existing member re-opening their invite link is never
    // refused: they already occupy the seat this is protecting.
    const found = await c.env.DB.prepare(
      "SELECT t.plan, t.plan_until, t.seats," +
        " (SELECT COUNT(*) FROM membership WHERE team_id = t.id) AS members" +
        " FROM team t WHERE t.id = ?",
    )
      .bind(inv.team_id)
      .first<{ plan: string; plan_until: string; seats: number; members: number }>();
    const room = found ? asItStands(found, now()) : null;
    if (room && !acceptsNewWork(room.plan))
      return err(
        c,
        402,
        `${inv.name}'s plan has lapsed, so it isn't taking new members right now. ` +
          `Ask ${await ownerName(c, inv.team_id)} to renew it, then open this invite again.`,
      );
    if (room && !takesMembers(room.plan))
      return err(
        c,
        402,
        `${inv.name} isn't on Premium, so it can't take new members. ` +
          `Ask ${await ownerName(c, inv.team_id)} to choose one, then open this invite again.`,
      );
    if (room && seatsFull(room.plan, room.seats, room.members))
      return err(
        c,
        402,
        room.plan === "free"
          ? `${inv.name} is full: a Starter team holds ${STARTER_SEATS} people. ` +
              `Ask ${await ownerName(c, inv.team_id)} to choose Premium, then open this invite again.`
          : `${inv.name} is using all ${room.seats} of its seats. ` +
              `Ask ${await ownerName(c, inv.team_id)} to add a seat, then open this invite again.`,
      );
    await c.env.DB.batch([
      c.env.DB.prepare(
        "INSERT INTO membership (team_id, account_id, role, joined) VALUES (?, ?, 'member', ?)",
      ).bind(inv.team_id, account, now()),
      c.env.DB.prepare(
        "UPDATE invite SET used_by = ?, used = ? WHERE code = ? AND used_by = ''",
      ).bind(account, now(), code),
    ]);
    count(c, "member_joined");
    // Whoever sent the invite is the one waiting to hear it was taken up.
    await notify(c.env, {
      to: inv.created_by,
      kind: "joined",
      actor_id: account,
      team_id: inv.team_id,
    });
  }
  return c.json({
    slug: inv.slug,
    name: inv.name,
    role: already?.role || "member",
    joined: !already,
  });
});

// ---- work -----------------------------------------------------------------------------

// ---- evidence ---------------------------------------------------------------------------

/**
 * A screenshot, stored so a piece of work can point at it.
 *
 * Evidence has to outlive the browser tab it was dropped into: a piece of work travels as markdown, an
 * image in markdown is a URL, and a `blob:` URL is meaningless to everyone but the person who
 * made it. So the bytes go in R2 and the issue's markdown carries `![alt](<origin>/v1/shots/id)`,
 * which the work page already renders as a figure and its CSP already allows.
 *
 * The upload is raw bytes with a content-type, not multipart: there is one file per request and
 * parsing a multipart body to find it would be work in service of nothing.
 */
const SHOT_MAX = 5 * 1024 * 1024;

/**
 * Everything a piece of work points a screenshot from: its own markdown, and the evidence of every hand-in
 * on it. Both are documents somebody wrote, and either is reason enough to keep the file.
 */
async function carriedShots(c: Ctx, work: string, markdown: string) {
  const said = [...(await evidenceOn(c.env.DB, work)), ...(await conversationOn(c.env.DB, work))];
  return [...new Set([...shotIds(markdown), ...said.flatMap(shotIds)])];
}

/**
 * Everything a piece of work points a file at: the same three places as its screenshots. See carriedShots.
 */
async function carriedFiles(c: Ctx, work: string, markdown: string) {
  const said = [...(await evidenceOn(c.env.DB, work)), ...(await conversationOn(c.env.DB, work))];
  return [...new Set([...attachmentIds(markdown), ...said.flatMap(attachmentIds)])];
}

/** The files a piece of writing points at, claimed for the work, and any it let go of released. */
async function claimFiles(c: Ctx, account: string, work: string, text: string, markdown: string) {
  await holdAttachments(c.env.DB, {
    account,
    work,
    mine: attachmentIds(text),
    carried: await carriedFiles(c, work, markdown),
  });
}

/** The screenshots and files a document points at, claimed for it, and any it dropped let go. */
async function claimShots(c: Ctx, account: string, work: string, markdown: string) {
  await holdShots(c.env.DB, {
    account,
    work,
    mine: shotIds(markdown),
    carried: await carriedShots(c, work, markdown),
  });
  await claimFiles(c, account, work, markdown, markdown);
}

/**
 * The screenshots a hand-in's evidence points at, claimed for the work it answers.
 *
 * Evidence is not markdown and lives on the claim, so nothing here was claiming it: a screenshot
 * referenced only from evidence stayed unowned, and the nightly sweep deleted it a day later —
 * leaving the one part of a hand-in a reviewer cannot reconstruct as a broken image.
 */
async function claimEvidenceShots(c: Ctx, account: string, work: string, evidence: string) {
  const ids = shotIds(evidence);
  const files = attachmentIds(evidence);
  if (!ids.length && !files.length) return;
  const row = await c.env.DB.prepare("SELECT markdown FROM work WHERE id = ?")
    .bind(work)
    .first<{ markdown: string }>();
  if (ids.length)
    await holdShots(c.env.DB, {
      account,
      work,
      mine: ids,
      carried: await carriedShots(c, work, row?.markdown || ""),
    });
  if (files.length) await claimFiles(c, account, work, evidence, row?.markdown || "");
}

/**
 * Take a piece of work's evidence with it.
 *
 * R2 first: a bucket object with no row is invisible to everything and costs storage, while a row
 * with no object is a broken image on a page. If the delete half-fails, the second failure mode is
 * the one that is still recoverable.
 */
async function dropShots(c: Ctx, work: string) {
  const { results } = await c.env.DB.prepare("SELECT id, type FROM shot WHERE work_id = ?")
    .bind(work)
    .all<{ id: string; type: string }>();
  if (!results.length) return;
  const bucket = c.env.SHOTS;
  if (bucket) {
    await bucket.delete(results.map((r) => shotKey(r.id, r.type))).catch(() => {
      // The rows go anyway. An object nothing points at is waste; a row pointing at nothing
      // that is gone would be worse.
    });
  }
  await c.env.DB.prepare("DELETE FROM shot WHERE work_id = ?").bind(work).run();
}

/** Take a piece of work's attached files with it, bucket first, for the same reason dropShots does. */
async function dropFiles(c: Ctx, work: string) {
  const { results } = await c.env.DB.prepare("SELECT id, type FROM attachment WHERE work_id = ?")
    .bind(work)
    .all<{ id: string; type: string }>();
  if (!results.length) return;
  if (c.env.SHOTS)
    await c.env.SHOTS.delete(results.map((r) => attachmentKey(r.id, r.type))).catch(() => {});
  await c.env.DB.prepare("DELETE FROM attachment WHERE work_id = ?").bind(work).run();
}

app.post("/v1/shots", async (c) => {
  const account = c.get("account");
  const bucket = c.env.SHOTS;
  if (!bucket) return err(c, 501, "Screenshots can't be uploaded here right now.");

  const type = (c.req.header("content-type") || "").split(";")[0]?.trim() || "";
  const ext = SHOT_TYPES[type];
  if (!ext) return err(c, 415, "That file isn't an image. Use a PNG, JPEG, WebP or GIF.");

  const body = await c.req.arrayBuffer();
  if (!body.byteLength) return err(c, 400, "That file is empty. Choose the image again.");
  if (body.byteLength > SHOT_MAX)
    return err(c, 413, "That image is over 5 MB. Use a smaller screenshot.");

  const shot = await storeShot(c, bucket, account, type, body, c.req.header("x-shot-name") || "");
  return c.json({ shot }, 201);
});

/**
 * Write one screenshot: the object, then the row that says whose it is. Shared by the direct
 * upload and the upload link, so there is one place a shot comes into being.
 */
async function storeShot(
  c: Ctx,
  bucket: R2Bucket,
  account: string,
  type: string,
  body: ArrayBuffer,
  name: string,
) {
  const id = rid(12);
  await bucket.put(shotKey(id, type), body, { httpMetadata: { contentType: type } });
  await c.env.DB.prepare(
    "INSERT INTO shot (id, account_id, work_id, name, type, bytes, created) VALUES (?, ?, '', ?, ?, ?, ?)",
  )
    .bind(id, account, String(name).slice(0, 120), type, body.byteLength, now())
    .run();
  return { id, url: `${origin(c)}/v1/shots/${id}`, type, bytes: body.byteLength };
}

/**
 * Mint an upload link: somewhere an agent's sandbox can send an image it holds as a file.
 *
 * See uploads.ts for why this exists. Minting needs the account, because the link uploads as that
 * account; using it does not, because the thing using it has no credential. Spent and expired links
 * for the account are cleared here rather than on a cron — they are tiny, and this is the only
 * moment anything reads them.
 */
app.post("/v1/uploads", async (c) => {
  const account = c.get("account");
  if (!c.env.SHOTS) return err(c, 501, "Screenshots can't be uploaded here right now.");
  const body = (await c.req.json().catch(() => ({}))) as {
    name?: unknown;
    kind?: unknown;
    project?: unknown;
  };
  // What the link will take: a picture (the default, and what every link was before) or a file.
  let kind = body.kind === "file" ? "file" : "image";
  if (body.project !== undefined) {
    if (typeof body.project !== "string") return err(c, 400, "Send an app id.");
    const project = await visibleProject(c, body.project);
    if (!project) return err(c, 404, "That app isn't available to you.");
    if (!(await writableProject(c, project)))
      return err(
        c,
        402,
        "This team's plan has lapsed. Its apps can still be read, but not changed.",
      );
    kind = `project:${project.id}`;
  }
  const at = now();
  await c.env.DB.prepare("DELETE FROM upload WHERE account_id = ? AND (expires <= ? OR used <> '')")
    .bind(account, at)
    .run();
  const open = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM upload WHERE account_id = ?")
    .bind(account)
    .first<{ n: number }>();
  if (Number(open?.n || 0) >= UPLOAD_OPEN_MAX) {
    return err(
      c,
      429,
      "Too many upload links are open. Use one, or wait ten minutes for them to expire.",
    );
  }
  const token = `${UPLOAD_PREFIX}${rand(32)}`;
  const expires = new Date(Date.now() + UPLOAD_TTL_MS).toISOString();
  const name =
    typeof body.name === "string" ? body.name.replace(/[^\x20-\x7e]/g, "").slice(0, 120) : "";
  await c.env.DB.prepare(
    "INSERT INTO upload (hash, account_id, name, created, expires, kind) VALUES (?, ?, ?, ?, ?, ?)",
  )
    .bind(await sha256(token), account, name, at, expires, kind)
    .run();
  return c.json({ upload_url: `${origin(c)}/v1/uploads/${token}`, expires, kind }, 201);
});

/**
 * Send an image to an upload link. No credential: the link is the authorization, and the
 * middleware lets exactly this shape through (`publicUpload`).
 *
 * Everything that can be checked without the link is checked before the link is spent, so a wrong
 * file does not burn it. Spending is one conditional UPDATE, so two uploads racing for the same link
 * cannot both win.
 */
app.on(["PUT", "POST"], "/v1/uploads/:token", async (c) => {
  const token = c.req.param("token");
  if (!isUploadToken(token)) return c.notFound();
  const bucket = c.env.SHOTS;
  if (!bucket) return err(c, 501, "Uploads aren't available here right now.");

  // What the link was minted for decides what its bytes are checked against. Read, not spent: a
  // refused file must leave the link usable, and only a stored one uses it up.
  const hash = await sha256(token);
  const open = await c.env.DB.prepare(
    "SELECT kind, account_id FROM upload WHERE hash = ? AND used = '' AND expires > ?",
  )
    .bind(hash, now())
    .first<{ kind: string; account_id: string }>();
  if (!open)
    return err(c, 410, "That upload link has expired or was already used. Ask for a new one.");
  const file = open.kind === "file";
  const projectId = open.kind.startsWith("project:") ? open.kind.slice("project:".length) : "";
  if (projectId) {
    const project = await visibleProject({ env: c.env, get: () => open.account_id }, projectId);
    if (!project) return err(c, 410, "This app is no longer available. Ask for a new upload link.");
    if (!(await writableProject(c, project)))
      return err(
        c,
        402,
        "This team's plan has lapsed. Its apps can still be read, but not changed.",
      );
  }

  const body = await c.req.arrayBuffer();
  if (!body.byteLength) return err(c, 400, "That file is empty. Check the path you sent.");
  if (body.byteLength > (file || projectId ? ATTACH_MAX : SHOT_MAX))
    return err(
      c,
      413,
      file || projectId
        ? "That file is over 10 MB. Attach something smaller, or a link to it."
        : "That image is over 5 MB. Use a smaller screenshot.",
    );
  let type = "";
  if (projectId) {
    const named = await c.env.DB.prepare("SELECT name FROM upload WHERE hash = ?")
      .bind(hash)
      .first<{ name: string }>();
    type =
      projectFileType(
        new Uint8Array(body),
        c.req.header("content-type") || "",
        named?.name || "",
      ) || "";
    if (!type) return err(c, 415, "Use an image, PDF, ZIP or text file.");
    const count = await c.env.DB.prepare(
      "SELECT COUNT(*) AS n FROM project_file WHERE project_id = ?",
    )
      .bind(projectId)
      .first<{ n: number }>();
    if ((count?.n || 0) >= 100)
      return err(c, 409, "This app has 100 files already. Delete one to add another.");
  } else if (file) {
    // The name the link was minted with is the name it is kept under, since the sandbox's curl has
    // no good way to send one; its extension is a hint for text, and the bytes decide the rest.
    const named = await c.env.DB.prepare("SELECT name FROM upload WHERE hash = ?")
      .bind(hash)
      .first<{ name: string }>();
    type =
      sniffAttachment(
        new Uint8Array(body),
        c.req.header("content-type") || "",
        named?.name || "",
      ) || "";
    if (!type)
      return err(
        c,
        415,
        "That kind of file isn't kept. Use a PDF, a zip, or a text, CSV, JSON or Markdown file.",
      );
    if ((await filesWaiting(c, open.account_id)) >= ATTACH_OPEN_MAX)
      return err(c, 429, TOO_MANY_FILES);
  } else {
    type = sniffImage(body);
    if (!type) return err(c, 415, "That file isn't an image. Use a PNG, JPEG, WebP or GIF.");
  }

  const at = now();
  const ticket = await c.env.DB.prepare(
    "UPDATE upload SET used = ? WHERE hash = ? AND used = '' AND expires > ? RETURNING account_id, name",
  )
    .bind(at, hash, at)
    .first<{ account_id: string; name: string }>();
  if (!ticket) {
    return err(c, 410, "That upload link has expired or was already used. Ask for a new one.");
  }
  if (projectId) {
    const stored = await storeProjectFile(
      c.env,
      projectId,
      ticket.account_id,
      body,
      ticket.name,
      type,
    );
    return stored.error
      ? err(c, stored.status || 500, stored.error)
      : c.json({ file: stored.file }, 201);
  }
  if (file) {
    const attachment = await storeAttachment(c, bucket, ticket.account_id, type, body, ticket.name);
    const label = attachment.name.replace(/[[\]()]/g, "");
    return c.json({ attachment, markdown: `[${label}](${attachment.url})` }, 201);
  }
  const shot = await storeShot(c, bucket, ticket.account_id, type, body, ticket.name);
  const label = (ticket.name || "screenshot").replace(/[[\]]/g, "");
  return c.json({ shot, markdown: `![${label}](${shot.url})` }, 201);
});

/**
 * Served to anyone with the link, like the work that embeds it. The id is the secret — a piece of work's
 * share key is the same bargain, and an image behind a login is an image that does not render in
 * the markdown the work was pasted into.
 */
/**
 * A file that is not a picture, stored for a person to download. See attachments.ts for what is
 * kept and why the bytes, never the sender's word, decide what it is.
 *
 * Raw bytes with the file's own type, like a screenshot: one file per request, and a multipart parse
 * would be work in service of nothing. `x-file-name` carries the name, percent-encoded because a
 * header cannot hold what a filename can.
 */
app.post("/v1/attachments", async (c) => {
  const account = c.get("account");
  const bucket = c.env.SHOTS;
  if (!bucket) return err(c, 501, "Files can't be uploaded here right now.");
  if (Number(c.req.header("content-length") || 0) > ATTACH_MAX)
    return err(c, 413, "That file is over 10 MB. Attach something smaller, or a link to it.");
  const body = await c.req.arrayBuffer();
  if (!body.byteLength) return err(c, 400, "That file is empty. Choose it again.");
  if (body.byteLength > ATTACH_MAX)
    return err(c, 413, "That file is over 10 MB. Attach something smaller, or a link to it.");
  let given = c.req.header("x-file-name") || "";
  try {
    given = decodeURIComponent(given);
  } catch {}
  const type = sniffAttachment(new Uint8Array(body), c.req.header("content-type") || "", given);
  if (!type)
    return err(
      c,
      415,
      "That kind of file isn't kept. Use a PDF, a zip, or a text, CSV, JSON or Markdown file.",
    );
  if ((await filesWaiting(c, account)) >= ATTACH_OPEN_MAX) return err(c, 429, TOO_MANY_FILES);
  return c.json({ attachment: await storeAttachment(c, bucket, account, type, body, given) }, 201);
});

const TOO_MANY_FILES = "You have a lot of files waiting to be sent. Send or remove some first.";

/** Files an account has uploaded that nothing has claimed yet. */
async function filesWaiting(c: Ctx, account: string): Promise<number> {
  const row = await c.env.DB.prepare(
    "SELECT COUNT(*) AS n FROM attachment WHERE account_id = ? AND work_id = ''",
  )
    .bind(account)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/**
 * Write one file: the object, then the row that says whose it is. Shared by the direct upload and the
 * upload link, so there is one place a file comes into being. The caller has already decided what it
 * is; this only stores it.
 */
async function storeAttachment(
  c: Ctx,
  bucket: R2Bucket,
  account: string,
  type: string,
  body: ArrayBuffer,
  given: string,
) {
  const id = rid(12);
  const name = safeName(given, type);
  await bucket.put(attachmentKey(id, type), body, { httpMetadata: { contentType: type } });
  await c.env.DB.prepare(
    "INSERT INTO attachment (id, account_id, work_id, name, type, bytes, created) VALUES (?, ?, '', ?, ?, ?, ?)",
  )
    .bind(id, account, name, type, body.byteLength, now())
    .run();
  count(c, "attachment_uploaded", { type });
  return { id, name, url: `${origin(c)}/v1/attachments/${id}`, type, bytes: body.byteLength };
}

/**
 * Downloading one. Unlike a screenshot this needs a credential: a picture is evidence in a document
 * that travels by link, and a file is somebody's PDF or CSV. It may be read by whoever uploaded it,
 * and once a piece of work has claimed it by anybody who can read that work. Anyone else is told it does not
 * exist, not that it is forbidden — a refusal would confirm the id.
 *
 * Always a download, whatever it is: `content-disposition: attachment`, `nosniff`, and a policy that
 * lets nothing in it run or load, so even a browser that was handed the URL directly would save it
 * and never open it on this origin.
 */
app.get("/v1/attachments/:id", async (c) => {
  const bucket = c.env.SHOTS;
  const id = c.req.param("id");
  if (!bucket || !/^[a-z0-9]{6,16}$/.test(id)) return c.notFound();
  const row = await c.env.DB.prepare(
    "SELECT account_id, work_id, name, type FROM attachment WHERE id = ?",
  )
    .bind(id)
    .first<{ account_id: string; work_id: string; name: string; type: string }>();
  if (!row) return c.notFound();
  let allowed = row.account_id === c.get("account");
  if (!allowed && row.work_id) allowed = Boolean(await readableWork(c, row.work_id));
  if (!allowed) return c.notFound();
  const object = await bucket.get(attachmentKey(id, row.type));
  if (!object) return c.notFound();
  const name = safeName(row.name, row.type);
  return new Response(object.body, {
    headers: {
      "content-type": row.type,
      "content-disposition": `attachment; filename="${name.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "cache-control": "private, no-store",
      "content-security-policy": "default-src 'none'; sandbox",
      "x-content-type-options": "nosniff",
    },
  });
});

app.get("/v1/shots/:id", async (c) => {
  const bucket = c.env.SHOTS;
  const id = c.req.param("id");
  if (!bucket || !/^[a-z0-9]{6,16}$/.test(id)) return c.notFound();
  const row = await c.env.DB.prepare("SELECT type FROM shot WHERE id = ?")
    .bind(id)
    .first<{ type: string }>();
  if (!row) return c.notFound();
  const object = await bucket.get(shotKey(id, row.type));
  if (!object) return c.notFound();
  return new Response(object.body, {
    headers: {
      "content-type": row.type,
      "cache-control": "public, max-age=31536000, immutable",
      "content-security-policy": "default-src 'none'; sandbox",
      "x-content-type-options": "nosniff",
    },
  });
});

app.get("/v1/work", async (c) => {
  const account = c.get("account");
  const q = (c.req.query("q") || "").trim().toLowerCase();
  const scope = (c.req.query("scope") || "all").trim();
  const teams = await myTeams(c);
  let only: WorkListScope;
  if (scope === "mine") only = { kind: "mine" };
  else if (scope === "all") only = { kind: "all", teams: teams.map((t) => t.id) };
  else {
    const team = teams.find((t) => t.slug === scope);
    if (!team)
      return err(
        c,
        404,
        `You're not in a team called "${scope}". Check the name, or ask to be invited.`,
      );
    only = { kind: "team", id: team.id };
  }
  const results = await workList<WorkRow>(c.env.DB, account, only, q);
  return c.json({ work: await summaries(c, results) });
});

// Handed to me (or to a team I'm in, by someone else) and not yet pulled by me.
async function inboxRows(c: Ctx, limit = 100): Promise<WorkRow[]> {
  const account = c.get("account");
  const ids = (await myTeams(c)).map((t) => t.id);
  // Three addresses reach you, and they are not the same ask:
  //
  //   to_account_id = you        somebody wrote your handle
  //   to_group_id in your groups somebody addressed the people who do a thing, and you are one
  //   team, addressed to nobody  it was put in a room you are in
  //
  // The team clause has to exclude both of the others, or a piece of work handed to #frontend would also
  // land on every other member of the team as if it had been shared with all of them.
  const teamClause = ids.length
    ? `OR (team_id IN (${ids.map(() => "?").join(",")}) AND to_account_id = '' AND to_group_id = '')`
    : "";
  const MY_GROUPS = "SELECT group_id FROM group_member WHERE account_id = ?";
  const { results } = await c.env.DB.prepare(
    `SELECT * FROM work
     WHERE account_id <> ? AND status = 'ready'
       AND (to_account_id = ? OR (to_group_id <> '' AND to_group_id IN (${MY_GROUPS})) ${teamClause})
       AND id NOT IN (SELECT work_id FROM pull WHERE account_id = ?)
       -- Passing on something takes it off your board and puts it back on its author's. Saying
       -- "on it" does not: you still owe the work, so it stays where you will see it.
       AND id NOT IN (SELECT work_id FROM task_event WHERE account_id = ? AND kind = 'passed')
       AND NOT ${claims.ANSWERED_ELSEWHERE}
     -- Named beats dropped. Someone writing your handle chose you; a piece of work shared with a team you
     -- happen to be in chose nobody, and a group sits between the two — so the lane reads in that
     -- order rather than by age alone, which buried what was addressed to you under the rest.
     ORDER BY CASE WHEN to_account_id = ? THEN 0 WHEN to_group_id <> '' THEN 1 ELSE 2 END,
              created DESC LIMIT ?`,
  )
    .bind(
      account,
      account,
      account,
      ...ids,
      account,
      account,
      ...claims.answeredBinds(account),
      account,
      limit,
    )
    .all<WorkRow>();
  return results;
}

// ---- board ------------------------------------------------------------------------------

// Work is only finished when it lands on the other side, so the dashboard is queues rather than
// numbers: what is waiting on you, what you handed over and nobody has taken
// yet, what landed and is still open, and what has been pulled enough times to be worth keeping.
// Someone else pulling is what counts everywhere here — your own pull from another machine is
// not the work landing.
const STALE_DAYS = 7;
const PULLED_BY_OTHERS = `EXISTS (SELECT 1 FROM pull p WHERE p.work_id = g.id
     AND p.account_id <> '' AND p.account_id <> g.account_id)`;
// Addressed to someone and still untouched by them. Named because the buckets below are tested in
// order and the first match wins, so the later ones have to say what they are
// not: each query carries the negation of every bucket above it rather than trusting the reader —
// or the CLI, or the agent tool — to apply the order themselves.
const IN_FLIGHT = `(g.to_account_id <> '' OR g.team_id <> '') AND NOT ${PULLED_BY_OTHERS}`;

app.get("/v1/board", async (c) => {
  const account = c.get("account");
  const mine = (sql: string, ...binds: unknown[]) =>
    c.env.DB.prepare(sql)
      .bind(account, ...binds)
      .all<WorkRow>();

  const [waiting, flight, landed] = await Promise.all([
    inboxRows(c, 20),
    // Handed to a person or a team, and still untouched by anyone but you.
    mine(
      `SELECT g.* FROM work g WHERE g.account_id = ? AND g.status = 'ready' AND ${IN_FLIGHT}
       ORDER BY g.created ASC LIMIT 20`,
    ).then((r) => r.results),
    // Someone else has it. This used to stop at three pulls, above which a piece of work moved to a
    // "worth keeping" queue of its own — but that was a counter with a bucket around it, and it
    // meant something nobody acts on. The pull count is on the row; being pulled by someone else
    // is itself the negation of `in_flight`, so this needs no separate guard against it.
    mine(
      `SELECT g.* FROM work g WHERE g.account_id = ? AND g.status = 'ready'
         AND ${PULLED_BY_OTHERS}
       ORDER BY g.updated DESC LIMIT 20`,
    ).then((r) => r.results),
  ]);

  // One summaries() pass over every row, then split back into buckets: the lookups it does
  // (teams, people, recent pulls) are per-call, not per-row.
  const all = [...waiting, ...flight, ...landed];
  const byId = new Map((await summaries(c, all)).map((s) => [s.id, s]));
  const pick = (rows: WorkRow[]) => rows.map((r) => byId.get(r.id)).filter(Boolean);
  const cutoff = Date.now() - STALE_DAYS * 864e5;

  return c.json({
    waiting: pick(waiting),
    in_flight: pick(flight).map((g) => ({
      ...g,
      stale: new Date(g?.created ?? 0).getTime() < cutoff,
    })),
    landed: pick(landed),
    unread: await unreadCount(c.env, account),
  });
});

// What waits on the signed-in person, ranked, beside what was finished
// lately: the hub's first screen. See needs.ts for the order and why it is one read.
app.get("/v1/needs", async (c) => {
  const account = c.get("account");
  const [found, unread] = await Promise.all([
    needs(c.env.DB, account, now()),
    unreadCount(c.env, account),
  ]);
  return c.json({ ...found, unread });
});

// ---- log --------------------------------------------------------------------------------

// What you did, newest first. The opposite face of `/v1/notifications`: that one is what other
// people did to your work and it clears when you read it, this one is your own acts and it never
// clears. Neither the buckets of the board nor the rank of the work page — the only order here
// is time, which is the one axis nothing else in the product offers.
//
// See log.ts for why this invents no table, and for the one thing it cannot honestly claim to be.
app.get("/v1/log", async (c) => {
  const since = (c.req.query("since") || "").trim();
  // A malformed `since` compares lexicographically against ISO timestamps and silently returns
  // either everything or nothing, so it is refused rather than guessed at.
  if (since && !SINCE_RE.test(since))
    return err(
      c,
      400,
      "The since filter needs a date, like 2026, 2026-09, 2026-09-11 or a full ISO time.",
    );
  const rows = await logFeed(c.env, c.get("account"), {
    repo: (c.req.query("repo") || "").trim(),
    since,
    limit: Number(c.req.query("limit")) || 100,
  });
  return c.json({ log: rows.map(logSummary(origin(c), c.get("account"))) });
});

// ---- billing ----------------------------------------------------------------------------------

// Bachs telling us a subscription changed. It is the only write in the product that no person
// authenticates: the signature over the raw body is the entire credential, which is why
// `billing.ts` is unit-tested to the edges and why the body is read with `c.req.text()` here —
// parsing first and verifying second is the classic way to verify a different set of bytes than
// the one that was signed.
app.post("/v1/billing/webhook/bachs", async (c) => {
  const raw = await c.req.text();
  // The V2 header carries every valid signature during a secret rotation; the older pair is the
  // same signature split in two, accepted so a delivery without V2 is not refused for its shape.
  const header =
    c.req.header("x-bachs-signature-v2") ||
    `t=${c.req.header("x-bachs-timestamp") || ""},v1=${c.req.header("x-bachs-signature") || ""}`;

  let event: unknown;
  try {
    event = await verifyWebhook(raw, header, c.env.BACHS_WEBHOOK_SECRET || "");
  } catch (e) {
    // Our own message, which is about the signature and never about their payload, so there is
    // nothing here that helps someone guess a secret.
    return err(c, 400, e instanceof BillingError ? e.message : "could not read that webhook");
  }

  const change = fromBachs(event);
  // 200 for an event we do not act on. A webhook endpoint that errors on anything it has no opinion
  // about is one the provider retries all day and then disables, taking the events that do matter
  // with it.
  if (!change) return c.json({ ok: true, applied: false });

  // Delivery is out of order. An event older than the one that set the stored plan for this same
  // subscription is history, and applying it would undo what came after — a late `created` turning
  // a cancelled plan back on. `plan_since` holds Bachs's own time for what it last wrote.
  const stale = (row: { subscription_id: string; plan_since: string } | null) =>
    !!row &&
    !!change.at &&
    row.subscription_id === change.subscription_id &&
    row.plan_since > change.at;
  const since = change.at || now();
  // An event from a subscription other than the one already stored. A lapse from it is an old
  // subscription ending — late, or retried — and must not end the one that replaced it. A paying
  // one while the stored subscription is still paying is a second checkout completed for the same
  // plan: somebody is charged twice, the stored one stays bound, and whoever runs this is told so
  // they can refund. Anything else (renewing a lapsed plan) is applied.
  const elsewhere = async (
    row: { subscription_id: string; plan: string },
    subject: string,
    actor = "",
  ) => {
    if (!row.subscription_id || row.subscription_id === change.subscription_id) return false;
    if (change.plan === "lapsed") return true;
    if (row.plan !== "team" && row.plan !== "solo") return false;
    c.executionCtx.waitUntil(
      alertAdmins(c.env, {
        kind: "billed_twice",
        actor_id: actor,
        note: `${subject} (${row.subscription_id} and ${change.subscription_id})`,
      }),
    );
    return true;
  };

  // A Solo subscription belongs to a person, so it is looked up the same two ways a team is — by
  // subscription, then by the account the checkout carried in metadata — and applied to `account`.
  // The two subjects are mutually exclusive, since the metadata carries exactly one of them.
  type Held = { id: string; plan: string; subscription_id: string; plan_since: string };
  if (!change.team_id) {
    const solo = await c.env.DB.prepare(
      "SELECT id, plan, subscription_id, plan_since FROM account WHERE subscription_id = ? OR id = ? LIMIT 1",
    )
      .bind(change.subscription_id, change.account_id || "")
      .first<Held>();
    if (solo) {
      if (stale(solo) || (await elsewhere(solo, `account ${solo.id}`, solo.id)))
        return c.json({ ok: true, applied: false });
      const plan = change.plan === "team" ? "solo" : change.plan;
      // `plan_until` is cleared: a subscription is not a gift, and a date left over from one would
      // expire a plan somebody is now being charged for. See migrations/0026_gifts.sql.
      await c.env.DB.prepare(
        "UPDATE account SET plan = ?, plan_since = ?, plan_until = '', plan_ends = ?, subscription_id = ? WHERE id = ?",
      )
        .bind(plan, since, change.ends, change.subscription_id, solo.id)
        .run();
      count(c, "plan_changed", { provider: "bachs", plan, subject: "account" });
      // Only the move into paying: a renewal re-sends the same plan, and Meta would count it again.
      if (plan !== "lapsed" && solo.plan !== plan)
        startedPaying(c, solo.id, change.subscription_id);
      return c.json({ ok: true, applied: true });
    }
  }

  // By subscription first, then by the team id carried in metadata. The second is how a *first*
  // subscription is ever matched: the id does not exist when we send someone to a checkout page, so
  // until this event arrives there is nothing on the team to look it up by.
  type TeamPlanRow = Held & { seats: number };
  let team = await c.env.DB.prepare(
    "SELECT id, plan, seats, subscription_id, plan_since FROM team WHERE subscription_id = ?",
  )
    .bind(change.subscription_id)
    .first<TeamPlanRow>();
  if (!team && change.team_id) {
    team = await c.env.DB.prepare(
      "SELECT id, plan, seats, subscription_id, plan_since FROM team WHERE id = ?",
    )
      .bind(change.team_id)
      .first<TeamPlanRow>();
  }
  // Also 200, and deliberately: a subscription we have never heard of is the provider's business,
  // not a failure of ours, and answering 4xx would have them retry something that can never work.
  if (!team || stale(team) || (await elsewhere(team, `team ${team.id}`)))
    return c.json({ ok: true, applied: false });

  // Seats only move when the event carried a count. A lapse says nothing about how many seats were
  // bought, and writing zero there would silently unseat the whole team.
  // The subscription id is written here and only here, which is what binds a team to the thing
  // paying for it. Never cleared on a lapse: a lapsed team that renews is the same subscription,
  // and forgetting it would orphan every event that follows.
  // `plan_until` cleared for the same reason as above: what the team is on is now the provider's
  // to end, not a date an operator typed.
  await c.env.DB.prepare(
    "UPDATE team SET plan = ?, seats = ?, plan_since = ?, plan_until = '', plan_ends = ?, subscription_id = ? WHERE id = ?",
  )
    .bind(
      change.plan,
      change.seats ?? team.seats,
      since,
      change.ends,
      change.subscription_id,
      team.id,
    )
    .run();
  count(c, "plan_changed", { provider: "bachs", plan: change.plan, subject: "team" });
  if (change.plan !== "lapsed" && team.plan !== change.plan) {
    const owner = await c.env.DB.prepare(
      "SELECT account_id FROM membership WHERE team_id = ? AND role = 'owner' ORDER BY joined LIMIT 1",
    )
      .bind(team.id)
      .first<{ account_id: string }>();
    if (owner) startedPaying(c, owner.account_id, change.subscription_id);
  }
  return c.json({ ok: true, applied: true });
});

/** A refusal from Bachs, or from us about Bachs, in words a person can act on. */
const billingFailed = (c: Parameters<typeof err>[0], e: unknown) =>
  err(
    c,
    502,
    e instanceof BillingError
      ? e.message
      : "We couldn't reach the payment provider. Try again in a moment.",
  );

// Start paying. Owner only, and it hands back a hosted page rather than taking a card: this product
// does not touch card details, which is also why there is no form here to build. The Team product
// is flat — up to `TEAM_SEATS` people — so there is no quantity to ask for.
app.post("/v1/teams/:slug/subscribe", async (c) => {
  const team = await teamBySlug(c, c.req.param("slug"));
  if (!team) return err(c, 404, "You're not in that team any more, or it was deleted.");
  if (team.role !== "owner")
    return err(c, 403, "Only the team's owner can change its plan. Ask them to do it.");
  if (team.plan === "team" && team.subscription_id)
    return err(c, 400, `${team.name} is already on Premium.`);

  const members = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM membership WHERE team_id = ?")
    .bind(team.id)
    .first<{ n: number }>();
  // Paying for ten would leave a bigger team instantly over its own limit, and the person who finds
  // out is whoever tries to accept the next invite. Bigger teams are arranged by hand for now.
  if ((members?.n ?? 0) > TEAM_SEATS)
    return err(
      c,
      400,
      `Premium covers ${TEAM_SEATS} people and ${team.name} has ${members?.n}. Write to support@passalong.dev and we'll set it up.`,
    );

  const me = await c.env.DB.prepare("SELECT email FROM account WHERE id = ?")
    .bind(c.get("account"))
    .first<{ email: string }>();
  if (!me?.email)
    return err(
      c,
      400,
      "Add an email address to your account first, so the receipt has somewhere to go.",
    );

  const yearly = ((await c.req.json().catch(() => ({}))) as { yearly?: unknown }).yearly === true;
  try {
    const checkout = await startCheckout(c.env, {
      team: team.id,
      email: me.email,
      returnTo: `${origin(c)}/hub/settings`,
      yearly,
    });
    count(c, "checkout_started", { provider: "bachs", mode: checkout.mode, subject: "team" });
    measure(c, {
      name: "InitiateCheckout",
      email: me.email,
      ...browserOf(c),
      url: `${origin(c)}/hub/settings`,
    });
    return c.json(checkout);
  } catch (e) {
    return billingFailed(c, e);
  }
});

// Bachs's own billing page for whoever pays: card, invoices, cancelling. `{ team: slug }` for a
// team's subscription, which only its owner may open; nothing for your own Solo one. A fresh link
// per click, because the link is a credential for that customer.
app.post("/v1/billing/portal", async (c) => {
  const { team: slug } = (await c.req.json().catch(() => ({}))) as { team?: string };
  let subscription = "";
  if (slug) {
    const team = await teamBySlug(c, slug);
    if (!team) return err(c, 404, "You're not in that team any more, or it was deleted.");
    if (team.role !== "owner")
      return err(c, 403, "Only the team's owner can manage its billing. Ask them to do it.");
    subscription = team.subscription_id;
  } else {
    const me = await c.env.DB.prepare("SELECT subscription_id FROM account WHERE id = ?")
      .bind(c.get("account"))
      .first<{ subscription_id: string }>();
    subscription = me?.subscription_id || "";
  }
  if (!subscription) return err(c, 400, "There's no subscription to manage yet.");
  try {
    return c.json(await portalSession(c.env, subscription));
  } catch (e) {
    return billingFailed(c, e);
  }
});

// Whether this deployment can take money, and in which mode. No secrets, only their shape — and
// the mode is read off the key, so it cannot disagree with the keys actually in use.
app.get("/v1/billing", (c) =>
  c.json({ mode: modeOf(c.env.BACHS_SECRET || ""), yearly: yearlyOn(c.env) }),
);

// ---- notifications ----------------------------------------------------------------------

app.get("/v1/notifications", async (c) => {
  const account = c.get("account");
  const requested = c.req.query("scope") || "all";
  const scope = await workScope(c, requested);
  if (!scope) return err(c, 404, `You're not in a team called "${requested}".`);
  // `?unread` (bare, or =1) narrows to what you have not seen; absent means the whole feed.
  const flag = c.req.query("unread");
  const rows = await feed(c.env, account, {
    unread: flag !== undefined && flag !== "0" && flag !== "false",
    limit: Number(c.req.query("limit")) || 50,
    scope,
  });
  const marks = await marksOf(c.env.DB, account, [
    ...new Set(rows.map((r) => r.work_id).filter(Boolean)),
  ]);
  return c.json({
    notifications: rows.map((r) => ({
      ...notifSummary(r),
      project: marks.get(r.work_id)?.project ?? null,
    })),
    unread: await unreadCount(c.env, account, scope),
  });
});

// ---- push -----------------------------------------------------------------------------------

const vapidOf = (env: Env): Vapid | null =>
  env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY
    ? {
        publicKey: env.VAPID_PUBLIC_KEY,
        privateKey: env.VAPID_PRIVATE_KEY,
        subject: env.VAPID_SUBJECT || "mailto:hello@passalong.dev",
      }
    : null;

interface PushRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  private: number;
}

/**
 * Tell every device this account turned push on for. A private device gets one line that names
 * nothing; the rest get the feed's sentence. One piece of work per topic, so a phone that was off wakes to
 * the latest word on each piece of work rather than a backlog. A device the push service says is gone is
 * forgotten.
 */
async function deliverPush(
  env: Env,
  account: string,
  m: PushMessage,
  only?: string,
): Promise<Sent[]> {
  const vapid = vapidOf(env);
  if (!vapid) return [];
  const { results } = await env.DB.prepare(
    `SELECT id, endpoint, p256dh, auth, private FROM push_subscription WHERE account_id = ?${only ? " AND id = ?" : ""}`,
  )
    .bind(account, ...(only ? [only] : []))
    .all<PushRow>();
  const at = now();
  return Promise.all(
    results.map(async (d) => {
      const out = await sendPush(
        d,
        {
          title: "Passalong",
          body: d.private ? "Something needs you in Passalong." : m.text,
          url: m.page || (m.work ? `/hub/w/${m.work}` : "/hub"),
          tag: m.about || m.work || m.kind,
        },
        vapid,
        {
          topic: (m.about || m.work || m.kind).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32),
          urgency: m.urgent || m.kind === "blocked" ? "high" : "normal",
        },
      );
      if (out.outcome === "gone")
        await env.DB.prepare("DELETE FROM push_subscription WHERE id = ?").bind(d.id).run();
      else if (out.outcome === "sent")
        await env.DB.prepare("UPDATE push_subscription SET last_ok = ? WHERE id = ?")
          .bind(at, d.id)
          .run();
      // Loud, because nothing else is: the notification row exists either way, so the hub looks
      // right while no device is reached. The host names the push service and nothing more.
      if (out.outcome !== "sent")
        console.error(
          "push",
          out.outcome,
          out.status,
          new URL(d.endpoint).host,
          out.detail || "(no detail)",
        );
      return out;
    }),
  );
}
/**
 * Send the queued pushes, channel posts and "opened" mails, a burst as one message each (notify.ts
 * flushNotices).
 * Called by the once-a-minute cron (apps/web/server/plugins/notices.ts).
 */
export const flushNotices = (env: Env, now?: number) =>
  flushOutbox(
    env,
    (to, m) => deliverPush(env, to, m),
    now,
    async (to, list) => {
      const who = await env.DB.prepare("SELECT email FROM account WHERE id = ?")
        .bind(to)
        .first<{ email: string }>();
      return who?.email ? sendOpened(env, { to: who.email, list }) : false;
    },
  );

const B64URL = /^[A-Za-z0-9_-]+$/;
const b64len = (s: string) => Math.floor((s.length * 3) / 4);

/** Whether push is set up here, the key to subscribe with, and this account's devices. */
app.get("/v1/push", async (c) => {
  const vapid = vapidOf(c.env);
  const { results } = await c.env.DB.prepare(
    // The endpoint too: it is how the page knows which of these is the browser it is running in.
    "SELECT id, endpoint, label, private, created, last_ok FROM push_subscription WHERE account_id = ? ORDER BY created",
  )
    .bind(c.get("account"))
    .all<{
      id: string;
      endpoint: string;
      label: string;
      private: number;
      created: string;
      last_ok: string;
    }>();
  return c.json({
    available: Boolean(vapid),
    key: vapid?.publicKey || "",
    devices: results.map((d) => ({ ...d, private: Boolean(d.private) })),
  });
});

/**
 * Turn push on for this device: the browser's subscription, as PushSubscription.toJSON() gives it.
 * An endpoint already known moves to this account, since it is one browser either way.
 */
app.post("/v1/push/subscriptions", async (c) => {
  if (!vapidOf(c.env)) return err(c, 501, "Notifications aren't set up on this server.");
  const body = (await c.req.json().catch(() => ({}))) as {
    endpoint?: unknown;
    keys?: { p256dh?: unknown; auth?: unknown };
    label?: unknown;
    private?: unknown;
  };
  const endpoint = typeof body.endpoint === "string" ? body.endpoint : "";
  const p256dh = typeof body.keys?.p256dh === "string" ? body.keys.p256dh : "";
  const auth = typeof body.keys?.auth === "string" ? body.keys.auth : "";
  let https = false;
  try {
    https = new URL(endpoint).protocol === "https:";
  } catch {}
  if (!https || endpoint.length > 1000)
    return err(c, 400, "That isn't a push subscription this server can send to.");
  // A P-256 public key is 65 bytes and an auth secret 16; anything else is not a browser's.
  if (!B64URL.test(p256dh) || b64len(p256dh) !== 65 || !B64URL.test(auth) || b64len(auth) !== 16)
    return err(c, 400, "That subscription's keys are not the right shape.");
  const label =
    typeof body.label === "string" ? body.label.replace(/[^\x20-\x7e]/g, "").slice(0, 80) : "";
  const id = rid(12);
  const row = await c.env.DB.prepare(
    `INSERT INTO push_subscription (id, account_id, endpoint, p256dh, auth, label, private, created)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET account_id = excluded.account_id, p256dh = excluded.p256dh,
       auth = excluded.auth, label = excluded.label, private = excluded.private
     RETURNING id`,
  )
    .bind(id, c.get("account"), endpoint, p256dh, auth, label, body.private ? 1 : 0, now())
    .first<{ id: string }>();
  return c.json({ id: row?.id || id }, 201);
});

app.patch("/v1/push/subscriptions/:id", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { private?: unknown };
  const r = await c.env.DB.prepare(
    "UPDATE push_subscription SET private = ? WHERE id = ? AND account_id = ?",
  )
    .bind(body.private ? 1 : 0, c.req.param("id"), c.get("account"))
    .run();
  if (!r.meta.changes) return err(c, 404, "That device isn't one of yours.");
  return c.json({ id: c.req.param("id"), private: Boolean(body.private) });
});

app.delete("/v1/push/subscriptions/:id", async (c) => {
  await c.env.DB.prepare("DELETE FROM push_subscription WHERE id = ? AND account_id = ?")
    .bind(c.req.param("id"), c.get("account"))
    .run();
  return c.body(null, 204);
});

/** A test notice to one of your devices, so turning it on can be checked from Settings. */
app.post("/v1/push/subscriptions/:id/test", async (c) => {
  if (!vapidOf(c.env)) return err(c, 501, "Notifications aren't set up on this server.");
  const [out] = await deliverPush(
    c.env,
    c.get("account"),
    { text: "Notifications are on for this device.", work: "", kind: "sent_to_you" },
    c.req.param("id"),
  );
  // What the push service actually said, rather than "sent" whatever happened: a test that always
  // succeeds is how a broken setup looked healthy from Settings.
  if (!out)
    return err(c, 404, "That device isn't registered any more. Turn notifications on again.");
  if (out.outcome === "gone")
    return err(
      c,
      410,
      "This device's subscription has expired. Turn notifications off and on again.",
    );
  if (out.outcome === "failed")
    return err(
      c,
      502,
      `The push service refused it (${out.status || "unreachable"}${out.detail ? `: ${out.detail}` : ""}).`,
    );
  return c.json({ sent: true });
});

/**
 * The live stream: notifications and changes to work you can see, as Server-Sent Events. See
 * events.ts for the shape and why it polls. `Last-Event-ID` (or `?since`) resumes from a cursor.
 */
app.get("/v1/events", (c) => {
  const account = c.get("account");
  const since = startAt(c.req.header("last-event-id") || c.req.query("since"));
  const source = {
    notes: async (after: string) =>
      (await feedSince(c.env, account, after)).map((r) => notifSummary(r)),
    // Anything that moved on a piece of work this account can read: a hold or its progress note, a proof,
    // a thread line. The hub refreshes that work; it is not news on its own, so it is never a toast.
    changes: async (after: string) =>
      (
        await c.env.DB.prepare(
          `SELECT x.work_id, MAX(x.at) AS at FROM (
             SELECT work_id, updated AS at FROM claim WHERE updated > ?1
             UNION ALL SELECT work_id, at FROM proof WHERE at > ?1
             UNION ALL SELECT work_id, at FROM task_event WHERE at > ?1
           ) x JOIN work g ON g.id = x.work_id
           WHERE g.account_id = ?2 OR g.team_id IN (SELECT team_id FROM membership WHERE account_id = ?2)
           GROUP BY x.work_id ORDER BY at LIMIT 50`,
        )
          .bind(after, account)
          .all<{ work_id: string; at: string }>()
      ).results,
  };
  return new Response(eventStream(source, since, { signal: c.req.raw.signal }), {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      "x-accel-buffering": "no",
    },
  });
});

app.post("/v1/notifications/read", async (c) => {
  const requested = c.req.query("scope") || "all";
  const scope = await workScope(c, requested);
  if (!scope) return err(c, 404, `You're not in a team called "${requested}".`);
  const { ids, work } = (await c.req.json().catch(() => ({}))) as {
    ids?: number[];
    work?: unknown;
  };
  let clean = (ids || []).map(Number).filter(Number.isInteger).slice(0, 200);
  // Opening a piece of work marks what happened to it seen, and nothing else: with no unread rows
  // on it there is nothing to mark, and an empty id list would mean everything.
  if (typeof work === "string" && work) {
    const { results } = await c.env.DB.prepare(
      "SELECT id FROM notification WHERE account_id = ? AND work_id = ? AND read_at = ''",
    )
      .bind(c.get("account"), work)
      .all<{ id: number }>();
    clean = results.map((r) => r.id);
    if (!clean.length)
      return c.json({ read: 0, unread: await unreadCount(c.env, c.get("account"), scope) });
  }
  const read = await markRead(c.env, c.get("account"), clean, scope);
  return c.json({ read, unread: await unreadCount(c.env, c.get("account"), scope) });
});

/**
 * How far a chain of work is allowed to run.
 *
 * A rendering limit before it is a storage one: eight hops back is already a history nobody opens,
 * and a page that has to draw an arbitrary number of ancestors draws none of them well. It doubles
 * as the bound on the walk that refuses cycles, which is what makes that walk safe to run against
 * rows written before this rule existed.
 */
const LINEAGE_MAX = 8;

/**
 * Tell whoever a piece of work just reached: a named person (mailed), each person in a group, the team's
 * feed, and the team's channel. Called when a piece of work goes Ready — from Draft on the status route, or
 * on a re-publish that changes the address of one already Ready. Never for a draft: nobody can take
 * one, and "sent you" about work a person has not released yet is news about nothing.
 *
 * `addressed`, `handedToGroup` and `newlyShared` say which of those are new, because an unchanged
 * address re-published is not a new event. Returns whether the named person was mailed.
 */
async function announceWork(
  c: Ctx,
  {
    id,
    account,
    title,
    url,
    team,
    toAccount,
    toGroup,
    addressed,
    handedToGroup,
    newlyShared,
  }: {
    id: string;
    account: string;
    title: string;
    url: string;
    team: TeamRow | null;
    toAccount: AccountRow | null;
    toGroup: { id: string; slug: string; name: string } | null;
    addressed: boolean;
    handedToGroup: boolean;
    newlyShared: boolean;
  },
): Promise<boolean> {
  let notified = false;
  if (addressed || handedToGroup || newlyShared) {
    const me = (await accounts(c, [account])).get(account);
    const fromName = displayName({ id: account, handle: me?.handle, name: me?.name });
    if (addressed && toAccount) {
      await notify(c.env, {
        to: toAccount.id,
        kind: "sent_to_you",
        work_id: id,
        actor_id: account,
        team_id: team?.id,
        // Work sent to a named person is the one event worth an email: it is addressed work.
        mail: async () => {
          notified = await sendSentToYou(c.env, {
            to: toAccount.email,
            fromName,
            title: title,
            id,
            url,
            team: team?.name || "",
          });
          return notified;
        },
      });
    }
    // A group is addressed work for each of its people, so each of them is told the way a named
    // person is — the same `sent_to_you`, not the team's `shared`. No mail: one piece of work reaching six
    // inboxes is six emails, and a group exists precisely because the sender does not know which
    // of them will take it.
    if (handedToGroup && toGroup) {
      const { results } = await c.env.DB.prepare(
        "SELECT account_id FROM group_member WHERE group_id = ? AND account_id <> ?",
      )
        .bind(toGroup.id, account)
        .all<{ account_id: string }>();
      await notifyAll(
        c.env,
        results.map((m) => m.account_id),
        { kind: "sent_to_you", work_id: id, actor_id: account, team_id: team?.id },
      );
    }
    // A team-wide share reaches the whole team's feed, but nobody's inbox: it is addressed to
    // no one in particular, and that is exactly the mail people learn to filter out.
    if (newlyShared && team) {
      const { results } = await c.env.DB.prepare(
        "SELECT account_id FROM membership WHERE team_id = ? AND account_id <> ?",
      )
        .bind(team.id, account)
        .all<{ account_id: string }>();
      const others = results.map((m) => m.account_id).filter((mid) => mid !== toAccount?.id);
      await notifyAll(c.env, others, {
        kind: "shared",
        work_id: id,
        actor_id: account,
        team_id: team.id,
      });
    }
    if (team) {
      // The room hears who it went to: a person, a group, or the team itself. Never "you" — a
      // channel is read by everyone in it, so "sent you" would be wrong for all but one of them.
      const kind = toAccount || toGroup ? "sent_to_you" : "shared";
      const to = toAccount
        ? displayName(toAccount)
        : toGroup
          ? toGroup.name.trim() || `#${toGroup.slug}`
          : "";
      await announce(c.env, {
        kind,
        team_id: team.id,
        text: line({
          kind,
          actor_name: fromName,
          title: title,
          team_name: team.name,
          to,
          times: 1,
        }),
        title: title,
        url,
      });
    }
  }
  return notified;
}

app.put("/v1/work/:id", async (c) => {
  const account = c.get("account");
  const id = c.req.param("id");
  if (!ID_RE.test(id))
    return err(c, 400, "That isn't a valid id. Use 6 to 12 lowercase letters and numbers.");
  // The document, either as itself or wrapped in JSON.
  //
  // `text/markdown` is the honest shape and what the CLI sends: the work *is* the body. But an
  // agent platform that builds its calls from an OpenAPI document — a ChatGPT action, Gemini
  // function calling — only knows how to send JSON, so without this the one route that publishes
  // anything is the one route those agents cannot reach.
  const sentJson =
    (c.req.header("content-type") || "").split(";")[0]?.trim() === "application/json";
  let markdown = "";
  if (sentJson) {
    const wrapper = await c.req.json<{ markdown?: unknown; parent?: unknown }>().catch(() => null);
    if (typeof wrapper?.markdown === "string") markdown = wrapper.markdown;
    // A caller composing a tool call can name the parent beside the document rather than edit
    // frontmatter by hand. It is written *into* the frontmatter, so the stored work is exactly the
    // document it would be had the author typed `parent:` — the markdown stays the one source.
    if (markdown.trim() && typeof wrapper?.parent === "string" && wrapper.parent.trim())
      markdown = setField(markdown, "parent", wrapper.parent.trim());
  } else {
    markdown = await c.req.text();
  }
  if (!markdown.trim()) {
    return err(
      c,
      400,
      sentJson
        ? 'The work is empty. Send {"markdown": "---\\ntitle: ...\\nsummary: ...\\n---\\n\\n..."}.'
        : 'The work is empty. Send it as text/markdown, or as JSON: {"markdown": "..."}.',
    );
  }
  // A hard ceiling before anything is read; the working limit is checked below, once the work's
  // current size is known, because a piece of work stored before it existed may keep the size it has.
  if (markdown.length > 512 * 1024)
    return err(c, 413, "This work is over 512 KB. Move large logs or files out and link to them.");
  // Before anything reads the meta: what it lacks is exactly what this is about. Refused rather
  // than stored, because the stored copy would be the document with those fields emptied.
  const unheld = unheldFields(markdown);
  if (unheld.length)
    return err(
      c,
      400,
      `${unheld.map((k) => `"${k}"`).join(", ")} in the frontmatter ${unheld.length === 1 ? "holds" : "hold"} ` +
        "more than a string or a list of strings, and would be dropped. Move it into the body: a " +
        "fenced yaml block keeps it as written.",
    );
  // Work has no kinds (docs/WORK.md). A document still saying it is one is an old export or an old
  // client, refused by name like a field the parser cannot hold, so nothing stored carries it.
  if (retiredFields(markdown).length)
    return err(
      c,
      400,
      "`kind:` is gone: work has no kinds now. Remove that line from the frontmatter and send it again.",
    );
  const meta: Meta = parseMeta(markdown);
  if (meta.id && meta.id !== id)
    return err(c, 400, "The id in the frontmatter doesn't match the id it is saved under.");
  if (!meta.title) return err(c, 400, "It needs a title. Add title: to its frontmatter.");

  // Addressing: `team: <slug>` puts the work in a team; `to: <handle>` hands it to a member.
  let team: (TeamRow & { role: string }) | null = null;
  let toAccount: AccountRow | null = null;
  if (meta.team) {
    team = await teamBySlug(c, String(meta.team));
    if (!team)
      return err(
        c,
        400,
        `You're not in a team called "${meta.team}". Check the team in the frontmatter, or ask to be invited.`,
      );
    // Read-only, not closed: everything already in the team stays readable, pullable and
    // answerable, and this is the one door that shuts. 402 rather than 403 — nobody lacks
    // permission, the subscription lapsed, and the two are fixed in completely different places.
    if (!acceptsNewWork(team.plan))
      return err(
        c,
        402,
        `${team.name}'s plan has lapsed, so it can't take new work. Everything already in it ` +
          "can still be read and answered. Ask the team owner to renew.",
      );
  }
  // `to:` names either a person or a group, and the sigil says which: `@mark` is one teammate,
  // `#frontend` is the people who do a thing. Both need a `team:` — an address is only meaningful
  // inside the room it belongs to.
  let toGroup: { id: string; slug: string; name: string } | null = null;
  if (meta.to) {
    const raw = String(meta.to).trim();
    if (!team)
      return err(
        c,
        400,
        "To send work to a person or a group, also say which team it's in (team: in the frontmatter).",
      );
    if (/[,\s]/.test(raw)) {
      const many = await adhocGroup(c, team, raw);
      if ("error" in many) return err(c, 400, many.error);
      toGroup = many.group;
    } else if (raw.startsWith("#")) {
      const wanted = tag(raw.slice(1));
      toGroup = await c.env.DB.prepare(
        "SELECT id, slug, name FROM team_group WHERE slug = ? AND team_id = ?",
      )
        .bind(wanted, team.id)
        .first<{ id: string; slug: string; name: string }>();
      if (!toGroup)
        return err(
          c,
          400,
          `${team.name} has no group called #${wanted}. Check the name in the team's settings.`,
        );
    } else {
      const handle = raw.replace(/^@/, "").toLowerCase();
      toAccount = await c.env.DB.prepare(
        `SELECT a.id, a.handle, a.name, a.email FROM account a JOIN membership m ON m.account_id = a.id
         WHERE (a.handle = ?1 OR (a.handle = '' AND a.id = ?1)) AND m.team_id = ?2`,
      )
        .bind(handle, team.id)
        .first<AccountRow>();
      if (!toAccount)
        return err(
          c,
          400,
          `@${handle} isn't in ${team.name}. Check the handle, or invite them to the team first.`,
        );
    }
  }

  // `parent:` is the work this came out of. A parent that does not resolve is dropped rather than
  // refused, for three separate reasons that all land in the same place.
  //
  // It belongs to somebody else, so a piece of work you were handed before you left a team has to keep
  // publishing after you leave. Refusing "not yours" separately from "no such work" would turn
  // publish into an oracle for which ids exist. And `parent:` was not a reserved field name until
  // lineage existed, so a piece of work written months ago may carry one meaning something else — a value
  // that is not an id at all is that, not a typo, and rejecting it would make somebody's own
  // document unpublishable by them. A dropped parent costs lineage that does not apply; a refused
  // publish costs the work.
  //
  // A self-parent is still refused: there is no reading of it that is anything but a mistake.
  let parentId = "";
  if (meta.parent) {
    const wanted = String(meta.parent);
    if (wanted === id)
      return err(c, 400, "A piece of work can't follow itself. Point parent: at a different work.");
    const parent = ID_RE.test(wanted) ? await readableWork(c, wanted) : null;
    if (parent) {
      // Walk up from the parent. Two things end the walk: reaching this work, which would close a
      // loop that every reader of the chain then follows forever, and running out of hops. The cap
      // is a rendering limit before it is a storage one — past it the chain is a history nobody
      // opens — and it is also what keeps this walk bounded on data that already went wrong.
      let at = parent.row.parent_id;
      for (let hop = 0; at && hop < LINEAGE_MAX; hop++) {
        if (at === id)
          return err(
            c,
            400,
            "That parent would make this work its own ancestor. Point parent: at different work.",
          );
        const up = await c.env.DB.prepare("SELECT parent_id FROM work WHERE id = ?")
          .bind(at)
          .first<{ parent_id: string }>();
        at = up?.parent_id || "";
      }
      if (at)
        return err(
          c,
          400,
          `A chain of work can be at most ${LINEAGE_MAX} deep. Leave parent: off to start a new one.`,
        );
      parentId = parent.row.id;
    }
  }

  // An image nobody but the author's own client can load is not evidence, and a publish that
  // accepts one stores a piece of work with a dead picture in it. Refused rather than stripped: the
  // screenshot is usually the most useful thing in a report of a bug, so the answer is to upload it,
  // not to quietly drop the line naming it.
  const unreachable = unreachableImages(markdown);
  if (unreachable.length)
    return err(
      c,
      400,
      `An image in this work (${unreachable[0]}) is on your computer, so nobody else can see it. ` +
        "Upload it first, then use the link you get back. Agents: use the add_file tool.",
    );

  const existing = await c.env.DB.prepare(
    "SELECT id, account_id, share_key, created, status, team_id, to_account_id, to_group_id, summary, length(markdown) AS size FROM work WHERE id = ?",
  )
    .bind(id)
    .first<
      Pick<
        WorkRow,
        | "id"
        | "account_id"
        | "share_key"
        | "created"
        | "status"
        | "team_id"
        | "to_account_id"
        | "to_group_id"
        | "summary"
      > & { size: number }
    >();
  if (existing && existing.account_id !== account)
    return err(c, 403, "That id is already used by another account. Choose a different id.");
  const tooBig = sizeProblem(markdown.length, existing?.size ?? 0);
  if (tooBig) return err(c, 413, tooBig);

  const status =
    meta.status && (STATUSES as readonly string[]).includes(meta.status) ? meta.status : "ready";

  // Every piece of work ever made counts, whatever its status (`work_made`, quota.ts roomOf), so
  // the limit is held here, where work starts existing, and nowhere else: a draft is one more, and
  // making it Ready later, archiving, reopening or deleting it changes nothing.
  const room = existing ? null : await quota(c, account, team?.id || "");
  if (room) {
    if (isFull(room.used, room)) {
      // Only a plan makes room: the free try is counted as work made, so deleting gives nothing back
      // (limitRefusal).
      // An agent hitting this is mid-task for a person who may never open the hub: the refusal
      // asks it to say so in its reply, the way the 426 for an old CLI does (clients.ts).
      return err(c, 402, limitRefusal(c.get("client"), room));
    }
  }

  const gate = publishProblem(status, existing?.status);
  if (gate) return err(c, 409, gate);

  /**
   * What it says to a person. Required of all new work, and refused by name when absent here,
   * because this runs for every client whatever version it is on.
   *
   * The one exception is a piece of work stored before summaries existed, written again by a client that has
   * not heard of them. That is let through as it came, or every old CLI's re-share of work in flight
   * would be refused for a field it cannot know about.
   */
  const summaryRefusal = summaryProblem(meta.summary, Boolean(existing && !existing.summary));
  if (summaryRefusal) return err(c, 400, summaryRefusal);

  const base = origin(c);
  // Private until someone shares it: a new piece of work has no public key.
  const share_key = existing?.share_key ?? "";
  const url = workUrl(base, { id });
  markdown = setField(markdown, "url", url);
  if (!meta.id) markdown = setField(markdown, "id", id);
  // `parseMeta` already normalised what it read, so this writes the one style back into the
  // document the author will pull again. It is a no-op when they already agree, which is every
  // publish after the first.
  markdown = setList(markdown, "tags", meta.tags);
  const t = now();
  const created = String(meta.created || existing?.created || t);

  await c.env.DB.prepare(
    `INSERT INTO work (id, account_id, share_key, title, status, source_context, tags, stack, markdown, created, updated, team_id, to_account_id, to_group_id, parent_id, target, client, summary)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET title=excluded.title, status=excluded.status, source_context=excluded.source_context,
       tags=excluded.tags, stack=excluded.stack, markdown=excluded.markdown, updated=excluded.updated,
       team_id=excluded.team_id, to_account_id=excluded.to_account_id, to_group_id=excluded.to_group_id,
       parent_id=excluded.parent_id, target=excluded.target, client=excluded.client,
       summary=excluded.summary`,
  )
    .bind(
      id,
      account,
      share_key,
      meta.title,
      status,
      String(meta.source_context || ""),
      JSON.stringify(meta.tags),
      JSON.stringify(meta.stack_assumptions),
      markdown,
      created,
      t,
      team?.id || "",
      toAccount?.id || "",
      toGroup?.id || "",
      parentId,
      claims.repoKey(meta.target_context).slice(0, 200),
      // The last write is what produced the markdown stored now, so it is replaced every time.
      c.get("client") || "",
      String(meta.summary ?? "")
        .trim()
        .slice(0, SUMMARY_MAX),
    )
    .run();
  // Counted as it happens, because deleted work leaves no row to count later. Work going to a
  // paying team is the team's, not this account's free try.
  if (room && room.plan !== "unlimited")
    await (room.starter
      ? c.env.DB.prepare("UPDATE team SET work_made = work_made + 1 WHERE id = ?").bind(team?.id)
      : c.env.DB.prepare("UPDATE account SET work_made = work_made + 1 WHERE id = ?").bind(account)
    ).run();

  await claimShots(c, account, id, markdown);
  // Work from a repo goes into its app, one made for it when nobody's app lists it
  // (claims.fileWork). Not a draft: a project's page lists its work to the whole team, and
  // a draft reaches nobody until it is ready, which files it then.
  // Made for a project: into it first, through its own route, so who may put work there is decided
  // in one place. Refused, it is filed like any other.
  const chosen = (c.req.raw as unknown as Marked)[INTERNAL_PROJECT];
  if (typeof chosen === "string") {
    const filed = await app.fetch(
      asAccount(
        new Request(`${origin(c)}/v1/projects/${chosen}/work`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ work: id }),
        }),
        account,
        "hub",
      ),
      c.env,
    );
    if (!filed.ok) console.error("new work not filed in its app", filed.status);
  }
  if (status !== "draft")
    await claims.fileWork(
      c.env.DB,
      {
        id,
        team_id: team?.id || "",
        account_id: account,
        target: claims.repoKey(meta.target_context).slice(0, 200),
      },
      { by: account, at: t },
    );
  // What it waits for is rewritten from its frontmatter on every publish, like the rest of it.
  await claims.blockOn(c.env.DB, id, meta.blocked_by || [], { account });

  // Nobody hears about a draft: a piece of work reaches people when a person marks it Ready, and the status
  // route announces it then. Re-publishing an unchanged address is not a new event either, so only
  // a *newly* addressed person or a newly shared team hears anything.
  const notified =
    status === "draft"
      ? false
      : await announceWork(c, {
          id,
          account,
          title: String(meta.title),
          url,
          team,
          toAccount,
          toGroup,
          addressed: Boolean(
            toAccount && toAccount.id !== account && existing?.to_account_id !== toAccount.id,
          ),
          handedToGroup: Boolean(toGroup && existing?.to_group_id !== toGroup.id),
          newlyShared: Boolean(team && existing?.team_id !== team.id),
        });
  count(c, existing ? "work_updated" : "work_shared", {
    addressed: Boolean(toAccount),
    team: Boolean(team),
  });
  // New work, in any status, is one more of what counts (`work_made`).
  if (!existing) await tellIfLimitReached(c, account, team?.id || "");
  return c.json(
    {
      id,
      url,
      status,
      // A draft reaches nobody until a person marks it Ready, on its hub page — never the share
      // page, which runs no script and has no buttons. Said here so an agent hands the person the
      // page that can do it, over either transport.
      ...(status === "draft"
        ? {
            ready_at: `${base}/hub/w/${id}`,
            next: `in Draft: ask the person to read it and mark it Ready at ${base}/hub/w/${id}`,
          }
        : {}),
      created: !existing,
      team: team?.slug || "",
      to: toAccount?.handle || (toGroup ? `#${toGroup.slug}` : ""),
      notified,
    },
    existing ? 200 : 201,
  );
});

/**
 * `to: @mark,@brian` — several named people on one piece of work.
 *
 * Kept as a group the team never sees: its slug starts with `~`, which a person cannot type into a
 * group name (`tag()` drops it), and is a hash of who is in it, so the same people always resolve to
 * the same group and re-publishing an unchanged address is not a new event. Everything that reads a
 * group — the inbox, who may answer, who is told — then works for it as it is.
 */
const ADHOC_MAX = 10;
async function adhocGroup(
  c: Ctx,
  team: { id: string; name: string },
  raw: string,
): Promise<
  { group: { id: string; slug: string; name: string }; accounts: string[] } | { error: string }
> {
  const handles = [
    ...new Set(
      raw
        .split(/[\s,]+/)
        .map((h) => h.replace(/^@/, "").toLowerCase())
        .filter(Boolean),
    ),
  ];
  if (handles.length < 2) return { error: "Name at least two people, like @mark,@brian." };
  if (handles.length > ADHOC_MAX)
    return {
      error: `Up to ${ADHOC_MAX} people on one piece of work. For more, ask the team owner for a group.`,
    };
  const people: { id: string; handle: string }[] = [];
  for (const handle of handles) {
    const person = await c.env.DB.prepare(
      `SELECT a.id, a.handle FROM account a JOIN membership m ON m.account_id = a.id
        WHERE (a.handle = ?1 OR (a.handle = '' AND a.id = ?1)) AND m.team_id = ?2`,
    )
      .bind(handle, team.id)
      .first<{ id: string; handle: string }>();
    if (!person)
      return { error: `@${handle} isn't in ${team.name}. Check the handle, or invite them first.` };
    people.push(person);
  }
  const ids = people.map((p) => p.id).sort();
  const slug = `~${(await sha256(`${team.id}:${ids.join(",")}`)).slice(0, 10)}`;
  const name = people
    .map((p) => `@${p.handle || p.id}`)
    .sort()
    .join(", ");
  let group = await c.env.DB.prepare(
    "SELECT id, slug, name FROM team_group WHERE slug = ? AND team_id = ?",
  )
    .bind(slug, team.id)
    .first<{ id: string; slug: string; name: string }>();
  if (!group) {
    const id = rid(12);
    await c.env.DB.batch([
      c.env.DB.prepare(
        "INSERT INTO team_group (id, team_id, slug, name, created) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING",
      ).bind(id, team.id, slug, name, now()),
      ...ids.map((a) =>
        c.env.DB.prepare(
          "INSERT INTO group_member (group_id, account_id) SELECT id, ? FROM team_group WHERE slug = ? AND team_id = ? ON CONFLICT DO NOTHING",
        ).bind(a, slug, team.id),
      ),
    ]);
    group = await c.env.DB.prepare(
      "SELECT id, slug, name FROM team_group WHERE slug = ? AND team_id = ?",
    )
      .bind(slug, team.id)
      .first<{ id: string; slug: string; name: string }>();
  }
  if (!group) return { error: "Could not address those people. Try again." };
  return { group, accounts: ids };
}

/** Whether the caller owns the team the work belongs to, and so may archive it for its author. */
async function ownsTeam(c: Ctx, row: WorkRow): Promise<boolean> {
  if (!row.team_id) return false;
  const m = await db(c)
    .prepare("SELECT 1 FROM membership WHERE team_id = ? AND account_id = ? AND role = 'owner'")
    .bind(row.team_id, c.get("account"))
    .first();
  return Boolean(m);
}

/** A piece of work the caller may read: their own, or one in a team they belong to. */
async function readableWork(c: Ctx, id: string): Promise<{ row: WorkRow; owner: boolean } | null> {
  const me = c.get("account");
  // One query, not the row and then the membership: every work route waits on this.
  const row = await db(c)
    .prepare(
      `SELECT * FROM work WHERE id = ?1
          AND (account_id = ?2
            OR (team_id <> '' AND team_id IN (SELECT team_id FROM membership WHERE account_id = ?2)))`,
    )
    .bind(id, me)
    .first<WorkRow>();
  return row ? { row, owner: row.account_id === me } : null;
}

/**
 * Record a pull and tell the author it landed — the other half of passing it along, and the one
 * question a sender actually has. `account` is '' for an anonymous share-link read.
 */
async function recordPull(
  c: { env: Env; req: { url: string } },
  row: WorkRow,
  account: string,
  via: string,
) {
  await db(c).batch([
    db(c)
      .prepare("INSERT INTO pull (work_id, account_id, via, at) VALUES (?, ?, ?, ?)")
      .bind(row.id, account, via, now()),
    db(c).prepare("UPDATE work SET pulls = pulls + 1 WHERE id = ?").bind(row.id),
  ]);
  count(c as { env: Env }, "work_pulled", { via, own: row.account_id === account });
  if (row.account_id === account) return; // pulling your own work on another machine
  // Who reads work that is done or in review is not news to its author, and an agent looking back
  // through it can read dozens of pieces in a few minutes. The pull is still recorded.
  if (!(await openIsNews(c.env, row.id))) return;
  const people = await accounts(c, [account, row.account_id]);
  await notify(c.env, {
    to: row.account_id,
    kind: "pulled",
    work_id: row.id,
    actor_id: account,
    team_id: row.team_id,
    // Only a named person's pull is worth an inbox. An anonymous link read has no "who" to
    // report and anything can open a URL, so it stays in the feed.
    opened: account
      ? { byName: nameOf(people, account), title: row.title, url: workUrl(origin(c), row) }
      : undefined,
  });
}

/**
 * Proof a piece of work reached someone who never runs `pull`. Saying it works, or archiving it,
 * is not something you can do without having had the work — but for a browser-only receiver
 * (a tester, a designer) no pull row exists, so the sender's board says "never picked up" about
 * work that has already been checked, and the receiver's inbox never clears.
 *
 * No notification: the proof or the status change is the news, and "@x pulled" alongside
 * "@x verified" is the same fact told twice.
 */
async function recordReceipt(c: Ctx, row: WorkRow, via: string) {
  const account = c.get("account");
  if (!account || row.account_id === account) return;
  const seen = await db(c)
    .prepare("SELECT 1 AS n FROM pull WHERE work_id = ? AND account_id = ?")
    .bind(row.id, account)
    .first();
  if (seen) return;
  await db(c).batch([
    db(c)
      .prepare("INSERT INTO pull (work_id, account_id, via, at) VALUES (?, ?, ?, ?)")
      .bind(row.id, account, via, now()),
    db(c).prepare("UPDATE work SET pulls = pulls + 1 WHERE id = ?").bind(row.id),
  ]);
}

app.get("/v1/work/:id", async (c) => {
  const found = await readableWork(c, c.req.param("id"));
  if (!found) return err(c, 404, WORK_GONE);
  // `peek=1` reads without receiving: the CLI checks a piece of work's status before `ready` or
  // archiving it, and that is not anybody opening the work.
  if (c.req.query("peek") !== "1") await recordPull(c, found.row, c.get("account"), "cli");
  return c.text(found.row.markdown, 200, { "content-type": "text/markdown; charset=utf-8" });
});

/**
 * `passalong export`: every piece of work this account can read — its own, and its teams' — as the
 * markdown stored now, a page at a time in id order, `next` naming where the following page
 * starts. A signed-in CLI keeps no local copies, so this is what makes export a complete backup.
 * It records no pull: a backup is not anybody opening the work, and a pull would tell its author
 * it landed.
 */
const EXPORT_PAGE = 100;
app.get("/v1/export", async (c) => {
  const me = c.get("account");
  const after = c.req.query("after") || "";
  const { results } = await db(c)
    .prepare(
      `SELECT id, markdown FROM work
        WHERE (account_id = ?1 OR team_id IN (SELECT team_id FROM membership WHERE account_id = ?1))
          AND id > ?2
        ORDER BY id LIMIT ?3`,
    )
    .bind(me, after, EXPORT_PAGE)
    .all<{ id: string; markdown: string }>();
  const next = results.length === EXPORT_PAGE ? (results.at(-1)?.id ?? "") : "";
  return c.json({ work: results, next });
});

/**
 * The work this one came out of, with its content and where it has got to.
 *
 * Follow-ups travelled one way. Opening a piece of work handed over the work written under it, and
 * opening one of those handed over nothing: an agent given a follow-up got a document that assumes
 * a piece of work it has never read, and had to go and find the original itself — or, worse, act
 * as though the follow-up were the whole job. A follow-up is more context for a piece of work, so the
 * work travels with it.
 *
 * `state` is what decides whether this follow-up can be acted on at all, so it is answered here
 * rather than left to another call: a follow-up to work nobody has done yet is not work to start.
 * `draft`, `open`, `held` (by whom), `handed in` or `done`.
 *
 * Readable on the follow-up is not enough: the parent is filtered again on its own, so a follow-up
 * shared with your team does not hand you a piece of work from a team you are not in. Like the children
 * route, this records no pull — reading context for a piece of work is not opening that work.
 */
app.get("/v1/work/:id/parent", async (c) => {
  const found = await readableWork(c, c.req.param("id"));
  if (!found) return err(c, 404, WORK_GONE);
  const none = { work: null };
  if (!found.row.parent_id) return c.json(none);
  const parent = await readableWork(c, found.row.parent_id);
  if (!parent) return c.json(none);

  const claim = await c.env.DB.prepare(
    `SELECT c.state, COALESCE(a.name, '') AS name, COALESCE(a.handle, '') AS handle
       FROM claim c LEFT JOIN account a ON a.id = c.account_id
      WHERE c.work_id = ? ORDER BY c.updated DESC LIMIT 1`,
  )
    .bind(parent.row.id)
    .first<{ state: string; name: string; handle: string }>();
  const state =
    parent.row.status === "done"
      ? "done"
      : parent.row.status === "draft"
        ? "draft"
        : claim?.state === "review"
          ? "handed in"
          : claim?.state === "claimed"
            ? "held"
            : "open";
  const [summary] = await summaries(c, [parent.row]);
  const withMarkdown = ["1", "true"].includes(c.req.query("markdown") || "");
  return c.json({
    work: {
      ...summary,
      state,
      by: claim ? { name: claim.name, handle: claim.handle } : null,
      ...(withMarkdown ? { markdown: clipFollowUp(parent.row.id, parent.row.markdown) } : {}),
    },
  });
});

/**
 * Everything around one piece of work, for the hub's page about it: where it is, who has it, what was
 * handed in, and the work it is tied to. No markdown and no pull.
 *
 * The hub reads a piece of work's content from its share page in a script-less frame, never through this,
 * because the hub runs script and a piece of work is markdown somebody else wrote. And looking at your own
 * board is not opening the work: a pull row moves it into its author's "landed" queue and mails
 * them, so this route answers from rows that already exist and writes none.
 *
 * Every related work is filtered on its own, as /parent is: being able to read
 * this one does not hand you the title of a blocker in a team you are not in. `risk` is the
 * reviewer's (migration 0032), so only the author sees it; the rest of a hand-in is what
 * `GET /v1/tasks` already shows anyone who can see the task.
 */
app.get("/v1/work/:id/context", async (c) => {
  const found = await readableWork(c, c.req.param("id"));
  if (!found) return err(c, 404, WORK_GONE);
  const me = c.get("account");
  const at = now();
  const row = found.row;
  const readable =
    "(g.account_id = ? OR g.team_id IN (SELECT team_id FROM membership WHERE account_id = ?))";
  const related = async (sql: string, ...bind: unknown[]) =>
    (
      await c.env.DB.prepare(sql)
        .bind(...bind, me, me)
        .all<WorkRow>()
    ).results;
  // Everything here needs only the work's row, so it is asked at once rather than in turn: in
  // turn it was some twenty round trips to D1 before the page could draw (2026-11-11).
  const [
    held,
    parentRows,
    childRows,
    blockerRows,
    blocksRows,
    said,
    projectRows,
    repoRows,
    reply,
    admin,
    codeRows,
    follow,
  ] = await Promise.all([
    c.env.DB.prepare(
      `SELECT c.*, COALESCE(a.handle, '') AS by_handle, COALESCE(a.name, '') AS by_name
         FROM claim c LEFT JOIN account a ON a.id = c.account_id
        WHERE c.work_id = ? ORDER BY c.updated DESC`,
    )
      .bind(row.id)
      .all<claims.ClaimRow & { by_handle: string; by_name: string }>(),
    row.parent_id
      ? related(`SELECT g.* FROM work g WHERE g.id = ? AND ${readable}`, row.parent_id)
      : Promise.resolve([] as WorkRow[]),
    related(
      `SELECT g.* FROM work g WHERE g.parent_id = ? AND g.status <> 'draft' AND ${readable}
        ORDER BY g.created DESC LIMIT 100`,
      row.id,
    ),
    related(
      `SELECT g.* FROM task_block b JOIN work g ON g.id = b.blocker_id
        WHERE b.work_id = ? AND ${readable} ORDER BY g.created`,
      row.id,
    ),
    related(
      `SELECT g.* FROM task_block b JOIN work g ON g.id = b.work_id
        WHERE b.blocker_id = ? AND ${readable} ORDER BY g.created`,
      row.id,
    ),
    // What each hand-in showed, kept by complete() after its claim went.
    c.env.DB.prepare(
      `SELECT v.ok, v.note, v.detail, v.checks, v.agent, v.writeup, v.pr, v.at, v.account_id,
              COALESCE(a.handle, '') AS handle, COALESCE(a.name, '') AS name
         FROM proof v LEFT JOIN account a ON a.id = v.account_id
        WHERE v.work_id = ? ORDER BY v.at DESC`,
    )
      .bind(row.id)
      .all<{
        ok: number;
        note: string;
        writeup: string;
        detail: string;
        checks: string;
        agent: number;
        pr: string;
        at: string;
        account_id: string;
        handle: string;
        name: string;
      }>(),
    // The projects holding this work, so its page leads to the script and screens beside it. Only
    // the ones this caller could open: a private project linking a team work is its owner's business.
    c.env.DB.prepare(
      `SELECT f.id, f.title, f.color FROM project_work fg JOIN project f ON f.id = fg.project_id
        WHERE fg.work_id = ?
          AND ((f.team_id = '' AND f.created_by = ?)
            OR f.team_id IN (SELECT team_id FROM membership WHERE account_id = ?))
          AND ${IS_APP("f")}
        ORDER BY f.title`,
    )
      .bind(row.id, me, me)
      .all<{ id: string; title: string; color: string }>(),
    // The repos this account's work and agents already use, so whoever marks it Ready can say which
    // repo it is for by picking rather than typing.
    c.env.DB.prepare(
      `SELECT target AS repo FROM work WHERE account_id = ?1 AND target <> ''
       UNION SELECT repo FROM claim WHERE account_id = ?1 AND repo <> ''
       LIMIT 50`,
    )
      .bind(me)
      .all<{ repo: string }>(),
    // Whether this reader may write here, and to whom (claims.mayWrite): "message" to whoever holds
    // it, "note" for whoever takes it, "" for nothing. The work page offers the box only then.
    claims.mayWrite(c.env.DB, row.id, me),
    found.owner ? Promise.resolve(false) : ownsTeam(c, row),
    // Pull and merge requests that named it (code.ts), newest first.
    c.env.DB.prepare(
      "SELECT url, provider, repo, number, title, state, closes, checks, connection_id FROM code_link WHERE work_id = ? ORDER BY at DESC LIMIT 20",
    )
      .bind(row.id)
      .all<{
        url: string;
        provider: string;
        repo: string;
        number: number;
        title: string;
        state: string;
        closes: number;
        checks: string;
        connection_id: string;
      }>(),
    // "auto" for the people it is about, who hear its news anyway (claims.involved).
    Promise.all([claims.involved(c.env.DB, row.id), claims.followers(c.env.DB, row.id)]).then(
      ([about, on]) => (about.includes(me) ? "auto" : on.includes(me) ? "on" : "off"),
    ),
  ]);
  const claimRows = held.results;

  const all = [row, ...parentRows, ...childRows, ...blockerRows, ...blocksRows];
  const views = new Map((await summaries(c, all)).map((v) => [v.id, v]));
  const pick = (rows: WorkRow[]) => rows.map((r) => views.get(r.id)).filter(Boolean);
  const repos = repoRows.results.map((r) => r.repo);
  return c.json({
    work: views.get(row.id),
    target: row.target,
    repos,
    reply,
    owner: found.owner,
    admin,
    follow,
    code: codeRows.results.map(({ connection_id, ...k }) => ({
      ...k,
      connected: Boolean(connection_id),
      closes: Boolean(k.closes),
      checks: checksSay(k.checks),
    })),
    branch: branchFor(row.id, row.title || ""),
    claims: claimRows.map((k) => ({
      state: k.state === "review" ? "review" : k.lease_until > at ? "claimed" : "stalled",
      by: { handle: k.by_handle, name: k.by_name },
      // Yours: the page speaks to you about your own hand-in ("waiting on Hughes"), not about
      // "its author" in the third person.
      mine: k.account_id === c.get("account"),
      agent: k.agent_id,
      host: k.host,
      repo: k.repo,
      note: k.note,
      writeup: k.writeup,
      evidence: k.evidence,
      checks: readChecks(k.checks),
      risk: found.owner ? k.risk : "",
      pr: k.pr,
      claimed_at: k.claimed_at,
      lease_until: k.lease_until,
      updated: k.updated,
    })),
    proofs: said.results.map((v) => ({
      ok: Boolean(v.ok),
      by: { handle: v.handle, name: v.name },
      // Yours: said as "You", since a person can mark work done themselves (claims.finish), or as
      // "Your agent" when an agent handed it in (migration 0079).
      mine: v.account_id === me,
      agent: Boolean(v.agent),
      note: v.note,
      // In plain words, rebuilt from the checks when there are some, so a hand-in from before
      // 2026-11-07 loses its commands and terminal output too (claims.flatten).
      detail: claims.proofText(v.checks) || v.detail,
      // What finishing it took, in the finisher's words: shown under the proof on a Done work.
      writeup: v.writeup,
      // Where the change is, for a person to open: only a web link, since a bare commit hash or
      // branch name is something nobody can click (migration 0080).
      pr: claims.changeLink(v.pr),
      at: v.at,
    })),
    parent: pick(parentRows)[0] ?? null,
    children: pick(childRows),
    blocked_by: pick(blockerRows),
    blocks: pick(blocksRows),
    projects: projectRows.results,
  });
});

/** Follow a piece of work: hear when its code merges or closes, and when it is finished. */
app.on(["PUT", "DELETE"], "/v1/work/:id/follow", async (c) => {
  const found = await readableWork(c, c.req.param("id"));
  if (!found) return err(c, 404, WORK_GONE);
  const on = c.req.method === "PUT";
  await claims.follow(c.env.DB, found.row.id, c.get("account"), on, now());
  return c.json({ id: found.row.id, following: on });
});

app.patch("/v1/work/:id/status", async (c) => {
  const found = await readableWork(c, c.req.param("id"));
  if (!found) return err(c, 404, WORK_GONE);
  const { status, target } = (await c.req.json().catch(() => ({}))) as {
    status?: string;
    target?: unknown;
  };
  const author = found.owner || (await ownsTeam(c, found.row));
  if (!status || !(STATUSES as readonly string[]).includes(status))
    return err(c, 400, `Work's status can only be ${STATUSES.join(", ")}.`);
  // A team's board is everyone's: anyone in the team moves work between Draft and Ready
  // (readableWork has already said they are in it). Archiving stays with its author or an admin.
  if (!author && status === "done")
    return err(c, 403, "Only its author, or a team admin, archives this.");
  const back = unarchiveProblem(found.row.status, status);
  if (back) return err(c, 409, back);
  // No limit here: a draft already counts from the moment it was written (`work_made`), so
  // moving it between Draft, Ready and Done never changes the count, and is never refused for it.
  // Moving occupied work to Draft would hide it while somebody still held a live claim. The author
  // has Stop this agent for that transition.
  if (status === "draft") {
    const held = await c.env.DB.prepare("SELECT 1 FROM claim WHERE work_id = ? LIMIT 1")
      .bind(found.row.id)
      .first();
    if (held) return err(c, 409, "Stop the agent before moving this to Draft.");
  }
  let markdown = setField(found.row.markdown, "status", status);
  // Marking work Ready can also say which repo it is for: the moment somebody decides it is worth
  // doing is the moment they know where. Written into the document as well as the column, so a
  // pulled copy says the same thing the queue does. Only when sent.
  let repo = found.row.target;
  if (status === "ready" && typeof target === "string") {
    repo = claims.repoKey(target).slice(0, 200);
    markdown = repo
      ? setField(markdown, "target_context", repo)
      : dropField(markdown, "target_context");
  }
  // Archiving lets go of everyone on it. A hand-in left waiting on a piece of work that is already Done is
  // one nobody can answer: it sat in Needs you and on the board's In review lists, and 61 were
  // stuck that way in production (0055_archive_claims.sql). Whoever held it or handed it in hears
  // it is done with — not "accepted", which closing a hand-in says; nobody reviewed this one.
  if (status === "done") {
    const { results: held } = await c.env.DB.prepare(
      "SELECT DISTINCT account_id FROM claim WHERE work_id = ?",
    )
      .bind(found.row.id)
      .all<{ account_id: string }>();
    if (held.length) {
      await c.env.DB.prepare("DELETE FROM claim WHERE work_id = ?").bind(found.row.id).run();
      for (const { account_id } of held)
        await notify(c.env, {
          to: account_id,
          kind: "archived",
          work_id: found.row.id,
          actor_id: c.get("account"),
          team_id: found.row.team_id,
        });
    }
  }
  // Archived by a person, not finished: Done says which (0054_outcome.sql). Leaving Done clears it.
  await c.env.DB.prepare(
    "UPDATE work SET status = ?, outcome = ?, markdown = ?, target = ?, updated = ? WHERE id = ?",
  )
    .bind(status, status === "done" ? "archived" : "", markdown, repo, now(), found.row.id)
    .run();
  // Ready, and in no project yet: filed by the same rules as new work (claims.fileWork).
  if (status === "ready")
    await claims.fileWork(
      c.env.DB,
      {
        id: found.row.id,
        team_id: found.row.team_id,
        account_id: found.row.account_id,
        target: repo,
      },
      { by: c.get("account"), at: now() },
    );
  // Ready is when a piece of work reaches people: whoever it is addressed to is told now, never while it
  // was a draft (announceWork). Everything about the address is new to them.
  if (found.row.status === "draft" && status === "ready") {
    const r = found.row;
    const team = r.team_id
      ? await c.env.DB.prepare("SELECT * FROM team WHERE id = ?").bind(r.team_id).first<TeamRow>()
      : null;
    const toAccount = r.to_account_id
      ? await c.env.DB.prepare("SELECT id, handle, name, email FROM account WHERE id = ?")
          .bind(r.to_account_id)
          .first<AccountRow>()
      : null;
    const toGroup = r.to_group_id
      ? await c.env.DB.prepare("SELECT id, slug, name FROM team_group WHERE id = ?")
          .bind(r.to_group_id)
          .first<{ id: string; slug: string; name: string }>()
      : null;
    await announceWork(c, {
      id: r.id,
      account: r.account_id,
      title: r.title,
      url: workUrl(origin(c), r),
      team,
      toAccount,
      toGroup,
      addressed: Boolean(toAccount && toAccount.id !== r.account_id),
      handedToGroup: Boolean(toGroup),
      newlyShared: Boolean(team),
    });
  }
  // Anything a person who is not the author does to a piece of work, its author hears about. Archiving
  // told them and un-archiving did not, which is the asymmetry that let a piece of work move on somebody
  // else's say-so in silence.
  if (!found.owner && found.row.status === "done" && status !== "done") {
    await notify(c.env, {
      to: found.row.account_id,
      kind: "reopened",
      work_id: found.row.id,
      actor_id: c.get("account"),
      team_id: found.row.team_id,
    });
  }
  // The end of the loop: someone else shipped what you handed them.
  if (!found.owner && status === "done") {
    await recordReceipt(c, found.row, "web");
    const account = c.get("account");
    const people = await accounts(c, [account, found.row.account_id]);
    await notify(c.env, {
      to: found.row.account_id,
      kind: "archived",
      work_id: found.row.id,
      actor_id: account,
      team_id: found.row.team_id,
      mail: () =>
        sendArchived(c.env, {
          to: people.get(found.row.account_id)?.email || "",
          byName: nameOf(people, account),
          title: found.row.title,
          url: workUrl(origin(c), found.row),
        }),
    });
  }
  return c.json({ id: found.row.id, status });
});

/** The longest title a person can give from the hub: a card and a row still hold it. */
const TITLE_MAX = 200;

/** Rename a piece of work: anyone in its team, as they may move it. */
app.patch("/v1/work/:id/title", async (c) => {
  const found = await readableWork(c, c.req.param("id"));
  if (!found) return err(c, 404, WORK_GONE);
  const sent = (await c.req.json().catch(() => null)) as { title?: unknown } | null;
  const title = typeof sent?.title === "string" ? sent.title.replace(/\s+/g, " ").trim() : "";
  if (!title) return err(c, 400, "It needs a title.");
  if (title.length > TITLE_MAX)
    return err(c, 400, `Keep the title to ${TITLE_MAX} characters or fewer.`);
  const { row } = found;
  if (title === row.title) return c.json({ id: row.id, title });
  const at = now();
  // Done is listed by `updated` as when it was finished, so renaming finished work leaves it alone.
  await c.env.DB.prepare(
    "UPDATE work SET title = ?, markdown = ?, updated = CASE WHEN status = 'done' THEN updated ELSE ? END WHERE id = ?",
  )
    .bind(title, setField(row.markdown, "title", title), at, row.id)
    .run();
  // On the thread, where its author and whoever holds it read what others changed.
  await claims.event(c.env.DB, row.id, "noted", {
    account: c.get("account"),
    body: `Renamed this from "${row.title}".`,
    at,
  });
  return c.json({ id: row.id, title });
});

/** The longest reason a "not me" keeps. */
const NOTE_MAX = 280;

/**
 * "Not me, and why", from somebody passing work they do not hold — stored and told to the author
 * and the room.
 */
async function recordDecline(c: Ctx & { env: Env }, row: WorkRow, note: string) {
  const account = c.get("account");
  // The thread line keeps it off this person's list, and it is what everyone reads.
  await claims.event(c.env.DB, row.id, "passed", { account, body: note, at: now() });

  const people = await accounts(c, [account, row.account_id]);
  await notify(c.env, {
    to: row.account_id,
    kind: "passed",
    work_id: row.id,
    actor_id: account,
    team_id: row.team_id,
    note,
  });
  // And once for the room. Work nobody will take is the thing a channel is for: it has stopped
  // moving, and whoever picks it up is probably reading there.
  await announce(c.env, {
    kind: "passed",
    team_id: row.team_id,
    text: line({
      kind: "passed",
      actor_name: nameOf(people, account),
      title: row.title,
      times: 1,
    }),
    title: row.title,
    note,
    url: workUrl(origin(c), row),
  });
  count(c, "work_acked", { taken: false });
}

const personAgent = claims.personAgent;

// ---- email in: work from email (src/inbound.ts, migrations/0051_inbound.sql) ------------------

const inboundDomain = (env: Env) =>
  String(env.INBOUND_DOMAIN || "")
    .trim()
    .toLowerCase();

/**
 * The address for anything: `key+new@domain`. Empty when there is no key or no domain.
 */
const addressesOf = (key: string | undefined, domain: string) => ({
  [ANYTHING]: key && domain ? `${key}+${ANYTHING}@${domain}` : "",
});

/** The webhook URL, on the same key: `<origin>/v1/in/<key>`. */
const hookOf = (key: string, base: string) => `${base}/v1/in/${key}`;

/** This account's addresses, if it has them, and every sender that has written to them. */
app.get("/v1/inbound", async (c) => {
  const domain = inboundDomain(c.env);
  const me = c.get("account");
  const box = await c.env.DB.prepare("SELECT key FROM inbound WHERE account_id = ?")
    .bind(me)
    .first<{ key: string }>();
  const { results } = await c.env.DB.prepare(
    `SELECT sender, state, subject, first_at, last_at, times FROM inbound_sender
      WHERE account_id = ? ORDER BY state = 'pending' DESC, last_at DESC LIMIT 100`,
  )
    .bind(me)
    .all();
  return c.json({
    available: Boolean(domain),
    addresses: box ? addressesOf(box.key, domain) : null,
    hook: box ? hookOf(box.key, origin(c)) : null,
    senders: results,
  });
});

/** Make the addresses, or replace them with new ones: the old ones stop working at once. */
app.post("/v1/inbound", async (c) => {
  const domain = inboundDomain(c.env);
  if (!domain) return err(c, 409, "Email in isn't set up on this server.");
  const key = rid(16);
  await c.env.DB.prepare(
    `INSERT INTO inbound (account_id, key, created) VALUES (?, ?, ?)
     ON CONFLICT(account_id) DO UPDATE SET key = excluded.key, created = excluded.created`,
  )
    .bind(c.get("account"), key, now())
    .run();
  count(c, "inbound_address");
  return c.json({ addresses: addressesOf(key, domain), hook: hookOf(key, origin(c)) });
});

/** Turn it off. Senders are kept, so turning it back on does not ask about them again. */
app.delete("/v1/inbound", async (c) => {
  await c.env.DB.prepare("DELETE FROM inbound WHERE account_id = ?").bind(c.get("account")).run();
  return c.json({ addresses: null, hook: null });
});

/** Allow or block a sender. Allowing does not replay what it already sent; its next email counts. */
app.patch("/v1/inbound/senders", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { sender?: unknown; state?: unknown };
  const state = body.state === "allowed" || body.state === "blocked" ? body.state : "";
  if (!state || typeof body.sender !== "string")
    return err(c, 400, 'Send {"sender": "<address>", "state": "allowed" | "blocked"}.');
  const done = await c.env.DB.prepare(
    "UPDATE inbound_sender SET state = ? WHERE account_id = ? AND sender = ?",
  )
    .bind(state, c.get("account"), body.sender.trim().toLowerCase())
    .run();
  if (!done.meta.changes) return err(c, 404, "No sender with that address has written to you.");
  return c.json({ sender: body.sender.trim().toLowerCase(), state });
});

/** Dispatch through the app's own routes as the account, so work from email obeys every rule. */
async function asOwner(
  env: Env,
  ctx: ExecutionContext | undefined,
  account: string,
  method: string,
  path: string,
  body: string,
  type: string,
) {
  const base = (env.PUBLIC_ORIGIN || "https://passalong.dev").replace(/\/$/, "");
  const res = await app.fetch(
    asAccount(
      new Request(`${base}${path}`, { method, headers: { "content-type": type }, body }),
      account,
      "email",
    ),
    env,
    ctx,
  );
  return { ok: res.ok, status: res.status, text: await res.text() };
}

/**
 * Make the work something sent in, or count it against the open one it repeats. Shared by email
 * and webhooks, so both obey the same rules: published through PUT /v1/work/:id as the account,
 * Ready at once so whoever it is for can pick it up, and a repeat one piece of work with at most
 * one note an hour on its thread.
 */
async function intake(
  env: Env,
  ctx: ExecutionContext | undefined,
  g: {
    account: string;
    target: string;
    /** The team it is filed in, and who inside it, as the URL said; "" keeps it to the account. */
    team?: string;
    to?: string;
    print: string;
    title: string;
    summary: string;
    body: string;
    /** The reader's tag, when it gave one: description, never a rule. */
    tags?: string[];
    again: string;
  },
): Promise<{ id: string; created: boolean }> {
  const me = g.account;
  const at = now();
  const open = await env.DB.prepare(
    `SELECT a.work_id, a.times, a.noted_at FROM inbound_work a JOIN work g ON g.id = a.work_id
      WHERE a.account_id = ? AND a.fingerprint = ? AND g.status <> 'done'`,
  )
    .bind(me, g.print)
    .first<{ work_id: string; times: number; noted_at: string }>();
  if (open) {
    const times = open.times + 1;
    const quiet = !open.noted_at || Date.parse(at) - Date.parse(open.noted_at) >= NOTE_EVERY_MS;
    await env.DB.prepare(
      "UPDATE inbound_work SET times = ?, last_at = ?, noted_at = ? WHERE account_id = ? AND fingerprint = ?",
    )
      .bind(times, at, quiet ? at : open.noted_at, me, g.print)
      .run();
    // A note on the work's thread, so whoever holds it hears it is still happening. At most
    // hourly: an alert storm is one line, not a hundred.
    if (quiet)
      await asOwner(
        env,
        ctx,
        me,
        "POST",
        `/v1/work/${open.work_id}/reply`,
        // The note's own time on the thread is the latest one.
        JSON.stringify({ body: `${g.again}: ${times} times in all.` }),
        "application/json",
      );
    return { id: open.work_id, created: false };
  }

  const id = rid(8);
  let markdown = setField(g.body, "title", g.title);
  markdown = setField(markdown, "summary", g.summary.slice(0, SUMMARY_MAX));
  if (g.tags?.length) markdown = setList(markdown, "tags", g.tags);
  // Ready at once, like all new work: an alert held in Draft reached nobody (2026-10-17). Who may
  // send is already decided — an email sender has to be allowed, a webhook needs the key.
  markdown = setField(markdown, "status", "ready");
  if (g.target) markdown = setField(markdown, "target_context", g.target);
  if (g.team) markdown = setField(markdown, "team", g.team);
  if (g.team && g.to) markdown = setField(markdown, "to", g.to);
  let made = await asOwner(env, ctx, me, "PUT", `/v1/work/${id}`, markdown, "text/markdown");
  // A team the URL named that the account cannot file in (a typo, a team it left) must not lose the
  // alert: it is filed as the account's own, saying why, rather than dropped.
  if (!made.ok && g.team) {
    console.error("inbound work refused for its team", made.status, made.text.slice(0, 200));
    let mine = dropField(dropField(markdown, "team"), "to");
    mine = mine.replace(
      /\n---\n/,
      `\n---\n\n> Not filed in ${g.team}: ${made.text.slice(0, 200)}\n`,
    );
    made = await asOwner(env, ctx, me, "PUT", `/v1/work/${id}`, mine, "text/markdown");
  }
  if (!made.ok) {
    console.error("inbound work refused", made.status, made.text.slice(0, 200));
    return { id: "", created: false };
  }
  await env.DB.prepare(
    `INSERT INTO inbound_work (account_id, fingerprint, work_id, last_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(account_id, fingerprint) DO UPDATE SET work_id = excluded.work_id,
       times = 1, last_at = excluded.last_at, noted_at = ''`,
  )
    .bind(me, g.print, id, at)
    .run();
  return { id, created: true };
}

/**
 * A webhook: `POST /v1/in/<key>`, from Sentry, PostHog, GitHub Actions or anything that can POST JSON (readHook in
 * inbound.ts says which). The key in the path is the credential — the same one the email addresses
 * carry, so New addresses rotates both. Public by path, like the billing webhooks, because the
 * sender has no account here.
 *
 * shortcut: Sentry's HMAC signature is not checked, because that needs its client secret stored
 * per account; the unguessable key is the credential. Check it when someone asks for the secret.
 *
 * Every reading it can act on answers 200, and so does one it chose to ignore (a resolved issue,
 * Sentry's installation ping): a webhook that errors is one its sender retries and then disables.
 */
app.post("/v1/in/:key", async (c) => {
  const box = await c.env.DB.prepare("SELECT account_id FROM inbound WHERE key = ?")
    .bind(c.req.param("key").toLowerCase())
    .first<{ account_id: string }>();
  if (!box) return err(c, 404, "No such address. Copy it again from Settings.");
  const raw = await c.req.text();
  if (raw.length > 1024 * 1024) return err(c, 413, "That is over 1 MB. Send a smaller one.");
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return err(c, 400, 'Send JSON, for example {"title": "Checkout is down", "text": "..."}.');
  }
  return received(c, box.account_id, body, {
    team: c.req.query("team"),
    to: c.req.query("to"),
    repo: c.req.query("repo"),
  });
});

/**
 * What a webhook sent, once its sender is known: from a pasted URL (`/v1/in/:key`), or from a
 * connected GitHub App or GitLab project (`/v1/code/...`), which say their team themselves. A pull
 * or merge request links to work; anything else is read as news and filed.
 */
async function received(
  c: Context<{ Bindings: Env; Variables: Vars }>,
  account: string,
  body: unknown,
  where: { team?: string; to?: string; repo?: string; conn?: CodeConnection },
) {
  // A review on a linked change goes back to whoever has the work (CODE-NEXT.md item 4).
  const review = readReview(c.req.raw.headers, body);
  if (review) {
    const name = `${review.provider === "gitlab" ? "merge request" : "pull request"} #${review.number}`;
    const who = review.who.login || "Someone";
    let comments = review.comments;
    if (review.review && where.conn?.provider === "github") {
      const token = await githubAppToken(c.env, where.conn.external_id).catch(() => "");
      if (token)
        comments = await githubReviewComments(
          token,
          review.repo,
          review.number,
          review.review,
        ).catch(() => []);
    }
    const text =
      review.kind === "approved"
        ? `${who} approved ${name}: ${review.url}`
        : [
            `${who} asked for changes on ${name}: ${review.url}`,
            review.body,
            ...comments.map((x) => `- ${[x.path, x.line].filter(Boolean).join(":")}: ${x.text}`),
          ]
            .filter(Boolean)
            .join("\n")
            .slice(0, 4000);
    const moved = await claims.reviewChange(
      c.env.DB,
      account,
      { url: review.url, changes: review.kind === "changes", text, provider: review.provider },
      now(),
    );
    const after = later(c);
    for (const m of moved.filter((m) => m.back)) {
      const job = codeComments(c.env, m.id, origin(c));
      if (after) after(job);
      else await job;
    }
    return c.json({ ok: true, reviewed: moved.map((m) => m.id) });
  }
  if (isReviewNoise(c.req.raw.headers)) return c.json({ ok: true, reviewed: [] });
  // A pull or merge request, or a commit pushed to the default branch, links to the work it names
  // and can finish it; it never makes work.
  const one = readChange(c.req.raw.headers, body);
  const changes = one ? [one] : readPush(c.req.raw.headers, body);
  if (one || isPush(c.req.raw.headers)) {
    const at = now();
    const linked: string[] = [];
    for (const one of changes) {
      // Who opened it, credited to whoever linked that GitHub or GitLab user here (CODE-NEXT.md B).
      const host = one.provider === "gitlab" ? new URL(one.url).origin : "";
      const change = {
        ...one,
        who: one.author?.login ?? "",
        by: await whoIs(c.env.DB, one.provider, host, one.author?.id ?? ""),
      };
      const moved =
        change.refs.length || !change.commit
          ? await claims.linkChange(c.env.DB, account, change, at)
          : [];
      linked.push(...moved.map((m) => m.id));
      if (where.conn && moved.length)
        await c.env.DB.prepare(
          "UPDATE code_link SET connection_id = ? WHERE url = ? AND connection_id = ''",
        )
          .bind(where.conn.id, change.url)
          .run();
      if (moved.length && !change.commit) {
        // What its hover card says beyond title and state: a draft, and its size.
        const stats = change.stats;
        await c.env.DB.prepare(
          `UPDATE code_link SET draft = ?, additions = COALESCE(?, additions),
             deletions = COALESCE(?, deletions), files = COALESCE(?, files) WHERE url = ?`,
        )
          .bind(
            change.draft ? 1 : 0,
            stats?.additions ?? null,
            stats?.deletions ?? null,
            stats?.files ?? null,
            change.url,
          )
          .run();
        const conn = where.conn;
        if (!stats && conn?.provider === "gitlab" && change.state !== "closed") {
          const sized = (async () => {
            const got = await gitlabStats(
              conn.host,
              await gitlabAccess(c.env, conn),
              change.repo,
              change.number,
            ).catch(() => null);
            if (got)
              await c.env.DB.prepare(
                "UPDATE code_link SET additions = ?, deletions = ?, files = ? WHERE url = ?",
              )
                .bind(got.additions, got.deletions, got.files, change.url)
                .run();
          })();
          const after = later(c);
          if (after) after(sized);
          else await sized;
        }
      }
      for (const m of moved.filter((m) => m.finished)) {
        reportStep(c, "work_finished", account, { by: "code" });
        await logShipped(
          c.env,
          account,
          m.id,
          `${m.title}: ${change.commit ? "commit" : change.provider === "gitlab" ? "merge request" : "pull request"} “${change.title}” merged, ${change.url}`,
          at,
        );
      }
      // Everyone the work is about hears that its change merged or closed, as Linear tells an
      // issue's subscribers; a change that only mentions the work is news too, without moving it.
      for (const m of moved.filter((m) => m.ended))
        for (const to of await claims.workPeople(c.env.DB, m.id))
          await notify(c.env, {
            to,
            kind: m.finished ? "code_merged" : m.back ? "review_closed" : "code_changed",
            work_id: m.id,
            actor_id: "",
            team_id: m.team_id,
            note:
              m.finished || m.back
                ? change.url
                : `${m.ended === "merged" ? "merged" : "closed without merging"}: ${change.url}`,
          });
    }
    const after = later(c);
    for (const id of new Set(linked)) {
      const job = codeComments(c.env, id, origin(c));
      if (after) after(job);
      else await job;
    }
    return c.json({ ok: true, linked });
  }
  // A run or pipeline for a linked change: its checks, on the work page (CODE-NEXT.md item 8).
  const ran = readRunChecks(c.req.raw.headers, body);
  if (ran)
    return c.json({ ok: true, checked: await claims.setChecks(c.env.DB, account, ran, now()) });
  // A run that passed on the default branch finishes the failure it was filed as, when nobody is on
  // it. Somebody holding it hears it on the thread and finishes it themselves.
  const green = passedRun(c.req.raw.headers, body);
  if (green) {
    const open = await c.env.DB.prepare(
      `SELECT a.work_id FROM inbound_work a JOIN work g ON g.id = a.work_id
        WHERE a.account_id = ? AND a.fingerprint = ? AND g.status <> 'done'`,
    )
      .bind(account, hookPrint(green))
      .first<{ work_id: string }>();
    if (!open) return c.json({ ok: true, fixed: null });
    const at = now();
    const said = [green.title, green.url].filter(Boolean).join(": ");
    const done = await claims.finish(c.env.DB, open.work_id, { account, at, note: said });
    if ("done" in done) reportStep(c, "work_finished", account, { by: "code" });
    else
      await claims.event(c.env.DB, open.work_id, "noted", {
        account,
        body: `${said}. If that was the fix, finish it.`,
        at,
        via: c.req.header("x-github-event")
          ? "github"
          : c.req.header("x-gitlab-event")
            ? "gitlab"
            : "",
      });
    return c.json({ ok: true, fixed: "done" in done ? open.work_id : null });
  }
  const hook = readHook(c.req.raw.headers, body);
  if (!hook) return c.json({ ok: true, made: null });
  const from = SOURCE_NAMES[hook.source];
  let ctx: ExecutionContext | undefined;
  try {
    // Reading executionCtx throws where there is none (a test, some local paths).
    ctx = c.executionCtx as unknown as ExecutionContext;
  } catch {}
  // Filing runs past the answer (2026-11-08): a sender with a short timeout gave up mid-filing and
  // lost the report (Khaime's reporter allows 5 seconds), while the work was still being written.
  // The answer waits up to HOOK_ANSWER_MS for it, so a quick filing still says what it made; past
  // that the sender is told it was accepted, and the Worker finishes the filing on its own.
  const job = (async () => {
    const log = where.conn ? await failedLog(c.env, where.conn, body).catch(() => null) : null;
    const file =
      log && c.env.SHOTS
        ? await storeAttachment(
            c,
            c.env.SHOTS,
            account,
            "text/plain",
            new TextEncoder().encode(log.text).buffer as ArrayBuffer,
            `${log.job || "job"} log.txt`,
          )
        : null;
    const made = await intake(c.env, ctx, {
      account: account,
      // `?repo=owner/repo` on the URL: one Sentry or PostHog project per repo, so its work arrives
      // already pointed at it. GitHub names its own repo, so its URL needs none.
      target: claims.repoKey(where.repo || hook.repo || "").slice(0, 200),
      // `?team=slug` (and `&to=@handle` or `#group`): onto that team's board. The person who pasted
      // the URL chose it; without it the work stays theirs alone, which is how one went missing
      // from a team's board. A team the account is not in is refused by the publish, as anywhere.
      team: (where.team || "").trim().slice(0, 60),
      to: (where.to || "").trim().slice(0, 200),
      print: hookPrint(hook),
      title: hook.title,
      summary: `Sent in by ${from}: ${hook.title}`,
      body:
        emailBody({ from, at: now(), text: hook.text, via: `from ${from}` }) +
        (log && file
          ? `\n\nThe end of the failed ${log.step ? `step “${log.step}” in ` : ""}job “${log.job}”: [${file.name}](${file.url})${log.url ? ` ([the job](${log.url}))` : ""}\n`
          : ""),
      again: `${from} sent this again`,
    });
    if (made.created) {
      count(c, "inbound_hook", { source: hook.source });
      await notify(c.env, {
        to: account,
        kind: "hooked",
        work_id: made.id,
        actor_id: "",
        note: `${from}, ready to pick up`,
      });
    }
    return made;
  })();
  if (!ctx) {
    const made = await job;
    return c.json({ ok: true, made: made.id || null, merged: Boolean(made.id) && !made.created });
  }
  ctx.waitUntil(job.catch((e) => console.error("inbound hook", (e as Error).message)));
  const made = await Promise.race([
    job.catch(() => null),
    new Promise<null>((done) => setTimeout(() => done(null), HOOK_ANSWER_MS)),
  ]);
  if (!made) return c.json({ ok: true, made: null, queued: true }, 202);
  return c.json({ ok: true, made: made.id || null, merged: Boolean(made.id) && !made.created });
}

// ---- Connected GitHub and GitLab (connect.ts, 0094_code_connection.sql) ----------------------

type CodeConnection = {
  id: string;
  team_id: string;
  account_id: string;
  provider: "github" | "gitlab";
  host: string;
  external_id: string;
  name: string;
  selection: string;
  manage_url: string;
  token: string;
  refresh: string;
  expires: string;
  secret: string;
  comments: number;
};
const CODE_STATE_MS = 15 * 60 * 1000;
const CODE_PAGE = "/hub/settings/integrations";

/**
 * The team, by slug, when the caller owns it: only an owner connects or disconnects its code. No
 * slug is the caller's own work, for someone in no team; `id` is then ''.
 */
async function ownedTeam(c: Ctx, slug: string): Promise<{ id: string } | null> {
  // No team: the person's own space, which everyone has, in teams or not.
  if (!slug) return { id: "" };
  return (await myTeams(c)).find((t) => t.slug === slug && t.role === "owner") ?? null;
}

/** A connection the caller may change: one of a team they own. */
async function ownedConnection(c: Ctx, id: string) {
  const row = await c.env.DB.prepare("SELECT * FROM code_connection WHERE id = ?")
    .bind(id)
    .first<CodeConnection>();
  if (!row) return null;
  if (!row.team_id) return row.account_id === c.get("account") ? row : null;
  const owns = await c.env.DB.prepare(
    "SELECT 1 FROM membership WHERE team_id = ? AND account_id = ? AND role = 'owner'",
  )
    .bind(row.team_id, c.get("account"))
    .first();
  return owns ? row : null;
}

/** A Connect that is going out: remembered for the callback, which has no session. */
async function codeState(c: Ctx, team: string, provider: string, account = c.get("account")) {
  const state = randomToken();
  await c.env.DB.prepare(
    "INSERT INTO code_state (state, team_id, account_id, provider, created) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(state, team, account, provider, now())
    .run();
  return state;
}

/** The state a callback came back with, used once. Null when unknown, old, or another provider's. */
async function takeState(env: Env, state: string, provider: string) {
  if (!state) return null;
  const row = await env.DB.prepare("SELECT * FROM code_state WHERE state = ?")
    .bind(state)
    .first<{ team_id: string; account_id: string; provider: string; created: string }>();
  await env.DB.prepare("DELETE FROM code_state WHERE state = ? OR created < ?")
    .bind(state, new Date(Date.now() - CODE_STATE_MS).toISOString())
    .run();
  if (!row || row.provider !== provider) return null;
  if (Date.now() - Date.parse(row.created) > CODE_STATE_MS) return null;
  return row;
}

/** A GitLab connection's access token, refreshed first when gitlab.com says it has run out. */
async function gitlabAccess(env: Env, k: CodeConnection): Promise<string> {
  const key = env.CODE_KEY ?? "";
  const token = await unseal(key, k.token);
  if (!k.refresh || !k.expires || Date.parse(k.expires) - Date.now() > 60_000) return token;
  const fresh = await gitlabToken(env, { refresh: await unseal(key, k.refresh) }, now());
  if (!fresh) return token;
  await env.DB.prepare(
    "UPDATE code_connection SET token = ?, refresh = ?, expires = ? WHERE id = ?",
  )
    .bind(await seal(key, fresh.token), await seal(key, fresh.refresh), fresh.expires, k.id)
    .run();
  return fresh.token;
}

/** The end of the log of a run or pipeline that failed, read through its connection. */
async function failedLog(env: Env, k: CodeConnection, body: unknown) {
  const b = (body ?? {}) as {
    workflow_run?: { id?: number };
    repository?: { full_name?: string };
    object_kind?: string;
    object_attributes?: { id?: number };
    project?: { path_with_namespace?: string };
  };
  if (k.provider === "github" && b.workflow_run?.id && b.repository?.full_name) {
    const token = await githubAppToken(env, k.external_id);
    return token ? githubRunLog(token, b.repository.full_name, String(b.workflow_run.id)) : null;
  }
  if (k.provider === "gitlab" && b.object_kind === "pipeline" && b.object_attributes?.id)
    return gitlabPipelineLog(
      k.host,
      await gitlabAccess(env, k),
      b.project?.path_with_namespace ?? "",
      String(b.object_attributes.id),
    );
  return null;
}

/**
 * A line on the Log page of each project the work is in, when code finished it and no agent handed
 * it in (CODE-NEXT.md item 7, decided 2026-12-10): agents write the Log themselves at hand-in. Only
 * a page already named Log; none is made. Saved as a new version, as any edit is.
 */
async function logShipped(env: Env, account: string, id: string, line: string, at: string) {
  try {
    if (
      await env.DB.prepare("SELECT 1 FROM proof WHERE work_id = ? AND agent = 1").bind(id).first()
    )
      return;
    const { results } = await env.DB.prepare(
      `SELECT id, body, version FROM document WHERE lower(name) IN ('log', 'log.md')
         AND project_id IN (SELECT project_id FROM project_work WHERE work_id = ?)`,
    )
      .bind(id)
      .all<{ id: string; body: string; version: number }>();
    for (const d of results) {
      const body = `${d.body.trimEnd()}\n- ${at.slice(0, 10)}: ${line}\n`;
      await env.DB.batch([
        env.DB.prepare(
          "UPDATE document SET body = ?, version = version + 1, updated_by = ?, updated = ? WHERE id = ? AND version = ?",
        ).bind(body, account, at, d.id, d.version),
        env.DB.prepare(
          "INSERT OR IGNORE INTO document_revision (document_id, version, body, saved_by, saved_at, client) SELECT id, version, body, updated_by, updated, 'code' FROM document WHERE id = ? AND version = ?",
        ).bind(d.id, d.version + 1),
      ]);
    }
  } catch (e) {
    console.error("log shipped", (e as Error).message);
  }
}

const COMMENT_STAGE: Record<string, string> = {
  draft: "Draft",
  todo: "To do",
  working: "In progress",
  review: "In review",
  done: "Done",
};

/**
 * Keep Passalong's one comment on each pull or merge request linked to this work saying where the
 * work stands (CODE-NEXT.md item 5). Only changes that came through a connection with comments on,
 * and only when the stage changed since the last edit. A failure is logged and left: the next move
 * tries again.
 */
async function codeComments(env: Env, id: string, base: string): Promise<void> {
  try {
    const w = await env.DB.prepare(
      `SELECT id, title, status, (SELECT GROUP_CONCAT(state) FROM claim WHERE work_id = work.id) AS held
         FROM work WHERE id = ?`,
    )
      .bind(id)
      .first<{ id: string; title: string; status: string; held: string | null }>();
    if (!w) return;
    const stage =
      w.status === "done"
        ? "done"
        : w.status === "draft"
          ? "draft"
          : (w.held ?? "").includes("review")
            ? "review"
            : w.held
              ? "working"
              : "todo";
    const { results } = await env.DB.prepare(
      `SELECT l.url AS link, l.repo AS repo, l.number AS number, l.comment AS comment, k.*
         FROM code_link l JOIN code_connection k ON k.id = l.connection_id
        WHERE l.work_id = ? AND l.number > 0 AND k.comments = 1 AND l.said <> ?`,
    )
      .bind(id, stage)
      .all<CodeConnection & { link: string; repo: string; number: number; comment: string }>();
    const title = w.title.replace(/[[\]]/g, "");
    const body = `**Passalong:** [${title}](${workUrl(base, w)}) is ${COMMENT_STAGE[stage]}.`;
    for (const k of results) {
      const made =
        k.provider === "github"
          ? await githubAppToken(env, k.external_id).then((t) =>
              t ? githubComment(t, k.repo, k.number, body, k.comment) : "",
            )
          : await gitlabComment(
              k.host,
              await gitlabAccess(env, k),
              k.repo,
              k.number,
              body,
              k.comment,
            );
      if (made)
        await env.DB.prepare(
          "UPDATE code_link SET comment = ?, said = ? WHERE work_id = ? AND url = ?",
        )
          .bind(made, stage, id, k.link)
          .run();
    }
  } catch (e) {
    console.error("code comment", (e as Error).message);
  }
}

/** What is connected, for each team the caller is in, and which kinds can be connected here. */
/**
 * A linked pull or merge request as its hover card shows it: what GitHub or GitLab last said about
 * it, and the work it closes that this reader may open. Nothing is fetched from them on hover.
 */
app.get("/v1/code/change", async (c) => {
  const url = (c.req.query("url") || "").slice(0, 400);
  const { results } = await c.env.DB.prepare(
    `SELECT l.work_id, l.provider, l.repo, l.number, l.title, l.state, l.closes, l.who, l.at,
            l.updated, l.checks, l.draft, l.additions, l.deletions, l.files, g.title AS work_title,
            g.status AS work_status
       FROM code_link l JOIN work g ON g.id = l.work_id WHERE l.url = ? LIMIT 10`,
  )
    .bind(url)
    .all<{
      work_id: string;
      provider: string;
      repo: string;
      number: number;
      title: string;
      state: string;
      closes: number;
      who: string;
      at: string;
      updated: string;
      checks: string;
      draft: number;
      additions: number;
      deletions: number;
      files: number;
      work_title: string;
      work_status: string;
    }>();
  const seen = [];
  for (const r of results) if (await readableWork(c, r.work_id)) seen.push(r);
  const k = seen[0];
  if (!k) return err(c, 404, "That change isn't linked to work you can see.");
  return c.json({
    change: {
      url,
      provider: k.provider,
      repo: k.repo,
      number: k.number,
      title: k.title,
      state: k.state,
      draft: Boolean(k.draft),
      who: k.who,
      opened: k.at,
      updated: k.updated,
      checks: checksSay(k.checks),
      ...(k.additions >= 0
        ? { size: { additions: k.additions, deletions: k.deletions, files: k.files } }
        : {}),
    },
    work: seen.map((r) => ({
      id: r.work_id,
      title: r.work_title,
      status: r.work_status,
      closes: Boolean(r.closes),
    })),
  });
});

app.get("/v1/code", async (c) => {
  const teams = await myTeams(c);
  const ids = teams.map((t) => t.id);
  const rows = (
    await c.env.DB.prepare(
      `SELECT k.*, (SELECT COUNT(*) FROM code_repo r WHERE r.connection_id = k.id) AS repos,
              COALESCE(a.handle, '') AS by_handle, COALESCE(a.name, '') AS by_name
         FROM code_connection k LEFT JOIN account a ON a.id = k.account_id
        WHERE k.team_id IN (${ids.map(() => "?").join(",") || "''"})
           OR (k.team_id = '' AND k.account_id = ?)
        ORDER BY k.created`,
    )
      .bind(...ids, c.get("account"))
      .all<CodeConnection & { repos: number; by_handle: string; by_name: string }>()
  ).results;
  const team = new Map(teams.map((t) => [t.id, t]));
  return c.json({
    github: githubReady(c.env),
    gitlab: gitlabReady(c.env),
    gitlab_com: gitlabComReady(c.env),
    connections: rows.map((k) => ({
      id: k.id,
      provider: k.provider,
      host: k.host,
      // A GitLab connected with a pasted token, not the gitlab.com sign-in (which can refresh).
      token: k.provider === "gitlab" && !k.refresh,
      name: k.name,
      // Whose board its failed builds go on; '' is whoever connected it. Links reach further: work in
      // any team that person is in (claims.linkChange).
      team: team.get(k.team_id)?.slug ?? "",
      mine: k.account_id === c.get("account"),
      by: displayName({ id: k.account_id, handle: k.by_handle, name: k.by_name }),
      manage: k.team_id ? team.get(k.team_id)?.role === "owner" : true,
      selection: k.selection,
      manage_url: k.manage_url,
      repos: k.repos,
      comments: k.comments !== 0,
    })),
  });
});

/**
 * Turn a connection's comments on pull and merge requests on or off, or say whose board its failed
 * builds go on: a team's, or '' for whoever connected it. Only that person may say: it acts with
 * their sign-in, and that team's other owners can then use it.
 */
app.patch("/v1/code/:id", async (c) => {
  const k = await ownedConnection(c, c.req.param("id"));
  if (!k) return err(c, 404, "No such connection.");
  const body = (await c.req.json().catch(() => ({}))) as { comments?: unknown; team?: unknown };
  if (typeof body.team === "string") {
    if (k.account_id !== c.get("account"))
      return err(c, 403, "Only the person who connected it can change where its failed builds go.");
    const team = await ownedTeam(c, body.team);
    if (!team) return err(c, 403, "Only an owner of the team can connect its code.");
    await c.env.DB.prepare("UPDATE code_connection SET team_id = ? WHERE id = ?")
      .bind(team.id, k.id)
      .run();
    return c.json({ ok: true, team: body.team });
  }
  if (typeof body.comments !== "boolean") return err(c, 400, 'Send {"comments": true} or false.');
  await c.env.DB.prepare("UPDATE code_connection SET comments = ? WHERE id = ?")
    .bind(body.comments ? 1 : 0, k.id)
    .run();
  return c.json({ ok: true, comments: body.comments });
});

/**
 * Connect GitHub: where to send the browser. GitHub's sign-in first, so an app that is already
 * installed (left there after a Disconnect, or by another team) connects without the install page,
 * which for an installed app only offers its settings and never comes back.
 */
app.post("/v1/code/github/start", async (c) => {
  if (!githubReady(c.env)) return err(c, 503, "GitHub isn't set up on this server yet.");
  const body = (await c.req.json().catch(() => ({}))) as { team?: string; install?: boolean };
  const team = await ownedTeam(c, String(body.team ?? ""));
  if (!team) return err(c, 403, "Only an owner of the team can connect GitHub.");
  const state = await codeState(c, team.id, "github");
  return c.json({
    url: body.install ? githubInstallUrl(c.env, state) : githubSignInUrl(c.env, state),
  });
});

/**
 * GitHub sends the browser back here after its sign-in, after an install, and after repos are
 * changed there. The code proves the person can see the installation, which is what stops
 * connecting an org by id.
 */
app.get("/v1/code/github/back", async (c) => {
  if (await linking(c.env, c.req.query("state") || "", "github-link")) return githubLinked(c);
  const page = (q: string) => c.redirect(`${origin(c)}${CODE_PAGE}?${q}`, 302);
  const install = c.req.query("installation_id") || "";
  const known = install
    ? await c.env.DB.prepare(
        "SELECT id FROM code_connection WHERE provider = 'github' AND external_id = ?",
      )
        .bind(install)
        .first()
    : null;
  const st = await takeState(c.env, c.req.query("state") || "", "github");
  // Repos changed on GitHub's side of a connection that already exists: nothing to record.
  if (!st) return page(known ? "connected=github" : "problem=github");
  const seen = githubReady(c.env)
    ? await githubInstallations(c.env, c.req.query("code") || "")
    : null;
  if (!seen) return page("problem=github");
  let picked = seen.filter((i) => i.id === install);
  if (install && !picked.length) return page("problem=github");
  if (!install) {
    // Back from the sign-in: the installations nobody has connected yet. None means installing.
    const ids = seen.map((i) => i.id);
    const { results } = ids.length
      ? await c.env.DB.prepare(
          `SELECT external_id FROM code_connection WHERE provider = 'github'
              AND external_id IN (${ids.map(() => "?").join(",")})`,
        )
          .bind(...ids)
          .all<{ external_id: string }>()
      : { results: [] };
    const taken = new Set(results.map((r) => r.external_id));
    picked = seen.filter((i) => !taken.has(i.id));
    if (!picked.length && seen.length) {
      // Each GitHub account connects once. Say who has it, instead of GitHub's
      // install page, which for an account already installed only offers settings.
      const { results: at } = await c.env.DB.prepare(
        `SELECT k.name, k.team_id, k.account_id, COALESCE(t.name, '') AS team FROM code_connection k
           LEFT JOIN team t ON t.id = k.team_id AND EXISTS (
             SELECT 1 FROM membership m WHERE m.team_id = t.id AND m.account_id = ?)
          WHERE k.provider = 'github' AND k.external_id IN (${ids.map(() => "?").join(",")})`,
      )
        .bind(st.account_id, ...ids)
        .all<{ name: string; team_id: string; account_id: string; team: string }>();
      const where = new URLSearchParams({ taken: "github" });
      for (const k of at)
        where.append(
          "at",
          `${k.name}|${
            k.team_id
              ? k.team || "another team"
              : k.account_id === st.account_id
                ? "you"
                : "someone else"
          }`,
        );
      return page(where.toString());
    }
    if (!picked.length)
      return c.redirect(
        githubInstallUrl(c.env, await codeState(c, st.team_id, "github", st.account_id)),
        302,
      );
  }
  await c.env.DB.batch(
    picked.map((found) =>
      c.env.DB.prepare(
        `INSERT INTO code_connection (id, team_id, account_id, provider, external_id, name, selection, manage_url, created)
         VALUES (?, ?, ?, 'github', ?, ?, ?, ?, ?)
         ON CONFLICT(provider, external_id) WHERE external_id <> '' DO UPDATE SET
           team_id = CASE WHEN excluded.team_id = '' AND account_id = excluded.account_id
             THEN team_id ELSE excluded.team_id END,
           account_id = excluded.account_id, name = excluded.name, selection = excluded.selection,
           manage_url = excluded.manage_url`,
      ).bind(
        randomToken(8),
        st.team_id,
        st.account_id,
        found.id,
        found.name,
        found.selection,
        found.manage_url,
        now(),
      ),
    ),
  );
  return page("connected=github");
});

/** Every event from the Passalong GitHub App, signed. Read like a pasted webhook, for its team. */
app.post("/v1/code/github/hook", async (c) => {
  const raw = await c.req.text();
  if (
    !(await githubSigned(
      c.env.GITHUB_WEBHOOK_SECRET ?? "",
      raw,
      c.req.header("x-hub-signature-256") || "",
    ))
  )
    return err(c, 401, "That signature doesn't match.");
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw);
  } catch {
    return err(c, 400, "Send JSON.");
  }
  const inst = (body.installation ?? {}) as { id?: number; repository_selection?: string };
  const k = inst.id
    ? await c.env.DB.prepare(
        `SELECT k.*, COALESCE(t.slug, '') AS slug FROM code_connection k LEFT JOIN team t ON t.id = k.team_id
          WHERE k.provider = 'github' AND k.external_id = ?`,
      )
        .bind(String(inst.id))
        .first<CodeConnection & { slug: string }>()
    : null;
  if (!k) return c.json({ ok: true, connected: false });
  const event = c.req.header("x-github-event") || "";
  if (event === "installation" && body.action === "deleted") {
    await c.env.DB.prepare("DELETE FROM code_connection WHERE id = ?").bind(k.id).run();
    return c.json({ ok: true, removed: true });
  }
  if (event === "installation" || event === "installation_repositories") {
    if (inst.repository_selection)
      await c.env.DB.prepare("UPDATE code_connection SET selection = ? WHERE id = ?")
        .bind(inst.repository_selection, k.id)
        .run();
    return c.json({ ok: true });
  }
  return received(c, k.account_id, body, { team: k.slug, conn: k });
});

/** Connect gitlab.com: where to send the browser, GitLab's sign-in. */
app.post("/v1/code/gitlab/start", async (c) => {
  if (!gitlabComReady(c.env)) return err(c, 503, "GitLab sign-in isn't set up on this server yet.");
  const body = (await c.req.json().catch(() => ({}))) as { team?: string };
  const team = await ownedTeam(c, String(body.team ?? ""));
  if (!team) return err(c, 403, "Only an owner of the team can connect GitLab.");
  const state = await codeState(c, team.id, "gitlab");
  return c.json({ url: gitlabAuthorizeUrl(c.env, `${origin(c)}/v1/code/gitlab/back`, state) });
});

// ---- Linked accounts (CODE-NEXT.md B, 0096_account_identity.sql) -----------------------------

const ACCOUNT_PAGE = "/hub/settings";

type Identity = {
  id: string;
  account_id: string;
  provider: "github" | "gitlab";
  host: string;
  external_id: string;
  login: string;
  verified: number;
  linked: string;
};

/** The Passalong account a GitHub or GitLab user linked, or '' for somebody not linked here. */
export async function whoIs(
  db: D1Database,
  provider: string,
  host: string,
  externalId: string,
): Promise<string> {
  if (!externalId) return "";
  const row = await db
    .prepare(
      "SELECT account_id FROM account_identity WHERE provider = ? AND host = ? AND external_id = ?",
    )
    .bind(provider, provider === "github" ? "" : host, externalId)
    .first<{ account_id: string }>();
  return row?.account_id ?? "";
}

/**
 * Link one identity to an account. One identity is one account's: a sign-in proves it, so a proven
 * identity linked elsewhere moves here ("moved"); a typed username never takes one ("taken").
 */
async function linkIdentity(
  db: D1Database,
  account: string,
  i: Pick<Identity, "provider" | "host" | "external_id" | "login" | "verified">,
): Promise<"linked" | "moved" | "taken"> {
  const had = await db
    .prepare(
      "SELECT account_id FROM account_identity WHERE provider = ? AND host = ? AND external_id = ?",
    )
    .bind(i.provider, i.host, i.external_id)
    .first<{ account_id: string }>();
  if (had && had.account_id !== account && !i.verified) return "taken";
  await db
    .prepare(
      `INSERT INTO account_identity (id, account_id, provider, host, external_id, login, verified, linked)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(provider, host, external_id) DO UPDATE SET account_id = excluded.account_id,
         login = excluded.login, verified = excluded.verified, linked = excluded.linked`,
    )
    .bind(rid(10), account, i.provider, i.host, i.external_id, i.login, i.verified, now())
    .run();
  return had && had.account_id !== account ? "moved" : "linked";
}

/** Whether a callback's state was a Link (not a Connect): peeked, so a Connect's is not used up. */
async function linking(env: Env, state: string, provider: string): Promise<boolean> {
  if (!state) return false;
  const row = await env.DB.prepare("SELECT provider FROM code_state WHERE state = ?")
    .bind(state)
    .first<{ provider: string }>();
  return row?.provider === provider;
}

async function githubLinked(c: Context<{ Bindings: Env; Variables: Vars }>) {
  const page = (q: string) => c.redirect(`${origin(c)}${ACCOUNT_PAGE}?${q}`, 302);
  const st = await takeState(c.env, c.req.query("state") || "", "github-link");
  const u = st && githubReady(c.env) ? await githubUser(c.env, c.req.query("code") || "") : null;
  if (!st || !u) return page("problem=github");
  const r = await linkIdentity(c.env.DB, st.account_id, {
    provider: "github",
    host: "",
    external_id: u.id,
    login: u.login,
    verified: 1,
  });
  return page(`linked=github${r === "moved" ? "&moved=1" : ""}`);
}

async function gitlabLinked(c: Context<{ Bindings: Env; Variables: Vars }>) {
  const page = (q: string) => c.redirect(`${origin(c)}${ACCOUNT_PAGE}?${q}`, 302);
  const st = await takeState(c.env, c.req.query("state") || "", "gitlab-link");
  if (!st || !gitlabComReady(c.env)) return page("problem=gitlab");
  const got = await gitlabToken(
    c.env,
    { code: c.req.query("code") || "", redirect: `${origin(c)}/v1/code/gitlab/back` },
    now(),
  );
  const u = got ? await gitlabUser(GITLAB_COM, got.token) : null;
  if (!u?.id) return page("problem=gitlab");
  const r = await linkIdentity(c.env.DB, st.account_id, {
    provider: "gitlab",
    host: GITLAB_COM,
    external_id: u.id,
    login: u.name,
    verified: 1,
  });
  return page(`linked=gitlab${r === "moved" ? "&moved=1" : ""}`);
}

/** The caller's linked identities, and which ways of linking this server and their teams offer. */
app.get("/v1/me/identities", async (c) => {
  const account = c.get("account");
  const { results } = await c.env.DB.prepare(
    "SELECT * FROM account_identity WHERE account_id = ? ORDER BY linked",
  )
    .bind(account)
    .all<Identity>();
  const ids = (await myTeams(c)).map((t) => t.id);
  const hosts = await c.env.DB.prepare(
    `SELECT DISTINCT host FROM code_connection WHERE provider = 'gitlab' AND host <> ?
       AND (team_id IN (${ids.map(() => "?").join(",") || "''"}) OR (team_id = '' AND account_id = ?))`,
  )
    .bind(GITLAB_COM, ...ids, account)
    .all<{ host: string }>();
  return c.json({
    github: githubReady(c.env),
    gitlab_com: gitlabComReady(c.env),
    hosts: hosts.results.map((h) => h.host),
    identities: results.map((i) => ({
      id: i.id,
      provider: i.provider,
      host: i.host,
      login: i.login,
      verified: i.verified === 1,
    })),
  });
});

app.post("/v1/me/identities/github/start", async (c) => {
  if (!githubReady(c.env)) return err(c, 503, "GitHub isn't set up on this server yet.");
  return c.json({ url: githubSignInUrl(c.env, await codeState(c, "", "github-link")) });
});

app.post("/v1/me/identities/gitlab/start", async (c) => {
  if (!gitlabComReady(c.env)) return err(c, 503, "GitLab sign-in isn't set up on this server yet.");
  const state = await codeState(c, "", "gitlab-link");
  return c.json({
    url: gitlabAuthorizeUrl(c.env, `${origin(c)}/v1/code/gitlab/back`, state, "read_user"),
  });
});

/**
 * A self-managed GitLab username, typed: there is no sign-in to prove it, so it is checked to exist
 * through a team's connection to that server and linked at once (decided 2026-12-10).
 */
app.post("/v1/me/identities", async (c) => {
  const account = c.get("account");
  const body = (await c.req.json().catch(() => ({}))) as { host?: unknown; username?: unknown };
  const host = cleanHost(String(body.host ?? ""));
  const username = String(body.username ?? "")
    .trim()
    .replace(/^@/, "");
  if (!host || !/^[\w.-]{1,255}$/.test(username))
    return err(c, 400, "Send your GitLab server's address and your username there.");
  const ids = (await myTeams(c)).map((t) => t.id);
  const k = await c.env.DB.prepare(
    `SELECT * FROM code_connection WHERE provider = 'gitlab' AND host = ?
       AND (team_id IN (${ids.map(() => "?").join(",") || "''"}) OR (team_id = '' AND account_id = ?))
     LIMIT 1`,
  )
    .bind(host, ...ids, account)
    .first<CodeConnection>();
  if (!k) return err(c, 404, "None of your teams has connected that GitLab server.");
  const token = await gitlabAccess(c.env, k).catch(() => "");
  const u = token ? await gitlabUserNamed(host, token, username).catch(() => null) : null;
  if (!u) return err(c, 404, `${host.replace(/^https:\/\//, "")} has no user called ${username}.`);
  const r = await linkIdentity(c.env.DB, account, {
    provider: "gitlab",
    host,
    external_id: u.id,
    login: u.login,
    verified: 0,
  });
  if (r === "taken")
    return err(c, 409, `${u.login} is linked to another Passalong account. They can unlink it.`);
  return c.json({ ok: true, login: u.login });
});

app.delete("/v1/me/identities/:id", async (c) => {
  await c.env.DB.prepare("DELETE FROM account_identity WHERE id = ? AND account_id = ?")
    .bind(c.req.param("id"), c.get("account"))
    .run();
  return c.json({ ok: true });
});

/** Back from signing in to gitlab.com: keep the tokens, then the person picks projects. */
app.get("/v1/code/gitlab/back", async (c) => {
  if (await linking(c.env, c.req.query("state") || "", "gitlab-link")) return gitlabLinked(c);
  const page = (q: string) => c.redirect(`${origin(c)}${CODE_PAGE}?${q}`, 302);
  const st = await takeState(c.env, c.req.query("state") || "", "gitlab");
  if (!st || !gitlabComReady(c.env)) return page("problem=gitlab");
  const at = now();
  const got = await gitlabToken(
    c.env,
    { code: c.req.query("code") || "", redirect: `${origin(c)}/v1/code/gitlab/back` },
    at,
  );
  const who = got ? await gitlabUser(GITLAB_COM, got.token) : null;
  if (!got || !who) return page("problem=gitlab");
  const id = randomToken(8);
  const key = c.env.CODE_KEY ?? "";
  await c.env.DB.prepare(
    `INSERT INTO code_connection (id, team_id, account_id, provider, host, name, token, refresh, expires, secret, created)
     VALUES (?, ?, ?, 'gitlab', ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      st.team_id,
      st.account_id,
      GITLAB_COM,
      who.name,
      await seal(key, got.token),
      await seal(key, got.refresh),
      got.expires,
      randomToken(),
      at,
    )
    .run();
  return page(`connected=gitlab&pick=${id}`);
});

/** Connect a self-managed GitLab: its address and an access token with the `api` scope. */
app.post("/v1/code/gitlab/token", async (c) => {
  if (!gitlabReady(c.env)) return err(c, 503, "GitLab isn't set up on this server yet.");
  const body = (await c.req.json().catch(() => ({}))) as {
    team?: string;
    host?: string;
    token?: string;
  };
  const team = await ownedTeam(c, String(body.team ?? ""));
  if (!team) return err(c, 403, "Only an owner of the team can connect GitLab.");
  const host = cleanHost(String(body.host ?? ""));
  if (!host) return err(c, 400, "Give your GitLab's address, starting with https://.");
  const token = String(body.token ?? "").trim();
  const who = token ? await gitlabUser(host, token).catch(() => null) : null;
  if (!who) return err(c, 400, `${host} didn't accept that token. It needs the api scope.`);
  const id = randomToken(8);
  await c.env.DB.prepare(
    `INSERT INTO code_connection (id, team_id, account_id, provider, host, name, token, secret, created)
     VALUES (?, ?, ?, 'gitlab', ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      team.id,
      c.get("account"),
      host,
      who.name,
      await seal(c.env.CODE_KEY ?? "", token),
      randomToken(),
      now(),
    )
    .run();
  return c.json({ id });
});

/** The GitLab projects a connection can watch, and which it watches. */
app.get("/v1/code/:id/projects", async (c) => {
  const k = await ownedConnection(c, c.req.param("id"));
  if (!k || k.provider !== "gitlab") return err(c, 404, "No such connection.");
  const list = await gitlabProjects(
    k.host,
    await gitlabAccess(c.env, k),
    c.req.query("search") || "",
  ).catch(() => null);
  if (!list) return err(c, 502, `${k.host} didn't answer. Try again, or connect it again.`);
  const { results } = await c.env.DB.prepare(
    "SELECT project_id, path FROM code_repo WHERE connection_id = ?",
  )
    .bind(k.id)
    .all<{ project_id: string; path: string }>();
  const on = new Set(results.map((r) => r.project_id));
  // The watched ones first, even when the search does not reach them, so they can be taken off.
  const shown = [
    ...results.map((r) => ({ id: r.project_id, path: r.path, on: true })),
    ...list.filter((p) => !on.has(p.id)).map((p) => ({ ...p, on: false })),
  ];
  return c.json({ projects: shown });
});

/** Watch exactly these GitLab projects: a webhook on each new one, taken off each one dropped. */
app.put("/v1/code/:id/projects", async (c) => {
  const k = await ownedConnection(c, c.req.param("id"));
  if (!k || k.provider !== "gitlab") return err(c, 404, "No such connection.");
  const body = (await c.req.json().catch(() => ({}))) as {
    projects?: { id?: unknown; path?: unknown }[];
  };
  const want = new Map(
    (Array.isArray(body.projects) ? body.projects : [])
      .slice(0, 100)
      .map((p) => [String(p.id ?? ""), String(p.path ?? "").slice(0, 300)] as const)
      .filter(([id]) => /^\d+$/.test(id)),
  );
  const token = await gitlabAccess(c.env, k);
  const { results } = await c.env.DB.prepare(
    "SELECT project_id, hook_id FROM code_repo WHERE connection_id = ?",
  )
    .bind(k.id)
    .all<{ project_id: string; hook_id: string }>();
  const failed: string[] = [];
  for (const r of results.filter((r) => !want.has(r.project_id))) {
    if (await gitlabRemoveHook(k.host, token, r.project_id, r.hook_id).catch(() => false))
      await c.env.DB.prepare("DELETE FROM code_repo WHERE connection_id = ? AND project_id = ?")
        .bind(k.id, r.project_id)
        .run();
  }
  const have = new Set(results.map((r) => r.project_id));
  const url = `${origin(c)}/v1/code/gitlab/hook/${k.id}`;
  for (const [id, path] of want) {
    if (have.has(id)) continue;
    const hook = await gitlabAddHook(k.host, token, id, url, k.secret).catch(() => "");
    if (!hook) {
      failed.push(path || id);
      continue;
    }
    await c.env.DB.prepare(
      "INSERT INTO code_repo (connection_id, project_id, path, hook_id, events) VALUES (?, ?, ?, ?, ?)",
    )
      .bind(k.id, id, path, hook, GITLAB_HOOK_VERSION)
      .run();
  }
  return c.json({ ok: failed.length === 0, failed });
});

/** Every event from a connected GitLab project, carrying the connection's secret. */
app.post("/v1/code/gitlab/hook/:id", async (c) => {
  const k = await c.env.DB.prepare(
    `SELECT k.*, COALESCE(t.slug, '') AS slug FROM code_connection k LEFT JOIN team t ON t.id = k.team_id
      WHERE k.id = ? AND k.provider = 'gitlab'`,
  )
    .bind(c.req.param("id"))
    .first<CodeConnection & { slug: string }>();
  if (!k || !sameToken(k.secret, c.req.header("x-gitlab-token") || ""))
    return err(c, 401, "Unknown connection or token.");
  const raw = await c.req.text();
  if (raw.length > 1024 * 1024) return err(c, 413, "That is over 1 MB.");
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return err(c, 400, "Send JSON.");
  }
  return received(c, k.account_id, body, { team: k.slug, conn: k });
});

/**
 * Disconnect. GitLab's webhooks are taken off first (as far as GitLab lets); GitHub's app stays
 * installed until someone uninstalls it there, and its events are ignored from now on.
 */
app.delete("/v1/code/:id", async (c) => {
  const k = await ownedConnection(c, c.req.param("id"));
  if (!k) return err(c, 404, "No such connection.");
  if (k.provider === "gitlab") {
    const token = await gitlabAccess(c.env, k).catch(() => "");
    const { results } = await c.env.DB.prepare(
      "SELECT project_id, hook_id FROM code_repo WHERE connection_id = ?",
    )
      .bind(k.id)
      .all<{ project_id: string; hook_id: string }>();
    for (const r of results)
      await gitlabRemoveHook(k.host, token, r.project_id, r.hook_id).catch(() => false);
  }
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM code_repo WHERE connection_id = ?").bind(k.id),
    c.env.DB.prepare("DELETE FROM code_connection WHERE id = ?").bind(k.id),
  ]);
  return c.json({ ok: true, uninstall: k.provider === "github" ? k.manage_url : "" });
});

/** How long the webhook answer waits for its filing before saying "accepted" (see /v1/in/:key). */
const HOOK_ANSWER_MS = 2000;

/** The biggest message read. */
const MAIL_MAX = 15 * 1024 * 1024;

/**
 * One message from Email Routing. Never throws and never bounces: see the header of inbound.ts for
 * why each refusal here is silent.
 */
export async function receiveEmail(
  message: { from: string; to: string; raw: ReadableStream; rawSize: number },
  env: Env,
  ctx?: ExecutionContext,
): Promise<void> {
  try {
    const talk = conversationAt(message.to, inboundDomain(env));
    if (talk) return void console.log("inbound", await receiveReply(message, env, talk));
    const to = addressOf(message.to, inboundDomain(env));
    // Nothing is bounced (inbound.ts), so each mail that is let go says why in the log, without
    // whose it was: otherwise a message that went nowhere leaves nothing to find.
    if (!to) return void console.log("inbound", "not one of our addresses");
    // Alerts and notes are small; a message may carry screenshots, so it gets more.
    if (message.rawSize > MAIL_MAX) return void console.log("inbound", "too big");
    const box = await env.DB.prepare(
      `SELECT i.account_id, a.email, a.email_verified FROM inbound i
         JOIN account a ON a.id = i.account_id WHERE i.key = ?`,
    )
      .bind(to.key)
      .first<{ account_id: string; email: string; email_verified: string }>();
    if (!box) return void console.log("inbound", "no inbox has that key");
    const mail = await parseEmail(message.raw, message.from);
    if (!mail.sender) return void console.log("inbound", "no sender");
    const me = box.account_id;
    const at = now();

    // The account's own proven address is allowed from the start: that is a person forwarding one.
    const own = Boolean(box.email_verified) && mail.sender === box.email.trim().toLowerCase();
    if (!own) {
      const seen = await env.DB.prepare(
        `INSERT INTO inbound_sender (account_id, sender, subject, first_at, last_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(account_id, sender) DO UPDATE SET last_at = excluded.last_at,
           times = inbound_sender.times + 1,
           subject = CASE WHEN inbound_sender.state = 'pending' THEN excluded.subject ELSE inbound_sender.subject END
         RETURNING state, times`,
      )
        .bind(me, mail.sender, mail.subject, at, at)
        .first<{ state: string; times: number }>();
      if (seen?.state === "pending") {
        // Asked once. Gmail's check is asked each time, because each one carries a new code.
        if (seen.times === 1 || mail.sender === GMAIL_CHECK)
          await notify(env, { to: me, kind: "email_sender", actor_id: "", note: mail.sender });
        return;
      }
      if (seen?.state !== "allowed") return;
    }
    // Its pictures first, as the account's screenshots, so the reader sees them and the fixed rule
    // carries them. A screenshot mailed from a phone is often the whole report.
    const pictures = await mailShots(env, ctx, me, mail);
    if (readerReady(env) && (await receiveAnything(env, ctx, me, to.team, mail, pictures))) return;

    // No reader to name it, or the reader could not this time: the fixed rule, titled by its
    // subject and quoted as it came. It used to run only when there was no reader at all, so a
    // reader that timed out or answered something unusable lost the mail without a word.
    const title = titleOf(mail.subject) || `Email from ${mail.sender}`;
    const made = await intake(env, ctx, {
      account: me,
      // An email cannot say which repo; whoever marks it Ready does. It can say which team.
      target: "",
      team: to.team,
      print: fingerprint(mail.sender, mail.subject),
      title,
      summary: `Emailed by ${mail.sender}: ${title}`,
      body: withPictures(emailBody({ from: mail.sender, at, text: mail.text, own }), pictures),
      again: "The same email came again",
    });
    if (made.created)
      await notify(env, {
        to: me,
        kind: "emailed",
        work_id: made.id,
        actor_id: "",
        note: "ready to pick up",
      });
  } catch (e) {
    console.error("inbound", (e as Error).message);
  }
}

/** A customer answering one of the chat's emails (takeEmail in chat.ts). */
async function receiveReply(
  message: { from: string; to: string; raw: ReadableStream; rawSize: number },
  env: Env,
  token: string,
): Promise<string> {
  if (env.CHAT_SEND_LIMIT && !(await env.CHAT_SEND_LIMIT.limit({ key: `mail:${token}` })).success)
    return "too many at once";
  const mail = message.rawSize > MAIL_MAX ? null : await parseEmail(message.raw, message.from);
  const ours = [env.CHAT_FROM || env.EMAIL_FROM || "", message.to];
  return takeEmail(
    env,
    {
      ...chatMailer(env),
      write: (request, m) => customerWrites(requestDeps, { env } as never, request, m),
    },
    token,
    message.from,
    mail && { ...mail, text: freshText(mail.text, ours) },
  );
}

/**
 * A mail's pictures stored as the account's screenshots, as the box stores a paste: their URLs.
 * Stored once, before the mail is filed either way, so the reader and the fixed rule show the same
 * pictures; the work that names them claims them when it is written (claimShots), and one that ends
 * up named by nothing is swept like any other upload.
 */
async function mailShots(
  env: Env,
  ctx: ExecutionContext | undefined,
  me: string,
  mail: Awaited<ReturnType<typeof parseEmail>>,
): Promise<string[]> {
  const base = (env.PUBLIC_ORIGIN || "https://passalong.dev").replace(/\/$/, "");
  const pictures: string[] = [];
  for (const f of mail.files.filter((f) => SHOT_TYPES[f.type]).slice(0, READER_IMAGES)) {
    const res = await app.fetch(
      asAccount(
        new Request(`${base}/v1/shots`, {
          method: "POST",
          headers: { "content-type": f.type, "x-shot-name": f.name.slice(0, 120) },
          body: new Uint8Array(f.bytes).buffer,
        }),
        me,
        "email",
      ),
      env,
      ctx,
    );
    if (res.ok) pictures.push(((await res.json()) as { shot: { url: string } }).shot.url);
  }
  return pictures;
}

/**
 * Mail to `key+new@` from an allowed sender, when there is a reader: filed exactly as the hub's box
 * files writing, by the same route, so the reader, its routing and its note are the box's, with the
 * pictures mailShots already stored.
 *
 * False when nothing was filed because the reader or the server failed, so the caller files it by
 * the fixed rule instead.
 */
async function receiveAnything(
  env: Env,
  ctx: ExecutionContext | undefined,
  me: string,
  team: string,
  mail: Awaited<ReturnType<typeof parseEmail>>,
  pictures: string[],
): Promise<boolean> {
  const base = (env.PUBLIC_ORIGIN || "https://passalong.dev").replace(/\/$/, "");
  const call = (path: string, init: RequestInit) =>
    app.fetch(asAccount(new Request(`${base}${path}`, init), me, "email"), env, ctx);
  const subject = titleOf(mail.subject);
  const text =
    [subject, mail.text.trim()].filter(Boolean).join("\n\n") ||
    (pictures.length ? "See the picture." : "");
  if (!text) return true;
  const res = await call("/v1/compose", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: text.slice(0, 8000), team, pictures }),
  });
  if (res.ok) return true;
  console.error("anything", res.status, (await res.text()).slice(0, 200));
  // 502 is the reader timing out, failing, or answering something no check would pass; any 5xx
  // means nothing was filed. A 4xx is a rule refusing it, which the fixed rule would only get round.
  return res.status < 500;
}

/**
 * The box (docs/LOOP.md §1a, problem 2): someone writes or pastes what they have in the hub, and the
 * reader turns it into a piece of work — with a title and a summary, routed to a group of the
 * team — and it is filed at once, as theirs. No confirm step, by the author's decision: the work
 * records that the reader sorted it (a note with its reason), and moving or undoing it is one click
 * on the page that answers. When the reader is unsure it still files its best reading, and its
 * question goes on the thread and back to the page: asking first made people fill in a form for
 * work the agent was there to shape. Their words are quoted into the work by code, as written.
 */
/** The team someone is writing for, if they are in it, and its groups the reader may route to. */
async function composeTeam(c: Ctx, me: string, slug: string) {
  const team = slug
    ? await c.env.DB.prepare(
        "SELECT t.id, t.slug FROM team t JOIN membership m ON m.team_id = t.id WHERE t.slug = ? AND m.account_id = ?",
      )
        .bind(slug, me)
        .first<{ id: string; slug: string }>()
    : null;
  const groups = team
    ? (
        await c.env.DB.prepare(
          "SELECT slug, name FROM team_group WHERE team_id = ? AND slug NOT LIKE '~%'",
        )
          .bind(team.id)
          .all<{ slug: string; name: string }>()
      ).results
    : [];
  // A team's projects are its top-level projects (docs/LOOP.md §0); the reader may put work in one.
  // Never an archived one: new work doesn't go into a project that was put away.
  const projects = team
    ? (
        await c.env.DB.prepare(
          `SELECT p.id, p.title, p.description, p.color FROM project p
            WHERE p.team_id = ? AND p.parent_id = '' AND p.archived = '' AND ${NOT_GENERAL("p")} ORDER BY p.title`,
        )
          .bind(team.id)
          .all<ComposeProject & { description: string }>()
      ).results
    : [];
  return { team, groups, projects };
}

type ComposeProject = { id: string; title: string; color: string };

/**
 * Where the box's work goes: the project it was opened from (`?project=`) wins when the writer can
 * see it, else the one the reader chose from the team's, else none. Only what the page draws.
 */
async function composeProject(
  c: Ctx,
  me: string,
  preset: unknown,
  chosen: string,
  projects: ComposeProject[],
): Promise<ComposeProject | null> {
  if (typeof preset === "string" && preset) {
    const f = await visibleProject(c, preset);
    return f ? { id: f.id, title: f.title, color: f.color } : null;
  }
  const p = projects.find((x) => x.id === chosen);
  return p ? { id: p.id, title: p.title, color: p.color } : null;
}

/** Our own screenshots written inline, as `![…](…/v1/shots/<id>)`: lifted out of the words. */
const INLINE_SHOT = /!\[[^\]]*\]\((\S*?\/v1\/shots\/[a-z0-9]{6,16})\)/g;

/**
 * The pictures someone pasted, for the reader to look at: only shots this account uploaded, so
 * naming another's id shows the model nothing. A picture that cannot be read is left out.
 */
async function shotsToRead(c: Ctx, me: string, urls: string[]): Promise<ReaderImage[]> {
  const bucket = c.env.SHOTS;
  if (!bucket) return [];
  const ids = [...new Set(urls.map((u) => u.match(/\/v1\/shots\/([a-z0-9]{6,16})$/)?.[1]))]
    .filter((id): id is string => Boolean(id))
    .slice(0, READER_IMAGES);
  const out: ReaderImage[] = [];
  for (const id of ids) {
    const row = await c.env.DB.prepare("SELECT type FROM shot WHERE id = ? AND account_id = ?")
      .bind(id, me)
      .first<{ type: string }>();
    const object = row && (await bucket.get(shotKey(id, row.type)).catch(() => null));
    if (row && object)
      out.push({ type: row.type, bytes: new Uint8Array(await object.arrayBuffer()) });
  }
  return out;
}

/**
 * What the box's writing would become as it is written (docs/LOOP.md §1a, "read as I type"): the
 * reader's title, tag and group, or its question. Nothing is filed; short text is not sent.
 */
app.post("/v1/compose/preview", async (c) => {
  if (!readerReady(c.env))
    return err(c, 501, "Writing it down here isn't set up on this server yet.");
  const me = c.get("account");
  const body = (await c.req.json().catch(() => ({}))) as {
    text?: unknown;
    team?: unknown;
    project?: unknown;
  };
  const raw = typeof body.text === "string" ? body.text : "";
  const shots = [...raw.matchAll(INLINE_SHOT)].map((m) => m[1] as string);
  const text = raw.replace(INLINE_SHOT, "").trim();
  // A screenshot says enough on its own; words alone need a sentence before they are worth reading.
  if (text.length < 20 && !shots.length) return c.json({ preview: null });
  const images = await shotsToRead(c, me, shots);
  const slug = typeof body.team === "string" ? body.team.trim() : "";
  const { team, groups, projects } = await composeTeam(c, me, slug);
  const v = await askReader(c.env, {
    subject: "",
    text: text.slice(0, 8000),
    groups,
    // Opened from a project, that is where it goes; the reader is not asked to choose one.
    projects: body.project ? [] : projects,
    images,
  });
  if (!v) return c.json({ preview: null });
  const routed = v.route ? groups.find((g) => g.slug === v.route) : undefined;
  return c.json({
    preview: {
      title: v.title,
      tag: v.tag,
      route: team && routed ? { slug: routed.slug, name: routed.name } : null,
      project: await composeProject(c, me, body.project, v.project, projects),
      reason: v.reason,
      question: v.sure ? "" : v.question,
    },
  });
});

/** What the agent filed for this account from the box, newest first: the page's last section. */
app.get("/v1/compose/recent", async (c) => {
  const me = c.get("account");
  const { results } = await c.env.DB.prepare(
    `SELECT g.id, g.title, g.created, COALESCE(tg.name, tg.slug, ta.name, '@' || ta.handle, '') AS routed,
            COALESCE(f.id, '') AS project_id, COALESCE(f.title, '') AS project,
            COALESCE(f.color, '') AS project_color, COALESCE(t.name, '') AS team_name
       FROM work g LEFT JOIN team t ON t.id = g.team_id
       LEFT JOIN team_group tg ON tg.id = g.to_group_id
       LEFT JOIN account ta ON ta.id = g.to_account_id
       LEFT JOIN project f ON f.id = (SELECT fg.project_id FROM project_work fg
                                       JOIN project a ON a.id = fg.project_id
                                      WHERE fg.work_id = g.id AND ${IS_APP("a")}
                                      ORDER BY fg.added LIMIT 1)
      WHERE g.account_id = ? AND g.client = 'hub'
        AND EXISTS (SELECT 1 FROM task_event e WHERE e.work_id = g.id AND e.kind = 'noted'
                     AND (e.body LIKE 'Sorted by the agent%' OR e.body LIKE 'Sorted by the reader%'
                          OR e.body LIKE 'Filed as written%'))
      ORDER BY g.created DESC LIMIT 5`,
  )
    .bind(me)
    .all<{
      id: string;
      title: string;
      created: string;
      routed: string;
      project_id: string;
      project: string;
      project_color: string;
      team_name: string;
    }>();
  return c.json({ filed: results });
});

app.post("/v1/compose", async (c) => {
  const me = c.get("account");
  const body = (await c.req.json().catch(() => ({}))) as {
    text?: unknown;
    team?: unknown;
    pictures?: unknown;
    project?: unknown;
    /** What people call a project (jobs.ts). */
    job?: unknown;
  };
  const raw = typeof body.text === "string" ? body.text : "";
  // Pictures pasted into the editor travel inline; they are lifted out of the quoted words and
  // placed after them, where they are drawn.
  const inline = [...raw.matchAll(INLINE_SHOT)].map((m) => m[1] as string);
  const text = raw
    .replace(INLINE_SHOT, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const pasted = [...inline, ...(Array.isArray(body.pictures) ? body.pictures : [])].filter(
    (u): u is string => typeof u === "string",
  );
  if (!text && !pasted.length) return err(c, 400, "Write what you need first.");
  if (text.length > 8000) return err(c, 400, "That is over 8000 characters. Say it shorter.");
  const slug = typeof body.team === "string" ? body.team.trim() : "";
  const { team, groups, projects } = await composeTeam(c, me, slug);
  if (slug && !team) return err(c, 404, "You aren't in that team.");
  const wanted = typeof body.job === "string" ? body.job : "";
  const job = wanted ? await findJob(c.env.DB, me, wanted) : null;
  if (wanted && (!job || job.team_id !== (team?.id ?? "")))
    return err(c, 404, "That project isn't available to you here.");
  if (job?.finished) return err(c, 409, "That project is finished. Reopen it to add work.");
  const read = readerReady(c.env)
    ? await askReader(c.env, {
        subject: "",
        text,
        groups,
        projects: body.project ? [] : projects,
        images: await shotsToRead(c, me, pasted),
      })
    : null;
  // No reader on this server, or it could not answer: filed as written, titled by its first line,
  // for nobody in particular (2026-11-07). Refusing made the hub's main way in a dead end, and its
  // writer had nowhere else to put it; the page they land on moves it to a project or a group.
  const proof = read ?? {
    title: titleFromWriting(text) || (pasted.length > 1 ? "Pictures" : "A picture"),
    summary: text.replace(/\s+/g, " ").trim().slice(0, 300) || "Sent as a picture.",
    tag: "",
    route: "",
    project: "",
    reason: "",
    sure: true,
    question: "",
  };
  const unsure = proof.sure ? "" : proof.question;

  const who = await c.env.DB.prepare("SELECT name, handle FROM account WHERE id = ?")
    .bind(me)
    .first<{ name: string; handle: string }>();
  const name = who?.name || (who?.handle ? `@${who.handle}` : "Someone");
  // Pictures are uploaded as screenshots first; only our own shot addresses, after the words.
  const pictures = pasted
    .filter((u) => /\/v1\/shots\/[a-z0-9]{6,16}$/.test(u))
    .slice(0, 5)
    .map((u, i) => `![picture ${i + 1}](${u})`);
  let markdown = quotedBody({
    intro: `${name} ${c.get("client") === "email" ? "emailed this" : "wrote this in the hub"}; it is below as they wrote it.`,
    text,
  });
  if (pictures.length) markdown = `${markdown.trimEnd()}\n\n${pictures.join("\n")}\n`;
  markdown = setField(markdown, "title", proof.title);
  markdown = setField(markdown, "summary", proof.summary.slice(0, SUMMARY_MAX));
  if (proof.tag) markdown = setList(markdown, "tags", [proof.tag]);
  markdown = setField(markdown, "status", "ready");
  if (team) markdown = setField(markdown, "team", team.slug);
  if (team && proof.route) markdown = setField(markdown, "to", `#${proof.route}`);
  const id = rid(8);
  const into = await composeProject(c, me, body.project, proof.project, projects);
  const res = await app.fetch(
    asAccount(
      new Request(`${origin(c)}/v1/work/${id}`, {
        method: "PUT",
        headers: { "content-type": "text/markdown" },
        body: markdown,
      }),
      me,
      // The box in the hub, or mail to `key+new@` filed through it.
      c.get("client") === "email" ? "email" : "hub",
      into?.id,
    ),
    c.env,
    (() => {
      try {
        return c.executionCtx as unknown as ExecutionContext;
      } catch {
        return undefined;
      }
    })(),
  );
  if (!res.ok) return err(c, res.status, (await res.text()).slice(0, 300));
  if (job) await addToJob(c.env.DB, job.id, id, me, now());
  const routed = proof.route ? groups.find((g) => g.slug === proof.route) : undefined;
  // Where it went: the project chosen, or, with none, wherever it was filed when it was written
  // (claims.fileWork): its repo's app, or none.
  const project =
    (await c.env.DB.prepare(
      `SELECT p.id, p.title, p.color FROM project_work pw JOIN project p ON p.id = pw.project_id
        WHERE pw.work_id = ? AND ${IS_APP("p")} ORDER BY pw.added LIMIT 1`,
    )
      .bind(id)
      .first<ComposeProject>()) ?? null;
  await claims.noteOn(c.env.DB, id, {
    account: me,
    body: !read
      ? `Filed as written${project ? `, in ${project.title}` : ""}: nothing read it to sort it.`
      : `Sorted by the agent${routed ? `, for ${routed.name || `#${routed.slug}`}` : ""}${project ? `, in ${project.title}` : ""}${proof.reason ? `: ${proof.reason}` : "."}${unsure ? ` It wasn't sure, and asks: ${unsure}` : ""}`,
    at: now(),
  });
  count(c, "composed", {});
  return c.json(
    {
      id,
      tag: proof.tag,
      title: proof.title,
      summary: proof.summary,
      route: routed ? { slug: routed.slug, name: routed.name } : null,
      reason: proof.reason,
      unsure,
      groups,
      project,
      projects: projects.map(({ id, title, color }) => ({ id, title, color })),
    },
    201,
  );
});

// ---- work --------------------------------------------------------------------------------

// The queue an agent takes work from. See claims.ts, which holds every rule; these
// routes only read the request and say what happened. `agent` is the id a worktree minted for
// itself, and it is what a claim belongs to — the account alone cannot tell two of its own agents
// apart, and telling them apart is the whole point of a lock.

/** The agent a request speaks for, or a refusal naming what is missing. */
function agentOf(c: Ctx, raw: unknown): claims.Agent & Record<string, unknown> {
  const body = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  return {
    ...body,
    account: c.get("account"),
    // Checked rather than trimmed into shape: two agents whose names differ only in what a cleaner
    // would strip would end up as one agent, sharing a lock that exists to keep them apart.
    agent: AGENT_RE.test(String(body.agent ?? "")) ? String(body.agent) : "",
    host: str(body.host, 120),
    repo: str(body.repo, 400),
    worktree: claims.leaf(str(body.worktree, 400)),
  };
}

/**
 * Tell the other side of a piece of work what just happened to it. `to` is its author when an agent
 * acted, and the account whose agent had it when somebody else did. notify() drops an event addressed
 * to whoever caused it, so a person working alone with their own agents hears nothing.
 */
async function taskEvent(
  c: Ctx & { env: Env },
  id: string,
  kind: "task_claimed" | "task_finished" | "task_released" | "to_review",
  to: string,
  note = "",
) {
  const row = await db(c)
    .prepare("SELECT account_id, team_id FROM work WHERE id = ?")
    .bind(id)
    .first<{ account_id: string; team_id: string }>();
  if (!row) return;
  const recipient = to || row.account_id;
  await notify(c.env, {
    to: recipient,
    kind,
    work_id: id,
    // Your own agent finishing your work is the hand-in you most need to hear about, and with you
    // as its actor notify() would drop it as something you did to yourself. It is sent without an
    // actor and reads "Your agent finished …". Every other event keeps its actor.
    actor_id:
      (kind === "task_finished" || kind === "to_review") && c.get("account") === recipient
        ? ""
        : c.get("account"),
    team_id: row.team_id,
    note,
  });
  if (kind === "task_finished") await tellFollowers(c, id, row.team_id, recipient);
}

/** Work finished, told to whoever follows it, except `told`, who has heard already. */
async function tellFollowers(
  c: Ctx & { env: Env },
  id: string,
  team_id: string,
  told = "",
  note = "",
) {
  for (const to of await claims.followers(c.env.DB, id))
    if (to !== told)
      await notify(c.env, {
        to,
        kind: "task_finished",
        work_id: id,
        actor_id: c.get("account"),
        team_id,
        note,
      });
}

const AGENT_RE = /^[a-z0-9-]{8,64}$/;
const NO_AGENT =
  "send `agent`: 8 to 64 of a-z, 0-9 and -, the same on every call: a local agent's is in its " +
  "worktree's .passalong/agent.json";

/** A claim's `checks` column as a list. Anything unreadable is nothing, never half a list. */
function readChecks(raw: string): { check: string; ran: string; says?: string; ok?: boolean }[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (c): c is { check: string; ran: string; says?: string; ok?: boolean } =>
        typeof (c as { check?: unknown })?.check === "string" &&
        typeof (c as { ran?: unknown })?.ran === "string",
    );
  } catch {
    return [];
  }
}

function taskView(
  task: {
    id: string;
    title: string;
    summary?: string;
    target: string;
    status: string;
    created: string;
  },
  claim: claims.ClaimRow | null,
  state: claims.TaskState,
) {
  return {
    id: task.id,
    title: task.title,
    // What it says to a person: the line a row shows under the title.
    summary: task.summary ?? "",
    target: task.target,
    state,
    created: task.created,
    claim: claim
      ? {
          agent: claim.agent_id,
          host: claim.host,
          repo: claim.repo,
          worktree: claim.worktree,
          note: claim.note,
          // What it is waiting on you to answer, or empty. Derived, never stored.
          asking: claim.asking || "",
          evidence: claim.evidence,
          writeup: claim.writeup,
          // Parsed here, once: the hub reads a list, and a screen that has to JSON.parse a column
          // is a screen that has to decide what to do when it does not parse.
          checks: readChecks(claim.checks),
          pr: claim.pr,
          claimed_at: claim.claimed_at,
          lease_until: claim.lease_until,
        }
      : null,
  };
}

// ---- the runner, removed (2026-11-07) ----------------------------------------------------------

/**
 * The runner (`passalong work --watch`) is gone: work is taken by an agent in a session a person
 * opens. A CLI from before still reports in here and asks for work marked to run alone; both get a
 * sentence it prints, rather than a 404 nobody can explain. Its tables (runner, work_step) and the
 * `alone` columns are left in place, unread.
 */
const RUNNER_GONE =
  "The runner has been removed from Passalong. Open a Claude Code session in your repo and ask it to take work from Passalong instead.";
app.put("/v1/runner", (c) => err(c, 410, RUNNER_GONE));

app.get("/v1/tasks", async (c) => {
  const requested = c.req.query("scope") || "all";
  const scope = await workScope(c, requested);
  if (!scope) return err(c, 404, `You're not in a team called "${requested}".`);
  const at = now();
  const me = c.get("account");
  const rows = await claims.list(c.env.DB, me, at, scope);
  const adminTeams = new Set(
    (await myTeams(c)).filter((team) => team.role === "owner").map((team) => team.slug),
  );
  return c.json({
    tasks: rows.map((r) => {
      const base = origin(c);
      const v = {
        ...taskView(r.task, r.claim, r.state),
        mine: r.task.account_id === me,
        manage: r.task.account_id === me || adminTeams.has(r.task.team_slug),
        url: workUrl(base, r.task),
        // Where it sits and who it is for, so its author can give it to someone else.
        team: r.task.team_slug,
        // Assigned to you, or to a group you are in: yours to pass on, as well as its author's.
        for_me: Boolean(r.task.for_me),
        // Several people are an unnamed group (`~…`) nobody can type: said as their `@names`, which is
        // also an address assign takes, so Give to… can mark it as the current one.
        to: r.task.to_handle
          ? `@${r.task.to_handle}`
          : r.task.to_group_slug.startsWith("~")
            ? r.task.to_group_name.split(/,\s*/).join(" ")
            : r.task.to_group_slug
              ? `#${r.task.to_group_slug}`
              : "",
      };
      if (!v.claim || !r.by) return v;
      return { ...v, claim: { ...v.claim, by: r.by } };
    }),
  });
});

/**
 * What happened to a piece of work, in order, as the conversation it was: taken, progress said,
 * handed in, reopened, answered. Readable by whoever can read it. See claims.thread().
 */
app.get("/v1/work/:id/thread", async (c) => {
  const found = await readableWork(c, c.req.param("id"));
  if (!found) return err(c, 404, WORK_GONE);
  return c.json({
    id: found.row.id,
    // Who opened it, so the first bubble can sit on the right when it was you.
    mine: found.owner,
    // What it says to a person: the first bubble, with the document behind "Show details".
    summary: found.row.summary || "",
    thread: await claims.thread(c.env.DB, found.row.id, c.get("account")),
  });
});

/**
 * A draft of what was done, for the Finish box: the reader writes it from the work and any progress
 * agents reported. The person edits it before anything is kept, and nothing is stored here.
 */
app.post("/v1/work/:id/finish-draft", async (c) => {
  if (!readerReady(c.env)) return c.json({ note: "" });
  const found = await readableWork(c, c.req.param("id"));
  if (!found) return err(c, 404, WORK_GONE);
  const thread = await claims.thread(c.env.DB, found.row.id, c.get("account"));
  const note = await askFinishNote(c.env, {
    title: found.row.title || "",
    summary: found.row.summary || "",
    markdown: found.row.markdown || "",
    notes: thread.filter((t) => t.kind === "progress" && t.by.agent).map((t) => t.body),
  });
  return c.json({ note: note ?? "" });
});

/**
 * Who is working on what: everything someone holds right now that this account can see. See
 * claims.working().
 */
app.get("/v1/working", async (c) => {
  const requested = c.req.query("scope") || "all";
  const scope = await workScope(c, requested);
  if (!scope) return err(c, 404, `You're not in a team called "${requested}".`);
  const base = origin(c);
  const rows = await claims.working(c.env.DB, c.get("account"), now(), scope);
  const owned = await claims.ownedTeams(c.env.DB, c.get("account"));
  return c.json({
    working: rows.map((r) => ({
      id: r.work.id,
      title: r.work.title,
      summary: r.work.summary || "",
      target: r.work.target,
      url: workUrl(base, r.work),
      state: r.state,
      // Whether the person reading this wrote it. A team's owner counts: they can take back, finish
      // or release anyone's in their team.
      mine: r.work.account_id === c.get("account") || owned.has(r.work.team_id),
      by: r.by,
      agent: r.claim.agent_id,
      host: r.claim.host,
      repo: r.claim.repo,
      worktree: r.claim.worktree,
      note: r.claim.note,
      asking: r.claim.asking || "",
      // What a person wrote that this agent has not been told: the session-start hook says so.
      replies: r.claim.waiting_replies || 0,
      claimed_at: r.claim.claimed_at,
      lease_until: r.claim.lease_until,
    })),
  });
});

// The browser speaks as a person claim, not as an agent that has a terminal. These routes give a
// person the same lifecycle without asking them to manufacture an agent id.
app.post("/v1/tasks/:id/person-take", async (c) => {
  const account = c.get("account");
  const found = await readableWork(c, c.req.param("id"));
  if (!found) return err(c, 404, WORK_GONE);
  const who = { account, agent: personAgent(account), repo: "", any: true };
  const at = now();
  const got = await claims.take(c.env.DB, c.req.param("id"), who, {
    at,
    leaseMs: claims.PERSON_LEASE_MS,
  });
  if ("error" in got) return err(c, got.status, got.error);
  if (!got.resumed) {
    count(c, "task_claimed", { resumed: false });
    await taskEvent(c, got.task.id, "task_claimed", got.task.account_id);
  }
  return c.json({ id: got.task.id, state: "claimed", note: got.claim.note });
});

app.put("/v1/tasks/:id/person-progress", async (c) => {
  const account = c.get("account");
  const body = (await c.req.json().catch(() => ({}))) as { note?: unknown };
  const note = typeof body.note === "string" ? body.note.trim().slice(0, claims.NOTE_MAX) : null;
  const claim = await claims.renew(
    c.env.DB,
    c.req.param("id"),
    { account, agent: personAgent(account) },
    { at: now(), note, leaseMs: claims.PERSON_LEASE_MS },
  );
  if (!claim) return err(c, 409, "You do not hold this. Take it before updating progress.");
  return c.json({ id: claim.work_id, state: "claimed", note: claim.note });
});

app.post("/v1/tasks/:id/person-hand_in", async (c) => {
  const account = c.get("account");
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const note = typeof body.note === "string" ? body.note.trim().slice(0, claims.NOTE_MAX) : "";
  if (!note) return err(c, 400, "Say in one sentence what you did.");
  const who = { account, agent: personAgent(account) };
  const evidence = typeof body.evidence === "string" ? body.evidence : "";
  await linkHandedIn(c.env, c.req.param("id"), who, [evidence, note, body.writeup], now());
  const result = await claims.handIn(c.env.DB, c.req.param("id"), who, {
    at: now(),
    note,
    evidence,
    checks: checksIn(body.checks),
    writeup: typeof body.writeup === "string" ? body.writeup : "",
    risk: typeof body.risk === "string" ? body.risk : "",
    person: true,
  });
  if ("error" in result) return err(c, result.status, result.error);
  // Claimed as an agent's are, or the hourly sweep deletes screenshots this hand-in names.
  await claimEvidenceShots(
    c,
    account,
    result.claim.work_id,
    `${body.evidence ?? ""}\n${body.writeup ?? ""}`,
  );
  const waits = await claims.inReview(c.env.DB, result.claim.work_id);
  if (waits) {
    if (waits === "person") await taskEvent(c, result.claim.work_id, "to_review", "", note);
    return c.json({ id: result.claim.work_id, state: "review" });
  }
  const ended = await claims.complete(c.env.DB, result.claim.work_id, { account, at: now() });
  count(c, "task_finished", {});
  if (ended.done) reportStep(c, "work_finished", account, { by: "person" });
  await taskEvent(c, result.claim.work_id, "task_finished", "");
  return c.json({ id: result.claim.work_id, state: ended.done ? "done" : "working" });
});

app.post("/v1/tasks/next", async (c) => {
  const who = agentOf(c, await c.req.json().catch(() => ({})));
  if (!who.agent) return err(c, 400, NO_AGENT);
  if (who.alone === true) return err(c, 410, RUNNER_GONE);
  const at = now();
  const got = await claims.next(c.env.DB, who, { at, any: who.any === true });
  if (!got) return c.json({ task: null, ...claims.steps("nothing") });
  count(c, "task_claimed", { resumed: got.resumed });
  if (!got.resumed) await taskEvent(c, got.task.id, "task_claimed", got.task.account_id);
  return c.json({
    task: {
      ...taskView(got.task, got.claim, claims.stateOf(got.task, got.claim, at)),
      resumed: got.resumed,
      markdown: got.task.markdown,
    },
    ...claims.steps("taken"),
  });
});

/**
 * Somebody in its team takes work back from whoever is holding it. A returning agent is refused by
 * the fence rather than writing over whoever holds it next, which is what migration 0029 is for.
 */
app.post("/v1/work/:id/release", async (c) => {
  const id = c.req.param("id");
  const r = await claims.release(c.env.DB, id, { account: c.get("account"), at: now() });
  if ("error" in r) return err(c, r.status, r.error);
  count(c, "task_released", {});
  await taskEvent(c, id, "task_released", r.claimant);
  return c.json({ id, state: r.state });
});

// ---- one set of verbs for all work (docs/WORK.md) ---------------------------------------------

// take, progress, hand_in, pass: the same four calls for every piece of work. The rules are in
// claims.ts; these read the request, tell the other side, and attach `next` — the calls that make
// sense from here — to every answer, because the answer to its last call is what an agent reads.

/** A refusal that also says what to do: stop, usually. */
const stopWith = (c: Ctx & { json: (b: unknown, s: 409) => Response }, message: string) =>
  c.json({ message, ...claims.steps("not_held") }, 409);

/** Work as the verbs answer it: enough to act on, the document itself when it was just taken. */
function heldView(
  base: string,
  g: {
    id: string;
    title: string;
    target: string;
    markdown?: string;
  },
  claim: claims.ClaimRow,
) {
  return {
    id: g.id,
    title: g.title,
    target: g.target,
    url: workUrl(base, g),
    agent: claim.agent_id,
    repo: claim.repo,
    state: claim.state,
    note: claim.note,
    lease_until: claim.lease_until,
    // The claim's generation. The CLI keeps it and sends it back with progress, hand_in and pass;
    // a write carrying the wrong one is a write from a claim that has since been released and
    // re-taken. See migrations/0029_claim_fence.sql.
    fence: claim.fence,
    ...(g.markdown !== undefined ? { markdown: g.markdown } : {}),
  };
}

/** What customers said about the work, in front of whoever takes it: `say` is what every client shows. */
const heard = <T extends { say?: string }>(steps: T, customers: string): T =>
  customers ? { ...steps, say: steps.say ? `${steps.say}\n${customers}` : customers } : steps;

/** Take one piece of work by `id`, or with no id the next one waiting for this agent. */
app.post("/v1/take", async (c) => {
  const who = agentOf(c, await c.req.json().catch(() => ({})));
  if (!who.agent) return err(c, 400, NO_AGENT);
  const at = now();
  const id = typeof who.id === "string" ? who.id.trim() : "";
  const base = origin(c);
  const news = await newsFor(c.env.DB, c.get("account"));
  const told = <T extends { say?: string }>(body: T): T =>
    news ? { ...body, say: body.say ? `${news}\n${body.say}` : news } : body;

  if (!id) {
    // A project, or an app under the name apps had until 2026-12-31. Their ids are never the same.
    const named = typeof who.project === "string" ? who.project.trim() : "";
    const job = named && (await findJob(c.env.DB, c.get("account"), named)) ? named : "";
    const project = job ? "" : named;
    const got = await claims.next(c.env.DB, who, { at, any: who.any === true, project, job });
    if (!got) return c.json(told({ work: null, ...claims.steps("nothing") }));
    count(c, "task_claimed", { resumed: got.resumed });
    if (!got.resumed) await taskEvent(c, got.task.id, "task_claimed", got.task.account_id);
    // Notes the author left on it before anyone took it, handed to whoever does.
    const replies = await claims.deliver(c.env.DB, got.task.id, who, { resume: got.resumed });
    // What the people who know the product wrote about it, to read before starting.
    const projects = await contextFor(c.env.DB, c.get("account"), got.task.id);
    const part = await partOf(c.env.DB, c.get("account"), got.task.id);
    const customers = await saidFor(c.env.DB, got.task.id);
    return c.json(
      told({
        work: {
          ...heldView(base, got.task, got.claim),
          resumed: got.resumed,
        },
        ...(replies.length ? { replies } : {}),
        ...(projects.length ? { projects } : {}),
        ...(part ? { part_of: part } : {}),
        ...heard(claims.steps("taken", replies.length), customers),
      }),
    );
  }

  const got = await claims.take(c.env.DB, id, who, { at });
  if ("error" in got)
    return c.json(
      {
        message: got.error,
        holder: got.holder
          ? {
              agent: got.holder.agent_id,
              host: got.holder.host,
              repo: got.holder.repo,
              worktree: got.holder.worktree,
              note: got.holder.note,
            }
          : undefined,
      },
      got.status,
    );
  if (!got.resumed) {
    count(c, "task_claimed", { resumed: false });
    await taskEvent(c, id, "task_claimed", got.task.account_id);
  }
  // A resume is how an agent that stopped to wait for an answer picks its work back up, so it is
  // handed everything said since it asked; a first take is handed the notes left on it before
  // anybody took it. See claims.deliver().
  const replies = await claims.deliver(c.env.DB, id, who, { resume: got.resumed });
  const projects = await contextFor(c.env.DB, c.get("account"), id);
  const part = await partOf(c.env.DB, c.get("account"), id);
  const customers = await saidFor(c.env.DB, id);
  return c.json(
    told({
      work: {
        ...heldView(base, got.task, got.claim),
        resumed: got.resumed,
      },
      ...(replies.length ? { replies } : {}),
      ...(projects.length ? { projects } : {}),
      ...(part ? { part_of: part } : {}),
      ...heard(claims.steps("taken", replies.length), customers),
    }),
  );
});

app.put("/v1/work/:id/progress", async (c) => {
  const who = agentOf(c, await c.req.json().catch(() => ({})));
  if (!who.agent) return err(c, 400, NO_AGENT);
  const note = typeof who.note === "string" ? who.note : null;
  // What it said last, to tell a new block from the same one repeated on every progress call.
  const before = await c.env.DB.prepare(
    "SELECT note FROM claim WHERE work_id = ? AND agent_id = ? AND account_id = ?",
  )
    .bind(c.req.param("id"), who.agent, who.account)
    .first<{ note: string }>();
  const claim = await claims.renew(c.env.DB, c.req.param("id"), who, {
    at: now(),
    note,
    fence: fenceIn(who.fence),
  });
  if (!claim) return stopWith(c, "this agent does not hold that: stop working on it");
  const row = await c.env.DB.prepare("SELECT account_id, team_id FROM work WHERE id = ?")
    .bind(claim.work_id)
    .first<{ account_id: string; team_id: string }>();
  const replies = await claims.deliver(c.env.DB, claim.work_id, who);
  // An agent that stops on you says so with BLOCKED:, and the hub lists it under Stuck on you. The
  // first such note is news for its author; the same block renewed is not.
  const blocked = /^BLOCKED:/i;
  if (row && blocked.test(claim.note) && !blocked.test(before?.note || ""))
    await notify(c.env, {
      to: row.account_id,
      kind: "blocked",
      work_id: claim.work_id,
      actor_id: "",
      team_id: row.team_id,
      note: claim.note.replace(blocked, "").trim(),
    });
  return c.json({
    id: claim.work_id,
    lease_until: claim.lease_until,
    note: claim.note,
    ...(replies.length ? { replies } : {}),
    ...claims.steps("progress", replies.length),
  });
});

/**
 * Evidence against the line it answers, when the agent sorted it that way. Anything that is not a
 * pair of strings is dropped rather than refused: the block of text is still required, so a
 * malformed extra cannot leave a hand-in with nothing to read.
 *
 * A check a local runner executed also carries the command, what the process returned, and whether
 * it holds (packages/passalong/src/checks.js). Those three are taken only as a set: a `cmd` with no
 * `exit` beside it is an agent saying what it would have run, which is the claim this exists to
 * replace.
 */
/** The generation an agent says it is holding, when its client is new enough to have one. */
const fenceIn = (raw: unknown): number | undefined =>
  typeof raw === "number" && Number.isInteger(raw) && raw >= 0 ? raw : undefined;

function checksIn(raw: unknown): claims.Check[] {
  if (!Array.isArray(raw)) return [];
  return (raw as unknown[])
    .filter((c): c is claims.Check => {
      const o = c as { check?: unknown; ran?: unknown };
      return typeof o?.check === "string" && typeof o?.ran === "string";
    })
    .map((c) => {
      const o = c as { cmd?: unknown; exit?: unknown; ok?: unknown; says?: unknown };
      // What the agent says happened, in plain words. Kept when it is a sentence, dropped otherwise.
      const says =
        typeof o.says === "string" && o.says.trim()
          ? { says: o.says.trim().slice(0, claims.NOTE_MAX) }
          : {};
      const ran = typeof o.cmd === "string" && (typeof o.exit === "number" || o.exit === null);
      if (!ran) return { check: c.check, ran: c.ran, ...says };
      return {
        check: c.check,
        ran: c.ran,
        ...says,
        cmd: o.cmd as string,
        exit: o.exit as number | null,
        ok: o.ok === true,
      };
    })
    .slice(0, 50);
}

/**
 * The agent asks a person something and waits. See claims.ask() and docs/CONVERSATION.md.
 *
 * Answers like `pass` does when it is not holding: stop. What it gets on success is also a stop, but
 * a different one — the claim is kept, and `take` with this id picks it back up with the reply.
 */
app.post("/v1/work/:id/ask", async (c) => {
  const who = agentOf(c, await c.req.json().catch(() => ({})));
  if (!who.agent) return err(c, 400, NO_AGENT);
  const found = await readableWork(c, c.req.param("id"));
  if (!found) return err(c, 404, WORK_GONE);
  const question = typeof who.question === "string" ? who.question.trim() : "";
  const done = await claims.ask(c.env.DB, found.row.id, who, {
    at: now(),
    question,
    fence: fenceIn(who.fence),
    choices: who.choices,
    context: who.context,
  });
  if ("error" in done)
    return done.status === 409 ? stopWith(c, done.error) : err(c, done.status, done.error);
  count(c, "work_asked", {});
  // As claims.ask kept it, split from a long question when the agent sent no `context`.
  const full = done.context ? `${done.question}\n\n${done.context}` : done.question;
  // The author is who is being waited on, and that includes the author whose own agent this is: the
  // commonest case, and the one the self-drop in notify() would silence, so `asked` is exempt.
  const row = found.row;
  const people = await accounts(c, [who.account, row.account_id]);
  // Options get a link each in the mail, so one can be picked from wherever it is read: one link
  // for this question and its author, its hash kept, good once while the question waits.
  const offered = claims.choicesOf(who.choices);
  const options = "list" in offered ? offered.list : [];
  let picks: { label: string; url: string }[] = [];
  if (options.length) {
    const asked = await c.env.DB.prepare(
      "SELECT MAX(id) AS id FROM task_event WHERE work_id = ? AND kind = 'asked'",
    )
      .bind(row.id)
      .first<{ id: number }>();
    if (asked?.id) {
      const token = rand(32);
      const at = now();
      await c.env.DB.prepare(
        `INSERT INTO choice_link (hash, work_id, event_id, account_id, created, expires)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
        .bind(
          await sha256(token),
          row.id,
          asked.id,
          row.account_id,
          at,
          new Date(Date.parse(at) + CHOICE_LINK_MS).toISOString(),
        )
        .run();
      picks = options.map((o, n) => ({
        label: o.label,
        // In the fragment, as a reset code is: browsers never send it, so no log ever holds it.
        url: `${origin(c)}/choose#t=${token}&n=${n + 1}`,
      }));
    }
  }
  await notify(c.env, {
    to: row.account_id,
    kind: "asked",
    work_id: row.id,
    actor_id: who.account,
    team_id: row.team_id,
    note: done.question.slice(0, claims.NOTE_MAX),
    mail: () =>
      sendAsked(c.env, {
        to: people.get(row.account_id)?.email || "",
        byName: nameOf(people, who.account),
        title: row.title,
        url: workUrl(origin(c), row),
        // The question, and a button per option when it offered some; written out as text when
        // the links could not be made, so the mail still says them.
        question: picks.length ? full : claims.withChoices(full, options),
        choices: picks,
      }),
  });
  return c.json({
    id: found.row.id,
    lease_until: done.claim.lease_until,
    ...claims.steps("asked"),
  });
});

// ---- picking a question's option from its email (migration 0074) -------------------------------

/** How long a question's email links work: long enough for a week away, short of forever. */
const CHOICE_LINK_MS = 14 * 24 * 60 * 60 * 1000;

/** The text before a question's written-out options (claims.withChoices). */
const CHOICES_LINE = "\n\nThe choices:";

/**
 * The question a choice link belongs to, and whether it can still be answered with it: unused,
 * unexpired, and the question not answered since (a reply after it, from anyone).
 */
async function choiceLink(c: Ctx, token: string) {
  const link = await c.env.DB.prepare("SELECT * FROM choice_link WHERE hash = ?")
    .bind(await sha256(token))
    .first<{
      work_id: string;
      event_id: number;
      account_id: string;
      expires: string;
      used: string;
      picked: number;
    }>();
  if (!link) return null;
  const q = await c.env.DB.prepare(
    `SELECT e.body, e.choices, g.title,
            EXISTS (SELECT 1 FROM task_event r WHERE r.work_id = e.work_id AND r.kind = 'replied'
                     AND r.id > e.id) AS answered
       FROM task_event e JOIN work g ON g.id = e.work_id WHERE e.id = ? AND e.work_id = ?`,
  )
    .bind(link.event_id, link.work_id)
    .first<{ body: string; choices: string; title: string; answered: number }>();
  if (!q) return null;
  let choices: claims.Choice[] = [];
  try {
    choices = JSON.parse(q.choices || "[]");
  } catch {}
  const why = link.used ? "used" : q.answered ? "answered" : link.expires <= now() ? "expired" : "";
  // Whether the agent that asked still holds it. Stopped, a pick is left as a note for whoever takes
  // it next (the reply route's own rule), and the page says that rather than "it carries on".
  const held = Boolean(
    await c.env.DB.prepare("SELECT 1 FROM claim WHERE work_id = ? LIMIT 1")
      .bind(link.work_id)
      .first(),
  );
  return {
    link,
    title: q.title,
    question: q.body.split(CHOICES_LINE)[0] ?? q.body,
    choices,
    why,
    held,
  };
}

/** The token a choice link's page sends, in the body: the link keeps it out of every URL. */
const tokenIn = async (c: { req: { json: () => Promise<unknown> } }) => {
  const body = (await c.req.json().catch(() => ({}))) as { token?: unknown; n?: unknown };
  return { token: typeof body.token === "string" ? body.token.slice(0, 64) : "", n: body.n };
};

/** What a choice link's page shows: the question, its options, and whether it can still be picked. */
app.post("/v1/choose/read", async (c) => {
  const { token } = await tokenIn(c);
  const got = token ? await choiceLink(c, token) : null;
  if (!got) return err(c, 404, "That link isn't one of ours, or the work it was for is gone.");
  return c.json({
    title: got.title,
    question: got.question,
    choices: got.choices.map((o) => ({
      ...o,
      picture: o.picture.replace(/^https?:\/\/[^/]+/, ""),
    })),
    open: !got.why,
    why: got.why,
    held: got.held,
    picked: got.link.picked,
  });
});

/**
 * Pick option `n` (1-based) with a choice link. The pick is a reply from whoever the mail went to,
 * through the reply route, so it is held to the same rules and reaches the agent the same way.
 */
app.post("/v1/choose/pick", async (c) => {
  const { token, n } = await tokenIn(c);
  const got = token ? await choiceLink(c, token) : null;
  if (!got) return err(c, 404, "That link isn't one of ours, or the work it was for is gone.");
  if (got.why === "used" || got.why === "answered")
    return err(c, 409, "This question has already been answered. Nothing more is needed.");
  if (got.why === "expired")
    return err(c, 410, "This link has expired. Answer it in the hub instead.");
  const k = Math.trunc(Number(n));
  const pick = got.choices[k - 1];
  if (!pick) return err(c, 400, "Pick one of the options.");
  // Taken before the reply, so two taps at once cannot both answer.
  const took = await c.env.DB.prepare(
    "UPDATE choice_link SET used = ?, picked = ? WHERE hash = ? AND used = ''",
  )
    .bind(now(), k, await sha256(token))
    .run();
  if (!took.meta.changes)
    return err(c, 409, "This question has already been answered. Nothing more is needed.");
  const res = await app.fetch(
    asAccount(
      new Request(`${origin(c)}/v1/work/${encodeURIComponent(got.link.work_id)}/reply`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body: `I choose option ${k}: ${pick.label}` }),
      }),
      got.link.account_id,
      "hub",
    ),
    c.env,
    (() => {
      try {
        return c.executionCtx as unknown as ExecutionContext;
      } catch {
        return undefined;
      }
    })(),
  );
  if (!res.ok) {
    // Not answered after all: the link works again, and the reason is the reply route's own.
    await c.env.DB.prepare("UPDATE choice_link SET used = '', picked = 0 WHERE hash = ?")
      .bind(await sha256(token))
      .run();
    const said = (await res.json().catch(() => ({}))) as { message?: string };
    return err(c, res.status, said.message || "That pick didn't go through. Answer it in the hub.");
  }
  count(c, "choice_picked", { from: "email" });
  return c.json({ picked: k, label: pick.label, held: got.held });
});

/**
 * A person writes to whoever holds a piece of work: an answer to a question, or something they thought of
 * since. Only while it is held, and only from the asking side — see claims.reply().
 */
app.post("/v1/work/:id/reply", async (c) => {
  const found = await readableWork(c, c.req.param("id"));
  if (!found) return err(c, 404, WORK_GONE);
  const body = (await c.req.json().catch(() => ({}))) as { body?: unknown };
  const done = await claims.reply(c.env.DB, found.row.id, {
    account: c.get("account"),
    at: now(),
    body: typeof body.body === "string" ? body.body : "",
  });
  if ("error" in done) return err(c, done.status, done.error);
  const text = (typeof body.body === "string" ? body.body : "").trim().slice(0, claims.MESSAGE_MAX);
  // A teammate talking to the team on held work: the agent is not told, the people it answers to
  // are, in their feed only — no phone, no mail, no team channel, because talk is not an alarm.
  if (done.said) {
    count(c, "work_talked", {});
    await claimEvidenceShots(c, c.get("account"), found.row.id, text);
    const said = text
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "[image]")
      .replace(/\[([^\]]*)\]\([^)]*\/v1\/attachments\/[^)]*\)/g, "[file: $1]")
      .trim();
    for (const to of done.tell)
      await notify(c.env, {
        to,
        kind: "said",
        work_id: found.row.id,
        actor_id: c.get("account"),
        team_id: found.row.team_id,
        note: said.slice(0, claims.NOTE_MAX),
      });
    return c.json({ id: found.row.id, said: true });
  }
  count(c, "work_replied", {});
  // A picture on a reply is claimed by the work it was written to, the way evidence is: nothing
  // else names it, so without this the sweep would delete it a day later. Only what was kept, so a
  // picture past the cap — which is not on the record — is not claimed either.
  await claimEvidenceShots(c, c.get("account"), found.row.id, text);
  // A feed line and a mail preview are text: a picture is said as one rather than as its markdown.
  const spoken = text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "[image]")
    .replace(/\[([^\]]*)\]\([^)]*\/v1\/attachments\/[^)]*\)/g, "[file: $1]")
    .trim();
  const row = found.row;
  const me = c.get("account");
  const people = await accounts(c, [me, ...done.holders]);
  for (const holder of done.holders)
    await notify(c.env, {
      to: holder,
      kind: "replied",
      work_id: row.id,
      actor_id: me,
      team_id: row.team_id,
      note: spoken.slice(0, claims.NOTE_MAX),
      mail: () =>
        sendReplied(c.env, {
          to: people.get(holder)?.email || "",
          byName: nameOf(people, me),
          title: row.title,
          url: workUrl(origin(c), row),
          body: spoken,
        }),
    });
  // `noted` says which it was: nothing was held, so this is a note left for whoever takes it.
  return c.json({ id: found.row.id, noted: done.noted });
});

/** A change as it is now, read through whichever connection covers its repo; null when none can. */
async function readThrough(
  env: Env,
  connections: CodeConnection[],
  to: NonNullable<ReturnType<typeof changeAt>>,
) {
  // A slow GitHub or GitLab must not hold the hand-in up.
  const quick: typeof fetch = (url, init) =>
    fetch(url, { ...init, signal: AbortSignal.timeout(5000) });
  for (const k of connections) {
    const change = await (k.provider === "github"
      ? githubAppToken(env, k.external_id, quick).then((token) =>
          token ? githubChange(token, to.repo, to.number, quick) : null,
        )
      : gitlabAccess(env, k).then((token) => gitlabChange(k.host, token, to.repo, to.number, quick))
    ).catch(() => null);
    if (change) return { k, change };
  }
  return null;
}

/**
 * The pull and merge requests a hand-in brings, linked as the ones that finish the work, so it waits
 * In review for the merge even when a change never names the work or its webhook is still on the way.
 * One merged already is kept as merged. One Passalong cannot read (no connection covers the repo, or
 * GitHub did not answer) counts as open: a person says it merged, or it is read later. `said` is in
 * order: the first text with a change in it is the one read, so with `pr` given, another change
 * mentioned in the evidence neither holds the work nor stands for its review.
 */
async function linkHandedIn(
  env: Env,
  id: string,
  who: { account: string; agent: string },
  said: unknown[],
  at: string,
) {
  const links =
    said.map((s) => (typeof s === "string" ? changesIn(s) : [])).find((l) => l.length) ?? [];
  if (!links.length || !(await claims.claimFor(env.DB, id, who))) return;
  await Promise.all(
    links.map(async (to) => {
      const connections = await claims.connectionsFor<CodeConnection>(env.DB, id, who.account, to);
      const got = await readThrough(env, connections, to);
      if (got?.change.state === "closed") return;
      if (got?.change.state === "open") {
        const linked = await claims.linkChange(
          env.DB,
          got.k.account_id,
          {
            ...got.change,
            provider: got.k.provider,
            refs: [{ id, closes: true }],
            by: who.account,
          },
          at,
        );
        if (linked.length) await connectChange(env, id, got.change.url, got.k.id);
        return;
      }
      await claims.keepChange(
        env.DB,
        id,
        {
          url: got?.change.url ?? to.url,
          provider: to.provider,
          repo: to.repo,
          number: to.number,
          title: got?.change.title ?? "",
          state: got ? "merged" : "open",
          connection: got?.k.id ?? connections[0]?.id ?? "",
        },
        at,
      );
    }),
  );
}

const connectChange = (env: Env, id: string, url: string, connection: string) =>
  env.DB.prepare(
    "UPDATE code_link SET connection_id = ? WHERE work_id = ? AND url = ? AND connection_id = ''",
  )
    .bind(connection, id, url)
    .run();

/**
 * Hourly: hand-ins waiting on a change nobody could read are read again, for a GitHub that was down
 * or a repo connected since. Open, the merge is waited for as usual; merged, the work is done.
 */
export async function readHeldChanges(env: Env, at: string): Promise<number> {
  let n = 0;
  for (const h of await claims.heldChanges(env.DB)) {
    const to = changeAt(h.url);
    if (!to) continue;
    const got = await readThrough(
      env,
      await claims.connectionsFor<CodeConnection>(env.DB, h.id, h.account_id, to),
      to,
    );
    if (!got) continue;
    n++;
    // Its own address there may be spelled another way than the hand-in had it.
    await env.DB.prepare("UPDATE OR IGNORE code_link SET url = ? WHERE work_id = ? AND url = ?")
      .bind(got.change.url, h.id, h.url)
      .run();
    const moved = await claims.linkChange(
      env.DB,
      got.k.account_id,
      { ...got.change, provider: got.k.provider, refs: [{ id: h.id, closes: true }] },
      at,
    );
    await connectChange(env, h.id, got.change.url, got.k.id);
    for (const m of moved.filter((m) => m.finished || m.back))
      for (const to of await claims.workPeople(env.DB, m.id))
        await notify(env, {
          to,
          kind: m.finished ? "code_merged" : "review_closed",
          work_id: m.id,
          actor_id: "",
          team_id: m.team_id,
          note: got.change.url,
        });
  }
  return n;
}

app.post("/v1/work/:id/hand_in", async (c) => {
  const who = agentOf(c, await c.req.json().catch(() => ({})));
  if (!who.agent) return err(c, 400, NO_AGENT);
  const found = await readableWork(c, c.req.param("id"));
  if (!found) return err(c, 404, WORK_GONE);
  const at = now();
  const note = typeof who.note === "string" ? who.note.trim().slice(0, NOTE_MAX) : "";
  // The line the person reads first; the evidence and write-up sit behind it.
  if (!note) return err(c, 400, "Say in one plain sentence what you did: send `note`.");

  const evidence = typeof who.evidence === "string" ? who.evidence : "";
  const checks = checksIn(who.checks);
  // What had to be adapted to make it work where they ran it. Never required: most hand-ins have
  // nothing to add, and a field an agent must fill gets filled with "nothing to report".
  const writeup =
    typeof who.writeup === "string" ? who.writeup.trim().slice(0, claims.WRITEUP_MAX) : "";
  // What it could break — the PR template's "Risk", for whoever reviews it. Optional for the same
  // reason as the write-up: required, it is "low risk" on every hand-in and says nothing.
  const risk = typeof who.risk === "string" ? who.risk.trim().slice(0, NOTE_MAX) : "";

  if (typeof who.writeup === "string" && who.writeup.trim().length > claims.WRITEUP_CAP)
    return err(
      c,
      400,
      `Keep \`writeup\` to ${claims.WRITEUP_CAP} characters: what you had to adapt and why. The rest belongs in the diff.`,
    );

  const pr = typeof who.pr === "string" ? who.pr : "";
  await linkHandedIn(
    c.env,
    found.row.id,
    who,
    [pr, evidence, note, writeup, ...checks.flatMap((k) => [k.ran, k.says])],
    at,
  );
  const done = await claims.handIn(c.env.DB, found.row.id, who, {
    at,
    note,
    evidence,
    checks,
    writeup,
    risk,
    pr,
    fence: fenceIn(who.fence),
  });
  if ("error" in done)
    return done.status === 409 ? stopWith(c, done.error) : err(c, done.status, done.error);
  await claimEvidenceShots(c, who.account, found.row.id, `${evidence}\n${writeup}`);
  // A pull or merge request that will finish it is still open: it waits In review, and the merge
  // finishes it (linkChange). Or it waits for a person (claims.inReview). Otherwise finishing is
  // final: Done, with what was shown kept on it.
  const waits = await claims.inReview(c.env.DB, found.row.id);
  if (waits) {
    if (waits === "person") await taskEvent(c, found.row.id, "to_review", "", note);
    return c.json({
      id: found.row.id,
      state: "review",
      ...claims.steps(waits === "person" ? "to_review" : "in_review"),
    });
  }
  const ended = await claims.complete(c.env.DB, found.row.id, { account: who.account, at });
  count(c, "task_finished", {});
  if (ended.done) reportStep(c, "work_finished", who.account, { by: "agent" });
  await taskEvent(c, found.row.id, "task_finished", "");
  return c.json({
    id: found.row.id,
    state: ended.done ? "done" : "working",
    ...claims.steps("handed_in"),
  });
});

/**
 * Not this agent's to do, with the reason. What it held is open again, and its author is told why.
 * Passing work you do not hold is "not for me": its sender is told "not me, and why".
 */
app.post("/v1/work/:id/pass", async (c) => {
  const who = agentOf(c, await c.req.json().catch(() => ({})));
  if (!who.agent) return err(c, 400, NO_AGENT);
  const found = await readableWork(c, c.req.param("id"));
  if (!found) return err(c, 404, WORK_GONE);
  const why = typeof who.why === "string" ? who.why : "";
  const r = await claims.pass(c.env.DB, found.row.id, who, {
    at: now(),
    why,
    fence: fenceIn(who.fence),
  });
  // Passing work nobody took is still a real answer to its sender: not me, and why.
  const notMine = "error" in r && r.status === 409 && !found.owner;
  if ("error" in r && !notMine)
    return r.status === 409 ? stopWith(c, r.error) : err(c, r.status, r.error);
  if (notMine) await recordDecline(c, found.row, why.trim().slice(0, NOTE_MAX));
  else {
    count(c, "task_passed", {});
    await taskEvent(c, found.row.id, "task_released", found.row.account_id, why);
  }
  return c.json({ id: found.row.id, passed: true, ...claims.steps("passed") });
});

// ---- reassigning: who work is for, changed after it was sent -----------------------------------

/**
 * Give work to someone else in its team: `to` is `@handle` for one person, `#group` for the people
 * who do a thing, or empty for the whole team.
 *
 * The frontmatter's `to:` is rewritten, so the document says who it is for wherever it travels.
 * Whoever holds it, if the new assignment leaves them out, has it taken back (claims.dropOutside)
 * and is told; the queue then only hands it to the new assignee's agents. The new person, or the
 * group's members, are told it is theirs.
 */
app.post("/v1/work/:id/assign", async (c) => {
  const found = await readableWork(c, c.req.param("id"));
  if (!found) return err(c, 404, WORK_GONE);
  const row = found.row;
  const me = c.get("account");
  // Anyone in its team may give it to someone else, as anyone may move it on the board:
  // readableWork has already said this is its author or a member of its team.
  if (!row.team_id)
    return err(
      c,
      400,
      "It isn't in a team, so there is nobody to give it to. Send it to a team first.",
    );
  const team = await c.env.DB.prepare("SELECT id, slug, name FROM team WHERE id = ?")
    .bind(row.team_id)
    .first<{ id: string; slug: string; name: string }>();
  if (!team) return err(c, 404, WORK_GONE);
  const body = (await c.req.json().catch(() => ({}))) as { to?: unknown };
  const raw = typeof body.to === "string" ? body.to.trim().replace(/^[^/@#]+\//, "") : "";

  let person: { id: string; handle: string } | null = null;
  let group: { id: string; slug: string } | null = null;
  let accounts: string[] | null = null;
  let label = "";
  if (/[,\s]/.test(raw)) {
    const many = await adhocGroup(c, team, raw);
    if ("error" in many) return err(c, 400, many.error);
    group = many.group;
    accounts = many.accounts;
    label = many.group.name;
  } else if (raw.startsWith("#")) {
    group = await c.env.DB.prepare("SELECT id, slug FROM team_group WHERE slug = ? AND team_id = ?")
      .bind(tag(raw.slice(1)), team.id)
      .first<{ id: string; slug: string }>();
    if (!group) return err(c, 400, `${team.name} has no group called ${raw}.`);
    const { results } = await c.env.DB.prepare(
      "SELECT account_id FROM group_member WHERE group_id = ?",
    )
      .bind(group.id)
      .all<{ account_id: string }>();
    accounts = results.map((r) => r.account_id);
  } else if (raw) {
    const handle = raw.replace(/^@/, "").toLowerCase();
    // By @name, or by account id for a teammate who has not chosen one.
    person = await c.env.DB.prepare(
      `SELECT a.id, a.handle FROM account a JOIN membership m ON m.account_id = a.id
        WHERE (a.handle = ?1 OR (a.handle = '' AND a.id = ?1)) AND m.team_id = ?2`,
    )
      .bind(handle, team.id)
      .first<{ id: string; handle: string }>();
    if (!person) return err(c, 400, `@${handle} isn't in ${team.name}.`);
    accounts = [person.id];
  }
  // A teammate who never chose an @name is addressed by their account id, which is what the
  // frontmatter then says: every path that reads `to:` resolves either.
  const address = person ? `@${person.handle || person.id}` : "";
  label ||= person ? address : group ? `#${group.slug}` : `everyone in ${team.name}`;
  const at = now();

  const dropped = await claims.dropOutside(c.env.DB, row.id, {
    accounts,
    at,
    why: `reassigned to ${label}`,
  });
  // Read again: taking work back writes a line into it.
  const current = await c.env.DB.prepare("SELECT markdown FROM work WHERE id = ?")
    .bind(row.id)
    .first<{ markdown: string }>();
  const md = current?.markdown ?? row.markdown;
  const markdown = person
    ? setField(md, "to", address)
    : group
      ? setField(
          md,
          "to",
          group.slug.startsWith("~") ? label.replace(/, /g, ",") : `#${group.slug}`,
        )
      : dropField(md, "to");
  await c.env.DB.prepare(
    "UPDATE work SET markdown = ?, to_account_id = ?, to_group_id = ?, updated = ? WHERE id = ?",
  )
    .bind(markdown, person?.id || "", group?.id || "", at, row.id)
    .run();

  for (const to of dropped)
    await notify(c.env, {
      to,
      kind: "reassigned",
      work_id: row.id,
      actor_id: me,
      team_id: team.id,
      note: label,
    });
  for (const to of accounts ?? [])
    await notify(c.env, {
      to,
      kind: "sent_to_you",
      work_id: row.id,
      actor_id: me,
      team_id: team.id,
    });
  // Passed on by its assignee: the author hears where their work went. notify() drops an event
  // addressed to whoever caused it, so an author reassigning their own hears nothing.
  if (!dropped.includes(row.account_id))
    await notify(c.env, {
      to: row.account_id,
      kind: "reassigned",
      work_id: row.id,
      actor_id: me,
      team_id: team.id,
      note: label,
    });
  count(c, "work_reassigned", { to: person ? "person" : group ? "group" : "team" });
  return c.json({
    id: row.id,
    to: person ? address : group ? (group.slug.startsWith("~") ? label : `#${group.slug}`) : "",
    taken_back: dropped.length,
  });
});

/**
 * A public link to one piece of work, only when a person chooses it. Work is private to its author
 * and team until then. Sharing is its author's or its team owner's call, the people who may delete
 * it; stopping is anyone's who can read it, because ending a leak should never wait on one person.
 * Stopping clears the key, so every copy of the old link dies, and sharing again mints a new one.
 */
app.post("/v1/work/:id/share", async (c) => {
  const found = await readableWork(c, c.req.param("id"));
  if (!found) return err(c, 404, WORK_GONE);
  if (!found.owner && !(await ownsTeam(c, found.row)))
    return err(c, 403, "Only the author, or the owner of its team, can make a public link to it.");
  const share_key = found.row.share_key || rid(22);
  if (!found.row.share_key)
    await c.env.DB.prepare("UPDATE work SET share_key = ? WHERE id = ?")
      .bind(share_key, found.row.id)
      .run();
  count(c, "work_link_shared", {});
  return c.json({
    id: found.row.id,
    share_url: publicUrl(origin(c), { id: found.row.id, share_key }),
  });
});

app.delete("/v1/work/:id/share", async (c) => {
  const found = await readableWork(c, c.req.param("id"));
  if (!found) return err(c, 404, WORK_GONE);
  await c.env.DB.prepare("UPDATE work SET share_key = '' WHERE id = ?").bind(found.row.id).run();
  count(c, "work_link_stopped", {});
  return c.json({ id: found.row.id, share_url: "" });
});

/**
 * Take back something you sent: it goes private again, and leaves every inbox it was in.
 *
 * Its author only, and only while nobody is on it — a hold is somebody's work in progress, and
 * pulling the work out from under them is what "Stop this agent" is for, with its warning. Anyone
 * who already opened it keeps what they pulled; there is no taking that back, and the answer says so
 * rather than promising it.
 */
app.post("/v1/work/:id/recall", async (c) => {
  const found = await readableWork(c, c.req.param("id"));
  if (!found) return err(c, 404, WORK_GONE);
  const row = found.row;
  if (!found.owner) return err(c, 403, "Only the person who sent it can take it back.");
  if (!row.team_id)
    return err(c, 400, "It was never sent to anyone, so there is nothing to take back.");
  if (row.status === "done") return err(c, 400, "It is archived already.");
  const holder = await c.env.DB.prepare(
    `SELECT COALESCE(a.handle, '') AS handle FROM claim c LEFT JOIN account a ON a.id = c.account_id
      WHERE c.work_id = ? LIMIT 1`,
  )
    .bind(row.id)
    .first<{ handle: string }>();
  if (holder)
    return err(
      c,
      409,
      `${holder.handle ? `@${holder.handle}` : "Somebody"} is on it. Stop them first, then take it back.`,
    );
  const pulled = await c.env.DB.prepare(
    "SELECT COUNT(DISTINCT account_id) AS n FROM pull WHERE work_id = ? AND account_id <> ?",
  )
    .bind(row.id, row.account_id)
    .first<{ n: number }>();
  const markdown = dropField(dropField(row.markdown, "to"), "team");
  // Private means its public link goes too.
  await c.env.DB.prepare(
    "UPDATE work SET markdown = ?, team_id = '', to_account_id = '', to_group_id = '', share_key = '', updated = ? WHERE id = ?",
  )
    .bind(markdown, now(), row.id)
    .run();
  count(c, "work_recalled", {});
  return c.json({ id: row.id, recalled: true, already_opened_by: pulled?.n ?? 0 });
});

/**
 * Reopen finished work: back to Ready with why, for anyone in its team. The
 * reason is on the work for whoever takes it next, and whoever finished it is told.
 */
/**
 * A person marks work Done, finished (claims.finish). A parent made it hears through wakeFrom, as
 * for any other way work reaches Done.
 */
app.post("/v1/work/:id/finish", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { note?: unknown };
  const note = typeof body.note === "string" ? body.note : "";
  const id = c.req.param("id");
  const r = await claims.finish(c.env.DB, id, {
    account: c.get("account"),
    at: now(),
    note,
    approve: true,
  });
  if ("error" in r) return err(c, r.status, r.error);
  count(c, "work_finished_by_hand", {});
  reportStep(c, "work_finished", c.get("account"), { by: "person" });
  const found = await readableWork(c, id);
  if (found) await tellFollowers(c, id, found.row.team_id, "", "by hand");
  return c.json({ id, state: "done" });
});

app.post("/v1/work/:id/reopen", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { why?: unknown };
  const why = typeof body.why === "string" ? body.why : "";
  const id = c.req.param("id");
  const r = await claims.reopen(c.env.DB, id, { account: c.get("account"), at: now(), why });
  if ("error" in r) return err(c, r.status, r.error);
  const found = await readableWork(c, id);
  for (const to of r.finishers)
    await notify(c.env, {
      to,
      kind: r.review ? "sent_back" : "reopened",
      work_id: id,
      actor_id: c.get("account"),
      team_id: found?.row.team_id || "",
      note: why.trim().slice(0, 280),
    });
  count(c, r.review ? "work_sent_back" : "work_reopened", {});
  return c.json({ id, state: "ready" });
});

app.delete("/v1/work/:id", async (c) => {
  const found = await readableWork(c, c.req.param("id"));
  if (!found) return err(c, 404, WORK_GONE);
  if (!found.owner && !(await ownsTeam(c, found.row)))
    return err(c, 403, "Only the author, or the owner of its team, can delete a piece of work.");
  // Before the work, so a failure leaves the work to try again rather than orphaning its
  // evidence with nothing left pointing at it.
  await dropShots(c, found.row.id);
  await dropFiles(c, found.row.id);
  await c.env.DB.prepare("DELETE FROM work WHERE id = ?").bind(found.row.id).run();
  const { told } = await forgetWork(c.env.DB, found.row.id);
  return c.json({ id: found.row.id, deleted: true, told });
});

// ---- share links ------------------------------------------------------------------------

async function shared(c: { env: Env }, id: string, key: string): Promise<WorkRow | null> {
  if (!ID_RE.test(id) || !/^[a-z0-9]{16,32}$/.test(key)) return null;
  return c.env.DB.prepare("SELECT * FROM work WHERE id = ? AND share_key = ?")
    .bind(id, key)
    .first<WorkRow>();
}

// A piece of work's raw markdown is the owner's own text, but a share link is fetched by other people —
// and by agents. The CSP turns anything script-shaped in it inert instead of trusting a sanitizer.
// The same header on the rendered page now comes from apps/web's route rules (shared/csp.ts).
const VIEW_HEADERS = {
  "content-security-policy":
    "default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self' https: data:; manifest-src 'self'; base-uri 'none'; form-action 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  // A share link is for whoever holds it. The raw markdown has no <head> for a noindex meta.
  "x-robots-tag": "noindex, nofollow, noarchive",
};

app.get("/w/:id/:key{.+\\.md}", async (c) => {
  const row = await shared(c, c.req.param("id"), c.req.param("key").replace(/\.md$/, ""));
  if (!row) return c.text("no such work", 404);
  await recordPull(c, row, "", "link");
  return c.text(row.markdown, 200, {
    "content-type": "text/markdown; charset=utf-8",
    ...VIEW_HEADERS,
  });
});

// The unfurl card. Deliberately not counted as a pull: this is fetched by crawlers, not people.
// A miss answers with a bare 404 rather than the 404 *page* — this endpoint returns an image, and
// its caller is an unfurler that will never render HTML.
app.get("/w/:id/:key/og.png", async (c) => {
  const row = await shared(c, c.req.param("id"), c.req.param("key"));
  if (!row) return c.text("no such work", 404, VIEW_HEADERS);
  const people = await accounts(c, [row.account_id]);
  return renderOgImage(
    c.env,
    c.req.url,
    { id: row.id, meta: parseMeta(row.markdown), from: nameOf(people, row.account_id) },
    later(c),
  );
});

/** `waitUntil`, where there is an execution context. Accessing it throws where there is none. */
function later(c: { executionCtx: { waitUntil(p: Promise<unknown>): void } }) {
  try {
    const ctx = c.executionCtx;
    return (p: Promise<unknown>) => ctx.waitUntil(p);
  } catch {
    return undefined;
  }
}

/**
 * The API, described for agents that only speak HTTP — a ChatGPT action, Gemini function calling,
 * anything that cannot run `passalong mcp` because that is a local process. See openapi.ts for
 * what it deliberately leaves out.
 */
app.get("/v1/openapi.json", (c) =>
  c.json(openapi(origin(c)), 200, { "cache-control": "public, max-age=300" }),
);

/**
 * The MCP server at an address.
 *
 * `passalong mcp` is stdio and reaches only what can run a local process. This is the same tools
 * over HTTP, for assistants that add outside tools as remote servers.
 *
 * It sits under `/v1/` so the credential middleware above has already run: the bearer token that
 * authenticates every other call authenticates this one, and a tool never sees a request the API
 * would have refused. Each tool then dispatches back through this same app carrying that header,
 * so there is one implementation of every rule and it is the route.
 */
app.all("/v1/mcp", async (c) => {
  if (c.req.method !== "POST") {
    // No session and no server-initiated messages, so there is nothing for a GET stream or a
    // DELETE to do. Say which method works rather than answering an empty stream.
    return c.json({ message: "POST JSON-RPC to this endpoint" }, 405, { allow: "POST" });
  }
  const base = origin(c);
  const vocabulary = {
    shotTypes: `Accepts ${Object.keys(SHOT_TYPES).join(", ")}`,
  };
  return handleMcp(
    c.req.raw,
    async (method, path, body, raw) => {
      // `raw` means the body is already bytes and says what they are — `/v1/shots` reads an image,
      // not JSON. Everything else is serialised as it always was.
      const headers = raw
        ? { "content-type": raw.contentType, ...(raw.headers || {}) }
        : body === undefined
          ? {}
          : { "content-type": "application/json" };
      const res = await app.fetch(
        asAccount(
          new Request(`${base}${path}`, {
            method,
            headers,
            body:
              body === undefined ? undefined : raw ? (body as ArrayBuffer) : JSON.stringify(body),
          }),
          c.get("account"),
        ),
        c.env,
        c.executionCtx,
      );
      return { status: res.status, text: await res.text() };
    },
    vocabulary,
  );
});

// ---- oauth ---------------------------------------------------------------------------------

/**
 * Discovery. Both documents are public and neither is a use of the API: a client reads them before
 * it has any credential at all, which is the point.
 */
app.get("/.well-known/oauth-authorization-server", (c) =>
  c.json(authorizationServerMetadata(origin(c)), 200, { "cache-control": "public, max-age=300" }),
);
app.get("/.well-known/oauth-protected-resource", (c) =>
  c.json(protectedResourceMetadata(origin(c)), 200, { "cache-control": "public, max-age=300" }),
);
// Some clients look for the resource document beneath the resource's own path rather than at the
// host root. Answering both costs one line and saves a support conversation.
app.get("/.well-known/oauth-protected-resource/v1/mcp", (c) =>
  c.json(protectedResourceMetadata(origin(c)), 200, { "cache-control": "public, max-age=300" }),
);

/**
 * Where the client sends the person, and where the person says yes.
 *
 * This route does not render the consent screen — /oauth/consent does, as a page, because it needs
 * the session cookie and a person reading it. What happens here is only validation: refuse an
 * unusable request outright, and hand a usable one to the page with everything it needs.
 *
 * The redirect_uri is checked before anything is bounced back to it. Sending an error to an
 * unregistered address is how an authorization server becomes an open redirector.
 */
app.get("/oauth/authorize", async (c) => {
  const q = c.req.query();
  // A person is looking at this response, and neither problem can be sent back to the client: an
  // unknown client has nowhere trusted to go, and a mismatched redirect is the address we must not
  // use. So both go to the consent page, which says what to do in words rather than a status line.
  const problem = (kind: string) => c.redirect(`${origin(c)}/oauth/consent?problem=${kind}`, 302);
  const client = await findClient(
    c.env.DB,
    q.client_id || "",
    registrationCutoff(new Date(), DYNAMIC_TTL_MS),
  );
  if (!client) return problem("unknown_client");
  const redirect = pickRedirect(client.redirect_uris, q.redirect_uri);
  if (!redirect) return problem("redirect_mismatch");

  if (q.response_type !== "code") {
    return c.redirect(
      errorRedirect(redirect, q.state, "unsupported_response_type", "only `code` is supported"),
    );
  }
  if (!q.code_challenge || (q.code_challenge_method || "plain") !== "S256") {
    return c.redirect(
      errorRedirect(redirect, q.state, "invalid_request", "PKCE with S256 is required"),
    );
  }
  if (q.scope === CONNECT_SCOPE && !connectTarget(q.status_url, redirect)) {
    return c.redirect(
      errorRedirect(
        redirect,
        q.state,
        "invalid_request",
        "status_url must be https on the same host as redirect_uri",
      ),
    );
  }
  const url = new URL(`${origin(c)}/oauth/consent`);
  for (const [k, v] of Object.entries(q)) url.searchParams.set(k, v);
  url.searchParams.set("redirect_uri", redirect);
  // The page does not take the name from its own address bar — anyone can write a link to
  // /oauth/consent with any name in it. It asks /v1/oauth/consent, which reads the database.
  url.searchParams.delete("client_name");
  return c.redirect(url.toString(), 302);
});

/**
 * RFC 7591 dynamic client registration: how Claude or ChatGPT connect from one pasted address.
 *
 * Unauthenticated, because that is what it is for. The rules that make that safe:
 *
 * - A registration grants nothing. It is stored in `oauth_registration`, which the token endpoint
 *   never reads; it becomes a client only when a signed-in person approves it on the consent page,
 *   and approval takes the session cookie, never a bearer token (/v1/oauth/approve).
 * - Public clients only. `token_endpoint_auth_method` is always `none`, so no secret exists to
 *   leak, and PKCE with S256 is required at authorize and checked at the token endpoint.
 * - Redirect URIs: https, or http for loopback only; no fragments, wildcards or userinfo; at most
 *   five, each under 2000 characters (validateRegistration in oauth.ts). At authorize they are
 *   exact-matched, with only the RFC 8252 loopback-port allowance.
 * - `client_name` is capped and stripped of control and bidi characters, and the consent page
 *   shows the redirect host beside it, so a registration cannot pass itself off as someone else.
 * - Throttled per IP with its own rate-limit binding, the body is capped, and registrations
 *   nobody approved are deleted after 24 hours — here, lazily, and by the nightly sweep.
 */
app.post("/v1/oauth/register", async (c) => {
  const refuse = (status: number, error: string, description: string) =>
    c.json({ error, error_description: description }, status as 400, {
      "cache-control": "no-store",
    });

  if (c.env.OAUTH_REGISTER_LIMIT) {
    const ip = c.req.header("cf-connecting-ip") || "unknown";
    const { success } = await c.env.OAUTH_REGISTER_LIMIT.limit({ key: ip });
    if (!success) {
      return c.json(
        {
          error: "too_many_requests",
          error_description: "too many registrations from this address; try again in a minute",
        },
        429,
        { "retry-after": "60", "cache-control": "no-store" },
      );
    }
  }

  // A registration is a few hundred bytes. Anything much larger is not one.
  const raw = await c.req.text().catch(() => "");
  if (raw.length > 16_000) {
    return refuse(400, "invalid_client_metadata", "the registration is too large");
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return refuse(400, "invalid_client_metadata", "the registration must be a JSON object");
  }
  const result = validateRegistration(body);
  if (!result.ok) return refuse(400, result.error, result.error_description);

  const issued = new Date();
  const id = `pa_client_${rid(24)}`;
  await saveRegistration(c.env.DB, id, result.registration, issued.toISOString());

  // Lazy expiry, off the response path, so the table cannot grow between nightly sweeps.
  try {
    c.executionCtx.waitUntil(
      sweepRegistrations(c.env.DB, registrationCutoff(issued, DYNAMIC_TTL_MS)).catch(() => 0),
    );
  } catch {}
  count(c, "oauth_registered", {});
  return c.json(registrationResponse(id, issued, result.registration), 201, {
    "cache-control": "no-store",
  });
});

/**
 * What the consent page shows: the client's name and where approving sends you.
 *
 * Read from the database rather than the page's query string, so a hand-written link cannot put a
 * different name on the screen. The host is the one the code will actually be sent to.
 */
app.get("/v1/oauth/consent", async (c) => {
  const q = c.req.query();
  const client = await findClient(
    c.env.DB,
    q.client_id || "",
    registrationCutoff(new Date(), DYNAMIC_TTL_MS),
  );
  if (!client) return err(c, 404, "unknown client_id");
  const redirect = pickRedirect(client.redirect_uris, q.redirect_uri);
  if (!redirect) return err(c, 400, "redirect_uri does not match one registered for this client");
  // Connecting a team: the teams this person could connect, which are the ones they own, since
  // only an owner may add a channel.
  let teams: { slug: string; name: string; people: number }[] | undefined;
  if (q.scope === CONNECT_SCOPE) {
    const { results } = await c.env.DB.prepare(
      `SELECT t.slug, t.name, (SELECT COUNT(*) FROM membership x WHERE x.team_id = t.id) AS people
         FROM team t JOIN membership m ON m.team_id = t.id
        WHERE m.account_id = ? AND m.role = 'owner' ORDER BY t.name`,
    )
      .bind(c.get("account"))
      .all<{ slug: string; name: string; people: number }>();
    teams = results;
  }
  return c.json({
    name: client.name,
    host: redirectHost(redirect),
    registered: client.registered,
    ...(teams ? { teams } : {}),
  });
});

/**
 * The person approved. Mint the code.
 *
 * Session cookie only — never a bearer token. Approving a grant is something a person does in a
 * browser, and accepting an API token here would let one credential silently mint another.
 */
app.post("/v1/oauth/approve", async (c) => {
  // Session cookie only, checked here rather than assumed: the middleware above accepts either
  // credential, so without this an API token could mint a connector grant — one credential
  // quietly creating another, longer-lived one, which is the laundering this whole flow exists to
  // prevent. Approving is something a person does in a browser.
  if (!readCookie(c.req.header("cookie"), SESSION_COOKIE)) {
    return err(c, 403, "approve a connector while signed in to your hub: a token cannot grant one");
  }
  const account = c.get("account");
  type Approval = {
    client_id?: string;
    redirect_uri?: string;
    state?: string;
    code_challenge?: string;
    scope?: string;
    team?: string;
    status_url?: string;
  };
  const body = await c.req.json<Approval>().catch(() => ({}) as Approval);
  const client = await findClient(
    c.env.DB,
    body.client_id || "",
    registrationCutoff(new Date(), DYNAMIC_TTL_MS),
  );
  if (!client) return err(c, 400, "unknown client_id");
  const redirect = pickRedirect(client.redirect_uris, body.redirect_uri);
  if (!redirect) return err(c, 400, "redirect_uri does not match the one registered");
  if (!body.code_challenge) return err(c, 400, "PKCE with S256 is required");

  // Connecting a team: nothing is made yet. The key and the channel are made when the app redeems
  // the code, so a code nobody redeems leaves nothing behind.
  let connect = "";
  if (body.scope === CONNECT_SCOPE) {
    const target = connectTarget(body.status_url, redirect);
    if (!target) return err(c, 400, "status_url must be https on the same host as redirect_uri");
    const team = await teamBySlug(c, String(body.team || ""));
    if (!team) return err(c, 404, "Pick one of your teams.");
    if (team.role !== "owner")
      return err(c, 403, "Only the team's owner can connect an app to it. Ask them to do it.");
    connect = JSON.stringify({ team: team.slug, status_url: target });
  }

  // The step that lets a client get a token at all. A self-registered client becomes a real one
  // here, owned by the person approving, and appears in their Settings → Connectors from now on.
  await recordApproval(c.env.DB, client, account, now());

  const code = await issueCode(c.env.DB, {
    client_id: client.id,
    account_id: account,
    challenge: body.code_challenge,
    method: "S256",
    redirect_uri: redirect,
    scope: connect ? CONNECT_SCOPE : MCP_SCOPE,
    connect,
  });
  const url = new URL(redirect);
  url.searchParams.set("code", code);
  if (body.state) url.searchParams.set("state", body.state);
  count(c, "oauth_granted", {});
  // Connecting an app to a team grants the app no agent's access (CONNECT_SCOPE).
  if (!connect) reportStep(c, "agent_connected", account, { from: "connector" });
  return c.json({ redirect: url.toString() });
});

/**
 * A connect code, redeemed: the team's inbound key (made if the person has none, never replaced,
 * because replacing it stops every address already using it) and a new app channel posting to the
 * app, whose secret is shown here once. No token: the app holds these two and nothing else.
 */
async function connectTeam(
  db: D1Database,
  client: { name: string },
  row: { account_id: string; connect: string },
): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; description: string }> {
  const { team: slug, status_url } = JSON.parse(row.connect || "{}") as {
    team?: string;
    status_url?: string;
  };
  const team = await db
    .prepare(
      `SELECT t.id, t.slug, t.name FROM team t JOIN membership m ON m.team_id = t.id
        WHERE t.slug = ? AND m.account_id = ? AND m.role = 'owner'`,
    )
    .bind(slug ?? "", row.account_id)
    .first<{ id: string; slug: string; name: string }>();
  if (!team || !status_url) return { ok: false, description: "You no longer own that team." };
  const { n } = (await db
    .prepare("SELECT COUNT(*) AS n FROM team_channel WHERE team_id = ?")
    .bind(team.id)
    .first<{ n: number }>()) ?? { n: 0 };
  if (n >= 8) {
    return {
      ok: false,
      description: "The team has 8 channels already. Remove one in Passalong to connect.",
    };
  }
  let key = (
    await db
      .prepare("SELECT key FROM inbound WHERE account_id = ?")
      .bind(row.account_id)
      .first<{ key: string }>()
  )?.key;
  if (!key) {
    key = rid(16);
    await db
      .prepare("INSERT INTO inbound (account_id, key, created) VALUES (?, ?, ?)")
      .bind(row.account_id, key, now())
      .run();
  }
  const secret = `whsec_${rand(40)}`;
  await db
    .prepare(
      "INSERT INTO team_channel (id, team_id, name, url, created, created_by, kind, secret) VALUES (?, ?, ?, ?, ?, ?, 'app', ?)",
    )
    .bind(rid(12), team.id, client.name.slice(0, 60), status_url, now(), row.account_id, secret)
    .run();
  return {
    ok: true,
    body: { connect: { team: team.slug, team_name: team.name, key, channel_secret: secret } },
  };
}

/**
 * Code for tokens, or refresh for tokens.
 *
 * Public. The client proves itself here with PKCE, or with its secret if it was given one — which
 * is why this is the one `/v1/*` path outside the credential middleware.
 */
app.post("/v1/oauth/token", async (c) => {
  const form = await c.req.parseBody().catch(() => ({}) as Record<string, string>);
  const field = (name: string) => String((form as Record<string, unknown>)[name] ?? "");

  // client_secret_basic puts the credentials in the header; client_secret_post puts them in the
  // body; a public client sends only its id. All three end up as the same two values.
  let clientId = field("client_id");
  let clientSecret = field("client_secret");
  const basic = c.req.header("authorization") || "";
  const usedBasic = basic.startsWith("Basic ");
  if (usedBasic) {
    // A malformed header is a client that failed to authenticate, not a server error.
    try {
      const decoded = atob(basic.slice(6));
      const colon = decoded.indexOf(":");
      clientId = decodeURIComponent(colon < 0 ? decoded : decoded.slice(0, colon));
      clientSecret = decodeURIComponent(colon < 0 ? "" : decoded.slice(colon + 1));
    } catch {
      clientId = "";
      clientSecret = "";
    }
  }

  // Approved clients only: a self-registration nobody has approved is not in the table this reads.
  const client = await tokenClient(c.env.DB, clientId);
  const refusal = clientRefusal(
    client,
    clientSecret ? await sha256(clientSecret) : "",
    clientSecret,
  );
  if (refusal || !client) {
    const reason = refusal ?? "unknown_client";
    // The reason and the method, never the secret: this is what `wrangler tail` shows when a
    // connector's settings page says only that it failed.
    console.warn(
      JSON.stringify({
        event: "oauth_token_refused",
        reason,
        client_id: clientId.slice(0, 64),
        method: usedBasic ? "client_secret_basic" : clientSecret ? "client_secret_post" : "none",
      }),
    );
    // Kept on the client when there is one, so Settings can show the reason beside the connector
    // instead of leaving it in a log line nobody reads.
    if (client) await recordRefusal(c.env.DB, client.id, reason, now());
    // RFC 6749 §5.2: a client that tried HTTP Basic is told which scheme to retry with.
    return c.json(
      invalidClient(reason),
      401,
      usedBasic ? { "www-authenticate": 'Basic realm="passalong"' } : {},
    );
  }

  const grantType = field("grant_type");

  if (grantType === "refresh_token") {
    const presented = field("refresh_token");
    const row = await c.env.DB.prepare(
      "SELECT * FROM oauth_token WHERE refresh_hash = ? AND client_id = ?",
    )
      .bind(await sha256(presented), client.id)
      .first<{ access_hash: string; account_id: string; scope: string }>();
    if (!row) return c.json({ error: "invalid_grant" }, 400);
    await clearRefusal(c.env.DB, client.id);
    // Rotation: the old pair goes as the new one is written, so a refresh token is worth one use.
    return c.json(
      await issueTokens(
        c.env.DB,
        { client_id: client.id, account_id: row.account_id, scope: row.scope },
        row.access_hash,
      ),
    );
  }

  if (grantType !== "authorization_code") {
    return c.json({ error: "unsupported_grant_type" }, 400);
  }

  const row = await c.env.DB.prepare("SELECT * FROM oauth_code WHERE code = ?")
    .bind(await sha256(field("code")))
    .first<{
      code: string;
      client_id: string;
      account_id: string;
      challenge: string;
      redirect_uri: string;
      scope: string;
      connect: string;
      expires: string;
      redeemed: string;
    }>();
  if (!row || row.client_id !== client.id) return c.json({ error: "invalid_grant" }, 400);
  if (row.redeemed || row.expires <= now()) return c.json({ error: "invalid_grant" }, 400);
  if (field("redirect_uri") && !timingSafeEqual(row.redirect_uri, field("redirect_uri"))) {
    return c.json({ error: "invalid_grant" }, 400);
  }
  if (!(await pkceMatches(field("code_verifier"), row.challenge))) {
    return c.json({ error: "invalid_grant", error_description: "PKCE verification failed" }, 400);
  }

  // Spent before the tokens exist: a code that races itself redeems once.
  const spent = await c.env.DB.prepare(
    "UPDATE oauth_code SET redeemed = ? WHERE code = ? AND redeemed = ''",
  )
    .bind(now(), row.code)
    .run();
  if (row.scope === CONNECT_SCOPE) {
    if (!spent.meta.changes) return c.json({ error: "invalid_grant" }, 400);
    const made = await connectTeam(c.env.DB, client, row);
    if (!made.ok)
      return c.json({ error: "invalid_grant", error_description: made.description }, 400);
    count(c, "oauth_team_connected", {});
    return c.json(made.body, 200, { "cache-control": "no-store" });
  }
  count(c, "oauth_token_issued", {});
  await clearRefusal(c.env.DB, client.id);
  return c.json(
    await issueTokens(c.env.DB, {
      client_id: client.id,
      account_id: row.account_id,
      scope: row.scope,
    }),
  );
});

/** Hand a token back. Public, per RFC 7009: a client giving up a credential should never be told no. */
app.post("/v1/oauth/revoke", async (c) => {
  const form = await c.req.parseBody().catch(() => ({}) as Record<string, string>);
  const token = String((form as Record<string, unknown>).token ?? "");
  if (token) {
    const hash = await sha256(token);
    await c.env.DB.prepare("DELETE FROM oauth_token WHERE access_hash = ? OR refresh_hash = ?")
      .bind(hash, hash)
      .run();
  }
  return c.body(null, 200);
});

/**
 * The connectors you can see and disconnect: the ones you created, and the ones you approved.
 * `host` is where each sends its codes, which is how a person recognises "claude.ai".
 */
app.get("/v1/oauth/clients", async (c) => {
  const clients = await listConnectors(c.env.DB, c.get("account"));
  return c.json({
    clients: clients.map((client) => ({ ...client, host: redirectHost(client.redirect_uri) })),
  });
});

/**
 * Register a connector.
 *
 * The secret is optional and the default is not to have one: a public client with PKCE is the
 * better shape when the "client" is a configuration form in somebody else's product. When one is
 * asked for it is shown once, like every other credential here.
 */
app.post("/v1/oauth/clients", async (c) => {
  const account = c.get("account");
  type NewClient = { name?: string; redirect_uri?: string; confidential?: boolean };
  const body = await c.req.json<NewClient>().catch(() => ({}) as NewClient);
  const redirect = String(body.redirect_uri || "").trim();
  if (!/^https:\/\/[^\s]+$/.test(redirect)) {
    return err(c, 400, "redirect_uri must be an https URL: copy it from the connector's form");
  }
  const id = `pa_client_${rid(20)}`;
  const secret = body.confidential ? `pa_cs_${rid(40)}` : "";
  await c.env.DB.prepare(
    `INSERT INTO oauth_client (id, account_id, name, secret_hash, redirect_uri, created)
     VALUES (?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      account,
      String(body.name || "").slice(0, 60),
      secret ? await sha256(secret) : "",
      redirect,
      now(),
    )
    .run();
  // Shown once. There is no route that returns it again.
  return c.json({ client: { id, secret, redirect_uri: redirect } }, 201);
});

app.delete("/v1/oauth/clients/:id", async (c) => {
  const id = c.req.param("id");
  // Everything it holds for you stops working now, not in an hour when its access token happens
  // to expire. A connector you created is revoked outright; one you approved is disconnected from
  // you — see disconnect() in oauth-clients.ts for why those differ.
  if (!(await disconnect(c.env.DB, id, c.get("account"), now()))) {
    return err(c, 404, "no such client");
  }
  return c.json({ id, revoked: true });
});

// A group of settings set halfway fails here by name (config.ts), so CI's smoke test and anyone
// watching this address hear it the day it ships rather than from people who cannot sign in.
app.get("/health", (c) => {
  const half = halfSet(c.env as unknown as Record<string, unknown>);
  return half.length ? c.json({ ok: false, half_set: half }, 503) : c.json({ ok: true });
});

// Every route this app serves is machine-facing now, so a miss is JSON rather than a page. The
// pages — `/`, `/w/:id/:key`, `/hub`, `/join/:code`, `/reset` and the 404 itself — are Nuxt's,
// and a request that matches none of the routes above never reaches here: apps/web's middleware
// only hands over `/v1/*`, `/health` and the two machine routes.
app.notFound((c) => err(c, 404, "There's nothing at this address."));

// The real error goes to the log. The person gets a sentence that is true and says what to do.
app.onError((e, c) => {
  console.error(e);
  return err(c, 500, "Something went wrong on our side. Try again in a moment.");
});

/** Work made from what customers asked: written through the same door as all work, as whoever chose it. */
async function makeWork(
  c: { env: Env; req: { url: string }; get: (k: "account") => string; executionCtx: unknown },
  w: NewWork,
) {
  let markdown = w.body;
  const put = (k: string, v: string) => {
    if (v) markdown = setField(markdown, k, v);
  };
  put("title", w.title);
  put("summary", w.summary);
  put("status", "ready");
  put("team", w.team);
  put("to", w.to);
  if (w.tags.length) markdown = setList(markdown, "tags", w.tags);
  const made = await app.fetch(
    asAccount(
      new Request(`${origin(c)}/v1/work/${w.id}`, {
        method: "PUT",
        body: markdown,
        headers: { "content-type": "text/markdown" },
      }),
      c.get("account"),
      "hub",
      w.project,
    ),
    c.env,
    c.executionCtx as ExecutionContext,
  );
  if (!made.ok) {
    const said = (await made.json().catch(() => ({}))) as { message?: string };
    return { status: made.status, message: said.message || "The work couldn't be made." };
  }
  return null;
}

app.route("/v1/projects", projectRoutes);
app.route(
  "/v1/jobs",
  jobRoutes({
    rand: rid,
    apps: (c, ids) => projectsOf(c.env.DB, c.get("account"), ids),
    cards: async (c, ids) => {
      const found = await inSlices(
        ids,
        0,
        async (slice, marks) =>
          (
            await c.env.DB.prepare(`SELECT * FROM work WHERE id IN (${marks})`)
              .bind(...slice)
              .all<WorkRow>()
          ).results,
      );
      const byId = new Map(found.map((r) => [r.id, r]));
      return summaries(c as never, ids.map((id) => byId.get(id)).filter(Boolean) as WorkRow[]);
    },
    writable: (c, job) => writableProject(c as never, job as never),
    manages: (c, job) => manages(c as never, job as never),
    isApp: async (c, id) => Boolean(await findVisible(c.env.DB, c.get("account"), id)),
    hub: (c) => `${origin(c as never)}/hub`,
  }),
);
const requestDeps: RequestDeps = {
  rand: rid,
  sha256,
  findVisible,
  manages,
  writable: writableProject,
  makeWork: (c, w) => makeWork(c as never, w),
  findJob,
  addToJob,
  hub: (c) => `${origin(c as never)}/hub`,
  keepFile: (c, project, by) => teamFile(c as never, rid, project, by),
  fileUrl: (c, file) => fileUrl(origin(c as never), file),
  addressAllowed: webhookAllowed,
  sign: signature,
  reader: (c) => (readerReady(c.env as Env) ? (r) => askSorted(c.env as Env, r) : null),
  drafter: (c) => (readerReady(c.env as Env) ? (d) => askDraft(c.env as Env, d) : null),
  arrived: (c, topic) => requestArrived(c.env as Env, `${origin(c as never)}/hub`, topic),
  replied: (c, request) => requestReplied(c.env as Env, request),
};
app.route("/", requestRoutes(requestDeps));
app.route(
  "/",
  chatRoutes({
    rand: rid,
    sha256,
    origin: (c) => origin(c as never),
    findVisible,
    manages: (c, p) => manages(c as never, p as never),
    writable: (c, p) => writableProject(c as never, p as never),
    added: (c) => reportStep(c as never, "website_chat_added", c.get("account")),
    titleFrom,
    kit: mailKit,
    mail: (c, m) => sendMail(c.env as Env, m.to, m.subject, m.lines, m.html),
    guides: { max: GUIDES_MAX, longest: GUIDE_MAX, read: readGuide, find: findGuides },
    start: (c, ...a) => startRequest(requestDeps, c as never, ...a),
    write: (c, request, m) => customerWrites(requestDeps, c as never, request, m),
  }),
);
app.route(
  "/",
  customerEmailRoutes({
    rand: rid,
    findVisible,
    manages: (c, p) => manages(c as never, p as never),
    parse: (raw, from) => parseEmail(raw.buffer as ArrayBuffer, from),
    replied: (env, request) => requestReplied(env as Env, request),
  }),
);

export default app;
