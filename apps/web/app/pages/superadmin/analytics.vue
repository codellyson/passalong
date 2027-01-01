<!-- How businesses use support: the totals by day, who needs a look, and every business's own numbers. -->
<script setup lang="ts">
import { keepPreviousData, useQuery } from "@tanstack/vue-query";
import { howLong } from "#api/sentences";
import type { Analytics, Look } from "~/types/superadmin";

const { api, ready } = useSuperadmin();
const { pick, set } = useListFilters(["days"]);
const SPANS = ["7", "30", "90"].map((n) => ({ value: n, label: `Last ${n} days` }));
const asked = pick("days");
const days = computed(() => (SPANS.some((s) => s.value === asked.value) ? asked.value : "30"));
const { data, error, refetch } = useQuery({
  queryKey: computed(() => [SUPERADMIN_KEY, "analytics", days.value]),
  queryFn: async () =>
    (await api<Analytics>(`/v1/admin/analytics?days=${days.value}`)) as Analytics,
  placeholderData: keepPreviousData,
  enabled: ready,
});

const say = (n: number) => n.toLocaleString("en-GB");
const ONE = { visits: "visit", conversations: "conversation", messages: "message" } as const;
/** What is counted by day, each with bars of its own, because their sizes are nothing alike. */
const charts = computed(() => {
  const v = data.value;
  if (!v) return [];
  return (["visits", "conversations", "messages"] as const).map((key) => ({
    key,
    label: { visits: "Visits", conversations: "Conversations", messages: "Messages" }[key],
    n: say(v.now[key] ?? 0),
    note:
      v.before[key] !== null
        ? `${say(v.before[key])} before`
        : v.visits_since
          ? `Counted since ${day(v.visits_since)}`
          : "None counted yet",
    days: v.by_day.map((d) => ({ day: d.day, n: d[key] })),
  }));
});
const short = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
const at = reactive<Record<string, number | null>>({});
const pointed = (c: (typeof charts.value)[number]) => {
  const d = c.days[at[c.key] ?? -1];
  return d ? `${short(d.day)}: ${say(d.n)} ${ONE[c.key]}${d.n === 1 ? "" : "s"}` : c.note;
};
/** The visits are the top of the page on a phone: how many, and how that compares. */
const visits = computed(() => charts.value.find((c) => c.key === "visits"));
const moreOrLess = (now: number | null, was: number | null) => {
  if (now === null || !was) return "";
  const by = Math.round(((now - was) / was) * 100);
  return by ? `${say(Math.abs(by))}% ${by > 0 ? "more" : "fewer"}` : "the same";
};
const visitsLine = computed(() => {
  const c = visits.value;
  if (!c || !data.value) return "";
  if (at.visits !== null && at.visits !== undefined) return pointed(c);
  const { now, before, visits_since } = data.value;
  const than = moreOrLess(now.visits, before.visits);
  if (than) return `chat visits, ${than === "the same" ? "the same as" : `${than} than`} before`;
  return visits_since ? `chat visits since ${day(visits_since)}` : "chat visits, none counted yet";
});
/** The same numbers as on a laptop, four to a phone's width. */
const tiles = computed(() => {
  const v = data.value;
  if (!v) return [];
  const talk = (["conversations", "messages"] as const).map((key) => ({
    n: say(v.now[key] ?? 0),
    label: `${key}${moreOrLess(v.now[key], v.before[key]) ? ", " : ""}`,
    than: moreOrLess(v.now[key], v.before[key]),
    up: (v.now[key] ?? 0) > (v.before[key] ?? 0),
  }));
  const plain = { than: "", up: false };
  return [
    ...talk,
    {
      n: v.now.reply === null ? "–" : howLong(v.now.reply),
      label: "usual first reply",
      ...plain,
    },
    {
      n: v.now.rating === null ? "–" : `${v.now.rating.toFixed(1)} of 5`,
      label: v.now.rating === null ? "no ratings yet" : "average rating",
      ...plain,
    },
  ];
});
const figures = computed(() => {
  const v = data.value;
  if (!v) return [];
  const [reply, was] = [v.now.reply, v.before.reply];
  const [rating, rated] = [v.now.rating, v.before.rating];
  return [
    {
      label: "First reply",
      n: reply === null ? "–" : howLong(reply),
      note: was === null ? "Half are answered faster" : `${howLong(was)} before`,
    },
    {
      label: "Rating of 5",
      n: rating === null ? "–" : rating.toFixed(1),
      note: rating === null ? "No ratings yet" : rated === null ? "" : `${rated.toFixed(1)} before`,
    },
  ];
});

const FEW = 6;
const everyone = ref(false);
const look = computed(() => data.value?.look ?? []);
const age = (x: Look) => plural(Math.floor((Date.now() - Date.parse(x.since)) / 864e5), "day");
const why = (x: Look) => {
  if (x.why === "quiet") return `No visits for ${age(x)}. The chat may be off their website.`;
  if (x.why === "unused") return `The chat was made ${age(x)} ago and isn't on a website yet.`;
  return x.n === 1
    ? `1 customer has waited ${age(x)}.`
    : `${x.n} customers are waiting, the longest for ${age(x)}.`;
};
</script>

