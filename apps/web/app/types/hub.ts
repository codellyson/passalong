// The shapes `/v1/*` returns. Only the fields the hub actually reads — the API sends more, and
// pinning the rest here would just be a second place to keep in step with apps/api.

import type { SetupState } from "~/utils/setup";

export interface Team {
  slug: string;
  name: string;
  role: string;
  /** "free", "team" or "lapsed". A lapsed team is read-only — see apps/api/src/quota.ts. */
  plan: string;
  /** Its own names for the board's columns, by stage; one it hasn't renamed is left out. */
  columns?: ColumnNames;
  /** What its agents finish waits In review for a person. Absent from an older server. */
  review_first?: boolean;
  /** To its owners only, on a Premium plan that won't renew: when it ends, given or cancelled. */
  plan_until?: string;
  /** The plan `plan_until` ends is paid for by invoice, not given. */
  plan_invoiced?: boolean;
  plan_ends?: string;
}

/** Names for the board's columns, by stage; one nobody renamed is left out. */
export type ColumnNames = Partial<Record<"draft" | "todo" | "working" | "review" | "done", string>>;

export interface Me {
  /** Its own, for work in no team. Absent from an older server. */
  columns?: ColumnNames;
  account: string;
  handle: string | null;
  name: string | null;
  email: string | null;
  /** False for an account minted by `passalong login` or an invite: a token, and no way to sign in. */
  has_password: boolean;
  /** Whether the email was proven to reach its owner (migrations/0050). Absent from an older server. */
  email_verified?: boolean;
  work: number;
  /** Only meaningful when `sync` is "free". See apps/api/src/quota.ts. */
  limit: number;
  /** "unlimited" | "free" | "none" — a falsy `limit` cannot tell the first from the last. */
  sync: string;
  /** `work` and `limit` are a Starter team's, counted on the team (quota.ts STARTER_WORK). */
  starter?: boolean;
  /** This account's own subscription: "free", "solo" or "lapsed". `sync` follows from it: a paid
      team covers only the work sent to it, which `work` leaves out (apps/api/src/quota.ts). */
  plan: string;
  /** Set only on a plan that was given rather than bought: when it stops. See apps/api/src/gifts.ts. */
  plan_until?: string;
  /** That plan is paid for by invoice, not given. */
  plan_invoiced?: boolean;
  /** Set on a bought plan that was cancelled: when it stops. It is paid until then. */
  plan_ends?: string;
  /** "" for everybody, "super" for whoever runs Passalong. Opens superadmin, and draws the way to it. */
  role?: string;
  /** Whether this account may make or remove a super — only the deployment's ADMIN_ACCOUNTS may. */
  can_make_supers?: boolean;
  teams: Team[];
  /** Name, else @handle, else @account id — worked out by the API. */
  display?: string;
  /** Where first-run setup got to (apps/api/src/setup.ts). Absent from an older server. */
  setup?: SetupState;
  /** Whether product news is mailed to this account (migrations/0075). Absent from an older server. */
  news_mail?: boolean;
  week_mail?: boolean;
  /** Whose 9 pm the nightly recap is mailed at, like "Africa/Lagos"; "" while it is off. */
  recap_zone?: string;
  /** Settings › Notifications: `group:channel` pairs turned off, and the channels each group reaches. */
  notify_off?: string[];
  notify_cells?: Record<string, string[]>;
}

export interface Pull {
  handle: string | null;
  /** How it arrived: "cli", "link", or the receipt an archive ("web") wrote. */
  via?: string;
  at: string;
}

