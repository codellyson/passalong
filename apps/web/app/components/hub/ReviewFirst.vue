<!--
  A team's switch for reviewing what its agents finish (apps/api/src/claims.ts inReview): on, a
  hand-in stops at In review until a person approves it or its pull request merges.
-->
<script setup lang="ts">
import type { Team } from "~/types/hub";

const props = defineProps<{ team: Team }>();
const { onReviewFirst } = useHub();
const columnName = useColumnNames();
const review = computed(() => columnName(props.team.slug, "review"));
const done = computed(() => columnName(props.team.slug, "done"));
const busy = ref(false);
async function set(on: boolean) {
  busy.value = true;
  await onReviewFirst(props.team.slug, on);
  busy.value = false;
}
</script>

<template>
  <label class="flex items-start gap-2 pt-4 font-ui text-sm">
    <input type="checkbox" class="mt-1" :checked="Boolean(team.review_first)" :disabled="busy" @change="set(($event.target as HTMLInputElement).checked)" />
    <span>
      Finished work waits for review
      <span class="block max-w-[44rem] text-xs text-muted">
        Work an agent finishes stops at {{ review }} until someone in the team approves it or sends it back. A merged pull request still moves it to {{ done }}. When this is off, work with no open pull request goes straight to {{ done }}.
      </span>
    </span>
  </label>
</template>
