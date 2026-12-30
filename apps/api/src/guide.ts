/**
 * Guides in the chat (docs/REQUESTS.md §4c): a project's document as customers read it, and the
 * search over them. The widget (chat.js in apps/web/public) never puts words in as HTML, so a guide
 * is sent as pieces it can draw one by one. Only what is listed here is ever sent: comments and
 * HTML written into a document stay behind.
 */
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

/** Words, or a tag with what is in it. `href` is a web, mail or phone link; `guide` another guide. */
export type Piece =
  | string
  | { t: string; c: Piece[]; href?: string; guide?: string; from?: number };

type Node = {
  type: string;
  value?: string;
  url?: string;
  alt?: string | null;
  depth?: number;
  ordered?: boolean | null;
  start?: number | null;
  checked?: boolean | null;
  spread?: boolean | null;
  identifier?: string;
  children?: Node[];
};

/** The longest document that can be shown as a guide, and how many a project can show. */
export const GUIDE_MAX = 40_000;
export const GUIDES_MAX = 50;

const TAGS: Record<string, string> = {
  paragraph: "p",
  blockquote: "blockquote",
  listItem: "li",
  strong: "strong",
  emphasis: "em",
  delete: "del",
  table: "table",
  tableRow: "tr",
  tableCell: "td",
};
const parser = unified().use(remarkParse).use(remarkGfm);
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** What a link and a document's name share, as docKey in apps/web/app/utils/project-markdown.ts. */
const key = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/\.md$/, "")
    .replace(/[-_\s]+/g, " ")
    .trim();

/** Where a link in a guide may lead. Never the hub or a project's files, which customers can't open. */
function hrefOf(url: string, origin: string): string {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return "";
  }
  if (u.protocol === "mailto:" || u.protocol === "tel:") return u.href;
  if (u.protocol !== "https:" && u.protocol !== "http:") return "";
  return u.origin === origin && /^\/(hub|v1)(\/|$)/.test(u.pathname) ? "" : u.href;
}

const said = (n: Node): string => n.value ?? (n.children ?? []).map(said).join("");

