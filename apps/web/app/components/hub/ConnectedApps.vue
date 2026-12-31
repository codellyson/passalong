<!--
  Every app already connected, one to a project, above the form that connects another. Anyone in the
  team sees them; only who may hold a project's keys can manage its app.
-->
<script setup lang="ts">
import { useQuery } from "@tanstack/vue-query";
import { age } from "~/utils/projects";

const product = defineModel<string>("project", { default: "" });
const { api, ready } = useHub();

type Connected = {
  project: { id: string; title: string; color: string };
  keys: number;
  last_used: string;
  host: string;
  manages: boolean;
};
const appsQ = useQuery({
  queryKey: ["product-apps"],
  queryFn: async () => (await api<{ apps: Connected[] }>("/v1/product-apps"))?.apps ?? [],
  enabled: ready,
});
const detail = (a: Connected) =>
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
  <ul v-else-if="appsQ.data.value?.length" class="m-0 list-none overflow-hidden rounded-3 bg-raised px-5 py-0 font-ui text-sm shadow-edge" aria-label="Apps with an API key">
    <li v-for="a in appsQ.data.value" :key="a.project.id" class="-mx-5 flex flex-wrap items-center gap-x-6 gap-y-2 border-line px-5 py-4 not-first:border-t" :class="product === a.project.id ? 'bg-surface' : ''">
      <div class="flex min-w-0 grow basis-64 flex-col gap-1">
        <p class="m-0 text-base font-semibold break-words">{{ a.project.title }}</p>
        <p class="m-0 break-words text-muted">{{ detail(a) }}</p>
      </div>
      <button v-if="a.manages" class="btn sm" type="button" :aria-pressed="product === a.project.id" :aria-label="`Manage ${a.project.title}`" @click="product = a.project.id">Manage</button>
    </li>
  </ul>
</template>
