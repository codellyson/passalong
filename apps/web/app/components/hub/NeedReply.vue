<!--
  Reply, opened in place on a Needs you row where an agent is asking: the answer goes to whoever
  holds the work, the same as from its page, and the row leaves on the next load. Opening the work
  to type one line was the only way before (2026-11-10).
-->
<script setup lang="ts">
const props = defineProps<{ id: string }>();
const emit = defineEmits<{ done: [] }>();

const { onReply, refresh } = useHub();
const { toast } = useLive();
const busy = ref(false);
const trouble = ref("");
const text = ref("");

async function send() {
  const body = text.value.trim();
  if (!body || busy.value) return;
  busy.value = true;
  trouble.value = "";
  try {
    await onReply(props.id, body);
    // Said in the corner: the row leaves as soon as the list is read again (as Choices does).
    toast({
      text: "Sent. The agent carries on with it.",
      page: `/hub/w/${props.id}`,
      kind: "task_finished",
    });
    emit("done");
    await refresh(hubKeys.needs);
  } catch (e) {
    trouble.value = e instanceof Error ? e.message : "That didn't send. Try again.";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <form class="flex flex-col gap-2" @submit.prevent="send">
    <!-- The server cuts a reply at 1000 characters; refusing here keeps it whole. -->
    <LazyHubWriter
      v-model="text"
      plain
      autofocus
      class="compact"
      :maxlength="1000"
      label="Your answer"
      placeholder="Your answer"
      @submit="send"
    >
      <template #footer>
        <span class="ml-auto flex items-center gap-2">
          <button class="btn sm" type="button" @click="emit('done')">Cancel</button>
          <button class="btn primary sm" type="submit" :disabled="busy || !text.trim()">{{ busy ? "Sending…" : "Send" }}</button>
        </span>
      </template>
    </LazyHubWriter>
    <p v-if="trouble" role="alert" class="m-0 font-ui text-xs text-danger">{{ trouble }}</p>
  </form>
</template>
