<!--
  What a team's own customers ask for in that team's products (never requests about Passalong), sent
  in by the team's app and waiting here, off the board, until a person decides (docs/REQUESTS.md).
  The list is this page; one request is HubRequestPage, at `?id=`.
-->
<script setup lang="ts">
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/vue-query";
import type { TopicTab } from "~/types/requests";
import { age } from "~/utils/projects";

usePage({
  title: "Requests · Passalong",
  description: "What customers ask for in your products.",
  noindex: true,
});

const { ready, reads, notificationsQ, markRead } = useHub();
const queries = useQueryClient();
const route = useRoute();
const router = useRouter();

const TABS: { id: TopicTab; label: string; none: string; next: string }[] = [
  {
    id: "received",
    label: "To decide",
    none: "Nothing to decide.",
    next: "When a customer asks for something in your app or your website chat, it shows here first.",
  },
  {
    id: "reply",
    label: "Needs reply",
    none: "No one is waiting on a reply.",
    next: "When a customer writes on their request, it shows here until you answer.",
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
const chat = computed(() => route.query.setup === "chat");
const apps = computed(() => Boolean(route.query.connect));
const id = computed(() => (typeof route.query.id === "string" ? route.query.id : ""));
const tab = computed(() => TABS.find((t) => t.id === route.query.state) ?? TABS[0]!);
const product = computed({
  get: () => (typeof route.query.product === "string" ? route.query.product : ""),
  set: (v) => void router.replace({ query: { ...route.query, product: v || undefined } }),
});
const only = useTopicOnly();
const HEADS = {
  feature: ["Feature requests", "What customers want your products to do."],
  bug: ["Bug reports", "What customers say is broken in your products."],
  question: ["Questions", "What customers want to know about your products."],
};
const head = computed(() =>
  only.value.from
    ? ["Chat", "What customers write to you, from every chat you have."]
    : only.value.kind
      ? HEADS[only.value.kind]
      : ["Requests", "What customers ask for in your products."],
);
const listQ = useQuery({
  queryKey: computed(() => reads.topics(tab.value.id, product.value, only.value).queryKey),
  queryFn: () => reads.topics(tab.value.id, product.value, only.value).queryFn(),
  enabled: computed(() => ready.value && !id.value && !chat.value && !apps.value),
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
/** The chats on this page: one to a project, or the one it is narrowed to. */
const chatsQ = useQuery({
  ...reads.chats(),
  enabled: computed(() => ready.value && Boolean(only.value.from)),
});
const chats = computed(() =>
  (chatsQ.data.value?.chats ?? []).filter((x) => !product.value || x.project.id === product.value),
);
const people = (n: number) => `${n} ${n === 1 ? "customer" : "customers"}`;

/** Its news is read once you are where it leads; the bare list shows every product, so all of it. */
watch(
  () =>
    (notificationsQ.data.value?.notifications ?? []).filter(
      (n) =>
        (n.kind === "requested" || n.kind === "request_reply") &&
        !n.read &&
        (n.page === route.fullPath || route.fullPath === "/hub/requests"),
    ),
  (news) => {
    if (news.length && document.visibilityState === "visible") void markRead(news.map((n) => n.id));
  },
  { immediate: import.meta.client },
);

/** Shown here until an app is connected: before that, connecting one is all there is to do. Kept once
    a key is made, since the key is shown only then. */
const made = ref(false);
const connecting = computed(
  () => !only.value.from && (made.value || (listQ.isSuccess.value && products.value.length === 0)),
);

const col = "font-ui text-[0.6875rem] font-medium tracking-wider text-muted uppercase";
const cols = "@2xl:grid-cols-[minmax(0,1fr)_11rem_11rem_3rem]";
</script>

<template>
  <HubShell>
    <HubRequestPage v-if="id" :id="id" />
    <HubRequestChat v-else-if="chat" :project="product" />
    <section v-else-if="apps" class="flex min-w-0 flex-col gap-6" aria-labelledby="apps-h">
      <div class="flex flex-col gap-1">
        <h1 id="apps-h" class="m-0 text-h2 font-medium tracking-tight">Connected apps</h1>
        <p class="m-0 font-ui text-sm text-muted">Apps that send customer requests to Passalong.</p>
      </div>
      <HubConnectedApps v-model:project="product" />
      <HubRequestKeys v-model:project="product" @changed="queries.invalidateQueries({ queryKey: ['product-apps'] })" />
    </section>

    <section v-else class="@container flex min-w-0 flex-col gap-6" aria-labelledby="req-h">
      <div class="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div class="flex flex-col gap-1">
          <h1 id="req-h" class="m-0 text-h2 font-medium tracking-tight">{{ head[0] }}</h1>
          <p class="m-0 font-ui text-sm text-muted">{{ head[1] }}</p>
        </div>
        <AppSelect v-if="products.length > 1" v-model="product" class="w-56 max-md:w-full" label="Product" :options="[{ value: '', label: 'All products' }, ...products.map((p) => ({ value: p.id, label: p.title }))]" />
      </div>

      <details v-if="only.from && !id && chats.length" class="group rounded-3 bg-raised px-5 font-ui text-sm shadow-edge">
        <summary class="-mx-5 flex cursor-pointer list-none items-center gap-2 rounded-3 px-5 py-3 font-medium focus-visible:-outline-offset-2 [&::-webkit-details-marker]:hidden">
          <AppIcon name="reveal" :size="14" class="-rotate-90 text-muted transition-transform group-open:rotate-0 motion-reduce:transition-none" />
          Chat links<span class="font-normal text-muted tabular-nums">{{ chats.length }}</span>
        </summary>
      <ul class="m-0 list-none border-t border-line p-0" aria-label="Your chats">
        <li v-for="x in chats" :key="x.project.id" class="m-0 flex flex-wrap items-center gap-x-6 gap-y-3 border-line py-4 not-first:border-t">
          <div class="flex min-w-0 grow basis-64 flex-col gap-1">
            <p class="m-0 flex flex-wrap items-center gap-x-3 gap-y-1"><span class="text-base font-semibold">{{ x.name }}</span><HubProjectChip :project="x.project" /></p>
            <a v-if="x.url" :href="x.url" target="_blank" rel="noopener" class="self-start break-all text-muted">{{ x.url.replace(/^https?:\/\//, "") }}</a>
            <p v-else class="m-0 text-muted">Its link is off. Customers write from your website.</p>
          </div>
          <div class="flex gap-3">
            <button v-if="x.url" class="btn sm" type="button" @click="copy(x.url, $event.currentTarget)"><AppIcon name="copy" /><span data-label>Copy link</span></button>
            <NuxtLink class="btn sm" :to="{ query: { setup: 'chat', product: x.project.id } }" :aria-label="`Settings for ${x.name}`">Settings</NuxtLink>
          </div>
        </li>
      </ul>
      </details>

      <HubRequestKeys v-if="connecting" :project="product" @changed="made = true; listQ.refetch()" />

      <HubSkeleton v-if="listQ.isPending.value" variant="lines" :rows="6" label="Loading requests" />
      <div v-else-if="listQ.isError.value" role="alert" class="flex flex-wrap items-baseline gap-x-4 gap-y-2 rounded-2 border border-danger bg-danger-soft px-4 py-3">
        <p class="m-0 min-w-0 grow font-ui text-sm text-danger">{{ listQ.error.value?.message }}</p>
        <button class="btn outline danger sm" type="button" @click="listQ.refetch()">Try again</button>
      </div>

      <template v-else-if="products.length || only.from">
        <!-- One line at any width: a phone scrolls it sideways, edge to edge, so a cut-off name shows there is more. -->
        <nav ref="stages" class="flex gap-6 overflow-x-auto overflow-y-hidden border-b border-line [scrollbar-width:none] max-md:-mx-4 max-md:gap-5 max-md:px-4" aria-label="Which requests">
          <NuxtLink
            v-for="t in TABS.filter((x) => (x.id !== 'junk' && x.id !== 'reply') || counts?.[x.id] || tab.id === x.id)"
            :key="t.id"
            replace
            :to="{ query: { ...route.query, state: t.id === 'received' ? undefined : t.id } }"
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
          <p class="m-0 font-ui text-sm text-muted">{{ only.from && tab.id === "received" ? "When a customer writes in your chat, it shows here first." : tab.next }}</p>
          <NuxtLink v-if="only.from && tab.id === 'received' && chatsQ.isSuccess.value && !chats.length" :to="{ query: { setup: 'chat' } }" class="btn sm mt-2 self-start">Chat settings</NuxtLink>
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
