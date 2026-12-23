/**
 * Each kind of news wears its status icon in its status colour (DESIGN.md §11, 2026-11-18): what needs
 * you in warn or danger, finished in ok, and anything else as plain news in ink.
 */
export type Mark = {
  icon: "asking" | "quiet" | "reopen" | "check" | "take" | "inbox" | "bell";
  tone: string;
};
const MARK: Record<string, Mark> = {
  asked: { icon: "asking", tone: "text-warn" },
  blocked: { icon: "asking", tone: "text-danger" },
  stalled: { icon: "quiet", tone: "text-warn" },
  stuck: { icon: "quiet", tone: "text-danger" },
  reopened: { icon: "reopen", tone: "text-danger" },
  passed: { icon: "reopen", tone: "text-warn" },
  untaken: { icon: "inbox", tone: "text-warn" },
  sent_to_you: { icon: "inbox", tone: "text-changed" },
  requested: { icon: "asking", tone: "text-changed" },
  request_reply: { icon: "asking", tone: "text-changed" },
  task_claimed: { icon: "take", tone: "text-changed" },
  task_finished: { icon: "check", tone: "text-ok" },
  child_done: { icon: "check", tone: "text-ok" },
  code_merged: { icon: "check", tone: "text-ok" },
  code_changed: { icon: "check", tone: "text-changed" },
  review_closed: { icon: "reopen", tone: "text-warn" },
  review_waiting: { icon: "quiet", tone: "text-warn" },
  to_review: { icon: "asking", tone: "text-warn" },
  sent_back: { icon: "reopen", tone: "text-warn" },
};
const NEWS: Mark = { icon: "bell", tone: "text-changed" };
export const markOf = (kind: string): Mark => MARK[kind] ?? NEWS;