/** A piece of work, as a list row. */
export interface Work {
  id: string;
  title: string | null;
  /** What it says to a person, a sentence or two. Empty on work from before summaries. */
  summary?: string;
  /** When its proof screenshots are deleted, or "". Only on finished work that has some. */
  proof_expires?: string;
  status: string;
  /** How it reached Done: finished or archived. '' while it is not done. */
  outcome?: "finished" | "archived" | "";
  /** Its hub page, behind sign-in. */
  url: string;
  /** Its public link, only once somebody chose Share; '' while it is private. */
  share_url?: string;
  created: string;
  /** Its last edit or status change. */
  updated?: string;
  pulls: number;
  /** You wrote it. */
  mine: boolean;
  /** Its author, or the owner of its team: may archive, reassign or delete it. */
  manage?: boolean;
  team: string | null;
  to: string | null;
  from: string | null;
  /** Display names worked out by the API: name, else @handle, else @account id. */
  from_name?: string;
  to_name?: string;
  team_name?: string;
  to_group_name?: string;
  source_context: string | null;
  tags: string[];
  stack_assumptions: string[];
  pulled_by?: Pull[];
  /**
   * Addressed to you, by handle or to a group you are in, rather than dropped in the team. Someone
   * addressing you chose you; a team drop chose nobody, and the inbox sorts on the difference.
   */
  for_me?: boolean;
  /** Its column on the team board, worked out by the server the same for everyone. */
  stage?: "draft" | "todo" | "working" | "review" | "done";
  /** Who it is for, as Ready groups it: holders, else who it was sent to (account ids, `#group`). Empty is Anyone. */
  lanes?: string[];
  /** The app it changes, or null. */
  project?: NeedProject | null;
  /** The project it is for, or null (types/job.ts). `finished` is when that ended, '' while open. */
  job?: { id: string; title: string; finished: string } | null;
  /** What changed on it since you last looked; '' when nothing did. */
  changed?: string;
  /** Who holds it. `agent` is empty for a person working it in the browser. */
  held_by?: {
    name: string;
    agent: string;
    you: boolean;
    /** Waiting on a person's answer, gone quiet, a person's own hold, or working. */
    health: "asking" | "person" | "quiet" | "working";
    /** When it was last heard from. */
    since: string;
    /** The holder's last progress note, or "". */
    note?: string;
  }[];
  /** The group inside the team it was handed to, by name. Empty when it went to a person or all. */
  to_group?: string;
  /**
   * The work this came out of — see migrations/0015_lineage.sql. The title is only filled when you
   * can read the parent, so an id with no title is a parent in a team you are not in.
   */
  parent?: string;
  parent_title?: string;
  /** Its address, so "follows X" opens X rather than searching the list already on screen. */
  parent_url?: string;
  /** Work you can read that names this as its parent. */
  children?: number;
  /**
   * What last wrote it: `cli@<version>`, `mcp`, `hub`, `api` or `email` — see migrations/0035.
   * Empty on work last written before that, which is unknown rather than any of them.
   */
  client?: string;
}

/** The board's buckets are defined in SQL. The hub renders them; it never derives them. */
export interface Board {
  waiting: Work[];
  in_flight: Work[];
  landed: Work[];
}

export interface ApiToken {
  id: string;
  name: string;
  created: string;
  last_used: string | null;
}

export interface TeamDetail extends Team {
  work: number;
  /** How many members the plan is paid for. Zero on a free plan, where seats are not the limit. */
  seats?: number;
  /** Work made in a Starter team, counted against its 100 (migration 0104). */
  made?: number;
  /** Paid for through Bachs, so there is a billing page to open. A given plan has none. */
  subscribed?: boolean;
  /** Set when the team's plan was cancelled: when it stops. It is paid until then. */
  plan_ends?: string;
  /** Set when the team's plan was given: when it stops. */
  plan_until?: string;
  members_count?: number;
  /** How many channels are connected. Never their URLs — those are credentials for rooms. */
  channels?: number;
  members: {
    /** The account id, which is the address of a teammate who has not chosen an @name. */
    id?: string;
    handle: string | null;
    name: string | null;
    role: string;
    joined: string;
    display?: string;
    /** Made the team: never demoted or removed. */
    creator?: boolean;
  }[];
}

/** Where a task is. Derived by the server on every read — see apps/api/src/claims.ts. */
export type TaskState = "draft" | "ready" | "blocked" | "claimed" | "stalled" | "review" | "done";

