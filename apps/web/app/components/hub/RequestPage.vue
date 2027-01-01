<!--
  One thing customers asked for, everyone who asked in their own words, and the decision on it:
  Build this puts work in Ready, Same as another joins it with one already here, and Not now sends
  back a reason. Joining can be undone, at once or one customer at a time.
-->
<script setup lang="ts">
import { useQuery, useQueryClient } from "@tanstack/vue-query";
import type { TeamDetail } from "~/types/hub";
import type { ThreadView, TopicTab, TopicWhole } from "~/types/requests";
import { age } from "~/utils/projects";
import { timeIn, visitorPlace } from "~/utils/visitor";

const props = defineProps<{
  id: string;
  /** Opened from the Inbox: Previous and Next go from one conversation to the next. */
  inbox?: boolean;
}>();
const { api, json, ready, reads, projectsQ, jobsQ } = useHub();
const queryClient = useQueryClient();
const router = useRouter();
const route = useRoute();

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

/** A question nobody chose to build: it wants an answer, and there is nothing to decide. */
const asks = computed(() => t.value?.status === "received" && t.value.kind === "question");
/** The list it was opened from, for Previous and Next and for what it can be the same as. */
const tab = computed<TopicTab>(() => {
  const status = t.value?.status ?? "received";
  if (status === "received")
    return t.value?.kind === "junk" ? "junk" : asks.value ? "received" : "decide";
  return status === "started" ? "planned" : status;
});
const only = useTopicOnly();
const beside = useQuery({
  queryKey: computed(() => reads.topics(tab.value, "", only.value).queryKey),
  queryFn: () => reads.topics(tab.value, "", only.value).queryFn(),
  enabled: computed(() => ready.value && Boolean(t.value) && !props.inbox),
});
const inboxOf = computed(() =>
  reads.inbox(route.query.state === "all" ? "all" : "waiting", appInQuery(route.query)),
);
const inboxQ = useQuery({
  queryKey: computed(() => inboxOf.value.queryKey),
  queryFn: () => inboxOf.value.queryFn(),
  enabled: computed(() => ready.value && Boolean(props.inbox)),
});
const near = computed(() => {
  const all = props.inbox
    ? (inboxQ.data.value?.conversations ?? []).map((x) => ({ id: x.topic, who: x.id }))
    : (beside.data.value?.topics ?? []).map((x) => ({ id: x.id, who: "" }));
  const i = all.findIndex((x) => x.id === props.id && (!x.who || x.who === pick.value));
  // Answered, it has left the ones waiting, and the next of those is the way on.
  if (i < 0 && props.inbox) return { i, n: all.length, back: undefined, on: all[0] };
  return { i, n: i < 0 ? 0 : all.length, back: all[i - 1], on: all[i + 1] };
});
/** The list this goes back to. A question opened from anywhere else is listed only in the Inbox. */
const back = computed(() =>
  props.inbox || asks.value
    ? {
        label: "Inbox",
        to: {
          path: "/hub/inbox",
          query: props.inbox ? { ...route.query, id: undefined, who: undefined } : {},
        },
      }
    : {
        label: "Requests",
        to: {
          path: "/hub/requests",
          query: { ...only.value, state: tab.value === "decide" ? undefined : tab.value },
        },
      },
);
const go = (x: { id: string; who: string }) =>
  router.push({
    query: props.inbox ? { ...route.query, id: x.id, who: x.who } : { ...only.value, id: x.id },
  });
/** Whose conversation is open. It stays theirs after a reply, until you choose another. */
const pick = ref("");

const panel = ref<"" | "build" | "same" | "no">("");
const form = ref({ title: "", project: "", job: "", to: "", note: "" });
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
    form.value = { title: t.value.title, project: t.value.project.id, job: "", to: "", note: "" };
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

