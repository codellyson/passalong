<!--
  A screenshot of the real hub, in the reader's theme. Each width in `at` is its own capture, drawn at
  that many pixels rather than shrunk from a bigger one, so small text stays sharp on an ordinary
  screen as well as a Retina one. `w` is the width the page shows it at: keep the two the same.
-->
<script setup lang="ts">
const props = defineProps<{
  name: string;
  alt: string;
  w: number;
  h: number;
  /** The widths there are files for, in pixels, smallest first. The first is `w` itself. */
  at: number[];
  /** The `sizes` attribute, when a phone shows it at another width. */
  sizes?: string;
  eager?: boolean;
}>();
const file = (theme: string, w: number) => `/media/${props.name}-${theme}-${w}.webp`;
</script>

<template>
  <div class="screen">
    <img
      v-for="t in ['light', 'dark']"
      :key="t"
      :class="`on-${t}`"
      :src="file(t, at[1] ?? w)"
      :srcset="at.map((x) => `${file(t, x)} ${x}w`).join(', ')"
      :sizes="sizes ?? `${w}px`"
      :width="w"
      :height="h"
      :alt="alt"
      :loading="eager ? undefined : 'lazy'"
    />
  </div>
</template>

<style>
/* Unscoped because the theme lives on <html>: the masthead's toggle sets data-theme, which a
   media query alone cannot see. */
.screen {
  overflow: hidden;
  border-radius: 0.75rem;
  background: light-dark(#fff, #191816);
  box-shadow:
    0 0 0 1px var(--line-strong),
    0 24px 48px -32px rgb(0 0 0 / 0.35);
}
.screen img {
  display: block;
  width: 100%;
  height: auto;
}
.screen .on-dark {
  display: none;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) .screen .on-light {
    display: none;
  }
  :root:not([data-theme="light"]) .screen .on-dark {
    display: block;
  }
}
:root[data-theme="dark"] .screen .on-light {
  display: none;
}
:root[data-theme="dark"] .screen .on-dark {
  display: block;
}
</style>
