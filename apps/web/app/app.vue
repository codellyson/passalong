<!--
  The outlet, and the one thing that has to be decided before anything renders: which theme.

  Read from the cookie on the server and stamped on `<html>`, so the page arrives in the theme the
  reader chose rather than repainting into it. `data-theme` sets `color-scheme`, and every colour
  token in styles.css is a `light-dark()` pair that reads it.

  The choice travels to the browser in the payload, not by reading the cookie there: it is HttpOnly,
  so in the browser it reads empty, and on a page that hydrates (the hub) the head was re-rendered
  without the attribute — the switch went through, and the page fell back to the system's theme.
  Same state as AppThemeToggle, so the two never disagree.

  Dark is the default. "System" is the third state: no attribute at all, so the operating system
  decides.
-->
<script setup lang="ts">
import { themeOf } from "#shared/theme";

const cookie = useCookie<string | undefined>("theme", { readonly: true });
const theme = useState("theme:choice", () => themeOf(cookie.value));
useHead({
  htmlAttrs: {
    "data-theme": computed(() => (theme.value === "system" ? undefined : theme.value)),
  },
});
</script>

<template>
  <NuxtPage />
</template>
