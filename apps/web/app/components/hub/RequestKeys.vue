<!--
  An app's API keys, and the call its code makes with one. With `fixed` it is the API key tab of that
  app's connection; without, the app is chosen here first. The key is shown once, as a token is, and
  opens that app's requests and nothing else.
-->
<script setup lang="ts">
import { useQuery } from "@tanstack/vue-query";
import { age } from "~/utils/projects";

const product = defineModel<string>("project", { default: "" });
defineProps<{ fixed?: boolean }>();
const emit = defineEmits<{ changed: [] }>();
const { api, json, ready, projectsQ } = useHub();

type Key = { id: string; name: string; created: string; last_used: string };
const keysQ = useQuery({
  queryKey: computed(() => ["product-keys", product.value]),
  queryFn: () =>
    api<{ project: { id: string; title: string }; keys: Key[] }>(
      `/v1/projects/${product.value}/keys`,
    ),
  enabled: computed(() => ready.value && Boolean(product.value)),
  retry: false,
});
const keys = computed(() => keysQ.data.value?.keys ?? []);

/** The list leaves out archived projects, whose apps still send, so the open one adds itself. */
const options = computed(() => {
  const listed = (projectsQ.data.value?.projects ?? []).map((p) => ({ id: p.id, title: p.title }));
  const open = keysQ.data.value?.project;
  if (open && !listed.some((p) => p.id === open.id)) listed.push(open);
  return listed
    .map((p) => ({ value: p.id, label: p.title }))
    .sort((a, b) => a.label.localeCompare(b.label));
});
watch(
  options,
  (all) => {
    if (!product.value && all.length === 1) product.value = all[0]!.value;
  },
  { immediate: true },
);
const title = computed(() => options.value.find((o) => o.value === product.value)?.label ?? "");

