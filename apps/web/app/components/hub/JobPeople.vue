<!-- Who is on a project's open work: up to four faces, and every name for whoever can't see them. -->
<script setup lang="ts">
import type { Job } from "~/types/job";

const props = defineProps<{ people: Job["people"] }>();
const SHOWN = 4;
const names = computed(() => props.people.map((p) => p.name).join(", "));
</script>

<template>
  <span v-if="people.length" class="flex items-center gap-1 font-ui text-xs text-muted" :title="names">
    <HubFace v-for="p in people.slice(0, SHOWN)" :key="p.id" :name="p.name" />
    <span v-if="people.length > SHOWN" aria-hidden="true">+{{ people.length - SHOWN }}</span>
    <span class="sr-only">{{ names }}</span>
  </span>
  <span v-else class="font-ui text-sm text-muted">Nobody yet</span>
</template>
