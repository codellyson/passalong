<!-- Where an app has to come first and there is none: why, and the form that adds one in the same place. -->
<script setup lang="ts">
defineProps<{ hint: string }>();
const emit = defineEmits<{ added: [id: string] }>();
const adding = ref(false);
</script>

<template>
  <div v-if="adding" class="rounded-3 border border-dashed border-line-strong px-6 py-12">
    <HubAddApp focus class="mx-auto max-w-sm" @added="emit('added', $event)">
      <button type="button" class="btn" @click="adding = false">Cancel</button>
    </HubAddApp>
  </div>
  <HubEmptyState v-else icon="project" title="Add an app first" :hint="hint">
    <button type="button" class="btn primary" @click="adding = true"><AppIcon name="plus" />Add app</button>
  </HubEmptyState>
</template>
