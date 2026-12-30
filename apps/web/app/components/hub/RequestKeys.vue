<!--
  Connecting a team's own app, so what its customers ask for arrives in Requests: choose the
  product, make its key, and hand the key and the call below to whoever builds the app. The key is
  shown once, as a token is, and opens that product's requests and nothing else.
-->
<script setup lang="ts">
import { useQuery } from "@tanstack/vue-query";
import { age } from "~/utils/projects";

const product = defineModel<string>("project", { default: "" });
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
  -H "Authorization: Bearer ${fresh.value || "YOUR_PRODUCT_KEY"}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "id": "81",
    "text": "Can I get a dark mode? The page is bright at night.",
    "from": { "id": "cus_42", "name": "Maya Lindqvist" }
  }'`,
);
</script>

<template>
  <section class="flex flex-col gap-4 rounded-3 bg-raised px-5 py-4 font-ui text-sm shadow-edge" aria-labelledby="connect-h">
    <div class="flex flex-col gap-1">
      <h2 id="connect-h" class="m-0 font-ui text-base font-semibold break-words">{{ title ? `Connect your app to ${title}` : "Connect your app" }}</h2>
      <p class="m-0 max-w-[65ch] text-muted">Send customer requests from your app with a project API key.</p>
    </div>

    <p v-if="projectsQ.isSuccess.value && !options.length" class="m-0">Create a project first. <NuxtLink to="/hub/projects">Projects</NuxtLink></p>
    <div v-else class="flex flex-wrap items-end gap-3">
      <div class="flex w-72 flex-col gap-2 font-medium max-md:w-full">Project<AppSelect v-model="product" class="w-full" label="Project" placeholder="Choose a project" :options="options" /></div>
      <button type="button" class="btn" :class="fresh || keys.length ? '' : 'primary'" :disabled="!product || busy || keysQ.isPending.value || keysQ.isError.value" @click="make">{{ busy && !removing ? "Creating…" : "Create API key" }}</button>
    </div>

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
      <p class="m-0 text-muted">Keep it on your server. Anyone who has it can send and read requests for {{ title }}.</p>
    </div>

    <template v-if="product && !keysQ.isError.value">
      <ul v-if="keys.length" class="m-0 flex list-none flex-col border-t border-line p-0" aria-label="Keys in use">
        <li v-for="k in keys" :key="k.id" class="m-0 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line py-2">
          <template v-if="removing === k.id">
            <p class="m-0 min-w-0 grow basis-64" role="alert">Remove this key? An app using it can't send requests any more.</p>
            <button class="btn sm outline danger" type="button" :disabled="busy" @click="remove(k.id)">Remove</button>
            <button class="btn sm" type="button" @click="removing = ''">Keep it</button>
          </template>
          <template v-else>
            <span class="min-w-0 grow">Key created {{ age(k.created) }} ago<span class="text-muted"> · {{ k.last_used ? `last used ${age(k.last_used)} ago` : "never used" }}</span></span>
            <button class="btn sm" type="button" @click="removing = k.id">Remove…</button>
          </template>
        </li>
      </ul>

      <div class="flex flex-col gap-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <p class="m-0 font-medium">What your app sends</p>
          <button class="btn sm" type="button" @click="copy(call, $event.currentTarget)"><AppIcon name="copy" /><span data-label>Copy</span></button>
        </div>
        <pre class="m-0 overflow-x-auto rounded-2 border border-line bg-field px-4 py-3 font-code text-xs leading-relaxed"><code>{{ call }}</code></pre>
        <p class="m-0 max-w-[65ch] text-muted"><code class="font-code text-xs">id</code> is your own id for the request, so sending the same one twice is safe. Two apps or servers that number requests separately need a project each. <code class="font-code text-xs">from</code> is who asked. To read the status, call <code class="font-code text-xs">GET /v1/requests/81</code> with the same key. <a href="/docs/api" target="_blank">Read the API docs</a></p>
      </div>
      <HubRequestApp v-if="keysQ.isSuccess.value" :project="product" :title="title" @changed="emit('changed')" />
      <div v-if="keysQ.isSuccess.value" class="flex flex-col gap-3 border-t border-line pt-4">
        <div class="flex flex-col gap-1">
          <h3 class="m-0 font-ui text-sm font-semibold">Email alerts</h3>
          <p class="m-0 max-w-[65ch] text-muted">An email goes out when a request has waited 5 minutes and nobody has read it. This covers all of {{ title }}: its connected app and its website chats.</p>
        </div>
        <HubAlertAddresses :project="product" class="max-w-xl" />
      </div>
      <HubRequestEmail v-if="keysQ.isSuccess.value" :project="product" :title="title" />
    </template>
  </section>
</template>
