/**
 * The HTML half of transactional mail.
 *
 * Mail is not the web and the constraints are not the web's: no flexbox or grid, no external
 * stylesheet (Gmail keeps `<style>` in the head but several clients do not), no web fonts, and no
 * SVG — so this is tables, inline styles, and a system font stack. Every mail is also sent as
 * plain text, which is the version that always renders; this is the one that looks like the
 * product.
 *
 * Light on purpose, and every colour stated. Gmail on Android inverts a mail it decides is light
 * rather than honouring `prefers-color-scheme`, so a palette that relies on a default background
 * is a palette that arrives as something else. The tokens are the hub's own, written out because
 * a mail cannot read a stylesheet.
 */

const C = {
  bg: "#fbfaf7",
  fg: "#1c1b19",
  muted: "#6b6862",
  line: "#e4e0d8",
  accent: "#b5451b",
  accentFg: "#fffaf7",
  /** The primary key's top stop and edge: the accent mixed 12% toward white and 8% toward black. */
  accentTop: "#be5b36",
  accentEdge: "#a63f19",
  accentSoft: "#f7e7de",
  code: "#f4f2ec",
  /** Behind somebody's own words. */
  said: "#f1ebe1",
  /** Words on the coral: the quieter ones. What matters there is white. */
  onAccent: "#ffece3",
  danger: "#ab2f21",
  warn: "#8a5a08",
  ok: "#3f6b45",
} as const;

const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono',monospace";
/**
 * The newsletter's reading face, as the hub draws writing (Newsreader). Mail loads no web fonts, so
 * it is Newsreader where the reader has it and Georgia, which nearly every reader has, where not.
 */
const SERIF = "Newsreader,Georgia,'Iowan Old Style','Times New Roman',serif";