const fresh = ref("");
const removing = ref("");
const busy = ref(false);
const trouble = ref("");
watch(product, () => {
  fresh.value = "";
  removing.value = "";
  trouble.value = "";
});
async function change(act: () => Promise<unknown>) {
  if (busy.value) return;
  busy.value = true;
  trouble.value = "";
  try {
    await act();
    await keysQ.refetch();
    emit("changed");
  } catch (e) {
    trouble.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
const make = () =>
  change(async () => {
    const got = await api<{ key: string }>(`/v1/projects/${product.value}/keys`, json("POST", {}));
    fresh.value = got?.key ?? "";
  });
const remove = (id: string) =>
  change(async () => {
    await api(`/v1/projects/${product.value}/keys/${id}`, { method: "DELETE" });
    removing.value = "";
    fresh.value = "";
  });

const call = computed(
  () => `curl ${useRequestURL().origin}/v1/requests \\
  -H "Authorization: Bearer ${fresh.value || "YOUR_API_KEY"}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "id": "81",
    "text": "Can I get a dark mode? The page is bright at night.",
    "from": { "id": "cus_42", "name": "Maya Lindqvist" }
  }'`,
);
</script>

<template>
  <div class="flex min-w-0 flex-col gap-8 font-ui text-sm">
    <HubSkeleton v-if="!fixed && projectsQ.isPending.value" variant="lines" :rows="2" label="Loading your apps" />
    <HubFirstApp v-else-if="!fixed && projectsQ.isSuccess.value && !options.length" hint="Each API key belongs to one app: the website, web app or phone app whose customers write to you." @added="product = $event" />
    <section v-else class="flex flex-col gap-4" aria-labelledby="keys-h">
      <div v-if="fixed" class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div class="flex min-w-0 flex-1 basis-64 flex-col gap-1">
          <h2 id="keys-h" class="m-0 font-ui text-base font-semibold tracking-normal">Keys</h2>
          <p class="m-0 text-muted">Keep a key on your server. Anyone who has it can send and read requests for {{ title || "this app" }}.</p>
        </div>
        <button type="button" class="btn sm" :class="fresh || keys.length ? '' : 'primary'" :disabled="busy || !keysQ.isSuccess.value" @click="make">{{ busy && !removing ? "Creating…" : keys.length ? "Create another key" : "Create API key" }}</button>
      </div>
      <template v-else>
        <h2 id="keys-h" class="sr-only">Choose an app</h2>
        <div class="flex flex-wrap items-end gap-3">
          <div class="flex w-72 flex-col gap-2 font-medium max-md:w-full">App<AppSelect v-model="product" class="w-full" label="App" placeholder="Choose an app" :options="options" /></div>
          <button type="button" class="btn" :class="fresh || keys.length ? '' : 'primary'" :disabled="!product || busy || keysQ.isPending.value || keysQ.isError.value" @click="make">{{ busy && !removing ? "Creating…" : "Create API key" }}</button>
        </div>
      </template>

      <p v-if="trouble || keysQ.error.value" role="alert" class="m-0 text-danger">{{ trouble || keysQ.error.value?.message }}</p>

      <div v-if="fresh" class="flex flex-col gap-2 rounded-3 border border-fg p-4" role="status">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <b class="font-semibold">API key for {{ title }}</b>
          <span class="font-medium">Copy it now. You won't be able to see it again.</span>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <code class="flex h-[var(--control-h)] min-w-0 flex-1 basis-64 items-center overflow-x-auto rounded-2 border border-line-strong bg-field px-3 font-code text-sm whitespace-nowrap">{{ fresh }}</code>
          <button class="btn primary" type="button" @click="copy(fresh, $event.currentTarget)"><AppIcon name="copy" /><span data-label>Copy key</span></button>
        </div>
        <p v-if="!fixed" class="m-0 text-muted">Keep it on your server. Anyone who has it can send and read requests for {{ title }}.</p>
      </div>

      <ul v-if="keys.length" class="m-0 list-none overflow-hidden rounded-3 bg-raised p-0 shadow-edge" aria-label="Keys in use">
        <li v-for="k in keys" :key="k.id" class="m-0 flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-2 last:border-b-0">
          <template v-if="removing === k.id">
            <p class="m-0 min-w-0 grow basis-64" role="alert">Remove this key? Code using it can't send requests any more.</p>
            <button class="btn sm outline danger" type="button" :disabled="busy" @click="remove(k.id)">Remove</button>
            <button class="btn sm" type="button" @click="removing = ''">Keep it</button>
          </template>
          <template v-else>
            <span class="min-w-0 grow">Created {{ age(k.created) }} ago<span class="text-muted"> · {{ k.last_used ? `last used ${age(k.last_used)} ago` : "never used" }}</span></span>
            <button class="btn sm" type="button" @click="removing = k.id">Remove…</button>
          </template>
        </li>
      </ul>
      <NuxtLink v-if="!fixed && keys.length" :to="{ path: '/hub/channels', query: { connect: '1', app: product } }" class="btn sm self-start">Settings for {{ title }}</NuxtLink>
    </section>

    <section v-if="product && keysQ.isSuccess.value && (fixed || keys.length)" class="flex flex-col gap-3" aria-labelledby="call-h">
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id="call-h" class="m-0 font-ui text-base font-semibold tracking-normal">What your code sends</h2>
        <button class="btn sm" type="button" @click="copy(call, $event.currentTarget)"><AppIcon name="copy" /><span data-label>Copy</span></button>
      </div>
      <pre class="m-0 overflow-x-auto rounded-3 border border-line bg-field px-4 py-3 font-code text-xs leading-relaxed"><code>{{ call }}</code></pre>
      <ul class="m-0 flex max-w-[65ch] flex-col gap-1 ps-5 text-muted">
        <li><code class="font-code text-xs">id</code> is your own id for the request, so sending the same one twice is safe.</li>
        <li><code class="font-code text-xs">from</code> is who asked.</li>
        <li>Two servers that number requests separately need an app each.</li>
      </ul>
      <a href="/docs/api" target="_blank" class="self-start">Read the API docs</a>
    </section>
  </div>
</template>
