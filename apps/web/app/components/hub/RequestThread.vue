<!--
  The conversation with one customer on their request (docs/REQUESTS.md §0): what they wrote from
  the team's app, and the team's replies, which the app is sent as `request.message`. Its state is
  this customer's alone; the work's status belongs to the topic above it. Only what was said is here:
  who they are, where they wrote from and deleting it are in Details beside it (HubRequestPage).
-->
<script setup lang="ts">
import { useQuery, useQueryClient } from "@tanstack/vue-query";
import type { ReplyDraft, RequestFiles, RequestState, ThreadView } from "~/types/requests";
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
const busy = ref<"" | "reply" | "resolve">("");
/** Photos and PDFs uploaded for this reply. They go to the customer only when it is sent. */
const FILES_MAX = 4;
const attached = ref<{ id: string; name: string; pdf: boolean }[]>([]);
const uploading = ref(false);
const picker = ref<HTMLInputElement | null>(null);
const written = computed(() => Boolean(text.value.trim() || attached.value.length));
const box = ref<{ focus?: () => void } | null>(null);
const form = ref<HTMLFormElement | null>(null);
const drafting = ref(false);
/** Where the words in the box came from, while any of them are there. */
const draft = ref<ReplyDraft | null>(null);
const trouble = ref("");
watch(
  () => props.request.id,
  () => {
    text.value = trouble.value = "";
    busy.value = "";
    attached.value = [];
    uploading.value = false;
    drafting.value = false;
    draft.value = null;
  },
);
watch(text, (words) => {
  if (!words.trim()) draft.value = null;
});
/** Opened with Reply, from a swiped row in the Inbox: to the answer box, once the messages are in. */
const answers = useRoute().query.reply === "1";
watch(
  () => answers && Boolean(threadQ.data.value),
  async (read) => {
    if (!read || import.meta.server) return;
    await nextTick();
    box.value?.focus?.();
    form.value?.scrollIntoView({ block: "center" });
  },
  { immediate: true, flush: "post" },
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
    ? // A question an app sent, that nobody has written on yet.
      (state.value === "" && props.request.needs_reply) ||
      (state.value === "open" &&
        (thread.value.messages.at(-1)?.author ?? (props.request.chat ? "requester" : "")) ===
          "requester")
    : props.request.needs_reply,
);
const label = computed(() => (waitingOnUs.value ? "Needs reply" : LABEL[state.value]));

/** A rating, 1 to 5, as the customer chose it in the chat or the email (chat.js, and FACES in the API's chat.ts). */
const RATINGS = [
  ["😠", "Poor"],
  ["🙁", "Not great"],
  ["😐", "Okay"],
  ["🙂", "Good"],
  ["🤩", "Great"],
];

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

const named = (list: string[]) => new Intl.ListFormat("en", { type: "conjunction" }).format(list);
/** Nobody has answered what the customer wrote last. */
const draftable = computed(
  () => thread.value?.drafts && thread.value.messages.at(-1)?.author !== "team",
);
/** A reply to start from. Nothing is sent, and words typed meanwhile are kept. */
async function writeDraft() {
  if (drafting.value) return;
  const of = props.request.id;
  drafting.value = true;
  trouble.value = "";
  try {
    const got = await api<ReplyDraft>(`${base.value}/draft`, json("POST", {}));
    if (props.request.id !== of || !got || text.value.trim()) return;
    text.value = got.reply;
    await nextTick();
    draft.value = got;
    box.value?.focus?.();
  } catch (e) {
    if (props.request.id === of) trouble.value = (e as Error).message;
  } finally {
    if (props.request.id === of) drafting.value = false;
  }
}

/** The last thing said was a reply that went out by email. */
const emailed = computed(() => {
  const last = thread.value?.messages.at(-1);
  return last?.author === "team" && last.at <= (thread.value?.emailed ?? "");
});

/** When it closes by itself if they don't answer, and whether they were reminded. */
const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long" });
const quiet = computed(() => (state.value === "waiting" && thread.value?.quiet) || null);
/** With the time when it is less than a day away. */
const closing = (iso: string) =>
  Date.parse(iso) - Date.now() < 24 * 3600_000
    ? `${day(iso)} at ${new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`
    : day(iso);
