// The week in review as a letter, mailed on Monday: how customers were looked after, in numbers, and
// nothing else, so it reads in one look. A week with no such numbers is told by what got finished.
import { gotFinished, letter, type Mail } from "./letters.js";
import { button, numbers, panel } from "./mail-html.js";
import { headline, standing, weekName, weekNumbers } from "./sentences.js";
import type { Week } from "./week.js";

/** Finished things told in full. The rest are counted, with a link. */
export const WEEK_LISTED = 3;

export function weekMail(w: Week, origin: string): Mail {
  const rows = weekNumbers(w);
  const inbox = `${origin}/hub/inbox`;
  const { waiting, answered } = standing(w.said);
  const heading = !rows.length
    ? headline(w, " last week")
    : w.said.length
      ? headline({ ...w, finished: [] }, " last week")
      : "Nobody wrote in last week";
  return letter({
    origin,
    heading,
    eyebrow: weekName(w.from, w.to),
    preview: (rows.length ? waiting || answered : w.finished[0]?.said) || heading,
    parts: [
      rows.length
        ? {
            html: [panel(numbers(rows) + button("Open the inbox", inbox))],
            text: [
              ...rows.flat().map((x) => `${x.label}: ${x.value}`),
              "",
              `Open the inbox: ${inbox}`,
              "",
            ],
          }
        : gotFinished(origin, w.finished, WEEK_LISTED),
    ],
    why: "Sent on Mondays.",
  });
}

/** A made-up week, for superadmin to show and test the letter with: nobody's customers are in it. */
export function sampleWeek(from: string, to: string): Week {
  const said = Array.from({ length: 9 }, (_, i) => ({
    id: `${i}`,
    topic: `${i}`,
    who: `${i}`,
    name: "",
    text: "",
    project: "",
    waits: i < 2,
    answered: i >= 2,
  }));
  const tally = { visits: 839, requests: 4, done: 3, reply: 12, rating: 4.5 };
  return { email: "", from, to, said, tally, finished: [] };
}
