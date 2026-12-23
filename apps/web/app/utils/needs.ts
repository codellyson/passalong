import type { NeedRow } from "~/types/hub";

/**
 * Each reason's one act, done where the row is (2026-11-10): an agent asking gets Reply, opened in
 * place; work sent to you that nobody took gets I'll do this, which takes it and opens it. Finished
 * work waiting for review, a hold gone quiet and work that came back need reading first, so they open the work.
 */
export const NEED_VERB: Record<NeedRow["reason"], string> = {
  asking: "Reply",
  review: "Review",
  stuck: "Open",
  untaken: "I'll do this",
  came_back: "Open",
};

/** Each reason's name, as Home's Next and Needs you's groups say it. */
export const NEED_GROUP: Record<NeedRow["reason"], string> = {
  asking: "Agents asking",
  review: "Waiting for review",
  stuck: "Went quiet",
  untaken: "Nobody took it",
  came_back: "Came back to you",
};

const plainWords = (t: string) =>
  t
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** The line under a title: what was said, or the summary unless it only restates the title. */
export function needSecondLine(r: NeedRow): string {
  if (r.said) return r.reason === "asking" ? questionOf(r.said) : r.said;
  const s = plainWords(r.summary);
  const t = plainWords(r.title);
  return !s || s.includes(t) || t.includes(s) ? "" : r.summary;
}

export const needWith = (r: NeedRow) => r.with || "Nobody";