const keeping = ref(false);
async function keepOpen() {
  if (keeping.value) return;
  const of = props.request.id;
  keeping.value = true;
  trouble.value = "";
  try {
    const got = await api<ThreadView>(`${base.value}/keep`, json("POST", {}));
    if (got) queryClient.setQueryData(["request-thread", of], got);
  } catch (e) {
    if (props.request.id === of) trouble.value = (e as Error).message;
  } finally {
    keeping.value = false;
  }
}

/** The customer sees that somebody is writing, never what. */
let typed = 0;
watch(text, (words) => {
  if (!props.request.chat || !words.trim() || Date.now() - typed < 3000) return;
  typed = Date.now();
  void api(`${base.value}/typing`, json("POST", {})).catch(() => {});
});

async function attach(files: File[]) {
  const of = props.request.id;
  if (uploading.value || busy.value) return;
  const room = FILES_MAX - attached.value.length;
  trouble.value =
    files.length > room ? `You can add up to ${FILES_MAX} attachments to a reply.` : "";
  uploading.value = true;
  try {
    for (const file of files.slice(0, room)) {
      const got = await api<{ id: string }>(
        `/v1/topics/${props.topic}/requests/${of}/attachments`,
        {
          method: "POST",
          headers: { "content-type": file.type, "x-photo-name": encodeURIComponent(file.name) },
          body: file,
        },
      );
      if (props.request.id !== of) return;
      if (got)
        attached.value = [
          ...attached.value,
          { id: got.id, name: file.name || "Attachment", pdf: file.type === "application/pdf" },
        ];
    }
  } catch (e) {
    if (props.request.id === of) trouble.value = (e as Error).message;
  } finally {
    if (props.request.id === of) uploading.value = false;
  }
}
function picked(e: Event) {
  const input = e.target as HTMLInputElement;
  const files = [...(input.files ?? [])];
  input.value = "";
  void attach(files);
}

