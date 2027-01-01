<!-- One account: what it is, what can be done to it, and what it has done. -->
<script setup lang="ts">
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/vue-query";
import type { AccountPage } from "~/types/superadmin";

const { api, ready } = useSuperadmin();
const client = useQueryClient();
const route = useRoute();
const key = computed(() => String(route.params.id));
const { data: page, error } = useQuery({
  queryKey: computed(() => [SUPERADMIN_KEY, "account", key.value]),
  queryFn: () => api<AccountPage>(`/v1/admin/users/${encodeURIComponent(key.value)}`),
  enabled: ready,
});
type Did = { events: { at: string; summary: string }[]; next_cursor: string | null };
const activity = useInfiniteQuery({
  queryKey: computed(() => [SUPERADMIN_KEY, "activity", key.value]),
  queryFn: async ({ pageParam }) =>
    (await api<Did>(
      `/v1/admin/users/${encodeURIComponent(key.value)}/activity?cursor=${pageParam}`,
    )) as Did,
  initialPageParam: "",
  getNextPageParam: (last) => last.next_cursor ?? undefined,
  enabled: ready,
});
const events = computed(() => activity.data.value?.pages.flatMap((p) => p.events) ?? []);

const facts = computed(() => {
  const u = page.value?.user;
  if (!u) return [];
  return [
    {
      label: "Email",
      value: u.email ? `${u.email}${u.fields.email_verified ? "" : " (not confirmed)"}` : "None",
    },
    { label: "Plan", value: planName(u.fields.plan) },
    { label: "Work made", value: String(u.fields.guides) },
    { label: "Joined", value: day(u.created_at) },
    { label: "Last seen", value: u.last_seen_at ? rel(u.last_seen_at) : "Never" },
    { label: "Product news", value: u.fields.news ? "On" : "Off" },
    { label: "Account id", value: u.id },
  ];
});

const said = ref("");
const refresh = () => client.invalidateQueries({ queryKey: [SUPERADMIN_KEY] });
function changed(what: string) {
  said.value = what;
  refresh();
}
async function deleted() {
  await navigateTo("/accounts");
  client.removeQueries({ queryKey: [SUPERADMIN_KEY, "account", key.value] });
  refresh();
}
const head =
  "border-0 border-b border-b-line bg-transparent px-0 py-2 pe-4 text-left font-ui text-sm font-medium text-muted";
const cell = "border-0 border-b border-b-line px-0 py-2.5 pe-4 font-ui text-sm text-fg";
</script>

<template>
  <SuperadminShell :title="page ? accountName(page.user) : 'Account'">
    <template #above><NuxtLink to="/accounts" class="font-ui text-sm">Accounts</NuxtLink></template>
    <p v-if="error" role="alert" class="m-0 font-ui text-sm text-danger">{{ error.message }}</p>
    <HubSkeleton v-else-if="!page" variant="lines" :rows="6" label="Loading the account" />
    <template v-else>
      <p v-if="page.suspension" class="m-0 rounded-2 bg-danger-soft px-4 py-3 font-ui text-sm text-danger">
        Suspended {{ day(page.suspension.at) }} by {{ page.suspension.by }}: {{ page.suspension.reason }}
      </p>
      <p v-if="said" role="status" class="m-0 rounded-2 bg-ok-soft px-4 py-3 font-ui text-sm text-ok">{{ said }}</p>

      <dl class="m-0 grid gap-x-8 gap-y-3 sm:grid-cols-2 md:grid-cols-3">
        <div v-for="f in facts" :key="f.label" class="min-w-0">
          <dt class="font-ui text-sm text-muted">{{ f.label }}</dt>
          <dd class="m-0 font-ui text-sm break-words text-fg">{{ f.value }}</dd>
        </div>
      </dl>

      <SuperadminAccountActions :account="page.user" :admin="page.admin" @changed="changed" @deleted="deleted" />

      <section v-for="s in page.sections" :key="s.title" class="flex flex-col gap-1">
        <h2 class="m-0 font-ui text-base font-semibold text-fg">{{ s.title }}</h2>
        <p v-if="!s.rows.length" class="m-0 font-ui text-sm text-muted">None.</p>
        <table v-else class="w-full table-fixed border-collapse" :aria-label="s.title">
          <thead><tr><th v-for="c in s.columns" :key="c" :class="head">{{ c }}</th></tr></thead>
          <tbody>
            <tr v-for="(r, i) in s.rows" :key="i"><td v-for="(v, j) in r" :key="j" :class="cell" class="break-words">{{ v }}</td></tr>
          </tbody>
        </table>
      </section>

      <section class="flex flex-col gap-1">
        <h2 class="m-0 font-ui text-base font-semibold text-fg">What admins did</h2>
        <SuperadminEvents :subject="key" />
      </section>

      <section class="flex flex-col gap-1">
        <h2 class="m-0 font-ui text-base font-semibold text-fg">What they did</h2>
        <ul class="m-0 flex list-none flex-col p-0">
          <li v-for="(e, i) in events" :key="i" class="m-0 flex items-baseline justify-between gap-4 border-b border-line py-2.5 font-ui text-sm">
            <span class="min-w-0 break-words text-fg">{{ e.summary }}</span>
            <span class="shrink-0 text-muted tabular-nums">{{ rel(e.at) }}</span>
          </li>
        </ul>
        <button v-if="activity.hasNextPage.value" class="btn mt-2 self-start" type="button" :disabled="activity.isFetchingNextPage.value" @click="activity.fetchNextPage()">Show more</button>
      </section>
    </template>
  </SuperadminShell>
</template>
