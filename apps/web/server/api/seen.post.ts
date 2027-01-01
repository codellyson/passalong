// A page reached without loading it: app/plugins/page-views.client.ts says which. What it says is
// read through the same list as an address (shared/page-views.ts), so nothing else can be passed on.
import { countView } from "../utils/page-view";

export default defineEventHandler(async (event) => {
  // Our own pages only. A browser always says, and another site's page cannot say this.
  if (getRequestHeader(event, "sec-fetch-site") === "same-origin") {
    const body = await readBody<{ page?: unknown } | null>(event).catch(() => null);
    if (typeof body?.page === "string") countView(event, body.page);
  }
  setResponseStatus(event, 204);
  return null;
});
