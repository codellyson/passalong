<!--
  Where a piece of work stands, as a tinted chip in the board's own words (workStage in
  utils/link-kind.ts): Draft and Archived stone, Ready blue, In progress and In review coral (coral is active
  in the hub), Done green. Colour helps it read at a glance; the word says it.
-->
<script setup lang="ts">
const props = defineProps<{
  work: {
    status: string;
    outcome?: string;
    held_by?: unknown[];
    stage?: string;
    team?: string | null;
  };
}>();
const word = computed(() => workStage(props.work));
const nameOf = useColumnNames();
const shown = computed(() => {
  const own = STAGES.find((s) => s.label === word.value);
  return own ? nameOf(props.work.team, own.id) : word.value;
});
const TONE: Record<string, string> = {
  Draft: "stone",
  Ready: "blue",
  "In progress": "coral",
  "In review": "coral",
  Done: "green",
  Archived: "stone",
};
</script>

<template>
  <span class="tint" :data-tone="TONE[word]">{{ shown }}</span>
</template>
