<!--
  Where a code connection's failed builds go (CodeConnect.vue). A failed build names no work, so
  unlike a pull or merge request it has to be told whose board it belongs on.
-->
<script setup lang="ts">
const props = defineProps<{
  /** The team's slug; "" is whoever connected it. */
  team: string;
  name: string;
  /** Connected by the reader, who alone may change this. */
  mine: boolean;
  /** Teams the reader owns. */
  teams: { slug: string; name: string }[];
  busy: boolean;
}>();
defineEmits<{ change: [team: string] }>();

/** A team they no longer own stays listed while it is the one chosen. */
const options = computed(() => {
  const teams = props.teams.map((t) => ({ value: t.slug, label: t.name || t.slug }));
  if (props.team && !teams.some((t) => t.value === props.team))
    teams.unshift({ value: props.team, label: props.name });
  return teams.length ? [{ value: "", label: "Only me" }, ...teams] : [];
});
</script>

<template>
  <div v-if="mine && options.length" class="flex flex-col gap-1">
    <div class="flex flex-wrap items-center gap-2">
      <span>Failed builds go to</span>
      <AppSelect class="w-48 max-md:w-full" label="Failed builds go to" :model-value="team" :options="options" :disabled="busy" @update:model-value="$emit('change', $event)" />
    </div>
    <p class="m-0 text-xs text-muted">
      {{ team ? `${name} sees this connection, and its owners can manage it.` : "Nobody else sees this connection. Pick a team to share it." }}
    </p>
  </div>
  <p v-else-if="team" class="m-0 text-muted">Failed builds go to {{ name }}</p>
</template>
