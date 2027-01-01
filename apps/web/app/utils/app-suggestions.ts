/** An app as the name field suggests it: one in use, or one put away that choosing brings back. */
export interface AppSuggestion {
  id: string;
  title: string;
  archived: boolean;
  /** The slug of its team; '' for one of your own. */
  space: string;
}

type Listed = {
  id: string;
  title: string;
  parent_id?: string | null;
  team_slug?: string;
  archived?: string;
};

const MOST = 6;
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

/**
 * The apps whose name has a word starting with what is typed, names that start with it first. One
 * archived inside another archived app is left out: it comes back with that one.
 */
export function appSuggestions(apps: Listed[], typed: string): AppSuggestion[] {
  const q = plain(typed);
  if (!q) return [];
  const away = new Set(apps.filter((a) => a.archived).map((a) => a.id));
  return apps
    .filter((a) => !(a.archived && a.parent_id && away.has(a.parent_id)))
    .map((a) => ({
      a,
      at: ` ${plain(a.title)}`.search(new RegExp(`[^\\p{L}\\p{N}]${literal(q)}`, "u")),
    }))
    .filter((x) => x.at >= 0)
    .sort((x, y) => Number(x.at > 0) - Number(y.at > 0) || x.a.title.localeCompare(y.a.title))
    .slice(0, MOST)
    .map(({ a }) => ({
      id: a.id,
      title: a.title,
      archived: Boolean(a.archived),
      space: a.team_slug ?? "",
    }));
}

const literal = (s: string) => s.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");
