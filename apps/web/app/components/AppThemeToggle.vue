<!--
  The theme switch, in reach: one button in the header that steps Dark → Light → System → Dark.

  The footer's AppTheme stays — three labelled links for anyone who wants to see every choice at
  once. This is the same switch for the moment you are in the middle of something and the page is
  too bright: one press, where the page chrome already is, instead of a scroll to the footer.

  Still a link through /theme, not a click handler, so it works on the public pages that run no
  script at all, and the server renders the next page already in the chosen theme — nothing flashes.
  It cycles rather than flipping between two because "System" is a real answer (see AppTheme).

  The icon is where you are now, and the label says where a press takes you.
-->
<script setup lang="ts">
import { type Theme, themeOf } from "#shared/theme";

const route = useRoute();
// Read on the server and carried to the browser in the payload. The cookie is HttpOnly (the server
// stamps the theme during render, nothing else needs it), so a useCookie read in the browser comes
// back empty: on a hydrated page the button said "system" over a page rendered in light.
const cookie = useCookie<string | undefined>("theme", { readonly: true });
const theme = useState("theme:choice", () => themeOf(cookie.value));

const NEXT: Record<Theme, Theme> = { dark: "light", light: "system", system: "dark" };
const ICON = { system: "system", light: "sun", dark: "moon" } as const;

const next = computed(() => NEXT[theme.value]);
const href = computed(
  () => `/theme?to=${next.value}&back=${encodeURIComponent(route.fullPath.split("#")[0] ?? "/")}`,
);
const label = computed(() => `Appearance: ${theme.value}. Switch to ${next.value}`);

/** `row`: a labelled menu item rather than an icon button, for the account menu on a phone. */
defineProps<{ row?: boolean }>();
</script>

<template>
  <!-- nofollow, like AppTheme: every page carries one with its own `back`. -->
  <a v-if="row" class="menu-item" :href="href" rel="nofollow" :aria-label="label">
    <AppIcon :name="ICON[theme]" class="shrink-0 text-muted" />
    <span>Appearance</span>
    <span class="ml-auto text-xs text-muted capitalize">{{ theme }}</span>
  </a>
  <a v-else class="btn icon" :href="href" rel="nofollow" :aria-label="label">
    <AppIcon :name="ICON[theme]" />
  </a>
</template>