<template>
  <SuperadminShell title="Analytics" lede="How businesses use website chat and the API to support their customers. Counts only, and never what anybody wrote.">
    <template v-if="visits" #cover>
      <h1 class="sr-only">Analytics</h1>
      <p class="m-0 mt-5 font-ui text-[4rem] leading-none font-medium tracking-[-0.05em]">{{ visits.n }}</p>
      <p class="m-0 mt-2 font-ui text-[0.9375rem]" aria-live="polite">{{ visitsLine }}</p>
      <SuperadminDayBars v-model="at.visits" :days="visits.days" coral class="mt-5 h-36" />
    </template>
    <div v-if="data" class="flex items-center justify-between gap-4 md:hidden">
      <span class="font-ui text-base font-medium">Last {{ days }} days</span>
      <div class="flex rounded-2 bg-surface p-[3px]" role="group" aria-label="How far back">
        <button v-for="x in SPANS" :key="x.value" type="button" class="min-h-9 min-w-10 cursor-pointer rounded-[0.5625rem] border-0 px-2.5 font-ui text-sm font-medium" :class="days === x.value ? 'bg-fg text-bg' : 'bg-transparent text-fg'" :aria-pressed="days === x.value" :aria-label="x.label" @click="set({ days: x.value === '30' ? '' : x.value })">{{ x.value }}</button>
      </div>
    </div>
    <div class="flex flex-wrap items-center gap-x-4 gap-y-2 max-md:hidden">
      <AppSelect class="w-40" label="How far back" :model-value="days" :options="SPANS" @update:model-value="set({ days: $event === '30' ? '' : $event })" />
      <span class="font-ui text-sm text-muted">Compared with the {{ days }} days before</span>
    </div>
    <p v-if="error" role="alert" class="m-0 flex flex-wrap items-center gap-3 font-ui text-sm text-danger">
      {{ error.message }} <button class="btn sm" type="button" @click="refetch()">Try again</button>
    </p>
    <HubSkeleton v-else-if="!data" variant="lines" :rows="8" label="Loading analytics" />
    <template v-else>
      <dl class="m-0 grid grid-cols-2 gap-x-5 gap-y-4 border-b border-line pb-5 md:hidden">
        <div v-for="t in tiles" :key="t.label" class="flex flex-col-reverse justify-end">
          <dt class="font-ui text-sm text-muted">{{ t.label }}<span :class="t.up ? 'text-ok' : ''">{{ t.than }}</span></dt>
          <dd class="m-0 font-ui text-[1.625rem] leading-tight font-medium tracking-tight text-fg tabular-nums">{{ t.n }}</dd>
        </div>
      </dl>
      <div class="grid gap-x-8 gap-y-8 max-md:hidden md:grid-cols-3">
        <section v-for="c in charts" :key="c.key" :aria-labelledby="`by-${c.key}`" class="flex min-w-0 flex-col">
          <h2 :id="`by-${c.key}`" class="m-0 font-ui text-sm font-normal text-muted">{{ c.label }}</h2>
          <p class="m-0 font-ui text-3xl leading-tight font-medium text-fg tabular-nums">{{ c.n }}</p>
          <p class="m-0 mb-3 truncate font-ui text-sm text-muted tabular-nums">{{ pointed(c) }}</p>
          <SuperadminDayBars v-model="at[c.key]" :days="c.days" class="h-28" />
        </section>
      </div>

      <dl class="m-0 grid grid-cols-2 gap-x-8 gap-y-6 max-md:hidden md:grid-cols-3">
        <div v-for="f in figures" :key="f.label" class="flex flex-col">
          <dt class="font-ui text-sm text-muted">{{ f.label }}</dt>
          <dd class="m-0 font-ui text-3xl leading-tight font-medium text-fg tabular-nums">{{ f.n }}</dd>
          <dd v-if="f.note" class="m-0 font-ui text-sm text-muted">{{ f.note }}</dd>
        </div>
      </dl>

      <section aria-labelledby="look" class="flex flex-col gap-2">
        <h2 id="look" class="m-0 font-ui text-base font-semibold text-fg">Needs a look</h2>
        <p v-if="!look.length" class="m-0 font-ui text-sm text-muted">Nothing needs a look right now.</p>
        <ul v-else class="m-0 flex list-none flex-col p-0">
          <li v-for="(x, i) in everyone ? look : look.slice(0, FEW)" :key="i" class="group relative m-0 flex flex-col border-b border-line py-3 font-ui text-sm">
            <span>
              <NuxtLink v-if="x.account_id" :to="`/accounts/${x.account_id}`" class="font-medium text-fg no-underline group-hover:underline after:absolute after:inset-0">{{ x.app }}</NuxtLink>
              <span v-else class="font-medium text-fg">{{ x.app }}</span>
              <span v-if="x.business !== x.app" class="text-muted"> by {{ x.business }}</span>
            </span>
            <span :class="x.why === 'waiting' ? 'text-warn' : 'text-muted'">{{ why(x) }}</span>
          </li>
        </ul>
        <button v-if="look.length > FEW" class="btn sm self-start" type="button" @click="everyone = !everyone">{{ everyone ? "Show fewer" : `Show all ${look.length}` }}</button>
      </section>

      <section aria-labelledby="businesses" class="flex flex-col gap-3">
        <h2 id="businesses" class="m-0 font-ui text-base font-semibold text-fg">By business</h2>
        <SuperadminAnalyticsTable v-if="data.businesses.length" :businesses="data.businesses" />
        <p v-else class="m-0 font-ui text-sm text-muted">No customer has written in or visited in this time.</p>
      </section>
    </template>
  </SuperadminShell>
</template>
