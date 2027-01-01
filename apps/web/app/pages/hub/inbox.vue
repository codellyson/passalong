<!--
  Every conversation with a customer, from a website chat or the team's own app: who is waiting for a
  reply, longest first, and all of them (docs/REQUESTS.md). Deciding what to build is Requests.
  One conversation is HubRequestPage, at `?id=` (what they asked) and `?who=` (whose it is).
-->
<script setup lang="ts">
import { keepPreviousData, useQuery } from "@tanstack/vue-query";
import type { InboxTab } from "~/types/requests";
import { dayName } from "~/utils/news";
import { counted, waitedFor } from "~/utils/phone";
import { age } from "~/utils/projects";

usePage({
  title: "Inbox · Passalong",
  description: "What customers write to you, and who is waiting for a reply.",
  noindex: true,
});

const { ready, reads } = useHub();
const route = useRoute();
const router = useRouter();

const TABS: { id: InboxTab; label: string; none: string }[] = [
  { id: "waiting", label: "Waiting for a reply", none: "No one is waiting for a reply." },
  { id: "all", label: "All conversations", none: "No conversations yet." },
];
const id = computed(() => (typeof route.query.id === "string" ? route.query.id : ""));
const tab = computed(() => TABS.find((t) => t.id === route.query.state) ?? TABS[0]!);
const product = computed({
  get: () => appInQuery(route.query),
  set: (v) =>
    void router.replace({ query: { ...route.query, app: v || undefined, product: undefined } }),
});
const listQ = useQuery({
  queryKey: computed(() => reads.inbox(tab.value.id, product.value).queryKey),
  queryFn: () => reads.inbox(tab.value.id, product.value).queryFn(),
  enabled: computed(() => ready.value && !id.value),
  placeholderData: keepPreviousData,
});
const rows = computed(() => listQ.data.value?.conversations ?? []);
const products = computed(() => listQ.data.value?.products ?? []);
/** All of them holds any news about a customer. The first list holds replies and questions. */
useRequestNews(
  (page) => !product.value && (tab.value.id === "all" || page.startsWith("/hub/inbox?id=")),
);

const now = ref(Date.now());
let tick: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  tick = setInterval(() => (now.value = Date.now()), 60_000);
});
onBeforeUnmount(() => clearInterval(tick));
/** Who is waiting, whichever list this is: what the top of the page on a phone says. */
const waitingQ = useQuery({
  queryKey: computed(() => reads.inbox("waiting", product.value).queryKey),
  queryFn: () => reads.inbox("waiting", product.value).queryFn(),
  enabled: computed(() => ready.value && !id.value),
  placeholderData: keepPreviousData,
});
const waiting = computed(() => waitingQ.data.value?.conversations ?? []);
const longest = computed(() => waiting.value.toSorted((a, b) => a.at.localeCompare(b.at))[0]);
const top = computed(() => {
  if (id.value) return "";
  if (!waitingQ.data.value) return "Inbox";
  if (!longest.value) return "Nobody is waiting";
  const first = longest.value.name.trim().split(/\s+/)[0] || "Somebody";
  return `${first} has waited ${waitedFor(longest.value.at, now.value)}`;
});
const line = computed(() => {
  if (id.value || !waitingQ.data.value) return "";
  const more = (waitingQ.data.value.waiting ?? 0) - 1;
  if (more < 0) return "What customers write to you shows here.";
  if (!more) return "Nobody else is waiting for a reply.";
  return `${counted(more, "more", "more")} ${more === 1 ? "is" : "are"} waiting for a reply.`;
});
/** On a phone, what was dealt with today goes under who is waiting. Read only there. */
const phone = ref(false);
onMounted(() => {
  phone.value = matchMedia("(max-width: 47.99rem)").matches;
});
const allQ = useQuery({
  queryKey: computed(() => reads.inbox("all", product.value).queryKey),
  queryFn: () => reads.inbox("all", product.value).queryFn(),
  enabled: computed(() => ready.value && phone.value && !id.value),
});
const answered = computed(() =>
  tab.value.id === "waiting"
    ? (allQ.data.value?.conversations ?? [])
        .filter(
          (x) =>
            !x.waiting &&
            (x.author === "team" || x.state === "resolved") &&
            dayName(x.at, now.value) === "Today",
        )
        .slice(0, 5)
    : [],
);
const open = (x: { id: string; topic: string }) => ({
  query: { ...route.query, id: x.topic, who: x.id, reply: undefined },
});

const col = "font-ui text-[0.6875rem] font-medium tracking-wider text-muted uppercase";
const cols = "@2xl:grid-cols-[minmax(0,1fr)_11rem_9rem_3rem]";
</script>

