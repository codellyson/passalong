<!--
  Every app the team's own code is connected to. The whole row opens that connection's page, as a
  website chat's does. Anyone in the team sees them; only who may hold an app's keys can open one.
-->
<script setup lang="ts">
import { useQuery } from "@tanstack/vue-query";
import { age } from "~/utils/projects";

const { ready, reads } = useHub();

const appsQ = useQuery({ ...reads.productApps(), enabled: ready });
const detail = (a: NonNullable<typeof appsQ.data.value>[number]) =>
  [
    a.keys ? `${a.keys} API ${a.keys === 1 ? "key" : "keys"}` : "No API key",
    a.keys ? (a.last_used ? `last used ${age(a.last_used)} ago` : "never used") : "",
    a.host && `webhook to ${a.host}`,
  ]
    .filter(Boolean)
    .join(" · ");
</script>

<template>
  <HubSkeleton v-if="appsQ.isPending.value" variant="lines" :rows="2" label="Loading API keys" />
  <div v-else-if="appsQ.isError.value" role="alert" class="flex flex-wrap items-baseline gap-x-4 gap-y-2 rounded-2 border border-danger bg-danger-soft px-4 py-3">
    <p class="m-0 min-w-0 grow font-ui text-sm text-danger">{{ appsQ.error.value?.message }}</p>
    <button class="btn outline danger sm" type="button" @click="appsQ.refetch()">Try again</button>
  </div>
  <ul v-else-if="appsQ.data.value?.length" class="m-0 list-none overflow-hidden rounded-3 bg-raised p-0 font-ui text-sm shadow-edge" aria-label="Apps with an API key">
    <li v-for="a in appsQ.data.value" :key="a.project.id" class="group/app relative m-0 flex items-center gap-x-4 border-line px-5 py-4 not-first:border-t" :class="a.manages && 'hover:bg-surface'">
      <div class="flex min-w-0 grow flex-col gap-1">
        <NuxtLink v-if="a.manages" class="self-start text-base font-semibold break-words text-fg no-underline group-hover/app:underline after:absolute after:inset-0" :to="{ path: '/hub/channels', query: { connect: '1', app: a.project.id } }" :aria-label="`API settings for ${a.project.title}`">{{ a.project.title }}</NuxtLink>
        <p v-else class="m-0 text-base font-semibold break-words">{{ a.project.title }}</p>
        <p class="m-0 break-words text-muted">{{ detail(a) }}</p>
      </div>
      <AppIcon v-if="a.manages" name="reveal" :size="16" class="shrink-0 -rotate-90 text-muted" />
    </li>
  </ul>
  <slot v-else />
</template>
