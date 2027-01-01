// Counts a page loaded whole, script or no script, cached or rendered (page-cache.ts answers a hit
// through the same hook). Moving between pages inside the app loads nothing, so the browser says so
// itself: app/plugins/page-views.client.ts, to server/api/seen.post.ts.
import { arrivedFrom, campaignOf } from "#api/posthog";
import { countsViews, countView } from "../utils/page-view";

export default defineNitroPlugin((nitroApp) => {
  // Whether the browser should say anything, read from the binding as plugins/turnstile.ts does.
  nitroApp.hooks.hook("request", (event) => {
    if (countsViews(event)) useRuntimeConfig(event).public.countViews = true;
  });

  nitroApp.hooks.hook("render:response", (response, { event }) => {
    if (event.method !== "GET" || (response.statusCode ?? 200) !== 200) return;
    // A person opening a page, as every current browser marks it: not a frame, not a page fetched
    // ahead in case it is wanted, and not most of the programs that read the web.
    if (getRequestHeader(event, "sec-fetch-dest") !== "document") return;
    if (getRequestHeader(event, "sec-purpose")) return;
    const url = getRequestURL(event);
    countView(event, url.pathname, {
      from: arrivedFrom(getRequestHeader(event, "referer"), url.host),
      campaign: campaignOf(url.searchParams),
    });
  });
});
