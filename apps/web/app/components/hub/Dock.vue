<!--
  The hub's places on a phone (PhoneDock): Home, Apps, Work and Inbox, each a thumb's reach away, with
  New beside them. Everything else the rail holds (Go to id, Requests, each project, Settings, you)
  stays in the drawer behind your initials in the top's corner.
-->
<script setup lang="ts">
import { useQuery } from "@tanstack/vue-query";

const { needsQ, ready, reads } = useHub();
const route = useRoute();

const inboxQ = useQuery({ ...reads.inbox(), enabled: ready });
const places = computed(() => {
  const p = route.path;
  const needs = needsQ.data.value?.rows.length;
  const waiting = inboxQ.data.value?.waiting;
  return [
    {
      to: "/hub",
      label: "Home",
      icon: "home" as const,
      on: p === "/hub",
      note: needs ? `${needs} waiting` : "",
    },
    {
      to: "/hub/apps",
      label: "Apps",
      icon: "project" as const,
      on: p.startsWith("/hub/apps"),
    },
    {
      to: "/hub/work",
      label: "Work",
      icon: "board" as const,
      on: p === "/hub/work" || p.startsWith("/hub/w/"),
    },
    {
      to: "/hub/inbox",
      label: "Inbox",
      icon: "chat" as const,
      on: p === "/hub/inbox",
      note: waiting ? `${waiting} waiting` : "",
    },
  ];
});
</script>

<template>
  <PhoneDock :places="places">
    <template #beside>
      <NuxtLink to="/hub/new" class="phone-new" aria-label="New"><AppIcon name="plus" :size="26" /></NuxtLink>
    </template>
  </PhoneDock>
</template>
