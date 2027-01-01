<!--
  Said over every page while an admin looks at a customer's hub (apps/api/src/support-view.ts): whose it
  is, that nothing here can change it, and how long is left. It floats, so the hub under it is laid out
  exactly as the customer sees it.
-->
<script setup lang="ts">
import { useQuery } from "@tanstack/vue-query";

const { api, signedIn, signOut, load } = useHub();
const { data: view } = useQuery({
  queryKey: ["view"],
  queryFn: () => api<{ name: string; until: string }>("/v1/view"),
  enabled: signedIn,
  staleTime: Number.POSITIVE_INFINITY,
});
const now = ref(Date.now());
let tick: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  tick = setInterval(() => {
    now.value = Date.now();
    // The server has already closed it. Asking again is what takes the page away.
    if (view.value && Date.parse(view.value.until) <= now.value) load();
  }, 15_000);
});
onBeforeUnmount(() => clearInterval(tick));
const left = computed(() =>
  view.value ? Math.max(1, Math.ceil((Date.parse(view.value.until) - now.value) / 60_000)) : 0,
);
</script>

<template>
  <div
    v-if="signedIn && view"
    role="status"
    class="fixed inset-x-3 bottom-4 z-40 mx-auto flex w-fit max-w-[calc(100%-1.5rem)] items-center gap-3 rounded-2 border border-rail-line bg-rail py-2 ps-4 pe-2 font-ui text-sm text-on-rail shadow-lift max-md:bottom-[calc(var(--dock)+var(--s-3))]"
  >
    <AppIcon name="eye" class="shrink-0 text-coral" />
    <span class="min-w-0">
      <b class="font-medium">{{ view.name }}</b>'s hub. Looking only, {{ plural(left, "minute") }} left.
    </span>
    <button type="button" class="shrink-0 cursor-pointer rounded-1 border-0 bg-rail-current px-3 py-1.5 font-ui text-sm font-medium text-on-rail hover:bg-rail-hover" @click="signOut">Leave</button>
  </div>
</template>