<template>
  <HubShell :top="top" :line="line">
    <template v-if="!id" #tabs>
      <NuxtLink v-for="t in TABS" :key="t.id" replace :to="{ query: { ...route.query, state: t.id === 'waiting' ? undefined : t.id } }" class="phone-tab" :data-on="tab.id === t.id || undefined" :aria-current="tab.id === t.id ? 'page' : undefined">{{ t.id === "all" ? "Everything" : waitingQ.data.value?.waiting ? `Waiting, ${waitingQ.data.value.waiting}` : "Waiting" }}</NuxtLink>
    </template>
    <HubRequestPage v-if="id" :id="id" inbox />
    <section v-else class="@container flex min-w-0 flex-col gap-6" aria-labelledby="inbox-h">
      <div class="flex flex-wrap items-start justify-between gap-x-6 gap-y-3" :class="products.length > 1 ? '' : 'max-md:hidden'">
        <div class="flex flex-col gap-1 max-md:hidden">
          <h1 id="inbox-h" class="m-0 text-h2 font-medium tracking-tight">Inbox</h1>
          <p class="m-0 font-ui text-sm text-muted">What customers write to you, from your website chat and your apps.</p>
        </div>
        <AppSelect v-if="products.length > 1" v-model="product" class="w-56 max-md:w-full" label="App" :options="[{ value: '', label: 'All apps' }, ...products.map((p) => ({ value: p.id, label: p.title }))]" />
      </div>

      <HubSkeleton v-if="listQ.isPending.value" variant="lines" :rows="6" label="Loading conversations" />
      <div v-else-if="listQ.isError.value" role="alert" class="flex flex-wrap items-baseline gap-x-4 gap-y-2 rounded-2 border border-danger bg-danger-soft px-4 py-3">
        <p class="m-0 min-w-0 grow font-ui text-sm text-danger">{{ listQ.error.value?.message }}</p>
        <button class="btn outline danger sm" type="button" @click="listQ.refetch()">Try again</button>
      </div>

      <template v-else>
        <nav class="flex gap-6 overflow-x-auto overflow-y-hidden border-b border-line [scrollbar-width:none] max-md:hidden" aria-label="Which conversations">
          <NuxtLink
            v-for="t in TABS"
            :key="t.id"
            replace
            :to="{ query: { ...route.query, state: t.id === 'waiting' ? undefined : t.id } }"
            class="tab flex shrink-0 items-baseline gap-1.5 border-b-2 py-2 font-ui text-sm whitespace-nowrap no-underline focus-visible:-outline-offset-2"
            :class="tab.id === t.id ? 'border-accent font-medium text-fg' : 'border-transparent text-muted hover:text-fg'"
            :aria-current="tab.id === t.id ? 'page' : undefined"
          >
            {{ t.label }}
            <span v-if="t.id === 'waiting' && listQ.data.value?.waiting" class="text-xs font-normal text-muted tabular-nums">{{ listQ.data.value.waiting }}</span>
          </NuxtLink>
        </nav>

        <div v-if="!rows.length" class="flex flex-col gap-2 rounded-2 p-5 shadow-[inset_0_0_0_1px_var(--line)] max-md:p-0 max-md:shadow-none">
          <p class="m-0 font-ui text-base font-semibold">{{ tab.none }}</p>
          <p class="m-0 font-ui text-sm text-muted">{{ products.length ? "When a customer writes from your website chat or your app, it shows here." : "Add a website chat or connect your app, and what customers write shows here." }}</p>
          <NuxtLink v-if="!products.length" to="/hub/channels" class="btn sm mt-2 self-start">Open Channels</NuxtLink>
        </div>

        <div v-else :class="listQ.isPlaceholderData.value ? 'opacity-60' : ''">
          <ol class="m-0 -mx-4 -mt-4 list-none p-0 md:hidden">
            <HubInboxRow v-for="x in rows" :key="x.id" :row="x" :to="open(x)" :now="now" :app="products.length > 1 && !product" />
          </ol>
          <div class="max-md:hidden">
          <div aria-hidden="true" class="hidden gap-x-6 border-b border-line-strong px-3 pb-2 @2xl:grid" :class="[cols, col]">
            <span>Customer</span><span>App</span><span>Wrote from</span><span class="text-right">Latest</span>
          </div>
          <ol class="m-0 list-none p-0">
            <li v-for="x in rows" :key="x.id" class="relative m-0 grid items-center gap-x-6 gap-y-2 border-b border-line px-3 py-4 transition-colors hover:bg-surface" :class="cols">
              <div class="flex min-w-0 items-start gap-3">
                <HubFace :name="x.name || 'Someone'" class="mt-0.5 shrink-0" />
                <div class="min-w-0 grow">
                  <p class="m-0 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <NuxtLink :to="{ query: { ...route.query, id: x.topic, who: x.id } }" class="min-w-0 font-ui text-base font-medium break-words text-fg no-underline after:absolute after:inset-0">{{ x.name || "Someone" }}</NuxtLink>
                    <HubPriority :priority="x.priority" />
                    <span v-if="tab.id === 'all' && x.waiting" class="font-ui text-xs font-medium">Needs reply</span>
                    <span v-else-if="x.state === 'resolved'" class="font-ui text-xs text-muted">Resolved</span>
                  </p>
                  <p class="m-0 mt-1 line-clamp-2 max-w-[65ch] font-ui text-sm break-words text-muted @2xl:line-clamp-1">{{ x.author === "team" ? "Team: " : "" }}{{ x.said || "Sent a file" }}</p>
                </div>
              </div>
              <p class="m-0 flex min-w-0 font-ui text-sm max-@2xl:ps-8"><HubProjectChip :project="x.project" /></p>
              <p class="m-0 flex min-w-0 items-baseline gap-2 font-ui text-sm text-muted max-@2xl:ps-8">
                <span class="truncate">{{ x.chat ? x.chat_name || "Website chat" : "Your app" }}</span>
                <span class="ml-auto text-xs tabular-nums @2xl:hidden">{{ age(x.at) }}</span>
              </p>
              <span class="hidden text-right font-ui text-sm text-muted tabular-nums @2xl:block">{{ age(x.at) }}</span>
            </li>
          </ol>
          </div>
        </div>
        <section v-if="answered.length" class="md:hidden" aria-labelledby="answered-h">
          <h2 id="answered-h" class="m-0 font-ui text-sm font-medium tracking-normal text-muted">Answered today</h2>
          <ol class="m-0 -mx-4 list-none p-0">
            <HubInboxRow v-for="x in answered" :key="x.id" :row="x" :to="open(x)" :now="now" :app="products.length > 1 && !product" />
          </ol>
        </section>
      </template>
    </section>
  </HubShell>
</template>
