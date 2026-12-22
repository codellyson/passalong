<!--
  The theme switch: three links, one of them marked as where you are.

  Links rather than a control, because the pages that carry this run no script and never will —
  and because three states need three things to press. Dark is the default; "System" follows the
  reader's device.

  The round trip is a redirect. It costs a navigation, which is the price of a switch that works on
  a page with no JavaScript on it, and it buys something the scripted version cannot have: the
  server knows the answer before it renders, so nothing ever flashes the wrong theme.
-->
<script setup lang="ts">
import { themeOf } from "#shared/theme";

const route = useRoute();
// Read on the server and carried to the browser, as AppThemeToggle does: the cookie is HttpOnly, so
// a browser-side read comes back empty and the links would disagree with the page they were drawn on.
const cookie = useCookie<string | undefined>("theme", { readonly: true });
const theme = useState("theme:choice", () => themeOf(cookie.value));

/** Where to come back to. Always a path, never an origin — see server/routes/theme.get.ts. */
// Without the #section: the server never sees one, so its link would differ from the browser's.
const back = computed(() => encodeURIComponent(route.fullPath.split("#")[0] ?? "/"));

const modes = [
  { to: "dark", label: "Dark" },
  { to: "light", label: "Light" },
  { to: "system", label: "System" },
];
</script>

<template>
  <div class="theme-pick">
    <!-- nofollow: every page links here three times with its own `back`, which is an endless
         supply of redirect URLs to a crawler. robots.txt disallows /theme as well. Kept out of the
         v-for: a comment between v-if and v-else renders on the server and not in the browser,
         which is a hydration mismatch on every page that runs script. -->
    <p class="modes">
      <template v-for="m in modes" :key="m.to">
        <span v-if="theme === m.to" class="here" aria-current="true">{{ m.label }}</span>
        <a v-else :href="`/theme?to=${m.to}&back=${back}`" rel="nofollow">{{ m.label }}</a>
      </template>
    </p>
  </div>
</template>
