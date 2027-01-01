// Says a page was seen, when nothing was loaded for the server to notice by itself
// (server/plugins/page-views.ts). Only the page's pattern leaves the browser, and only for our own
// server. Off, and silent, unless the deployment counts visits.
import { pageOf } from "#shared/page-views";

export function useSeen() {
  const on = Boolean(useRuntimeConfig().public.countViews);
  return (address: string) => {
    const page = pageOf(address);
    if (!on || !page) return;
    fetch("/api/seen", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ page }),
      keepalive: true,
    }).catch(() => {});
  };
}
