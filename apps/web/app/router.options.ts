// On the JSON formatter's own host, the root is the formatter, and superadmin's host holds
// pages/superadmin/ from its root, which no other host has at all. A server rewrite cannot do this:
// the browser's address would still say `/`, and the client router would hydrate the landing page.

import type { RouterConfig } from "nuxt/schema";
import { isJsonHost, isSuperadminHost } from "#api/hosts";

const SUPERADMIN = "/superadmin";

export default {
  routes: (routes) => {
    const { host } = useRequestURL();
    if (isSuperadminHost(host))
      return routes
        .filter((route) => route.path.startsWith(SUPERADMIN))
        .map((route) => ({ ...route, path: route.path.slice(SUPERADMIN.length) || "/" }));
    if (!isJsonHost(host)) return routes.filter((route) => !route.path.startsWith(SUPERADMIN));
    const page = routes.find((route) => route.path === "/json");
    return page ? [{ ...page, path: "/" }] : routes;
  },
} satisfies RouterConfig;
