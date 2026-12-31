import type { Ref } from "vue";
import type { Work } from "~/types/hub";

/**
 * The team board: all work in scope, in one column each, the same for everyone who opens it. The
 * column is the server's (`stage` on every row); nothing here
 * re-decides it per viewer, which is what made two teammates see the same work in different places.
 *
 * `q` and `follows` narrow it, as the Work page's search does. `mineOnly` keeps only the cards
 * that are about you — yours, sent to you or a group you are in, or held by you — and `project`
 * only one app's ("none": work in no app) and `job` only one project's, without moving any card to a
 * different column.
 */
export const STAGES = [
  { id: "draft", label: "Draft", hint: "Nothing waiting to be read first." },
  { id: "todo", label: "Ready", hint: "Nothing ready and waiting." },
  { id: "working", label: "In progress", hint: "Nobody is working on anything." },
  { id: "review", label: "In review", hint: "Nothing waiting for review." },
  { id: "done", label: "Done", hint: "Nothing finished yet." },
] as const;
export type Stage = (typeof STAGES)[number]["id"];

/**
 * What a column is called: the team's own name for it, or yours for work in no team, else ours.
 * Work in a team you are not in has ours. Everything in the hub that names a column asks this.
 */
export function useColumnNames() {
  const { data } = useHub();
  return (team: string | null | undefined, id: Stage): string => {
    const me = data.value.me;
    const names = team ? me?.teams.find((t) => t.slug === team)?.columns : me?.columns;
    return names?.[id] || (STAGES.find((s) => s.id === id)?.label ?? "");
  };
}

/**
 * Whose names the board in view has, as useColumnNames takes it: its team's, or "" (yours) for
 * somebody in no team. Across several teams it is a scope no team has, so the names are ours.
 */
export function useBoardTeam() {
  const { data, scope } = useHub();
  return computed(() => (data.value.me?.teams.length ? scope.value : ""));
}

/** A card that is about you. Used as a filter only: it never moves a card. */
export const aboutMe = (g: Work) =>
  g.mine || Boolean(g.for_me) || Boolean(g.held_by?.some((h) => h.you));

export function useWorkLists(
  q: Ref<string>,
  follows: Ref<string>,
  mineOnly?: Ref<boolean>,
  project?: Ref<string>,
  job?: Ref<string>,
) {
  const { data, scope, loading, failed, need } = useHub();
  need("work", "board", "tasks");
  const nameOf = useColumnNames();
  const boardTeam = useBoardTeam();

  /** A failed list cannot be reported as an empty board. The shell offers Try again. */
  const unavailable = computed(() => failed.value.work || failed.value.board);
  const waiting = computed(() => !unavailable.value && (loading.value.work || loading.value.board));

  // An account with nothing in it is not looking at a board. It gets the steps that lead somewhere,
  // but only once the list has arrived empty, or every first load would flash onboarding.
  const first = computed(
    () =>
      Boolean(data.value.me) &&
      !waiting.value &&
      !unavailable.value &&
      data.value.work.length === 0 &&
      data.value.tasks.length === 0,
  );
  const hasTeams = computed(() => Boolean(data.value.me?.teams.length));

  const terms = computed(() => q.value.trim().toLowerCase().split(/\s+/).filter(Boolean));
  const hit = (fields: unknown[]) => {
    if (!terms.value.length) return true;
    const hay = fields.join("\n").toLowerCase();
    return terms.value.every((t) => hay.includes(t));
  };

  /**
   * The list is scoped and the inbox is not. Across all teams, work sent to you from outside your
   * teams is in the inbox and not in the list — the one thing here that must not go missing.
   */
  const work = computed<Work[]>(() => {
    const list = data.value.work;
    return scope.value !== "all"
      ? list
      : [
          ...list,
          ...(data.value.board?.waiting ?? []).filter((g) => !list.some((x) => x.id === g.id)),
        ];
  });

  const matches = (g: Work) => {
    if (follows.value && g.parent !== follows.value) return false;
    if (mineOnly?.value && !aboutMe(g)) return false;
    if (project?.value && (g.project?.id ?? "none") !== project.value) return false;
    if (job?.value && (g.job?.id ?? "none") !== job.value) return false;
    return hit([
      g.title,
      g.summary,
      g.source_context,
      g.from,
      g.from_name,
      g.to,
      g.to_name,
      g.to_group,
      g.team_name,
      g.job?.title,
      g.id,
      ...(g.held_by ?? []).flatMap((h) => [h.name, h.agent]),
      ...(g.tags || []),
      ...(g.stack_assumptions || []),
    ]);
  };

  const columns = computed(() => {
    const shown = work.value.filter(matches);
    return STAGES.map((s) => ({
      ...s,
      label: nameOf(boardTeam.value, s.id),
      cards: shown.filter((g) => (g.stage ?? "todo") === s.id),
    }));
  });

  return { unavailable, waiting, first, hasTeams, columns };
}
