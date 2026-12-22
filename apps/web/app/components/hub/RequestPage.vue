<!--
  One thing customers asked for, everyone who asked in their own words, and the decision on it:
  Build this puts work in Ready, Same as another joins it with one already here, and Not now sends
  back a reason. Joining can be undone, at once or one customer at a time.
-->
<script setup lang="ts">
import { useQuery, useQueryClient } from "@tanstack/vue-query";
import type { TeamDetail } from "~/types/hub";
import type { TopicTab, TopicWhole } from "~/types/requests";
import { age } from "~/utils/projects";

const props = defineProps<{ id: string }>();
const { api, json, ready, reads, projectsQ } = useHub();
const queryClient = useQueryClient();
const router = useRouter();

const topicQ = useQuery({
  queryKey: computed(() => hubKeys.topic(props.id)),
  queryFn: () => reads.topic(props.id).queryFn(),
  enabled: ready,
  retry: false,
});
const t = computed(() => topicQ.data.value);
const nameOf = useColumnNames();
const readyName = computed(() => nameOf(t.value?.team, "todo"));
const people = (n: number) => `${n} ${n === 1 ? "customer" : "customers"}`;
const who = (name: string) => name || "Someone";

/** The list it was opened from, for Previous and Next and for what it can be the same as. */
const tab = computed<TopicTab>(() => {
  const status = t.value?.status ?? "received";
  if (status === "received" && t.value?.kind === "junk") return "junk";
  return status === "started" ? "planned" : status;
});
const beside = useQuery({
  queryKey: computed(() => [...hubKeys.topics, tab.value, ""]),
  queryFn: () => reads.topics(tab.value).queryFn(),
  enabled: computed(() => ready.value && Boolean(t.value)),
});
const near = computed(() => {
  const all = beside.data.value?.topics ?? [];
  const i = all.findIndex((x) => x.id === props.id);
  return { i, n: i < 0 ? 0 : all.length, back: all[i - 1]?.id, on: all[i + 1]?.id };
});
const go = (id: string) => router.push({ query: { id } });

const panel = ref<"" | "build" | "same" | "no">("");
const form = ref({ title: "", project: "", to: "", note: "" });
const why = ref("");
const find = ref("");
const everyone = ref(false);
const busy = ref(false);
const trouble = ref("");
/** What just happened, kept across a join, which moves the page to the request it joined. */
const said = ref<{ on: string; text: string; undo?: () => void } | null>(null);
const note = computed(() => (said.value?.on === props.id ? said.value : null));

watch(
  () => props.id,
  () => {
    panel.value = "";
    why.value = "";
    find.value = "";
    everyone.value = false;
    trouble.value = "";
  },
);
function show(p: typeof panel.value) {
  panel.value = panel.value === p ? "" : p;
  trouble.value = "";
  if (panel.value === "build" && t.value)
    form.value = { title: t.value.title, project: t.value.project.id, to: "", note: "" };
}

const picking = computed(() => ready.value && panel.value === "build" && Boolean(t.value?.team));
const team = useQuery({
  queryKey: computed(() => hubKeys.team(t.value?.team ?? "")),
  queryFn: async () =>
    (await api<TeamDetail>(`/v1/teams/${encodeURIComponent(t.value?.team ?? "")}`)) as TeamDetail,
  enabled: picking,
});
const teammates = computed(() => [
  { value: "", label: `Anyone in ${team.data.value?.name || "the team"}` },
  ...(team.data.value?.members ?? [])
    .filter((m) => m.handle || m.id)
    .map((m) => ({
      value: `@${m.handle || m.id}`,
      label: m.display || personName(m.name, m.handle, m.id),
    })),
]);
const projects = computed(() =>
  (projectsQ.data.value?.projects ?? [])
    .filter((p) => !p.archived && (p.team_slug ?? "") === (t.value?.team ?? ""))
    .map((p) => ({ value: p.id, label: p.title })),
);

const open = useQuery({
  queryKey: computed(() => [...hubKeys.topics, "received", t.value?.project.id ?? ""]),
  queryFn: () => reads.topics("received", t.value?.project.id).queryFn(),
  enabled: computed(() => ready.value && panel.value === "same"),
});
const planned = useQuery({
  queryKey: computed(() => [...hubKeys.topics, "planned", t.value?.project.id ?? ""]),
  queryFn: () => reads.topics("planned", t.value?.project.id).queryFn(),
  enabled: computed(() => ready.value && panel.value === "same"),
});
const others = computed(() =>
  [...(open.data.value?.topics ?? []), ...(planned.data.value?.topics ?? [])].filter(
    (x) => x.id !== props.id && x.title.toLowerCase().includes(find.value.trim().toLowerCase()),
  ),
);

