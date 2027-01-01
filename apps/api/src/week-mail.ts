// The week in review as a letter, mailed on Monday, short enough to read in one look: who is still
// waiting, because that can still be put right, and a few of the things that got finished.
import { gotFinished, letter, type Mail, MUTED, type Part } from "./letters.js";
import { big, button, faces, p, panel } from "./mail-html.js";
import { called, headline, standing, weekName } from "./sentences.js";
import type { Week } from "./week.js";

/** Finished things told in full. The rest are counted, with a link. */
export const WEEK_LISTED = 3;

export function weekMail(w: Week, origin: string): Mail {
  const waiting = w.said.filter((m) => m.waits);
  const only = waiting.length === 1 ? waiting[0] : undefined;
  const label = only ? `Answer ${called(only.name) || "them"}` : "Open the inbox";
  const href = `${origin}/hub/inbox${only ? `?id=${only.topic}&who=${only.id}` : ""}`;
  const { names, waiting: still, answered } = standing(w.said);
  const shown = names.filter(Boolean).slice(0, 3);
  const title = still || answered;
  const under = still && answered;
  const customers: Part = title
    ? {
        html: [
          panel(
            faces(shown, names.length - shown.length) +
              big(title) +
              (under ? p(under, MUTED) : "") +
              (still ? button(label, href) : ""),
            Boolean(still),
          ),
        ],
        text: [title, ...(under ? [under] : []), "", ...(still ? [`${label}: ${href}`, ""] : [])],
      }
    : { html: [], text: [] };
  const heading = headline(w, " last week");
  return letter({
    origin,
    heading,
    eyebrow: weekName(w.from, w.to),
    preview: title || w.finished[0]?.said || heading,
    parts: [customers, gotFinished(origin, w.finished, WEEK_LISTED)],
    why: "Sent on Mondays.",
  });
}
