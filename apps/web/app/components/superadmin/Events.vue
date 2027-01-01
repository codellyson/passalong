<!-- What admins did, newest first: all of it, or what was done to one account. -->
<script setup lang="ts">
import { useInfiniteQuery } from "@tanstack/vue-query";
import type { AdminEvents } from "~/types/superadmin";

const props = defineProps<{ subject?: string }>();
const { api, ready } = useSuperadmin();
const { data, error, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } = useInfiniteQuery({
  queryKey: computed(() => [SUPERADMIN_KEY, "events", props.subject ?? ""]),
  queryFn: async ({ pageParam }) =>
    (await api<AdminEvents>(
      `/v1/admin/events?${new URLSearchParams({ subject: props.subject ?? "", cursor: pageParam })}`,
    )) as AdminEvents,
  initialPageParam: "",
  getNextPageParam: (last) => last.next_cursor ?? undefined,
  enabled: ready,
});
/** The day and the minute: a record of who did what is read for exactly when. */
const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const events = computed(() => data.value?.pages.flatMap((p) => p.events) ?? []);
</script>

<template>
  <p v-if="error" role="alert" class="m-0 flex flex-wrap items-center gap-3 font-ui text-sm text-danger">
    {{ error.message }} <button class="btn sm" type="button" @click="refetch()">Try again</button>
  </p>
  <HubSkeleton v-else-if="!data" variant="lines" :rows="5" label="Loading what admins did" />
  <p v-else-if="!events.length" class="m-0 font-ui text-sm text-muted">Nothing yet.</p>
  <div v-else class="flex flex-col gap-3">
    <ul class="m-0 flex list-none flex-col p-0">
      <li v-for="e in events" :key="e.id" class="m-0 flex items-baseline justify-between gap-x-4 border-b border-line py-2.5 font-ui text-sm max-md:flex-col">
        <span class="min-w-0 break-words text-fg">
          <b class="font-medium">{{ e.by }}</b> {{ e.did }}
          <template v-if="e.to && !subject">
            <NuxtLink v-if="e.account_id" :to="`/accounts/${e.account_id}`">{{ e.to }}</NuxtLink>
            <template v-else>{{ e.to }}</template>
          </template>
          <template v-else-if="subject">this account</template>
          <span v-if="e.detail" class="block text-muted">{{ e.detail }}</span>
        </span>
        <span class="shrink-0 text-muted tabular-nums">{{ when(e.at) }}</span>
      </li>
    </ul>
    <button v-if="hasNextPage" class="btn self-start" type="button" :disabled="isFetchingNextPage" @click="fetchNextPage()">{{ isFetchingNextPage ? "Loading…" : "Show more" }}</button>
  </div>
</template>