/** A decision: sent, the answer drawn, every list that counts it read again. */
async function decide(
  act: string,
  body: object,
  done?: (got: TopicWhole) => string,
  method = "POST",
) {
  if (busy.value) return null;
  busy.value = true;
  trouble.value = "";
  const id = props.id;
  try {
    const got = await api<TopicWhole>(`/v1/topics/${id}${act && `/${act}`}`, json(method, body));
    if (got && done) {
      queryClient.setQueryData(hubKeys.topic(id), got);
      said.value = { on: id, text: done(got) };
    }
    panel.value = "";
    return got;
  } catch (e) {
    trouble.value = (e as Error).message;
    // Somebody else may have decided: show what they chose beside the refusal.
    void topicQ.refetch();
    return null;
  } finally {
    busy.value = false;
    void queryClient.invalidateQueries({ queryKey: hubKeys.topics });
    // Shipped closes the conversations too.
    void queryClient.invalidateQueries({ queryKey: ["request-thread"] });
  }
}
/** How the customers who asked hear about it: from the team's app, in the website chat, or both. */
const hear = (x: TopicWhole, what: string) =>
  x.requests.length && x.requests.every((r) => r.chat)
    ? `${people(x.customers)} can see ${what} in the website chat.`
    : `${x.project.title} can notify ${people(x.customers)}${what && ` ${what}`}.`;
const build = () =>
  decide("build", form.value, (x) => {
    void queryClient.invalidateQueries({ queryKey: hubKeys.tasks });
    void queryClient.invalidateQueries({ queryKey: hubKeys.board });
    void projectsQ.refetch();
    return `It's in ${readyName.value}${x.work?.to ? ` for ${x.work.to}` : ""}. ${hear(x, "that it's planned")}`;
  });
const turnDown = () => decide("decline", { reason: why.value }, (x) => hear(x, "your reason"));
const ship = () => decide("shipped", {}, (x) => hear(x, "that it shipped"));
const KINDS = ["feature", "bug", "question", "junk"].map((k) => ({
  value: k,
  label: k[0]!.toUpperCase() + k.slice(1),
}));
const relabel = (type: string) => {
  const was = tab.value;
  return decide(
    "",
    { type },
    () =>
      type === "junk" ? "Moved to Junk." : was === "junk" ? "Back in To decide." : "Label changed.",
    "PATCH",
  );
};
/** One customer's request was deleted. When it was the only one, there is nothing here to show. */
async function gone() {
  void queryClient.invalidateQueries({ queryKey: hubKeys.topics });
  if (t.value?.requests.length === 1 && !t.value.work) await router.push({ query: {} });
  else await topicQ.refetch();
}
const reopen = () => decide("reopen", {}, () => "Back in To decide.");

async function join(into: string) {
  const from = t.value!.title;
  const got = (await decide("join", { into })) as unknown as {
    topic: TopicWhole;
    moved: { title: string; requests: string[] };
  } | null;
  if (!got) return;
  queryClient.setQueryData(hubKeys.topic(into), got.topic);
  said.value = {
    on: into,
    text: `"${from}" joined this one.`,
    undo: () => void split(got.moved),
  };
  await router.replace({ query: { id: into } });
}
async function split(out: { title?: string; requests: string[] }) {
  const id = props.id;
  const got = await decide("split", out);
  if (!got) return;
  queryClient.setQueryData(hubKeys.topic(got.id), got);
  await queryClient.invalidateQueries({ queryKey: hubKeys.topic(id) });
  said.value = { on: got.id, text: "Back on its own, waiting for a decision." };
  await router.push({ query: { id: got.id } });
}

