<!--
  A call on /docs/api made from the page: a form in the hub's own controls, the code under it changing
  as they do, and what came of it. It is the real call, with a product key pasted in. The key stays in
  this page's memory, shared by its calls, and the code says $PASSALONG_KEY in its place.
-->
<script setup lang="ts">
import { APEX } from "#api/hosts";
import { type ApiCall, curlOf, requestOf, samplesOf } from "~/utils/api-calls";

const props = defineProps<{
  call: ApiCall;
  /** Code in other languages, before the curl. It shows the sample, whatever the form says. */
  tabs?: { label: string; code: string }[];
  /** What it answers, shown until the form is open. */
  sample?: string;
}>();

const WORDS: Record<string, { title: string; note: string; act: string; busy: string }> = {
  sendRequest: {
    title: "Send a test request",
    note: "It really arrives in Requests. Delete it below when you're done.",
    act: "Send request",
    busy: "Sending…",
  },
  listRequests: {
    title: "List your requests",
    note: "",
    act: "List requests",
    busy: "Getting them…",
  },
  getRequest: { title: "Get a request", note: "", act: "Get request", busy: "Getting it…" },
  deleteRequest: {
    title: "Delete a request",
    note: "It's removed for good, so try it on a test one.",
    act: "Delete request",
    busy: "Deleting…",
  },
};
const words = WORDS[props.call.id]!;

const key = useState("api-try-key", () => "");
/** The last one sent from here, so reading or deleting it needs no typing. */
const sentId = useState("api-try-id", () => "");

const values = ref<Record<string, string>>(samplesOf(props.call));
const open = ref(false);
const tab = ref("");
const panel = useTemplateRef("panel");
const code = useTemplateRef("code");

async function show() {
  values.value = { ...samplesOf(props.call), changed_after: "" };
  if (props.call.id === "sendRequest")
    // Its own each time, or a second visit's test would only be a repeat of the first.
    values.value.id = `test-${Math.random().toString(36).slice(2, 6)}`;
  else values.value.id = sentId.value;
  open.value = true;
  tab.value = "curl";
  await nextTick();
  const fields = panel.value?.querySelectorAll<HTMLElement>("input") ?? [];
  fields[key.value ? 1 : 0]?.focus();
}
async function close() {
  open.value = false;
  answer.value = null;
  values.value = samplesOf(props.call);
  tab.value = "";
  await nextTick();
  code.value?.$el.querySelector(".try")?.focus();
}

type Answer = { ok: boolean; status: string; raw: string; words: string };
const answer = ref<Answer | null>(null);
const busy = ref(false);
async function send() {
  if (busy.value) return;
  busy.value = true;
  const { url, body } = requestOf(props.call, values.value);
  const from = performance.now();
  try {
    const res = await fetch(url, {
      method: props.call.method,
      headers: {
        authorization: `Bearer ${key.value.trim()}`,
        ...(body && { "content-type": "application/json" }),
      },
      body,
    });
    const raw = await res.text();
    let said: { message?: string; status?: string; requests?: unknown[]; next?: string } = {};
    try {
      said = JSON.parse(raw);
    } catch {}
    if (res.ok && props.call.id === "sendRequest") sentId.value = values.value.id!;
    answer.value = {
      ok: res.ok,
      status: `${res.status} · ${Math.round(performance.now() - from)} ms`,
      raw: raw && JSON.stringify(said, null, 2),
      words: res.ok ? outcome(res.status, said) : said.message || "Passalong refused it.",
    };
    tab.value = "Answer";
  } catch {
    answer.value = {
      ok: false,
      status: "",
      raw: "",
      words: "The call didn't get through. Check your connection and try again.",
    };
  } finally {
    busy.value = false;
  }
}

/** What came of it, in words. The answer itself is in the code under the form. */
function outcome(status: number, said: { status?: string; requests?: unknown[]; next?: string }) {
  if (props.call.id === "sendRequest")
    return status === 201 ? "It's in Requests, waiting for a decision" : "You already sent this id";
  if (props.call.id === "deleteRequest") return "It's gone";
  if (props.call.id === "getRequest") return `It's ${said.status}`;
  const n = said.requests?.length ?? 0;
  return n ? `${n} found${said.next ? ", and there are more" : ""}` : "Nothing matches";
}

// Changing the form brings its code back in front of the last answer.
watch(values, () => open.value && (tab.value = "curl"), { deep: true });
const shown = computed(() => {
  const curl = { label: "curl", code: curlOf(props.call, values.value, APEX) };
  if (!open.value) return [...(props.tabs ?? []), curl];
  return answer.value?.raw ? [curl, { label: "Answer", code: answer.value.raw }] : [curl];
});
const STATUSES = ["received", "planned", "started", "shipped", "declined"];
const statuses = [
  { value: "", label: "Any" },
  ...STATUSES.map((v) => ({ value: v, label: v[0]!.toUpperCase() + v.slice(1) })),
];
</script>

