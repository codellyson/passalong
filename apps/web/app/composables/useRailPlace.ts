// Keeps the hub's menu where it was when a page changes. Each page draws its own HubShell, so the menu
// is a new one scrolled to the top after every click, and a list above what was pressed may have folded
// too. The row that was pressed is put back under the pointer; with none, the menu keeps its scroll.

/** Since the last page. Only the browser writes these, so nothing is shared between people on the server. */
let scrolled = 0;
let pressed: { href: string; top: number } | null = null;

export function useRailPlace(box: Readonly<Ref<HTMLElement | null>>) {
  const route = useRoute();
  const topOf = (row: Element, el: HTMLElement) =>
    row.getBoundingClientRect().top - el.getBoundingClientRect().top;

  function restore() {
    const el = box.value;
    if (!el) return;
    el.scrollTop = scrolled;
    const was = pressed;
    const row =
      was && [...el.querySelectorAll("a")].find((a) => a.getAttribute("href") === was.href);
    if (row) el.scrollTop += topOf(row, el) - was.top;
    scrolled = el.scrollTop;
  }
  // Twice on most clicks: the new menu is drawn, and then the route reaches it and its lists fold. On
  // the same page, as from Requests to Features, only the second happens.
  onMounted(restore);
  watch(() => route.fullPath, restore, { flush: "post" });

  return {
    onScroll() {
      // Not for `restore`'s own: the row it put back still counts until somebody scrolls.
      if (!box.value || box.value.scrollTop === scrolled) return;
      scrolled = box.value.scrollTop;
      pressed = null;
    },
    onPress(e: MouseEvent) {
      if (!box.value) return;
      const row = (e.target as Element).closest("a");
      const href = row?.getAttribute("href");
      // Anything else pressed here folds a list, which moves the rows on purpose.
      pressed = row && href ? { href, top: topOf(row, box.value) } : null;
      scrolled = box.value.scrollTop;
    },
  };
}
