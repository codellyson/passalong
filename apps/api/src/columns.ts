/** The board's columns by stage, under the names they have until somebody renames them. */
export const COLUMNS = {
  draft: "Draft",
  todo: "Ready",
  working: "In progress",
  review: "In review",
  done: "Done",
} as const;
export const COLUMN_NAME_MAX = 24;

export type ColumnNames = Partial<Record<keyof typeof COLUMNS, string>>;

/** A team's or an account's `columns` as stored. */
export function columnsOf(raw: string | undefined): ColumnNames {
  try {
    return (JSON.parse(raw || "{}") as ColumnNames | null) ?? {};
  } catch {
    return {};
  }
}

/**
 * What to change of a team's names, as a JSON merge patch: null gives a column its own name back,
 * which is what an empty name or that name asks for. Or, as a string, why it can't be saved.
 */
export function columnPatch(
  body: unknown,
  had: ColumnNames,
): Record<string, string | null> | string {
  if (!body || typeof body !== "object" || Array.isArray(body) || !Object.keys(body).length)
    return "There was nothing to save. Change a column's name first.";
  const patch: Record<string, string | null> = {};
  for (const [stage, given] of Object.entries(body)) {
    if (!Object.hasOwn(COLUMNS, stage))
      return `There is no "${stage}" column. They are ${Object.keys(COLUMNS).join(", ")}.`;
    if (typeof given !== "string") return "A column's name is words.";
    const name = given.replace(/\s+/g, " ").trim();
    if (name.length > COLUMN_NAME_MAX)
      return `Keep a column's name to ${COLUMN_NAME_MAX} characters.`;
    patch[stage] = name && name !== COLUMNS[stage as keyof typeof COLUMNS] ? name : null;
  }
  const seen = new Set<string>();
  for (const [stage, own] of Object.entries(COLUMNS)) {
    const name = (stage in patch ? patch[stage] : had[stage as keyof typeof COLUMNS]) || own;
    if (seen.has(name.toLowerCase()))
      return `Two columns can't both be "${name}". Give one another name.`;
    seen.add(name.toLowerCase());
  }
  return patch;
}