/** One piece of work in the queue, as `GET /v1/tasks` sends it. */
export interface Task {
  id: string;
  title: string;
  /** What it says to a person. Empty on work from before summaries. */
  summary?: string;
  /** The repo an agent has to be in to take it with no id; empty for no repo. */
  target: string;
  state: TaskState;
  created: string;
  /** You wrote it. */
  mine: boolean;
  /** You wrote it or administer its team, so you may manage it. */
  manage?: boolean;
  /** The team it is in, by slug; empty when it is in none. */
  team?: string;
  /** Who it is for: "@handle", "#group", or empty for anyone in the team. */
  to?: string;
  /** Assigned to you, or to a group you are in, so you may pass it on. */
  for_me?: boolean;
  url: string;
  claim: {
    agent: string;
    host: string;
    repo: string;
    worktree: string;
    note: string;
    /** What it is waiting on you to answer, or empty. Derived on the server, never stored. */
    asking?: string;
    /** What it ran and what came back, sent with the hand-in. Empty until it hands in. */
    evidence?: string;
    /** What finishing took, in their words, sent with the hand-in. */
    writeup?: string;
    /** The same evidence against what each piece answers, when the agent sorted it. */
    checks?: { check: string; ran: string; says?: string; ok?: boolean }[];
    pr: string;
    claimed_at: string;
    lease_until: string;
    /** Whose agent has it. A teammate's agent can take your work. */
    by?: { handle: string; name: string; you: boolean };
  } | null;
}

/** One piece of work someone is on right now. See GET /v1/working. */
export interface Working {
  id: string;
  title: string;
  /** What it says to a person. Empty on work from before summaries. */
  summary?: string;
  target: string;
  url: string;
  state: "claimed" | "stalled";
  /** You wrote it, so you can take it back. */
  mine: boolean;
  by: { handle: string; name: string; you: boolean };
  agent: string;
  host: string;
  repo: string;
  worktree: string;
  note: string;
  /** What it is waiting on you to answer, or empty. */
  asking?: string;
  /** What a person wrote that this agent has not been told yet. */
  replies?: number;
  claimed_at: string;
  lease_until: string;
}

export interface HubData {
  me: Me | null;
  work: Work[];
  board: Board | null;
  tokens: ApiToken[];
  team: TeamDetail | null;
  tasks: Task[];
}

/** One line of a piece of work's thread. See GET /v1/work/:id/thread and claims.thread(). */
export interface ThreadItem {
  id: string;
  kind:
    | "taken"
    | "progress"
    | "handed_in"
    | "passed"
    | "released"
    | "reopened"
    | "asked"
    | "replied"
    | "noted"
    // A teammate talking to the team on held work; the agent is never handed it.
    | "said";
  at: string;
  body: string;
  by: {
    name: string;
    handle: string;
    agent: boolean;
    host: string;
    you: boolean;
    /** "github" or "gitlab" when that integration wrote it; absent or '' otherwise. */
    via?: string;
  };
  /** A question's options (claims.ask `choices`): drawn as cards to pick from with a tap. */
  choices?: { label: string; detail: string; picture: string }[];
  /** The agent holding the work has been handed this message. Only while it holds the work. */
  read?: true;
}

/** Whoever holds a piece of work. See GET /v1/work/:id/context. */
export interface ContextClaim {
  state: "claimed" | "stalled" | "review";
  by: { handle: string; name: string };
  /** Held by the account looking at the page. */
  mine?: boolean;
  agent: string;
  host: string;
  repo: string;
  note: string;
  writeup?: string;
  /** A link to the change, when the hand-in named one. */
  pr?: string;
  evidence: string;
  claimed_at: string;
  lease_until: string;
  updated: string;
}

