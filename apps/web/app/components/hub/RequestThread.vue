<!--
  The conversation with one customer on their request (docs/REQUESTS.md §0): what they wrote from
  the team's app, and the team's replies, which the app is sent as `request.message`. Its state is
  this customer's alone; the work's status belongs to the topic above it.
-->
<script setup lang="ts">
import { useQuery, useQueryClient } from "@tanstack/vue-query";
import type { RequestState, ThreadView } from "~/types/requests";
import { age } from "~/utils/projects";

const props = defineProps<{
  topic: string;
  request: {
    id: string;
    name: string;
    state: RequestState;
    messages: number;
    needs_reply: boolean;
  };
}>();
const { api, json, ready } = useHub();
const queryClient = useQueryClient();

const base = computed(() => `/v1/topics/${props.topic}/requests/${props.request.id}`);
const open = ref(props.request.needs_reply);
const threadQ = useQuery({
  queryKey: computed(() => ["request-thread", props.request.id]),
  queryFn: () => api<ThreadView>(`${base.value}/messages`),
  enabled: computed(() => ready.value && open.value),
});
const thread = computed(() => threadQ.data.value);
const state = computed(() => thread.value?.state ?? props.request.state);

const text = ref("");
const busy = ref<"" | RequestState>("");
const trouble = ref("");
watch(
  () => props.request.id,
  () => {
    text.value = trouble.value = busy.value = "";
    open.value = props.request.needs_reply;
  },
);

const LABEL: Record<RequestState, string> = {
  "": "",
  open: "Open",
  waiting: "Waiting on customer",
  resolved: "Resolved",
};
/** The customer wrote last and is waiting on the team. */
const waitingOnUs = computed(() =>
  thread.value
    ? state.value === "open" && thread.value.messages.at(-1)?.author === "requester"
    : props.request.needs_reply,
);
const label = computed(() => (waitingOnUs.value ? "Needs reply" : LABEL[state.value]));

/** A reply with the state it leaves, or only the state when nothing is written. */
async function send(next: Exclude<RequestState, "">) {
  if (busy.value) return;
  const words = text.value.trim();
  if (!words && next === "open") return;
  busy.value = next;
  trouble.value = "";
  try {
    const got = words
      ? await api<ThreadView>(`${base.value}/messages`, json("POST", { text: words, state: next }))
      : await api<ThreadView>(base.value, json("PATCH", { state: next }));
    if (got) queryClient.setQueryData(["request-thread", props.request.id], got);
    text.value = "";
    void queryClient.invalidateQueries({ queryKey: hubKeys.topic(props.topic) });
    void queryClient.invalidateQueries({ queryKey: hubKeys.topics });
  } catch (e) {
    trouble.value = (e as Error).message;
  } finally {
    busy.value = "";
  }
}
</script>

<template>
  <div class="mt-3 font-ui text-sm">
    <p class="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-muted">
      <span
        v-if="label"
        class="rounded-[0.375rem] border px-1.5 py-0.5 text-xs leading-none font-medium"
        :class="label === 'Needs reply' ? 'border-fg text-fg' : 'border-line-strong text-muted'"
      >{{ label }}</span>
      <button
        type="button"
        class="cursor-pointer border-0 bg-transparent p-0 font-ui text-sm text-muted underline decoration-line-strong underline-offset-4 hover:text-fg"
        :aria-expanded="open"
        @click="open = !open"
      >{{ open ? "Hide conversation" : request.messages ? `Conversation · ${request.messages}` : "Reply" }}</button>
    </p>

    <div v-if="open" class="mt-3 flex flex-col gap-3 rounded-3 bg-bg p-3">
      <p v-if="threadQ.isError.value" role="alert" class="m-0 text-danger">{{ threadQ.error.value?.message }}</p>
      <p v-else-if="!thread" class="m-0 text-muted">Loading…</p>
      <ol v-else-if="thread.messages.length" class="m-0 flex list-none flex-col gap-3 p-0">
        <li
          v-for="m in thread.messages"
          :key="m.id"
          class="flex flex-col gap-1"
          :class="m.author === 'team' ? 'items-end' : 'items-start'"
        >
          <p class="m-0 text-xs text-muted"><span class="font-semibold text-fg">{{ m.by || "Someone" }}</span> · {{ age(m.at) }} ago</p>
          <p
            class="m-0 max-w-[85%] rounded-3 px-3 py-2 leading-snug break-words whitespace-pre-line shadow-edge"
            :class="m.author === 'team' ? 'bg-field' : 'bg-surface'"
          ><AppLinked :text="m.text" /></p>
          <HubFileLinks :files="m.files" />
        </li>
      </ol>
      <p v-else class="m-0 text-muted">No messages yet. {{ thread.email && !thread.email.stopped ? `Your reply is emailed to ${thread.email.to}.` : `Your reply reaches ${request.name || "the customer"} through your app.` }}</p>
      <p v-if="thread?.email?.stopped" class="m-0 text-danger">Not emailed to {{ thread.email.to }}. {{ thread.email.stopped }}</p>

      <form class="flex flex-col gap-2" @submit.prevent="send('open')">
        <label class="sr-only" :for="`reply-${request.id}`">Reply to {{ request.name || "the customer" }}</label>
        <textarea
          :id="`reply-${request.id}`"
          v-model="text"
          rows="2"
          maxlength="8000"
          :placeholder="`Reply to ${request.name || 'the customer'}`"
          class="w-full"
          @keydown.meta.enter.prevent="send('open')"
          @keydown.ctrl.enter.prevent="send('open')"
        />
        <div class="flex flex-wrap items-center justify-end gap-2">
          <p v-if="trouble" role="alert" class="m-0 mr-auto text-danger">{{ trouble }}</p>
          <button
            v-if="state !== 'resolved'"
            class="btn sm"
            type="button"
            :disabled="Boolean(busy)"
            @click="send('resolved')"
          >{{ busy === "resolved" ? "Resolving…" : text.trim() ? "Reply and resolve" : "Resolve" }}</button>
          <button
            class="btn sm"
            type="button"
            :disabled="Boolean(busy) || !text.trim()"
            @click="send('waiting')"
          >{{ busy === "waiting" ? "Sending…" : "Reply and wait for customer" }}</button>
          <button class="btn sm primary" type="submit" :disabled="Boolean(busy) || !text.trim()">{{ busy === "open" ? "Sending…" : "Reply" }}</button>
        </div>
      </form>
    </div>
  </div>
</template>
