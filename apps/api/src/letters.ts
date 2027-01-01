// What the nightly recap and the Monday letter share: each part written twice at once, as markup and as
// plain text, so the two halves of a mail cannot say different things.
import { asker, big, esc, footLink, footnote, link, p, panel, shell, ticked } from "./mail-html.js";
import type { Askers } from "./requests.js";
import { askedFor, counted, sentence } from "./sentences.js";
import type { Finished } from "./week.js";

export type Part = { html: string[]; text: string[] };
export type Mail = { subject: string; lines: string[]; html: string };

export const MUTED = "#6b6862";

export const join = (parts: Part[]): Part => ({
  html: parts.flatMap((x) => x.html),
  text: parts.flatMap((x) => x.text),
});

/** What a part left out, and where it is. */
export const andMore = (rest: string, label: string, href: string): Part =>
  rest
    ? { html: [p(`${esc(rest)} ${link(label, href)}`, MUTED)], text: [`${rest} ${href}`, ""] }
    : { html: [], text: [] };

/** Finished work in its finisher's words, ticked off, with who finished it and who had asked. */
export function gotFinished(
  origin: string,
  work: (Finished & { askers: Askers })[],
  max: number,
): Part {
  if (!work.length) return { html: [], text: [] };
  const title = "What got finished";
  const all = work.length > max ? `See all ${counted(work.length, "", "").trim()}` : "";
  const board = `${origin}/hub/work`;
  const items = work.slice(0, max).map((w) => ({
    text: w.said,
    href: `${origin}/hub/w/${w.id}`,
    who: w.by ? `By ${w.by}.` : "",
    asked: w.askers.customers ? askedFor(w.askers) : "",
  }));
  return {
    html: [
      panel(
        big(title) +
          ticked(
            items.map((x) => ({
              ...x,
              under: [esc(x.who), x.asked && asker(x.asked)].filter(Boolean).join(" "),
            })),
            all && link(all, board),
          ),
      ),
    ],
    text: [
      title,
      "",
      ...items.flatMap((x) => [
        x.text,
        ...[[x.who, x.asked].filter(Boolean).join(" ")].filter(Boolean),
        x.href,
        "",
      ]),
      ...(all ? [`${all}: ${board}`, ""] : []),
    ],
  };
}

/** The whole letter: its parts, a quiet last line, and how to stop it. */
export function letter(o: {
  origin: string;
  heading: string;
  eyebrow: string;
  preview: string;
  parts: Part[];
  /** "Sent on Mondays." */
  why: string;
}): Mail {
  const settings = `${o.origin}/hub/settings/notifications`;
  const body = join(o.parts);
  return {
    subject: o.heading.replace(/\.$/, ""),
    html: shell({
      origin: o.origin,
      preview: o.preview,
      eyebrow: o.eyebrow,
      heading: o.heading,
      panel: "many",
      body: body.html,
      foot: [footnote(`${esc(o.why)} ${footLink("Turn it off", settings)}`)],
    }),
    lines: [o.eyebrow, o.heading, "", ...body.text, `${o.why} Turn it off: ${settings}`],
  };
}
