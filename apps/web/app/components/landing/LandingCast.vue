<!-- The terminal demo: a text recording played back, so it stays sharp at any size and a visitor can
     select a command off it. The player touches `window` when it is built, so it loads on mount. -->
<script setup lang="ts">
import "asciinema-player/dist/bundle/asciinema-player.css";

const props = defineProps<{ src: string; label: string }>();

const el = ref<HTMLElement | null>(null);
let player: { dispose(): void } | null = null;

onMounted(async () => {
  const { create } = await import("asciinema-player");
  if (!el.value) return;
  player = create(props.src, el.value, {
    fit: "width",
    theme: "passalong",
    idleTimeLimit: 2,
    poster: "npt:0:13",
    terminalFontFamily: "'Geist Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
  });
});
onBeforeUnmount(() => player?.dispose());
</script>

<template>
  <figure class="cast" role="group" :aria-label="label">
    <div ref="el" />
  </figure>
</template>

<style scoped>
.cast {
  margin: 0;
  border-radius: var(--r-3);
  overflow: hidden;
  /* The install line's dark well. The player paints on a canvas that cannot read light-dark(). */
  background: #1d1c1a;
  text-align: left;
}
.cast :deep(.ap-wrapper) {
  background: transparent;
}
</style>

<style>
.asciinema-player-theme-passalong {
  --term-color-foreground: #f4efe9;
  --term-color-background: #1d1c1a;
  --term-color-0: #1d1c1a;
  --term-color-1: #e5735c;
  --term-color-2: #9cc58a;
  --term-color-3: #e8c06d;
  --term-color-4: #8fb3e0;
  --term-color-5: #c9a0dc;
  --term-color-6: #7fc4c0;
  --term-color-7: #d9d3cb;
  --term-color-8: #8a847c;
  --term-color-9: #f08a74;
  --term-color-10: #b3d6a3;
  --term-color-11: #f0d08e;
  --term-color-12: #a9c6ea;
  --term-color-13: #d8b6e6;
  --term-color-14: #9bd4d0;
  --term-color-15: #f4efe9;
}
</style>
