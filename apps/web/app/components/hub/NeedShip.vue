<!--
  Shipped, pressed where finished work waits on it (Needs you, Home, Next): the customers who asked
  hear, and the row leaves on the next load.
-->
<script setup lang="ts">
const props = defineProps<{ topic: string }>();

const { api, refresh } = useHub();
const { toast } = useLive();
const busy = ref(false);

async function ship() {
  if (busy.value) return;
  busy.value = true;
  const page = `/hub/requests?id=${props.topic}`;
  try {
    await api(`/v1/topics/${props.topic}/shipped`, { method: "POST" });
    toast({ text: "Marked as shipped.", page, kind: "task_finished" });
  } catch (e) {
    // Somebody else may have pressed it first: the list is read again either way.
    toast({ text: (e as Error).message, page, kind: "blocked" });
  } finally {
    await refresh(hubKeys.needs, hubKeys.topics);
    busy.value = false;
  }
}
</script>

<template>
  <button type="button" :disabled="busy" @click="ship">{{ busy ? "Sending…" : "Shipped" }}</button>
</template>
