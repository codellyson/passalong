<!--
  The conversation with one customer on their request (docs/REQUESTS.md §0): what they wrote from
  the team's app, and the team's replies, which the app is sent as `request.message`. Its state is
  this customer's alone; the work's status belongs to the topic above it. Only what was said is here:
  who they are, where they wrote from and deleting it are in Details beside it (HubRequestPage).
-->
<script setup lang="ts">
import { useQuery, useQueryClient } from "@tanstack/vue-query";
import type { RequestFiles, RequestState, ThreadView } from "~/types/requests";
import { age } from "~/utils/projects";

const props = defineProps<{
  topic: string;
  request: {
    id: string;
    name: string;
    text: string;
    files: RequestFiles;
    created: string;
    chat: boolean;
    state: RequestState;
    needs_reply: boolean;
  };
}>();
const { api, json, ready } = useHub();
const queryClient = useQueryClient();

const base = computed(() => `/v1/topics/${props.topic}/requests/${props.request.id}`);
const threadQ = useQuery({
  queryKey: computed(() => ["request-thread", props.request.id]),
  // A tab in the background still hears the news, and must not mark a customer's words as read.
  queryFn: () => api<ThreadView>(`${base.value}/messages${document.hidden ? "?reading=0" : ""}`),
  enabled: computed(() => ready.value),
  // A chat is somebody waiting on their screen, so it is kept up with.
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
watch(
  () => props.request.id,
  () => {
    text.value = trouble.value = "";
    busy.value = false;
    after.value = "open";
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

/**
 * What they asked, the messages after it and each time a chat closed, with its rating, oldest first.
 * `head` is on the first of a run: the same person again within the hour needs no name or time.
 */
type Close = ThreadView["closes"][number];
const HOUR = 60 * 60 * 1000;
const lines = computed(() => {
  const { text, files, created, name } = props.request;
  const all = [
    { id: "asked", author: "requester", by: name, text, files, at: created },
    ...(thread.value?.messages ?? []),
  ].map((m) => ({ ...m, close: null as Close | null }));
  const closes = (thread.value?.closes ?? []).map((x, i) => ({
    id: `close${i}`,
    author: "",
    by: "",
    text: "",
    files: [],
    at: x.at,
    close: x as Close | null,
  }));
  return [...all, ...closes]
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((m, i, list) => {
      const was = list[i - 1];
      const same = was && was.author === m.author && was.by === m.by;
      return { ...m, head: !same || Date.parse(m.at) - Date.parse(was.at) > HOUR };
    });
});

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
  <div class="flex flex-col gap-4 font-ui text-sm">
    <header class="m-0 flex items-center gap-3 border-b-0 p-0">
      <HubFace :name="request.name || 'Someone'" size="md" class="shrink-0" />
      <h2 class="m-0 min-w-0 grow truncate font-ui text-base font-medium">{{ request.name || "Someone" }}</h2>
      <span
        v-if="label"
        class="shrink-0 rounded-[0.375rem] border px-1.5 py-0.5 text-xs leading-none font-medium"
        :class="label === 'Needs reply' ? 'border-fg text-fg' : 'border-line-strong text-muted'"
      >{{ label }}</span>
    </header>

    <ol class="m-0 flex list-none flex-col gap-1.5 p-0">
      <li
        v-for="(m, i) in lines"
        :key="m.id"
        class="m-0 flex flex-col gap-1"
        :class="[m.close ? 'items-center' : m.author === 'team' ? 'items-end' : 'items-start', m.head && i ? 'mt-3' : '']"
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
          <!-- Their name is at the top; a teammate's is not, so it is said here. -->
          <p v-if="m.head" class="m-0 text-xs text-muted"><template v-if="m.author === 'team'">{{ m.by || "Someone" }} · </template>{{ age(m.at) }} ago</p>
          <p
            v-if="m.text"
            class="m-0 max-w-[85%] rounded-3 px-3 py-2 text-base leading-snug break-words whitespace-pre-line shadow-edge"
            :class="m.author === 'team' ? 'bg-field' : 'bg-surface'"
          ><AppLinked :text="m.text" /></p>
          <HubFileLinks :files="m.files" />
        </template>
      </li>
    </ol>
    <p v-if="threadQ.isError.value" role="alert" class="m-0 text-danger">{{ threadQ.error.value?.message }}</p>
    <p v-if="thread?.typing" class="m-0 text-muted" role="status">{{ request.name || "The customer" }} is writing…</p>
    <p v-else-if="emailed && !thread?.email?.stopped" class="m-0 self-end text-xs text-muted">Sent by email</p>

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
    </form>
  </div>
</template>
