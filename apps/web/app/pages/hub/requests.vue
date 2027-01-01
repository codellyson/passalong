<!--
  What a team's own customers want built or fixed in that team's products (never requests about
  Passalong), waiting here, off the board, until a person decides (docs/REQUESTS.md). Answering
  customers, their questions included, is the Inbox; how they reach the team is Channels.
  The list is this page; one request is HubRequestPage, at `?id=`.
-->
<script setup lang="ts">
import { keepPreviousData, useQuery } from "@tanstack/vue-query";
import type { TopicKind, TopicTab } from "~/types/requests";
import { age } from "~/utils/projects";

// Inline: definePageMeta is lifted out of this script and cannot see its variables. Links from before
// the Inbox and Channels had pages of their own, in emails and bookmarks, still open the right one.
definePageMeta({
  middleware: ({ query }) => {
    const { from, kind, state, ...rest } = query;
    if (query.setup || query.connect) return navigateTo({ path: "/hub/channels", query });
    if (from === "chat" || kind === "question" || state === "reply")
      return navigateTo({
        path: "/hub/inbox",
        query: { ...rest, state: state === "reply" || rest.id ? undefined : "all" },
      });
  },
});

usePage({
  title: "Requests · Passalong",
  description: "What customers want built or fixed in your apps.",
  noindex: true,
});

const { ready, reads, projectsQ } = useHub();
const route = useRoute();
const router = useRouter();

const TABS: { id: TopicTab; label: string; none: string; next: string }[] = [
  {
    id: "decide",
    label: "To decide",
    none: "Nothing to decide.",
    next: "When a customer asks for a feature or reports a bug, it shows here first. Questions wait in your Inbox.",
  },
  {
    id: "planned",
    label: "Planned",
    none: "Nothing planned.",
    next: "Choose Build this on a request and it shows here until it ships.",
  },
  {
    id: "shipped",
    label: "Shipped",
    none: "Nothing shipped yet.",
    next: "When the work is finished and customers have it, say so on the request.",
  },
  {
    id: "declined",
    label: "Not now",
    none: "Nothing turned down.",
    next: "A request you say no to stays here, and you can bring it back.",
  },
  {
    id: "junk",
    label: "Junk",
    none: "No junk.",
    next: "Advertising and tests wait here, out of the way of what customers really ask for.",
  },
];
const id = computed(() => (typeof route.query.id === "string" ? route.query.id : ""));
const tab = computed(() => TABS.find((t) => t.id === route.query.state) ?? TABS[0]!);
const product = computed({
  get: () => appInQuery(route.query),
  set: (v) =>
    void router.replace({ query: { ...route.query, app: v || undefined, product: undefined } }),
});
const only = useTopicOnly();
const HEADS: Partial<Record<TopicKind, [string, string]>> = {
  feature: ["Feature requests", "What customers want your apps to do."],
  bug: ["Bug reports", "What customers say is broken in your apps."],
};
const head = computed(
  () =>
    (only.value.kind && HEADS[only.value.kind]) || [
      "Requests",
      "What customers want built or fixed. You decide what happens.",
    ],
);
const listQ = useQuery({
  queryKey: computed(() => reads.topics(tab.value.id, product.value, only.value).queryKey),
  queryFn: () => reads.topics(tab.value.id, product.value, only.value).queryFn(),
  enabled: computed(() => ready.value && !id.value),
  placeholderData: keepPreviousData,
});
const rows = computed(() => listQ.data.value?.topics ?? []);
const counts = computed(() => listQ.data.value?.counts);
const products = computed(() => listQ.data.value?.products ?? []);
/** The chosen stage is in sight on a phone, whichever link opened the page. */
const stages = useTemplateRef<HTMLElement>("stages");
watch(
  [stages, tab],
  () =>
    stages.value
      ?.querySelector("[aria-current]")
      ?.scrollIntoView({ block: "nearest", inline: "center" }),
  { flush: "post" },
);
const people = (n: number) => `${n} ${n === 1 ? "customer" : "customers"}`;

/** The bare list shows every product, so all the news that leads to a request. */
useRequestNews((page) => route.fullPath === "/hub/requests" && page.startsWith("/hub/requests"));

/** Shown here until an app is connected: before that, connecting one is all there is to do. Kept once
    a key is made, since the key is shown only then. */
const made = ref(false);
const connecting = computed(
  () => made.value || (listQ.isSuccess.value && products.value.length === 0),
);

const col = "font-ui text-[0.6875rem] font-medium tracking-wider text-muted uppercase";
const cols = "@2xl:grid-cols-[minmax(0,1fr)_11rem_11rem_3rem]";
</script>

