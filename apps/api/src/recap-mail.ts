// The nightly recap as an email: a short evening letter, not a report. It opens with the day in one
// sentence, asks the one thing that needs the reader, then lets customers and finishers speak in their
// own words.
import { andMore, gotFinished, join, letter, type Mail, MUTED, type Part } from "./letters.js";
import { plainMail } from "./mail-copy.js";
import { b, big, button, esc, inkLink, p, panel, quote } from "./mail-html.js";
import type { Recap } from "./recap.js";
import type { Said } from "./requests.js";
import { clip, counted, dayName, headline, listed, sentence } from "./sentences.js";
import { firstSentence } from "./week.js";

/** What the email tells in full. The rest is one line with a link. */
export const RECAP_LISTED = { said: 5, finished: 8 };

/** Of one message. The whole of it is in the hub. */
const QUOTE_MAX = 220;

/** What customers wrote, the first few in their own words and the rest counted. */
function customersSaid(origin: string, said: Said[]): Part {
  const shown = said.filter((m) => m.text).slice(0, RECAP_LISTED.said);
  const more = said.length - shown.length;
  const rest = more ? `${sentence(counted(more, "more message", "more messages"))} came in.` : "";
  return join([
    ...shown.map((m) => {
      const href = `${origin}/hub/inbox?id=${m.topic}&who=${m.id}`;
      const text = clip(m.text, QUOTE_MAX);
      const where = ` on ${m.project}${m.waits ? ", waiting for a reply" : ""}`;
      return {
        html: [quote(text, { href, by: `${m.name ? b(m.name) : "A customer"}${esc(where)}` })],
        text: [`"${text}"`, `${m.name || "A customer"}${where}`, href, ""],
      };
    }),
    andMore(rest, "Read them", `${origin}/hub/inbox`),
  ]);
}

export function recapMail(r: Recap, origin: string): Mail {
  const home = `${origin}/hub`;
  const work = (id: string) => `${origin}/hub/w/${id}`;

  // One question is the thing to answer tonight, so it is asked here. The rest are counted.
  const asking = r.waiting.rows.filter((n) => n.reason === "asking" && n.said);
  const ask = asking[0];
  const question = ask ? firstSentence(plainMail(ask.said)) : "";
  // On a day when nothing else happened, what came in for the reader is the news, so it is named.
  const sent = !r.said.length && !r.finished.length && !ask ? r.waiting.rows[0] : undefined;
  const sentTo = sent?.topic ? `${origin}/hub/requests?id=${sent.topic}` : work(sent?.id ?? "");
  const others = r.waiting.rows.length - asking.length - (sent ? 1 : 0);
  const { replies, decide } = r.waiting;
  const waiting = [
    {
      n: asking.length - 1,
      text: counted(asking.length - 1, "more question", "more questions"),
      href: home,
    },
    {
      n: replies,
      text: `${counted(replies, "customer", "customers")} for a reply`,
      href: `${origin}/hub/inbox`,
    },
    {
      n: decide,
      text: `${counted(decide, "request", "requests")} for a decision`,
      href: `${origin}/hub/requests`,
    },
    {
      n: others,
      text: `${counted(others, "piece", "pieces")} of work for you to look at`,
      href: home,
    },
  ].filter((w) => w.n > 0);
  const also = ask || sent ? "Also waiting" : "Waiting";

  const needsYou = [
    ...(ask
      ? [
          p(
            `<b style="font-weight:600;">${asking.length > 1 ? "A question" : "One question"} for you</b>`,
          ),
          big(question),
          p(`An agent needs the answer to finish ${inkLink(ask.title, work(ask.id))}.`, MUTED),
          button("Answer", work(ask.id)),
        ]
      : []),
    ...(sent ? [big(sent.title), button("Open it", sentTo)] : []),
    ...(waiting.length
      ? [p(`${also}: ${listed(waiting.map((w) => inkLink(w.text, w.href)))}.`)]
      : []),
  ].join("");
  const needs: Part = {
    html: needsYou ? [panel(needsYou, true)] : [],
    text: [
      ...(ask
        ? [
            question,
            `An agent needs the answer to finish "${ask.title}".`,
            `Answer: ${work(ask.id)}`,
            "",
          ]
        : []),
      ...(sent ? [sent.title, `Open it: ${sentTo}`, ""] : []),
      ...(waiting.length
        ? [`${also}:`, ...waiting.flatMap((w) => [`- ${w.text}`, `  ${w.href}`]), ""]
        : []),
    ],
  };
  const said = customersSaid(origin, r.said);
  const heading = headline({ ...r, asked: Boolean(ask) });
  return letter({
    origin,
    heading,
    eyebrow: dayName(r.day),
    preview: question || r.said.find((m) => m.text)?.text || r.finished[0]?.said || heading,
    parts: [
      needs,
      said.html.length
        ? {
            html: [panel(big("What customers said") + said.html.join(""))],
            text: ["What customers said", "", ...said.text],
          }
        : said,
      gotFinished(origin, r.finished, RECAP_LISTED.finished),
    ],
    why: "Sent at 9 pm your time.",
  });
}
