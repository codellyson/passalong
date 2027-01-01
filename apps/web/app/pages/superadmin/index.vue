<!-- How Passalong is doing: what needs a look first, then the week, sign-ups and who just joined. -->
<script setup lang="ts">
import { useQuery } from "@tanstack/vue-query";
import type { Account } from "~/types/superadmin";

const { api, ready, overview } = useSuperadmin();
const { data: o, error, refetch } = overview;
const { data: newest } = useQuery({
  queryKey: [SUPERADMIN_KEY, "newest"],
  queryFn: () => api<{ users: Account[] }>("/v1/admin/users?limit=8"),
  enabled: ready,
});

/** The week as figures, each with what it is measured against when that says something. */
const figures = computed(() => {
  const v = o.value;
  if (!v) return [];
  return [
    { label: "New accounts", n: v.joined, note: `${v.joined_before} the week before` },
    { label: "Active accounts", n: v.active, note: `of ${v.accounts}` },
    { label: "Work finished", n: v.finished, note: "" },
    {
      label: "Customer requests",
      n: v.requests,
      note: `${plural(v.chats, "app")} with a website chat`,
    },
  ];
});
</script>

<template>
  <SuperadminShell title="Overview">
    <p v-if="error" role="alert" class="m-0 flex flex-wrap items-center gap-3 font-ui text-sm text-danger">
      {{ error.message }} <button class="btn sm" type="button" @click="refetch()">Try again</button>
    </p>
    <HubSkeleton v-else-if="!o" variant="lines" :rows="5" label="Loading the overview" />
    <template v-else>
      <p v-if="o.mail_paused" class="m-0 rounded-2 bg-danger-soft px-4 py-3 font-ui text-sm text-danger">
        All email is paused, so nobody is being emailed. <NuxtLink to="/email" class="text-danger">Turn it back on</NuxtLink>
      </p>
      <p v-else-if="o.mail_stopped" class="m-0 rounded-2 bg-warn-soft px-4 py-3 font-ui text-sm text-warn">
        {{ o.mail_stopped === 1 ? "1 address" : `${o.mail_stopped} addresses` }} reached the hourly email limit. <NuxtLink to="/email" class="text-warn">See which</NuxtLink>
      </p>

      <section aria-labelledby="week" class="flex flex-col gap-4">
        <h2 id="week" class="m-0 font-ui text-base font-semibold text-fg">The last 7 days</h2>
        <dl class="m-0 grid grid-cols-2 gap-x-6 gap-y-6 md:grid-cols-4">
          <div v-for="f in figures" :key="f.label" class="flex flex-col">
            <dt class="font-ui text-sm text-muted">{{ f.label }}</dt>
            <dd class="m-0 font-ui text-3xl leading-tight font-medium text-fg tabular-nums">{{ f.n }}</dd>
            <dd v-if="f.note" class="m-0 font-ui text-sm text-muted">{{ f.note }}</dd>
          </div>
        </dl>
        <p class="m-0 font-ui text-sm text-muted">
          <NuxtLink to="/subscriptions">{{ plural(o.paying, "plan") }} paid for</NuxtLink> and {{ o.given }} <NuxtLink to="/plans">given</NuxtLink>.
          <template v-if="o.suspended">
            <NuxtLink :to="{ path: '/accounts', query: { status: 'suspended' } }">{{ plural(o.suspended, "account") }} suspended</NuxtLink>.
          </template>
        </p>
      </section>

      <SuperadminSignupChart :days="o.signups" />

      <section v-if="newest?.users.length" aria-labelledby="newest" class="flex flex-col gap-2">
        <div class="flex items-baseline justify-between gap-4">
          <h2 id="newest" class="m-0 font-ui text-base font-semibold text-fg">Just joined</h2>
          <NuxtLink to="/accounts" class="font-ui text-sm">All accounts</NuxtLink>
        </div>
        <SuperadminAccountRows :accounts="newest.users" label="Just joined" />
      </section>
    </template>
  </SuperadminShell>
</template>