/** Open projects in the same space, with none chosen: a request belongs to its app whatever it is for. */
const jobs = computed(() => [
  { value: "", label: "No project" },
  ...(jobsQ.data.value?.projects ?? [])
    .filter((j) => !j.finished && j.team === (t.value?.team ?? ""))
    .map((j) => ({ value: j.id, label: j.title })),
]);

const open = useQuery({
  queryKey: computed(() => reads.topics("received", t.value?.project.id).queryKey),
  queryFn: () => reads.topics("received", t.value?.project.id).queryFn(),
  enabled: computed(() => ready.value && panel.value === "same"),
});
const planned = useQuery({
  queryKey: computed(() => reads.topics("planned", t.value?.project.id).queryKey),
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
    void jobsQ.refetch();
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
      type === "junk"
        ? "Moved to Junk."
        : type === "question"
          ? "Moved to the Inbox."
          : was === "decide"
            ? "Label changed."
            : "It's in Requests now, to decide.",
    "PATCH",
  );
};
/** The one the address names is opened once: after that, whoever is chosen here. */
let named = "";
watch(
  [() => t.value?.requests, () => route.query.who],
  ([all = [], who]) => {
    if (typeof who === "string" && who !== named && all.some((x) => x.id === who)) {
      named = pick.value = who;
      return;
    }
    if (!all.some((x) => x.id === pick.value))
      pick.value = (all.find((x) => x.needs_reply) ?? all[0])?.id ?? "";
  },
  { immediate: true },
);
const picked = computed(() => t.value?.requests.find((x) => x.id === pick.value));
const base = computed(() => `/v1/topics/${props.id}/requests/${pick.value}`);
const clock = ref(Date.now());
let tick: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  tick = setInterval(() => (clock.value = Date.now()), 60_000);
});
onBeforeUnmount(() => clearInterval(tick));
const visitor = computed(() => {
  const v = picked.value?.visitor;
  return v && { place: visitorPlace(v), time: timeIn(v.zone, clock.value), device: v.device };
});
/** What HubRequestThread has read, for how a reply reaches them. It does the reading. */
const threadQ = useQuery({
  queryKey: computed(() => ["request-thread", pick.value]),
  queryFn: () => api<ThreadView>(`${base.value}/messages`),
  enabled: false,
});
const reply = computed(() => {
  const email = threadQ.data.value?.email;
  if (picked.value?.chat) return "In the chat";
  return email && !email.stopped ? "By email" : "Through your app";
});
const deleting = ref(false);
watch(pick, () => {
  deleting.value = false;
});
/** When it was the only one, there is nothing here to show. */
async function remove() {
  if (busy.value) return;
  busy.value = true;
  trouble.value = "";
  try {
    await api(base.value, { method: "DELETE" });
    deleting.value = false;
    void queryClient.invalidateQueries({ queryKey: hubKeys.topics });
    if (t.value?.requests.length === 1 && !t.value.work) await router.push(back.value.to);
    else await topicQ.refetch();
  } catch (e) {
    trouble.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
const reopen = () =>
  decide("reopen", {}, (x) =>
    x.kind === "question" ? "Back in the Inbox." : "Back in To decide.",
  );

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
  if (asks.value)
    return x.requests.some((r) => r.needs_reply)
      ? "Waiting for a reply"
      : x.requests.every((r) => r.state === "resolved")
        ? "Resolved"
        : "Answered";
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
    <NuxtLink :to="inbox ? '/hub/inbox' : '/hub/requests'" class="btn sm">{{ inbox ? "Inbox" : "All requests" }}</NuxtLink>
  </div>

  <article v-else class="flex flex-col gap-6">
    <nav class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 font-ui text-sm" aria-label="Back">
      <NuxtLink :to="back.to" class="inline-flex items-center gap-1 text-muted no-underline hover:text-fg"><AppIcon name="back" :size="14" />{{ back.label }}</NuxtLink>
      <div v-if="near.n > 1 || (near.i < 0 && near.on)" class="flex items-center gap-2">
        <span class="text-muted tabular-nums">{{ near.i < 0 ? `${near.n} more waiting` : `${near.i + 1} of ${near.n}` }}</span>
        <button v-if="near.i >= 0" type="button" class="btn sm" :disabled="!near.back" @click="go(near.back!)">Previous</button>
        <button type="button" class="btn sm" :disabled="!near.on" @click="go(near.on!)">Next</button>
      </div>
    </nav>

    <header class="m-0 flex flex-col gap-2 border-b-0 p-0">
      <p class="m-0 flex items-center gap-2 font-ui text-sm"><HubProjectChip :project="t.project" /><HubWorkTag v-if="t.status !== 'received'" :tags="[t.kind]" /><HubPriority :priority="t.priority" /></p>
      <h1 class="m-0 break-words">{{ t.title }}</h1>
      <p v-if="t.requests.length > 1" class="m-0 font-ui text-base text-muted"><b class="font-medium text-fg">{{ people(t.customers) }}</b> asked for this</p>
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

      <div v-if="asks" class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        <AppSelect :model-value="t.kind" label="Label" :options="KINDS" :disabled="busy" @update:model-value="relabel" />
        <p class="m-0 font-ui text-sm text-muted">Asking for a feature or reporting a bug? Change the label and it moves to Requests.</p>
      </div>
      <div v-else-if="t.status === 'received'" class="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" class="btn" :class="panel ? '' : 'primary'" :aria-expanded="panel === 'build'" @click="show('build')">Build this<AppIcon name="reveal" class="transition-transform" :class="panel === 'build' ? 'rotate-180' : ''" /></button>
        <button type="button" class="btn" :aria-expanded="panel === 'same'" @click="show('same')">Same as another<AppIcon name="reveal" class="transition-transform" :class="panel === 'same' ? 'rotate-180' : ''" /></button>
        <button type="button" class="btn" :aria-expanded="panel === 'no'" @click="show('no')">Not now<AppIcon name="reveal" class="transition-transform" :class="panel === 'no' ? 'rotate-180' : ''" /></button>
        <AppSelect :model-value="t.kind" label="Label" placeholder="Choose a label" class="sm:ml-auto" :options="KINDS" :disabled="busy" @update:model-value="relabel" />
      </div>
      <div v-else-if="finished" class="mt-2 flex flex-wrap items-center gap-3">
        <button type="button" class="btn primary" :disabled="busy" @click="ship">Shipped</button>
        <span class="font-ui text-sm text-muted">The work is finished. Press this once customers have it. {{ hear(t, "that it shipped") }}</span>
      </div>
      <div v-else-if="t.status === 'declined' || t.status === 'shipped'" class="mt-2"><button type="button" class="btn" :disabled="busy" @click="reopen">Decide again</button></div>
    </header>

    <form v-if="panel === 'build'" :class="card" class="flex flex-col gap-4 font-ui text-sm" @submit.prevent="build">
      <label class="m-0 flex flex-col gap-2 font-medium">What to build<input v-model="form.title" placeholder="Let people pay with a gift card" required maxlength="120" class="font-normal" /></label>
      <div class="grid gap-4 sm:grid-cols-2">
        <div class="flex flex-col gap-2 font-medium">App<AppSelect v-model="form.project" class="w-full" label="App" :options="projects" /></div>
        <div v-if="jobs.length > 1" class="flex flex-col gap-2 font-medium">Project<AppSelect v-model="form.job" class="w-full" label="Project" :options="jobs" /></div>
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
      <section :class="card" aria-label="Conversation">
        <HubRequestThread v-if="picked" :key="picked.id" :topic="t.id" :request="picked" />
        <p v-else class="m-0 font-ui text-sm text-muted">Everyone who asked has had their request deleted.</p>
      </section>

      <!-- On a phone, who to read comes above the conversation and the rest below it. -->
      <aside class="flex flex-col gap-4 max-lg:contents">
        <section v-if="t.requests.length > 1" :class="card" class="flex flex-col gap-2 max-lg:order-first" aria-labelledby="who-h">
          <h2 id="who-h" :class="label">Customers</h2>
          <ul class="-mx-2 my-0 flex list-none flex-col gap-0.5 p-0">
            <li v-for="x in everyone ? t.requests : t.requests.slice(0, 4)" :key="x.id" class="m-0">
              <button type="button" class="flex w-full cursor-pointer items-center gap-3 rounded-2 border-0 px-2 py-2 text-left font-ui text-sm text-fg" :class="x.id === pick ? 'bg-surface' : 'bg-transparent hover:bg-surface'" :aria-pressed="x.id === pick" @click="pick = x.id">
                <HubFace :name="who(x.name)" class="shrink-0" />
                <span class="min-w-0 grow"><span class="block truncate font-medium">{{ who(x.name) }}</span><span class="block truncate text-muted">{{ x.text }}</span></span>
                <span v-if="x.needs_reply" class="size-1.5 shrink-0 rounded-full bg-fg" role="img" aria-label="Needs reply" />
              </button>
            </li>
          </ul>
          <button v-if="t.requests.length > 4 && !everyone" type="button" class="btn sm self-start" @click="everyone = true">Show all {{ t.requests.length }}</button>
        </section>
        <section v-if="picked" :class="card" class="flex flex-col gap-3 font-ui text-sm" aria-labelledby="about-h">
          <h2 id="about-h" :class="label">Details</h2>
          <dl class="m-0 grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-3 gap-y-2 [&_dd]:m-0 [&_dd]:break-words [&_dt]:font-normal [&_dt]:text-muted">
            <template v-if="picked.email"><dt>Email</dt><dd><a :href="`mailto:${picked.email}`" class="text-fg">{{ picked.email }}</a></dd></template>
            <dt>From</dt><dd>{{ picked.chat ? ["Chat", picked.chat_name].filter(Boolean).join(" · ") : "Your app" }}</dd>
            <template v-if="picked.url"><dt>Page</dt><dd><a :href="picked.url" target="_blank" rel="noopener nofollow noreferrer" class="break-all text-fg">{{ picked.url.replace(/^https?:\/\//, "").replace(/\/$/, "") }}</a></dd></template>
            <template v-if="visitor?.place"><dt>Location</dt><dd>{{ visitor.place }}</dd></template>
            <template v-if="visitor?.time"><dt>Local time</dt><dd>{{ visitor.time }}</dd></template>
            <template v-if="visitor?.device"><dt>Device</dt><dd>{{ visitor.device }}</dd></template>
            <dt>Replies</dt><dd>{{ reply }}<span v-if="threadQ.data.value?.email?.stopped" class="mt-0.5 block text-muted">Not by email. {{ threadQ.data.value.email.stopped }}</span></dd>
            <template v-if="t.requests.length > 1"><dt>Asked</dt><dd>{{ age(picked.created) }} ago</dd></template>
            <template v-if="t.requests.length > 1 && picked.priority !== 'normal'"><dt>Priority</dt><dd><HubPriority :priority="picked.priority" /></dd></template>
          </dl>
          <div v-if="deleting" class="flex flex-wrap items-center gap-2 border-t border-line pt-3">
            <p class="m-0 basis-full" role="alert">Delete what {{ picked.name || "this customer" }} asked and this conversation? It can't be undone.</p>
            <button class="btn sm outline danger" type="button" :disabled="busy" @click="remove">Delete</button>
            <button class="btn sm" type="button" @click="deleting = false">Keep it</button>
          </div>
          <div v-else-if="picked.chat || t.requests.length > 1" class="flex flex-wrap gap-2 border-t border-line pt-3">
            <button v-if="t.requests.length > 1" type="button" class="btn sm" :disabled="busy" :aria-label="`${who(picked.name)} asked for something else: take it out`" @click="split({ requests: [picked.id] })">Not the same</button>
            <button v-if="picked.chat" type="button" class="btn sm" @click="deleting = true">Delete conversation</button>
          </div>
        </section>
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
