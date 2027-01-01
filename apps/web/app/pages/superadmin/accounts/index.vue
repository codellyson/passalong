<!-- Everybody with an account. What is searched and filtered is in the address, so Back returns to it. -->
<script setup lang="ts">
import { keepPreviousData, useInfiniteQuery } from "@tanstack/vue-query";
import type { Account } from "~/types/superadmin";

const { api, ready } = useSuperadmin();
const { q, pick, set, search } = useListFilters(["plan", "status"]);
const plan = pick("plan");
const status = pick("status");
const ANY_PLAN = [
  { value: "", label: "Any plan" },
  ...PLANS.map((p) => ({ value: p.id, label: p.label })),
];
const STATUSES = [
  { value: "", label: "Any status" },
  { value: "active", label: "Active" },
  { value: "suspended", label: "Suspended" },
];

const { data, error, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } = useInfiniteQuery({
  queryKey: computed(() => [SUPERADMIN_KEY, "accounts", q.value, plan.value, status.value]),
  queryFn: async ({ pageParam }) => {
    const ask = new URLSearchParams({ q: q.value, cursor: pageParam });
    ask.set("filter[plan]", plan.value);
    ask.set("filter[status]", status.value);
    return (await api<{ users: Account[]; total: number; next_cursor: string | null }>(
      `/v1/admin/users?${ask}`,
    )) as { users: Account[]; total: number; next_cursor: string | null };
  },
  initialPageParam: "",
  getNextPageParam: (last) => last.next_cursor ?? undefined,
  placeholderData: keepPreviousData,
  enabled: ready,
});
const accounts = computed(() => data.value?.pages.flatMap((p) => p.users) ?? []);
const total = computed(() => data.value?.pages[0]?.total ?? 0);
const filtered = computed(() => Boolean(q.value || plan.value || status.value));
const field = "rounded-1 border border-line-strong bg-raised px-2 py-1.5 font-ui text-sm text-fg";
</script>

<template>
  <SuperadminShell title="Accounts">
    <div class="flex flex-wrap items-center gap-3" role="search">
      <input :class="field" class="grow basis-64" type="text" inputmode="search" :value="q" placeholder="Filter by name, handle or email" aria-label="Filter the accounts" @input="search" />
      <AppSelect class="w-36 max-md:w-29 max-md:grow" label="Plan" :model-value="plan" :options="ANY_PLAN" @update:model-value="set({ plan: $event })" />
      <AppSelect class="w-36 max-md:w-32 max-md:grow" label="Status" :model-value="status" :options="STATUSES" @update:model-value="set({ status: $event })" />
    </div>
    <p v-if="error" role="alert" class="m-0 flex flex-wrap items-center gap-3 font-ui text-sm text-danger">
      {{ error.message }} <button class="btn sm" type="button" @click="refetch()">Try again</button>
    </p>
    <HubSkeleton v-else-if="!data" variant="lines" :rows="8" label="Loading accounts" />
    <div v-else class="flex flex-col gap-3">
      <p class="m-0 font-ui text-sm text-muted" aria-live="polite">
        {{ total ? plural(total, "account") : filtered ? "No account matches. Try part of an email." : "No accounts yet." }}
      </p>
      <SuperadminAccountRows v-if="accounts.length" :accounts="accounts" label="Accounts" />
      <button v-if="hasNextPage" class="btn self-start" type="button" :disabled="isFetchingNextPage" @click="fetchNextPage()">
        {{ isFetchingNextPage ? "Loading…" : "Show more" }}
      </button>
    </div>
  </SuperadminShell>
</template>
