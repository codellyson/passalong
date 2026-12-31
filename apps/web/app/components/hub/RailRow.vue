<!--
  A place on the rail with places under it: Requests and its types, Channels and each of them. Its name
  opens the page and the arrow opens the list, which is also open while you are in it until you say
  otherwise; that choice is kept in a cookie, as a group's is. Folded to icons, only the place shows.
-->
<script setup lang="ts">
import type { RouteLocationRaw } from "vue-router";

const props = defineProps<{
  id: string;
  label: string;
  icon: "asking" | "plug";
  to: RouteLocationRaw;
  count?: number;
  /** This page is showing, or one of those under it. */
  current: boolean;
  within: boolean;
  look: unknown;
  small?: boolean;
}>();
const chosen = useCookie<boolean | null>(props.id, {
  default: () => null,
  maxAge: 60 * 60 * 24 * 365,
  sameSite: "lax",
});
const open = computed(() => chosen.value ?? props.within);
</script>

<template>
  <li class="m-0">
    <div :class="[look, 'relative']">
      <AppIcon :name="icon" />
      <NuxtLink
        :to="to"
        class="text-inherit no-underline after:absolute after:inset-0 after:rounded-1"
        :title="small ? label : undefined"
        :aria-current="current ? 'page' : undefined"
      ><span :class="small ? 'md:sr-only' : ''">{{ label }}</span></NuxtLink>
      <button
        type="button"
        class="relative z-1 -ms-2 grid size-5 cursor-pointer place-items-center rounded-1 border-0 bg-transparent p-0 text-on-rail-muted hover:bg-rail-hover hover:text-on-rail"
        :class="small ? 'md:hidden' : ''"
        :aria-expanded="open"
        :aria-controls="`${id}-list`"
        :aria-label="`${label}: ${open ? 'hide' : 'show'} what is inside`"
        @click="chosen = !open"
      >
        <AppIcon name="reveal" :size="14" class="transition-transform motion-reduce:transition-none" :class="open ? '' : '-rotate-90'" />
      </button>
      <span
        v-if="count"
        class="ml-auto text-xs font-normal text-on-rail-muted tabular-nums"
        :class="small ? 'md:absolute md:top-0 md:right-1 md:rounded-full md:bg-rail-current md:px-1 md:text-[10px] md:leading-4 md:text-on-rail' : ''"
      >{{ count }}</span>
    </div>
    <ul
      v-show="open"
      :id="`${id}-list`"
      class="my-0 me-0 ms-5 flex list-none flex-col gap-0.5 border-l border-rail-line p-0 pt-0.5 ps-2"
      :class="small ? 'md:hidden' : ''"
      :aria-label="label"
    >
      <slot />
    </ul>
  </li>
</template>
