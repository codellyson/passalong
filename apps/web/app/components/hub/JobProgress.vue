<!--
  How much of a project is done: the words, and a bar saying the same. Read from its work, never typed.
-->
<script setup lang="ts">
const props = defineProps<{ done: number; work: number }>();
const said = computed(() =>
  props.work ? `${props.done} of ${props.work} done` : "No work in it yet",
);
</script>

<template>
  <span class="flex min-w-0 flex-col gap-2 font-ui text-sm">
    <span class="tabular-nums" :class="work ? 'text-fg' : 'text-muted'">{{ said }}</span>
    <span class="block h-1 w-full overflow-hidden rounded-pill bg-line" aria-hidden="true">
      <span
        class="block h-full rounded-pill bg-fg transition-[width] duration-300 motion-reduce:transition-none"
        :style="{ width: `${work ? (done / work) * 100 : 0}%` }"
      />
    </span>
  </span>
</template>
