<!--
  One app's connection to the team's own code, on its own page as a website chat is: its keys and the
  call, the webhook that hears what was decided, what happens when a customer goes quiet, and who is emailed. Changing the app moves the key,
  the webhook and the requests together (docs/REQUESTS.md §2).
-->
<script setup lang="ts">
import { useQuery, useQueryClient } from "@tanstack/vue-query";

const props = defineProps<{ project: string }>();
const { api, json, ready, projectsQ, reads } = useHub();
const queries = useQueryClient();
const times = useSupportTimes();
const route = useRoute();
const router = useRouter();

const PARTS = [
  { key: "key", label: "API key" },
  { key: "webhook", label: "Webhook" },
  { key: "replies", label: "Replies" },
  { key: "emails", label: "Emails" },
] as const;
const part = computed(() => PARTS.find((x) => x.key === route.query.part)?.key ?? "key");

const appsQ = useQuery({ ...reads.productApps(), enabled: ready });
const connected = computed(() => new Map(appsQ.data.value?.map((a) => [a.project.id, a.project])));
const apps = computed(() => projectsQ.data.value?.projects ?? []);
const title = computed(
  () =>
    (connected.value.get(props.project) ?? apps.value.find((p) => p.id === props.project))?.title ??
    "",
);
const reload = () => queries.invalidateQueries({ queryKey: ["product-apps"] });

/** Apps it could belong to instead: in the same space, with no key or webhook of their own. */
const places = computed(() => {
  const here = connected.value.get(props.project);
  return apps.value
    .filter((p) => here && !connected.value.has(p.id) && (p.team_slug ?? "") === here.team)
    .map((p) => ({ value: p.id, label: p.title }))
    .sort((a, b) => a.label.localeCompare(b.label));
});
const moving = ref(false);
const into = ref("");
const intoTitle = computed(() => places.value.find((o) => o.value === into.value)?.label ?? "");
const busy = ref(false);
const trouble = ref("");
const moved = ref("");
/** Said once the page has turned to the new app, which the address does a moment later. */
let note = "";
watch(
  () => props.project,
  () => {
    moving.value = false;
    into.value = trouble.value = "";
    moved.value = note;
    note = "";
  },
);
function stop() {
  moving.value = false;
  into.value = trouble.value = "";
}
async function move() {
  if (busy.value || !into.value) return;
  busy.value = true;
  trouble.value = "";
  const from = title.value;
  try {
    const got = await api<{ project: { id: string; title: string }; requests: number }>(
      `/v1/projects/${props.project}/app/move`,
      json("POST", { to: into.value }),
    );
    if (!got) return;
    const many = `${got.requests} ${got.requests === 1 ? "request" : "requests"}`;
    note = `Moved from ${from} to ${got.project.title}${got.requests ? `, with ${many}` : ""}. Your code doesn't need to change.`;
    await router.replace({ query: { ...route.query, app: got.project.id, product: undefined } });
    // Requests, the Inbox and every list of apps read differently now.
    await queries.invalidateQueries();
  } catch (e) {
    trouble.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section class="flex min-w-0 max-w-3xl flex-col gap-6 font-ui text-sm" aria-labelledby="api-h">
    <div class="flex flex-col gap-1">
      <NuxtLink :to="{ query: { connect: '1' } }" class="mb-3 inline-flex items-center gap-1 self-start text-muted no-underline hover:text-fg"><AppIcon name="back" :size="14" />API</NuxtLink>
      <div class="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 id="api-h" class="m-0 min-w-0 text-h2 font-medium tracking-tight break-words">{{ title || "API" }}</h1>
        <button v-if="places.length && !moving" type="button" class="btn sm" @click="moving = true; moved = ''">Change app…</button>
      </div>
      <p class="m-0 text-muted">Your own code sends what its customers write. You answer in your Inbox.</p>
    </div>

    <form v-if="moving" class="flex flex-col gap-3 rounded-3 bg-raised px-5 py-4 shadow-edge" aria-label="Change app" @submit.prevent="move">
      <div class="flex flex-wrap items-end gap-3">
        <div class="flex w-72 flex-col gap-2 font-medium max-md:w-full">Move this connection to<AppSelect v-model="into" class="w-full" label="Move this connection to" placeholder="Choose an app" :options="places" /></div>
        <button type="submit" class="btn primary" :disabled="!into || busy">{{ busy ? "Moving…" : intoTitle ? `Move to ${intoTitle}` : "Move" }}</button>
        <button type="button" class="btn" :disabled="busy" @click="stop">Cancel</button>
      </div>
      <p class="m-0 max-w-[65ch] text-muted">The API key, the webhook and the requests already sent move together, so your code keeps working. Work on the board, website chats and email settings stay with {{ title }}.</p>
      <p v-if="trouble" role="alert" class="m-0 text-danger">{{ trouble }}</p>
    </form>
    <p v-if="moved" role="status" class="m-0 text-ok">{{ moved }}</p>

    <nav class="flex gap-5 overflow-x-auto border-b border-line [scrollbar-width:none]" aria-label="API settings">
      <NuxtLink v-for="x in PARTS" :key="x.key" :to="{ query: { ...route.query, part: x.key } }" replace class="tab -mb-px shrink-0 border-b-2 py-2 no-underline focus-visible:-outline-offset-2" :class="part === x.key ? 'border-accent font-medium text-fg' : 'border-transparent text-muted hover:text-fg'" :aria-current="part === x.key ? 'page' : undefined">{{ x.label }}</NuxtLink>
    </nav>

    <HubRequestKeys v-if="part === 'key'" :key="project" fixed :project="project" @changed="reload" />
    <HubRequestApp v-else-if="part === 'webhook'" :project="project" :title="title" @changed="reload" />
    <HubRequestQuiet v-else-if="part === 'replies'" :project="project" />
    <div v-else class="@container flex flex-col gap-8">
      <section class="flex flex-col gap-3" aria-labelledby="alerts-h">
        <div class="flex flex-col gap-1">
          <h2 id="alerts-h" class="m-0 font-ui text-base font-semibold tracking-normal">When a customer is waiting</h2>
          <p class="m-0 max-w-[65ch] text-muted">An email goes out when a request has waited {{ times.alert }} and nobody has read it. This covers all of {{ title }}: what comes through the API and its website chats.</p>
        </div>
        <HubAlertAddresses :project="project" />
      </section>
      <HubRequestEmail :project="project" :title="title" />
    </div>
  </section>
</template>