/** A reply waits on the customer. Resolving closes it, sending what is written first, if anything. */
async function send(what: "reply" | "resolve") {
  const words = text.value.trim();
  if (busy.value || uploading.value || (what === "reply" && !written.value)) return;
  const next: RequestState = what === "resolve" ? "resolved" : "waiting";
  busy.value = what;
  trouble.value = "";
  try {
    const got = written.value
      ? await api<ThreadView>(
          `${base.value}/messages`,
          json("POST", { text: words, state: next, attachments: attached.value.map((f) => f.id) }),
        )
      : await api<ThreadView>(base.value, json("PATCH", { state: next }));
    if (got) queryClient.setQueryData(["request-thread", props.request.id], got);
    text.value = "";
    attached.value = [];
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
          <p class="m-0 text-xs text-muted">{{ m.close.quiet ? "Closed by itself, because they didn't answer" : "Conversation closed" }} · {{ age(m.at) }} ago</p>
          <div v-if="m.close.stars" class="flex w-full flex-col gap-1 rounded-3 px-4 py-3 shadow-edge">
            <p class="m-0 flex flex-wrap items-center gap-x-2">
              <span aria-hidden="true" class="text-xl leading-none">{{ RATINGS[m.close.stars - 1]?.[0] }}</span>
              <span class="font-medium">{{ RATINGS[m.close.stars - 1]?.[1] }}</span>
              <span class="text-sm text-muted">Rated by {{ request.name || "the customer" }}</span>
            </p>
            <p v-if="m.close.comment" class="m-0 break-words whitespace-pre-line">{{ m.close.comment }}</p>
          </div>
        </template>
        <template v-else>
          <!-- Their name is at the top; a teammate's is not, so it is said here. -->
          <p v-if="m.head" class="m-0 text-xs text-muted"><template v-if="m.author === 'team'">{{ m.by || "Someone" }} · </template>{{ age(m.at) }} ago</p>
          <p
            v-if="m.text"
            class="m-0 max-w-[85%] rounded-3 px-3 py-2 text-sm leading-snug break-words whitespace-pre-line shadow-edge"
            :class="m.author === 'team' ? 'bg-field' : 'bg-surface'"
          ><AppLinked :text="m.text" /></p>
          <HubFileLinks :files="m.files" />
        </template>
      </li>
    </ol>
    <p v-if="threadQ.isError.value" role="alert" class="m-0 text-danger">{{ threadQ.error.value?.message }}</p>
    <p v-if="thread?.typing" class="m-0 text-muted" role="status">{{ request.name || "The customer" }} is writing…</p>
    <p v-else-if="emailed && !thread?.email?.stopped" class="m-0 self-end text-xs text-muted">Sent by email</p>
    <p v-if="quiet" class="m-0 flex flex-wrap items-center gap-x-3 gap-y-2 text-muted">
      <span class="min-w-0 grow"><template v-if="quiet.reminded">Reminder sent on {{ day(quiet.reminded) }}. </template>Closes on {{ closing(quiet.closes) }} if {{ request.name || "the customer" }} doesn't answer.</span>
      <button class="btn sm shrink-0" type="button" :disabled="keeping" @click="keepOpen">{{ keeping ? "Keeping…" : "Keep open" }}</button>
    </p>

    <form ref="form" class="flex flex-col gap-2" @submit.prevent="send('reply')">
      <LazyHubWriter
        ref="box"
        v-model="text"
        plain
        class="compact"
        :maxlength="8000"
        :label="`Reply to ${request.name || 'the customer'}`"
        :placeholder="`Reply to ${request.name || 'the customer'}`"
        @submit="send('reply')"
        @file="(file: File) => attach([file])"
      >
        <template #footer>
          <div class="flex w-full flex-wrap items-center justify-end gap-2">
            <button class="btn me-auto shrink-0" type="button" :disabled="uploading || Boolean(busy) || attached.length >= FILES_MAX" @click="picker?.click()">{{ uploading ? "Uploading…" : "Add attachment" }}</button>
            <button v-if="draftable && !text.trim()" class="btn shrink-0" type="button" :disabled="drafting || Boolean(busy)" @click="writeDraft">{{ drafting ? "Drafting…" : "Draft a reply" }}</button>
            <button v-if="state !== 'resolved'" class="btn shrink-0" type="button" :disabled="uploading || Boolean(busy)" @click="send('resolve')">{{ busy === "resolve" ? "Resolving…" : written ? "Reply and resolve" : "Resolve" }}</button>
            <button class="btn primary shrink-0" type="submit" :disabled="uploading || Boolean(busy) || !written">{{ busy === "reply" ? "Sending…" : "Reply" }}</button>
          </div>
        </template>
      </LazyHubWriter>
      <input ref="picker" type="file" accept="image/png,image/jpeg,image/webp,image/gif,application/pdf" multiple hidden aria-label="Files to attach" @change="picked">
      <ul v-if="attached.length" class="m-0 flex list-none flex-wrap items-center gap-3 p-0">
        <li v-for="f in attached" :key="f.id" class="relative">
          <span v-if="f.pdf" class="flex h-16 max-w-48 items-center gap-1.5 rounded-1 px-3 text-xs shadow-edge"><AppIcon name="attach" class="shrink-0" /><span class="truncate">{{ f.name }}</span></span>
          <img v-else :src="`/v1/chat/photos/${f.id}`" :alt="f.name" class="block size-16 rounded-1 object-cover outline outline-image-edge">
          <button
            type="button"
            class="absolute -top-2 -right-2 grid size-6 place-items-center rounded-pill border-0 bg-fg p-0 text-bg"
            :aria-label="`Remove ${f.name}`"
            :disabled="Boolean(busy)"
            @click="attached = attached.filter((x) => x.id !== f.id)"
          ><AppIcon name="x" :size="12" /></button>
        </li>
      </ul>
      <div v-if="draft" role="status" class="flex flex-col gap-1 text-muted">
        <p class="m-0">{{ draft.from.length ? `Drafted from ${named(draft.from)}.` : "Not based on any of the app's documents." }} Check it before you send it.</p>
        <p v-if="draft.missing" class="m-0 text-fg">Your documents don't say {{ draft.missing }}.</p>
      </div>
      <p v-if="trouble" role="alert" class="m-0 text-danger">{{ trouble }}</p>
    </form>
  </div>
</template>