/** Everything around one piece of work, for its page in the hub. No markdown: that stays on the share page. */
export interface WorkContext {
  work: Work;
  /** Its repo, as the queue matches it; '' for no repo. */
  target: string;
  /** Repos this account's work and agents already use, to pick from when marking it Ready. */
  repos: string[];
  /**
   * What the reader may write on it: "message" to whoever holds it, "note" for whoever takes it,
   * "talk" to the team while it is held (a teammate the agent does not answer to), "" for nothing
   * (claims.mayWrite). Absent from an older server, which reads as nothing.
   */
  reply?: "message" | "note" | "talk" | "";
  owner: boolean;
  /** The owner of its team, and not its author: may act on it as if they were. */
  admin?: boolean;
  /** Whether the reader follows it; "auto" for the people it is about, who hear its news anyway. */
  follow?: "auto" | "on" | "off";
  claims: ContextClaim[];
  /** Pull and merge requests that named it, newest first (code.ts). Absent from an older server. */
  code?: {
    url: string;
    provider: "github" | "gitlab";
    repo: string;
    number: number;
    title: string;
    state: "open" | "merged" | "closed";
    /** Its merge finishes the work; false when it only refers to it. */
    closes: boolean;
    /** Whether a GitHub or GitLab connection reports it. */
    connected?: boolean;
    /** All its workflows or pipelines as one: '' before any reported. */
    checks?: "" | "running" | "passing" | "failing";
  }[];
  /** The branch name that links a change to it: `pl-<id>-…`. */
  branch?: string;
  /** What it was finished with, newest first: each hand-in is kept as one (`complete()` in claims.ts). */
  proofs: {
    ok: boolean;
    by: { handle: string; name: string };
    /** Finished by you: said as "You". */
    mine?: boolean;
    /** Handed in by an agent, which works as its person's account: said as "Your agent". */
    agent?: boolean;
    note: string;
    detail: string;
    /** What finishing took, in the finisher's words. */
    writeup: string;
    /** A web link to the change (pull request, commit, branch), or "" (migration 0080). */
    pr?: string;
    at: string;
  }[];
  parent: Work | null;
  children: Work[];
  blocked_by: Work[];
  blocks: Work[];
  /** The projects holding it that the reader can open. */
  projects: { id: string; title: string; color: string }[];
}

/** A project as `/v1/needs` names it: the top project a piece of work is linked into. */
export interface NeedProject {
  id: string;
  title: string;
  color: string;
}

/** One row of Needs you. See apps/api/src/needs.ts for the rank. */
export interface NeedRow {
  id: string;
  title: string;
  summary: string;
  reason: "asking" | "review" | "ship" | "stuck" | "untaken" | "came_back";
  with: string;
  since: string;
  said: string;
  /** A question's options, to pick from right on the row (apps/api/src/needs.ts). */
  choices?: { label: string; detail: string; picture: string }[];
  /** Only on `ship`: the request to mark shipped. */
  topic?: string;
  project: NeedProject | null;
  /** What changed since you last looked; '' when nothing did. */
  changed: string;
}

export interface Needs {
  rows: NeedRow[];
  closed: {
    id: string;
    title: string;
    summary: string;
    by: string;
    at: string;
    project: NeedProject | null;
    changed: string;
  }[];
  unread: number;
}

/** A linked pull or merge request as its hover card shows it (`GET /v1/code/change`). */
export interface CodeChangeCard {
  change: {
    url: string;
    provider: "github" | "gitlab";
    repo: string;
    number: number;
    title: string;
    state: "open" | "merged" | "closed";
    draft: boolean;
    who: string;
    opened: string;
    updated: string;
    checks: "" | "running" | "passing" | "failing";
    size?: { additions: number; deletions: number; files: number };
  };
  /** Work it is linked to that this reader may open. */
  work: { id: string; title: string; status: string; closes: boolean }[];
}

/** One thing that happened, addressed to you (`GET /v1/notifications`). */
export interface Notification {
  id: number;
  kind: string;
  /** The work it is about; '' for news about a team, a plan or the account. */
  work: string;
  /** The hub page it opens, '' when there is none. */
  page: string;
  /** The title of what it is about, '' when there is none or it has been deleted. */
  title: string;
  at: string;
  read: boolean;
  /** Who did it, as a person reads them; '' when nobody did, or it was your own agent. */
  actor_name: string;
  /** What happened, in the server's sentence, and what to do next ('' when nothing). */
  said: string;
  next: string;
  /** What was asked or given as the reason, also at the end of `said`. */
  note: string;
  project: { id: string; title: string; color: string } | null;
}
export interface Notifications {
  notifications: Notification[];
  unread: number;
}
