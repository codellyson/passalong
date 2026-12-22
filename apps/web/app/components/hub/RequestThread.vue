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
    chat: boolean;
    state: RequestState;
    messages: number;
    needs_reply: boolean;
  };
}>();
const emit = defineEmits<{ deleted: [] }>();
const { api, json, ready } = useHub();
const queryClient = useQueryClient();

const base = computed(() => `/v1/topics/${props.topic}/requests/${props.request.id}`);
const open = ref(props.request.needs_reply);
const threadQ = useQuery({
  queryKey: computed(() => ["request-thread", props.request.id]),
  queryFn: () => api<ThreadView>(`${base.value}/messages`),
  enabled: computed(() => ready.value && open.value),
  // A chat is somebody waiting on their screen, so it is kept up with while it is open here.
  refetchInterval: () => (props.request.chat ? 4000 : false),
});
const thread = computed(() => threadQ.data.value);
const state = computed(() => thread.value?.state ?? props.request.state);

const text = ref("");
const busy = ref(false);
/** The state the conversation is left in. Resolving is the one that needs no reply. */
const after = ref<Exclude<RequestState, "">>("open");
const AFTER = [
  { value: "open", label: "Keep open" },
  { value: "waiting", label: "Wait for customer" },
  { value: "resolved", label: "Resolve" },
];
const canSend = computed(
  () => Boolean(text.value.trim()) || (after.value === "resolved" && state.value !== "resolved"),
);
const trouble = ref("");
const deleting = ref(false);
async function remove() {
  if (busy.value) return;
  busy.value = true;
  trouble.value = "";
  try {
    await api(base.value, { method: "DELETE" });
    deleting.value = false;
    emit("deleted");
  } catch (e) {
    trouble.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
watch(
  () => props.request.id,
  () => {
    text.value = trouble.value = "";
    busy.value = deleting.value = false;
    after.value = "open";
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
    ? state.value === "open" &&
      (thread.value.messages.at(-1)?.author ?? (props.request.chat ? "requester" : "")) ===
        "requester"
    : props.request.needs_reply,
);
const label = computed(() => (waitingOnUs.value ? "Needs reply" : LABEL[state.value]));

/** The messages with each time a chat closed between them, and its rating, oldest first. */
type Close = ThreadView["closes"][number];
const lines = computed(() =>
  [
    ...(thread.value?.messages ?? []).map((m) => ({ ...m, close: null as Close | null })),
    ...(thread.value?.closes ?? []).map((x, i) => ({
      id: `close${i}`,
      author: "",
      by: "",
      text: "",
      files: [],
      at: x.at,
      close: x as Close | null,
    })),
  ].sort((a, b) => a.at.localeCompare(b.at)),
);

/** The last thing said was a reply that went out by email. */
const emailed = computed(() => {
  const last = thread.value?.messages.at(-1);
  return last?.author === "team" && last.at <= (thread.value?.emailed ?? "");
});

/** The customer sees that somebody is writing, never what. */
let typed = 0;
watch(text, (words) => {
  if (!props.request.chat || !words.trim() || Date.now() - typed < 3000) return;
  typed = Date.now();
  void api(`${base.value}/typing`, json("POST", {})).catch(() => {});
});

/** A reply with the state it leaves, or only the state when nothing is written. */
async function send() {
  if (busy.value || !canSend.value) return;
  const words = text.value.trim();
  const next = after.value;
  busy.value = true;
  trouble.value = "";
  try {
    const got = words
      ? await api<ThreadView>(`${base.value}/messages`, json("POST", { text: words, state: next }))
      : await api<ThreadView>(base.value, json("PATCH", { state: next }));
    if (got) queryClient.setQueryData(["request-thread", props.request.id], got);
    text.value = "";
    after.value = "open";
    void queryClient.invalidateQueries({ queryKey: hubKeys.topic(props.topic) });
    void queryClient.invalidateQueries({ queryKey: hubKeys.topics });
  } catch (e) {
    trouble.value = (e as Error).message;
  } finally {
    busy.value = false;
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

    <div v-if="open" class="mt-4 flex flex-col gap-3 -ml-10.5">
      <p v-if="threadQ.isError.value" role="alert" class="m-0 text-danger">{{ threadQ.error.value?.message }}</p>
      <p v-else-if="!thread" class="m-0 text-muted">Loading…</p>
      <ol v-else-if="lines.length" class="m-0 flex list-none flex-col gap-3 p-0">
        <li
          v-for="m in lines"
          :key="m.id"
          class="flex flex-col gap-1"
          :class="m.close ? 'items-center' : m.author === 'team' ? 'items-end' : 'items-start'"
        >
          <template v-if="m.close">
            <p class="m-0 text-xs text-muted">Conversation closed · {{ age(m.at) }} ago</p>
            <div v-if="m.close.stars" class="flex w-full flex-col gap-1 rounded-3 px-4 py-3 shadow-edge">
              <p class="m-0 flex items-center gap-2 font-medium">
                <span role="img" :aria-label="`${m.close.stars} out of 5`" class="flex gap-0.5">
                  <svg v-for="n in 5" :key="n" viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" :fill="n <= m.close.stars ? 'currentColor' : 'none'"><path d="M12 3.2l2.7 5.5l6.1.9l-4.4 4.3l1 6l-5.4-2.9l-5.4 2.9l1-6l-4.4-4.3l6.1-.9z" /></svg>
                </span>
                Rated by {{ request.name || "the customer" }}
              </p>
              <p v-if="m.close.comment" class="m-0 break-words whitespace-pre-line">{{ m.close.comment }}</p>
            </div>
          </template>
          <template v-else>
          <p class="m-0 text-xs text-muted"><span class="font-semibold text-fg">{{ m.by || "Someone" }}</span> · {{ age(m.at) }} ago</p>
          <p
            class="m-0 max-w-[85%] rounded-3 px-3 py-2 leading-snug break-words whitespace-pre-line shadow-edge"
            :class="m.author === 'team' ? 'bg-field' : 'bg-surface'"
            v-if="m.text"
          ><AppLinked :text="m.text" /></p>
          <HubFileLinks :files="m.files" />
          </template>
        </li>
      </ol>
      <p v-else class="m-0 text-muted">No messages yet. {{ request.chat ? `${request.name || "The customer"} reads your reply in the website chat.` : thread.email && !thread.email.stopped ? `Your reply is emailed to ${thread.email.to}.` : `Your reply reaches ${request.name || "the customer"} through your app.` }}</p>
      <p v-if="thread?.typing" class="m-0 text-muted" role="status">{{ request.name || "The customer" }} is writing…</p>
      <p v-else-if="emailed && !thread?.email?.stopped" class="m-0 self-end text-xs text-muted">Emailed to {{ request.name || "the customer" }}, who had left the chat</p>
      <p v-if="thread?.email?.stopped" class="m-0 text-danger">Replies aren't emailed to {{ thread.email.to }}. {{ thread.email.stopped }}</p>

      <form class="flex flex-col gap-2" @submit.prevent="send">
        <LazyHubWriter
          v-model="text"
          plain
          class="compact"
          :maxlength="8000"
          :label="`Reply to ${request.name || 'the customer'}`"
          :placeholder="`Reply to ${request.name || 'the customer'}`"
          @submit="send"
        >
          <template #footer>
            <div class="flex w-full items-center justify-between gap-2">
              <AppSelect class="min-w-0" v-model="after" label="After this reply" :options="AFTER" :disabled="Boolean(busy)" />
              <button class="btn primary shrink-0" type="submit" :disabled="Boolean(busy) || !canSend">{{ busy ? "Sending…" : text.trim() || !canSend ? "Reply" : "Resolve" }}</button>
            </div>
          </template>
        </LazyHubWriter>
        <p v-if="trouble" role="alert" class="m-0 text-danger">{{ trouble }}</p>
        <div v-if="deleting" class="flex flex-wrap items-center gap-3">
          <p class="m-0 min-w-0 grow basis-48" role="alert">Delete what {{ request.name || "this customer" }} asked and this conversation? It can't be undone.</p>
          <button class="btn sm outline danger" type="button" :disabled="busy" @click="remove">Delete</button>
          <button class="btn sm" type="button" @click="deleting = false">Keep it</button>
        </div>
        <button v-else-if="request.chat" type="button" class="cursor-pointer self-start border-0 bg-transparent p-0 font-ui text-xs text-muted underline decoration-line-strong underline-offset-4 hover:text-fg" @click="deleting = true">Delete conversation…</button>
      </form>
    </div>
  </div>
</template>