/** A document as the pieces of a guide. `guides` are the project's others, which links may name. */
export function readGuide(
  title: string,
  body: string,
  guides: { id: string; name: string }[],
  origin: string,
): Piece[] {
  const tree = parser.parse(body) as Node;
  const names = new Map(guides.map((g) => [key(g.name), g.id]));
  const defined = new Map<string, string>();
  const define = (n: Node) => {
    if (n.type === "definition") defined.set(n.identifier ?? "", n.url ?? "");
    n.children?.forEach(define);
  };
  define(tree);

  const link = (url: string, c: Piece[]): Piece[] => {
    const href = hrefOf(url, origin);
    if (href) return [{ t: "a", c, href }];
    if (/^([a-z][a-z0-9+.-]*:|[/#?])/i.test(url)) return c;
    let name = url.split("#")[0] ?? "";
    try {
      name = decodeURIComponent(name);
    } catch {}
    const guide = names.get(key(name.replace(/^\.\//, "")));
    return guide ? [{ t: "a", c, guide }] : c;
  };
  const all = (n: Node) => (n.children ?? []).flatMap(draw);
  function draw(n: Node): Piece[] {
    switch (n.type) {
      case "text":
        return n.value ? [n.value] : [];
      case "inlineCode":
        return [{ t: "code", c: [n.value ?? ""] }];
      case "code":
        return [{ t: "pre", c: [n.value ?? ""] }];
      case "break":
        return [{ t: "br", c: [] }];
      case "html":
        return /^<br\s*\/?>$/i.test(n.value ?? "") ? [{ t: "br", c: [] }] : [];
      case "thematicBreak":
        return [{ t: "hr", c: [] }];
      case "heading":
        return [{ t: (n.depth ?? 1) < 3 ? "h4" : "h5", c: all(n) }];
      case "list":
        return n.ordered ? [{ t: "ol", c: all(n), from: n.start ?? 1 }] : [{ t: "ul", c: all(n) }];
      case "link":
        return link(n.url ?? "", all(n));
      case "linkReference":
        return link(defined.get(n.identifier ?? "") ?? "#", all(n));
      // A picture is a link to it, as in the hub: one kept in Passalong opens for the team only.
      case "image":
      case "imageReference": {
        const url = n.type === "image" ? n.url : defined.get(n.identifier ?? "");
        const href = hrefOf(url ?? "", origin);
        return href ? [{ t: "a", c: [n.alt || "Picture"], href }] : [];
      }
      case "definition":
      case "footnoteReference":
        return [];
      case "footnoteDefinition":
        return all(n);
    }
    // A short list's items are lines, not paragraphs with space around them.
    let c =
      n.type === "listItem" && !n.spread
        ? (n.children ?? []).flatMap((x) => (x.type === "paragraph" ? all(x) : draw(x)))
        : all(n);
    if (n.type === "listItem" && typeof n.checked === "boolean")
      c = [n.checked ? "\u2611 " : "\u2610 ", ...c];
    const t = TAGS[n.type];
    // An empty paragraph is what is left of a picture that isn't shown.
    if (t === "p" && !c.some((x) => typeof x !== "string" || x.trim())) return [];
    return t ? [{ t, c }] : c;
  }

  // GitHub's callouts (> [!NOTE]) start with a word for a machine.
  for (const n of tree.children ?? []) {
    const first = n.type === "blockquote" && n.children?.[0]?.children?.[0];
    if (first && first.value)
      first.value = first.value.replace(
        /^\[!(note|tip|important|warning|caution)\]\s*/i,
        (_, w: string) => `${w[0]?.toUpperCase()}${w.slice(1).toLowerCase()}: `,
      );
  }
  // The guide's name is already above it.
  const [first, ...rest] = (tree.children ?? []).filter((n) => n.type !== "html");
  const named = first?.type === "heading" && same(said(first), title);
  return (named ? rest : [first, ...rest]).flatMap((n) => (n ? draw(n) : []));
}

const COMMON = new Set(
  "a an and are be can could did do does for from get have how i in is it long me much my not of on or our take that the this to was we what when where who why will with would you your".split(
    " ",
  ),
);
const wordsIn = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
/** What a search reads: the words on the page, not comments, HTML or where links lead. */
const visible = (body: string) =>
  body
    .replace(/<!--[\s\S]*?(-->|$)/g, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/\]\([^)]*\)/g, "] ");

/**
 * The guides nearest to what was typed, best first. Words match by their first five letters, so
 * "verify" and a half-typed "veri" both find "verification". One in a guide's name
 * counts for more, and one few guides have counts for more. Guides far behind the best are left out.
 * shortcut: words in common, not meaning; as passagesFor in reader.ts.
 */
export function findGuides<T extends { title: string; body: string }>(all: T[], q: string): T[] {
  const typed = [...new Set(wordsIn(q.slice(0, 200)))];
  const telling = typed.filter((w) => !COMMON.has(w));
  const wanted = (telling.length ? telling : typed).map(
    (w) => ` ${w.length > 3 ? w.replace(/s$/, "").slice(0, 5) : w}`,
  );
  const read = all.map((g) => ({
    g,
    name: ` ${wordsIn(g.title).join(" ")}`,
    text: ` ${wordsIn(visible(g.body)).join(" ")}`,
  }));
  const scores = read.map(() => 0);
  for (const w of wanted) {
    const has = read.map((r) => (r.name.includes(w) ? 3 : r.text.includes(w) ? 1 : 0));
    const n = has.filter(Boolean).length;
    has.forEach((h, i) => {
      scores[i]! += h && h * Math.log(1 + all.length / n);
    });
  }
  const best = Math.max(0, ...scores);
  return read
    .map((r, i) => ({ g: r.g, score: scores[i]! }))
    .filter((r) => r.score > 0 && r.score >= best * 0.3)
    .sort((a, b) => b.score - a.score)
    .map((r) => r.g);
}
