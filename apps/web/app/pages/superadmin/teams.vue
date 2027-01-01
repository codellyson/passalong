<!-- Every team, newest first, each opening its owner. -->
<script setup lang="ts">
import { keepPreviousData, useInfiniteQuery } from "@tanstack/vue-query";
import type { TeamList } from "~/types/superadmin";

const { api, ready } = useSuperadmin();
const { q, pick, set, search } = useListFilters(["plan"]);
const plan = pick("plan");
const ANY = [
  { value: "", label: "Any plan" },
  ...PLANS.filter((p) => p.id !== "solo").map((p) => ({ value: p.id, label: p.label })),
];
const { data, error, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } = useInfiniteQuery({
  queryKey: computed(() => [SUPERADMIN_KEY, "teams", q.value, plan.value]),
  queryFn: async ({ pageParam }) =>
    (await api<TeamList>(
      `/v1/admin/teams?${new URLSearchParams({ q: q.value, plan: plan.value, cursor: pageParam })}`,
    )) as TeamList,
  initialPageParam: "",
  getNextPageParam: (last) => last.next_cursor ?? undefined,
  placeholderData: keepPreviousData,
  enabled: ready,
});
const rows = computed(() => data.value?.pages.flatMap((p) => p.teams) ?? []);
const total = computed(() => data.value?.pages[0]?.total ?? 0);
</script>

<template>
  <SuperadminShell title="Teams">
    <div class="flex flex-wrap items-center gap-3" role="search">
      <input class="grow basis-64 rounded-1 border border-line-strong bg-raised px-2 py-1.5 font-ui text-sm text-fg" type="text" inputmode="search" :value="q" placeholder="Filter by team or owner's email" aria-label="Filter the teams" @input="search" />
      <AppSelect class="w-36 max-md:w-full" label="Plan" :model-value="plan" :options="ANY" @update:model-value="set({ plan: $event })" />
    </div>
    <p v-if="error" role="alert" class="m-0 flex flex-wrap items-center gap-3 font-ui text-sm text-danger">
      {{ error.message }} <button class="btn sm" type="button" @click="refetch()">Try again</button>
    </p>
    <HubSkeleton v-else-if="!data" variant="lines" :rows="8" label="Loading teams" />
    <div v-else class="flex flex-col gap-3">
      <p class="m-0 font-ui text-sm text-muted" aria-live="polite">{{ total ? plural(total, "team") : q || plan ? "No team matches." : "No teams yet." }}</p>
      <table v-if="rows.length" class="w-full table-fixed border-collapse" aria-label="Teams">
        <thead>
          <tr>
            <th :class="TABLE_HEAD">Team</th>
            <th :class="TABLE_HEAD" class="w-24">Plan</th>
            <th :class="TABLE_HEAD" class="w-20 max-md:hidden">People</th>
            <th :class="TABLE_HEAD" class="w-16 max-md:hidden">Apps</th>
            <th :class="TABLE_HEAD" class="w-16 max-md:hidden">Work</th>
            <th :class="TABLE_HEAD" class="w-28 max-md:hidden">Made</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="t in rows" :key="t.id" class="group relative">
            <td :class="TABLE_CELL">
              <NuxtLink v-if="t.account_id" :to="`/accounts/${t.account_id}`" class="block truncate max-md:whitespace-normal max-md:[overflow-wrap:anywhere] font-medium text-fg no-underline group-hover:underline after:absolute after:inset-0">{{ t.name }}</NuxtLink>
              <span v-else class="block truncate max-md:whitespace-normal max-md:[overflow-wrap:anywhere] font-medium text-fg">{{ t.name }}</span>
              <span class="block truncate max-md:whitespace-normal max-md:[overflow-wrap:anywhere] text-muted">{{ t.owner ? `Owned by ${t.owner}` : "No owner" }}</span>
            </td>
            <td :class="[TABLE_CELL, t.plan === 'free' ? 'text-muted' : 'text-fg']">{{ planName(t.plan) }}</td>
            <td :class="TABLE_CELL" class="text-muted tabular-nums max-md:hidden">{{ t.members }}</td>
            <td :class="TABLE_CELL" class="text-muted tabular-nums max-md:hidden">{{ t.apps }}</td>
            <td :class="TABLE_CELL" class="text-muted tabular-nums max-md:hidden">{{ t.work }}</td>
            <td :class="TABLE_CELL" class="text-muted tabular-nums max-md:hidden">{{ rel(t.created) }}</td>
          </tr>
        </tbody>
      </table>
      <button v-if="hasNextPage" class="btn self-start" type="button" :disabled="isFetchingNextPage" @click="fetchNextPage()">{{ isFetchingNextPage ? "Loading…" : "Show more" }}</button>
    </div>
  </SuperadminShell>
</template>