<template>
  <div v-if="open" ref="panel" class="play">
    <div class="top">
      <h3>{{ words.title }}</h3>
      <button type="button" class="btn icon" aria-label="Close" @click="close"><AppIcon name="x" /></button>
    </div>

    <form autocomplete="off" @submit.prevent="send">
      <p v-if="words.note" class="note">{{ words.note }}</p>
      <label class="field">
        <span>Product key</span>
        <input v-model="key" required placeholder="pr_…" autocomplete="off" autocapitalize="off" spellcheck="false" />
        <small>It stays on this page. <a href="/hub/channels?connect=1" target="_blank">Make one in Channels, under API</a></small>
      </label>

      <template v-if="call.id === 'sendRequest'">
        <label class="field">
          <span>What they asked <code>text</code></span>
          <textarea v-model="values.text" placeholder="Could I pay with a gift card?" rows="2" required maxlength="8000" />
        </label>
        <div class="pair">
          <label class="field">
            <span>Who asked <code>from.name</code></span>
            <input v-model="values['from.name']" placeholder="Maya Lindqvist" maxlength="120" />
          </label>
          <label class="field">
            <span>Their id in your app <code>from.id</code></span>
            <input v-model="values['from.id']" placeholder="customer-42" maxlength="100" spellcheck="false" />
          </label>
        </div>
      </template>
      <div v-if="call.id === 'listRequests'" class="pair">
        <div class="field">
          <span>Status <code>status</code></span>
          <AppSelect v-model="values.status!" class="w-full" label="Status" :options="statuses" />
        </div>
        <label class="field">
          <span>One customer's <code>from</code></span>
          <input v-model="values.from" placeholder="Everyone's" spellcheck="false" />
        </label>
      </div>
      <label v-else class="field">
        <span>The request's id in your app <code>id</code></span>
        <input v-model="values.id" placeholder="request-1001" required maxlength="100" spellcheck="false" />
      </label>

      <button type="submit" class="btn primary" :disabled="busy">{{ busy ? words.busy : words.act }}</button>
    </form>

    <div v-if="answer" class="came" :class="{ bad: !answer.ok }" role="status">
      <p>
        <AppIcon :name="answer.ok ? 'check' : 'x'" />
        <b>{{ answer.words }}</b>
        <span v-if="answer.status">{{ answer.status }}</span>
      </p>
    </div>
  </div>

  <ApiCode ref="code" v-model:tab="tab" :tabs="shown">
    <template v-if="!open" #act>
      <button type="button" class="try" @click="show">Try it</button>
    </template>
  </ApiCode>
  <ApiCode v-if="sample && !open" quiet :tabs="[{ label: 'Example answer', code: sample }]" />
</template>

<style scoped>
.play {
  border-radius: var(--r-3);
  background: var(--field);
  box-shadow:
    0 0 0 1px var(--line),
    0 1px 2px rgb(0 0 0 / 0.04);
}
.top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--s-3) var(--s-3) 0 var(--s-5);
}
h3 {
  margin: 0;
  font: 600 var(--t-body) / 1.4 var(--font-sans);
}
.top .btn {
  border-color: transparent;
}
form {
  display: grid;
  justify-items: start;
  gap: var(--s-4);
  padding: var(--s-1) var(--s-5) var(--s-5);
}
p {
  margin: 0;
  color: var(--muted);
  font: 400 var(--t-sm) / 1.5 var(--font-sans);
  text-wrap: pretty;
}
.field {
  display: grid;
  gap: var(--s-2);
  width: 100%;
  min-width: 0;
  margin: 0;
}
.field > span {
  color: var(--fg);
  font: 500 var(--t-sm) / 1.4 var(--font-sans);
}
/* The name the code below uses for it. */
span code {
  margin-inline-start: var(--s-1);
  padding: 0;
  background: none;
  color: var(--muted);
  font: 400 var(--t-xs) / 1 var(--font-mono);
}
.field input,
.field textarea {
  width: 100%;
}
textarea {
  resize: vertical;
}
small {
  color: var(--muted);
  font: 400 var(--t-xs) / 1.5 var(--font-sans);
}
.pair {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
  gap: var(--s-4);
  width: 100%;
}
.came {
  display: grid;
  gap: var(--s-2);
  padding: var(--s-4) var(--s-5) var(--s-5);
  border-top: 1px solid var(--line);
}
.came p {
  display: flex;
  align-items: center;
  gap: var(--s-2);
  color: var(--ok);
}
.came p b {
  min-width: 0;
  font-weight: 500;
}
.came p span {
  margin-inline-start: auto;
  color: var(--muted);
  font-size: var(--t-xs);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.came.bad p {
  color: var(--danger);
}
@media (hover: none) {
  /* Under 16px, iOS zooms the page to the field. */
  .field input,
  .field textarea {
    font-size: 1rem;
  }
}
</style>
