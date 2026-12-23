// Projects in the hub's sidebar, and the two small facts every row of the hub shows: a project's
// line colour and how long something has waited.
//
// A project is a top-level project for now (docs/LOOP.md §0). Each owns one line colour, shown as a
// mark wherever the project appears. Coral is not one of them: in the hub coral means active, so a
// project someone coloured coral is drawn stone.

export const TONES = ["amber", "green", "blue", "violet", "teal", "stone"] as const;
export type Tone = (typeof TONES)[number];

/** A project's stored colour as a line colour, or "" when it has none. Older projects stored coral. */
export function storedTone(color?: string | null): Tone | "" {
  if (color === "coral") return "stone";
  return (TONES as readonly string[]).includes(color || "") ? (color as Tone) : "";
}

/** The project's own colour when it has one; otherwise one picked from its id, the same every time. */
export function toneOf(p: { id: string; color?: string | null }): Tone {
  const own = storedTone(p.color);
  if (own) return own;
  let h = 0;
  for (const ch of p.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TONES[h % TONES.length] as Tone;
}

export interface ApiProject {
  id: string;
  title: string;
  color: string;
  /** The repo it is built from; '' for none. */
  repo?: string;
  parent_id: string | null;
  /** The team it belongs to; '' for one of your own. */
  team_slug?: string;
  description?: string;
  updated?: string;
  documents?: number;
  open?: number;
  /** Unread news on its work, or a document someone else saved since you last opened it. */
  changed?: number | boolean;
  /** What changed: the document's name, else the work's title. */
  changed_what?: string;
  /** The last document version saved in it. */
  last_change?: LastChange | null;
  /** When it was archived; only listed with `archived=1`. '' while it is in use. */
  archived?: string;
}

export interface LastChange {
  name: string;
  by: string;
  at: string;
}

export interface SidebarProject {
  id: string;
  title: string;
  /** Its team's slug; '' for one of your own. */
  team: string;
  description: string;
  tone: Tone;
  /** Open work linked anywhere inside it. */
  open: number;
  /** Documents anywhere inside it. */
  documents: number;
  /** The latest change anywhere inside it. */
  updated: string;
  /** The last document version saved anywhere inside it, or null when none was. */
  last: LastChange | null;
  /** Something in it changed since you last looked, and what: '' when nothing. */
  changed: string;
}

/** The top projects, each counting what is linked into it and every project beneath it. */
export function projectsFrom(projects: ApiProject[]): SidebarProject[] {
  const byId = new Map(projects.map((f) => [f.id, f]));
  const rootOf = (f: ApiProject) => {
    let at = f;
    for (let hops = 0; at.parent_id && byId.has(at.parent_id) && hops < 64; hops++)
      at = byId.get(at.parent_id) as ApiProject;
    return at;
  };
  const out = new Map<string, SidebarProject>();
  for (const f of projects) {
    if (f.parent_id && byId.has(f.parent_id)) continue;
    out.set(f.id, {
      id: f.id,
      title: f.title,
      team: f.team_slug || "",
      description: f.description || "",
      tone: toneOf(f),
      open: 0,
      documents: 0,
      updated: "",
      last: null,
      changed: "",
    });
  }
  for (const f of projects) {
    const p = out.get(rootOf(f).id);
    if (!p) continue;
    p.open += Number(f.open || 0);
    p.documents += Number(f.documents || 0);
    if ((f.updated || "") > p.updated) p.updated = f.updated || "";
    if (f.last_change && f.last_change.at > (p.last?.at || "")) p.last = f.last_change;
    if (f.changed && !p.changed) p.changed = f.changed_what || "something";
  }
  return [...out.values()].sort((a, b) => a.title.localeCompare(b.title));
}

/** What the rail's Projects can be narrowed to, or none when they are all in one place. */
export function projectPlaces(
  projects: SidebarProject[],
  teams: { slug: string; name?: string }[],
): { value: string; label: string }[] {
  const places = teams.map((t) => ({ value: t.slug, label: t.name || t.slug }));
  if (projects.some((p) => !p.team)) places.push({ value: "mine", label: "Only me" });
  return places.length > 1 ? [{ value: "all", label: "All teams" }, ...places] : [];
}

/** How long since `iso`, in the one unit that reads at a glance: 12m, 5h, 3d, 6w. */
export function age(iso: string, now = Date.now()): string {
  const ms = Math.max(0, now - Date.parse(iso));
  const m = Math.floor(ms / 60_000);
  if (m < 60) return `${Math.max(m, 1)}m`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 14) return `${d}d`;
  return `${Math.floor(d / 7)}w`;
}

/** What saved a document, as apps/api/src/project.ts says it: a person, an agent, or unknown (""). */
export const viaOf = (client?: string): "person" | "agent" | "" =>
  client === "hub" ? "person" : client === "mcp" || client?.startsWith("cli@") ? "agent" : "";

/** Who did something, said the one way the hub says it: "Brian", or "Brian, an agent". */
export const byLine = (name: string, via?: string) =>
  `${name || "someone"}${via === "agent" ? ", an agent" : ""}`;
