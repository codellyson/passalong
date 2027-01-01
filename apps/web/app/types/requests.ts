/** What a team's customers ask for, as `/v1/topics` gives it (apps/api/src/requests.ts). */
export type TopicStatus = "received" | "planned" | "started" | "shipped" | "declined";
/** The lists: `received` with its questions, `decide` without. What is being built is one, taken or not. */
export type TopicTab = Exclude<TopicStatus, "started"> | "decide" | "junk" | "reply";
export type TopicKind = "feature" | "bug" | "question";
/** What the list is narrowed to, as the address and `/v1/topics` both say it. */
export type TopicOnly = { kind?: TopicKind };
/** One customer's conversation, apart from the work's status. "" until anyone writes. */
export type RequestState = "" | "open" | "waiting" | "resolved";
export type RequestPriority = "low" | "normal" | "urgent";
/** Links to files the customer's app keeps. */
export type RequestFiles = { url: string; name: string }[];
export interface ThreadView {
  state: RequestState;
  /** When the product emails its customers (customer-email.ts): who, and why it stopped if it did. */
  email: { to: string; stopped: string } | null;
  /** On a website chat: everything the team said up to then went out by email too. "" for none. */
  emailed: string;
  /** On a website chat: whether the customer is writing, and each time it closed, rated or not. What
   * came through the API has only the closes that happened by themselves. */
  typing: boolean;
  closes: { at: string; stars: number; comment: string; quiet: number }[];
  /** Waiting on a customer who hasn't answered: when it closes by itself, and the last reminder, if any. */
  quiet: { closes: string; reminded: string } | null;
  /** Whether a reply can be drafted here. */
  drafts: boolean;
  messages: {
    id: string;
    author: "team" | "requester";
    by: string;
    text: string;
    files: RequestFiles;
    at: string;
  }[];
}

/** A reply to edit and send: the documents it came from, and what they don't say. */
export interface ReplyDraft {
  reply: string;
  from: string[];
  missing: string;
}

/** One of a project's website chats, as `/v1/projects/:id/chats/:chat` gives it (apps/api/src/chat.ts). */
/** One thing a customer can choose in the website chat. See `Row` in apps/api/src/chat.ts. */
export interface ChatRow {
  title: string;
  line: string;
  icon: string;
  does: "chat" | "link";
  type: string;
  hint: string;
  url: string;
}
export interface ChatLook {
  text: "auto" | "white" | "black";
  theme: "light" | "dark" | "auto";
  header: "solid" | "gradient" | "image";
  corners: "rounded" | "square";
  side: "right" | "left";
  who: "team" | "business";
  sound: "on" | "off";
  size: "large" | "medium" | "small";
  label: string;
  logo: string;
  image: string;
  avatar: string;
  rows: ChatRow[];
}
export interface ChatSetup {
  look: ChatLook;
  /** The project's documents customers read in its chats, and the ones they could. */
  guides: { id: string; title: string }[];
  documents: { id: string; name: string }[];
  people: string[];
  /** Whether customers who left are emailed; `confirm` until someone on the team confirms their own address. */
  emails: "on" | "confirm" | "off";
  chat: {
    id: string;
    name: string;
    greeting: string;
    hours: string;
    site: string;
    color: string;
    /** Quiet conversations are followed up and then close by themselves. */
    closes: boolean;
    visited: string;
    signs: boolean;
    /** The link's own part, and the whole of it. '' while it is off. */
    slug: string;
    link: string;
  } | null;
  /** The business's own domain for the chat, or null where that isn't offered. `stopped` is after three days of looking. `target` is what its CNAME names. */
  domain: { name: string; step: "dns" | "certificate" | "live" | "stopped"; target: string } | null;
}

export interface Topic {
  id: string;
  title: string;
  status: TopicStatus;
  reason: string;
  project: { id: string; title: string; color: string };
  team: string;
  /** What it is, from a person, the app or else the reader: feature, bug, question, junk, unsure or "". */
  kind: string;
  why: string;
  /** One it may be the same as. A person joins them, or not. */
  like: { id: string; title: string; customers: number } | null;
  customers: number;
  /** The most urgent of its requests. */
  priority: RequestPriority;
  asked: number;
  first: string;
  latest: string;
  /** A customer wrote last and the team has not answered. */
  waiting: boolean;
  decided: { at: string; by: string } | null;
  work: {
    id: string;
    title: string;
    status: string;
    outcome: string;
    held_by: string[];
    stage: string;
    to: string;
  } | null;
}
export interface TopicRow extends Topic {
  said: string;
  names: string[];
}
export interface TopicList {
  counts: Record<TopicTab, number>;
  /** What waits, by type, whichever of them the list is narrowed to. */
  kinds: Record<TopicKind, number>;
  products: { id: string; title: string; color: string }[];
  topics: TopicRow[];
}
export type InboxTab = "waiting" | "all";
/** Every customer's conversation, as `/v1/inbox` gives it. */
export interface Inbox {
  /** How many wait for a reply, whichever list this is. */
  waiting: number;
  products: { id: string; title: string; color: string }[];
  conversations: {
    id: string;
    topic: string;
    name: string;
    title: string;
    kind: string;
    /** Who wrote last, what, and when. */
    author: "team" | "requester";
    said: string;
    at: string;
    project: { id: string; title: string; color: string };
    /** Came from a website chat, and what customers see that chat called. */
    chat: boolean;
    chat_name: string;
    state: RequestState;
    priority: RequestPriority;
    waiting: boolean;
  }[];
}
export interface TopicWhole extends Topic {
  requests: {
    id: string;
    name: string;
    text: string;
    type: string;
    url: string;
    email: string;
    /** Came from the website chat, where the customer reads the replies. */
    chat: boolean;
    /** What customers see that chat called. "" once the project has none. */
    chat_name: string;
    /** Where a website chat was started from. Each is "" when unknown; `country` is its code. */
    visitor: { city: string; country: string; zone: string; device: string } | null;
    state: RequestState;
    priority: RequestPriority;
    files: RequestFiles;
    messages: number;
    needs_reply: boolean;
    created: string;
  }[];
}
