<!--
  Where a code connection's failed builds go (CodeConnect.vue). A failed build names no work, so
  unlike a pull or merge request it has to be told whose board it belongs on.
-->
<script setup lang="ts">
const props = defineProps<{
  id: string;
  /** The team's slug; "" is whoever connected it. */
  team: string;
  name: string;
  /** Connected by the reader, who alone may change this. */
  mine: boolean;
  /** Teams the reader owns. */
  teams: { slug: string; name: string }[];
  busy: boolean;
}>();
defineEmits<{ change: [e: Event] }>();

/** A team they no longer own stays listed while it is the one chosen. */
const options = computed(() =>
  !props.team || props.teams.some((t) => t.slug === props.team)
    ? props.teams
    : [{ slug: props.team, name: props.name }, ...props.teams],
);
</script>

<template>
  <div v-if="mine && options.length" class="flex flex-col gap-1">
    <div class="flex flex-wrap items-center gap-2">
      <label :for="`builds-${id}`">Failed builds go to</label>
      <select :id="`builds-${id}`" class="!w-auto" :value="team" :disabled="busy" @change="$emit('change', $event)">
        <option value="">Only me</option>
        <option v-for="t in options" :key="t.slug" :value="t.slug">{{ t.name || t.slug }}</option>
      </select>
    </div>
    <p class="m-0 text-xs text-muted">
      {{ team ? `${name} sees this connection, and its owners can manage it.` : "Nobody else sees this connection. Pick a team to share it." }}
    </p>
  </div>
  <p v-else-if="team" class="m-0 text-muted">Failed builds go to {{ name }}</p>
</template>
