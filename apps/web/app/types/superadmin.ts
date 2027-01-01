/** What superadmin reads (apps/api/src/admin-overview.ts and admin-users.ts). */
export interface Overview {
  accounts: number;
  joined: number;
  joined_before: number;
  active: number;
  paying: number;
  given: number;
  suspended: number;
  chats: number;
  requests: number;
  finished: number;
  signups: { day: string; n: number }[];
  mail_paused: boolean;
  mail_stopped: number;
}

export interface Account {
  id: string;
  email: string | null;
  name: string | null;
  status: "active" | "suspended";
  created_at: string;
  last_seen_at: string | null;
  /** `guides` is the admin hub contract's key for how much work someone made. */
  fields: { plan: string; guides: number; email_verified: boolean; news: boolean };
}

export interface AccountPage {
  user: Account;
  /** Runs Passalong, so it can't be suspended, signed out or deleted from here. */
  admin: boolean;
  suspension: { reason: string; by: string; at: string } | null;
  sections: { title: string; columns: string[]; rows: string[][] }[];
}

/** Whether this sign-in has given the code from an authenticator app (second-factor.ts). */
export interface SecondFactor {
  ready: boolean;
  passed: boolean;
  until: string;
  recovery: number;
}

/** What the three lists in apps/api/src/admin-lists.ts answer. */
export interface Subscriptions {
  subscriptions: {
    kind: "account" | "team";
    id: string;
    name: string;
    account_id: string;
    email: string;
    plan: string;
    state: "paying" | "ending" | "ended";
    since: string;
    ends: string;
    seats: number;
    members: number;
    /** Paid by invoice: it stops on `ends` unless it's set again. */
    invoiced: 0 | 1;
  }[];
  next_cursor: string | null;
  counts: { paying: number; ending: number; ended: number; premium: number; solo: number };
  mode: "test" | "live" | "unset";
}

export interface TeamList {
  teams: {
    id: string;
    name: string;
    slug: string;
    plan: string;
    created: string;
    members: number;
    apps: number;
    work: number;
    account_id: string;
    owner: string;
  }[];
  next_cursor: string | null;
  total: number;
}

export interface AdminEvents {
  events: {
    id: number;
    at: string;
    by: string;
    did: string;
    to: string;
    account_id: string;
    detail: string;
  }[];
  next_cursor: string | null;
}

/** How businesses use support (apps/api/src/admin-analytics.ts). */
export type { Analytics, Business, Look, Numbers } from "#api/admin-analytics";
