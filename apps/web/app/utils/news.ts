import type { Notification } from "~/types/hub";

/**
 * A notification's sentence, taken apart so the page can set the work's title apart from the words
 * around it and quote what was asked under it. The wording stays the server's (`line()` in
 * apps/api/src/notify.ts): a sentence that doesn't hold the title or note is shown as it came.
 */
export function newsParts(n: Pick<Notification, "said" | "title" | "note">) {
  const named = `"${n.title}"`;
  const at = n.title ? n.said.indexOf(named) : -1;
  if (at < 0) return { before: n.said, title: "", after: "", quote: "" };
  let after = n.said.slice(at + named.length);
  let quote = "";
  if (n.note && after.endsWith(`: ${n.note}`)) {
    quote = n.note;
    after = after.slice(0, -(n.note.length + 2));
  }
  return { before: n.said.slice(0, at), title: n.title, after, quote };
}

/** The day it happened, as a person says it: Today, Yesterday, Monday, 18 Nov. */
export function dayName(iso: string, now = Date.now()): string {
  const day = (t: number | string) => new Date(t).setHours(0, 0, 0, 0);
  const ago = Math.round((day(now) - day(iso)) / 864e5);
  if (ago <= 0) return "Today";
  if (ago === 1) return "Yesterday";
  return new Date(iso).toLocaleDateString(
    "en-GB",
    ago < 7 ? { weekday: "long" } : { day: "numeric", month: "short" },
  );
}
