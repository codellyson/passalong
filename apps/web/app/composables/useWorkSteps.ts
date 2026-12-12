import type { Ref } from "vue";

/**
 * The list a work page was opened from, so it can step through it as Linear's issue view does. A
 * click on a work link inside an element marked `data-work-list` (a board column, Needs you, a
 * project's lists) keeps that list's order for the tab. The order is held, like Next's: finishing
 * a work does not shift it under the person working through it.
 */
const KEY = "pl:work-list";
const WORK_HREF = /^\/hub\/w\/([a-z0-9]+)/i;

/** A capture-phase click listener for the hub's shell. */
export function rememberWorkList(e: MouseEvent) {
  const link = (e.target as Element | null)?.closest?.("a[href]");
  const list = link?.closest("[data-work-list]");
  if (!link || !list || !WORK_HREF.test(link.getAttribute("href") || "")) return;
  const ids = [...list.querySelectorAll("a[href]")]
    .map((a) => WORK_HREF.exec(a.getAttribute("href") || "")?.[1])
    .filter((x): x is string => Boolean(x));
  try {
    sessionStorage.setItem(KEY, JSON.stringify([...new Set(ids)]));
  } catch {}
}

export function useWorkSteps(id: Ref<string>) {
  const list = ref<string[]>([]);
  onMounted(() => {
    try {
      list.value = JSON.parse(sessionStorage.getItem(KEY) || "[]");
    } catch {}
  });
  const at = computed(() => list.value.indexOf(id.value));
  /** The work `step` places away in the list, or "" at either end and when this one isn't in it. */
  const near = (step: number) => (at.value < 0 ? "" : (list.value[at.value + step] ?? ""));
  return { list, at, near };
}
