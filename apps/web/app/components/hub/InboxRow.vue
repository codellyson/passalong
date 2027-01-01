<!--
  One conversation on a phone: who, how long ago, and their own words, which are what you read. Tap it
  to open it, or swipe it left for Reply, which goes straight to the answer box. The swipe is the
  browser's own sideways scroll, so it follows the thumb and a keyboard can reach Reply too.
-->
<script setup lang="ts">
import type { LocationQueryRaw } from "vue-router";
import type { Inbox } from "~/types/requests";
import { age } from "~/utils/projects";

const props = defineProps<{
  row: Inbox["conversations"][number];
  to: { query: LocationQueryRaw };
  now: number;
  /** Say which app, for a team with several. */
  app?: boolean;
}>();
const moved = ref(false);
/** Half an hour is long enough to say so. */
const late = computed(
  () => props.row.waiting && props.now - Date.parse(props.row.at) > 30 * 60_000,
);
</script>

<template>
  <li
    class="m-0 flex border-b border-line last:border-b-0"
    :class="row.waiting ? 'snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none]' : ''"
    @scroll.passive="moved = ($event.target as HTMLElement).scrollLeft > 2"
  >
    <div class="relative z-1 flex w-full shrink-0 snap-start gap-3 bg-bg px-4 py-4 transition-[border-radius] duration-150 motion-reduce:transition-none" :class="moved ? 'rounded-r-[1.125rem]' : ''">
      <HubFace :name="row.name || 'Someone'" :class="['phone-face', row.waiting ? '' : 'quiet']" />
      <div class="min-w-0 grow">
        <p class="m-0 flex items-baseline gap-2.5 font-ui text-base">
          <NuxtLink :to="to" class="min-w-0 font-medium break-words text-fg no-underline after:absolute after:inset-0 focus-visible:-outline-offset-2">{{ row.name || "Someone" }}</NuxtLink>
          <HubPriority :priority="row.priority" />
          <span class="ml-auto shrink-0 text-sm tabular-nums" :class="late ? 'text-warn' : 'text-muted'">{{ age(row.at, now) }}</span>
        </p>
        <p class="m-0 mt-0.5 line-clamp-2 break-words" :class="row.author === 'team' ? 'font-ui text-sm text-muted' : 'font-reading text-[1.0625rem] leading-snug'">{{ row.author === "team" ? "Your team: " : "" }}{{ row.said || "Sent a file" }}</p>
        <p v-if="app || row.state === 'resolved'" class="m-0 mt-1 font-ui text-sm text-muted">{{ [app && row.project.title, row.state === "resolved" && "Resolved"].filter(Boolean).join(", ") }}</p>
      </div>
    </div>
    <NuxtLink v-if="row.waiting" :to="{ query: { ...to.query, reply: '1' } }" :aria-label="`Reply to ${row.name || 'this customer'}`" class="-ml-[1.125rem] flex w-[7.25rem] shrink-0 snap-end flex-col items-center justify-center gap-1 bg-coral pl-[1.125rem] font-ui text-sm font-medium text-[var(--on-coral)] no-underline focus-visible:-outline-offset-4">
      <AppIcon name="chat" :size="24" />Reply
    </NuxtLink>
  </li>
</template>
