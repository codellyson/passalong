<!-- How urgent the customer's app said a request is. Normal says nothing. -->
<script setup lang="ts">
defineProps<{ priority?: string }>();
</script>

<template>
  <span
    v-if="priority === 'urgent' || priority === 'low'"
    class="shrink-0 rounded-[0.375rem] border px-1 py-0.5 font-ui text-xs leading-none font-medium tracking-wide"
    :class="priority === 'urgent' ? 'border-danger text-danger' : 'border-line-strong text-muted'"
  >{{ priority === "urgent" ? "Urgent" : "Low" }}</span>
</template>
