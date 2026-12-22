<!-- A screenshot of the real hub, in the reader's theme. -->
<script setup lang="ts">
defineProps<{ name: string; alt: string; w: number; h: number; eager?: boolean }>();
</script>

<template>
  <div class="screen">
    <img v-for="t in ['light', 'dark']" :key="t" :class="`on-${t}`" :src="`/media/${name}-${t}.webp`" :width="w" :height="h" :alt="alt" :loading="eager ? undefined : 'lazy'" />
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
