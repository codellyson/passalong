// The nightly recap as an email: a short evening letter, not a report. It opens with the day in one
// sentence, asks the one thing that needs the reader, then lets customers and finishers speak in their
// own words. Every sentence here is a template filled with facts; none of it is written by a model.
import { plainMail } from "./mail-copy.js";
import {
  asker,
  b,
  bigger,
  button,
  esc,
  footLink,
  footnote,
  inkLink,
  link,
  p,
  quote,
  shell,
  subhead,
  told,
} from "./mail-html.js";
import { askedFor, clip, counted, dayName, headline, type Recap, sentence } from "./recap.js";
import { firstSentence } from "./week.js";

/** What the email tells in full. The rest is one line with a link. */
export const RECAP_LISTED = { said: 5, finished: 8 };
/** Of one message. The whole of it is in the hub. */
const QUOTE_MAX = 220;
const MUTED = "#6b6862";

type Waiting = { text: string; href: string };

export function recapMail(
  r: Recap,
  origin: string,
): { subject: string; lines: string[]; html: string } {
  const heading = headline(r);
  const day = dayName(r.day);
  const home = `${origin}/hub`;
  const settings = `${origin}/hub/settings/notifications`;
  const work = (id: string) => `${origin}/hub/w/${id}`;

  // One question is the thing to answer tonight, so it is asked here. The rest are counted.
  const asking = r.waiting.rows.filter((n) => n.reason === "asking" && n.said);
  const ask = asking[0];
  const question = ask && firstSentence(plainMail(ask.said));
  // On a day when nothing else happened, what came in for the reader is the news, so it is named.
  const sent = !r.said.length && !r.finished.length && !ask ? r.waiting.rows[0] : undefined;
  const sentTo = sent && (sent.topic ? `${origin}/hub/requests?id=${sent.topic}` : work(sent.id));
  const others = r.waiting.rows.length - asking.length - (sent ? 1 : 0);
  const { replies, decide } = r.waiting;
  const waiting: Waiting[] = [
    ...(asking.length > 1
      ? [{ text: counted(asking.length - 1, "more question", "more questions"), href: home }]
      : []),
    ...(replies
      ? [
          {
            text: `${counted(replies, "customer", "customers")} for a reply`,
            href: `${origin}/hub/inbox`,
          },
        ]
      : []),
    ...(decide
      ? [
          {
            text: `${counted(decide, "request", "requests")} for a decision`,
            href: `${origin}/hub/requests`,
          },
        ]
      : []),
    ...(others
      ? [{ text: `${counted(others, "piece", "pieces")} of work for you to look at`, href: home }]
      : []),
  ];
  const also = ask || sent ? "Also waiting" : "Waiting";

  const quotes = r.said.filter((m) => m.text).slice(0, RECAP_LISTED.said);
  const quiet = r.said.length - quotes.length;
  const rest = quiet ? `${sentence(counted(quiet, "more message", "more messages"))} came in.` : "";
  const finished = r.finished.slice(0, RECAP_LISTED.finished);
  const more = r.finished.length - finished.length;
  const moreDone = more
    ? `${sentence(counted(more, "more thing", "more things"))} got finished.`
    : "";

  const html = shell({
    origin,
    preview: question || quotes[0]?.text || finished[0]?.said || heading,
    eyebrow: day.full,
    heading,
    body: [
      ...(ask
        ? [
            p(
              `<b style="font-weight:600;">${asking.length > 1 ? "A question" : "One question"} for you</b>`,
            ),
            bigger(question ?? ""),
            p(`An agent needs the answer to finish ${inkLink(ask.title, work(ask.id))}.`, MUTED),
            button("Answer", work(ask.id)),
          ]
        : []),
      ...(sent && sentTo ? [bigger(sent.title), button("Open it", sentTo)] : []),
      ...(waiting.length
        ? [p(`${also}: ${listed(waiting.map((w) => inkLink(w.text, w.href)))}.`)]
        : []),
      ...(quotes.length
        ? [
            subhead("What customers said", !ask && !waiting.length),
            ...quotes.map((m) =>
              quote(clip(m.text, QUOTE_MAX), {
                href: `${origin}/hub/inbox?id=${m.topic}&who=${m.id}`,
                by: `${m.name ? b(m.name) : "A customer"} on ${esc(m.project)}${m.waits ? ", waiting for a reply" : ""}`,
              }),
            ),
          ]
        : []),
      ...(rest ? [p(`${esc(rest)} ${link("Read them", `${origin}/hub/inbox`)}`, MUTED)] : []),
      ...(finished.length
        ? [
            subhead("What got finished", !ask && !waiting.length && !r.said.length),
            ...finished.map((w) =>
              told(
                inkLink(w.said, work(w.id), false),
                [
                  w.by ? `Finished by ${esc(w.by)}.` : "",
                  w.askers.customers ? asker(askedFor(w.askers)) : "",
                ]
                  .filter(Boolean)
                  .join(" "),
              ),
            ),
          ]
        : []),
      ...(moreDone ? [p(`${esc(moreDone)} ${link("See them", `${origin}/hub/work`)}`, MUTED)] : []),
      `<div style="padding-top:20px;">${told(`That was ${day.week}. ${link("Open Passalong", home)}`)}</div>`,
    ],
    foot: [footnote(`Sent at 9 pm your time. ${footLink("Turn it off", settings)}`)],
  });

  const lines = [
    day.full,
    heading,
    "",
    ...(ask
      ? [
          question ?? "",
          `An agent needs the answer to finish "${ask.title}".`,
          `Answer: ${work(ask.id)}`,
          "",
        ]
      : []),
    ...(sent ? [sent.title, `Open it: ${sentTo}`, ""] : []),
    ...(waiting.length
      ? [`${also}:`, ...waiting.flatMap((w) => [`- ${w.text}`, `  ${w.href}`]), ""]
      : []),
    ...(quotes.length
      ? [
          "What customers said",
          "",
          ...quotes.flatMap((m) => [
            `"${clip(m.text, QUOTE_MAX)}"`,
            `${m.name || "A customer"} on ${m.project}${m.waits ? ", waiting for a reply" : ""}`,
            `${origin}/hub/inbox?id=${m.topic}&who=${m.id}`,
            "",
          ]),
        ]
      : []),
    ...(rest ? [`${rest} ${origin}/hub/inbox`, ""] : []),
    ...(finished.length
      ? [
          "What got finished",
          "",
          ...finished.flatMap((w) => [
            w.said,
            [w.by ? `Finished by ${w.by}.` : "", w.askers.customers ? askedFor(w.askers) : ""]
              .filter(Boolean)
              .join(" "),
            work(w.id),
            "",
          ]),
        ]
      : []),
    ...(moreDone ? [`${moreDone} ${origin}/hub/work`, ""] : []),
    `That was ${day.week}. Open Passalong: ${home}`,
    "",
    `Sent at 9 pm your time. Turn it off: ${settings}`,
  ];
  return { subject: heading.replace(/\.$/, ""), lines, html };
}

/** "a, b and c", of markup. */
const listed = (xs: string[]) =>
  xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;