const finished = computed(
  () =>
    tab.value === "planned" &&
    t.value?.work?.status === "done" &&
    t.value.work.outcome !== "archived",
);
const steps = computed(() => {
  const x = t.value!;
  const first = x.requests.at(-1);
  const DID: Record<string, string> = {
    planned: "chose to build it",
    started: "chose to build it",
    shipped: "marked it shipped",
    declined: "declined it",
  };
  return [
    ...(first ? [{ name: who(first.name), text: "asked first", when: first.created }] : []),
    ...(x.decided ? [{ name: x.decided.by, text: DID[x.status] ?? "", when: x.decided.at }] : []),
  ];
});
const stands = computed(() => {
  const x = t.value!;
  if (x.status === "received") return "Waiting for a decision";
  if (x.status === "declined") return "Not now";
  if (x.status === "shipped") return "Shipped";
  return finished.value
    ? "Finished, not shipped yet"
    : x.status === "started"
      ? "Being built"
      : "Planned";
});

const card = "rounded-3 bg-raised px-5 py-4 shadow-edge";
const label = "m-0 font-ui text-xs font-semibold uppercase tracking-widest text-muted";
</script>

<template>
  <HubSkeleton v-if="topicQ.isPending.value" variant="lines" :rows="8" label="Loading the request" />
  <div v-else-if="!t" role="alert" class="flex flex-wrap items-baseline gap-x-4 gap-y-2 rounded-2 border border-danger bg-danger-soft px-4 py-3">
    <p class="m-0 min-w-0 grow font-ui text-sm text-danger">{{ topicQ.error.value?.message }}</p>
    <NuxtLink to="/hub/requests" class="btn sm">All requests</NuxtLink>
  </div>

  <article v-else class="flex flex-col gap-6">
    <nav class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 font-ui text-sm" aria-label="Back">
      <NuxtLink :to="{ query: tab === 'received' ? {} : { state: tab } }" class="inline-flex items-center gap-1 text-muted no-underline hover:text-fg"><AppIcon name="back" :size="14" />Requests</NuxtLink>
      <div v-if="near.n > 1" class="flex items-center gap-2">
        <span class="text-muted tabular-nums">{{ near.i + 1 }} of {{ near.n }}</span>
        <button type="button" class="btn sm" :disabled="!near.back" @click="go(near.back!)">Previous</button>
        <button type="button" class="btn sm" :disabled="!near.on" @click="go(near.on!)">Next</button>
      </div>
    </nav>

    <header class="m-0 flex flex-col gap-2 border-b-0 p-0">
      <p class="m-0 flex items-center gap-2 font-ui text-sm"><HubProjectChip :project="t.project" /><HubWorkTag v-if="t.status !== 'received'" :tags="[t.kind]" /><HubPriority :priority="t.priority" /></p>
      <h1 class="m-0 break-words">{{ t.title }}</h1>
      <p class="m-0 font-ui text-base text-muted">
        <b class="font-medium text-fg">{{ people(t.customers) }}</b> asked for this in {{ t.project.title }}, first {{ age(t.first) }} ago
      </p>
      <p v-if="note" class="m-0 flex flex-wrap items-center gap-2 font-ui text-sm text-ok" role="status"><AppIcon name="check" class="shrink-0" />{{ note.text }}<button v-if="note.undo" type="button" class="btn sm" :disabled="busy" @click="note.undo()">Undo</button></p>
      <p v-if="trouble" class="m-0 font-ui text-sm text-danger" role="alert">{{ trouble }}</p>
      <p v-if="t.status === 'declined'" class="m-0 max-w-[65ch] font-ui text-base">Not now: {{ t.reason }}</p>

      <div v-if="t.like" class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2 bg-surface px-4 py-3 font-ui text-sm">
        <p class="m-0 min-w-0 grow basis-64">
          Looks like <NuxtLink :to="{ query: { id: t.like.id } }" class="font-medium text-fg">{{ t.like.title }}</NuxtLink><span class="text-muted"> · {{ people(t.like.customers) }}</span>
          <span v-if="t.why" class="mt-1 block text-muted">{{ t.why }}</span>
        </p>
        <button type="button" class="btn sm" :disabled="busy" :aria-label="`Join with ${t.like.title}`" @click="join(t.like.id)">Join them</button>
      </div>
      <p v-else-if="t.status === 'received' && (t.kind === 'unsure' || t.kind === 'junk')" class="m-0 font-ui text-sm text-muted">{{ t.kind === "junk" ? "This looks like junk." : "Not sure what this is." }} {{ t.why }}</p>

      <div v-if="t.status === 'received'" class="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" class="btn" :class="panel ? '' : 'primary'" :aria-expanded="panel === 'build'" @click="show('build')">Build this<AppIcon name="reveal" class="transition-transform" :class="panel === 'build' ? 'rotate-180' : ''" /></button>
        <button type="button" class="btn" :aria-expanded="panel === 'same'" @click="show('same')">Same as another<AppIcon name="reveal" class="transition-transform" :class="panel === 'same' ? 'rotate-180' : ''" /></button>
        <button type="button" class="btn" :aria-expanded="panel === 'no'" @click="show('no')">Not now<AppIcon name="reveal" class="transition-transform" :class="panel === 'no' ? 'rotate-180' : ''" /></button>
        <AppSelect :model-value="t.kind" label="Label" placeholder="Choose a label" class="sm:ml-auto" :options="KINDS" :disabled="busy" @update:model-value="relabel" />
      </div>
      <div v-else-if="finished" class="mt-2 flex flex-wrap items-center gap-3">
        <button type="button" class="btn primary" :disabled="busy" @click="ship">Shipped</button>
        <span class="font-ui text-sm text-muted">The work is finished. Press this once customers have it, and {{ t.project.title }} can notify {{ people(t.customers) }}.</span>
      </div>
      <div v-else-if="t.status === 'declined' || t.status === 'shipped'" class="mt-2"><button type="button" class="btn" :disabled="busy" @click="reopen">Decide again</button></div>
    </header>

    <form v-if="panel === 'build'" :class="card" class="flex flex-col gap-4 font-ui text-sm" @submit.prevent="build">
      <label class="m-0 flex flex-col gap-2 font-medium">What to build<input v-model="form.title" required maxlength="120" class="font-normal" /></label>
      <div class="grid gap-4 sm:grid-cols-2">
        <div class="flex flex-col gap-2 font-medium">Project<AppSelect v-model="form.project" class="w-full" label="Project" :options="projects" /></div>
        <div v-if="t.team" class="flex flex-col gap-2 font-medium">Who<AppSelect v-model="form.to" class="w-full" label="Who" :options="teammates" :disabled="team.isPending.value" /></div>
      </div>
      <div class="flex flex-col gap-2 font-medium">Anything they should know<LazyHubWriter v-model="form.note" class="compact font-normal" :maxlength="4000" label="Anything they should know" placeholder="What customers said goes with it already" @problem="trouble = $event" @submit="form.title.trim() && build()" /></div>
      <div class="flex flex-wrap items-center gap-3">
        <button type="submit" class="btn primary" :disabled="busy">{{ busy ? `Putting it in ${readyName}…` : `Put it in ${readyName}` }}</button>
        <button type="button" class="btn" @click="panel = ''">Cancel</button>
      </div>
    </form>

    <section v-else-if="panel === 'same'" :class="card" class="flex flex-col gap-3 font-ui text-sm" aria-label="Same as another">
      <label class="m-0 flex flex-col gap-2 font-medium">Which one is it the same as?<input v-model="find" type="search" class="font-normal" :placeholder="`Search requests in ${t.project.title}`" /></label>
      <ul class="m-0 flex list-none flex-col p-0">
        <li v-for="x in others" :key="x.id" class="m-0 flex items-center gap-3 border-b border-line py-2 last:border-b-0">
          <span class="min-w-0 grow"><span class="block truncate font-medium">{{ x.title }}</span><span class="text-xs text-muted">{{ people(x.customers) }}{{ x.status === "received" ? "" : " · Planned" }}</span></span>
          <button type="button" class="btn sm" :disabled="busy" :aria-label="`Join with ${x.title}`" @click="join(x.id)">Join</button>
        </li>
        <li v-if="!others.length" class="m-0 py-2 text-muted">{{ open.isPending.value || planned.isPending.value ? "Loading…" : find.trim() ? "No request with those words." : `Nothing else is open in ${t.project.title}.` }}</li>
      </ul>
    </section>

    <form v-else-if="panel === 'no'" :class="card" class="flex flex-col gap-4 font-ui text-sm" @submit.prevent="turnDown">
      <div class="flex flex-col gap-2 font-medium">Why not now?<LazyHubWriter v-model="why" plain class="compact font-normal" :maxlength="500" label="Why not now?" :placeholder="`${t.project.title} can show this to the customers who asked`" @submit="why.trim() && turnDown()" /></div>
      <div class="flex flex-wrap items-center gap-3">
        <button type="submit" class="btn primary" :disabled="busy || !why.trim()">Not now</button>
        <button type="button" class="btn" @click="panel = ''">Cancel</button>
      </div>
    </form>

    <div class="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <section :class="card" aria-labelledby="said-h">
        <h2 id="said-h" :class="label">What customers said</h2>
        <p v-if="!t.requests.length" class="m-0 mt-3 font-ui text-sm text-muted">Everyone who asked has had their request deleted.</p>
        <ol class="m-0 mt-1 list-none p-0">
          <li v-for="x in everyone ? t.requests : t.requests.slice(0, 4)" :key="x.id" class="group m-0 flex gap-3 border-b border-line py-4 last:border-b-0 last:pb-1">
            <HubFace :name="who(x.name)" size="md" class="shrink-0" />
            <div class="min-w-0 grow">
              <p class="m-0 flex flex-wrap items-center gap-x-1.5 font-ui text-sm text-muted">
                <b class="font-medium text-fg">{{ who(x.name) }}</b><HubPriority :priority="x.priority" /><template v-if="x.email"> · <a :href="`mailto:${x.email}`" class="text-muted hover:text-fg">{{ x.email }}</a></template> · {{ age(x.created) }} ago
                <template v-if="x.chat"> · Website chat<template v-if="x.url"> · wrote from <a :href="x.url" target="_blank" rel="noopener nofollow noreferrer" class="break-all text-muted hover:text-fg">{{ x.url.replace(/^https?:\/\//, "").replace(/\/$/, "") }}</a></template></template>
                <template v-else-if="x.url"> · <a :href="x.url" target="_blank" rel="noopener nofollow noreferrer" class="text-muted hover:text-fg">Open in your app</a></template>
                <span v-if="t.requests.length > 1" aria-hidden="true">·</span>
                <button v-if="t.requests.length > 1" type="button" class="cursor-pointer border-0 bg-transparent p-0 font-ui text-sm text-muted underline decoration-line-strong underline-offset-4 hover:text-fg" :disabled="busy" :aria-label="`${who(x.name)} asked for something else: take it out`" @click="split({ requests: [x.id] })">Not the same</button>
              </p>
              <p class="m-0 mt-1 max-w-[60ch] font-ui text-base leading-relaxed break-words whitespace-pre-line text-pretty">{{ x.text }}</p>
              <HubFileLinks :files="x.files" class="mt-2" />
              <HubRequestThread :topic="t.id" :request="x" @deleted="gone" />
            </div>
          </li>
        </ol>
        <button v-if="t.requests.length > 4 && !everyone" type="button" class="btn sm mt-3" @click="everyone = true">Show all {{ t.requests.length }}</button>
      </section>

      <aside class="flex flex-col gap-4">
        <section v-if="t.work" :class="card" class="flex flex-col gap-3" aria-labelledby="work-h">
          <h2 id="work-h" :class="label">The work</h2>
          <NuxtLink :to="`/hub/w/${t.work.id}`" class="font-ui text-base font-medium text-fg">{{ t.work.title }}</NuxtLink>
          <p class="m-0 flex items-center gap-2 font-ui text-sm text-muted"><HubStage :work="{ ...t.work, team: t.team }" />{{ t.work.held_by[0] || t.work.to || (t.team && t.work.status !== "done" ? "Anyone in the team" : "") }}</p>
        </section>
        <section :class="card" class="flex flex-col gap-4" aria-labelledby="prog-h">
          <h2 id="prog-h" :class="label">Progress</h2>
          <ol class="relative m-0 flex list-none flex-col gap-5 p-0 font-ui text-sm">
            <span class="absolute top-2.5 bottom-2.5 left-2.5 w-px -translate-x-1/2 bg-line-strong" aria-hidden="true" />
            <li v-for="s in steps" :key="s.text" class="relative m-0 flex gap-3">
              <HubFace :name="s.name" class="relative z-10 shrink-0 ring-4 ring-raised" />
              <span><b class="font-medium">{{ s.name }}</b> {{ s.text }}<span class="text-muted"> · {{ age(s.when) }} ago</span></span>
            </li>
            <li class="relative m-0 flex gap-3">
              <span class="relative z-10 grid size-5 shrink-0 place-items-center bg-raised" aria-hidden="true"><span class="size-2 rotate-45 bg-fg" /></span>
              <span class="font-medium">{{ stands }}</span>
            </li>
          </ol>
        </section>
      </aside>
    </div>
  </article>
</template>
