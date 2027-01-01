// A list's search box and filters, kept in the address so Back returns to what was being looked at.

export function useListFilters(names: string[]) {
  const route = useRoute();
  const router = useRouter();
  const read = (name: string) => {
    const v = route.query[name];
    return typeof v === "string" ? v : "";
  };
  const pick = (name: string) => computed(() => read(name));
  function set(next: Record<string, string>) {
    const query = { ...Object.fromEntries(["q", ...names].map((n) => [n, read(n)])), ...next };
    router.replace({ query: Object.fromEntries(Object.entries(query).filter(([, v]) => v)) });
  }
  let typing: ReturnType<typeof setTimeout> | undefined;
  /** For the box's `@input`: waits for a pause, so a word is one search. */
  function search(e: Event) {
    clearTimeout(typing);
    const said = (e.target as HTMLInputElement).value.trim();
    typing = setTimeout(() => set({ q: said }), 250);
  }
  onBeforeUnmount(() => clearTimeout(typing));
  return { q: pick("q"), pick, set, search };
}
