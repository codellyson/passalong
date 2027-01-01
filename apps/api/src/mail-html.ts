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
  card: "#ffffff",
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

/** Somebody's own words — a question, a reply. Set apart in a grey well, never paraphrased. */
export const quote = (text: string) =>
  `<div style="margin:0 0 16px;padding:12px 14px;border-radius:8px;background:${C.code};` +
  `font:400 15px/1.6 ${SANS};color:${C.fg};white-space:pre-wrap;">${esc(text)}</div>`;

/**
 * An agent's question as it asked it: the first paragraph is the question, set bold, and the rest
 * is what led to it, as the markdown the agent wrote (prose).
 */
export function asked(md: string): string {
  const [head = "", ...rest] = md
    .replace(/\r\n?/g, "\n")
    .trim()
    .split(/\n\s*\n/);
  return (
    `<div style="margin:0 0 16px;padding:14px 16px;border-radius:8px;background:${C.code};">` +
    `<p style="margin:0 0 ${rest.length ? 12 : 0}px;font:600 16px/1.5 ${SANS};color:${C.fg};">${esc(head)}</p>` +
    (rest.length ? prose(rest.join("\n\n")) : "") +
    "</div>"
  );
}

/** One of several answers, each its own link: outlined, so none reads as the one to press. */
export const choice = (label: string, href: string) =>
  `<a href="${esc(href)}" style="display:block;margin:0 0 8px;padding:11px 14px;border:1px solid ${C.line};` +
  `border-radius:8px;font:500 15px/1.3 ${SANS};color:${C.fg};text-decoration:none;">${esc(label)}</a>`;

/**
 * A list of work, one row each with a rule between: the title in ink as the link, and a grey line
 * under it. A run of underlined accent links joined by <br> was one wall of colour on a phone.
 */
export const rows = (items: { title: string; href: string; note?: string }[]) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" ` +
  `style="margin:0 0 16px;border-top:1px solid ${C.line};">` +
  items
    .map(
      (r) =>
        `<tr><td style="padding:12px 0;border-bottom:1px solid ${C.line};">` +
        `<a href="${esc(r.href)}" style="font:500 15px/1.4 ${SANS};color:${C.fg};text-decoration:none;">${esc(r.title)}</a>` +
        (r.note
          ? `<div style="margin:2px 0 0;font:400 13px/1.4 ${SANS};color:${C.muted};">${esc(r.note)}</div>`
          : "") +
        `</td></tr>`,
    )
    .join("") +
  `</table>`;

/** A section's name inside the card: a project in the week's mail. */
export const subhead = (text: string) =>
  `<p style="margin:20px 0 6px;font:600 16px/1.4 ${SANS};color:${C.fg};">${esc(text)}</p>`;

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

/** The quiet line under everything: what this is, and why it arrived. */
export const footnote = (html: string) =>
  `<p style="margin:0 0 8px;font:400 13px/1.6 ${SANS};color:${C.muted};">${html}</p>`;

/** Something you type, inside a sentence. Monospace or it reads as prose and nobody copies it. */
export const mono = (text: string) =>
  `<span style="font:400 14px/1.5 ${MONO};color:${C.fg};white-space:nowrap;">${esc(text)}</span>`;

/** A link inside prose, in the accent. */
export const link = (label: string, href: string) =>
  `<a href="${esc(href)}" style="color:${C.accent};text-decoration:underline;">${esc(label)}</a>`;

/**
 * Where the mark is served from. Absolute, because a mail has no page to be relative to.
 *
 * Gmail and Outlook block remote images by default for a sender nobody has replied to, so the
 * wordmark stays beside it as text and the `alt` carries the name. With images off the masthead
 * still reads; with them on it is the product's own mark rather than a coloured rectangle.
 */
const MARK = "/icon-192.png";
const HOME = "https://passalong.dev";

/** The admin hub draws Passalong with these, so its preview and the sent mail match. */
export const BRAND = { color: C.accent, logo: `${HOME}${MARK}` } as const;

export interface Layout {
  /** The grey line beside the subject in an inbox list. Written, not inherited from the body. */
  preview: string;
  /** What happened, as a heading. Usually the work's title. */
  heading: string;
  /** One line above the heading: who did it, and where. */
  eyebrow?: string;
  body: string[];
  foot?: string[];
  /** The serving host, for the mark and the masthead link. Both have to be absolute in a mail. */
  origin?: string;
}

/**
 * The shell every mail is poured into: a masthead, one card, a footer.
 *
 * The card is a plain ruled sheet. It wore a coloured stripe down its left edge until the hub
 * dropped the bar from its rows (2026-11-18, the author's call: edges on cards looked bad); the
 * grey line above the heading says who did what instead.
 */
export function shell(o: Layout): string {
  const home = (o.origin || HOME).replace(/\/$/, "");
  const body = o.body.join("");
  const foot = (o.foot ?? []).join("");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">
<title>${esc(o.heading)}</title></head>
<body style="margin:0;padding:0;background:${C.bg};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(o.preview)}</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:${C.bg};">
<tr><td align="center" style="padding:28px 16px 40px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:560px;">

<tr><td style="padding:0 0 16px;">
  <a href="${esc(home)}" style="text-decoration:none;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
    <td style="vertical-align:middle;line-height:0;">
      <img src="${esc(home)}${MARK}" width="26" height="26" alt="Passalong"
           style="display:block;width:26px;height:26px;border:0;border-radius:6px;">
    </td>
    <td style="padding-left:9px;vertical-align:middle;font:700 13px/1 ${SANS};letter-spacing:.14em;text-transform:uppercase;color:${C.fg};">Passalong</td>
  </tr></table></a>
</td></tr>

<tr><td>
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"
         style="background:${C.card};border:1px solid ${C.line};border-radius:12px;">
  <tr>
    <td style="padding:24px 20px 20px;">
      ${
        o.eyebrow
          ? `<p style="margin:0 0 4px;font:500 13px/1.4 ${SANS};color:${C.muted};">${esc(o.eyebrow)}</p>`
          : ""
      }
      <h1 style="margin:0 0 14px;font:600 20px/1.3 ${SANS};color:${C.fg};">${esc(o.heading)}</h1>
      ${body}
    </td>
  </tr></table>
</td></tr>

<tr><td style="padding:20px 4px 0;">
  ${foot}
  <p style="margin:0;font:400 13px/1.6 ${SANS};color:${C.muted};">
    Passalong keeps a team's work and what it knows, for people and their agents.
  </p>
</td></tr>

</table></td></tr></table></body></html>`;
}
