<!--
  Where a product's own app hears what was decided: one address, the secret that signs what is sent to
  it (shown once, as a key is), and whether the last one arrived. A tab of ApiConnection.
-->
<script setup lang="ts">
import { useQuery } from "@tanstack/vue-query";
import { age } from "~/utils/projects";

const props = defineProps<{ project: string; title: string }>();
const emit = defineEmits<{ changed: [] }>();
const { api, json, ready } = useHub();
const base = computed(() => `/v1/projects/${props.project}/app`);

type App = { host: string; failures: number; last_error: string; last_sent: string };
const appQ = useQuery({
  queryKey: computed(() => ["product-app", props.project]),
  queryFn: async () => (await api<{ app: App | null }>(base.value))?.app ?? null,
  enabled: computed(() => ready.value),
  retry: false,
});
const app = computed(() => appQ.data.value);

const url = ref("");
const secret = ref("");
const mode = ref<"" | "change" | "remove">("");
const busy = ref<"" | "save" | "test" | "remove">("");
const trouble = ref("");
const told = ref("");
watch(
  () => props.project,
  () => {
    url.value = secret.value = mode.value = trouble.value = told.value = "";
  },
);
async function act(what: "save" | "test" | "remove", run: () => Promise<void>) {
  if (busy.value) return;
  busy.value = what;
  trouble.value = told.value = "";
  try {
    await run();
    await appQ.refetch();
    emit("changed");
  } catch (e) {
    trouble.value = (e as Error).message;
  } finally {
    busy.value = "";
  }
}
const save = () =>
  act("save", async () => {
    const got = await api<{ secret?: string }>(base.value, json("PUT", { url: url.value }));
    secret.value = got?.secret ?? "";
    if (!secret.value) told.value = "Saved. The signing secret is unchanged.";
    url.value = mode.value = "";
  });
const test = () =>
  act("test", async () => {
    const got = await api<{ status: number; error: string }>(
      `${base.value}/test`,
      json("POST", {}),
    );
    if (got?.error) trouble.value = got.error;
    else told.value = `Test delivered. ${app.value?.host} returned ${got?.status}.`;
  });
const remove = () =>
  act("remove", async () => {
    await api(base.value, { method: "DELETE" });
    secret.value = mode.value = "";
  });
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="flex flex-col gap-1">
      <h2 class="m-0 font-ui text-base font-semibold tracking-normal">Webhook</h2>
      <p class="m-0 max-w-[65ch] text-muted">Passalong sends a signed POST to this URL about a minute after a request's status changes. <a href="/docs/api#follow" target="_blank">Payload and signature</a></p>
    </div>

    <p v-if="appQ.isError.value" role="alert" class="m-0 text-danger">{{ appQ.error.value?.message }}</p>
    <template v-else-if="appQ.isSuccess.value">
      <div v-if="app && mode !== 'change'" class="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 rounded-3 bg-raised px-4 py-2 shadow-edge">
        <template v-if="mode === 'remove'">
          <p class="m-0 min-w-0 grow basis-64" role="alert">Remove the webhook for {{ app.host }}? Adding one again creates a new signing secret.</p>
          <button class="btn sm outline danger" type="button" :disabled="Boolean(busy)" @click="remove">Remove</button>
          <button class="btn sm" type="button" @click="mode = ''">Keep it</button>
        </template>
        <template v-else>
          <span class="min-w-0 grow basis-64 break-words">{{ app.host }}<span v-if="!app.failures" class="text-muted"> · {{ app.last_sent ? `last delivery ${age(app.last_sent)} ago` : "no deliveries yet" }}</span></span>
          <button class="btn sm" type="button" :disabled="Boolean(busy)" @click="test">{{ busy === "test" ? "Sending…" : "Send test event" }}</button>
          <button class="btn sm" type="button" @click="mode = 'change'">Change</button>
          <button class="btn sm" type="button" @click="mode = 'remove'">Remove…</button>
        </template>
      </div>
      <p v-if="app?.failures && !mode && !trouble && !told" class="m-0 text-danger">{{ app.last_error }} Retries continue for 3 days.</p>

      <form v-if="!app || mode === 'change'" class="flex flex-wrap items-end gap-3" @submit.prevent="save">
        <label class="m-0 flex min-w-0 flex-1 basis-72 flex-col gap-2 font-medium">Webhook URL<input v-model="url" type="url" required maxlength="500" placeholder="https://your-app.example/passalong" autocomplete="off" class="w-full"></label>
        <button class="btn" type="submit" :disabled="Boolean(busy)">{{ busy === "save" ? "Saving…" : "Save" }}</button>
        <button v-if="app" class="btn" type="button" @click="mode = ''">Keep it</button>
      </form>
    </template>

    <p v-if="trouble" role="alert" class="m-0 text-danger">{{ trouble }}</p>
    <p v-if="told" role="status" class="m-0 text-ok">{{ told }}</p>

    <div v-if="secret" class="flex flex-col gap-2 rounded-3 border border-fg p-4" role="status">
      <div class="flex flex-wrap items-baseline justify-between gap-2">
        <b class="font-semibold">Signing secret for {{ title }}</b>
        <span class="font-medium">Copy it now. It won't be shown again.</span>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <code class="flex h-[var(--control-h)] min-w-0 flex-1 basis-64 items-center overflow-x-auto rounded-2 border border-line-strong bg-field px-3 font-code text-sm whitespace-nowrap">{{ secret }}</code>
        <button class="btn primary" type="button" @click="copy(secret, $event.currentTarget)"><AppIcon name="copy" /><span data-label>Copy secret</span></button>
      </div>
      <p class="m-0 text-muted">Use it to verify the <code>passalong-signature</code> header on each request.</p>
    </div>
  </div>
</template>
