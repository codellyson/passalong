// Which app a hub page is showing, from its address. Links in emails sent before 2026-12-31 say
// `product`, so both are read; only `app` is written.
export function appInQuery(query: Record<string, unknown>): string {
  const id = query.app ?? query.product;
  return typeof id === "string" ? id : "";
}