<template>
  <HubShell :top="id ? '' : head[0]" :line="id ? '' : head[1]">
    <HubRequestPage v-if="id" :id="id" />
    <section v-else class="@container flex min-w-0 flex-col gap-6" aria-labelledby="req-h">
      <div class="flex flex-wrap items-start justify-between gap-x-6 gap-y-3" :class="products.length > 1 ? '' : 'max-md:hidden'">
        <div class="flex flex-col gap-1 max-md:hidden">
          <h1 id="req-h" class="m-0 text-h2 font-medium tracking-tight">{{ head[0] }}</h1>
          <p class="m-0 font-ui text-sm text-muted">{{ head[1] }}</p>
        </div>
        <AppSelect v-if="products.length > 1" v-model="product" class="w-56 max-md:w-full" label="App" :options="[{ value: '', label: 'All apps' }, ...products.map((p) => ({ value: p.id, label: p.title }))]" />
      </div>

      <HubFirstApp v-if="connecting && projectsQ.isSuccess.value && !projectsQ.data.value?.projects.length" hint="Each request belongs to one app: the website, web app or phone app whose customers write to you." />
      <section v-else-if="connecting" class="flex flex-col gap-4 rounded-3 bg-raised px-5 py-4 font-ui text-sm shadow-edge" aria-labelledby="connect-h">
        <div class="flex flex-col gap-1">
          <h2 id="connect-h" class="m-0 font-ui text-base font-semibold tracking-normal">Connect your app</h2>
          <p class="m-0 max-w-[65ch] text-muted">Your own code sends what customers write in one of your apps, with that app's key.</p>
        </div>
        <HubRequestKeys :project="product" @changed="made = true; listQ.refetch()" />
      </section>

      <HubSkeleton v-if="listQ.isPending.value" variant="lines" :rows="6" label="Loading requests" />
      <div v-else-if="listQ.isError.value" role="alert" class="flex flex-wrap items-baseline gap-x-4 gap-y-2 rounded-2 border border-danger bg-danger-soft px-4 py-3">
        <p class="m-0 min-w-0 grow font-ui text-sm text-danger">{{ listQ.error.value?.message }}</p>
        <button class="btn outline danger sm" type="button" @click="listQ.refetch()">Try again</button>
      </div>

      <template v-else-if="products.length">
        <!-- One line at any width: a phone scrolls it sideways, edge to edge, so a cut-off name shows there is more. -->
        <nav ref="stages" class="flex gap-6 overflow-x-auto overflow-y-hidden border-b border-line [scrollbar-width:none] max-md:-mx-4 max-md:gap-5 max-md:px-4" aria-label="Which requests">
          <NuxtLink
            v-for="t in TABS.filter((x) => x.id !== 'junk' || counts?.[x.id] || tab.id === x.id)"
            :key="t.id"
            replace
            :to="{ query: { ...route.query, state: t.id === 'decide' ? undefined : t.id } }"
            class="tab flex shrink-0 items-baseline gap-1.5 border-b-2 py-2 font-ui text-sm whitespace-nowrap no-underline focus-visible:-outline-offset-2"
            :class="tab.id === t.id ? 'border-accent font-medium text-fg' : 'border-transparent text-muted hover:text-fg'"
            :aria-current="tab.id === t.id ? 'page' : undefined"
          >
            {{ t.label }}
            <span v-if="counts?.[t.id]" class="text-xs font-normal text-muted tabular-nums">{{ counts[t.id] }}</span>
          </NuxtLink>
        </nav>

        <div v-if="!rows.length" class="flex flex-col gap-2 rounded-2 p-5 shadow-[inset_0_0_0_1px_var(--line)]">
          <p class="m-0 font-ui text-base font-semibold">{{ tab.none }}</p>
          <p class="m-0 font-ui text-sm text-muted">{{ tab.next }}</p>
        </div>

        <div v-else :class="listQ.isPlaceholderData.value ? 'opacity-60' : ''">
          <div aria-hidden="true" class="hidden gap-x-6 border-b border-line-strong px-3 pb-2 @2xl:grid" :class="[cols, col]">
            <span>Request</span><span>Asked in</span><span>Asked by</span><span class="text-right">Latest</span>
          </div>
          <ol class="m-0 list-none p-0">
            <li v-for="x in rows" :key="x.id" class="relative m-0 grid items-center gap-x-6 gap-y-2 border-b border-line px-3 py-4 transition-colors hover:bg-surface" :class="cols">
              <div class="min-w-0">
                <p class="m-0 break-words">
                  <NuxtLink :to="{ query: { ...only, id: x.id } }" class="mr-2 font-ui text-base font-medium text-fg no-underline after:absolute after:inset-0">{{ x.title }}</NuxtLink>
                  <HubWorkTag v-if="x.kind !== 'unsure' && tab.id !== 'junk'" :tags="[x.kind]" class="relative -top-px inline-block" />
                  <HubPriority :priority="x.priority" class="relative -top-px ml-1 inline-block" />
                </p>
                <p v-if="x.status === 'declined'" class="m-0 mt-1 truncate font-ui text-sm text-muted">{{ x.reason }}</p>
                <p v-else-if="x.work" class="m-0 mt-1 flex items-center gap-2 font-ui text-sm text-muted"><HubStage :work="{ ...x.work, team: x.team }" />{{ x.work.status === "done" ? (x.status === "shipped" ? "" : "Shipped yet?") : x.work.held_by[0] || x.work.to || (x.team ? "Anyone" : "") }}</p>
                <p v-else-if="x.said" class="m-0 mt-1 line-clamp-2 max-w-[65ch] font-ui text-sm text-muted @2xl:line-clamp-1">“{{ x.said }}”</p>
                <p v-if="x.like" class="m-0 mt-1 truncate font-ui text-sm">Looks like {{ x.like.title }}</p>
                <p v-else-if="x.status === 'received' && x.kind === 'unsure'" class="m-0 mt-1 font-ui text-sm">Not sure what this is</p>
              </div>
              <p class="m-0 flex min-w-0 font-ui text-sm"><HubProjectChip :project="x.project" /></p>
              <div class="flex items-center gap-2 font-ui text-sm">
                <span class="flex gap-0.5" aria-hidden="true">
                  <HubFace v-for="(n, i) in [...new Set(x.names)]" :key="i" :name="n || 'Someone'" />
                </span>
                <span class="tabular-nums">{{ people(x.customers) }}</span>
                <span class="ml-auto text-xs text-muted tabular-nums @2xl:hidden">{{ age(x.latest) }}</span>
              </div>
              <span class="hidden text-right font-ui text-sm text-muted tabular-nums @2xl:block">{{ age(x.latest) }}</span>
            </li>
          </ol>
        </div>
      </template>
    </section>
  </HubShell>
</template>
