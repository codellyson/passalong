<!-- Everybody who pays, or has paid. What is searched and filtered is in the address. -->
<script setup lang="ts">
import { keepPreviousData, useInfiniteQuery } from "@tanstack/vue-query";
import type { Subscriptions } from "~/types/superadmin";

const { api, ready, overview } = useSuperadmin();
/** Plans an admin gave, which nobody pays for, so they are on a page of their own. */
const given = computed(() => overview.data.value?.given ?? 0);
const { q, pick, set, search } = useListFilters(["state"]);
const state = pick("state");
const STATES = [
  { value: "", label: "Any state" },
  { value: "paying", label: "Paying" },
  { value: "ending", label: "Ending" },
  { value: "ended", label: "Ended" },
];
const { data, error, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } = useInfiniteQuery({
  queryKey: computed(() => [SUPERADMIN_KEY, "subscriptions", q.value, state.value]),
  queryFn: async ({ pageParam }) =>
    (await api<Subscriptions>(
      `/v1/admin/subscriptions?${new URLSearchParams({ q: q.value, state: state.value, cursor: pageParam })}`,
    )) as Subscriptions,
  initialPageParam: "",
  getNextPageParam: (last) => last.next_cursor ?? undefined,
  placeholderData: keepPreviousData,
  enabled: ready,
});
const first = computed(() => data.value?.pages[0]);
const rows = computed(() => data.value?.pages.flatMap((p) => p.subscriptions) ?? []);
const figures = computed(() => {
  const n = first.value?.counts;
  if (!n) return [];
  return [
    { label: "Paying", n: n.paying, state: "paying" },
    { label: "Ending", n: n.ending, state: "ending" },
    { label: "Ended", n: n.ended, state: "ended" },
  ];
});
const split = computed(() => {
  const n = first.value?.counts;
  return n ? `${n.premium} on Premium and ${n.solo} on Solo now.` : "";
});
</script>

<template>
  <SuperadminShell title="Subscriptions" lede="Plans people pay for, by card or by invoice. Amounts aren't kept here.">
    <p v-if="first?.mode === 'test'" class="m-0 rounded-2 bg-warn-soft px-4 py-3 font-ui text-sm text-warn">Payments are in test mode here, so nobody is charged.</p>
    <p v-else-if="first?.mode === 'unset'" class="m-0 rounded-2 bg-warn-soft px-4 py-3 font-ui text-sm text-warn">Payments aren't set up here, so nobody can subscribe.</p>

    <section v-if="first" class="flex flex-col gap-3" aria-label="How many">
      <dl class="m-0 grid grid-cols-3 gap-x-6">
        <div v-for="f in figures" :key="f.state" class="relative flex flex-col">
          <dt class="font-ui text-sm text-muted">
            <button type="button" class="linkish text-left after:absolute after:inset-0" :aria-pressed="state === f.state" @click="set({ state: state === f.state ? '' : f.state })">{{ f.label }}</button>
          </dt>
          <dd class="m-0 mt-auto font-ui text-3xl leading-tight font-medium text-fg tabular-nums">{{ f.n }}</dd>
        </div>
      </dl>
      <p class="m-0 font-ui text-sm text-muted">{{ split }}</p>
      <p v-if="given" class="m-0 font-ui text-sm text-muted">{{ given === 1 ? "1 plan was" : `${given} plans were` }} given free and {{ given === 1 ? "isn't" : "aren't" }} counted here. <NuxtLink to="/plans">See plans given</NuxtLink></p>
    </section>

    <div class="flex flex-wrap items-center gap-3" role="search">
      <input class="grow basis-64 rounded-1 border border-line-strong bg-raised px-2 py-1.5 font-ui text-sm text-fg" type="text" inputmode="search" :value="q" placeholder="Filter by name or email" aria-label="Filter the subscriptions" @input="search" />
      <AppSelect class="w-52 max-md:w-full" label="State" :model-value="state" :options="STATES" @update:model-value="set({ state: $event })" />
    </div>
    <p v-if="error" role="alert" class="m-0 flex flex-wrap items-center gap-3 font-ui text-sm text-danger">
      {{ error.message }} <button class="btn sm" type="button" @click="refetch()">Try again</button>
    </p>
    <HubSkeleton v-else-if="!data" variant="lines" :rows="6" label="Loading subscriptions" />
    <p v-else-if="!rows.length" class="m-0 font-ui text-sm text-muted">{{ q || state ? "No subscription matches." : "Nobody has subscribed yet." }}</p>
    <div v-else class="flex flex-col gap-3">
      <table class="w-full table-fixed border-collapse" aria-label="Subscriptions">
        <thead>
          <tr>
            <th :class="TABLE_HEAD">Who</th>
            <th :class="TABLE_HEAD" class="w-24 max-md:hidden">Plan</th>
            <th :class="TABLE_HEAD" class="w-24 max-md:hidden">People</th>
            <th :class="TABLE_HEAD" class="w-40 max-md:hidden">Since</th>
            <th :class="TABLE_HEAD" class="w-64 max-md:w-36">State</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="s in rows" :key="s.kind + s.id" class="group relative">
            <td :class="TABLE_CELL">
              <NuxtLink v-if="s.account_id" :to="`/accounts/${s.account_id}`" class="block truncate max-md:whitespace-normal max-md:[overflow-wrap:anywhere] font-medium text-fg no-underline group-hover:underline after:absolute after:inset-0">{{ s.name }}</NuxtLink>
              <span v-else class="block truncate max-md:whitespace-normal max-md:[overflow-wrap:anywhere] font-medium text-fg">{{ s.name }}</span>
              <span class="block truncate max-md:whitespace-normal max-md:[overflow-wrap:anywhere] text-muted">{{ s.email || "No owner" }}</span>
            </td>
            <td :class="TABLE_CELL" class="text-fg max-md:hidden">{{ planName(s.plan) }}</td>
            <td :class="TABLE_CELL" class="text-muted tabular-nums max-md:hidden">{{ s.kind === "team" ? `${s.members} of ${s.seats}` : "1" }}</td>
            <td :class="TABLE_CELL" class="text-muted tabular-nums max-md:hidden">{{ s.since ? day(s.since) : "Unknown" }}</td>
            <td :class="TABLE_CELL">
              <span v-if="s.state === 'paying'" class="text-ok">Paying<span v-if="s.invoiced" class="block text-muted">By invoice, until {{ day(s.ends) }}</span></span>
              <span v-else-if="s.state === 'ending'" class="text-warn">Ends {{ day(s.ends) }}</span>
              <span v-else class="text-muted">Ended</span>
            </td>
          </tr>
        </tbody>
      </table>
      <button v-if="hasNextPage" class="btn self-start" type="button" :disabled="isFetchingNextPage" @click="fetchNextPage()">{{ isFetchingNextPage ? "Loading…" : "Show more" }}</button>
    </div>
  </SuperadminShell>
</template>