/** Work titles and proof notes are somebody's typing, and they are going into markup. */
export function esc(s: unknown): string {
  return String(s ?? "").replace(
    /[&<>"']/g,
    (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] as string,
  );
}

/** A paragraph of prose. */
export const p = (html: string, color: string = C.fg) =>
  `<p style="margin:0 0 14px;font:400 15px/1.6 ${SANS};color:${color};">${html}</p>`;

/** Bold, in the body colour: for a name or a title inside a sentence. */
export const b = (text: string) => `<b style="font-weight:600;color:${C.fg};">${esc(text)}</b>`;

/**
 * The one thing to do, drawn as the hub's primary key (`.btn.primary`, DESIGN.md "Buttons are
 * keys"): a fill a shade lighter at the top, an edge a shade darker, a 1px highlight inside the top
 * and a small shadow under it. The hub mixes those in oklab; they are written out here because mail
 * has no color-mix. A client without gradients or shadows (Outlook) gets the flat coral fill and edge.
 */
export const button = (label: string, href: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px;">` +
  `<tr><td bgcolor="${C.accent}" style="border-radius:8px;background-color:${C.accent};` +
  `background-image:linear-gradient(to bottom,${C.accentTop},${C.accent});border:1px solid ${C.accentEdge};` +
  `box-shadow:inset 0 1px 0 rgba(255,255,255,.28),0 1px 2px rgba(0,0,0,.16);">` +
  `<a href="${esc(href)}" style="display:inline-block;padding:12px 20px;border-radius:8px;` +
  `font:500 14px/1 ${SANS};color:#ffffff;text-decoration:none;">${esc(label)}</a>` +
  `</td></tr></table>`;

/**
 * A command to run, with its own label. Selectable text rather than a picture of a terminal:
 * the whole point of it is that somebody copies it.
 */
export const command = (label: string, cmd: string) =>
  `<p style="margin:0 0 6px;font:600 12px/1.4 ${SANS};letter-spacing:.04em;` +
  `text-transform:uppercase;color:${C.muted};">${esc(label)}</p>` +
  `<div style="margin:0 0 16px;padding:10px 12px;border:1px solid ${C.line};border-radius:6px;` +
  `background:${C.code};font:400 14px/1.5 ${MONO};color:${C.fg};word-break:break-all;">` +
  `${esc(cmd)}</div>`;

const lines = (text: string) => esc(text).replace(/\r?\n/g, "<br>");

/**
 * Somebody's own words — a customer's message, a reply — as the message it was, never paraphrased.
 * `by` is the line under it, markup already: who wrote it, where, when.
 */
export const quote = (
  text: string,
  o: { by?: string; href?: string /** In a sand panel. */; needs?: boolean } = {},
) => {
  const fill = o.needs ? "#ffffff" : C.said;
  const words = `font:400 18px/1.5 ${SERIF};color:${C.fg};word-break:break-word;`;
  return (
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 ${o.by ? 6 : 20}px;">` +
    `<tr><td bgcolor="${fill}" style="border-radius:18px 18px 18px 4px;background:${fill};padding:13px 18px;${words}">` +
    (o.href
      ? `<a href="${esc(o.href)}" style="${words}text-decoration:none;">${lines(text)}</a>`
      : lines(text)) +
    `</td></tr></table>` +
    (o.by
      ? `<p style="margin:0 0 22px 4px;font:400 14px/1.5 ${SANS};color:${C.muted};">${o.by}</p>`
      : "")
  );
};

/**
 * An agent's question as it asked it: the first paragraph is the question, set large, and the rest
 * is what led to it, as the markdown the agent wrote (prose).
 */
export function asked(md: string): string {
  const [head = "", ...rest] = md
    .replace(/\r\n?/g, "\n")
    .trim()
    .split(/\n\s*\n/);
  return big(head) + (rest.length ? prose(rest.join("\n\n")) : "");
}

/** One of several answers, each its own link: outlined, so none reads as the one to press. */
export const choice = (label: string, href: string) =>
  `<a href="${esc(href)}" style="display:block;margin:0 0 8px;padding:11px 14px;border:1px solid ${C.line};` +
  `border-radius:8px;background:#ffffff;font:500 15px/1.3 ${SANS};color:${C.fg};text-decoration:none;">${esc(label)}</a>`;

/**
 * A list of work, one row each with a rule between: the title in ink as the link, and a grey line
 * under it. A run of underlined accent links joined by <br> was one wall of colour on a phone.
 */
export const rows = (items: { title: string; href: string; note?: string }[]) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" ` +
  `style="margin:0 0 16px;">` +
  items
    .map(
      (r, i) =>
        `<tr><td style="padding:${i ? 12 : 0}px 0 12px;${i ? `border-top:1px solid ${C.line};` : ""}">` +
        `<a href="${esc(r.href)}" style="font:500 15px/1.4 ${SANS};color:${C.fg};text-decoration:none;">${esc(r.title)}</a>` +
        (r.note
          ? `<div style="margin:2px 0 0;font:400 13px/1.4 ${SANS};color:${C.muted};">${esc(r.note)}</div>`
          : "") +
        `</td></tr>`,
    )
    .join("") +
  `</table>`;

/** What a panel is about, in a few words: a question, who is waiting, a part of the day. */
export const big = (text: string) =>
  `<h2 style="margin:0 0 14px;font:400 24px/1.3 ${SERIF};color:${C.fg};word-break:break-word;">${esc(text)}</h2>`;

/**
 * One panel of a mail, as wide as the coral above and below it. White for what there is to read, and
 * sand for what is waiting on the reader: an agent's question, a customer without a reply.
 */
export const panel = (html: string, needs = false) => {
  const fill = needs ? C.said : "#ffffff";
  return (
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 16px;` +
    `border:1px solid ${needs ? fill : C.line};border-radius:18px;border-collapse:separate;background:${fill};">` +
    // Whatever comes last has its own space under it, so there is less here than at the top.
    `<tr><td bgcolor="${fill}" style="border-radius:18px;padding:24px 24px 9px;">${html}</td></tr></table>`
  );
};

/**
 * Numbers, three to a row, each over what it counts. Plain type with no boxes or pictures, so they read
 * in one look. Sans, because Georgia's figures rise and fall like letters. `warn` is for one somebody should do something about.
 */
export const numbers = (rows: { value: string; label: string; warn?: boolean }[][]) => {
  const cell = (x?: (typeof rows)[number][number]) =>
    `<td width="33%" valign="top" style="padding:0 8px 20px 0;">${
      x
        ? `<div style="font:500 26px/1.2 ${SANS};letter-spacing:-0.4px;white-space:nowrap;color:${x.warn ? C.accent : C.fg};">${esc(x.value)}</div>` +
          `<div style="margin:3px 0 0;font:400 13px/1.4 ${SANS};color:${C.muted};">${esc(x.label)}</div>`
        : ""
    }</td>`;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="table-layout:fixed;">${rows
    .map((row) => `<tr>${[0, 1, 2].map((i) => cell(row[i])).join("")}</tr>`)
    .join("")}</table>`;
};

/** A link that is the sentence itself, in ink. */
export const inkLink = (label: string, href: string, underline = true) =>
  `<a href="${esc(href)}" style="color:${C.fg};text-decoration:${underline ? "underline" : "none"};">${esc(label)}</a>`;

/** A letter or a mark in a filled circle. Hidden from a screen reader: the words beside it say the same. */
const disc = (text: string, size: number, fill: string, ink = "#ffffff") =>
  `<table role="presentation" aria-hidden="true" cellpadding="0" cellspacing="0" border="0"><tr>` +
  `<td width="${size}" height="${size}" align="center" bgcolor="${fill}" style="width:${size}px;height:${size}px;border-radius:${size}px;` +
  `background:${fill};font:600 ${Math.round(size * 0.4)}px/${size}px ${SANS};color:${ink};">${esc(text)}</td></tr></table>`;

/** The people a mail is about, by their initials. A name with no letter or digit in it has none. */
export const faces = (names: string[], more = 0) => {
  const fills = [C.accent, C.ok, C.warn];
  const letters = names
    .map((n) => /[\p{L}\p{N}]/u.exec(n)?.[0].toUpperCase() ?? "")
    .filter(Boolean);
  const all = [
    ...letters.map((x, i) => disc(x, 40, fills[i % fills.length] ?? C.accent)),
    ...(letters.length && more ? [disc(`+${more}`, 40, C.bg, C.muted)] : []),
  ];
  return all.length
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px;"><tr>${all
        .map((x) => `<td style="padding-right:6px;">${x}</td>`)
        .join("")}</tr></table>`
    : "";
};

/** Things that are done, each ticked off. `under` and `foot` are markup. */
export const ticked = (items: { text: string; href: string; under: string }[], foot = "") => {
  const rule = `border-top:1px solid ${C.line};`;
  return (
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:2px 0 0;">` +
    items
      .map(
        (x) =>
          `<tr><td width="24" valign="top" style="${rule}padding:17px 14px 16px 0;">${disc("✓", 24, C.ok)}</td>` +
          `<td valign="top" style="${rule}padding:16px 0;">` +
          `<a href="${esc(x.href)}" style="font:500 16px/1.45 ${SANS};color:${C.fg};text-decoration:none;">${esc(x.text)}</a>` +
          (x.under
            ? `<div style="margin:4px 0 0;font:400 14px/1.5 ${SANS};color:${C.muted};">${x.under}</div>`
            : "") +
          `</td></tr>`,
      )
      .join("") +
    (foot
      ? `<tr><td colspan="2" style="${rule}padding:15px 0 9px;font:500 15px/1.4 ${SANS};">${foot}</td></tr>`
      : "") +
    `</table>`
  );
};

/** Who asked for something that is now done. */
export const asker = (text: string) => `<b style="font-weight:600;color:${C.ok};">${esc(text)}</b>`;

/** Where product news greets its reader by name (admin-hub CONTRACT.md, "Personal greeting"). */
export const FIRST_NAME = "{{first_name}}";

/** The first word of someone's name, or "there" when they gave none. */
export const firstName = (name: unknown) =>
  (typeof name === "string" && name.trim().split(/\s+/)[0]) || "there";

const HR = /^ *(?:-{3,}|\*{3,}|_{3,}) *$/;

/**
 * A little markdown, as mail markup: what product news is written in, from superadmin or the admin
 * hub. Paragraphs, "## " headings, "- " lists, `code`, **bold**, *italic*, [links](https://…) and
 * "---" rules. Everything else is text, and every character of it is escaped before any of those
 * marks are turned into tags, so nothing typed can become markup it was not meant to be. A link is
 * drawn only for http(s); anything else stays words. `first` fills `{{first_name}}`, escaped too.
 */
export function prose(md: string, first?: string): string {
  const inline = (s: string) =>
    esc(s)
      .replace(
        /`([^`\n]+)`/g,
        (_m, c) =>
          `<code style="font:400 14px/1.5 ${MONO};background:${C.code};padding:1px 4px;border-radius:4px;">${c}</code>`,
      )
      .replace(/\*\*(.+?)\*\*/g, `<b style="font-weight:600;color:${C.fg};">$1</b>`)
      .replace(
        /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
        (_m, label, href) =>
          `<a href="${href}" style="color:${C.accent};text-decoration:underline;">${label}</a>`,
      )
      // `_` only between spaces or punctuation, so a snake_case name or a URL is left alone.
      .replace(/(^|[^*\w])\*(?!\s)([^*\n]+?)\*(?!\w)/g, "$1<i>$2</i>")
      .replace(/(^|[\s(])_(?!\s)([^_\n]+?)_(?=[\s.,;:!?)]|$)/g, "$1<i>$2</i>");
  // Read as writing, so in the reading face (SERIF), at a reading size.
  const h2 = (t: string) =>
    `<h2 style="margin:22px 0 8px;font:600 19px/1.3 ${SERIF};color:${C.fg};">${inline(t)}</h2>`;
  const li = (t: string) =>
    `<li style="margin:0 0 6px;font:400 17px/1.6 ${SERIF};color:${C.fg};">${inline(t)}</li>`;
  const para = (html: string) =>
    `<p style="margin:0 0 14px;font:400 17px/1.6 ${SERIF};color:${C.fg};">${html}</p>`;
  const bullet = /^[-*]\s+/;
  const out: string[] = [];
  for (const block of md
    .replace(/\r\n?/g, "\n")
    // A rule is its own block, blank lines around it or not.
    .replace(new RegExp(HR.source, "gm"), "\n\n---\n\n")
    .trim()
    .split(/\n\s*\n/)) {
    const lines = block
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    // A heading with its paragraph or list straight under it, no blank line between, is still one.
    const head = /^#{1,6}\s+(.*)$/.exec(lines[0] ?? "");
    if (head) {
      out.push(h2(head[1] ?? ""));
      lines.shift();
    }
    if (!lines.length) continue;
    if (lines[0] === "---") {
      out.push(`<hr style="margin:22px 0;border:0;border-top:1px solid ${C.line};">`);
      continue;
    }
    if (lines.every((l) => bullet.test(l)))
      out.push(
        `<ul style="margin:0 0 14px;padding:0 0 0 20px;">${lines.map((l) => li(l.replace(bullet, ""))).join("")}</ul>`,
      );
    else out.push(para(lines.map(inline).join("<br>")));
  }
  const html = out.join("");
  return first === undefined ? html : html.replaceAll(FIRST_NAME, esc(first));
}

/** A line in the coral footer: what this is, and why it arrived. Its links are `footLink`. */
export const footnote = (html: string) =>
  `<p style="margin:0 0 8px;font:400 13px/1.6 ${SANS};color:${C.onAccent};">${html}</p>`;

/** A link in the footer, where the accent would be coral on coral. */
export const footLink = (label: string, href: string) =>
  `<a href="${esc(href)}" style="color:#ffffff;text-decoration:underline;">${esc(label)}</a>`;

/** Something you type, inside a sentence. Monospace or it reads as prose and nobody copies it. */
export const mono = (text: string) =>
  `<span style="font:400 14px/1.5 ${MONO};color:${C.fg};white-space:nowrap;">${esc(text)}</span>`;

/** A link inside prose, in the accent. */
export const link = (label: string, href: string) =>
  `<a href="${esc(href)}" style="color:${C.accent};text-decoration:underline;">${esc(label)}</a>`;

/**
 * Where the pictures are served from (apps/web/public). Absolute, because a mail has no page to be
 * relative to.
 *
 * Gmail and Outlook block remote images by default for a sender nobody has replied to, so the
 * wordmark stays beside the mark as text and the `alt` carries the name. With images off the
 * masthead still reads, on flat coral.
 */
const MARK = "/mail-mark.png";
/** Fine specks on nothing, twice the size it is drawn at. Mail has no filter to make grain with. */
const GRAIN = "/mail-grain.png";
const HOME = "https://passalong.dev";

/** The admin hub draws Passalong with these. Its mark stands on white, so it is the coral one. */
export const BRAND = { color: C.accent, logo: `${HOME}/icon-192.png` } as const;

/** The product's coral with grain on it: the top and the bottom of every mail. */
const coral = (home: string) =>
  `bgcolor="${C.accent}" style="border-radius:18px;background-color:${C.accent};` +
  `background-image:url(${esc(home)}${GRAIN});background-size:180px 180px;`;

/**
 * Where these are sent from. Put a street address here when there is one to print: law in several
 * countries wants it on news sent by email.
 */
const ADDRESS = "Abuja, Nigeria";
const SUPPORT = "support@passalong.dev";
/** Each has its white picture in apps/web/public as mail-<id>.png. */
const SOCIAL = [
  { id: "instagram", name: "Instagram", href: "https://www.instagram.com/kreativekorna" },
  { id: "facebook", name: "Facebook", href: "https://www.facebook.com/kreativekorna" },
  {
    id: "youtube",
    name: "YouTube",
    href: "https://www.youtube.com/channel/UCSDBy6eVlRVxBRVmSV7C2dQ",
  },
] as const;

/** The mark and the name, as the top and the bottom both wear them. */
const brand = (home: string) =>
  `<a href="${esc(home)}" style="text-decoration:none;">` +
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>` +
  `<td style="vertical-align:middle;line-height:0;">` +
  `<img src="${esc(home)}${MARK}" width="24" height="24" alt="Passalong" style="display:block;width:24px;height:24px;border:0;"></td>` +
  `<td style="padding-left:9px;vertical-align:middle;font:600 15px/1 ${SANS};color:#ffffff;">Passalong</td>` +
  `</tr></table></a>`;

/**
 * The bottom of every mail: where to go, where else to find us, why this one came, and where from.
 * The pages are public ones, since some of these reach people without an account.
 */
function footer(home: string, why: string[]): string {
  const pages = [
    ["Website", home],
    ["Docs", `${home}/docs`],
    ["Blog", `${home}/blog`],
    ["Get help", `mailto:${SUPPORT}`],
  ] as const;
  const space = (html: string, right: number) =>
    `<span style="display:inline-block;padding:4px ${right}px 4px 0;">${html}</span>`;
  return (
    brand(home) +
    `<p style="margin:10px 0 16px;font:400 14px/1.5 ${SANS};color:${C.onAccent};">Support, product and development on one board.</p>` +
    `<p style="margin:0 0 12px;font:500 14px/1.5 ${SANS};color:#ffffff;">` +
    pages
      .map(([label, href]) =>
        space(
          `<a href="${esc(href)}" style="color:#ffffff;text-decoration:none;">${label}</a>`,
          20,
        ),
      )
      .join("") +
    `</p>` +
    `<p style="margin:0 0 18px;font:400 13px/1.5 ${SANS};color:#ffffff;">` +
    SOCIAL.map((x) =>
      space(
        `<a href="${x.href}" style="color:#ffffff;text-decoration:none;"><img src="${esc(home)}/mail-${x.id}.png" width="20" height="20" alt="${x.name}" style="display:block;width:20px;height:20px;border:0;"></a>`,
        22,
      ),
    ).join("") +
    `</p>` +
    `<div style="padding-top:16px;border-top:1px solid #cf7f5f;">` +
    why.join("") +
    `<p style="margin:0;font:400 12px/1.7 ${SANS};color:${C.onAccent};">` +
    `Passalong, ${ADDRESS}<br>` +
    `${footLink("Privacy", `${home}/privacy`)} and ${footLink("Terms", `${home}/terms`)}</p></div>`
  );
}

/** A heading may be a long piece of work's title, and a phone shows about twenty letters a line at 30px. */
const headingSize = (text: string) => (text.length > 110 ? 20 : text.length > 70 ? 24 : 30);

export interface Layout {
  /** The grey line beside the subject in an inbox list. Written, not inherited from the body. */
  preview: string;
  /** What happened, as a heading. Usually the work's title. */
  heading: string;
  /** One line above the heading: who did it, and where. */
  eyebrow?: string;
  body: string[];
  /** What the body's one panel is: see `panel`. `many` is a body already made of them. */
  panel?: "needs" | "many";
  foot?: string[];
  /** The serving host, for the mark and the masthead link. Both have to be absolute in a mail. */
  origin?: string;
}

/**
 * The one template for every mail Passalong sends as itself: a grainy coral top with who it is from
 * and what happened, the message in panels, and a coral bottom with why it arrived. What a
 * customer is sent is the business's own letter instead (chat.ts `letter`).
 *
 * A client that draws no background image gets flat coral, and one without rounded corners
 * (Outlook on Windows) square ones.
 */
export function shell(o: Layout): string {
  const home = (o.origin || HOME).replace(/\/$/, "");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">
<title>${esc(o.heading)}</title></head>
<body style="margin:0;padding:0;background:${C.bg};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(o.preview)}</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:${C.bg};">
<tr><td align="center" style="padding:16px 12px 32px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:580px;">

<tr><td ${coral(home)}padding:22px 24px 30px;">
  ${brand(home)}
  ${
    o.eyebrow
      ? `<p style="margin:30px 0 0;font:500 14px/1.4 ${SANS};color:${C.onAccent};">${esc(o.eyebrow)}</p>`
      : ""
  }
  <h1 style="margin:${o.eyebrow ? 8 : 30}px 0 0;font:400 ${headingSize(o.heading)}px/1.25 ${SERIF};color:#ffffff;word-break:break-word;">${esc(o.heading)}</h1>
</td></tr>

<tr><td style="padding:16px 0 0;">
  ${o.panel === "many" ? o.body.join("") : panel(o.body.join(""), o.panel === "needs")}
</td></tr>

<tr><td ${coral(home)}padding:24px;">
  ${footer(home, o.foot ?? [])}
</td></tr>

</table></td></tr></table></body></html>`;
}
