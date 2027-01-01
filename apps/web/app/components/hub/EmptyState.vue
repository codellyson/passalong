<!-- A page or list with nothing in it yet: what goes here, in the middle, and the button that starts it. -->
<script setup lang="ts">
defineProps<{ icon: "project" | "plug"; title: string; hint: string }>();
</script>

<template>
  <div class="flex flex-col items-center gap-4 rounded-3 border border-dashed border-line-strong px-6 py-12 text-center">
    <span class="grid size-11 place-items-center rounded-full bg-surface text-muted" aria-hidden="true"><AppIcon :name="icon" :size="20" /></span>
    <div class="flex max-w-[34rem] flex-col gap-1.5">
      <p class="m-0 text-h3 font-medium">{{ title }}</p>
      <p class="m-0 font-ui text-sm text-pretty text-muted">{{ hint }}</p>
    </div>
    <slot />
  </div>
</template>
